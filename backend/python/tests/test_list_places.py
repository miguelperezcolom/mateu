"""The Python half of the ``places`` and ``children`` of ``conformance/lists-in-tabs/page-kinds.json``: every
place a page can show a list × every kind of list keeps the parent the page gave it, and never answers for
another, nor for none; and a child is saved under it."""

from __future__ import annotations

import contextlib
import json
import re
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import ComponentTreeSupplier, Crud, Listing, Subresource, button, ui
from mateu_ui.uidl.components import Dialog, Drawer, EmbeddedView, VerticalLayout
from mateu_ui.uidl.suppliers import PostHydrationHandler

SPEC = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/page-kinds.json").read_text(encoding="utf-8")
)
STORE: list[str | None] = []
SAVED: list[str] = []


class Row:
    id: str = "r1"


class _Crud(Crud[Row]):
    parent_id: str | None = None

    def fetch(self, search):
        STORE.append(self.parent_id)
        return [Row()]

    def get(self, id):
        STORE.append(self.parent_id)
        return Row()

    def save(self, entity):
        STORE.append(self.parent_id)


class _Listing(Listing[Row]):
    parent_id: str | None = None

    def search(self, request, http=None):
        STORE.append(self.parent_id)
        return [Row()]


@ui("/lists/crud")
class CrudAtHome(_Crud):
    pass


class CrudHomeless(_Crud):
    pass


@ui("/lists/listing")
class ListingAtHome(_Listing):
    pass


class ListingHomeless(_Listing):
    pass


LISTS = {"crud": CrudAtHome, "crud-homeless": CrudHomeless, "listing": ListingAtHome, "listing-homeless": ListingHomeless}


def _of(cls, parent):
    made = cls()
    made.parent_id = parent
    return made


def _pages(cls):
    """The pages that show ``cls``, by place."""
    fed = Annotated[cls, Subresource(context=("parentId",))]

    class SubresourcePage:
        parent_id: str | None = None
        rows: fed = None  # type: ignore[valid-type, assignment]

    class Section:
        parent_id: str | None = None
        rows: fed = None  # type: ignore[valid-type, assignment]

    class SectionPage(PostHydrationHandler):
        parent_id: str | None = None
        section: Section = None  # type: ignore[assignment]

        def on_hydrated(self):
            self.section = _of(Section, self.parent_id)

    class HeldPage(PostHydrationHandler):
        parent_id: str | None = None
        rows: cls = None  # type: ignore[valid-type, assignment]

        def on_hydrated(self):
            self.rows = _of(cls, self.parent_id)

    class TreePage(ComponentTreeSupplier):
        parent_id: str | None = None

        def component(self):
            return VerticalLayout(content=(EmbeddedView(_of(cls, self.parent_id)),))

    class OpeningPage:
        parent_id: str | None = None

        @button
        def dialog(self):
            return Dialog(header_title="d", content=EmbeddedView(_of(cls, self.parent_id)))

        @button
        def drawer(self):
            return Drawer(header_title="d", content=EmbeddedView(_of(cls, self.parent_id)))

        @button
        def returned(self):
            return _of(cls, self.parent_id)

    # evaluated here: the annotations name what this function holds
    SubresourcePage.__annotations__ = {"parent_id": str | None, "rows": fed}
    Section.__annotations__ = {"parent_id": str | None, "rows": fed}
    SectionPage.__annotations__ = {"parent_id": str | None, "section": Section}
    HeldPage.__annotations__ = {"parent_id": str | None, "rows": cls}
    pages = {
        "subresource": SubresourcePage, "held": HeldPage, "section": SectionPage, "dialog": OpeningPage,
        "drawer": OpeningPage, "tree": TreePage, "returned": OpeningPage,
    }
    for page in {*pages.values(), Section}:
        page.__qualname__ = f"{page.__name__}Of{cls.__name__}"
        globals()[page.__qualname__] = page  # where the route table looks a view model up
    return pages, Section


BUILT = {name: _pages(cls) for name, cls in LISTS.items()}
#: what Python draws no list for, and says so: nothing there answers for anybody
NOT_DRAWN = {
    # an island with no route would load the page it is in: refused where it is declared
    "held/crud-homeless", "held/listing-homeless",
    # a list an action answers with is no page of its own
    *(f"returned/{name}" for name in LISTS),
}

#: drawn, but the server knows no page of that type to ask: it says so, and no store is asked
UNREACHABLE = {f"{place}/{kind}-homeless" for place in ("dialog", "drawer", "tree") for kind in ("crud", "listing")}


class Child:
    id: str = ""
    parent_id: str | None = None
    move_to: str | None = None


@ui("/lists/children")
class Children(Crud[Child]):
    parent_id: str | None = None

    def fetch(self, search):
        return []

    def get(self, id):
        child = Child()
        child.id, child.parent_id = id, "A"
        return child

    def save(self, entity):
        entity.id = entity.id or "c1"
        SAVED.append(f"{self.parent_id}/{entity.parent_id}/{entity.move_to}")


