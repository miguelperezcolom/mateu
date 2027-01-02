"""A completed wizard shows its result and never does the work again; one of a single step still completes
(Java's WizardCompletedOnceSyncTest)."""

from __future__ import annotations

import sys
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.dtos import UICommand
from mateu_ui.uidl import Message, Step, Wizard, ui, wizard_completion_action

ANSWER = {"kind": "nothing"}
TIMES: list[str] = []


@ui("once-report")
class Report(Wizard):
    what: Annotated[str, Step(1)] = ""
    number: Annotated[str, Step(2)] = ""

    @wizard_completion_action("Finish")
    def finish(self):
        TIMES.append("report")
        kind = ANSWER["kind"]
        if kind == "nothing":
            return None
        if kind == "message":
            return Message.success("created")
        if kind == "itself":
            return self
        if kind == "messages":
            return [Message.success("created"), Message.warning("no stock")]
        if kind == "message and command":
            return [Message.success("created"), UICommand.dispatch_event("orders-changed")]
        if kind == "error":
            return Message.error("no")
        return [Message.success("half"), Message.error("no")]


@ui("once-one-step")
class OneStep(Wizard):
    what: Annotated[str, Step(1)] = ""

    @wizard_completion_action("Finish")
    def finish(self):
        TIMES.append("one")


def run(cls, route: str, state: dict):
    return SyncHandler(MateuRegistry(sys.modules[__name__])).handle(RunActionRq(
        route=route, consumed_route=route, server_side_type=type_name(cls), action_id="finish",
        component_state=state, initiator_component_id="x",
    )).model_dump(by_alias=True, mode="json")


@pytest.fixture(autouse=True)
def clean():
    TIMES.clear()


@pytest.mark.parametrize("kind", ["nothing", "message", "itself", "messages", "message and command"])
def test_it_shows_its_result_and_no_finish(kind):
    ANSWER["kind"] = kind
    done = run(Report, "/once-report", {"what": "Leak", "__step": 1})
    assert '"fieldId": "number"' in str(done).replace("'", '"') and "'actionId': 'finish'" not in str(done)
    # pressed again on a page that was left open
    run(Report, "/once-report", done["fragments"][0]["state"] or done["fragments"][0]["component"]["initialData"])
    assert TIMES == ["report"]


@pytest.mark.parametrize("kind", ["error", "errors"])
def test_an_error_stays_on_the_step(kind):
    ANSWER["kind"] = kind
    assert '"fieldId": "number"' not in str(run(Report, "/once-report", {"what": "Leak", "__step": 1})).replace("'", '"')


def test_a_wizard_of_one_step_runs():
    run(OneStep, "/once-one-step", {"what": "Leak", "__step": 1})
    assert TIMES == ["one"]


def test_what_it_said_is_shown():
    ANSWER["kind"] = "messages"
    assert len(run(Report, "/once-report", {"what": "Leak", "__step": 1})["messages"]) == 2
