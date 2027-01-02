"""What the bank and transfers cases found, on the Python server (Java is the reference)."""

from __future__ import annotations

import sys
from dataclasses import dataclass
from enum import Enum
from typing import Annotated

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import (
    Disabled,
    Hidden,
    Listing,
    ListingData,
    Message,
    Required,
    Step,
    TitleSupplier,
    button,
    Wizard,
    toolbar,
    trigger,
    TriggerType,
    ui,
    wizard_completion_action,
)
from mateu_ui.uidl.components import Button


@dataclass
class Row:
    id: str = ""


@ui("/p7/wizard")
@trigger(TriggerType.on_value_change, "price", property_name="kind")
class Rules(Wizard, TitleSupplier):
    kind: Annotated[str, Step(1)] = ""
    reason: Annotated[str, Step(1), Required(), Hidden("state.kind != 'x'")] = ""
    code: Annotated[str, Step(1), Disabled()] = ""
    check: Annotated[Button, Step(1)] = Button(label="Check it", action_id="checkIt")
    city: Annotated[str, Step(2)] = ""
    done: Annotated[str, Step(3)] = ""

    def title(self):
        return "Booking"

    def check_it(self):
        return Message(f"Checked {self.kind}")

    def price(self):
        self.reason = f"for {self.kind}"

    @toolbar("Help")
    def help(self):
        return Message("Help is on the way")

    def before_step_navigate(self, current, target):
        return self if self.kind == "stay" else None

    @wizard_completion_action("Join")
    def join(self):
        return None


def handler_():
    return SyncHandler(MateuRegistry([sys.modules[__name__]]))


def run(cls, action_id="", **state):
    return handler_().handle(
        RunActionRq(server_side_type=type_name(cls), route=getattr(cls, "__mateu_ui__"), action_id=action_id, component_state=state)
    ).model_dump(by_alias=True, mode="json")


def walk(node):
    if isinstance(node, dict):
        yield node
        node = list(node.values())
    if isinstance(node, list):
        for item in node:
            yield from walk(item)


def component(answer):
    return answer["fragments"][0]["component"]


def test_the_rules_of_the_step_travel():
    wire = component(run(Rules))
    assert [(r["fieldName"], r["fieldAttribute"]) for r in wire["rules"]] == [("code", "disabled"), ("reason", "hidden")]


def test_a_hidden_required_field_does_not_stop_the_step():
    answer = run(Rules, "next", __step=1)
    assert not answer["messages"]
    assert component(answer)["initialData"]["__step"] == 2


def test_a_veto_answering_the_wizard_redraws_it():
    answer = run(Rules, "next", __step=1, kind="stay")
    assert component(answer)["initialData"]["__step"] == 1


def test_the_buttons_of_a_step_are_drawn_and_run():
    opened = run(Rules)
    ids = {n.get("actionId") for n in walk(opened)}
    assert {"help", "checkIt"} <= ids
    advertised = {a["id"] for a in component(opened)["actions"]}
    assert {"help", "checkIt", "price"} <= advertised
    for action, text in (("help", "Help is on the way"), ("checkIt", "Checked x")):
        answer = run(Rules, action, __step=1, kind="x")
        assert [m["text"] for m in answer["messages"]] == [text]
        assert answer["fragments"]
        assert not [c for c in answer["commands"] if c["type"] == "SetWindowTitle"]


def test_the_class_trigger_travels_and_runs():
    opened = component(run(Rules))
    assert [(t["type"], t["actionId"]) for t in opened["triggers"]] == [("OnValueChange", "price")]
    assert component(run(Rules, "price", __step=1, kind="van"))["initialData"]["reason"] == "for van"


def test_a_title_supplier_names_the_wizard():
    answer = run(Rules)
    assert answer["commands"][0]["data"] == "Booking"
    assert any(n.get("text") == "Booking" for n in walk(answer))


class Vehicle(Enum):
    SEDAN = "Sedan (3)"
    VAN = "Van (8)"

    def __str__(self):
        return self.value


@ui("/p7/names")
class Names:
    birth_date: Annotated[str, Hidden("state.birth_date != ''")] = ""
    home_country: str = ""
    vehicle: Vehicle = Vehicle.SEDAN

    def options(self, field_name):
        return [("es", "Spain")] if field_name == "home_country" else None


def field(answer, field_id):
    return next(n for n in walk(answer) if n.get("type") == "FormField" and n.get("fieldId") == field_id)


