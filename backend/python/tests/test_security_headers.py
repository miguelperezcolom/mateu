"""The browser security headers (Java's SecurityHeaders, mateu.security-headers.*): the same
defaults, configurable, on every response of the app."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

fastapi = pytest.importorskip("fastapi")
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from mateu_ui.core.security_headers import from_env, security_headers  # noqa: E402
from mateu_ui.fastapi import add_mateu  # noqa: E402
from mateu_ui.uidl import title, ui  # noqa: E402

MODULE = sys.modules[__name__]

JAVA_STRICT_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:;"
    " font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none';"
    " base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
)


@ui("headers-probe")
@title("Headers probe")
class HeadersProbe:
    name: str = "x"


def test_defaults_match_java():
    h = security_headers()
    assert h["Content-Security-Policy"] == "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
    assert h["X-Content-Type-Options"] == "nosniff"
    assert h["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert h["Cross-Origin-Opener-Policy"] == "same-origin-allow-popups"
    assert "Cross-Origin-Resource-Policy" not in h
    assert "X-Frame-Options" not in h
    assert "camera=(self)" in h["Permissions-Policy"]


def test_strict_policy_on_request():
    assert security_headers({"strict-csp": "true"})["Content-Security-Policy"] == JAVA_STRICT_CSP


def test_configurable():
    h = security_headers({"strict-csp": "true", **from_env({"MATEU_SECURITY_HEADERS_CONNECT_SRC": "https://api.example.com", "MATEU_SECURITY_HEADERS_FRAME_OPTIONS": ""})})
    assert "connect-src 'self' https://api.example.com;" in h["Content-Security-Policy"]
    assert "X-Frame-Options" not in h
    assert security_headers({"enabled": "false"}) == {}


def test_every_response_carries_them():
    app = FastAPI()
    add_mateu(app, MODULE, security_headers={"strict-csp": "true", "script-src": "https://kc.example.com"})

    @app.get("/own")
    def own():
        return fastapi.responses.Response("x", headers={"X-Frame-Options": "DENY"})

    c = TestClient(app)
    api = c.post("/mateu/v3/sync/headers-probe", json={})
    assert "script-src 'self' https://kc.example.com;" in api.headers["content-security-policy"]
    assert api.headers["x-content-type-options"] == "nosniff"
    own_rs = c.get("/own")
    assert own_rs.headers["x-frame-options"] == "DENY"  # the app's own header wins
    assert own_rs.headers["permissions-policy"].startswith("camera=(self)")
