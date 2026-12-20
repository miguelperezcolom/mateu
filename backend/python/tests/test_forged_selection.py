"""The rows a crud's bulk action acts on are the STORED ones the selection names, not what the
browser posted (Java's ForgedSelectionSyncTest / StoredSelection). The selection travels whole in
``crud_selected_items``; the server re-check of ``enabled_when`` over ``selection`` and the
``list[Row]`` handed to the method read it as posted. Each selected row is now read again with
``Crud.get(id)``: a row the crud does not have is not selected, a row named twice counts once, more
than 10 000 rows are refused, and a crud that cannot find by id (``get`` raises
``NotImplementedError``) keeps the posted rows — the documented limit."""

import sys

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import Crud, list_toolbar_button, ui


class Invoice:
    id: str = ""
    customer: str = ""
    status: str = ""
    total: int = 0

    def __init__(self, id="", customer="", status="", total=0):
        self.id, self.customer, self.status, self.total = id, customer, status, total


SEEN: dict = {}
LOOKUPS = {"n": 0, "fail": None}


def stored():
    return [Invoice("i1", "Acme", "DRAFT", 100), Invoice("i2", "Globex", "PAID", 250)]


@ui("forged-selection")
class Invoices(Crud[Invoice]):
    def fetch(self, search):
        return stored()

    def get(self, id):
        LOOKUPS["n"] += 1
        if LOOKUPS["fail"] is not None:
            raise LOOKUPS["fail"]
        return super().get(id)

    @list_toolbar_button(enabled_when="selection[0].status == 'DRAFT'", disabled_reason="Only drafts can be cancelled")
    def cancel(self, selection: list[Invoice]):
        SEEN["cancelled"] = selection

    @list_toolbar_button()
    def export(self, selection: list[Invoice]):
        SEEN["exported"] = selection


@pytest.fixture(autouse=True)
def clean():
    SEEN.clear()
    LOOKUPS.update(n=0, fail=None)


def run(action, selection):
    handler = SyncHandler(MateuRegistry(sys.modules[__name__]))
    try:
        return handler.handle(RunActionRq(
            route="/forged-selection", consumed_route="/forged-selection", server_side_type=type_name(Invoices),
            action_id=action, initiator_component_id="x", component_state={"crud_selected_items": selection},
        )).model_dump_json()
    except Exception as refused:  # noqa: BLE001
        return f"REFUSED {refused}"


def test_the_rule_is_checked_against_the_stored_row_not_the_posted_one():
    answer = run("action-on-row-cancel", [{"id": "i2", "customer": "Globex", "status": "DRAFT"}])
    assert "cancelled" not in SEEN, answer
    assert "Only drafts can be cancelled" in answer


def test_a_selection_the_rule_holds_for_still_runs():
    run("action-on-row-cancel", [{"id": "i1", "customer": "Acme", "status": "DRAFT"}])
    assert [i.id for i in SEEN["cancelled"]] == ["i1"]


def test_the_method_receives_the_stored_rows():
    run("action-on-row-export", [{"id": "i2", "customer": "Forged", "status": "DRAFT", "total": 999_999}, {"id": "i1"}])
    assert [(i.id, i.customer, i.total, i.status) for i in SEEN["exported"]] == [
        ("i2", "Globex", 250, "PAID"), ("i1", "Acme", 100, "DRAFT")]


def test_a_row_the_crud_does_not_have_is_not_selected():
    run("action-on-row-export", [{"id": "ghost", "customer": "Nobody", "total": 1}, {"id": "i1"}])
    assert [i.id for i in SEEN["exported"]] == ["i1"]


def test_a_row_named_twice_is_selected_once():
    run("action-on-row-export", [{"id": "i1"}, {"id": "i2"}, {"id": "i1", "customer": "Again"}])
    assert [i.id for i in SEEN["exported"]] == ["i1", "i2"]


def test_a_crud_that_fails_stops_the_action_instead_of_running_it_on_the_posted_rows():
    LOOKUPS["fail"] = RuntimeError("the database is down")
    run("action-on-row-export", [{"id": "i2", "total": 999_999}])
    assert "exported" not in SEEN


def test_a_crud_that_cannot_find_by_id_keeps_the_posted_rows():
    LOOKUPS["fail"] = NotImplementedError()
    run("action-on-row-export", [{"id": "i2", "total": 5}])
    assert [(i.id, i.total) for i in SEEN["exported"]] == [("i2", 5)]


def test_a_selection_past_the_limit_is_refused_before_the_crud_is_asked():
    answer = run("action-on-row-export", [{"id": f"x{i}"} for i in range(10_001)])
    assert "exported" not in SEEN and LOOKUPS["n"] == 0
    assert "10000" in answer