def test_options_answers_to_the_name_the_code_has():
    assert [o["value"] for o in field(run(Names), "homeCountry")["options"]] == ["es"]


def test_an_expression_naming_a_field_as_the_code_does_is_said_once(caplog):
    with caplog.at_level("WARNING"):
        registry = MateuRegistry([Names])
        registry._register(Names)
    said = [r.getMessage() for r in caplog.records if "state.birth_date" in r.getMessage()]
    assert len(said) == 1 and "write state.birthDate" in said[0]


def test_the_labels_of_an_enum_go_through_the_translator():
    class Spanish:
        def translate(self, text):
            return {"Sedan (3)": "Turismo (3)"}.get(text, text)

    answer = SyncHandler(MateuRegistry([sys.modules[__name__]]), translator=Spanish()).handle(
        RunActionRq(server_side_type=type_name(Names), route="/p7/names")
    ).model_dump(by_alias=True, mode="json")
    assert [(o["value"], o["label"]) for o in field(answer, "vehicle")["options"]] == [
        ("SEDAN", "Turismo (3)"), ("VAN", "Van (8)")]


def test_a_query_is_no_part_of_the_route():
    answer = handler_().handle(RunActionRq(route="/p7/names?x=1")).model_dump(by_alias=True, mode="json")
    assert field(answer, "vehicle")


def test_an_apostrophe_does_not_split_a_word():
    from mateu_ui.core.naming import humanize, humanize_constant

    assert humanize("vehicle's_driver") == "Vehicle's driver"
    assert humanize_constant("Vehicle's driver") == "Vehicle's driver"
    assert humanize_constant("DRIVER’S") == "Driver’s"


def test_importing_the_ui_warns_about_nothing_of_ours():
    import subprocess

    out = subprocess.run(
        [sys.executable, "-W", "always", "-c", "import mateu_ui.uidl, mateu_ui.core, mateu_ui.fastapi"],
        capture_output=True, text=True,
    )
    assert "mateu_ui" not in out.stderr, out.stderr


@ui("/p7/rows")
class Rows(Listing[Row]):
    def search(self, request):
        return ListingData([])

    @toolbar("Flight delayed")
    def flight_delayed(self):
        return Message("noted")


def test_a_listing_s_toolbar_is_drawn_and_runs():
    opened = run(Rows)
    assert any(n.get("actionId") == "flightDelayed" and n.get("label") == "Flight delayed" for n in walk(opened))
    assert [m["text"] for m in run(Rows, "flightDelayed")["messages"]] == ["noted"]


def test_a_query_is_no_part_of_the_route():
    for route in ("/p7/wizard?x=1", "p7/wizard?page=1&y=a/b", "/p7/wizard#part"):
        answer = handler_().handle(RunActionRq(route=route)).model_dump(by_alias=True, mode="json")
        assert component(answer).get("serverSideType") == type_name(Rules), route


class Car(Enum):
    SEDAN = "Sedan (3)"
    PEOPLE_MOVER = 2


@ui("/p7/cars")
class Cars:
    car: Car = Car.PEOPLE_MOVER
    extras: list[Car] = None

    def __init__(self):
        self.extras = [Car.SEDAN]

    @button("Read")
    def read(self):
        return Message(f"{self.car is Car.SEDAN} {self.extras == [Car.SEDAN, Car.PEOPLE_MOVER]}")


def test_an_enum_whose_value_is_not_its_name_comes_back_as_it_was_assigned():
    wire = component(handler_().handle(
        RunActionRq(server_side_type=type_name(Cars), route="/p7/cars")).model_dump(by_alias=True, mode="json"))
    state = wire["initialData"]
    options = [o["value"] for n in walk(wire) for o in (n.get("options") or []) if n.get("fieldId") == "car"]
    assert options == ["SEDAN", "PEOPLE_MOVER"]
    assert state["car"] == "PEOPLE_MOVER" and state["extras"] == ["SEDAN"]
    answer = run(Cars, "read", car="SEDAN", extras=["SEDAN", "PEOPLE_MOVER"])
    assert answer["messages"][0]["text"] == "True True"


def test_a_text_written_where_a_component_goes_is_that_text():
    from mateu_ui.core.mapper import ReflectionMapper
    from mateu_ui.uidl import components as fluent

    card = ReflectionMapper().map_component(fluent.Card(title="Lisbon", footer="From 40 EUR"))
    assert card.metadata.title.metadata.text == "Lisbon"
    assert card.metadata.footer.metadata.text == "From 40 EUR"