class RoutedChildren(Children):
    __mateu_ui__ = None


class Family:
    parent_id: str | None = None
    rows: Annotated[Children, Subresource(context=("parentId",))] = None  # type: ignore[assignment]


class Routes(RouteEntrySupplier):
    def routes(self):
        out = [RouteEntry(route="places/family/:parentId", view_model=type_name(Family)),
               RouteEntry(route="places/family/:parentId/children", view_model=type_name(RoutedChildren))]
        for name, (pages, _section) in BUILT.items():
            for page in set(pages.values()):
                out.append(RouteEntry(route=f"places/{name}/{page.__name__}/:parentId", view_model=type_name(page)))
        return out


@pytest.fixture()
def handler():
    STORE.clear()
    SAVED.clear()
    pages = {page for built, section in BUILT.values() for page in (*built.values(), section)}
    return SyncHandler(MateuRegistry(*LISTS.values(), *pages, Children, RoutedChildren, Child, Family, Routes))


def _send(handler, **rq):
    return json.loads(handler.handle(RunActionRq(**rq)).model_dump_json(by_alias=True))


def _all(tree, key, value):
    if isinstance(tree, dict):
        return ([tree] if tree.get(key) == value else []) + [x for c in tree.values() for x in _all(c, key, value)]
    return [x for c in tree for x in _all(c, key, value)] if isinstance(tree, list) else []


def _drawn(handler, place, name, state):
    page = BUILT[name][0][place]
    route = f"/places/{name}/{page.__name__}/A"
    answer = _send(handler, route=route, consumed_route=route, server_side_type=type_name(page), component_state=state,
                   action_id=place if place in ("dialog", "drawer", "returned") else "")
    STORE.clear()
    found = _all(answer, "serverSideType", type_name(LISTS[name]))
    nodes = [n for n in found if n.get("initialData")]
    if nodes:
        return nodes[0].get("route") or route, nodes[0]["initialData"]
    return (found[0].get("route") or route, {}) if found and "children" in found[0] else None


def _ask(handler, name, drawn):
    route, state = drawn
    _send(handler, route=route, consumed_route=route.split("?")[0], server_side_type=type_name(LISTS[name]),
          action_id="search", component_state=state)


def test_every_place_and_every_list_is_walked():
    assert set(SPEC["places"]["names"]) == set(BUILT["crud"][0])
    assert set(SPEC["places"]["lists"]) == set(LISTS)
    assert SPEC["children"]["from"] == ["embedded", "route"]


@pytest.mark.parametrize("name", LISTS)
@pytest.mark.parametrize("place", SPEC["places"]["names"])
def test_a_list_keeps_the_parent_its_page_gave_it(handler, place, name):
    if f"{place}/{name}" in NOT_DRAWN:
        try:
            assert _drawn(handler, place, name, {}) is None
        except RuntimeError as refused:
            assert "no route of its own" in str(refused)
        return
    drawn = _drawn(handler, place, name, {})
    assert drawn is not None, "the list is drawn"
    if f"{place}/{name}" in UNREACHABLE:
        with contextlib.suppress(MateuForbiddenException):
            _ask(handler, name, drawn)
        assert STORE == []
        return
    _ask(handler, name, drawn)
    assert STORE and set(STORE) == {"A"}
    # without its seal it is refused, or answers for its own parent: never for none
    route, state = drawn
    forged = _drawn(handler, place, name, {"parentId": "B", "section": {"parentId": "B"}})
    for other in ((re.sub(r"&_seal=[^&]*", "", route), {k: v for k, v in state.items() if k != "_seal"}), forged):
        STORE.clear()
        if other is None:
            continue
        with contextlib.suppress(MateuForbiddenException):
            _ask(handler, name, other)
        assert set(STORE) <= {"A"}


@pytest.mark.parametrize(("action", "inner"), [("create", "/new"), ("save", "/c1/edit")])
@pytest.mark.parametrize("where", ["embedded", "route"])
def test_a_child_is_saved_under_the_parent_its_list_is_of(handler, where, action, inner):
    claimed = {"parentId": "B", "moveTo": "B", **({"id": "c1"} if action == "save" else {})}
    if where == "embedded":
        page = _send(handler, route="/places/family/A", consumed_route="_empty", server_side_type=type_name(Family))
        island = next(n for n in _all(page, "serverSideType", type_name(Children)) if n.get("initialData"))
        base, _, query = island["route"].partition("?")
        _send(handler, route=f"{base}{inner}?{query}", consumed_route=base, server_side_type=type_name(Children), action_id=action,
              component_state={**island["initialData"], "_islandRoute": inner, **claimed})
    else:
        base = "/places/family/A/children"
        _send(handler, route=base + inner, consumed_route=base, server_side_type=type_name(RoutedChildren), action_id=action,
              component_state=claimed)
    assert SAVED == ["A/A/B"]
