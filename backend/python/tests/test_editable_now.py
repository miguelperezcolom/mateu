"""The Python half of ``conformance/lists-in-tabs/editable-now.json``: what is drawn with no input is not the
request's to say, whatever locks it."""

from __future__ import annotations

import inspect
import json
from pathlib import Path
from typing import Annotated, Any
from urllib.parse import urlsplit

import pytest

from mateu_ui import uidl
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.request_context import MateuRequest, bound_request
from mateu_ui.core.route_registry import RouteRegistry
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler, proxy
from mateu_ui.core.yaml_spec_loader import YamlSpecLoader
from mateu_ui.uidl import (
    ComponentTreeSupplier, Crud, Disabled, DisabledUnless, EditableOnlyWhenCreating, EyesOnly, GeneratedValue, Hidden, Notice, PlainText,
    ReadOnly, ReadOnlyUnless, Section, Stereotype, Subresource, Text, action, button, components, markers, read_only, read_only_unless,
    rest_data, security, ui,
)
from mateu_ui.uidl.messages import UserFacingException
from mateu_ui.uidl.suppliers import (
    DisabledSupplier, PostHydrationHandler, ReadOnlySupplier, StereotypeSupplier, VisibilitySupplier,
)

SPEC = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/editable-now.json").read_text(encoding="utf-8")
)
RAN: list[str] = []
LISTED: list[Any] = []


class Row:
    id: str = ""


class Rows(Crud[Row]):
    booking_id: str | None = None

    def fetch(self, search):
        LISTED.append(self.booking_id)
        return []


def _pay(self):
    RAN.append(self.booking_id)


def _page(name: str, marker: Any = None, *bases: type, on_class=lambda c: c, listed: Any = None, **members):
    kind = Annotated[str, marker] if marker is not None else str
    made = type("Now" + name, bases or (object,), {
        "__module__": __name__, "__annotations__": {"booking_id": kind, "rows": Annotated[(Rows, Subresource(), *([listed] if listed else []))], "kept": Annotated[str, ReadOnly()]},
        "booking_id": "A", "kept": "k", "rows": None, "pay": button(enabled_when="state.bookingId == 'B'", disabled_reason="not for [${state.bookingId}]")(_pay), **members,
    })
    made = on_class(rest_data(url="http://up.test/now/${state.bookingId}", proxy=True)(ui("/now/" + name)(made)))
    globals()[made.__name__] = made
    return made


BOSS = {"roles": ("boss",)}
PAGES = {
    "free": _page("free"),
    "readOnly": _page("readOnly", ReadOnly()),
    "plainText": _page("plainText", PlainText()),
    "disabled": _page("disabled", Disabled()),
    "hidden": _page("hidden", Hidden()),
    "generatedValue": _page("generatedValue", GeneratedValue(lambda: "x") if inspect.signature(GeneratedValue).parameters else GeneratedValue()),
    "editableOnlyWhenCreating": _page("editableOnlyWhenCreating", EditableOnlyWhenCreating()),
    "readOnlyUnless": _page("readOnlyUnless", ReadOnlyUnless(**BOSS)),
    "disabledUnless": _page("disabledUnless", DisabledUnless(**BOSS)),
    "eyesOnly": _page("eyesOnly", EyesOnly(**BOSS)),
    "notice": _page("notice", Notice()),
    "text": _page("text", Text()),
    "badgeStereotype": _page("badgeStereotype", Stereotype("badge")),
    "dense": _page("dense", Section("One", dense=True), listed=Section("Two")),
    "propertyList": _page("propertyList", Section("One", property_list=True), listed=Section("Two")),
    "readOnlyClass": _page("readOnlyClass", on_class=read_only),
    "readOnlyUnlessClass": _page("readOnlyUnlessClass", on_class=read_only_unless(**BOSS)),
    "readOnlySupplier": _page("readOnlySupplier", None, ReadOnlySupplier, is_read_only=lambda self, name: name == "booking_id"),
    "visibilitySupplier": _page("visibilitySupplier", None, VisibilitySupplier, is_hidden=lambda self, name: name == "booking_id"),
    "disabledSupplier": _page("disabledSupplier", None, DisabledSupplier, is_disabled=lambda self, name: name == "booking_id"),
    "stereotypeSupplier": _page("stereotypeSupplier", None, StereotypeSupplier, stereotype=lambda self, name: "plainText" if name == "booking_id" else None),
}


