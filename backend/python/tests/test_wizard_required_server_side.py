"""A wizard step is left forward only with its required fields filled in. The browser checks them
first (Next and the completion action are validationRequired); the server checks them again — the
browser is neither trusted nor the only client (Java's WizardActionDispatcher.requiredMissing →
"Fill in the required fields: …"). Back requires nothing."""

import sys
from typing import Annotated

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler
from mateu_ui.uidl import Message, ReadOnly, Required, Step, Wizard, ui, wizard_completion_action

CALLS: list[str] = []


@ui("required-signup")
class RequiredSignup(Wizard):
    name: Annotated[str, Step(1), Required()] = ""
    nickname: Annotated[str, Step(1)] = ""
    code: Annotated[str, Step(1), Required(), ReadOnly()] = ""
    plan: Annotated[str, Step(2), Required()] = ""
    outcome: Annotated[str, Step(3)] = ""

    @wizard_completion_action("Finish")
    def finish(self):
        CALLS.append(f"finish {self.name}/{self.plan}")
        return Message("done")


@ui("required-classic")
class RequiredClassic(Wizard):
    name: Annotated[str, Step(1), Required()] = ""

    def complete(self):
        CALLS.append(f"complete {self.name}")
        return Message("done")


def run(type_, action, state):
    CALLS.clear()
    route = "/required-signup" if type_ is RequiredSignup else "/required-classic"
    response = SyncHandler(MateuRegistry(sys.modules[__name__])).handle(
        RunActionRq(
            route=route, consumed_route=route, server_side_type=type_.__name__,
            action_id=action, initiator_component_id="c1", component_state=state,
        )
    )
    texts = [m.text for m in response.messages]
    step = next(((f.state or {}).get("__step") for f in response.fragments), None)
    return texts, step


def test_next_with_a_required_field_empty_stays_and_names_it():
    texts, step = run(RequiredSignup, "next", {"__step": 1, "name": "  "})
    assert texts == ["Fill in the required fields: Name"]
    assert step != 2


def test_next_with_them_filled_in_moves_on():
    # the read-only required field asks for nothing: the user cannot fill it in
    texts, step = run(RequiredSignup, "next", {"__step": 1, "name": "Ada"})
    assert texts == [] and step == 2


def test_the_completion_does_not_run_over_an_empty_required_field():
    texts, _ = run(RequiredSignup, "finish", {"__step": 2, "name": "Ada", "plan": ""})
    assert texts == ["Fill in the required fields: Plan"]
    assert CALLS == []
    run(RequiredSignup, "finish", {"__step": 2, "name": "Ada", "plan": "pro"})
    assert CALLS == ["finish Ada/pro"]


def test_a_classic_wizards_last_next_does_not_complete_over_an_empty_required_field():
    texts, _ = run(RequiredClassic, "next", {"__step": 1, "name": ""})
    assert texts == ["Fill in the required fields: Name"]
    assert CALLS == []
    run(RequiredClassic, "next", {"__step": 1, "name": "Ada"})
    assert CALLS == ["complete Ada"]


def test_back_requires_nothing():
    texts, step = run(RequiredSignup, "back", {"__step": 2, "name": "Ada", "plan": ""})
    assert texts == [] and step == 1
