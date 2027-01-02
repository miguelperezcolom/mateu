"""Ports 8: a message that names the wrong fields, and a chart that answers written in a definition."""

from pydantic import BaseModel

from mateu_ui.core.error_boundary import describe
from mateu_ui.uidl import Message


def wire(message: Message) -> dict:
    return message.to_wire().model_dump(by_alias=True)


def test_a_message_names_the_fields_that_are_wrong_in_order():
    one = wire(Message.invalid("email", "Already used"))
    assert (one["variant"], one["text"], one["duration"]) == ("error", "Already used", 0)
    assert one["fieldErrors"] == {"email": "Already used"}
    two = wire(Message.invalid({"email": "Already used"}).with_field_error("code", "Unknown code"))
    assert two["text"] == "Already used\nUnknown code"
    assert list(two["fieldErrors"]) == ["email", "code"]


def test_a_text_of_ones_own_stays_and_a_message_without_field_errors_says_none():
    own = wire(Message.error("The supplier refused it").with_field_error("code", "Unknown"))
    assert own["text"] == "The supplier refused it"
    assert "fieldErrors" not in wire(Message.error("no"))
    assert "fieldErrors" not in wire(Message.invalid({}))


def test_a_validation_error_names_the_fields_it_refused():
    class Line(BaseModel):
        unit_price: int

    class Order(BaseModel):
        first_name: str
        lines: list[Line]

    try:
        Order(lines=[{"unit_price": "x"}])
    except Exception as error:  # noqa: BLE001
        message = describe(error)
    assert message["title"] == "Validation error"
    assert list(message["fieldErrors"]) == ["firstName", "lines[0].unitPrice"]
