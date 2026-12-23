"""The recipe of the sign-in guide for FastAPI, run as the guide prints it: nobody opens a page or runs an action
without signing in, under any mount and however the address is written."""

from __future__ import annotations

import http.client
import json
import socket
import threading
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from mateu_ui.fastapi import add_mateu, identity_from_claims
from mateu_ui.uidl import button, ui
from mateu_ui.uidl.security import Identity

# Absent from the lowest-dependencies job; the other Python jobs have it and run this file.
uvicorn = pytest.importorskip("uvicorn")

GUIDE = (Path(__file__).resolve().parents[3] / "doc/src/content/docs/deploy/sign-in.mdx").read_text(encoding="utf-8")
RAN: list[str] = []


@ui("")
class SignInHome:
    note: str = "home"

    @button()
    def go(self) -> None:
        RAN.append("home")


@ui("")
class SignInAdmin:
    note: str = "admin"

    @button()
    def go(self) -> None:
        RAN.append("admin")


class _NoToken(Exception):
    pass


def _decode(token, key, **_):
    if token != "good":
        raise _NoToken(token)
    return {"sub": "alice", "preferred_username": "alice"}


def _recipe(title: str) -> str:
    start = GUIDE.index("\n", GUIDE.index(f'title="{title}"')) + 1
    return GUIDE[start:GUIDE.index("```", start)]


@pytest.fixture(scope="module")
def port():
    app = FastAPI()
    # the one thing the test stands in for: PyJWT and the issuer's keys
    jwt = SimpleNamespace(
        PyJWKClient=lambda url: SimpleNamespace(get_signing_key_from_jwt=lambda token: SimpleNamespace(key="k")),
        decode=_decode, PyJWTError=_NoToken,
    )
    exec(compile(_recipe("main.py (FastAPI)"), "sign-in.mdx", "exec", flags=0), {
        "app": app, "jwt": jwt, "Request": Request, "Identity": Identity, "JSONResponse": JSONResponse,
        "identity_from_claims": identity_from_claims, "__name__": __name__,
    })
    app.add_api_route("/own/thing", lambda: "ran", methods=["PUT", "PATCH", "DELETE"])
    add_mateu(app, SignInAdmin, base_url="/area/admin")
    add_mateu(app, SignInHome)
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        number = free.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=number, log_level="error"))
    threading.Thread(target=server.run, daemon=True).start()
    for _ in range(200):
        if server.started:
            break
        time.sleep(0.05)
    yield number
    server.should_exit = True


def _send(port: int, method: str, address: str, token: str | None = None, action: str = "", host: str | None = None) -> tuple[int, str]:
    body = json.dumps({"route": "", "consumedRoute": "" if action else "_empty", "actionId": action, "componentState": {}, "parameters": {}, "appState": {}, "initiatorComponentId": "x"}) if method == "POST" else None
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
    headers = {"Content-Type": "application/json"} if body else {}
    connection.request(method, address, body, headers | ({"Authorization": "Bearer " + token} if token else {}) | ({"Host": host} if host else {}))
    answer = connection.getresponse()
    return answer.status, answer.read().decode("utf-8", "replace")


@pytest.mark.parametrize("mount", ["", "/area/admin"])
def test_only_signed_in_callers_open_or_run_anything(port, mount):
    for call in ("/mateu/v3/sync/_no_route", "/mateu/v3/sse/_no_route"):
        for token in (None, "bad"):
            assert _send(port, "POST", mount + call, token)[0] == 401
        status, page = _send(port, "POST", mount + call, "good")
        assert status == 200 and "fragments" in page
    RAN.clear()
    assert _send(port, "POST", mount + "/mateu/v3/sync/_no_route", "good", "go")[0] == 200
    assert len(RAN) == 1
    RAN.clear()
    up = ("../../..", "%2e%2e/%2e%2e/%2e%2e", "..%2f..%2f..")
    for address in (
        *(mount + path for path in (
            "/mateu/v3/sync", "/mateu/v3/sync/_no_route/", "/mateu/v3/sync/mateu/v3/manifest",
            "/mateu/v3/sync/mateu/v3/pwa/register.js", "/mateu/v3/sync/mateu/auth/bff/refresh", "/mateu/%763/sync/_no_route",
            "/m%61teu/v3/sync/_no_route", "/mateu//v3/sync/_no_route", "/mateu;x=1/v3/sync/_no_route",
            "/x/../mateu/v3/sync/_no_route", "/mateu/v3/pwa/../sync/_no_route", "/MATEU/v3/sync/_no_route",
        )),
        "/" + mount + "/mateu/v3/sync/_no_route",
        *(f"/mateu/auth/bff/{path}{mount}/mateu/v3/sync/_no_route" for path in up),
    ):
        status, answer = _send(port, "POST", address, action="go")
        assert status >= 400 and "fragments" not in answer, address
    # the address is the one asked for, never one a Host header spells
    status, answer = _send(port, "POST", mount + "/mateu/v3/sync/_no_route", action="go", host="localhost/mateu/auth/bff/x?")
    assert status >= 400 and "fragments" not in answer
    assert RAN == []
    for method in ("PUT", "PATCH", "DELETE"):
        assert _send(port, method, "/own/thing")[0] == 401
        assert _send(port, method, "/own/thing", "good")[0] == 200
    for load in ("/mateu/v3/manifest", "/mateu/v3/pwa/register.js"):
        assert _send(port, "GET", mount + load)[0] == 200
    assert _send(port, "POST", "/mateu/auth/bff/refresh")[0] != 401
