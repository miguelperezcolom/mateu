"""The Python half of ``conformance/lists-in-tabs/record-gates.json``: a button on a crud's record is enabled by
the stored record, never by what the request says of it."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, ReadOnly, button, list_toolbar_button, ui, view_toolbar_button
from mateu_ui.uidl.messages import UserFacingException

SPEC = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/record-gates.json").read_text(encoding="utf-8")
)
WHEN, REASON = SPEC["enabledWhen"], SPEC["reason"]
RAN: list[str] = []
READS: list[str] = []


class Part:
    text: str = ""

    @button(enabled_when=WHEN["status"], disabled_reason=REASON)
    def settle(self):
        RAN.append("settle")

    @button(enabled_when=WHEN["note"], disabled_reason=REASON)
    def check(self):
        RAN.append("check")


class Rec:
    id: str = ""
    status: Annotated[str, ReadOnly()] = "closed"
    note: str = ""
    part: Part = None  # type: ignore[assignment]

    def __init__(self):
        self.part = Part()


def _rec(id_, status, note):
    made = Rec()
    made.id, made.status, made.note = id_, status, note
    return made


@ui("/gates/records")
class Records(Crud[Rec]):
    def fetch(self, search):
        return [_rec("1", "closed", ""), _rec("2", "open", "ok")]

    def get(self, id):
        READS.append(id)
        return next((r for r in self.fetch(None) if r.id == id), None)

    @view_toolbar_button("Pay", confirmation_required=False)
    @button(enabled_when=WHEN["status"], disabled_reason=REASON)
    def pay(self, rec: Rec):
        RAN.append("pay")

    @view_toolbar_button("Refund", confirmation_required=False)
    @button(enabled_when=WHEN["note"], disabled_reason=REASON)
    def refund(self, rec: Rec):
        RAN.append("refund")

    @view_toolbar_button("Touch", confirmation_required=False)
    def touch(self, rec: Rec):
        RAN.append("touch")

    @list_toolbar_button("Bulk", enabled_when=WHEN["rows"], disabled_reason=REASON)
    def bulk(self, rows: list[Rec]):
        RAN.append("bulk")


@pytest.mark.parametrize("case", SPEC["cases"], ids=lambda c: c["name"])
def test_a_records_button_is_enabled_by_the_stored_record(case):
    RAN.clear()
    READS.clear()
    row = {"id": case["id"], **case["request"]}
    route, action, state = {
        "view": (f"/gates/records/{case['id']}", "action-on-view-", row),
        "form": (f"/gates/records/{case['id']}/edit", "nested-form-action-part-", row),
        "rows": ("/gates/records", "action-on-row-", {"crud_selected_items": [row]}),
    }[case["on"]]

    def press():
        SyncHandler(MateuRegistry(Records, Rec, Part)).handle(RunActionRq(
            route=route, consumed_route="/gates/records", server_side_type=type_name(Records),
            action_id=action + case["button"], component_state=state,
        ))

    if case["then"] == "runs":
        press()
        assert RAN == [case["button"]]
        assert case["button"] != "touch" or READS == []
        return
    with pytest.raises(UserFacingException) as refused:
        press()
    assert str(refused.value) == SPEC[case["then"]]
    assert RAN == []
