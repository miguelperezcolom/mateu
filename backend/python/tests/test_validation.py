"""Declared constraints on both legs: Min/Max/Length/Pattern/Required markers, @validation and
ValidationSupplier travel as the component's ``validations`` (Java's ValidationDto, same conditions
and messages) and are re-checked on the server when a crud form is saved."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Annotated

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Crud,
    Message,
    button,
    Hidden,
    Length,
    Max,
    Min,
    Pattern,
    ReadOnly,
    Required,
    Step,
    Text,
    Validation,
    ValidationSupplier,
    Wizard,
    read_only,
    title,
    ui,
    validation,
)

MODULE = sys.modules[__name__]


@ui("val-form")
@title("Constraints")
@validation("state['to'] >= state['from']", "to", "Ends before it starts")
class Constrained:
    name: Annotated[str, Required()] = ""
    age: Annotated[int, Min(18), Max(99)] = 36
    code: Annotated[str, Length(min=3, max=8), Pattern("^[A-Z]+$")] = "ABC"
    nick: Annotated[str, Required(), Hidden("!state.special")] = ""
    locked: Annotated[str, Required(), ReadOnly()] = "x"
    ratio: Annotated[float, Min(0.5)] = 1.0
    caption: Annotated[str, Text(size="xl")] = "Hello"
    from_: int = 1
    to: int = 2


@ui("val-ro")
@read_only
class ReadOnlyView:
    name: Annotated[str, Required()] = "x"


@ui("val-supplied")
class Supplied(ValidationSupplier):
    name: Annotated[str, Required()] = ""

    def validations(self):
        return [Validation("state['name'] != 'root'", "name", "Reserved")]


class Member:
    id: str = ""
    name: Annotated[str, Required()] = ""
    age: Annotated[int, Min(18)] = 18


STORE: list[Member] = []


@ui("val-members")
class Members(Crud[Member]):
    def fetch(self, search):
        return list(STORE)

    def save(self, entity):
        entity.id = entity.id or str(len(STORE) + 1)  # the store assigns a new record's id
        STORE.append(entity)


@ui("val-wizard")
class SignUp(Wizard):
    name: Annotated[str, Step(1), Required()] = ""
    age: Annotated[int, Step(2), Min(18)] = 18


def handler() -> SyncHandler:
    return SyncHandler(MateuRegistry(MODULE))


def component(cls, **rq):
    inc = handler().handle(RunActionRq(server_side_type=type_name(cls), **rq))
    return inc.model_dump(by_alias=True, mode="json")["fragments"][0]["component"]


def entries(cls, **rq):
    return [(v["fieldId"], v["condition"], v["message"]) for v in component(cls, **rq)["validations"]]


def REQUIRED(k: str) -> str:
    """Java's ConstraintValidationMapper.required: 0 and false are values, '' and [] are not."""
    return (
        f"state['{k}'] != null && state['{k}'] !== '' && "
        f"(state['{k}'].length === undefined || state['{k}'].length > 0)"
    )


def ABSENT(k: str) -> str:
    """An absent value satisfies Min / Max / Pattern (Bean Validation's reading)."""
    return f"state['{k}'] == null || state['{k}'] === ''"


def test_markers_travel_as_java_validations_in_java_order():
    got = entries(Constrained)
    assert got[:6] == [
        ("name", REQUIRED("name"), "Cannot be empty"),
        ("age", ABSENT("age") + " || state['age'] >= 18", "Must be at least 18"),
        ("age", ABSENT("age") + " || state['age'] <= 99", "Must be at most 99"),
        ("code", "state['code'] == null || state['code'] === '' || state['code'].length === undefined || state['code'].length >= 3", "Size must be between 3 and 8"),
        ("code", "state['code'] == null || state['code'] === '' || state['code'].length === undefined || state['code'].length <= 8", "Size must be between 3 and 8"),
        ("code", ABSENT("code") + " || /^[A-Z]+$/.test(state['code'])", "Invalid format"),
    ]


def test_a_conditionally_hidden_field_is_relaxed_while_hidden():
    assert ("nick", f"(!state.special) || ({REQUIRED('nick')})", "Cannot be empty") in entries(Constrained)


def test_a_locked_field_sends_no_constraint_like_the_java_reference():
    # a constraint applies only to a field the user can edit (Java's PageFormBuilder.isEditable): a
    # field-level @ReadOnly / @PlainText field sends none (conformance validation-locked), nor does a
    # @read_only class (validation-read-only-view); a display-only Text field has none to send
    assert not [e for e in entries(Constrained) if e[0] == "locked"]
    assert not [e for e in entries(Constrained) if e[0] == "caption"]
    assert entries(ReadOnlyView) == []


