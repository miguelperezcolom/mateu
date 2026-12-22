"""The step-up verifiers Mateu ships beyond the reference ``totp`` (3.4; Java's
``io.mateu.core.infra.security.stepup`` — ``StepUpSecretVault``, ``TotpOverrideStepUpProvider``,
``PinStepUpProvider``, ``OidcStepUpProvider``): the encrypted store the ``totp`` verifier enrols
into, the supervisor overrides with an authenticator code or a PIN, and the re-authentication at
the identity provider. :func:`mateu_ui.core.step_up.providers_of` registers them.

Encryption at rest needs the ``cryptography`` package — an optional extra
(``pip install "mateu-ui[step-up]"``), not a hard dependency of Mateu: without it the verifiers over
a secret repository refuse every answer and say why in the log (once).
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import logging
import os
import secrets as _secrets
import threading
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from ..uidl.step_up import (
    InMemoryStepUpSecretRepository,
    StepUpDirectory,
    StepUpInput,
    StepUpPins,
    StepUpProvider,
    StepUpSecretRepository,
)
from . import idempotency_keys
from . import step_up as gate

try:  # the optional extra "step-up": AES-256-GCM for the secrets at rest
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
except ImportError:  # pragma: no cover - exercised only where the extra is not installed
    AESGCM = None  # type: ignore[assignment,misc]

log = logging.getLogger("mateu_ui.step_up")

PIN_METHOD = "pin"
PIN_OVERRIDE_METHOD = "supervisor-pin"
TOTP_OVERRIDE_METHOD = "supervisor-totp"
OIDC_METHOD = "oidc"

_warned: set[str] = set()


def _error_once(reason: str, message: str, *args: Any) -> None:
    if reason not in _warned:
        _warned.add(reason)
        log.error(message, *args)


def normal(user_id: str | None) -> str:
    """A user id as the store keys it: trimmed, lower-cased."""
    return (user_id or "").strip().lower()


# ── the encrypted store ───────────────────────────────────────────────────────────────────────


class StepUpSecretVault:
    """The per-user TOTP secrets, ENCRYPTED AT REST in the app's :class:`StepUpSecretRepository`:
    AES-256-GCM, a random 96-bit nonce per value, the repository key as associated data (a value
    copied under another user's key does not decrypt). The key is SHA-256 of the setting
    ``mateu.step-up.secret-store-key``; with the demo :class:`InMemoryStepUpSecretRepository` and no
    key set, a random key of the process.

    The stored value is Java's byte for byte — ``base64(0x01 · nonce[12] · ciphertext+tag)`` — so a
    repository written by one backend is read by the other with the same key.

    Keys: ``totp:<user>`` (confirmed) and ``totp-pending:<user>`` (an enrolment waiting for its first
    code, with when it started: it expires after ``PENDING_TTL_SECONDS``). User ids are lower-cased
    and trimmed."""

    PENDING_TTL_SECONDS = 600
    _RANDOM_KEY = os.urandom(32)

    def __init__(self, repository: StepUpSecretRepository):
        self.repository = repository

    def usable(self) -> bool:
        """Whether the vault can encrypt: ``cryptography`` is installed, and a key is set or the
        repository is the in-memory demo one."""
        return self._key() is not None

    def confirmed(self, user_id: str) -> str | None:
        """The user's confirmed secret (Base32), or None."""
        return self._read("totp:" + normal(user_id))

    def pending(self, user_id: str) -> str | None:
        """The secret of the user's enrolment in progress (not expired), or None."""
        key = "totp-pending:" + normal(user_id)
        value = self._read(key)
        if value is None:
            return None
        since, bar, secret = value.partition("|")
        try:
            started = int(since)
        except ValueError:
            return None
        if not bar:
            return None
        if started + self.PENDING_TTL_SECONDS < gate.clock():
            self.repository.delete(key)
            return None
        return secret

    def start_enrolment(self, user_id: str) -> str:
        """Starts an enrolment: a fresh secret, kept as pending."""
        secret = gate.totp_new_secret()
        self._write("totp-pending:" + normal(user_id), f"{gate.clock()}|{secret}")
        return secret

    def confirm(self, user_id: str, secret: str) -> None:
        """The first code matched: the pending secret becomes the user's."""
        self._write("totp:" + normal(user_id), secret)
        self.repository.delete("totp-pending:" + normal(user_id))

    def _read(self, key: str) -> str | None:
        stored = self.repository.load(key)
        if stored is None or not str(stored).strip():
            return None
        k = self._key()
        if k is None:
            return None
        try:
            data = base64.b64decode(stored, validate=True)
            if len(data) < 1 + 12 + 16 or data[0] != 1:
                return None
            return str(AESGCM(k).decrypt(data[1:13], data[13:], key.encode("utf-8")).decode("utf-8"))
        except Exception:  # noqa: BLE001 - tampered, another key, or another user's value: as if none
            # never logs the value
            log.warning("A step-up secret could not be decrypted (wrong %s or tampered value)",
                        gate.SECRET_STORE_KEY)
            return None

    def _write(self, key: str, plain: str) -> None:
        k = self._key()
        if k is None:
            raise RuntimeError(f"{gate.SECRET_STORE_KEY} is not set (or the cryptography package is missing)")
        nonce = os.urandom(12)
        sealed = AESGCM(k).encrypt(nonce, plain.encode("utf-8"), key.encode("utf-8"))
        self.repository.save(key, base64.b64encode(b"\x01" + nonce + sealed).decode("ascii"))

    def _key(self) -> bytes | None:
        if AESGCM is None:
            _error_once(
                "cryptography",
                "Step-up secrets cannot be encrypted: the cryptography package is not installed"
                ' (pip install "mateu-ui[step-up]"). The totp / supervisor-totp verifiers over a'
                " StepUpSecretRepository refuse every answer until it is.",
            )
            return None
        configured = gate.setting(gate.SECRET_STORE_KEY)
        if configured is not None:
            return hashlib.sha256(configured.encode("utf-8")).digest()
        if isinstance(self.repository, InMemoryStepUpSecretRepository):
            return self._RANDOM_KEY
        _error_once(
            "key",
            "Step-up secrets cannot be encrypted: %s is not set (MATEU_STEP_UP_SECRET_STORE_KEY)."
            " The totp / supervisor-totp verifiers over the app's StepUpSecretRepository refuse every"
            " answer until it is.",
            gate.SECRET_STORE_KEY,
        )
        return None


# ── supervisor override with an authenticator code ────────────────────────────────────────────


class TotpOverrideStepUpProvider(StepUpProvider):
    """Supervisor override with an AUTHENTICATOR APP (``supervisor-totp``): another user types their
    id and the current code of their authenticator at the caller's screen; Mateu checks the code
    against THEIR secret in the same encrypted store the ``totp`` verifier enrols into, and asks the
    :class:`StepUpDirectory` who they are (Mateu then checks the ``@step_up`` roles / permissions).
    Their password never travels; a code is accepted once.

    The IdP-friendly override: an OIDC re-authentication would sign the SUPERVISOR into the clerk's
    browser, so the supervisor's second factor is checked server-side instead."""

    method = TOTP_OVERRIDE_METHOD
    input = StepUpInput.credentials
    digits = gate.TOTP_DIGITS

    def __init__(self, repository: StepUpSecretRepository, directory: StepUpDirectory):
        self.vault = StepUpSecretVault(repository)
        self.directory = directory

    def approve(self, user_id: str | None, secret: str, caller: Any) -> Any | None:
        if user_id is None or not self.vault.usable():
            return None
        stored = self.vault.confirmed(user_id)
        # unknown user and wrong code take the same path: compare against a throwaway secret
        matched = gate.TotpStepUpProvider.accepts(stored if stored is not None else gate.totp_new_secret(),
                                                  user_id, secret)
        if not matched or stored is None:
            return None
        return self.directory.find(user_id)


# ── PINs ──────────────────────────────────────────────────────────────────────────────────────


class PinStepUpProvider(StepUpProvider):
    """PIN verifiers over the app's :class:`StepUpPins` (hashed, PBKDF2): ``pin`` — the caller's own
    PIN — and, with a directory, ``supervisor-pin`` — another user's id + PIN (a supervisor
    override; who they are comes from the :class:`StepUpDirectory`). Compared in constant time; an
    unknown user costs the same hash as a known one. Attempts are limited per caller, and an
    approver id is locked out after repeated failures (by ``_step-up-verify``)."""

    def __init__(self, pins: StepUpPins, directory: StepUpDirectory | None = None):
        self.pins = pins
        self.directory = directory
        self.method = PIN_METHOD if directory is None else PIN_OVERRIDE_METHOD
        self.input = StepUpInput.password if directory is None else StepUpInput.credentials

    def approve(self, user_id: str | None, secret: str, caller: Any) -> Any | None:
        who = gate._name(caller) if self.directory is None else user_id
        if who is None or not str(who).strip():
            return None
        stored = self.pins.pin_hash_for(who)
        matched = StepUpPins.matches(stored if stored is not None else StepUpPins.unknown_user_hash(), secret)
        if not matched or stored is None:
            return None
        return caller if self.directory is None else self.directory.find(who)


# ── re-authentication at the identity provider ────────────────────────────────────────────────


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """The token endpoint answers or fails: a redirect is never followed (the code stays here)."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D102, ANN001
        return None


_HTTP = urllib.request.build_opener(_NoRedirect)


class OidcStepUpProvider(StepUpProvider):
    """Step-up delegated to the IDENTITY PROVIDER (``oidc``): the user re-authenticates at the IdP —
    an OpenID Connect authorization request with ``max_age`` (default 0: sign in again now) and
    ``acr_values`` (the IdP's level that demands a second factor) — in a popup the renderer opens;
    the callback hands the authorization response back, and Mateu redeems the code itself and checks
    the ID token before issuing the step-up proof.

    What is checked: the ``state`` was issued here for this caller (signed with the step-up key, five
    minutes); the code is redeemed at the token endpoint with PKCE (S256) and the client's
    credentials; the ID token's ``iss``, ``aud`` / ``azp``, ``exp``, ``nonce`` (derived from the
    state), ``auth_time`` (not before the request, with ``max_age``), ``acr`` (one of the configured
    values) and the user claim (the caller's name). The ID token comes straight from the token
    endpoint over TLS, which OIDC Core §3.1.3.7 accepts in place of checking its signature; Mateu
    refuses a token endpoint that is not ``https`` (but on localhost). Nothing is stored: the PKCE
    verifier and the nonce are derived from the state and the server's key.

    Settings (``mateu.step-up.oidc.*``): ``issuer``, ``client-id``, ``redirect-uri`` (any page of the
    app — the renderer, loaded in the popup, posts the answer back and closes it), and optionally
    ``client-secret``, ``acr-values``, ``max-age``, ``username-claim`` (default
    ``preferred_username``), ``authorization-endpoint`` / ``token-endpoint`` (default: the issuer's
    discovery document).

    For the CURRENT user only: a supervisor override is ``supervisor-totp``."""

    method = OIDC_METHOD
    input = StepUpInput.redirect

    PREFIX = "mateu.step-up.oidc."
    #: Every state this verifier issues starts with it: how a renderer spots its own callback.
    STATE_PREFIX = "msu."
    CLOCK_SKEW_SECONDS = 30

    def __init__(self) -> None:
        self._discovered: dict[str, str | None] | None = None
        self._lock = threading.Lock()
        #: the issuer this instance was made for (a changed setting makes a new one)
        self.issuer = self.setting("issuer")

    @classmethod
    def setting(cls, key: str) -> str | None:
        return gate.setting(cls.PREFIX + key)

    @classmethod
    def configured(cls) -> bool:
        """Whether the settings name an issuer, a client and a redirect URI."""
        return all(cls.setting(k) is not None for k in ("issuer", "client-id", "redirect-uri"))

    @classmethod
    def max_age(cls) -> int:
        return max(0, gate.setting_int(cls.PREFIX + "max-age", 0))

    @staticmethod
    def nonce(state_id: str) -> str:
        return gate._derived("oidc-nonce|" + state_id)

    @staticmethod
    def verifier(state_id: str) -> str:
        # 43 base64url characters: the shortest PKCE code verifier allowed, derived — nothing stored
        return gate._derived("oidc-pkce|" + state_id)

    @staticmethod
    def challenge(verifier: str) -> str:
        return gate._b64(hashlib.sha256(verifier.encode("ascii")).digest())

    @staticmethod
    def secure_enough(url: str | None) -> bool:
        """``https``, or a plain-http IdP on this machine (development)."""
        try:
            parts = urllib.parse.urlsplit(url or "")
            host = parts.hostname or ""
        except ValueError:
            return False
        return parts.scheme.lower() == "https" or host in ("localhost", "127.0.0.1", "::1")

    def redirect_url(self, caller: Any) -> str | None:
        endpoint = self._endpoint("authorization-endpoint", "authorization_endpoint")
        if endpoint is None:
            return None
        state_id = gate._b64(_secrets.token_bytes(16))
        state = self.STATE_PREFIX + gate._sign(
            "|".join(["v1", "o", state_id, gate._sha256(idempotency_keys.caller_of(caller)), str(gate.clock())]))
        parameters = {
            "response_type": "code",
            "client_id": self.setting("client-id"),
            "redirect_uri": self.setting("redirect-uri"),
            "scope": "openid",
            "state": state,
            "nonce": self.nonce(state_id),
            "code_challenge": self.challenge(self.verifier(state_id)),
            "code_challenge_method": "S256",
            "max_age": str(self.max_age()),
        }
        if self.max_age() == 0:
            parameters["prompt"] = "login"
        acr = self.setting("acr-values")
        if acr is not None:
            parameters["acr_values"] = acr
        name = gate._name(caller)
        if name is not None:
            parameters["login_hint"] = name
        return endpoint + ("&" if "?" in endpoint else "?") + urllib.parse.urlencode(parameters)

    def verify(self, response: str, caller: Any) -> bool:
        """``response``: the callback's query string (``code=…&state=…``) as the renderer got it in
        the popup."""
        answer = _query(response)
        state, code = answer.get("state"), answer.get("code")
        if not state or not code or not state.startswith(self.STATE_PREFIX):
            return False
        parts = gate._open(state[len(self.STATE_PREFIX):], "o", 5)
        if parts is None:
            return False
        try:
            issued_at = int(parts[4])
        except ValueError:
            return False
        expected_caller = gate._sha256(idempotency_keys.caller_of(caller))
        if issued_at + gate.CHALLENGE_TTL_SECONDS < gate.clock() or not hmac.compare_digest(
                parts[3].encode("utf-8"), expected_caller.encode("utf-8")):
            return False
        claims = self._redeem(code, parts[2])
        return claims is not None and self.accepts(claims, parts[2], issued_at, caller)

    def _redeem(self, code: str, state_id: str) -> dict[str, Any] | None:
        """The ID token's claims, from the token endpoint; None when the code is not redeemed."""
        endpoint = self._endpoint("token-endpoint", "token_endpoint")
        if endpoint is None or not self.secure_enough(endpoint):
            log.error("The OIDC step-up token endpoint is missing or not https: %s", endpoint)
            return None
        form = urllib.parse.urlencode({
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": self.setting("redirect-uri"),
            "client_id": self.setting("client-id"),
            "code_verifier": self.verifier(state_id),
        }).encode("ascii")
        headers = {"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"}
        secret = self.setting("client-secret")
        if secret is not None:
            # RFC 6749 §2.3.1: each part form-encoded before the Basic credentials are built
            pair = _form_enc(self.setting("client-id") or "") + ":" + _form_enc(secret)
            headers["Authorization"] = "Basic " + base64.b64encode(pair.encode("utf-8")).decode("ascii")
        try:
            with _HTTP.open(urllib.request.Request(endpoint, data=form, headers=headers, method="POST"),
                            timeout=10) as answer:
                body = answer.read()
            id_token = json.loads(body).get("id_token")
            if not isinstance(id_token, str) or len(id_token.split(".")) < 2:
                return None
            payload = id_token.split(".")[1]
            claims = json.loads(base64.urlsafe_b64decode(payload + "=" * ((4 - len(payload) % 4) % 4)))
            return claims if isinstance(claims, dict) else None
        except urllib.error.HTTPError as e:
            # never the body: it may echo the code
            log.info("OIDC step-up: the token endpoint refused the code (HTTP %s)", e.code)
            return None
        except (OSError, ValueError, AttributeError, binascii.Error) as e:
            log.info("OIDC step-up: the code could not be redeemed: %s", type(e).__name__)
            return None

    def accepts(self, claims: dict[str, Any], state_id: str, issued_at: int, caller: Any) -> bool:
        """The claims prove a fresh re-authentication, at the required level, by the caller."""
        now = gate.clock()
        client_id = self.setting("client-id")
        if claims.get("iss") != self.setting("issuer"):
            return _refused("iss")
        aud = claims.get("aud")
        audiences = [str(a) for a in aud] if isinstance(aud, list) else [aud] if isinstance(aud, str) else []
        azp = claims.get("azp")
        if client_id not in audiences or (azp is not None and str(azp) != client_id):
            return _refused("aud")
        if _long(claims.get("exp"), 0) + self.CLOCK_SKEW_SECONDS < now:
            return _refused("exp")
        nonce = claims.get("nonce")
        if not hmac.compare_digest(self.nonce(state_id).encode("utf-8"),
                                   (nonce if isinstance(nonce, str) else "").encode("utf-8")):
            return _refused("nonce")
        auth_time = _long(claims.get("auth_time"), -1)
        if auth_time < 0 or auth_time + self.CLOCK_SKEW_SECONDS < issued_at - self.max_age():
            return _refused("auth_time")
        acr = self.setting("acr-values")
        if acr is not None and str(claims.get("acr", "")) not in acr.split():
            return _refused("acr")
        user = claims.get(self.setting("username-claim") or "preferred_username")
        name = gate._name(caller)
        if not isinstance(user, str) or name is None or user.strip().lower() != name.strip().lower():
            return _refused("user")
        return True

    def _endpoint(self, key: str, discovery_name: str) -> str | None:
        explicit = self.setting(key)
        if explicit is not None:
            return explicit
        return self._discover().get(discovery_name)

    def _discover(self) -> dict[str, str | None]:
        with self._lock:
            if self._discovered is not None:
                return self._discovered
            issuer = self.setting("issuer") or ""
            url = issuer.rstrip("/") + "/.well-known/openid-configuration"
            if not self.secure_enough(url):
                log.error("OIDC step-up: the issuer %s is not https", issuer)
                return {}
            try:
                with _HTTP.open(urllib.request.Request(url, method="GET"), timeout=10) as answer:
                    doc = json.loads(answer.read())
            except (OSError, ValueError) as e:
                log.error("OIDC step-up: no discovery document at %s: %s", url, type(e).__name__)
                return {}
            if not isinstance(doc, dict) or doc.get("issuer") != issuer:
                log.error("OIDC step-up: the discovery document of %s names another issuer", issuer)
                return {}
            self._discovered = {
                "authorization_endpoint": doc.get("authorization_endpoint"),
                "token_endpoint": doc.get("token_endpoint"),
            }
            return self._discovered


_oidc: OidcStepUpProvider | None = None
_oidc_lock = threading.Lock()


def oidc_provider() -> OidcStepUpProvider:
    """The one OIDC verifier (it caches the IdP's discovery document); a new one when the issuer
    setting changed."""
    global _oidc
    with _oidc_lock:
        if _oidc is None or _oidc.issuer != OidcStepUpProvider.setting("issuer"):
            _oidc = OidcStepUpProvider()
        return _oidc


def _refused(claim: str) -> bool:
    log.info("OIDC step-up refused: the ID token's %s does not match", claim)
    return False


def _long(value: Any, fallback: int) -> int:
    if isinstance(value, bool):
        return fallback
    if isinstance(value, (int, float)):
        return int(value)
    if isinstance(value, str):
        try:
            return int(value.strip())
        except ValueError:
            return fallback
    return fallback


def _form_enc(value: str) -> str:
    return urllib.parse.quote_plus(value)


def _query(text: str | None) -> dict[str, str]:
    out: dict[str, str] = {}
    if not text:
        return out
    for pair in (text[1:] if text.startswith("?") else text).split("&"):
        name, eq, value = pair.partition("=")
        if eq and name:
            out[urllib.parse.unquote_plus(name)] = urllib.parse.unquote_plus(value)
    return out
