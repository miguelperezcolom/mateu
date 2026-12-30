"""A ``:parameter`` in a ``@ui`` route (Java's ``@UI("/things/:id")``): the route answers, and the view gets the value."""

from __future__ import annotations

import pytest

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, Message, button, title, ui


@ui("/param-things/:thing_id")
@title("Thing")
class ParamThing:
    thing_id: str = ""
    name: str = "unnamed"

    @button()
    def ping(self):
        return Message.success("pinged " + self.thing_id)


class Order:
    id: str = ""
    name: str = ""

    def __init__(self, id="", name=""):
        self.id, self.name = id, name


@ui("/param-cust/:parent/orders")
@title("Orders")
class ParamOrders(Crud[Order]):
    parent: str | None = None

    def fetch(self, search):
        return [Order("o1", "of " + self.parent)]

    def get(self, id):
        return Order(id, "of " + self.parent)


def run(route, action="", type_=None, consumed="_empty"):
    handler = SyncHandler(MateuRegistry(ParamThing, ParamOrders))
    answer = handler.handle(RunActionRq(
        route=route, consumed_route=consumed, server_side_type=type_name(type_) if type_ else None,
        action_id=action, initiator_component_id="c", component_state={},
    ))
    return answer.model_dump_json(by_alias=True)


@pytest.mark.parametrize("consumed", ["_empty", ""])
def test_the_route_answers_and_the_view_gets_the_value(consumed):
    answer = run("/param-things/7", consumed=consumed)
    assert "Route not found" not in answer
    assert '"thingId":"7"' in answer


def test_its_actions_see_the_value():
    assert "pinged 7" in run("/param-things/7", "ping", ParamThing, "/")


def test_a_crud_below_a_parameter_lists_for_it():
    assert "Route not found" not in run("/param-cust/42/orders")
    assert "of 42" in run("/param-cust/42/orders", "search", ParamOrders, "/param-cust/42/orders")
    assert "of 42" in run("/param-cust/42/orders/o1", consumed="/")
