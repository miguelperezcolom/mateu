"""The server half of a bff sign-in provider (mateu_ui.core.bff_auth): the same cases as Java's
BffAuthEndpointTest and the TypeScript bffAuth.test.ts."""

from __future__ import annotations

import base64
import json
from urllib.parse import parse_qs, urlparse

import pytest

from mateu_ui.core.bff_auth import (
    BffAuthEndpoint,
    BffFailure,
    BffRequest,
    Discovery,
    InMemoryBffSessionStore,
    Tokens,
    _Site,
    hash_handle,
    id_token_problem,
    is_loopback,
    op_of,
    same_site,
)
from mateu_ui.core.sign_in_providers import BffProvider, bff_provider

ISSUER = "https://idp.example/realms/acme"
SSO = BffProvider("sso", ISSUER, "mateu-web", "s3cret", ["openid", "profile"])
DISCOVERY = Discovery(ISSUER, ISSUER + "/auth", ISSUER + "/token", ISSUER + "/logout", ISSUER + "/revoke")


def id_token(iss: str, aud: str, nonce: str | None) -> str:
    claims = json.dumps({"iss": iss, "aud": aud, "nonce": nonce}).encode()
    return "h." + base64.urlsafe_b64encode(claims).rstrip(b"=").decode() + ".sig"


class FakeIdp:
    def __init__(self) -> None:
        self.calls: list[str] = []
        self.revoked: list[str | None] = []
        self.nonce: str | None = None
        self.issued = 0
        self.refuse_refresh = False

    def discover(self, issuer: str) -> Discovery:
        return DISCOVERY

    def redeem(self, p, d, code, verifier, redirect_uri) -> Tokens:
        self.calls.append(f"redeem {code} {redirect_uri}")
        self.issued += 1
        return Tokens(f"access-{self.issued}", "refresh-1", id_token(ISSUER, "mateu-web", self.nonce), 300)

    def refresh(self, p, d, refresh_token) -> Tokens:
        self.calls.append(f"refresh {refresh_token}")
        if self.refuse_refresh:
            raise BffFailure("invalid_grant", "refused")
        self.issued += 1
        return Tokens(f"access-{self.issued}", None, None, 300)

    def revoke(self, p, d, refresh_token) -> None:
        self.revoked.append(refresh_token)


class Env:
    def __init__(self) -> None:
        self.now = 1_000_000_000
        self.settings: dict[str, str] = {}
        self.idp = FakeIdp()
        self.store = InMemoryBffSessionStore(lambda: self.now)
        self.endpoint = BffAuthEndpoint(
            providers=lambda id_: SSO if id_ == "sso" else None,
            store=self.store,
            idp=self.idp,
            settings=self.settings.get,
            clock=lambda: self.now,
        )


@pytest.fixture
def env() -> Env:
    return Env()


def rq(method="GET", query=None, headers=None, scheme="https", base="") -> BffRequest:
    query = query or {}
    h = {"host": "app.example", **{k.lower(): v for k, v in (headers or {}).items()}}
    return BffRequest(method, query.get, lambda n: h.get(n.lower()), scheme, base)


def post(handle, **extra) -> BffRequest:
    headers = {"X-Mateu-Bff": "1", "Origin": "https://app.example", **extra}
    if handle:
        headers["Cookie"] = f"mateu_bff={handle}"
    return rq("POST", headers=headers)


def value_of(cookies, name):
    for c in cookies:
        if c.startswith(name + "="):
            return c[len(name) + 1 : c.index(";")]
    return None


def q_of(url: str) -> dict[str, str]:
    return {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}


def sign_in(env: Env) -> str:
    to_idp = env.endpoint.handle("sso/login", rq(query={"returnTo": "https://app.example/orders?page=2"}))
    q = q_of(to_idp.headers["Location"])
    env.idp.nonce = q["nonce"]
    back = env.endpoint.handle(
        "callback",
        rq(query={"state": q["state"], "code": "the-code"},
           headers={"Cookie": f"mateu_bff_state={value_of(to_idp.cookies, 'mateu_bff_state')}"}),
    )
    assert back.status == 302
    assert back.headers["Location"] == "https://app.example/orders?page=2"
    return value_of(back.cookies, "mateu_bff")


