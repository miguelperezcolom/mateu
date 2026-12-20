"""The server half of a ``bff`` sign-in provider — the port of Java's ``BffAuthEndpoint`` (same
contract, same answers): Mateu's server is the OpenID Connect client, the refresh token never
reaches the browser, which holds an opaque HttpOnly ``SameSite=Strict`` handle that rotates on every
refresh.

- ``GET  <base>/mateu/auth/bff/<id>/login?returnTo=`` → the provider (PKCE + state + nonce)
- ``GET  <base>/mateu/auth/bff/callback`` → redeem, set the handle, back to returnTo
- ``POST <base>/mateu/auth/bff/refresh`` → ``{accessToken, expiresIn, provider}``, handle rotated
- ``POST <base>/mateu/auth/bff/logout`` → ``{endSessionUrl?}``

A handle presented after it was replaced (past the grace window), or any older one, is a reuse: the
whole family is revoked. Refresh and logout need ``X-Mateu-Bff: 1`` and an Origin of this site.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, replace
from typing import Callable, Protocol

from mateu_ui.core.sign_in_providers import BFF_PATH, BffProvider, bff_provider, env_settings

log = logging.getLogger("mateu.bff")

PATH = BFF_PATH
COOKIE = "mateu_bff"
STATE_COOKIE = "mateu_bff_state"
HEADER = "X-Mateu-Bff"
ERROR_PARAM = "mateu_auth_error"
REDIRECT_URI = "mateu.auth.bff.redirect-uri"
SECURE_COOKIES = "mateu.auth.bff.secure-cookies"
ALLOWED_ORIGINS = "mateu.auth.bff.allowed-origins"
SESSION_MAX_AGE = "mateu.auth.bff.session-max-age"
GRACE_SECONDS = "mateu.auth.bff.grace-seconds"

DEFAULT_SESSION_MAX_AGE = 12 * 60 * 60
DEFAULT_GRACE_SECONDS = 10
PENDING_TTL_MS = 10 * 60 * 1000
REFRESH_AHEAD_MS = 60_000
_ID = re.compile(r"^[A-Za-z0-9_-]+$")
_ERROR_CODE = re.compile(r"^[a-z_]{1,40}$")
_HOST = re.compile(r"^[A-Za-z0-9.\-\[\]:]+$")


def _now_ms() -> int:
    return int(time.time() * 1000)


@dataclass(frozen=True)
class BffSession:
    family_id: str
    provider_id: str
    current_handle: str
    previous_handle: str | None
    rotated_at: int
    access_token: str
    access_expires_at: int
    refresh_token: str | None
    id_token: str | None
    created_at: int
    expires_at: int

    def __repr__(self) -> str:  # never the tokens, never the handles
        return f"BffSession({self.family_id}, {self.provider_id})"


@dataclass(frozen=True)
class BffPendingLogin:
    provider_id: str
    nonce: str
    code_verifier: str
    redirect_uri: str
    return_to: str
    created_at: int


class BffSessionStore(Protocol):
    """Where the server half lives. With several instances, back it by a shared store."""

    def save_pending(self, state: str, pending: BffPendingLogin) -> None: ...
    def take_pending(self, state: str) -> BffPendingLogin | None: ...
    def save(self, session: BffSession) -> None:
        """Afterwards ``by_handle`` finds it by EVERY handle the family has had, until deleted."""
    def by_handle(self, handle_hash: str) -> BffSession | None: ...
    def delete(self, family_id: str) -> None: ...


#: The most handles (the current one and the retired ones) one session may have had.
MAX_HANDLES_PER_SESSION = 10_000


class InMemoryBffSessionStore:
    """The default store: this process's memory (one instance only)."""

    def __init__(self, clock: Callable[[], int] = _now_ms) -> None:
        self._clock = clock
        self._lock = threading.RLock()
        self._pending: dict[str, BffPendingLogin] = {}
        self._families: dict[str, BffSession] = {}
        self._handles: dict[str, str] = {}
        self._issued: dict[str, set[str]] = {}

    def save_pending(self, state: str, pending: BffPendingLogin) -> None:
        with self._lock:
            now = self._clock()
            for k in [k for k, p in self._pending.items() if now - p.created_at > PENDING_TTL_MS]:
                del self._pending[k]
            # a flood of abandoned logins must not grow the heap without bound — and must not
            # lock everyone out either: the OLDEST make room (a dict keeps the order they started
            # in). Refusing the new one let anyone who started 10 000 sign-ins (a plain GET)
            # answer "expired" to every real one for the next ten minutes.
            self._pending.pop(state, None)
            while len(self._pending) >= 10_000:
                del self._pending[next(iter(self._pending))]
            self._pending[state] = pending

    def take_pending(self, state: str) -> BffPendingLogin | None:
        with self._lock:
            login = self._pending.pop(state, None)
            return None if login is None or self._clock() - login.created_at > PENDING_TTL_MS else login

    def save(self, session: BffSession) -> None:
        with self._lock:
            self._families[session.family_id] = session
            mine = self._issued.setdefault(session.family_id, set())
            for h in (session.current_handle, session.previous_handle):
                if h:
                    self._handles[h] = session.family_id
                    mine.add(h)
            # Every refresh retires a handle, remembered for as long as the session lives so that
            # presenting it is told as a reuse: a signed-in client refreshing in a loop made the
            # store hold one more per request, without end. Past this many the session is revoked
            # WHOLE and the user signs in again — never trimmed: forgetting the oldest handles
            # would let a stolen one pass for an unknown one instead of revoking the session.
            if len(mine) > MAX_HANDLES_PER_SESSION:
                log.warning(
                    "bff: a session was refreshed more than %s times: revoked, the user signs in again",
                    MAX_HANDLES_PER_SESSION,
                )
                self.delete(session.family_id)
            now = self._clock()
            for s in [s for s in self._families.values() if s.expires_at < now]:
                self.delete(s.family_id)

    def by_handle(self, handle_hash: str) -> BffSession | None:
        with self._lock:
            family = self._handles.get(handle_hash)
            session = self._families.get(family) if family else None
            if session is None:
                return None
            if session.expires_at < self._clock():
                self.delete(session.family_id)
                return None
            return session

    def delete(self, family_id: str) -> None:
        with self._lock:
            self._families.pop(family_id, None)
            for h in self._issued.pop(family_id, set()):
                if self._handles.get(h) == family_id:
                    del self._handles[h]

    def __len__(self) -> int:
        return len(self._families)


