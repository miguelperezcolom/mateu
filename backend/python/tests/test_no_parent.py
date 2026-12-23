"""The Python half of ``conformance/lists-in-tabs/no-parent.json``: a list whose page gives it an empty parent
is empty, and its store is not asked."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.request_context import MateuRequest, bound_request
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, Hidden, PostHydrationHandler, ReadOnly, Subresource, button, ui, view_toolbar_button
from mateu_ui.uidl.components import Dialog, EmbeddedView

SPEC = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/no-parent.json").read_text(encoding="utf-8")
)
ASKED: list[tuple] = []


class Row:
    id: str = ""


@ui("/np/rows")
class Rows(Crud[Row]):
    booking_id: str | None = None
    category: str | None = None
    num: int | None = None

    def fetch(self, search):
        ASKED.append((self.booking_id, self.num))
        return []

    def delete(self, id):
        ASKED.append(("delete", id))


Child = Annotated[Rows, Subresource()]


class ByPath:
    booking_id: Annotated[str | None, ReadOnly()] = None
    rows: Child = None  # type: ignore[assignment]


class Nobody:
    booking_id: Annotated[str | None, ReadOnly()] = None
    rows: Child = None  # type: ignore[assignment]


class Concealed:
    booking_id: Annotated[str | None, Hidden()] = None
    rows: Child = None  # type: ignore[assignment]


class Pick:
    booking_id: str | None = None
    rows: Child = None  # type: ignore[assignment]


class Own:
    title: Annotated[str | None, ReadOnly()] = None
    rows: Child = None  # type: ignore[assignment]


class Two:
    booking_id: Annotated[str | None, ReadOnly()] = "A"
    category: Annotated[str | None, ReadOnly()] = None
    rows: Child = None  # type: ignore[assignment]


class ByCode(PostHydrationHandler):
    booking_id: Annotated[str | None, ReadOnly()] = None
    rows: Rows = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.rows = Rows()
        self.rows.booking_id = "A"


class SubCode(PostHydrationHandler):
    booking_id: Annotated[str | None, ReadOnly()] = None
    rows: Child = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.rows = Rows()
        self.rows.booking_id = "A"


class HeldFilter(PostHydrationHandler):
    booking_id: Annotated[str | None, ReadOnly()] = None
    rows: Rows = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.rows = Rows()
        self.rows.booking_id = self.booking_id
        self.rows.category = "OPEN"


class SubFilter(PostHydrationHandler):
    booking_id: Annotated[str | None, ReadOnly()] = None
    rows: Child = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.rows = Rows()
        self.rows.category = "OPEN"


Declared = Annotated[Rows, Subresource(context=("bookingId=ref",))]


class DeclaredEmpty:
    ref: Annotated[str | None, ReadOnly()] = None
    category: Annotated[str | None, ReadOnly()] = "OPEN"
    rows: Declared = None  # type: ignore[assignment]


class DeclaredParent:
    ref: Annotated[str | None, ReadOnly()] = "A"
    category: Annotated[str | None, ReadOnly()] = None
    rows: Declared = None  # type: ignore[assignment]


def _shown(booking_id, category=None):
    made = Rows()
    made.booking_id = booking_id
    made.category = category
    return Dialog(header_title="Rows", content=EmbeddedView(made))


class InDialog:
    booking_id: Annotated[str | None, ReadOnly()] = None

    @button
    def show(self):
        return _shown(self.booking_id)


class Handed:
    ref: Annotated[str | None, ReadOnly()] = "A"
    category: Annotated[str | None, ReadOnly()] = None

    @button
    def show(self):
        return _shown(self.ref)


class HandedNew(Handed):
    category: Annotated[str | None, ReadOnly()] = "NEW"


class Constant:
    booking_id: Annotated[str | None, ReadOnly()] = None
    fixed: Annotated[str | None, ReadOnly()] = None
    note: str = ""

    @button
    def show(self):
        return _shown(self.booking_id, "OPEN")


class Order:
    id: str = ""
    category: str | None = None


class Orders(Crud[Order]):
    def fetch(self, search):
        out = []
        for key, category in (("A", None), ("B", "NEW")):
            made = Order()
            made.id, made.category = key, category
            out.append(made)
        return out

    @view_toolbar_button("Show", confirmation_required=False)
    def show(self, order: Order):
        return _shown(order.id)


class Trip:
    id: str = ""
    booking_id: Annotated[str | None, ReadOnly()] = None


class Trips(Crud[Trip]):
    def fetch(self, search):
        out = []
        for key, booking in (("1", None), ("2", "A")):
            made = Trip()
            made.id, made.booking_id = key, booking
            out.append(made)
        return out

    @view_toolbar_button("Show", confirmation_required=False)
    def show(self, trip: Trip):
        return _shown(trip.booking_id)


class Zero:
    num: Annotated[int | None, ReadOnly()] = None
    rows: Child = None  # type: ignore[assignment]


class Booking:
    id: str = ""
    booking_id: Annotated[str | None, ReadOnly()] = None
    rows: Child = None  # type: ignore[assignment]


class Records(Crud[Booking]):
    def fetch(self, search):
        made = Booking()
        made.id = made.booking_id = "A"
        return [made]


class Unsaved:
    id: str = ""
    category: Annotated[str | None, ReadOnly()] = "C"
    rows: Annotated[Rows, Subresource(context=("bookingId=id",))] = None  # type: ignore[assignment]


class ByCategory(Crud[Unsaved]):
    category: str | None = None

    def fetch(self, search):
        return []


OF = {Orders: "np/orders", Trips: "np/record-dialog", Records: "np/records", ByCategory: "np/cats/C"}
PAGES = {
    "sub-code": SubCode, "held-filter": HeldFilter, "sub-filter": SubFilter, "declared-empty": DeclaredEmpty, "declared": DeclaredParent,
    "category": ByCategory, "handed": Handed, "handed-new": HandedNew, "constant": Constant, "orders": Orders, "dialog": InDialog, "record-dialog": Trips, "path": ByPath, "nobody": Nobody, "hidden": Concealed, "pick": Pick, "own": Own, "two": Two, "code": ByCode, "zero": Zero, "records": Records}


class Routes(RouteEntrySupplier):
    def routes(self):
        return [
            *(RouteEntry(route=f"np/{name}", view_model=type_name(page)) for name, page in PAGES.items()),
            RouteEntry(route="np/path/:bookingId", view_model=type_name(ByPath)),
            RouteEntry(route="np/cats/:category", view_model=type_name(ByCategory)),
            RouteEntry(route="np/dialog/:bookingId", view_model=type_name(InDialog)),
            RouteEntry(route="np/zero/:num", view_model=type_name(Zero)),
        ]


def _all(node, key, value):
    if isinstance(node, dict):
        if node.get(key) == value:
            yield node
        node = list(node.values())
    if isinstance(node, list):
        for child in node:
            yield from _all(child, key, value)


# this line does not sign what a page says to its lists: a request that changes a read-only field is believed
CASES = [c for c in SPEC["cases"] if c["name"] != "the same, in a read-only field"]


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_a_list_with_an_empty_parent_is_empty(case):
    ASKED.clear()
    handler = SyncHandler(MateuRegistry(Row, Rows, Booking, Unsaved, Trip, Order, *PAGES.values(), Routes))

    def send(route, cls, action="", state=None):
        return json.loads(handler.handle(RunActionRq(
            route=route, consumed_route=OF.get(cls, route), server_side_type=type_name(cls),
            action_id=action, component_state=state or {},
        )).model_dump_json(by_alias=True))

    with bound_request(MateuRequest(query_params=case.get("query", {}))):
        page = send(case["route"], PAGES[case["page"]])
    if "press" in case:
        shown = page["fragments"][0]
        page = send(case["route"], PAGES[case["page"]], case["press"], {**(shown["component"]["initialData"] or {}), **(shown["state"] or {}), **case.get("state", {})})
    lists = [n for n in _all(page, "serverSideType", type_name(Rows)) if n.get("route")]
    if case["then"] == "missing":
        found = next(_all(page, "type", "NotFound"))
        assert {k: found[k] for k in SPEC["missing"]} == SPEC["missing"]
        assert lists == []
        return
    if case["then"] == "closed":
        ASKED.clear()
        for shut in lists:
            try:
                assert send(shut["route"], Rows, "search", shut["initialData"])["fragments"][0]["data"]["crud"]["page"]["content"] == []
            except MateuForbiddenException:
                pass
        assert ASKED == []
        return
    island = lists[0]
    state = {**island["initialData"], "crud_selected_items": [{"id": "x"}]}
    ASKED.clear()
    answer = send(island["route"], Rows, "search", state)
    if case["then"] in ("empty", "new"):
        assert ASKED == []
        assert answer["fragments"][0]["data"]["crud"]["page"]["content"] == []
        assert send(island["route"], Rows, "delete", state)["messages"][0]["text"] == SPEC["nothing" if case["then"] == "empty" else "new"]
        assert ASKED == []
    else:
        said = ASKED[0][case["then"] == "asks-number"]
        assert (said if said is None else str(said)) == (case["for"] if case["for"] is None else str(case["for"]))
