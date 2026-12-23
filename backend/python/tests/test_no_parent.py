"""The Python half of ``conformance/lists-in-tabs/no-parent.json``: a list whose page gives it an empty parent
is empty, and its store is not asked."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.request_context import MateuRequest, bound_request
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, Hidden, PostHydrationHandler, ReadOnly, Subresource, ui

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


PAGES = {"path": ByPath, "nobody": Nobody, "hidden": Concealed, "pick": Pick, "own": Own, "two": Two, "code": ByCode, "zero": Zero, "records": Records}


class Routes(RouteEntrySupplier):
    def routes(self):
        return [
            *(RouteEntry(route=f"np/{name}", view_model=type_name(page)) for name, page in PAGES.items()),
            RouteEntry(route="np/path/:bookingId", view_model=type_name(ByPath)),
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


@pytest.mark.parametrize("case", SPEC["cases"], ids=lambda c: c["name"])
def test_a_list_with_an_empty_parent_is_empty(case):
    ASKED.clear()
    handler = SyncHandler(MateuRegistry(Row, Rows, Booking, *PAGES.values(), Routes))

    def send(route, cls, action="", state=None):
        return json.loads(handler.handle(RunActionRq(
            route=route, consumed_route="np/records" if cls is Records else route, server_side_type=type_name(cls),
            action_id=action, component_state=state or {},
        )).model_dump_json(by_alias=True))

    with bound_request(MateuRequest(query_params=case.get("query", {}))):
        page = send(case["route"], PAGES[case["page"]])
    lists = [n for n in _all(page, "serverSideType", type_name(Rows)) if n.get("route")]
    if case["then"] == "missing":
        found = next(_all(page, "type", "NotFound"))
        assert {k: found[k] for k in SPEC["missing"]} == SPEC["missing"]
        assert lists == []
        return
    island = lists[0]
    state = {**island["initialData"], "crud_selected_items": [{"id": "x"}]}
    ASKED.clear()
    answer = send(island["route"], Rows, "search", state)
    if case["then"] == "empty":
        assert ASKED == []
        assert answer["fragments"][0]["data"]["crud"]["page"]["content"] == []
        assert send(island["route"], Rows, "delete", state)["messages"][0]["text"] == SPEC["nothing"]
        assert ASKED == []
    else:
        said = ASKED[0][case["then"] == "asks-number"]
        assert (said if said is None else str(said)) == (case["for"] if case["for"] is None else str(case["for"]))