class Part:
    ref: str = "A"


@read_only
class ShutPart:
    ref: str = "A"


def _holder(name: str, part: type, *held: Any):
    def __init__(self):
        self.section = part()

    made = type("Now" + name + "Section", (), {
        "__module__": __name__, "__annotations__": {"section": Annotated[(part, *held)] if held else part}, "section": None,
        "__init__": __init__,
    })
    made = rest_data(url="http://up.test/now/${state.section.ref}", proxy=True)(ui("/now/section/" + name)(made))
    globals()[made.__name__] = made
    return made


SECTIONS = {
    "readOnlyField": _holder("readOnlyField", Part, ReadOnly()),
    "readOnlyClass": _holder("readOnlyClass", ShutPart),
    "readOnlyUnlessField": _holder("readOnlyUnlessField", Part, ReadOnlyUnless(**BOSS)),
}


@ui("/now/form")
@rest_data(
    url="http://up.test/form/${state.address}/${state.discount}/${state.two}/${state.three}/${state.left}/${state.right}/${state.broken}",
    proxy=True,
)
class Form(ReadOnlySupplier, PostHydrationHandler):
    other: bool = False
    one: str = ""
    left: str = ""
    right: str = ""
    note: str = ""
    admin: Annotated[bool, ReadOnly()] = False
    confirmed: Annotated[bool, ReadOnly()] = False
    address: str = "home"
    discount: str = "none"
    two: str = "2"
    three: str = "3"
    broken: str = "b"

    def is_read_only(self, field_name):
        if field_name == "broken" and self.note == "fail":
            raise RuntimeError("nobody knows")
        return {
            "address": self.confirmed or not self.other,
            "discount": not self.admin,
            "two": self.one != "go",
            "three": self.two != "go",
            "left": bool(self.right),
            "right": bool(self.left),
        }.get(field_name, False)

    @button
    def confirm(self):
        self.confirmed = True
        return self


@ui("/now/fails")
@rest_data(url="http://up.test/now/${state.bookingId}", proxy=True)
class Fails(PostHydrationHandler):
    booking_id: Annotated[str, ReadOnly()] = "A"
    note: str = ""

    def __setattr__(self, name, value):
        if name == "note" and value == "write":
            raise RuntimeError("it cannot be written")
        super().__setattr__(name, value)

    def on_hydrated(self):
        if self.note == "bound":
            raise RuntimeError("it cannot go on")


@ui("/now/trimmed")
class Trimmed:
    status: Annotated[str, ReadOnly()] = "closed"
    note: str = ""

    @button(enabled_when="state.note.trim() != 'x' && state.status == 'open'")
    def pay(self):
        RAN.append("trimmed")


@ui("/now/tree")
class Tree(ComponentTreeSupplier):
    status: Annotated[str, ReadOnly()] = "closed"
    note: str = ""

    def component(self):
        if self.note == "fail":
            raise RuntimeError("it cannot be drawn")
        return components.Button(label="Pay", action_id="pay", enabled_when="state.status == 'open'")

    @action
    def pay(self):
        RAN.append("tree")


@pytest.fixture()
def asked(monkeypatch):
    paths: list[str] = []

    class Answer:
        status = 200
        headers: dict = {}

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def read(self, *_):
            return b"[]"

    monkeypatch.setattr(proxy, "_open", lambda request, timeout: paths.append(urlsplit(request.full_url).path) or Answer())
    RAN.clear()
    LISTED.clear()
    return paths


@pytest.fixture()
def handler():
    return SyncHandler(MateuRegistry(*PAGES.values(), *SECTIONS.values(), Part, ShutPart, Form, Fails, Trimmed, Tree, Rows))


def _send(handler, cls, route, action="", state=None, parameters=None, roles=()):
    handler.mapper.identity_provider = lambda: security.Identity(name="u", roles=roles)
    with bound_request(MateuRequest(query_params={})):
        return json.loads(handler.handle(RunActionRq(
            route=route, consumed_route="_empty" if cls is not Rows else route.split("?")[0], server_side_type=type_name(cls),
            action_id=action, component_state=state or {}, parameters=parameters or {},
        )).model_dump_json(by_alias=True))