def test_login_sends_the_browser_to_the_provider_with_pkce(env):
    answer = env.endpoint.handle("sso/login", rq(query={"returnTo": "https://app.example/orders"}))
    assert answer.status == 302
    assert answer.headers["Location"].startswith(ISSUER + "/auth?")
    q = q_of(answer.headers["Location"])
    assert q["response_type"] == "code" and q["client_id"] == "mateu-web"
    assert q["redirect_uri"] == "https://app.example/mateu/auth/bff/callback"
    assert q["scope"] == "openid profile" and q["code_challenge_method"] == "S256"
    assert len(q["code_challenge"]) == 43
    assert "s3cret" not in answer.headers["Location"]
    assert answer.cookies[0] == (
        f"mateu_bff_state={q['state']}; Path=/mateu/auth/bff; HttpOnly; SameSite=Lax; Secure; Max-Age=600")
    assert env.endpoint.handle("nope/login", rq()).status == 404
    assert env.endpoint.handle(None, rq()).status == 404


def test_the_callback_sets_an_httponly_strict_handle_the_store_only_knows_hashed(env):
    to_idp = env.endpoint.handle("sso/login", rq(base="/crm"))
    q = q_of(to_idp.headers["Location"])
    assert q["redirect_uri"] == "https://app.example/crm/mateu/auth/bff/callback"
    env.idp.nonce = q["nonce"]
    back = env.endpoint.handle("callback", rq(base="/crm", query={"state": q["state"], "code": "c1"},
                                              headers={"Cookie": f"mateu_bff_state={q['state']}"}))
    assert back.headers["Location"] == "https://app.example/crm/"
    handle = value_of(back.cookies, "mateu_bff")
    assert f"mateu_bff={handle}; Path=/crm/mateu/auth/bff; HttpOnly; SameSite=Strict; Secure; Max-Age=43200" in back.cookies
    assert "Max-Age=0" in back.cookies[0]
    assert env.store.by_handle(handle) is None
    assert env.store.by_handle(hash_handle(handle)) is not None


def test_a_forged_callback_and_a_provider_error(env):
    to_idp = env.endpoint.handle("sso/login", rq(query={"returnTo": "/orders#top"}))
    state = q_of(to_idp.headers["Location"])["state"]
    forged = env.endpoint.handle("callback", rq(query={"state": state, "code": "c"},
                                                headers={"Cookie": "mateu_bff_state=another"}))
    assert forged.headers["Location"] == "https://app.example/orders?mateu_auth_error=state_mismatch#top"
    to_idp = env.endpoint.handle("sso/login", rq(query={"returnTo": "/orders"}))
    state = q_of(to_idp.headers["Location"])["state"]
    cookie = {"Cookie": f"mateu_bff_state={state}"}
    denied = env.endpoint.handle("callback", rq(query={"state": state, "error": "access_denied"}, headers=cookie))
    assert denied.headers["Location"] == "https://app.example/orders?mateu_auth_error=access_denied"
    replay = env.endpoint.handle("callback", rq(query={"state": state, "error": "access_denied"}, headers=cookie))
    assert replay.headers["Location"] == "https://app.example/?mateu_auth_error=expired"


def test_id_token_and_return_to_checks():
    assert id_token_problem(id_token(ISSUER, "mateu-web", "n"), SSO, DISCOVERY, "n") is None
    assert id_token_problem(id_token("https://evil.example", "mateu-web", "n"), SSO, DISCOVERY, "n") == "another issuer"
    assert id_token_problem(id_token(ISSUER, "other", "n"), SSO, DISCOVERY, "n") == "another audience"
    assert id_token_problem(id_token(ISSUER, "mateu-web", "x"), SSO, DISCOVERY, "n") == "another nonce"
    site = _Site("https://app.example", "", True)
    assert same_site("https://evil.example/x", site) == "https://app.example/"
    assert same_site("//evil.example/x", site) == "https://app.example/"
    assert same_site("/\\evil.example", site) == "https://app.example/"
    assert same_site("javascript:alert(1)", site) == "https://app.example/"
    assert same_site("/a?b=1", site) == "https://app.example/a?b=1"
    assert op_of("/crm/mateu/auth/bff/sso/login") == "sso/login"
    assert op_of("/other") is None


