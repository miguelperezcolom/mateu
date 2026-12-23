"""The server half of ``conformance/client/list-holder.json``: the answer that opens a row's editor says, in the state
of the form that holds the list, that the list is its own, or the web client sends the row in the form's place and the
list comes back empty; and a list action that comes without its list changes nothing."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import DetailForm, EyesOnly, Message, Step, Wizard, ui, wizard_completion_action

SERVER = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/client/list-holder.json").read_text(encoding="utf-8")
)["server"]


class LhRoom:
    name: str = ""
    beds: int = 2
    cost: Annotated[str, EyesOnly(roles="boss")] = "hush"


@ui("lh-form")
class LhForm:
    hotel: str = "H1"
    rooms: Annotated[list[LhRoom], DetailForm()] = []


@ui("lh-wizard")
class LhWizard(Wizard):
    rooms: Annotated[list[LhRoom], Step(1), DetailForm()] = []

    @wizard_completion_action()
    def finish(self) -> Message:
        return Message(f"{len(self.rooms)} rooms")


HANDLER = SyncHandler(MateuRegistry(sys.modules[__name__]))
ROWS = [{"name": "101", "beds": 2, "_rowNumber": 0}, {"name": "102", "beds": 3, "_rowNumber": 1}]


def run(cls, route, suffix, state, **parameters):
    return HANDLER.handle(
        RunActionRq(
            route=route, consumed_route=route, action_id="rooms" + suffix, initiator_component_id="host",
            server_side_type=type_name(cls), component_state=state, parameters=parameters,
        )
    )


def posted(state, row, field):
    """What the web client sends as the component's state (common.ts)."""
    return state if field + SERVER["key"] in state else row


@pytest.mark.parametrize("cls,route,start", [(LhForm, "lh-form", {"hotel": "H1"}), (LhWizard, "lh-wizard", {"__step": 0})])
@pytest.mark.parametrize("opener,save,names", [("_select", "_save", ["101", "new"]), ("_add", "_create", ["101", "102", "new"])])
def test_the_rows_nobody_touched_are_still_there(cls, route, start, opener, save, names):
    assert opener in SERVER["opens"]
    state = {**start, "rooms": ROWS}
    opened = run(cls, route, opener, state, _rowNumber=1)
    state = {**state, **opened.fragments[0].state}
    assert "rooms" + SERVER["key"] in state
    assert "hush" not in json.dumps([f.state for f in opened.fragments])
    row = {**opened.fragments[1].state, "name": "new"}
    saved = run(cls, route, save, posted(state, row, "rooms"), initiatorState=row)
    assert [r["name"] for r in saved.fragments[0].state["rooms"]] == names
    assert "hush" not in json.dumps(saved.fragments[0].state)


@pytest.mark.parametrize("suffix", SERVER["without"])
def test_a_list_action_without_its_list_changes_nothing(suffix):
    answer = run(LhForm, "lh-form", suffix, {"name": "101", "_rowNumber": 0}, initiatorState={"name": "101"})
    assert [m.variant for m in answer.messages] == ["error"]
    assert not answer.fragments


def test_selecting_a_row_does_not_say_the_rows_back():
    # what is typed in a cell while the answer is on its way is newer than the rows of the request
    state = run(LhForm, "lh-form", "_selected", {"rooms": ROWS, "rooms_selected_items": [ROWS[1]]}).fragments[0].state
    assert "rooms" not in state and state["rooms-name"] == "102"
