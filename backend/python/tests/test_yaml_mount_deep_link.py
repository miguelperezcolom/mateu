"""A YAML-only `type: UI` mount at a base path (``basePath: gallery``) whose root route is a
`type: AppShell`: a DEEP LINK to one of its pages and the shell's menu navigation answer the page.

The shell load of /gallery/badge answers the AppShell aimed at ``homeRoute: /badge`` with
``homeConsumedRoute: /gallery``; the renderer then loads the content as told — route ``/badge``
relative to the consumed ``/gallery``. That content load answered "Route not found: /badge": the
mount's pages are registered under their base path (gallery/badge) and the consumed route was not
put back in front (Java resolves it: it mounts the YAML UI at its own base url, routes relative)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.fastapi import add_mateu  # noqa: E402

MODULE = sys.modules[__name__]
SPECS = Path(__file__).resolve().parent / "specs" / "gallery-mount"


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("MATEU_SPECS_DIR", str(SPECS))
    app = FastAPI()
    add_mateu(app, MODULE)
    return TestClient(app, raise_server_exceptions=False)


def _sync(client, path: str, body: dict) -> dict:
    r = client.post(f"/mateu/v3/sync/{path}", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _errors(answer: dict) -> list:
    return [m for m in answer.get("messages") or [] if m.get("variant") == "error"]


def _find(node, key: str):
    """Every value under ``key`` anywhere in the answer."""
    if isinstance(node, dict):
        for k, v in node.items():
            if k == key:
                yield v
            yield from _find(v, key)
    elif isinstance(node, list):
        for v in node:
            yield from _find(v, key)


def _shell(answer: dict) -> dict:
    apps = [m for m in _find(answer, "metadata") if isinstance(m, dict) and "homeRoute" in m]
    assert apps, json.dumps(answer)[:2000]
    return apps[0]


def test_deep_link_shell_then_content_answers_the_page(client):
    # 1. the renderer's shell load of the deep link
    shell = _shell(_sync(client, "gallery/badge", {
        "appState": {}, "initiatorComponentId": "_ux", "consumedRoute": "_empty",
        "route": "/gallery/badge", "actionId": "",
    }))
    assert shell["homeRoute"] == "/badge"
    assert shell["homeConsumedRoute"] == "/gallery"
    # 2. the content load, as the shell told the renderer
    content = _sync(client, "badge", {
        "serverSideType": "", "appState": {}, "initiatorComponentId": "ux__gallery_",
        "consumedRoute": shell["homeConsumedRoute"], "route": shell["homeRoute"], "actionId": "",
    })
    assert not _errors(content), content.get("messages")
    assert content.get("fragments")
    text = json.dumps(content)
    assert "Active" in text and "Overview badge" not in text


def test_menu_navigation_answers_the_page(client):
    shell = _shell(_sync(client, "gallery", {
        "appState": {}, "initiatorComponentId": "_ux", "consumedRoute": "_empty",
        "route": "/gallery", "actionId": "",
    }))
    items = [i for i in _find(shell, "menu") if isinstance(i, list)]
    flat = [s for i in items for s in i for s in [s, *(s.get("submenus") or [])]]
    badge = next(i for i in flat if i.get("label") == "Badge")
    assert badge["route"] == "/gallery/badge" and badge["consumedRoute"] == "/gallery"
    content = _sync(client, "gallery/badge", {
        "serverSideType": "", "appState": {}, "initiatorComponentId": "ux__gallery_",
        "consumedRoute": badge["consumedRoute"], "route": badge["route"], "actionId": "",
    })
    assert not _errors(content), content.get("messages")
    assert "Active" in json.dumps(content)


def test_direct_load_of_the_mount_opens_its_home(client):
    shell = _shell(_sync(client, "gallery", {
        "appState": {}, "initiatorComponentId": "_ux", "consumedRoute": "_empty",
        "route": "/gallery", "actionId": "",
    }))
    route = shell["homeRoute"]
    content = _sync(client, route.strip("/") or "x", {
        "serverSideType": "", "appState": {}, "initiatorComponentId": "ux__gallery_",
        "consumedRoute": shell["homeConsumedRoute"], "route": route, "actionId": "",
    })
    assert not _errors(content), (shell["homeRoute"], content.get("messages"))
    assert "Overview badge" in json.dumps(content)
