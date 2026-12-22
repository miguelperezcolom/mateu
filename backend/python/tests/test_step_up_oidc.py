"""The IdP-delegated verifier against a fake identity provider (mirrors Java's
OidcStepUpProviderTest): the authorization URL asks for a fresh re-authentication at the configured
level, and the answer is accepted only for a fresh, matching ID token of the caller, redeemed with
this request's PKCE verifier."""
import base64
import json
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core import step_up as gate  # noqa: E402
from mateu_ui.core import step_up_verifiers as verifiers  # noqa: E402
from mateu_ui.core.request_context import MateuRequest, bound_request  # noqa: E402
from mateu_ui.core.step_up_verifiers import OidcStepUpProvider  # noqa: E402
from mateu_ui.uidl import Identity, Message, button, step_up, ui  # noqa: E402
from mateu_ui.uidl.messages import UserFacingException  # noqa: E402

CLIENT = "mateu-app"
PREFIX = OidcStepUpProvider.PREFIX


class Idp:
    """What the fake IdP was asked and what its token endpoint answers (claims None: HTTP 400)."""

    def __init__(self):
        self.claims = None
        self.redeemed = None
        self.authorization = None


@pytest.fixture
def idp():
    state = Idp()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def _send(self, status, payload=None):
            body = json.dumps(payload).encode() if payload is not None else b""
            self.send_response(status)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path == "/realms/demo/.well-known/openid-configuration":
                self._send(200, {
                    "issuer": state.issuer,
                    "authorization_endpoint": state.issuer + "/protocol/openid-connect/auth",
                    "token_endpoint": state.issuer + "/protocol/openid-connect/token",
                })
            else:
                self._send(404)

        def do_POST(self):
            length = int(self.headers.get("Content-Length") or 0)
            state.redeemed = dict(urllib.parse.parse_qsl(self.rfile.read(length).decode()))
            state.authorization = self.headers.get("Authorization")
            if state.claims is None:
                self._send(400, {"error": "invalid_grant", "code": state.redeemed.get("code")})
                return
            payload = base64.urlsafe_b64encode(json.dumps(state.claims).encode()).decode().rstrip("=")
            self._send(200, {"id_token": "eyJhbGciOiJSUzI1NiJ9." + payload + ".sig"})

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    state.issuer = f"http://127.0.0.1:{server.server_address[1]}/realms/demo"
    thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
    thread.start()
    gate.reset()
    gate.settings = {
        PREFIX + "issuer": state.issuer,
        PREFIX + "client-id": CLIENT,
        PREFIX + "client-secret": "s3cret",
        PREFIX + "redirect-uri": "https://app.example.com/",
        PREFIX + "acr-values": "gold",
    }
    yield state
    server.shutdown()
    server.server_close()
    gate.settings = {}
    gate.clock = lambda: int(time.time())


def ana():
    return Identity(roles=("clerk",), name="ana")


def query(url):
    return dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))


def good_claims(issuer, nonce):
    now = gate.clock()
    return {"iss": issuer, "aud": [CLIENT], "azp": CLIENT, "exp": now + 300, "iat": now, "auth_time": now,
            "nonce": nonce, "acr": "gold", "preferred_username": "ana"}


def callback(state):
    return "state=" + urllib.parse.quote(state, safe="") + "&code=the-code"


def test_the_authorization_url_asks_for_a_fresh_re_authentication_at_the_level(idp):
    provider = OidcStepUpProvider()
    assert OidcStepUpProvider.configured()
    url = provider.redirect_url(ana())
    assert url.startswith(idp.issuer + "/protocol/openid-connect/auth?")
    q = query(url)
    assert {k: q[k] for k in ("response_type", "client_id", "redirect_uri", "scope", "max_age", "prompt",
                              "acr_values", "code_challenge_method", "login_hint")} == {
        "response_type": "code", "client_id": CLIENT, "redirect_uri": "https://app.example.com/",
        "scope": "openid", "max_age": "0", "prompt": "login", "acr_values": "gold",
        "code_challenge_method": "S256", "login_hint": "ana"}
    assert q["state"].startswith(OidcStepUpProvider.STATE_PREFIX)
    assert q["nonce"]
    assert len(OidcStepUpProvider.verifier("x")) == 43


def test_a_fresh_re_authentication_of_the_caller_at_the_level_confirms(idp):
    provider = OidcStepUpProvider()
    q = query(provider.redirect_url(ana()))
    idp.claims = good_claims(idp.issuer, q["nonce"])
    assert provider.verify(callback(q["state"]), ana())
    # the code was redeemed with the PKCE verifier matching the challenge, and the client's secret
    assert OidcStepUpProvider.challenge(idp.redeemed["code_verifier"]) == q["code_challenge"]
    assert (idp.redeemed["code"], idp.redeemed["grant_type"]) == ("the-code", "authorization_code")
    assert idp.authorization == "Basic " + base64.b64encode(f"{CLIENT}:s3cret".encode()).decode()


