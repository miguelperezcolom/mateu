"""A REFUSED save persists nothing. The save bound the request's state straight onto the record
``get()`` returned — for an in-memory store, the stored instance itself — and only then checked
the required fields and constraints: the refusal was answered, and the refused values stayed in
the store (a quantity of 0 past ``Min(1)``). The edit now binds onto a detached copy, as .NET's
``CopyOf`` and this port's own ``update_row`` do."""

import sys
from pathlib import Path
from typing import Annotated

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import Crud, Min, Required, ui  # noqa: E402


class Line:
    sku: str = ""
    units: int = 1

    def __init__(self, sku="", units=1):
        self.sku, self.units = sku, units


class Address:
    city: str = ""

    def __init__(self, city=""):
        self.city = city


class Basket:
    id: str = ""
    name: Annotated[str, Required()] = ""
    quantity: Annotated[int, Min(1)] = 5
    address: Address | None = None
    lines: list[Line] | None = None

    def __init__(self):
        self.address = Address("Palma")
        self.lines = [Line("A", 1)]


STORE: dict[str, Basket] = {}


@ui("refused-baskets")
class Baskets(Crud[Basket]):
    def fetch(self, search):
        return list(STORE.values())

    def get(self, id):
        return STORE.get(id)  # an in-memory store: the stored instance itself

    def save(self, entity):
        STORE[entity.id] = entity

    def delete(self, id):
        STORE.pop(id, None)


MODULE = sys.modules[__name__]


@pytest.fixture(autouse=True)
def _seed():
    STORE.clear()
    basket = Basket()
    basket.id, basket.name = "b1", "Weekly"
    STORE["b1"] = basket


def save(state: dict):
    return SyncHandler(MateuRegistry(MODULE)).handle(RunActionRq(
        route="/refused-baskets/b1/edit", consumed_route="/refused-baskets",
        server_side_type=type_name(Baskets), action_id="save",
        initiator_component_id="c1", component_state=state,
    ))


def test_a_save_refused_by_a_constraint_leaves_the_stored_record_as_it_was():
    answer = save({
        "name": "Forged", "quantity": 0,
        "address": {"city": "Forged"}, "address-city": "Forged",
        "lines": [{"sku": "FORGED", "units": 99}],
    })
    assert [m.text for m in answer.messages] == ["Quantity: Must be at least 1"]
    stored = STORE["b1"]
    assert (stored.name, stored.quantity) == ("Weekly", 5)
    assert stored.address.city == "Palma"
    assert [(line.sku, line.units) for line in stored.lines] == [("A", 1)]


def test_a_save_refused_for_a_missing_field_leaves_the_stored_record_as_it_was():
    answer = save({"name": "", "quantity": 7})
    assert [m.text for m in answer.messages] == ["Please fill: Name"]
    assert (STORE["b1"].name, STORE["b1"].quantity) == ("Weekly", 5)


def test_an_accepted_save_stores_what_was_sent():
    save({"name": "Monthly", "quantity": 7, "address-city": "Inca"})
    stored = STORE["b1"]
    assert (stored.name, stored.quantity, stored.address.city) == ("Monthly", 7, "Inca")
