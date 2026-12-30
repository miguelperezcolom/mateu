"""A list of plain values (numbers, dates, ids) is a field's value, not a grid of rows: it survives a save."""

from __future__ import annotations

import json
from datetime import date
from decimal import Decimal
from uuid import UUID

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import Crud, ui

ONE, TWO = UUID(int=1), UUID(int=2)


class Sheet:
    id: str = "s1"
    counts: list[int]
    rates: list[float]
    amounts: list[Decimal]
    keys: list[UUID]
    days: list[date]
    notes: list[dict]

    def __init__(self):
        self.counts, self.rates, self.amounts = [1, 2], [1.5], [Decimal("2.5")]
        self.keys, self.days, self.notes = [ONE], [date(2026, 1, 2)], [{"a": 1}]


SAVED: list = []


@ui("/plain-lists")
class Sheets(Crud[Sheet]):
    def fetch(self, search=None):
        return [Sheet()]

    def save(self, item):
        SAVED.append(item)


def run(action="", state=None):
    return json.loads(SyncHandler(MateuRegistry(Sheets)).handle(RunActionRq(
        route="/plain-lists/s1/edit", server_side_type=type_name(Sheets), action_id=action, component_state=state or {},
    )).model_dump_json(by_alias=True))


def test_what_the_form_shows_is_what_it_saves():
    state = run()["fragments"][0]["state"]
    assert (state["counts"], state["rates"], state["keys"], state["days"]) == ([1, 2], [1.5], [str(ONE)], ["2026-01-02"])
    SAVED.clear()
    run("save", state)
    assert vars(SAVED[0]) == {**vars(Sheet()), "id": "s1"}


@pytest.mark.parametrize("name,sent,kept", [
    ("counts", [3, "4"], [3, 4]),
    ("rates", [2, "0.5"], [2.0, 0.5]),
    ("amounts", ["1.25"], [Decimal("1.25")]),
    ("keys", [str(TWO)], [TWO]),
    ("days", ["2026-03-04"], [date(2026, 3, 4)]),
    ("counts", [], []),
])
def test_a_change_is_saved_as_what_the_field_declares(name, sent, kept):
    SAVED.clear()
    run("save", {name: sent})
    assert getattr(SAVED[0], name) == kept