def test_every_mismatch_refuses(idp):
    provider = OidcStepUpProvider()
    q = query(provider.redirect_url(ana()))
    now = gate.clock()
    good = good_claims(idp.issuer, q["nonce"])
    cases = {
        "another nonce": {"nonce": "x"},
        "another level": {"acr": "silver"},
        "another user": {"preferred_username": "mallory"},
        "another audience": {"aud": "other-app"},
        "another authorized party": {"azp": "other-app"},
        "another issuer": {"iss": "https://evil.example.com"},
        "an old sign-in": {"auth_time": now - 3600},
        "no sign-in time": {"auth_time": None},
        "expired": {"exp": now - 3600},
    }
    for name, change in cases.items():
        idp.claims = {**good, **change}
        assert not provider.verify(callback(q["state"]), ana()), name
    # the code refused by the IdP
    idp.claims = None
    assert not provider.verify(callback(q["state"]), ana())


def test_a_state_issued_to_another_caller_tampered_or_expired_refuses(idp):
    provider = OidcStepUpProvider()
    q = query(provider.redirect_url(ana()))
    idp.claims = good_claims(idp.issuer, q["nonce"])
    bob = Identity(name="bob")
    assert not provider.verify(callback(q["state"]), bob)
    assert not provider.verify(callback(q["state"] + "x"), ana())
    assert not provider.verify("code=the-code", ana())
    assert not provider.verify("error=access_denied&state=" + q["state"], ana())
    issued = gate.clock()
    gate.clock = lambda: issued + gate.CHALLENGE_TTL_SECONDS + 1
    assert not provider.verify(callback(q["state"]), ana())


def test_a_plain_http_token_endpoint_is_refused_but_on_localhost(idp):
    assert OidcStepUpProvider.secure_enough("https://idp.example.com/token")
    assert not OidcStepUpProvider.secure_enough("http://idp.example.com/token")
    assert OidcStepUpProvider.secure_enough("http://localhost:8080/token")
    assert OidcStepUpProvider.secure_enough("http://[::1]:8080/token")
    gate.settings[PREFIX + "token-endpoint"] = "http://idp.example.com/token"
    provider = OidcStepUpProvider()
    q = query(provider.redirect_url(ana()))
    idp.claims = good_claims(idp.issuer, q["nonce"])
    assert not provider.verify(callback(q["state"]), ana())
    assert idp.redeemed is None  # never sent


def test_a_discovery_document_naming_another_issuer_gives_no_endpoint(idp):
    gate.settings[PREFIX + "issuer"] = idp.issuer + "/"  # the document says it without the slash
    assert OidcStepUpProvider().redirect_url(ana()) is None
    gate.settings[PREFIX + "issuer"] = "http://idp.example.com/realms/demo"  # not https, not local
    assert OidcStepUpProvider().redirect_url(ana()) is None


# ── through _step-up-verify ─────────────────────────────────────────────────────────────────


@ui("oidc-desk")
class OidcDesk:
    @button()
    @step_up(method="oidc")
    def pay(self):
        return Message("Paid")


MODULE = sys.modules[__name__]


def run(rq, proof=None):
    headers = {gate.HEADER.lower(): proof} if proof else {}
    h = SyncHandler(MateuRegistry(MODULE), identity_provider=ana)
    h.step_up_providers = gate.providers_of([])
    with bound_request(MateuRequest(headers=headers)):
        return h.handle(rq, "")


def pay():
    return RunActionRq(route="oidc-desk", consumed_route="oidc-desk", action_id="pay",
                       server_side_type=type_name(OidcDesk), initiator_component_id="cmp-1", component_state={})


def test_the_challenge_carries_the_url_and_the_callback_answer_gives_a_proof(idp):
    challenge = next(c for c in run(pay()).commands if c.type == "StepUpRequired").data
    assert (challenge["method"], challenge["input"]) == ("oidc", "redirect")
    assert "digits" not in challenge and "enrolment" not in challenge
    q = query(challenge["url"])
    idp.claims = good_claims(idp.issuer, q["nonce"])
    # the callback's query string, with the extras an IdP adds (longer than a typed answer may be)
    response = callback(q["state"]) + "&session_state=" + "s" * 1500
    verified = run(RunActionRq(route="oidc-desk", action_id=gate.VERIFY_ACTION, server_side_type=type_name(OidcDesk),
                               parameters={"challenge": challenge["challenge"], "response": response}))
    proof = verified.fragments[0].data["_stepUp"]["proof"]
    assert [m.text for m in run(pay(), proof).messages] == ["Paid"]
    assert verifiers.oidc_provider() is verifiers.oidc_provider()


def test_without_its_settings_there_is_no_oidc_verifier(idp):
    gate.settings = {}
    assert not OidcStepUpProvider.configured()
    with pytest.raises(UserFacingException) as refused:
        run(pay())
    assert gate.UNAVAILABLE_TEXT in str(refused.value)