def test_refresh_rotates_the_handle(env):
    h1 = sign_in(env)
    first = env.endpoint.handle("refresh", post(h1))
    assert first.status == 200
    assert first.body == '{"accessToken":"access-1","expiresIn":300,"provider":"sso"}'
    h2 = value_of(first.cookies, "mateu_bff")
    assert h2 and h2 != h1
    assert env.endpoint.handle("refresh", post(h2)).status == 200
    assert len(env.idp.calls) == 1


def test_an_expiring_token_is_refreshed_and_a_refusal_ends_the_session(env):
    h1 = sign_in(env)
    env.now += 250_000
    answer = env.endpoint.handle("refresh", post(h1))
    assert '"accessToken":"access-2"' in answer.body
    env.idp.refuse_refresh = True
    env.now += 290_000
    refused = env.endpoint.handle("refresh", post(value_of(answer.cookies, "mateu_bff")))
    assert refused.status == 401 and refused.body == '{"error":"expired"}'
    assert len(env.store) == 0


def test_grace_window_and_reuse_detection(env):
    h1 = sign_in(env)
    h2 = value_of(env.endpoint.handle("refresh", post(h1)).cookies, "mateu_bff")
    env.now += 3_000
    late = env.endpoint.handle("refresh", post(h1))
    assert late.status == 200 and late.cookies == []
    env.now += 11_000
    replay = env.endpoint.handle("refresh", post(h1))
    assert replay.status == 401 and replay.body == '{"error":"reuse_detected"}'
    assert env.idp.revoked == ["refresh-1"]
    assert env.endpoint.handle("refresh", post(h2)).status == 401
    g1 = sign_in(env)
    g2 = value_of(env.endpoint.handle("refresh", post(g1)).cookies, "mateu_bff")
    g3 = value_of(env.endpoint.handle("refresh", post(g2)).cookies, "mateu_bff")
    assert "reuse_detected" in env.endpoint.handle("refresh", post(g1)).body
    assert env.endpoint.handle("refresh", post(g3)).status == 401


def test_csrf_no_session_max_age_and_logout(env):
    h1 = sign_in(env)
    assert env.endpoint.handle("refresh", post(h1, **{"X-Mateu-Bff": ""})).status == 403
    assert env.endpoint.handle("refresh", post(h1, Origin="https://evil.example")).status == 403
    assert env.endpoint.handle("logout", post(h1, Origin="https://evil.example")).status == 403
    assert env.endpoint.handle("refresh", post(h1, Origin="null")).status == 403
    assert env.endpoint.handle("refresh", rq(headers={"X-Mateu-Bff": "1"})).status == 405
    env.settings["mateu.auth.bff.allowed-origins"] = "https://evil.example"
    answer = env.endpoint.handle("refresh", post(h1, Origin="https://evil.example"))
    assert answer.status == 200
    h2 = value_of(answer.cookies, "mateu_bff")
    assert env.endpoint.handle("refresh", post(None)).status == 401
    assert env.endpoint.handle("refresh", post("made-up")).status == 401
    out = env.endpoint.handle("logout", post(h2))
    url = json.loads(out.body)["endSessionUrl"]
    assert url.startswith(ISSUER + "/logout?id_token_hint=")
    assert "post_logout_redirect_uri=https%3A%2F%2Fapp.example%2F" in url and "client_id=mateu-web" in url
    assert "Max-Age=0" in out.cookies[0]
    assert env.endpoint.handle("refresh", post(h2)).status == 401
    env.settings["mateu.auth.bff.session-max-age"] = "60"
    g1 = sign_in(env)
    env.now += 61_000
    assert env.endpoint.handle("refresh", post(g1)).status == 401


def test_secure_cookies_unless_plain_http_on_a_loopback_host_or_the_setting_says_so(env):
    # plain http on a public name: still Secure (the browser then refuses it — use https)
    assert "; Secure" in env.endpoint.handle("sso/login", rq(scheme="http")).cookies[0]
    for local in ("localhost:8080", "127.0.0.1:8594", "[::1]:80", "app.localhost"):
        assert "Secure" not in env.endpoint.handle("sso/login", rq(scheme="http", headers={"Host": local})).cookies[0]
    assert not is_loopback("127.evil.example") and not is_loopback("localhost.evil.example")
    env.settings["mateu.auth.bff.secure-cookies"] = "false"
    assert "Secure" not in env.endpoint.handle("sso/login", rq(scheme="http")).cookies[0]
    env.settings["mateu.auth.bff.secure-cookies"] = "true"
    assert "; Secure" in env.endpoint.handle("sso/login", rq(scheme="http", headers={"Host": "localhost"})).cookies[0]


