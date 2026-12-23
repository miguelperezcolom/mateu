"""To change the customer of an order is to say another one, by an id that no form may let anybody edit: that one is
saved, with nothing of the one before. With the same id its own fixed fields stay as they are; with none there is no
customer any more. The four backends. And what a list of options says of each object is what its caller may read."""
from __future__ import annotations

import json
import sys
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.dtos import Option
from mateu_ui.uidl import (
    Crud, EyesOnly, GeneratedValue, Hidden, InlineEditing, Lookup, ReadOnly, ReadOnlyUnless, Stereotype, UserFacingException, app, app_context, ui,
)
from mateu_ui.uidl.components import Component, FormField, OptionItem, VerticalLayout


class RfPlace:
    town: str = None


class RfPlain:
    id: str = None
    name: str = ""
    city: str = ""
    place: RfPlace = None
    code: Annotated[str, ReadOnly()] = "new"

    def __str__(self):
        return f"{self.id}/{self.name}/{self.city}/{self.code}"


class RfHidden(RfPlain):
    id: Annotated[str, Hidden()] = None


class RfReadOnly(RfPlain):
    id: Annotated[str, ReadOnly()] = None


class RfRecord(RfPlain):
    id: Annotated[str, GeneratedValue(lambda: "9")] = None


class RfKept:
    id: str = None
    name: str = ""
    credit: Annotated[str, EyesOnly(roles="boss")] = "none"


def make(cls, id="1", name="Ana", **more):
    one = cls()
    for key, value in {"id": id, "name": name, **more}.items():
        setattr(one, key, value)
    return one


class RfOrder:
    id: str = None
    plain: RfPlain = None
    hidden: RfHidden = None
    read_only: RfReadOnly = None
    chosen: Annotated[RfPlain, Lookup()] = None
    kept: Annotated[RfKept, Lookup()] = None
    owned: RfKept = None
    record: RfRecord = None
    locked: Annotated[RfPlain, ReadOnlyUnless(roles="boss")] = None


FIELDS = ["plain", "hidden", "readOnly", "chosen"]
NAMES = {"readOnly": "read_only"}
SAVED: list = []


@ui("rf-orders")
class RfOrders(Crud[RfOrder]):
    def options(self, field_name):
        return [
            Option(value=make(RfKept, None, "No id"), label="No id"), Option(value=make(RfKept, "2", "Bo", credit="hush"), label="Bo"), (make(RfKept, "3", "Cy", credit="hush"), "Cy")
        ]

    def fetch(self, search=None):
        return [self.get("1")]

    def get(self, id):
        order = make_order()
        return order if id == "1" else None

    def save(self, entity):
        entity.id = entity.id or "9"
        SAVED.append(entity)

    def delete(self, id):
        pass


def make_place():
    place = RfPlace()
    place.town = "Deia"
    return place


def make_order():
    order = RfOrder()
    order.id = "1"
    for field, cls in {"plain": RfPlain, "hidden": RfHidden, "read_only": RfReadOnly, "chosen": RfPlain}.items():
        setattr(order, field, make(cls, city="Palma", code="c1", place=make_place()))
    order.locked, order.record = make(RfPlain), make(RfRecord, place=make_place())
    order.kept, order.owned = make(RfKept, credit="hush"), make(RfKept, credit="hush")
    return order


BO = {"id": "2", "name": "Bo", "city": "Inca", "code": "c2"}


def ask(action, state, route="rf-orders/1/edit"):
    return SyncHandler(MateuRegistry(sys.modules[__name__])).handle(RunActionRq(
        route=route, consumed_route="rf-orders", action_id=action, server_side_type=type_name(RfOrders), component_state=state))


def form(route="rf-orders/1/edit"):
    """The form as the browser sends it: each object, and its inputs beside it."""
    return dict(ask("", {}, route).fragments[0].state)


def save(state, route="rf-orders/1/edit"):
    SAVED.clear()
    answer = ask("save", state, route)
    assert len(SAVED) == 1, answer.messages
    return SAVED[0]


def the(order, field):
    return getattr(order, NAMES.get(field, field))


@pytest.mark.parametrize("field", FIELDS)
def test_another_is_saved_with_nothing_of_the_one_before(field):
    assert str(the(save({**form(), field: {**BO, "place": {"town": "Inca"}}}), field)) == "2/Bo/Inca/c2"


@pytest.mark.parametrize("field", [*FIELDS, "kept", "owned", "locked"])
def test_with_none_there_is_none_any_more(field):
    order = save({**form(), field: None})
    # the reference itself is not for them to change in the last one
    assert [f for f in [*FIELDS, "kept", "owned", "locked"] if the(order, f) is None] == ([field] if field != "locked" else [])


@pytest.mark.parametrize("field", FIELDS)
def test_the_same_keeps_what_nobody_edits(field):
    state = form()
    state = {**state, field: {**state[field], "code": "F"}, f"{field}-code": "F", f"{field}-city": "Soller"}
    assert str(the(save(state), field)) == "1/Ana/Soller/c1"


@pytest.mark.parametrize("field", FIELDS)
def test_a_new_record_has_the_one_it_says(field):
    route = "rf-orders/new"
    assert str(the(save({**form(route), field: BO}, route), field)) == "2/Bo/Inca/c2"
    assert str(the(save({**form(route), field: {**BO, "id": ""}}, route), field)).endswith("/Bo/Inca/new")


