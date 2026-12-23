"""The row editing of a list field works in the form of a crud's record as in any other page's, for whoever may edit it."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.uidl import Crud, DetailForm, HiddenInEditor, ReadOnly, ui


@dataclass
class LcLine:
    name: str = ""


@dataclass
class LcOrder:
    id: str | None = None
    lines: Annotated[list[LcLine], DetailForm()] = None
    fixed: Annotated[list[LcLine], DetailForm(), ReadOnly()] = None
    unseen: Annotated[list[LcLine], DetailForm(), HiddenInEditor()] = None


SAVED: list = []


@ui("lc-orders")
class LcOrders(Crud[LcOrder]):
    def fetch(self, search=None):
        return [self.get("1")]

    def get(self, id):
        return LcOrder(id=id, lines=[LcLine("a")], fixed=[], unseen=[])

    def save(self, entity):
        SAVED.append(entity)

    def delete(self, id):
        pass


@ui("lc-kept")
class LcKept(LcOrders):
    def can_edit(self):
        return False


def ask(action, route="lc-orders/1/edit", cls=LcOrders, **parameters):
    import sys

    base = route.split("/")[0]
    return SyncHandler(MateuRegistry(sys.modules[__name__])).handle(RunActionRq(
        route=route, consumed_route=base, action_id=action, server_side_type=type_name(cls), parameters=parameters,
        component_state={"id": "1", **{f: [{"_rowNumber": 0, "name": "a"}] for f in ("lines", "fixed", "unseen")}}))


@pytest.mark.parametrize("route", ["lc-orders/1/edit", "lc-orders/new"])
def test_a_row_is_added_in_its_form_and_nothing_is_stored(route):
    SAVED.clear()
    assert len(ask("lines_add", route).fragments) == 2
    rows = ask("lines_create", route, initiatorState={"name": "b"}).fragments[0].state["lines"]
    assert [r["name"] for r in rows] == ["a", "b"] and SAVED == []


@pytest.mark.parametrize("action,route,cls", [
    ("fixed_add", "lc-orders/1/edit", LcOrders), ("unseen_add", "lc-orders/1/edit", LcOrders),
    ("lines_add", "lc-kept/1/edit", LcKept), ("other_add", "lc-orders/1/edit", LcOrders),
])
def test_only_where_the_form_lets_the_list_be_edited(action, route, cls):
    try:
        answer = ask(action, route, cls)
    except MateuForbiddenException:
        return
    assert answer.fragments == [] and answer.messages[0].variant == "error"
