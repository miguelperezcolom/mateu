"""The Python half of ``conformance/lists-in-tabs/journey.json``: New, open, Edit, Cancel, Back and
Save in a list embedded in a page's tab. Java, .NET and TypeScript walk the same steps."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import (
    Creatable, Crud, Editable, Listing, Navigable, ReadOnly, SearchRequest, Subresource, title, ui,
)

SPEC = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/journey.json").read_text(encoding="utf-8")
)

FORGED = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/forged-scope.json").read_text(encoding="utf-8")
)

BY_BOOKING: dict[str, dict[str, "Guest"]] = {}
SAVED: list[dict[str, str]] = []
#: every call the lists make to their store
STORE: list[str] = []


class Guest:
    id: str = ""
    name: str = ""

    def __init__(self, id="", name=""):
        self.id, self.name = id, name


def _rows(booking):
    STORE.append("rows")
    return [g for b, rows in BY_BOOKING.items() if booking in (None, b) for g in rows.values()]


def _find(id):
    STORE.append("find")
    return next((g for g in _rows(None) if g.id == id), None)


def _save(booking, guest):
    STORE.append("save")
    guest.id = guest.id or f"g{10 + len(SAVED)}"
    SAVED.append({"bookingId": booking, "name": guest.name})
    BY_BOOKING.setdefault(booking, {})[guest.id] = guest
    return guest.id


class OfBooking(Crud[Guest]):
    """Whose rows: the booking its page fixes, or none when it has its own route."""

    booking_id: str | None = None

    def fetch(self, search):
        return _rows(self.booking_id)

    def get(self, id):
        return _find(id)

    def save(self, entity):
        _save(self.booking_id, entity)

    def delete(self, id):
        STORE.append("delete")


@ui("/conformance/lists-in-tabs/guests")
@title("Guests")
class Guests(OfBooking):
    pass


@title("Notes")
class Notes(OfBooking):
    pass


@title("Calls")
class Calls(Listing[Guest], Navigable[Guest, str], Editable[Guest, str], Creatable[Guest, str]):
    """The same with a capability listing."""

    booking_id: str | None = None

    def search(self, request: SearchRequest):
        return _rows(self.booking_id)

    def view(self, id):
        return _find(id)

    def edit(self, id):
        return copy.copy(_find(id))

    def save(self, editor):
        return _save(self.booking_id, editor)

    def creation_form(self):
        return Guest()

    def create(self, form):
        return _save(self.booking_id, form)


@title("Booking")
class BookingPage:
    booking_id: Annotated[str | None, ReadOnly()] = None
    guests: Annotated[Guests, Subresource(tab="guests", context=("bookingId",))] = None  # type: ignore[assignment]
    notes: Annotated[Notes, Subresource(tab="notes", context=("bookingId",))] = None  # type: ignore[assignment]
    calls: Annotated[Calls, Subresource(tab="calls", context=("bookingId",))] = None  # type: ignore[assignment]


class Routes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route="conformance/lists-in-tabs/bookings/:bookingId", view_model=type_name(BookingPage))]


def _all(tree, key, value):
    """Every object of the tree whose ``key`` is ``value``."""
    found = []
    if isinstance(tree, dict):
        if tree.get(key) == value:
            found.append(tree)
        tree = list(tree.values())
    if isinstance(tree, list):
        for child in tree:
            found.extend(_all(child, key, value))
    return found


class Tab:
    """What a browser does with a list in a tab: loads it, presses its buttons, follows its moves."""

    def __init__(self, crud):
        self.handler = SyncHandler(MateuRegistry(Guests, Notes, Calls, BookingPage, Routes))
        self.type = type_name(crud)
        self.seed: dict = {}
        self.state: dict = {}
        self.page = None
        self.rows: list[str] = []
        self.commands: list[str] = []

    def open(self, host):
        page = self._send(host, "_empty", None, "", None, {})
        island = next(n for n in _all(page, "type", "ServerSide") if n["serverSideType"] == self.type)
        self.seed = island["initialData"]
        home = _all(island, "variant", "MEDIATOR")[0]
        self.base = home["homeConsumedRoute"]
        self.query = home["homeRoute"][len(self.base):]
        self.commands.clear()
        self._load("")

    def press(self, action, row=None):
        self.commands.clear()
        self._apply(self._send(self.base + self.query, self.base, self.type, action, row, self.state))

    def back(self):
        for kind in ("edit", "view"):
            if self.shown() == kind:
                self.press("cancel-" + kind)

    def _load(self, inner):
        """Another page of the crud: nothing of the one before carries over."""
        self.state = copy.deepcopy(self.seed)
        self._apply(self._send(self.base + inner + self.query, self.base, self.type, "", None, self.state))

    def _apply(self, answer):
        self.commands += [c["type"] for c in answer["commands"]]
        for fragment in answer["fragments"]:
            state = fragment["state"] or {}
            self.state.update(state)
            page = ((fragment["data"] or {}).get("crud") or {}).get("page")
            if page:
                self.rows = [r["name"] for r in page["content"]]
            if fragment["component"]:
                self.page = fragment["component"]
                if _all(self.page, "variant", "MEDIATOR"):
                    self._load("/list")
                elif self.shown() == "list":
                    self._apply(self._send(self.base + self.query, self.base, self.type, "search", None, self.state))
            elif "_route" in state:
                self._load(state["_route"])

    def shown(self):
        buttons = {b["actionId"] for b in _all(self.page, "type", "Button")}
        return next((kind for kind in ("new", "edit", "view") if "cancel-" + kind in buttons), "list")

    def _send(self, route, consumed, sst, action, row, state):
        return json.loads(self.handler.handle(RunActionRq(
            route=route, consumed_route=consumed, server_side_type=sst, action_id=action,
            initiator_component_id="tab", component_state=copy.deepcopy(state),
            parameters={"id": row} if row else {},
        )).model_dump_json(by_alias=True))


@pytest.fixture(autouse=True)
def rows():
    SAVED.clear()
    STORE.clear()
    BY_BOOKING.clear()
    for row in SPEC["rows"]:
        BY_BOOKING.setdefault(row["bookingId"], {})[row["id"]] = Guest(row["id"], row["name"])


@pytest.mark.parametrize("crud", [Guests, Notes, Calls], ids=["guests", "notes", "calls"])
def test_the_list_moves_inside_its_tab(crud):
    tab = Tab(crud)
    for step in SPEC["steps"]:
        # the browser's Back off the entry the renderer wrote for the record: the page again
        if step["action"] in ("", "browser-back"):
            tab.open(SPEC["page"])
        elif step["action"] == "back":
            tab.back()
        else:
            tab.state.update(step.get("type", {}))
            tab.press(step["action"], step.get("row"))
        assert not set(tab.commands) & set(SPEC["neverSent"]), step
        if "shows" in step:
            assert tab.shown() == step["shows"], step
        if "name" in step:
            assert tab.state["name"] == step["name"], step
        if "rows" in step:
            assert tab.rows == step["rows"], step
        if "saved" in step:
            assert SAVED[-1:] == [step["saved"]], step


def test_what_the_page_fixes_wins_over_a_form_that_names_it():
    tab = Tab(Guests)
    tab.open(SPEC["page"])
    tab.press("new")
    tab.state.update({"name": "Eve", "bookingId": "8"})
    tab.press("create")
    assert SAVED == [{"bookingId": "7", "name": "Eve"}]


def _with_seal(text: str, seal: str | None) -> str:
    import re

    return re.sub(r"&_seal=[^&]*", "" if seal is None else f"&_seal={seal}", text)


def _forge(tab: Tab, how: str | None, other: Tab) -> None:
    """The seal the forged requests carry, in the route and the state, as ``how`` says."""
    seal = tab.seed["_seal"]
    if how == "tampered":
        body, _, signature = seal.partition(".")
        seal = body + "." + ("A" if signature[0] != "A" else "B") + signature[1:]
    elif how == "another list":
        seal = other.seed["_seal"]
    elif how == "stripped":
        seal = None
    tab.query = _with_seal(tab.query, seal)
    if seal is None:
        tab.state.pop("_seal", None)
    else:
        tab.state["_seal"] = seal


@pytest.mark.parametrize("crud", [Guests, Notes, Calls], ids=["guests", "notes", "calls"])
@pytest.mark.parametrize("case", FORGED["cases"], ids=[c["name"] for c in FORGED["cases"]])
def test_a_forged_scope_is_refused_or_ignored(crud, case):
    from mateu_ui.core.action_guard import MateuForbiddenException

    tab = Tab(crud)
    tab.open(FORGED["page"])
    other = Tab(Notes if crud is not Notes else Guests)
    other.open(FORGED["page"])
    if "after" in case:
        tab.press(case["after"])
    _forge(tab, case.get("seal"), other)
    tab.state.update(copy.deepcopy(case.get("state", {})))
    STORE.clear()
    SAVED.clear()
    if case.get("refused"):
        with pytest.raises(MateuForbiddenException):
            tab.press(case["action"], case.get("row"))
        assert STORE == [], "the store was called for a refused request"
        return
    tab.press(case["action"], case.get("row"))
    if "rows" in case:
        assert tab.rows == case["rows"]
    if "saved" in case:
        assert SAVED == [case["saved"]]
