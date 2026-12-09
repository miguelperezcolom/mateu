"""A field's own buttons — ``FieldAction()`` — the Python mirror of Java's ``FieldActionSyncTest``:
the field carries them, the view advertises them, and only a declared action of a field the
caller sees runs, told the field, its value, the language and the origin."""

import json
import sys
from pathlib import Path
from typing import Annotated

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuForbiddenException, MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import EyesOnly, FieldAction, FieldActionEvent, Inline, Message, ui  # noqa: E402


class Address:
    street: Annotated[str, FieldAction("locate")] = "Main"

    def locate(self, event: FieldActionEvent):
        return Message(f"located {event.value}")


@ui("/field-actions")
class FieldActionForm:
    description: Annotated[
        str, FieldAction("review", label="Review", icon="vaadin:eye"), FieldAction("clean_up")
    ] = "x"
    secret: Annotated[str, EyesOnly(roles=("admin",)), FieldAction("review")] = "z"
    plain: str = "p"
    address: Annotated[Address, Inline()] = None  # type: ignore[assignment]

    def __init__(self):
        self.address = Address()

    def review(self, event: FieldActionEvent, request: RunActionRq):
        return Message(
            f"{event.field_id}|{event.value}|{event.language}|{event.origin.trigger}|{request is not None}"
        )

    def clean_up(self):
        self.description = "cleaned"

    def undeclared(self):
        return Message("never")


MODULE = sys.modules[__name__]


def handler():
    return SyncHandler(MateuRegistry(MODULE))


def run(action_id, origin=True):
    return handler().handle(
        RunActionRq.model_validate(
            {
                "route": "/field-actions",
                "actionId": action_id,
                "serverSideType": type_name(FieldActionForm),
                "componentState": {"description": "x"},
                "parameters": {"_fieldId": "description", "_value": "typed", "_language": "es"},
                **({"origin": {"kind": "click", "controlId": "b1", "fieldId": "description"}} if origin else {}),
            }
        )
    )


def test_the_method_is_told_the_field_its_value_and_where_it_came_from():
    assert run("fieldaction-description-review").messages[0].text == "description|typed|es|click|True"


def test_without_an_origin_the_trigger_is_unknown():
    assert run("fieldaction-description-review", origin=False).messages[0].text.endswith("|unknown|True")


def test_a_method_that_answers_nothing_sends_the_state_back():
    wire = json.dumps(run("fieldaction-description-cleanUp").model_dump(by_alias=True, mode="json"))
    assert "cleaned" in wire


def test_a_nested_forms_field_runs_on_the_nested_form():
    inc = run("nested-form-action-address-fieldaction-street-locate")
    assert inc.messages[0].text == "located typed"


def test_the_field_carries_its_buttons_and_the_view_advertises_them():
    inc = handler().handle(RunActionRq(server_side_type=type_name(FieldActionForm)))
    wire = json.dumps(inc.model_dump(by_alias=True, mode="json", exclude_none=True))
    assert (
        '"fieldActions": [{"actionId": "fieldaction-description-review", "label": "Review", '
        '"icon": "vaadin:eye"}, {"actionId": "fieldaction-description-cleanUp", "label": "Clean up"}]'
    ) in wire
    assert '"actionId": "nested-form-action-address-fieldaction-street-locate", "label": "Locate"' in wire
    component = inc.fragments[0].component
    ids = [a.id for a in component.actions]
    assert "fieldaction-description-review" in ids
    assert "fieldaction-description-cleanUp" in ids
    assert "nested-form-action-address-fieldaction-street-locate" in ids
    # a field the caller cannot see advertises nothing
    assert "fieldaction-secret-review" not in ids
    assert '"fieldId": "plain"' in wire and "fieldaction-plain" not in wire


@pytest.mark.parametrize(
    "action_id",
    [
        "fieldaction-description-undeclared",
        "fieldaction-plain-review",
        "fieldaction-secret-review",
        "fieldaction-",
        "undeclared",
        "nested-form-action-address-fieldaction-street-review",
    ],
)
def test_only_a_declared_action_of_a_field_the_caller_sees_runs(action_id):
    with pytest.raises(MateuForbiddenException):
        run(action_id)