@dataclass(frozen=True)
class Discovery:
    issuer: str | None
    authorization_endpoint: str
    token_endpoint: str
    end_session_endpoint: str | None
    revocation_endpoint: str | None


@dataclass(frozen=True)
class Tokens:
    access_token: str
    refresh_token: str | None
    id_token: str | None
    expires_in: int

    def __repr__(self) -> str:
        return f"Tokens(expires_in={self.expires_in})"


class BffFailure(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class BffIdentityProvider(Protocol):
    def discover(self, issuer: str) -> Discovery: ...
    def redeem(self, p: BffProvider, d: Discovery, code: str, verifier: str, redirect_uri: str) -> Tokens: ...
    def refresh(self, p: BffProvider, d: Discovery, refresh_token: str) -> Tokens: ...
    def revoke(self, p: BffProvider, d: Discovery, refresh_token: str | None) -> None: ...


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # noqa: ANN002, ANN003
        return None


_opener = urllib.request.build_opener(_NoRedirect)


class HttpBffIdentityProvider:
    """Discovery (cached for an hour), the token endpoint with client_secret_basic, RFC 7009."""

    def __init__(self) -> None:
        self._cache: dict[str, tuple[Discovery, float]] = {}

    def discover(self, issuer: str) -> Discovery:
        cached = self._cache.get(issuer)
        if cached and time.time() - cached[1] < 3600:
            return cached[0]
        trimmed = issuer.rstrip("/")
        doc = self._call(urllib.request.Request(trimmed + "/.well-known/openid-configuration",
                                                headers={"Accept": "application/json"}), "discovery")

        def text(k: str) -> str | None:
            v = doc.get(k)
            return v if isinstance(v, str) and v.strip() else None

        d = Discovery(text("issuer"), text("authorization_endpoint") or "", text("token_endpoint") or "",
                      text("end_session_endpoint"), text("revocation_endpoint"))
        if not d.authorization_endpoint or not d.token_endpoint:
            raise BffFailure("discovery", f"the discovery document of {issuer} lacks endpoints")
        if d.issuer and d.issuer.rstrip("/") != trimmed:
            raise BffFailure("discovery", "the discovery document names another issuer")
        self._cache[issuer] = (d, time.time())
        return d

    def redeem(self, p: BffProvider, d: Discovery, code: str, verifier: str, redirect_uri: str) -> Tokens:
        return self._token(p, d.token_endpoint, {"grant_type": "authorization_code", "code": code,
                                                 "code_verifier": verifier, "redirect_uri": redirect_uri})

    def refresh(self, p: BffProvider, d: Discovery, refresh_token: str) -> Tokens:
        return self._token(p, d.token_endpoint, {"grant_type": "refresh_token", "refresh_token": refresh_token})

    def revoke(self, p: BffProvider, d: Discovery, refresh_token: str | None) -> None:
        if not d.revocation_endpoint or not refresh_token:
            return
        try:
            self._post(p, d.revocation_endpoint, {"token": refresh_token, "token_type_hint": "refresh_token"})
        except BffFailure:
            pass

    def _token(self, p: BffProvider, url: str, form: dict[str, str]) -> Tokens:
        doc = self._post(p, url, form)
        access = doc.get("access_token")
        if not isinstance(access, str) or not access:
            raise BffFailure("token_error", "the token endpoint returned no access token")
        expires = doc.get("expires_in")
        expires_in = expires if isinstance(expires, int) and expires > 0 else 300

        def s(k: str) -> str | None:
            v = doc.get(k)
            return v if isinstance(v, str) and v else None

        return Tokens(access, s("refresh_token"), s("id_token"), expires_in)

    def _post(self, p: BffProvider, url: str, form: dict[str, str]) -> dict:
        q = urllib.parse.quote_plus
        basic = base64.b64encode(f"{q(p.client_id)}:{q(p.client_secret)}".encode()).decode()
        rq = urllib.request.Request(url, data=urllib.parse.urlencode(form).encode(), method="POST", headers={
            "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json",
            "Authorization": "Basic " + basic})
        return self._call(rq, "token_error")

    @staticmethod
    def _call(rq: urllib.request.Request, code: str) -> dict:
        try:
            with _opener.open(rq, timeout=10) as response:
                body = response.read().decode() or "{}"
                return json.loads(body)
        except urllib.error.HTTPError as e:
            try:
                doc = json.loads(e.read().decode() or "{}")
            except ValueError:
                doc = {}
            error = doc.get("error") if isinstance(doc, dict) else None
            raise BffFailure(error if isinstance(error, str) and _ERROR_CODE.match(error) else code,
                             f"{rq.full_url} answered {e.code}") from None
        except (urllib.error.URLError, OSError) as e:
            raise BffFailure("unreachable", f"{rq.full_url}: {e}") from None
        except ValueError:
            raise BffFailure(code, f"{rq.full_url} is not JSON") from None


@dataclass(frozen=True)
class BffRequest:
    method: str
    query: Callable[[str], str | None]
    header: Callable[[str], str | None]
    scheme: str = "http"
    base: str = ""
    trust_forwarded: bool = False


@dataclass
class BffAnswer:
    status: int
    headers: dict[str, str]
    cookies: list[str]
    body: str


@dataclass(frozen=True)
class _Site:
    origin: str
    base: str
    secure: bool


def random_token(nbytes: int) -> str:
    return base64.urlsafe_b64encode(secrets.token_bytes(nbytes)).rstrip(b"=").decode()


def _b64sha(value: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(value.encode("ascii")).digest()).rstrip(b"=").decode()


challenge = _b64sha
hash_handle = _b64sha


def is_loopback(host_and_port: str) -> bool:
    """``localhost``, ``*.localhost``, ``127.x.x.x`` or ``[::1]``, any port."""
    h = host_and_port.lower()
    if h.startswith("["):
        return h.startswith("[::1]")
    name = h.split(":")[0]
    return name == "localhost" or name.endswith(".localhost") or re.fullmatch(r"127\.\d{1,3}\.\d{1,3}\.\d{1,3}", name) is not None


def cookie_of(header: str | None, name: str) -> str | None:
    if not header:
        return None
    for part in header.split(";"):
        pair = part.strip()
        eq = pair.find("=")
        if eq > 0 and pair[:eq] == name:
            return pair[eq + 1:].strip() or None
    return None


def op_of(path: str | None) -> str | None:
    if not path:
        return None
    at = path.rfind(PATH + "/")
    if at < 0:
        return None
    return path[at + len(PATH) + 1:].split("?", 1)[0]


def cookie(name: str, value: str, site: _Site, same_site: str, max_age: int) -> str:
    return (f"{name}={value}; Path={site.base}{PATH}; HttpOnly; SameSite={same_site}"
            f"{'; Secure' if site.secure else ''}; Max-Age={max_age}")


def same_site(return_to: str | None, site: _Site) -> str:
    home = site.origin + site.base + "/"
    if not return_to or not return_to.strip():
        return home
    if return_to.startswith("/") and not return_to.startswith("//") and not return_to.startswith("/\\"):
        return site.origin + return_to
    m = re.match(r"^([A-Za-z][A-Za-z0-9+.-]*)://([^/?#]+)", return_to)
    return return_to if m and f"{m.group(1).lower()}://{m.group(2).lower()}" == site.origin else home


def with_query(url: str, query: dict[str, str]) -> str:
    sep = "&" if "?" in url else "?"
    parts = [f"{urllib.parse.quote(k, safe='')}={urllib.parse.quote(v, safe='')}" for k, v in query.items()]
    return url + (sep + "&".join(parts) if parts else "")


def with_error(url: str, code: str) -> str:
    head, sep, tail = url.partition("#")
    return with_query(head, {ERROR_PARAM: code}) + (sep + tail if sep else "")


def id_token_problem(id_token: str | None, p: BffProvider, d: Discovery, nonce: str | None) -> str | None:
    if not id_token:
        return "no id token (is 'openid' among the scopes?)"
    parts = id_token.split(".")
    if len(parts) < 2:
        return "not a JWT"
    try:
        claims = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
    except (ValueError, TypeError):
        return "unreadable claims"
    if (d.issuer or p.issuer).rstrip("/") != str(claims.get("iss", "")).rstrip("/"):
        return "another issuer"
    aud = claims.get("aud")
    audiences = [str(a) for a in aud] if isinstance(aud, list) else ([] if aud is None else [str(aud)])
    if p.client_id not in audiences:
        return "another audience"
    if not nonce or claims.get("nonce") != nonce:
        return "another nonce"
    return None


def _json(status: int, body: dict, cookies: list[str] | None = None) -> BffAnswer:
    return BffAnswer(status, {"Cache-Control": "no-store", "Content-Type": "application/json"}, cookies or [],
                     json.dumps(body, separators=(",", ":")))


def _redirect(location: str, cookies: list[str]) -> BffAnswer:
    return BffAnswer(302, {"Cache-Control": "no-store", "Location": location}, cookies, "")


_shared_store = InMemoryBffSessionStore()
_shared_idp = HttpBffIdentityProvider()


class BffAuthEndpoint:
    def __init__(
        self,
        providers: Callable[[str], BffProvider | None] | None = None,
        store: BffSessionStore | None = None,
        idp: BffIdentityProvider | None = None,
        settings: Callable[[str], str | None] | None = None,
        clock: Callable[[], int] | None = None,
    ) -> None:
        self.settings = settings or env_settings
        self.providers = providers or (lambda id_: bff_provider(id_, self.settings))
        self.store = store if store is not None else _shared_store
        self.idp = idp if idp is not None else _shared_idp
        self.clock = clock or _now_ms
        self._locks = [threading.Lock() for _ in range(64)]

    def handle(self, op: str | None, rq: BffRequest) -> BffAnswer:
        if op is None:
            return _json(404, {"error": "not_found"})
        try:
            method = (rq.method or "").upper()
            if method == "GET" and op.endswith("/login"):
                return self._login(op[: -len("/login")], rq)
            if method == "GET" and op == "callback":
                return self._callback(rq)
            if op in ("refresh", "logout"):
                if method != "POST":
                    return _json(405, {"error": "method_not_allowed"})
                refused = self._csrf_refusal(rq)
                if refused:
                    return refused
                return self._refresh(rq) if op == "refresh" else self._logout(rq)
            return _json(404, {"error": "not_found"})
        except BffFailure as e:
            log.warning("bff: the identity provider failed: %s", e)
            return _json(502, {"error": e.code})

    def _login(self, id_: str, rq: BffRequest) -> BffAnswer:
        provider = self.providers(id_) if _ID.match(id_) else None
        if provider is None:
            return _json(404, {"error": "unknown_provider"})
        site = self.site(rq)
        d = self.idp.discover(provider.issuer)
        state, nonce, verifier = random_token(32), random_token(32), random_token(48)
        redirect_uri = self._redirect_uri(site)
        self.store.save_pending(state, BffPendingLogin(id_, nonce, verifier, redirect_uri,
                                                       same_site(rq.query("returnTo"), site), self.clock()))
        query = {"response_type": "code", "client_id": provider.client_id, "redirect_uri": redirect_uri,
                 "scope": " ".join(provider.scopes), "state": state, "nonce": nonce,
                 "code_challenge": challenge(verifier), "code_challenge_method": "S256"}
        if provider.audience:
            query["audience"] = provider.audience
        return _redirect(with_query(d.authorization_endpoint, query), [cookie(STATE_COOKIE, state, site, "Lax", 600)])

    def _callback(self, rq: BffRequest) -> BffAnswer:
        site = self.site(rq)
        cookies = [cookie(STATE_COOKIE, "", site, "Lax", 0)]
        state = rq.query("state")
        bound = cookie_of(rq.header("Cookie"), STATE_COOKIE)
        pending = self.store.take_pending(state) if state else None
        home = site.origin + site.base + "/"
        if pending is None or self.clock() - pending.created_at > PENDING_TTL_MS:
            return _redirect(with_error(home, "expired"), cookies)
        if not bound or not state or not hmac.compare_digest(bound.encode(), state.encode()):
            return _redirect(with_error(pending.return_to, "state_mismatch"), cookies)
        error = rq.query("error")
        if error:
            return _redirect(with_error(pending.return_to, error if _ERROR_CODE.match(error) else "denied"), cookies)
        code = rq.query("code")
        provider = self.providers(pending.provider_id)
        if not code or provider is None:
            return _redirect(with_error(pending.return_to, "invalid_callback"), cookies)
        try:
            d = self.idp.discover(provider.issuer)
            tokens = self.idp.redeem(provider, d, code, pending.code_verifier, pending.redirect_uri)
        except BffFailure as e:
            log.warning("bff: the authorization code could not be redeemed: %s", e)
            return _redirect(with_error(pending.return_to, "token_error"), cookies)
        problem = id_token_problem(tokens.id_token, provider, d, pending.nonce)
        if problem:
            log.warning("bff: the id token was refused: %s", problem)
            return _redirect(with_error(pending.return_to, "invalid_id_token"), cookies)
        now = self.clock()
        handle = random_token(32)
        max_age = self._positive(SESSION_MAX_AGE, DEFAULT_SESSION_MAX_AGE)
        self.store.save(BffSession(random_token(16), provider.id, hash_handle(handle), None, now,
                                   tokens.access_token, now + tokens.expires_in * 1000, tokens.refresh_token,
                                   tokens.id_token, now, now + max_age * 1000))
        cookies.append(cookie(COOKIE, handle, site, "Strict", max_age))
        return _redirect(pending.return_to, cookies)

    def _refresh(self, rq: BffRequest) -> BffAnswer:
        site = self.site(rq)
        presented = cookie_of(rq.header("Cookie"), COOKIE)
        if not presented:
            return self._no_session(site, "no_session")
        hashed = hash_handle(presented)
        found = self.store.by_handle(hashed)
        if found is None:
            return self._no_session(site, "no_session")
        with self._locks[hash(found.family_id) % len(self._locks)]:
            return self._refresh_locked(hashed, site)

    def _refresh_locked(self, hashed: str, site: _Site) -> BffAnswer:
        session = self.store.by_handle(hashed)
        now = self.clock()
        if session is None or session.expires_at < now:
            if session is not None:
                self.store.delete(session.family_id)
            return self._no_session(site, "no_session")
        provider = self.providers(session.provider_id)
        if provider is None:
            self.store.delete(session.family_id)
            return self._no_session(site, "no_session")
        if hashed != session.current_handle:
            if hashed == session.previous_handle and now - session.rotated_at <= self._grace() * 1000:
                return self._token_answer(session, None, site, now)
            log.warning("bff: a superseded session handle was presented again (provider %s): the session is "
                        "revoked — a copy of the cookie was kept somewhere", session.provider_id)
            self._revoke(provider, session)
            self.store.delete(session.family_id)
            return self._no_session(site, "reuse_detected")
        if session.access_expires_at - now < REFRESH_AHEAD_MS:
            if not session.refresh_token:
                self.store.delete(session.family_id)
                return self._no_session(site, "expired")
            try:
                t = self.idp.refresh(provider, self.idp.discover(provider.issuer), session.refresh_token)
            except BffFailure:
                self.store.delete(session.family_id)
                return self._no_session(site, "expired")
            session = replace(session, access_token=t.access_token, access_expires_at=now + t.expires_in * 1000,
                              refresh_token=t.refresh_token or session.refresh_token,
                              id_token=t.id_token or session.id_token)
        handle = random_token(32)
        session = replace(session, previous_handle=session.current_handle, current_handle=hash_handle(handle),
                          rotated_at=now)
        self.store.save(session)
        return self._token_answer(session, handle, site, now)

    def _token_answer(self, session: BffSession, new_handle: str | None, site: _Site, now: int) -> BffAnswer:
        cookies = ([cookie(COOKIE, new_handle, site, "Strict", max(1, (session.expires_at - now) // 1000))]
                   if new_handle else [])
        return _json(200, {"accessToken": session.access_token,
                           "expiresIn": max(0, (session.access_expires_at - now) // 1000),
                           "provider": session.provider_id}, cookies)

    def _logout(self, rq: BffRequest) -> BffAnswer:
        site = self.site(rq)
        cookies = [cookie(COOKIE, "", site, "Strict", 0)]
        presented = cookie_of(rq.header("Cookie"), COOKIE)
        body: dict[str, str] = {}
        session = self.store.by_handle(hash_handle(presented)) if presented else None
        if session is not None:
            self.store.delete(session.family_id)
            provider = self.providers(session.provider_id)
            if provider is not None:
                self._revoke(provider, session)
                try:
                    d = self.idp.discover(provider.issuer)
                    if d.end_session_endpoint:
                        query: dict[str, str] = {}
                        if session.id_token:
                            query["id_token_hint"] = session.id_token
                        query["post_logout_redirect_uri"] = site.origin + site.base + "/"
                        query["client_id"] = provider.client_id
                        body["endSessionUrl"] = with_query(d.end_session_endpoint, query)
                except BffFailure:
                    pass
        return _json(200, body, cookies)

    def _revoke(self, provider: BffProvider, session: BffSession) -> None:
        try:
            self.idp.revoke(provider, self.idp.discover(provider.issuer), session.refresh_token)
        except Exception:  # noqa: BLE001 — best effort
            pass

    def _csrf_refusal(self, rq: BffRequest) -> BffAnswer | None:
        if rq.header(HEADER) != "1":
            return _json(403, {"error": "missing_header"})
        origin = rq.header("Origin")
        if origin == "null":
            return _json(403, {"error": "foreign_origin"})
        if origin and origin.lower() != self.site(rq).origin and origin not in self._allowed_origins():
            return _json(403, {"error": "foreign_origin"})
        if (rq.header("Sec-Fetch-Site") or "").lower() == "cross-site":
            return _json(403, {"error": "foreign_origin"})
        return None

    def _allowed_origins(self) -> list[str]:
        return [o for o in re.split(r"[,\s]+", self.settings(ALLOWED_ORIGINS) or "") if o]

    def site(self, rq: BffRequest) -> _Site:
        scheme = (rq.scheme or "http").lower()
        host = rq.header("Host")
        if rq.trust_forwarded:
            proto = (rq.header("X-Forwarded-Proto") or "").split(",")[0].strip()
            if re.fullmatch(r"(?i)https?", proto):
                scheme = proto.lower()
            fh = (rq.header("X-Forwarded-Host") or "").split(",")[0].strip()
            if fh:
                host = fh
        if not host or not _HOST.match(host):
            host = "localhost"
        secure_setting = (self.settings(SECURE_COOKIES) or "").strip()
        # Secure by default; only plain http on a loopback host (local development) goes without it,
        # unless mateu.auth.bff.secure-cookies says otherwise (false: the explicit development switch)
        secure = secure_setting.lower() == "true" if secure_setting else scheme == "https" or not is_loopback(host)
        return _Site(f"{scheme}://{host.lower()}", rq.base or "", secure)

    def _redirect_uri(self, site: _Site) -> str:
        configured = (self.settings(REDIRECT_URI) or "").strip()
        return configured or site.origin + site.base + PATH + "/callback"

    def _grace(self) -> int:
        raw = (self.settings(GRACE_SECONDS) or "").strip()
        try:
            return max(0, int(raw)) if raw else DEFAULT_GRACE_SECONDS
        except ValueError:
            return DEFAULT_GRACE_SECONDS

    def _positive(self, key: str, fallback: int) -> int:
        try:
            n = int((self.settings(key) or "").strip())
            return n if n > 0 else fallback
        except ValueError:
            return fallback

    def _no_session(self, site: _Site, error: str) -> BffAnswer:
        return _json(401, {"error": error}, [cookie(COOKIE, "", site, "Strict", 0)])
