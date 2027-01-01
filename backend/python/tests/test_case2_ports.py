"""What building a tariff screen found missing outside Java: record page buttons, not-found pages, row buttons
in a form's list, split listings, matrix editor constructors and accepted edits."""

from __future__ import annotations

import logging
import sys
from dataclasses import dataclass

import pytest

from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import (
    ColumnAction, Listing, ListingData, Message, Navigable, RecordNotFound,
    TriggerType, button, split_crud, toolbar, trigger, ui,
)
from mateu_ui.uidl.components import MatrixEditor, MatrixEdits, NotFound


@dataclass
class Row:
    id: str = ""
    name: str = ""


class Detail:
    id: str = ""
    name: str = ""

    @button()
    def save(self):
        return Message(f"saved {self.name}")

    @toolbar()
    def approve(self):
        return Message(f"approved {self.id}")

    def secret(self):
        return Message("never")


@ui("c2-items")
class Items(Listing[Row], Navigable[Detail, str]):
    def search(self, request, http=None):
        return ListingData.of([Row("1", "Ann")])

    def view(self, id):
        if id == "nope":
            return NotFound(title="No such item")
        if id == "gone":
            raise RecordNotFound(id)
        d = Detail()
        d.id = id
        d.name = "Ann"
        return d


@ui("c2-split")
@split_crud
class Split(Listing[Row], Navigable[Detail, str]):
    def search(self, request, http=None):
        return ListingData.of([Row("1", "Ann")])

    def view(self, id):
        d = Detail()
        d.id = id
        return d


@ui("c2-broken")
class Broken:
    title: str = ""

    def hydrate(self):
        raise AssertionError("not Hydratable: never called")


@dataclass
class Line:
    id: str = ""
    concept: str = ""
    move: ColumnAction | None = None


@ui("c2-account")
class Account:
    lines: list[Line] = [Line("1", "Bar", ColumnAction("move", "Move"))]

    def move(self, line: Line):
        return Message(f"moved {line.concept}")

    def drop(self, line: Line):
        return Message("dropped")


def run(view, route, action="", **kwargs):
    registry = MateuRegistry(sys.modules[__name__])
    return SyncHandler(registry).handle(RunActionRq(
        route=route, consumed_route=route.strip("/").split("/")[0], action_id=action,
        server_side_type=type_name(view), **kwargs))


def wire(increment):
    return increment.model_dump_json(by_alias=True)


def test_record_page_draws_and_runs_the_details_buttons():
    page = wire(run(Items, "/c2-items/7"))
    assert '"actionId":"action-on-view-save"' in page and '"actionId":"action-on-view-approve"' in page
    assert "saved Ann" in wire(run(Items, "/c2-items/7", "action-on-view-save", component_state={"name": "forged"}))
    assert "approved 7" in wire(run(Items, "/c2-items/7", "action-on-view-approve"))


def test_record_page_runs_only_the_declared_actions():
    for action in ("secret", "action-on-view-secret", "approve"):
        with pytest.raises(MateuForbiddenException):
            run(Items, "/c2-items/7", action)


def test_missing_record_answers_the_not_found_page():
    assert '"type":"NotFound"' in wire(run(Items, "/c2-items/gone"))
    component = wire(run(Items, "/c2-items/nope"))
    assert '"type":"NotFound"' in component and "backRoute" in component and "FormField" not in component


def test_row_buttons_in_a_forms_list():
    loaded = wire(run(Account, "/c2-account"))
    assert '"dataType":"action"' in loaded and '"methodNameInCrud":"move"' in loaded
    assert '"id":"action-on-row-*"' in loaded
    clicked = {"_clickedRow": {"id": "1", "concept": "Bar", "_rowNumber": 0}}
    assert "moved Bar" in wire(run(Account, "/c2-account", "action-on-row-move", parameters=clicked))
    with pytest.raises(MateuForbiddenException):
        run(Account, "/c2-account", "action-on-row-drop", parameters=clicked)


def test_split_listing_opens_the_record_beside_the_list():
    opened = wire(run(Split, "/c2-split", "view", parameters={"id": "1"}))
    assert '"type":"Drawer"' in opened and '"modeless":true' in opened


def test_matrix_editor_number_takes_limits_and_edits_are_accepted():
    editor = MatrixEditor.number(min=0, max=10, step=0.5)
    assert (editor.type, editor.min, editor.max, editor.step) == ("number", 0.0, 10.0, 0.5)
    rq = RunActionRq(route="/x", action_id="save", component_state={"stock_edits": {"r": {"c": 5}}})
    command = MatrixEdits.accepted(rq, "stock")
    assert command.type == "MatrixEditsAccepted"
    assert command.data == {"edits": {"stock_edits": {"r": {"c": "5"}}}}


def test_trigger_accepts_the_name_of_the_type():
    @trigger("on_value_change", "recalc")
    class View:
        pass

    assert View.__mateu_triggers__[0].type is TriggerType.on_value_change


def test_hydrate_without_hydratable_warns_in_dev_mode(monkeypatch, caplog):
    monkeypatch.setenv("MATEU_DEV", "true")
    with caplog.at_level(logging.WARNING):
        run(Broken, "/c2-broken")
    assert "Hydratable" in caplog.text