def test_the_id_of_a_value_is_one_more_field():
    for name in ("Ana", "Bo"):
        assert str(save({**form(), "plain-id": "P2", "plain-name": name}).plain) == f"P2/{name}/Palma/c1"
    for field in ("hidden", "readOnly"):
        assert str(the(save({**form(), f"{field}-id": "P2", f"{field}-name": "Bo"}), field)) == "1/Bo/Palma/c1"
    SAVED.clear()
    with pytest.raises(UserFacingException, match="data that you can't see"):
        ask("save", {**form(), "owned-id": "P2"})
    with pytest.raises(UserFacingException, match="data that you can't see"):
        ask("save", {**form(), "owned": None, "owned-id": "P2"})
    assert SAVED == []


@pytest.mark.parametrize("field", ["chosen", "kept", "record"])
@pytest.mark.parametrize("whole", [True, False])
@pytest.mark.parametrize("more", [{}, {"name": "Bo"}])
def test_another_id_written_in_its_input_is_not_saved(field, whole, more):
    state = {**form(), f"{field}-id": "2", **{f"{field}-{k}": v for k, v in more.items()}}
    if not whole:
        del state[field]
    SAVED.clear()
    with pytest.raises(UserFacingException, match="can't be changed by its id alone"):
        ask("save", state)
    with pytest.raises(UserFacingException, match="can't be changed by its id alone"):
        ask("save", {**state, field: None})
    assert SAVED == []


@pytest.mark.parametrize("field", FIELDS)
def test_one_sent_whole_is_saved_whatever_its_inputs_say(field):
    assert str(the(save({**form(), field: {**BO, "place": {"town": "Inca"}}, f"{field}-id": "2"}), field)) == "2/Bo/Inca/c2"


@pytest.mark.parametrize("field", FIELDS)
def test_a_new_record_may_say_only_the_id_of_the_one_it_has(field):
    route = "rf-orders/new"
    for bare in ({**form(route), field: {"id": "2"}}, {field: {"id": "2"}}):
        assert str(the(save(bare, route), field)) == "2///new"


@pytest.mark.parametrize("field", ["plain", "hidden", "readOnly"])
def test_a_value_is_not_emptied_by_what_was_not_sent(field):
    for part in ({"id": "2"}, {"id": "2", "name": "Bo"}):
        for beside in (form(), {}):
            SAVED.clear()
            with pytest.raises(UserFacingException, match="only part of its fields"):
                ask("save", {**beside, field: part})
            assert SAVED == []


@pytest.mark.parametrize("field", ["chosen", "record"])
def test_a_record_may_be_said_by_its_id_alone(field):
    assert str(the(save({**form(), field: {"id": "2"}}), field)) == "2///new"


@pytest.mark.parametrize("field", ["chosen", "record"])
def test_what_the_form_still_says_of_the_one_before_is_not_of_another(field):
    state = {**form(), field: {"id": "2"}}
    assert state[f"{field}-name"] == "Ana"
    one = the(save({**state, f"{field}-place-town": "Deia"}), field)
    assert str(one) == "2///new" and (one.place is None or not one.place.town)


@pytest.mark.parametrize("field", ["plain", "chosen", "record", "kept"])
@pytest.mark.parametrize("no_id", [{}, {"id": None}, {"id": ""}])
def test_one_with_no_id_is_never_taken_for_one_of_the_options(field, no_id):
    route = "rf-orders/new"
    for beside in (form(route), {}):
        assert the(save({**beside, field: {**no_id, "name": "Eve"}}, route), field).name == "Eve"
    one = the(save({**form(), field: {**no_id, "name": "Eve"}}), field)
    assert (one.id or "1", one.name) == ("1", "Eve")


def test_one_with_something_its_user_may_not_see_is_never_half_of_each():
    SAVED.clear()
    with pytest.raises(UserFacingException, match="data that you can't see"):
        ask("save", {**form(), "kept": {"id": "2", "name": "Bo"}})
    assert SAVED == []
    assert save({**form(), "kept": {"id": "1", "name": "Bo"}}).kept.credit == "hush"


def test_the_options_say_what_their_caller_may_read():
    found = ask("search-kept", {}).fragments[0].data
    assert "hush" not in json.dumps(found)
    assert [o["value"] for o in found["kept"]["content"]][1:] == [{"id": "2", "name": "Bo"}, "3"]


def held(id):
    return make(RfKept, id, "Bo", credit="hush")


class RfLine:
    id: str = None
    kind: str = None


@ui("rf-page")
class RfPage:
    kind: str = None
    combo: Annotated[str, Stereotype("combobox")] = None
    lines: Annotated[list[RfLine], InlineEditing()] = []
    fluent: Component = None

    def __init__(self):
        rich = OptionItem(value=held("5"), label="x", children=[OptionItem(value=held("6"), label="y")])
        self.fluent = VerticalLayout(content=(FormField(field_id="f", options=(rich, (held("7"), "z"))),))

    def options(self, field_name):
        return [Option(value=held("2"), label="Bo", children=[Option(value=held("3"), label="Cy")]), (held("4"), held("4"))]


@app("rf-app")
class RfApp:
    @app_context("Who")
    def who(self):
        return [Option(value=held("2"), label="Bo"), (held("4"), "Di")]


@pytest.mark.parametrize("cls", [RfPage, RfApp])
def test_no_option_of_a_page_or_a_header_says_what_its_caller_may_not_read(cls):
    route = "rf-page" if cls is RfPage else "rf-app"
    drawn = SyncHandler(MateuRegistry(sys.modules[__name__])).handle(RunActionRq(
        route=route, consumed_route=route, action_id="", server_side_type=type_name(cls), component_state={})).model_dump_json(by_alias=True)
    assert '"value":{"id":"2","name":"Bo"}' in drawn and "hush" not in drawn
