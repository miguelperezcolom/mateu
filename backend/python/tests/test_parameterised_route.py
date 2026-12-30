"""A ``:parameter`` in a ``@ui`` route (Java's ``@UI("/things/:id")``): the route answers, and the view gets the value."""

from __future__ import annotations

import json

from typing import Annotated

import pytest

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, Listing, Message, ReadOnly, Subresource, UserFacingException, app, button, menu_item, title, ui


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


SAVED: list = []


class Bill:
    id: str = ""
    name: str = ""
    note: str | None = None

    def __init__(self, id="", name="", note=None):
        self.id, self.name, self.note = id, name, note


class BillStore(Crud[Bill]):
    def fetch(self, search=None):
        return [Bill("b1", "One")]

    def get(self, id):
        return Bill("b1", "One", "kept") if id == "b1" else None

    def save(self, item):
        SAVED.append((item.id, item.name, item.note))
        return item.id or "b9"


@ui("/param-owners/:id/bills")
class OwnerBills(BillStore):
    id: str | None = None


@ui("/param-owners/:parent/notes")
class OwnerNotes(Listing[Bill]):
    parent: str | None = None

    def search(self, request, http=None):
        return [Bill("n1", f"of {self.parent}")]


@ui("/param-bills")
class Bills(BillStore):
    pass


@ui("/param-bills/:id")
class BillPage:
    id: str = ""
    note: str | None = "default"

    @button()
    def keep(self):
        return Message.success(f"note {self.note}")


@ui("/:slug")
class Slug:
    slug: str = ""


@ui("/:area/:page")
class AreaPage:
    area: str = ""


@app("Root")
class Root:
    @menu_item("Bills")
    def bills(self) -> "Bills":
        return Bills()


@app("Desk")
@ui("/param-desk")
class Desk:
    @menu_item("Bills")
    def bills(self) -> "Bills":
        return Bills()


def ask(classes, route, type_=None, action="", state=None):
    answer = SyncHandler(MateuRegistry(*classes)).handle(RunActionRq(
        route=route, consumed_route="/", server_side_type=type_name(type_) if type_ else None,
        action_id=action, initiator_component_id="c", component_state=state or {},
    ))
    return json.loads(answer.model_dump_json(by_alias=True))


def shown(answer):
    component = answer["fragments"][0]["component"]
    return component.get("serverSideType") or component["metadata"]["type"]


def navigated(answer):
    return [c["data"] for c in answer["commands"] if c["type"] == "NavigateTo"]


@pytest.mark.parametrize("sent_as", [None, OwnerBills])
def test_a_save_below_a_parameter_updates_the_record_of_its_route(sent_as):
    SAVED.clear()
    answer = ask([OwnerBills], "/param-owners/42/bills/b1/edit", sent_as, "save", {"name": "Two"})
    assert SAVED == [("b1", "Two", "kept")]
    assert navigated(answer) == ["/param-owners/42/bills"]


@pytest.mark.parametrize("action,target", [
    ("edit", "/param-owners/42/bills/b1/edit"), ("cancel-view", "/param-owners/42/bills"),
])
def test_a_crud_below_a_parameter_moves_within_it(action, target):
    assert navigated(ask([OwnerBills], "/param-owners/42/bills/b1", OwnerBills, action)) == [target]


def test_the_parameter_of_the_list_is_not_the_id_of_a_new_record():
    SAVED.clear()
    try:
        ask([OwnerBills], "/param-owners/42/bills/new", None, "create", {"name": "New", "id": None})
    except UserFacingException:
        pass  # this store gives the record no id
    assert [s[0] for s in SAVED] != ["42"]


@pytest.mark.parametrize("sent_as", [None, OwnerNotes])
def test_a_listing_gets_the_parameter(sent_as):
    assert "of 42" in json.dumps(ask([OwnerNotes], "/param-owners/42/notes", sent_as, "search"))


def test_a_cleared_field_stays_cleared():
    answer = ask([BillPage], "/param-bills/7", BillPage, "keep", {"note": None})
    assert answer["messages"][0]["text"] == "note None"


def test_the_root_is_not_a_parameter():
    assert [shown(ask([Root, Slug, Bills], r)) for r in ("", "/", "_empty", "about")] == ["App"] * 3 + [type_name(Slug)]


def test_the_screens_of_a_crud_are_its_own():
    classes = [Bills, BillPage]
    assert shown(ask(classes, "/param-bills/7")) == type_name(BillPage)
    assert shown(ask(classes, "/param-bills/new")) == type_name(Bills)
    assert shown(ask(classes, "/param-bills/b1/edit")) == type_name(Bills)


def test_a_page_a_mount_serves_by_name_wins():
    assert shown(ask([Desk, Bills, AreaPage], "/param-desk/param-bills")) == type_name(Bills)
    assert shown(ask([Desk, Bills, AreaPage], "/param-desk/other")) == type_name(AreaPage)


@ui("/param-hosts/:parent")
class HostPage:
    parent: Annotated[str | None, ReadOnly()] = None
    notes: Annotated[OwnerNotes, Subresource(context=("parent",))] = None  # type: ignore[assignment]


def test_the_address_says_whose_list_a_page_embeds():
    answer = ask([HostPage, OwnerNotes], "/param-hosts/7", HostPage, "", {"parent": "8"})
    assert answer["fragments"][0]["state"]["parent"] == "7"
