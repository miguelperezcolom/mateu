"""A crud or listing the page's code builds with its parent and shows through an EmbeddedView (a
dialog, a drawer, a composed page, a dashboard, foldout or item-overview panel, a collection's
detail, a general overview) keeps that parent on its own requests: its search, and a record created
from it, ask the store for the page's parent only."""

from __future__ import annotations

import copy
import json
from typing import Annotated

import pytest

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import (
    CollectionDetail, ComponentTreeSupplier, Crud, Dashboard, Foldout, GeneralOverview, ItemOverview,
    Listing, Panel, button, ui,
)
from mateu_ui.uidl import components as C

ASKED: list[str | None] = []
SAVED: list[str | None] = []


class Guest:
    id: str = ""
    name: str = ""

    def __init__(self, id="", name=""):
        self.id, self.name = id, name


def _of(booking):
    return [Guest(b + "-1", "guest-of-" + b) for b in ([booking] if booking else ["A", "B"])]


class Guests(Crud[Guest]):
    """Everybody's rows when it is given no booking: what a lost parent shows."""

    booking_id: str | None = None

    def fetch(self, search):
        ASKED.append(self.booking_id)
        return _of(self.booking_id)

    def save(self, entity):
        SAVED.append(self.booking_id)
        entity.id = entity.id or "n1"


class GuestList(Listing[Guest]):
    booking_id: str | None = None

    def search(self, request, http=None):
        ASKED.append(self.booking_id)
        return _of(self.booking_id)


@ui("/embedded-parent/guests")
class HeldGuests(Guests):
    pass


@ui("/embedded-parent/guest-list")
class HeldGuestList(GuestList):
    pass


def held():
    h = HeldGuests()
    h.booking_id = "A"
    return h


def held_list():
    h = HeldGuestList()
    h.booking_id = "A"
    return h


@ui("/embedded-parent/dialogs")
class Dialogs:
    note: str = ""

    @button()
    def crud(self):
        return C.Dialog(header_title="Guests", content=C.EmbeddedView(held()))

    @button()
    def listing(self):
        return C.Dialog(header_title="Guests", content=C.EmbeddedView(held_list()))

    @button()
    def drawer(self):
        return C.Drawer(header_title="Guests", content=C.EmbeddedView(held()))


@ui("/embedded-parent/tree")
class Tree(ComponentTreeSupplier):
    def component(self):
        return C.VerticalLayout(content=[C.EmbeddedView(held())])


@ui("/embedded-parent/dashboard")
class Board(Dashboard):
    tile: Annotated[C.Component, Panel("Guests")] = None  # type: ignore[assignment]

    def __init__(self):
        self.tile = C.EmbeddedView(held())


@ui("/embedded-parent/foldout")
class Fold(Foldout):
    over: C.Component = None  # type: ignore[assignment]
    guests: Annotated[C.Component, Panel("Guests")] = None  # type: ignore[assignment]

    def __init__(self):
        self.over, self.guests = C.Text("booking"), C.EmbeddedView(held())


@ui("/embedded-parent/item")
class Item(ItemOverview):
    over: C.Component = None  # type: ignore[assignment]
    guests: Annotated[C.Component, Panel("Guests")] = None  # type: ignore[assignment]

    def __init__(self):
        self.over, self.guests = C.Text("booking"), C.EmbeddedView(held())


@ui("/embedded-parent/collection")
class Bookings(CollectionDetail):
    def rows(self, search=None):
        return [Guest("A", "booking A")]

    def id_of(self, row):
        return row.id

    def title_of(self, row):
        return row.name

    def detail(self, row):
        return C.EmbeddedView(held())


@ui("/embedded-parent/overview")
class Overview(GeneralOverview):
    def switcher_options(self):
        return [("A", "booking A")]

    def load(self, id):
        return Guest("A", "booking A")

    def overview(self, row):
        return C.EmbeddedView(held())


HANDLER = SyncHandler(MateuRegistry(
    HeldGuests, HeldGuestList, Dialogs, Tree, Board, Fold, Item, Bookings, Overview,
))


def _send(route, sst, action="", state=None, params=None, consumed=None):
    return json.loads(HANDLER.handle(RunActionRq(
        route=route, consumed_route=consumed or route, server_side_type=sst, action_id=action,
        initiator_component_id="t", component_state=copy.deepcopy(state or {}), parameters=params or {},
    )).model_dump_json(by_alias=True))


def _walk(node):
    if isinstance(node, dict):
        yield node
        node = list(node.values())
    if isinstance(node, list):
        for child in node:
            yield from _walk(child)


def _rows(answer):
    return sorted({name[-1] for name in json.dumps(answer).split('"') if name.startswith("guest-of-")})


SHAPES = [
    ("dialog-crud", "/embedded-parent/dialogs", Dialogs, "crud", {}),
    ("dialog-listing", "/embedded-parent/dialogs", Dialogs, "listing", {}),
    ("drawer-crud", "/embedded-parent/dialogs", Dialogs, "drawer", {}),
    ("component-tree", "/embedded-parent/tree", Tree, "", {}),
    ("dashboard", "/embedded-parent/dashboard", Board, "", {}),
    ("foldout", "/embedded-parent/foldout", Fold, "", {}),
    ("item-overview", "/embedded-parent/item", Item, "", {}),
    ("collection-detail", "/embedded-parent/collection", Bookings, "view", {"id": "A", "_clickedRow": {"id": "A"}}),
    ("general-overview", "/embedded-parent/overview", Overview, "", {}),
]


@pytest.mark.parametrize(("route", "page", "action", "params"), [s[1:] for s in SHAPES], ids=[s[0] for s in SHAPES])
def test_an_embedded_list_keeps_the_parent_its_page_gave_it(route, page, action, params):
    ASKED.clear()
    SAVED.clear()
    answer = _send(route, type_name(page), action, params=params)
    island = next(n for n in _walk(answer)
                  if n.get("serverSideType") in (type_name(HeldGuests), type_name(HeldGuestList)))
    state = {**(island.get("initialData") or {}), "page": 0, "size": 10, "searchText": ""}
    list_route = island.get("route") or ""
    found = _send(list_route, island["serverSideType"], "search", state, consumed=list_route.split("?")[0])
    assert ASKED == ["A"]
    assert _rows(found) == ["A"]
    if island["serverSideType"] == type_name(HeldGuests):
        for fragment in found.get("fragments") or []:
            state.update(fragment.get("state") or {})
        _send(list_route, island["serverSideType"], "create", {**state, "name": "new guest"},
              consumed=list_route.split("?")[0])
        assert SAVED == ["A"]


def test_a_list_the_page_gives_no_values_is_drawn_as_before():
    answer = _send("/embedded-parent/dialogs", type_name(Dialogs), "crud")
    assert any(n.get("serverSideType") == type_name(HeldGuests) for n in _walk(answer))
    plain = SyncHandler(MateuRegistry(HeldGuests)).mapper.map_embedded_view(HeldGuests())
    assert not plain.initial_data
