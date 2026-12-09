"""``@wizard_layout`` (Java's ``@WizardLayout(WizardLayoutMode.ACCORDION | ACCUMULATIVE)``): the
wizard's steps as accordion panels, or the current step under a recap of the completed ones.
Mirrors Java's WizardSyncTest layout variants."""

from __future__ import annotations

import sys
from enum import Enum
from pathlib import Path
from typing import Annotated

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core.mapper.wizard import answer_text  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    PlainText,
    Step,
    Wizard,
    title,
    ui,
    wizard_completion_action,
    wizard_layout,
)

MODULE = sys.modules[__name__]


@ui("/wl-accordion")
@title("Accordion wizard")
@wizard_layout("accordion")
class AccordionWizard(Wizard):
    first: Annotated[str, Step(1)] = "one"
    second: Annotated[str, Step(2)] = "two"
    recap: Annotated[str, Step(3), PlainText()] = "done"

    @wizard_completion_action("Complete")
    def complete(self):
        return None


@ui("/wl-accumulative")
@title("Accumulative wizard")
@wizard_layout("accumulative")
class AccumulativeWizard(Wizard):
    first: Annotated[str, Step(1)] = ""
    second: Annotated[str, Step(2)] = ""
    agreed: Annotated[bool, Step(3)] = False
    recap: Annotated[str, Step(4), PlainText()] = "done"

    # branching: the second step only applies when the first answer asks for it
    def step_applies(self, step: int) -> bool:
        return step != 2 or self.first == "more"

    def step_title(self, step: int) -> str | None:
        return {1: "One", 2: "Two", 3: "Three"}.get(step)

    @wizard_completion_action("Complete")
    def complete(self):
        return None


def run(cls, route, action_id=None, state=None):
    inc = SyncHandler(MateuRegistry(MODULE)).handle(
        RunActionRq(route=route, consumed_route=route, server_side_type=type_name(cls),
                    action_id=action_id, initiator_component_id="ux_main",
                    component_state=state or {}, parameters={})
    )
    return inc.model_dump(by_alias=True, exclude_none=True)


def walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from walk(v)


def metadata(inc, kind):
    return [o for o in walk(inc) if o.get("type") == kind and ("label" in o or kind != "AccordionPanel")]


def texts(inc):
    return [o.get("text") for o in walk(inc) if o.get("type") == "Text"]


def form_fields(inc):
    return [o for o in walk(inc) if o.get("type") == "FormField"]


def test_an_accordion_wizard_renders_one_panel_per_step_with_only_the_current_one_active():
    inc = run(AccordionWizard, "/wl-accordion")

    assert len(metadata(inc, "AccordionLayout")) == 1
    panels = metadata(inc, "AccordionPanel")
    assert len(panels) == 3
    assert panels[0].get("active") and not panels[0].get("disabled")
    assert not panels[1].get("active") and panels[1].get("disabled")
    assert panels[2].get("disabled")
    # an upcoming step renders no form: its blank fields must not pollute the state
    assert [f["fieldId"] for f in form_fields(inc)] == ["first"]


def test_a_completed_accordion_step_is_collapsed_and_read_only():
    inc = run(AccordionWizard, "/wl-accordion", "next", {"__step": 1, "first": "uno"})

    panels = metadata(inc, "AccordionPanel")
    assert not panels[0].get("active") and not panels[0].get("disabled")
    assert panels[1].get("active")
    by_id = {f["fieldId"]: f for f in form_fields(inc)}
    assert by_id["first"].get("readOnly")
    assert not by_id["second"].get("readOnly")


def test_an_accumulative_wizard_shows_a_previous_answers_recap_once_a_step_is_completed():
    first = run(AccumulativeWizard, "/wl-accumulative")
    assert "Previous answers" not in texts(first)

    # "uno" does not ask for step 2, so Next goes to step 3 and the recap shows step 1 only
    third = run(AccumulativeWizard, "/wl-accumulative", "next", {"__step": 1, "first": "uno"})
    found = texts(third)
    assert "Previous answers" in found
    assert {"One", "First:", "uno"} <= set(found)
    assert "Two" not in found


def test_the_recap_leaves_out_steps_that_do_not_apply_and_values_left_blank():
    inc = run(AccumulativeWizard, "/wl-accumulative", None,
              {"__step": 3, "first": "uno", "second": "stale"})
    found = texts(inc)
    assert "uno" in found
    assert "stale" not in found

    empty = run(AccumulativeWizard, "/wl-accumulative", None, {"__step": 3, "first": "", "second": ""})
    assert "Previous answers" not in texts(empty)


class Colour(Enum):
    RED = "red"


def test_the_recap_writes_values_as_java_does():
    assert answer_text(True) == "true"
    assert answer_text(2.0) == "2.0"
    assert answer_text(3) == "3"
    assert answer_text(Colour.RED) == "RED"
    assert answer_text(None) is None


def test_an_unknown_layout_is_refused():
    with pytest.raises(ValueError):
        wizard_layout("carousel")