def test_bff_provider_reads_the_secret_from_the_settings_only():
    settings = {
        "mateu.auth.providers": "sso",
        "mateu.auth.providers.sso.type": "bff",
        "mateu.auth.providers.sso.issuer": ISSUER,
        "mateu.auth.providers.sso.client-id": "mateu-web",
        "mateu.auth.providers.sso.client-secret": "s3cret",
    }
    p = bff_provider("sso", settings.get)
    assert p is not None and p.client_secret == "s3cret" and p.scopes == ["openid", "profile"]
    assert "s3cret" not in repr(p)
    assert bff_provider("other", settings.get) is None


# --- the HTTP client, against a local provider -------------------------------------------------

import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from mateu_ui.core.bff_auth import HttpBffIdentityProvider


@pytest.fixture
def provider_server():
    seen: list[tuple[str, str, str]] = []
    state = {"token_status": 200, "token_body": None, "issuer": None}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):  # quiet
            pass

        def _send(self, status, body):
            data = json.dumps(body).encode() if not isinstance(body, bytes) else body
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            base = f"http://127.0.0.1:{self.server.server_port}"
            if self.path.startswith("/bare/"):
                return self._send(200, {"issuer": base + "/bare"})
            if self.path.startswith("/text/"):
                return self._send(200, b"not json")
            self._send(200, {"issuer": state["issuer"] or base, "authorization_endpoint": base + "/auth",
                             "token_endpoint": base + "/token", "revocation_endpoint": base + "/revoke"})

        def do_POST(self):
            body = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode()
            seen.append((self.path, self.headers.get("Authorization", ""), body))
            if self.path == "/revoke":
                return self._send(500, {})
            self._send(state["token_status"], state["token_body"] or {
                "access_token": "a1", "refresh_token": "r1", "id_token": "i1", "expires_in": 120})

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}", seen, state
    server.shutdown()


def test_the_http_client_discovers_redeems_refreshes_and_revokes(provider_server):
    base, seen, state = provider_server
    idp = HttpBffIdentityProvider()
    p = BffProvider("sso", base, "mateu web", "s3:cret", ["openid"])
    d = idp.discover(base)
    assert d.token_endpoint == base + "/token" and idp.discover(base) is d
    tokens = idp.redeem(p, d, "the-code", "verifier", "https://app.example/cb")
    assert (tokens.access_token, tokens.refresh_token, tokens.id_token, tokens.expires_in) == ("a1", "r1", "i1", 120)
    path, auth, body = seen[0]
    assert path == "/token" and auth == "Basic " + base64.b64encode(b"mateu+web:s3%3Acret").decode()
    assert "grant_type=authorization_code" in body and "code_verifier=verifier" in body
    assert idp.refresh(p, d, "r1").access_token == "a1"
    assert "grant_type=refresh_token" in seen[1][2]
    idp.revoke(p, d, "r1")  # a failing revocation is swallowed
    idp.revoke(p, d, None)
    assert len(seen) == 3
    state["token_status"], state["token_body"] = 400, {"error": "invalid_grant"}
    with pytest.raises(BffFailure) as e:
        idp.refresh(p, d, "r1")
    assert e.value.code == "invalid_grant"
    state["token_status"], state["token_body"] = 200, {"token_type": "Bearer"}
    with pytest.raises(BffFailure) as e:
        idp.refresh(p, d, "r1")
    assert e.value.code == "token_error"
    with pytest.raises(BffFailure) as e:
        idp.discover(base + "/bare/")
    assert e.value.code == "discovery"
    with pytest.raises(BffFailure):
        idp.discover(base + "/text/")
    state["issuer"] = "https://another.example"
    with pytest.raises(BffFailure):
        HttpBffIdentityProvider().discover(base)
    with pytest.raises(BffFailure) as e:
        HttpBffIdentityProvider().discover("http://127.0.0.1:1")
    assert e.value.code == "unreachable"


