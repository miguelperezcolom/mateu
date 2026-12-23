"""The Python half of ``conformance/lists-in-tabs/host-shapes.json``: what a page fixes for a list it
embeds is the server's, however the page comes to be drawn. Java, .NET and TypeScript walk the same
shapes."""

from __future__ import annotations

import copy
import json
import re
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core import scope_seals
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, EditableView, Inline, Subresource, button, rest_listing, ui
from mateu_ui.uidl.suppliers import PostHydrationHandler

SPEC = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/host-shapes.json").read_text(encoding="utf-8")
)
STORE: list[str | None] = []
HYDRATED: list[str | None] = []


class Row:
    id: str = "r1"
    name: str = "row"


class OfParent(Crud[Row]):
    parent_id: str | None = None

    def fetch(self, search):
        STORE.append(self.parent_id)
        return [Row()]

    def get(self, id):
        return Row()

    def save(self, entity):
        STORE.append(self.parent_id)

    def delete(self, id):
        STORE.append(self.parent_id)


@ui("/shapes/of-record")
class OfRecord(OfParent):
    pass


@ui("/shapes/of-section")
class OfSection(OfParent):
    pass


@ui("/shapes/held")
class Held(OfParent):
    pass


class Parent:
    id: str = "7"
    parent_id: str = "7"
    list: Annotated[OfRecord, Subresource(context=("parentId",))] = None  # type: ignore[assignment]


@ui("/shapes/parents")
class Parents(Crud[Parent]):
    def fetch(self, search):
        return [Parent()]

    def get(self, id):
        return Parent()


class Section:
    parent_id: str = "7"
    list: Annotated[OfSection, Subresource(context=("parentId",))] = None  # type: ignore[assignment]


@ui("/shapes/section-page")
class SectionPage:
    title: str = "section"
    section: Section = Section()


def _held(cls):
    value = cls()
    value.parent_id = "7"
    return value


@ui("/shapes/held-page")
class HeldPage:
    title: str = "held"
    list: Held = None  # type: ignore[assignment]

    def __init__(self):
        self.list = _held(Held)


# ── a list whose rows the server asks another service for ──────────────────────
@ui("/shapes/proxied")
@rest_listing(url="https://rows.example.com/parents/${state.parentId}/rows", proxy=True)
class Proxied(OfParent):
    pass


@ui("/shapes/proxied-page")
class ProxiedPage:
    title: str = "proxied"
    list: Proxied = None  # type: ignore[assignment]

    def __init__(self):
        self.list = _held(Proxied)


# ── a crud both in a tab and under its parent's route ──────────────────────
class Routed(OfParent):
    pass


class RoutedHost:
    parent_id: str | None = None
    list: Annotated[Routed, Subresource(context=("parentId",))] = None  # type: ignore[assignment]


class Routes(RouteEntrySupplier):
    def routes(self):
        return [
            RouteEntry(route="shapes/hosts/:parentId", view_model=type_name(RoutedHost)),
            RouteEntry(route="shapes/by-route/:parentId", view_model=type_name(Section)),
            RouteEntry(route="shapes/by-route/:parentId/rows", view_model=type_name(Routed)),
        ]


# ── an editable view that takes part in its host's save ───────────────────────
class Doc:
    number: str = ""


@ui("/shapes/doc-view")
class DocView(EditableView[Doc, Doc], PostHydrationHandler):
    parent_id: str | None = None

    def on_hydrated(self):
        HYDRATED.append(self.parent_id)

    def view(self):
        STORE.append(self.parent_id)
        return Doc()

    def editor(self):
        return Doc()

    def save(self, editor):
        STORE.append(self.parent_id)


@ui("/shapes/doc-page")
class DocPage:
    title: str = "doc"
    doc: Annotated[DocView, Inline(participates_in_host_save=True)] = None  # type: ignore[assignment]

    def __init__(self):
        self.doc = _held(DocView)

    @button
    def store(self):
        pass


#: shape → (the page's route, the list)
SHAPES = {
    "record": ("/shapes/parents/7", OfRecord),
    "section": ("/shapes/section-page", OfSection),
    "held": ("/shapes/held-page", Held),
}


@pytest.fixture(autouse=True)
def clear():
    STORE.clear()
    HYDRATED.clear()
    # each test meets a process that has drawn nothing yet: what is known is what is declared
    getattr(scope_seals, "_drawn", {}).clear()
    scope_seals._names_cache.clear()


def _handler():
    return SyncHandler(MateuRegistry(Parents, SectionPage, HeldPage, DocPage, DocView, ProxiedPage, Proxied, OfRecord, OfSection, Held, Routes))


def _send(handler, **rq):
    return json.loads(handler.handle(RunActionRq(**rq)).model_dump_json(by_alias=True))


def _all(tree, key, value):
    if isinstance(tree, dict):
        found = [tree] if tree.get(key) == value else []
        return found + [x for child in tree.values() for x in _all(child, key, value)]
    return [x for child in tree for x in _all(child, key, value)] if isinstance(tree, list) else []


def _island(handler, page, cls):
    islands = _all(_send(handler, route=page, consumed_route="_empty"), "serverSideType", type_name(cls))
    return next(n for n in islands if "_seal" in (n.get("initialData") or {}))