def test_a_fractional_bound_keeps_its_decimals():
    assert ("ratio", ABSENT("ratio") + " || state['ratio'] >= 0.5", "Must be at least 0.5") in entries(Constrained)


def test_class_level_validation_is_appended():
    assert entries(Constrained)[-1] == ("to", "state['to'] >= state['from']", "Ends before it starts")


def test_a_validation_supplier_replaces_the_derived_ones():
    assert entries(Supplied) == [("name", "state['name'] != 'root'", "Reserved")]


def test_the_crud_form_carries_its_entity_constraints():
    comp = component(Members, route="/val-members/new")
    assert [v["fieldId"] for v in comp["validations"]] == ["name", "age"]


def test_the_server_rejects_a_save_breaking_min():
    STORE.clear()
    inc = handler().handle(
        RunActionRq(
            route="/val-members/new",
            action_id="create",
            server_side_type=type_name(Members),
            component_state={"name": "Kid", "age": 12},
        )
    )
    assert inc.messages[0].variant == "error"
    assert "Age: Must be at least 18" in inc.messages[0].text
    assert STORE == []


def test_the_server_accepts_a_valid_save():
    STORE.clear()
    inc = handler().handle(
        RunActionRq(
            route="/val-members/new",
            action_id="create",
            server_side_type=type_name(Members),
            component_state={"name": "Ann", "age": 30},
        )
    )
    assert inc.messages[0].variant != "error"
    assert [m.name for m in STORE] == ["Ann"]


def test_a_wizard_carries_only_the_current_steps_constraints():
    assert [v["fieldId"] for v in component(SignUp)["validations"]] == ["name"]


@ui("val-button")
class Booking:
    guest: Annotated[str, Required()] = ""
    adults: Annotated[int, Required()] = 0
    nights: Annotated[int, Max(10)] = 1
    rooms: Annotated[int | None, Min(1)] = None
    nick: Annotated[str, Required(), Hidden("state.nights > 5")] = ""

    @button
    def save(self):
        return Message("saved")


def run_button(state: dict) -> dict:
    """The toast the user reads — through the error boundary, as the adapters answer it."""
    from mateu_ui.core import error_boundary

    try:
        inc = handler().handle(
            RunActionRq(
                route="/val-button",
                action_id="save",
                server_side_type=type_name(Booking),
                component_state=state,
            )
        )
    except Exception as e:  # noqa: BLE001 - the boundary decides what is shown
        return error_boundary.describe(e, "save")
    return inc.model_dump(by_alias=True, mode="json")["messages"][0]


def test_a_button_runs_when_the_form_is_valid():
    # adults = 0 is a value; rooms left empty satisfies Min; nick is the browser's to judge
    assert run_button({"guest": "Ana", "adults": 0, "nights": 3})["text"] == "saved"


def test_the_server_refuses_a_button_when_a_constraint_is_broken():
    # Java parity (ServerSideValidationSyncTest): the client checks first, the server again
    message = run_button({"guest": "", "adults": 2, "nights": 12, "rooms": 0})
    assert message["title"] == "There are validation errors"
    assert "• Guest: Cannot be empty" in message["text"]
    assert "• Nights: Must be at most 10" in message["text"]
    assert "• Rooms: Must be at least 1" in message["text"]
    assert "Nick" not in message["text"]


@ui("val-open-length")
@title("Open length")
class OpenLength:
    nickname: Annotated[str, Length(min=2)] = ""


def test_an_open_maximum_reads_as_javas_integer_max_value():
    # Java's @Size(min = 2): max defaults to Integer.MAX_VALUE — no `<=` entry, and the message
    # names it (it said "∞" here, a wire difference from Java and .NET)
    assert entries(OpenLength) == [
        (
            "nickname",
            "state['nickname'] == null || state['nickname'] === '' || state['nickname'].length === undefined"
            " || state['nickname'].length >= 2",
            "Size must be between 2 and 2147483647",
        )
    ]


class SuppliedRecord(ValidationSupplier):
    id: str = ""
    name: Annotated[str, Required()] = "one"
    age: Annotated[int, Min(18)] = 18

    def __init__(self, id=""):
        self.id = id

    def validations(self):
        return []


SUPPLIED_SAVED: list = []


@ui("val-supplied-records")
class SuppliedRecords(Crud[SuppliedRecord]):
    def fetch(self, search=None):
        return [SuppliedRecord("r1")]

    def save(self, item):
        SUPPLIED_SAVED.append((item.name, item.age))


def test_a_crud_saves_a_record_that_supplies_its_own_validations():
    SyncHandler(MateuRegistry(SuppliedRecords)).handle(RunActionRq(
        route="val-supplied-records/r1/edit", server_side_type=type_name(SuppliedRecords), action_id="save",
        component_state={"name": "", "age": 3},
    ))
    assert SUPPLIED_SAVED == [("", 3)]
