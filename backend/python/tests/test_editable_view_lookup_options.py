"""The options of an editable view's Lookup() field: the editor's, or else the view's (Java asks both)."""

import sys
from pathlib import Path
from typing import Annotated

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.dtos import Option  # noqa: E402
from mateu_ui.uidl import EditableView, Inline, Lookup, ui  # noqa: E402


class Address:
    city: Annotated[str, Lookup()] = ""


class Stay:
    hotel: Annotated[str, Lookup()] = ""
    room: Annotated[str, Lookup()] = ""
    address: Annotated[Address, Inline()] = None  # type: ignore[assignment]

    def __init__(self):
        self.address = Address()

    def options(self, field_name):
        return [Option(value="r1", label="editor's room")] if field_name == "room" else []


@ui("/view-options")
class StayView(EditableView):
    def view(self):
        return Stay()

    def editor(self):
        return Stay()

    def save(self, editor):
        pass

    def options(self, field_name):
        return [Option(value="x", label=f"view's {field_name}")]


@pytest.mark.parametrize(
    "field_id,label",
    [("hotel", "view's hotel"), ("room", "editor's room"), ("address-city", "view's address-city")],
)
def test_the_view_is_asked_for_what_the_editor_does_not_offer(field_id, label):
    handler = SyncHandler(MateuRegistry([StayView]))
    answer = handler.handle(RunActionRq(
        server_side_type=type_name(StayView), action_id=f"search-{field_id}", component_state={}, parameters={},
    )).model_dump(by_alias=True, mode="json")
    assert answer["fragments"], answer["messages"]
    assert [o["label"] for o in answer["fragments"][0]["data"][field_id]["content"]] == [label]