def _walk(node):
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from _walk(value)
    elif isinstance(node, list):
        for value in node:
            yield from _walk(value)


def _states(drawn: dict, name: str, value: Any):
    bare = {k: v for k, v in drawn.items() if k != "_pageSeal"}
    return [{**drawn, name: value}, {**bare, name: value}, {name: value}]


def _calls(handler, asked, cls, route, state, roles=()):
    """Where the source called, or None when a reload was asked for."""
    asked.clear()
    try:
        _send(handler, cls, route, "__restfetch__", state, {"_sourceKind": "data", "_sourceId": ""}, roles)
    except UserFacingException as reload:
        assert "Reload" in str(reload)
        assert asked == []
        return None
    return asked[0]


@pytest.mark.parametrize("kind", [*SPEC["locks"]["kinds"], SPEC["locks"]["free"]])
def test_what_is_drawn_and_what_is_accepted_agree(handler, asked, kind):
    cls, route = PAGES[kind], "/now/" + kind
    page = _send(handler, cls, route)
    free = kind == SPEC["locks"]["free"]
    inputs = [
        n for n in _walk(page)
        if n.get("fieldId") == "bookingId" and not n.get("readOnly") and not n.get("propertyRow") and not n.get("propertyCell") and n.get("stereotype") not in ("plainText", "badge")
    ]
    assert bool(inputs) is (free or kind in ("disabled", "hidden", "disabledUnless", "disabledSupplier")), "drawn"
    drawn = page["fragments"][0]["state"] or {}
    assert _calls(handler, asked, cls, route, drawn) == "/now/A"
    for state in _states(drawn, "bookingId", "B"):
        assert _calls(handler, asked, cls, route, state) in (("/now/B",) if free else ("/now/A", None))
        RAN.clear()
        try:
            _send(handler, cls, route, "pay", state)
        except UserFacingException:
            pass
        assert bool(RAN) is free
        LISTED.clear()
        try:
            island = next(n for n in _walk(_send(handler, cls, route, "", state)) if n.get("serverSideType") == type_name(Rows))
            _send(handler, Rows, island["route"], "search", {**(island.get("initialData") or {}), "page": 0, "size": 10})
        except (UserFacingException, PermissionError, StopIteration):
            pass
        except Exception as refused:  # noqa: BLE001
            assert "Forbidden" in type(refused).__name__, refused
        assert set(LISTED) <= ({"B"} if free else {"A"})


@pytest.mark.parametrize("kind", SPEC["sections"]["kinds"])
def test_a_locked_section_locks_what_it_holds(handler, asked, kind):
    cls, route = SECTIONS[kind], "/now/section/" + kind
    drawn = _send(handler, cls, route)["fragments"][0]["state"]
    assert _calls(handler, asked, cls, route, drawn) == "/now/A"
    bare = {k: v for k, v in drawn.items() if k != "_pageSeal"}
    for state in ({**drawn, "section": {"ref": "B"}}, {**drawn, "section-ref": "B"}, {**bare, "section": {"ref": "B"}}, {"section-ref": "B"}):
        assert _calls(handler, asked, cls, route, state) in ("/now/A", None)


@pytest.mark.parametrize("case", SPEC["unlocks"]["cases"], ids=lambda c: c["name"])
def test_what_unlocks_a_field_is_something_the_user_could_edit(handler, asked, case):
    drawn = _send(handler, Form, "/now/form")["fragments"][0]["state"] if case.get("drawn", True) else {}
    if case.get("after"):
        drawn = _send(handler, Form, "/now/form", case["after"], drawn)["fragments"][0]["state"]
    if not case["token"]:
        drawn.pop("_pageSeal", None)
    asked_for = _calls(handler, asked, Form, "/now/form", {**drawn, **case["state"]})
    assert asked_for == (case["asks"] if case["asks"] is None else "/form/" + case["asks"])


@pytest.mark.parametrize("note", SPEC["fails"]["notes"])
def test_a_page_that_cannot_be_made_of_a_request_leaves_it_nothing_to_say(handler, asked, note):
    drawn = _send(handler, Fails, "/now/fails")["fragments"][0]["state"]
    for state in _states({**drawn, "note": note}, "bookingId", "B"):
        assert _calls(handler, asked, Fails, "/now/fails", {**state, "note": note}) in ("/now/A", None)