def _with_seal(route: str, state: dict, how: str | None):
    seal = state.get("_seal")
    if how == "stripped":
        state.pop("_seal")
        return re.sub(r"&_seal=[^&]*", "", route)
    if how == "tampered":
        body, _, signature = seal.partition(".")
        seal = body + "." + ("A" if signature[0] != "A" else "B") + signature[1:]
        state["_seal"] = seal
        return re.sub(r"&_seal=[^&]*", f"&_seal={seal}", route)
    return route


def test_every_shared_shape_is_walked():
    assert set(SPEC["shapes"]) == set(SHAPES)


@pytest.mark.parametrize("shape", SPEC["shapes"])
@pytest.mark.parametrize("case", SPEC["cases"], ids=[c["name"] for c in SPEC["cases"]])
def test_the_parent_is_the_pages(shape, case):
    handler = _handler()
    page, cls = SHAPES[shape]
    island = _island(handler, page, cls)
    state = copy.deepcopy(island["initialData"])
    assert state["parentId"] == "7"
    base = island["route"].split("?")[0]
    route = _with_seal(island["route"], state, case.get("seal"))
    if case.get("own"):
        route, state = base, {}
        getattr(scope_seals, "_drawn", {}).clear()  # also for a process that never drew the page
    state.update(copy.deepcopy(case.get("state", {})))
    STORE.clear()
    rq = dict(route=route, consumed_route=base, server_side_type=type_name(cls), action_id="search", component_state=state)
    if case.get("refused"):
        with pytest.raises(MateuForbiddenException):
            _send(handler, **rq)
        assert STORE == []
        return
    _send(handler, **rq)
    assert set(STORE) == {case["parent"]}


@pytest.mark.parametrize("state", SPEC["pageStates"]["states"], ids=json.dumps)
def test_the_pages_own_request_does_not_say_what_the_list_is_about(state):
    answer = _send(
        _handler(), route="/shapes/held-page", consumed_route="/shapes/held-page",
        server_side_type=type_name(HeldPage), component_state=state,
    )
    drawn = [n["initialData"] for n in _all(answer, "serverSideType", type_name(Held)) if n.get("initialData")]
    assert [d["parentId"] for d in drawn if "_seal" in d] == ["7"]


def test_a_call_the_server_makes_for_the_list_names_the_pages_parent(monkeypatch):
    handler = _handler()
    monkeypatch.setattr(handler, "_fetch_proxy", lambda source, state: STORE.append(state.get("parentId")) or [])
    island = _island(handler, "/shapes/proxied-page", Proxied)
    state = {**island["initialData"], "parentId": "8"}
    rq = dict(
        consumed_route="/shapes/proxied", server_side_type=type_name(Proxied), action_id="__restfetch__",
        parameters={"_sourceKind": "rows", "_sourceId": "crud", "parentId": "8"}, component_state=state,
    )
    STORE.clear()
    _send(handler, route=island["route"], **rq)
    assert STORE == ["7"]
    STORE.clear()
    state.pop("_seal")
    with pytest.raises(MateuForbiddenException):
        _send(handler, route=re.sub(r"&_seal=[^&]*", "", island["route"]), **rq)
    assert STORE == []


def test_a_list_under_its_parents_route_keeps_it():
    _send(
        _handler(), route="/shapes/by-route/9/rows", consumed_route="/shapes/by-route/9/rows",
        server_side_type=type_name(Routed), action_id="search", component_state={"parentId": "8"},
    )
    assert STORE == ["9"]


def test_an_editable_view_the_page_holds_is_the_pages():
    handler = _handler()
    island = _island(handler, "/shapes/doc-page", DocView)
    state = {**island["initialData"], "parentId": "8"}
    state.pop("_hostSave", None)
    STORE.clear()
    HYDRATED.clear()
    route = re.sub(r"&_hostSave=[^&]*", "", island["route"])
    answer = _send(handler, route=route, consumed_route="/shapes/doc-view", server_side_type=type_name(DocView), component_state=state)
    assert STORE == ["7"]
    assert "8" not in HYDRATED
    # the seal goes on with the view's own pages
    assert _all(answer, "serverSideType", type_name(DocView))[0]["initialData"]["_seal"] == state["_seal"]
    state.pop("_seal")
    STORE.clear()
    with pytest.raises(MateuForbiddenException):
        _send(handler, route="/shapes/doc-view?_embeddedMediator=1", consumed_route="/shapes/doc-view", server_side_type=type_name(DocView), action_id="save", component_state=state)
    assert STORE == []


def test_an_island_saved_with_its_host_is_the_hosts():
    handler = _handler()
    posted = {**_island(handler, "/shapes/doc-page", DocView)["initialData"], "parentId": "8", "number": "X1"}
    STORE.clear()
    rq = dict(route="/shapes/doc-page", consumed_route="/shapes/doc-page", server_side_type=type_name(DocPage), action_id="store")
    _send(handler, **rq, component_state={"_islands": {"doc": posted}})
    assert STORE[0] == "7" and "8" not in STORE
    STORE.clear()
    posted.pop("_seal")
    posted.pop("_embeddedMediator")
    with pytest.raises(MateuForbiddenException):
        _send(handler, **rq, component_state={"_islands": {"doc": posted}})
    assert STORE == []
