"""One picked from a list by somebody who can't see the ids stores, and gives an action, what the "picks" of
conformance/client/another-object.json say. Only here: in .NET and TypeScript a list can't offer an object."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.identity import Identity
from mateu_ui.dtos import Option
from mateu_ui.uidl import Crud, EyesOnly, Lookup, ReadOnly, Step, UserFacingException, Wizard, button, ui

PICKS = json.loads((Path(__file__).resolve().parents[3] / "conformance/client/another-object.json").read_text())["picks"]
DONE: list = []


class PkOne:
    id: Annotated[str, EyesOnly(roles="boss")] = None
    name: str = None
    city: str = None
    code: Annotated[str, ReadOnly()] = "new"
    credit: Annotated[str, EyesOnly(roles="boss")] = "none"

    @button()
    def check(self):
        DONE.append(self)


def one(id, name, city):
    made = PkOne()
    made.id, made.name, made.city, made.code, made.credit = id, name, city, f"c{id}", f"of {id}"
    return made


def ana():
    return one("1", "Ana", "Palma")


def offered(field_name):
    if field_name.rpartition("-")[2] not in ("chosen", "several"):
        return []
    return [
        Option(value=ana(), label="Ana"),
        Option(value="other", label="Others", children=[Option(value=one("2", "Bea", "Inca"), label="Bea")]),
        *(Option(value=one(id, "Leo", "Inca"), label="Leo") for id in "34"),
    ]


class PkInner:
    chosen: Annotated[PkOne, Lookup()] = None


class PkOrder:
    id: str = None
    chosen: Annotated[PkOne, Lookup()] = None
    plain: PkOne = None
    inner: PkInner = None
    several: Annotated[list[PkOne], Lookup()] = None


@ui("pk-orders")
class PkOrders(Crud[PkOrder]):
    def options(self, field_name):
        return offered(field_name)

    def fetch(self, search=None):
        return []

    def get(self, id):
        order = PkOrder()
        order.id, order.inner = id, PkInner()
        order.plain = ana()
        if id == "1":
            order.chosen, order.inner.chosen, order.several = ana(), ana(), [ana(), one("3", "Leo", "Inca")]
        return order

    def save(self, entity):
        entity.id = entity.id or "9"
        DONE.append(entity)

    def delete(self, id):
        pass


@ui("pk-page")
class PkPage:
    chosen: Annotated[PkOne, Lookup()] = None

    def options(self, field_name):
        return offered(field_name)

    def __init__(self):
        self.chosen = ana()

    @button()
    def keep(self):
        DONE.append(self)


@ui("pk-empty-page")
class PkEmptyPage(PkPage):
    def __init__(self):
        pass


@ui("pk-wizard")
class PkWizard(Wizard):
    chosen: Annotated[PkOne, Lookup(), Step(1)] = None
    note: Annotated[str, Step(2)] = ""

    def options(self, field_name):
        return offered(field_name)

    def __init__(self):
        self.chosen = ana()

    def before_step_navigate(self, from_step, to_step):
        DONE.append(self)


@ui("pk-empty-wizard")
class PkEmptyWizard(PkWizard):
    def __init__(self):
        pass


def act(view, route, action, state, role="staff"):
    DONE.clear()
    handler = SyncHandler(MateuRegistry(sys.modules[__name__]), identity_provider=lambda: Identity(name="ann", roles=(role,)))
    try:
        handler.handle(RunActionRq(
            route=route, consumed_route=route.split("/")[0], action_id=action, server_side_type=type_name(view), component_state=state))
    except UserFacingException as refused:
        assert "could not be found" in str(refused) and not DONE
        return None
    assert DONE
    return DONE[0]


def said(what):
    if what is None or not (what.id or what.name or what.city):
        return "none"
    return "/".join((what.id or "", what.name or "", what.city or "", what.code, what.credit))


def state_of(field, sent, beside):
    return {field: dict(sent), **{f"{field}-{k}": v for k, v in beside.items()}}


WAYS = {
    "save": (PkOrders, "pk-orders/1/edit", "pk-orders/2/edit", "save", "chosen"),
    "save of an object inside": (PkOrders, "pk-orders/1/edit", "pk-orders/2/edit", "save", "inner-chosen"),
    "page": (PkPage, "pk-page", "pk-empty-page", "keep", "chosen"),
    "wizard step": (PkWizard, "pk-wizard", "pk-empty-wizard", "next", "chosen"),
    "action of the object in a record's form": (PkOrders, "pk-orders/1/edit", "pk-orders/2/edit", "nested-form-action-chosen-check", ""),
}


UNSAVED = ("page", "wizard step", "action of the object in a record's form")


@pytest.mark.parametrize("way", WAYS)
def test_the_one_that_was_picked_is_the_one_the_list_offered(way):
    view, full, empty, action, field = WAYS[way]
    wrong = []
    for there, sent, beside, saved, given in PICKS:
        expected = given if way in UNSAVED else saved
        cls = view if there or view is PkOrders else {PkPage: PkEmptyPage, PkWizard: PkEmptyWizard}[view]
        ran = done = act(cls, full if there else empty, action, state_of(field or "chosen", sent, beside))
        for name in field.split("-") if ran and field else ():
            done = getattr(done, name)
            if done is None:
                break
        if (stored := said(done) if ran else "refused") != expected:
            wrong.append(f"{there} {sent} beside {beside}: {stored}, not {expected}")
    assert len(PICKS) > 100 and not wrong, f"{len(wrong)} wrong\n" + "\n".join(wrong)


def test_a_new_record_takes_the_one_that_was_picked():
    assert said(act(PkOrders, "pk-orders/new", "save", {"chosen": {"name": "Bea"}}).chosen) == "2/Bea/Inca/c2/of 2"


def test_whoever_sees_the_id_says_it_and_an_object_of_no_list_is_the_one_there_was():
    assert said(act(PkOrders, "pk-orders/1/edit", "save", {"chosen": {"id": "1", "name": "Bea"}}, "boss").chosen) == "1/Bea/Palma/c1/of 1"
    assert said(act(PkOrders, "pk-orders/1/edit", "save", {"plain": {"name": "Bea"}}).plain) == "1/Bea/Palma/c1/of 1"


@pytest.mark.parametrize("sent,stored", [
    ([{"name": "Ana", "city": "Palma"}, {"name": "Leo"}], ["1/Ana/Palma/c1/of 1", "3/Leo/Inca/c3/of 3"]),
    ([{"name": "Bea"}], ["2/Bea/Inca/c2/of 2"]),
    ([{"name": "Ana"}, {"name": "Bea"}], ["1/Ana/Palma/c1/of 1", "2/Bea/Inca/c2/of 2"]),
    ([{"name": "Bea"}, {"name": "Leo"}], ["2/Bea/Inca/c2/of 2", "3/Leo/Inca/c3/of 3"]),
    ([{"name": "Zoe"}], None),
    ([{"name": "Ana"}, {"name": "Zoe"}], None),
])
def test_each_of_several_that_were_picked_is_the_one_the_list_offered(sent, stored):
    order = act(PkOrders, "pk-orders/1/edit", "save", {"several": sent})
    assert (order and [said(one) for one in order.several]) == stored


@pytest.mark.parametrize("city,stored", [("", "2/Bea//c2/of 2"), ("Palma", "2/Bea/Palma/c2/of 2")])
def test_a_field_of_the_one_picked_cleared_or_typed_as_the_old_one_had_it_is_saved(city, stored):
    # Ana is there; Bea is picked, her form drawn with her, and its city cleared, or typed as Ana's
    sent = {"name": "Bea", "city": "Inca"}
    assert said(act(PkOrders, "pk-orders/1/edit", "save", state_of("chosen", sent, {"name": "Bea", "city": city})).chosen) == stored
