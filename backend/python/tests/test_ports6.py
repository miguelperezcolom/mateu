"""A side panel in a definition, a planning board by hours, and a ``@ui`` written without its slash."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.core.partial_registry import PartialRegistry  # noqa: E402
from mateu_ui.core.yaml_preview import build_node  # noqa: E402
from mateu_ui.core.yaml_text import safe_load  # noqa: E402
from mateu_ui.uidl import ComponentTreeSupplier, ui  # noqa: E402
from mateu_ui.uidl import components as fl  # noqa: E402


@ui("orders")
class Orders(ComponentTreeSupplier):
    def component(self):
        return fl.Text(text="The orders")


def test_a_ui_without_its_slash_answers_its_page_and_its_deep_links():
    handler = SyncHandler(MateuRegistry(sys.modules[__name__]))
    for route in ("orders", "/orders", "/orders/"):
        doc = handler.handle(RunActionRq(route=route)).model_dump(by_alias=True, mode="json")
        assert "The orders" in str(doc["fragments"]), route


def _wire(yaml: str) -> dict:
    handler = SyncHandler(MateuRegistry())
    built = build_node(safe_load(yaml), PartialRegistry())
    return handler.mapper.map_component(built).model_dump(by_alias=True, mode="json")["metadata"]


def test_a_side_panel_and_a_box_are_written_in_a_definition():
    split = _wire("type: SplitLayout\nmasterWidth: 18rem\nmasterLabel: Conversations\n")
    assert split["masterWidth"] == "18rem" and split["masterLabel"] == "Conversations"
    box = _wire("type: MessageInput\nactionId: ask\ntext: Where is it?\n")
    assert box["text"] == "Where is it?"


def test_a_planning_board_by_hours_is_written_in_a_definition():
    # unquoted times: YAML 1.1 reads 18:00 as a number of base sixty, 06:00 as text
    board = _wire(
        "type: PlanningBoard\nfrom: 2027-01-04\nslotMinutes: 30\ndayStart: 06:00\ndayEnd: 22:00\n"
        "blocks:\n  - {id: t1, resourceId: v1, start: 2027-01-04, startTime: '08:10', endTime: 18:55}\n"
    )
    assert (board["slotMinutes"], board["dayStart"], board["dayEnd"]) == (30, "06:00", "22:00")
    assert board["blocks"][0]["start"] == "2027-01-04T08:10"
    assert board["blocks"][0]["end"] == "2027-01-04T18:55"