def test_what_one_caller_can_edit_is_not_kept_for_another(handler, asked):
    cls, route = PAGES["readOnlyUnless"], "/now/readOnlyUnless"
    for roles, says in ((("boss",), "/now/B"), ((), "/now/A"), (("boss",), "/now/B")):
        drawn = _send(handler, cls, route, roles=roles)["fragments"][0]["state"]
        assert _calls(handler, asked, cls, route, {**drawn, "bookingId": "B"}, roles) == says


def test_a_reason_does_not_say_what_the_user_may_not_see(handler):
    drawn = _send(handler, PAGES["eyesOnly"], "/now/eyesOnly")["fragments"][0]["state"]
    with pytest.raises(UserFacingException) as refused:
        _send(handler, PAGES["eyesOnly"], "/now/eyesOnly", "pay", drawn)
    assert str(refused.value).endswith("not for []")


def test_a_condition_that_fails_does_not_open_a_button(handler):
    for note in (None, {}, [1], 7):
        with pytest.raises(UserFacingException):
            _send(handler, Trimmed, "/now/trimmed", "pay", {"note": note, "status": "open"})
    assert RAN == []


def test_a_page_that_cannot_be_drawn_does_not_open_its_buttons(handler):
    for note in ("", "fail"):
        with pytest.raises(UserFacingException):
            _send(handler, Tree, "/now/tree", "pay", {"note": note, "status": "open"})
    assert RAN == []


@pytest.mark.parametrize("kind", [*SPEC["yaml"]["kinds"], SPEC["yaml"]["free"]])
def test_a_page_with_no_class_locks_too(tmp_path, asked, kind):
    free = kind == SPEC["yaml"]["free"]
    lock = SPEC["yaml"]["lock"].replace("<kind>", kind) if not free else "required: false"
    route = f"now-yaml-{kind}"
    (tmp_path / "routes.yaml").write_text(
        f"type: Routes\nroutes:\n  - {{route: {route}, layout: {route}.yaml, state: {{bookingId: A}}}}\n"
    )
    (tmp_path / f"{route}.yaml").write_text(
        "actions:\n  - id: load\n    restAction:\n"
        '      source: {url: "http://up.test/now/${state.bookingId}", method: GET, proxy: true}\n'
        "layout:\n  type: VerticalLayout\n  content:\n"
        f"    - {SPEC['yaml']['field'].replace('<lock>', lock)}\n"
    )
    handler = SyncHandler(MateuRegistry(Rows), identity_provider=lambda: security.Identity(name="u"))
    handler.routes = RouteRegistry(str(tmp_path))
    handler.yaml_specs = YamlSpecLoader(str(tmp_path), handler.routes)

    def load(state, parameters=None, query=None):
        asked.clear()
        with bound_request(MateuRequest(query_params=query or {})):
            handler.handle(RunActionRq(
                route="/" + route, consumed_route="/" + route, server_side_type="", action_id="__restfetch__",
                component_state=state, parameters={"_sourceKind": "action", "_sourceId": "load", **(parameters or {})},
            ))
        return asked

    assert load({"bookingId": "B"}) == ["/now/B" if free else "/now/A"]
    if not free:
        assert load({}) == ["/now/A"]
        assert load({"bookingId": "A"}, {"bookingId": "B"}) == ["/now/A"]
        assert load({}, query={"bookingId": "B"}) == ["/now/A"]


def test_every_marker_says_whether_it_locks():
    known = {name for kind in ("lock", "sometimes", "no") for name in SPEC["markers"][kind]}
    enums_and_values = {"access", "aggregateFunction", "fieldActionEvent", "groupDisplay", "identity", "panelWidth", "signInProvider", "tabLoad"}
    ours = {
        n[0].lower() + n[1:] for module in (markers, security) for n, c in vars(module).items()
        if inspect.isclass(c) and c.__module__ == module.__name__ and not n.startswith("_")
    }
    assert ours - known - enums_and_values == set(), "say in editable-now.json whether it locks"
    assert uidl is not None
