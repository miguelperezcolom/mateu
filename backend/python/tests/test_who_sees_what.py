"""conformance/who-sees-what/places.json: every place of a YAML definition where a key says who sees,
changes or runs something. Java, .NET and TypeScript run the same table."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.requests import Request

from mateu_ui.fastapi import add_mateu
from mateu_ui.uidl import Identity, Message, button, components, ui


class PlacesPage:
    open: str = "OPENVAL"
    own: str = "HUSH-own"
    fixed: str = "server"

    @button
    def act(self):
        return Message("HUSH-acted")

    @button
    def tell(self):
        return Message(f"fixed={self.fixed}")



@ui("own-page")
class PlacesOwnPage(PlacesPage):
    pass


class PlacesOwnSubPage(PlacesOwnPage):
    """Nobody uses it: that it is there does not take the route of its parent, nor what the file of it says."""


class PlacesOwnSiblingPage(PlacesOwnPage):
    pass


@ui("own-sub-page")
class PlacesOwnRoutedPage(PlacesOwnPage):
    pass


@ui("other-page")
class PlacesOtherPage:
    name: str = "other"


class Opened:
    cls: type = PlacesPage


def _kept(*held: PlacesPage) -> Message:
    return Message("is-kept" if held and all(one.own == "HUSH-own" and one.fixed == "server" for one in held) else "is-changed")


@ui("holds-field")
class PlacesHoldsField:
    held: PlacesPage

    def __init__(self):
        self.held = Opened.cls()

    @button
    def kept(self):
        return _kept(self.held)


@ui("holds-list")
class PlacesHoldsList:
    many: list[PlacesPage]

    def __init__(self):
        self.many = [Opened.cls()]

    @button
    def kept(self):
        return _kept(*self.many)


class PlacesMiddle:
    held: PlacesPage

    def __init__(self):
        self.held = Opened.cls()


@ui("holds-nested")
class PlacesHoldsNested:
    mid: PlacesMiddle

    def __init__(self):
        self.mid = PlacesMiddle()

    @button
    def kept(self):
        return _kept(self.mid.held)


class PlacesGroup:
    many: list[PlacesPage]

    def __init__(self):
        self.many = [Opened.cls()]


@ui("holds-lists")
class PlacesHoldsLists:
    groups: list[PlacesGroup]

    def __init__(self):
        self.groups = [PlacesGroup()]

    @button
    def kept(self):
        return _kept(*[one for group in self.groups for one in group.many])


@ui("host-page")
class PlacesHostPage:
    name: str = "host"

    @button
    def holder(self):
        return components.Dialog(header_title="d", content=components.EmbeddedView(PlacesHoldsField()))

    @button
    def dialog(self):
        return components.Dialog(header_title="d", content=components.EmbeddedView(Opened.cls()))

    @button
    def drawer(self):
        return components.Drawer(header_title="d", content=components.EmbeddedView(Opened.cls()))


TABLE = json.loads((Path(__file__).parents[3] / "conformance/who-sees-what/places.json").read_text())
CASES = [
    pytest.param(place, key, id=f"{place['place']} | {key}")
    for place in TABLE["places"]
    for key in TABLE["keys"][place["keys"]]
]


@pytest.mark.parametrize(("place", "key"), CASES)
def test_the_key_counts_there(tmp_path, monkeypatch, place, key):
    for name, text in place["files"].items():
        path = tmp_path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text.replace("<key>", key).replace("{page}", f"{__name__}.PlacesPage"))
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    api = FastAPI()

    @api.middleware("http")
    async def who(request: Request, call_next):
        role = request.headers["x-role"]
        request.state.mateu_identity = Identity(name=role, roles=(role,))
        return await call_next(request)

    add_mateu(api, sys.modules[__name__], uploads_secret="s3cret")
    client = TestClient(api, raise_server_exceptions=False)

    def ask(role: str) -> str:
        route = place.get("at", "/p")
        return client.post(
            f"/mateu/v3/sync{route}",
            content=json.dumps({
                "route": route, "consumedRoute": "_empty", "actionId": place.get("action", ""),
                "serverSideType": f"{__name__}.PlacesPage" if place.get("typed") else "",
                "componentState": place.get("state", {}), "appState": {}, "parameters": {}, "initiatorComponentId": "x",
            }),
            headers={"content-type": "application/json", "x-role": role},
        ).text

    assert "HUSH" not in ask("staff")
    if place.get("boss", True):
        assert "HUSH" in ask("boss")


def test_a_lock_that_closes_what_it_is_on_is_said_at_startup(tmp_path, monkeypatch, caplog):
    files = {
        "routes.yaml": "type: Routes\nroutes:\n  - {route: p, readOnlyUnless: boss, layout: page.yaml}\n",
        "page.yaml": "layout:\n  type: VerticalLayout\n  readOnlyUnless: boss\n  content: [{type: Text, text: hi}]\n",
        "acts.yaml": "layout: {type: Text, text: hi}\nactions:\n  - {id: go, disabledUnless: boss}\n",
    }
    for name, text in files.items():
        (tmp_path / name).write_text(text)
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    with caplog.at_level("WARNING", logger="mateu_ui.yaml"):
        add_mateu(FastAPI(), sys.modules[__name__], uploads_secret="s3cret")
    said = [r.getMessage() for r in caplog.records if "Write access: there" in r.getMessage()]
    assert [line.split(" on a route")[0] for line in said] == [
        "acts.yaml: 'disabledUnless'",
        "routes.yaml: 'readOnlyUnless'",
    ]


def test_a_page_file_that_ends_in_yml_is_said_at_startup(tmp_path, monkeypatch, caplog):
    page = "layout: {type: Text, text: hi, eyesOnly: {roles: [boss]}}\n"
    (tmp_path / "partials").mkdir()
    for name in ("ignored.yml", "read.yaml", "named.yml"):
        (tmp_path / name).write_text(page)
    (tmp_path / "partials/part.yml").write_text("- {type: Text, text: hi}\n")
    (tmp_path / "more.yml").write_text("type: Routes\nroutes:\n  - {route: n, layout: named.yml}\n")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    with caplog.at_level("WARNING", logger="mateu_ui.yaml"):
        add_mateu(FastAPI(), sys.modules[__name__], uploads_secret="s3cret")
    assert [r.getMessage() for r in caplog.records if "is not read" in r.getMessage()] == [
        "ignored.yml is not read, so the page and the rules in it do not count: page files end in .yaml. "
        "Rename it to ignored.yaml"
    ]


ANY = TABLE["anyRoute"]


@pytest.mark.parametrize("guard", [g for g in ANY["guards"] if "only" not in g], ids=lambda g: g["guard"])
def test_it_stays_closed_whatever_the_request_names(tmp_path, monkeypatch, guard):
    Opened.cls = PlacesPage if guard["class"] == "page" else PlacesOwnPage
    names = {
        "{host}": f"{__name__}.PlacesHostPage",
        "{holds-field}": f"{__name__}.PlacesHoldsField",
        "{holds-list}": f"{__name__}.PlacesHoldsList",
        "{holds-nested}": f"{__name__}.PlacesHoldsNested",
        "{holds-lists}": f"{__name__}.PlacesHoldsLists",
        "{page}": f"{__name__}.PlacesPage",
        "{class}": f"{__name__}.{Opened.cls.__name__}",
        "{other}": f"{__name__}.PlacesOtherPage",
        "{below}": f"{__name__}.PlacesOwnRoutedPage",
    }
    for name, text in guard["files"].items():
        (tmp_path / name).write_text(text.replace("{page}", names["{page}"]).replace("{class}", names["{class}"]))
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    api = FastAPI()

    @api.middleware("http")
    async def who(request: Request, call_next):
        role = request.headers["x-role"]
        request.state.mateu_identity = Identity(name=role, roles=(role,))
        return await call_next(request)

    add_mateu(api, sys.modules[__name__], uploads_secret="s3cret")
    client = TestClient(api, raise_server_exceptions=False)

    def ask(role: str, route: str, consumed: str, type_: str, action: str, state: dict | None = None) -> str:
        body = {
            "route": route,
            "consumedRoute": consumed,
            "serverSideType": names.get(type_, ""),
            "actionId": action,
            "initiatorComponentId": "x",
            "componentState": state or {},
            "appState": {},
            "parameters": {},
        }
        return client.post(f"/mateu/v3/sync{route}", json=body, headers={"x-role": role}).text

    seen = [
        f"{action or 'read'} at {route!r}, consumed {consumed!r}, type {type_!r}"
        for route in ANY["routes"] + guard.get("routes", [])
        if route != guard.get("open") and route not in guard["skip"]
        for consumed in ANY["consumed"]
        for type_ in ANY["types"]
        for action in ("", "act")
        if "HUSH" in ask("staff", route, consumed, type_, action)
    ]
    assert seen == []
    # a class below it, at a route of its own
    if guard.get("hosted", True):
        assert "HUSH" not in ask("staff", "/own-sub-page", "", "{below}", "")
        assert "OPENVAL" in ask("staff", "/own-sub-page", "", "{below}", "")
        assert "fixed=server" in ask("staff", "/own-sub-page", "", "{below}", "tell", {"fixed": "forged"})
        assert "fixed=forged" in ask("boss", "/own-sub-page", "", "{below}", "tell", {"fixed": "forged"})
        assert "HUSH" not in ask("staff", "/own-sub-page", "", "{below}", "act")
        assert "HUSH-acted" in ask("boss", "/own-sub-page", "", "{below}", "act")
    assert "HUSH-own" in ask("boss", guard["at"], "", "", "")
    assert "HUSH-acted" in ask("boss", guard["at"], "", "{class}", "act")
    for action in ANY["hostActions"]:
        assert "HUSH-own" in ask("boss", "/host-page", "", "{host}", action)
        if guard.get("hosted", True):
            assert "HUSH" not in ask("staff", "/host-page", "", "{host}", action)
    shown = []
    if guard.get("hosted", True):
        for holder in ANY["holders"]:
            at, type_ = holder["at"], holder["type"]
            if "HUSH-own" not in ask("boss", at, "", type_, ""):
                shown.append(f"boss does not see it at {at}")
            if "HUSH" in ask("staff", at, "", type_, ""):
                shown.append(f"staff sees it at {at}")
            for it in ANY["posts"]:
                state = json.loads(json.dumps(holder["state"]).replace('"<it>"', json.dumps(it)))
                if "is-kept" not in ask("staff", at, "", type_, "kept", state):
                    shown.append(f"staff changes it at {at} with {it}")
            state = json.loads(json.dumps(holder["state"]).replace('"<it>"', json.dumps(ANY["changes"])))
            if "is-changed" not in ask("boss", at, "", type_, "kept", state):
                shown.append(f"boss does not change it at {at}")
        if "HUSH" in ask("staff", "/host-page", "", "{host}", ANY["heldIn"]):
            shown.append("staff sees it in the dialog of a page that has it")
        if "HUSH-own" not in ask("boss", "/host-page", "", "{host}", ANY["heldIn"]):
            shown.append("boss does not see it in the dialog of a page that has it")
    assert shown == []
    if guard["class"] != "page":  # one with no route of its own does not run by its name here
        told = "fixed=" in ask("staff", "/host-page", "", "{class}", "tell")
        assert told == guard.get("hosted", True)
        if guard.get("hosted", True):
            forged = {"fixed": "forged"}
            assert "fixed=server" in ask("staff", "/host-page", "", "{class}", "tell", forged)
            assert "fixed=forged" in ask("boss", "/host-page", "", "{class}", "tell", forged)
    if "open" in guard:
        assert "HUSH-acted" in ask("staff", guard["open"], "", "{class}", "act")