def test_forwarded_headers_and_odd_requests(env):
    def headers(d):
        return lambda n: d.get(n.lower())

    trusted = BffRequest("GET", {}.get, headers({"host": "internal:8080", "x-forwarded-proto": "https",
                                                 "x-forwarded-host": "app.example"}), "http", "", True)
    assert env.endpoint.site(trusted).origin == "https://app.example"
    ignored = BffRequest("GET", {}.get, headers({"host": "internal:8080", "x-forwarded-proto": "https"}), "http")
    assert env.endpoint.site(ignored).origin == "http://internal:8080"
    weird = BffRequest("GET", {}.get, headers({"host": "bad host/"}), "http")
    assert env.endpoint.site(weird).origin == "http://localhost"
    assert env.endpoint.handle("unknown", rq()).status == 404
    env.settings["mateu.auth.bff.redirect-uri"] = "https://app.example/custom/cb"
    env.settings["mateu.auth.bff.grace-seconds"] = "oops"
    env.settings["mateu.auth.bff.session-max-age"] = "-3"
    assert q_of(env.endpoint.handle("sso/login", rq()).headers["Location"])["redirect_uri"] == "https://app.example/custom/cb"
    h1 = sign_in(env)
    h2 = value_of(env.endpoint.handle("refresh", post(h1)).cookies, "mateu_bff")
    assert env.endpoint.handle("refresh", post(h1)).status == 200  # the default grace, 10 s
    assert h2


def test_a_failing_provider_answers_502_and_a_bad_code_returns_with_token_error(env):
    class Down(FakeIdp):
        def discover(self, issuer):
            raise BffFailure("unreachable", "down")

    down = BffAuthEndpoint(providers=lambda i: SSO, store=env.store, idp=Down(), settings={}.get, clock=lambda: env.now)
    answer = down.handle("sso/login", rq())
    assert answer.status == 502 and answer.body == '{"error":"unreachable"}'

    class Refusing(FakeIdp):
        def redeem(self, *a):
            raise BffFailure("invalid_grant", "no")

    endpoint = BffAuthEndpoint(providers=lambda i: SSO, store=env.store, idp=Refusing(), settings={}.get, clock=lambda: env.now)
    state = q_of(endpoint.handle("sso/login", rq()).headers["Location"])["state"]
    back = endpoint.handle("callback", rq(query={"state": state, "code": "c"}, headers={"Cookie": f"mateu_bff_state={state}"}))
    assert back.headers["Location"] == "https://app.example/?mateu_auth_error=token_error"
    state = q_of(env.endpoint.handle("sso/login", rq()).headers["Location"])["state"]
    env.idp.nonce = "another"
    back = env.endpoint.handle("callback", rq(query={"state": state, "code": "c"}, headers={"Cookie": f"mateu_bff_state={state}"}))
    assert back.headers["Location"] == "https://app.example/?mateu_auth_error=invalid_id_token"
    state = q_of(env.endpoint.handle("sso/login", rq()).headers["Location"])["state"]
    back = env.endpoint.handle("callback", rq(query={"state": state}, headers={"Cookie": f"mateu_bff_state={state}"}))
    assert back.headers["Location"] == "https://app.example/?mateu_auth_error=invalid_callback"
    state = q_of(env.endpoint.handle("sso/login", rq()).headers["Location"])["state"]
    back = env.endpoint.handle("callback", rq(query={"state": state, "error": "Bad Thing!"},
                                              headers={"Cookie": f"mateu_bff_state={state}"}))
    assert back.headers["Location"] == "https://app.example/?mateu_auth_error=denied"
    assert id_token_problem(None, SSO, DISCOVERY, "n").startswith("no id token")
    assert id_token_problem("nodots", SSO, DISCOVERY, "n") == "not a JWT"
    assert id_token_problem("a.!!!.c", SSO, DISCOVERY, "n") == "unreadable claims"


def test_logout_without_a_session_and_a_session_whose_provider_went_away(env):
    out = env.endpoint.handle("logout", post(None))
    assert out.status == 200 and out.body == "{}"
    h1 = sign_in(env)
    gone = BffAuthEndpoint(providers=lambda i: None, store=env.store, idp=env.idp, settings={}.get, clock=lambda: env.now)
    assert gone.handle("refresh", post(h1)).status == 401
    assert len(env.store) == 0
