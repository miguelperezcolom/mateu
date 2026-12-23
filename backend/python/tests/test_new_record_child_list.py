"""A list whose parent is empty is empty: the child list of a record that is not saved yet, or of a
record that does not exist, shows no rows and its store is not asked, to read or to write. Once the
record is saved, its page lists the children of the new id. A record that does not exist says so and
draws no form."""

from __future__ import annotations

import copy
import json
from typing import Annotated

import pytest

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, Listing, Subresource, ui

ASKED: list[str | None] = []


class Guest:
    id: str = ""
    name: str = ""


def _of(booking):
    ASKED.append(booking)
    out = []
    for b in ([booking] if booking else ["A", "B"]):
        g = Guest()
        g.id, g.name = b + "-1", "guest-of-" + b
        out.append(g)
    return out


class Guests(Crud[Guest]):
    booking_id: str | None = None

    def fetch(self, search):
        return _of(self.booking_id)

    def save(self, entity):
        pass


class GuestList(Listing[Guest]):
    booking_id: str | None = None

    def search(self, request, http=None):
        return _of(self.booking_id)


class Booking:
    id: str = ""
    name: str = ""
    guests: Annotated[Guests, Subresource(context=("bookingId=id",))] = None  # type: ignore[assignment]
    guest_list: Annotated[GuestList, Subresource(context=("bookingId=id",))] = None  # type: ignore[assignment]


STORED: dict[str, Booking] = {}


@ui("/new-record/bookings")
class Bookings(Crud[Booking]):
    def fetch(self, search):
        return list(STORED.values())

    def get(self, id):
        return STORED.get(id)

    def save(self, entity):
        entity.id = entity.id or "N1"
        STORED[entity.id] = entity


HANDLER = SyncHandler(MateuRegistry(Bookings, Booking, Guests, GuestList))


def _send(route, sst, action="", state=None, params=None):
    return json.loads(HANDLER.handle(RunActionRq(
        route=route, consumed_route="/new-record/bookings", server_side_type=sst, action_id=action,
        initiator_component_id="t", component_state=copy.deepcopy(state or {}), parameters=params or {},
    )).model_dump_json(by_alias=True))


def _walk(node):
    if isinstance(node, dict):
        yield node
        node = list(node.values())
    if isinstance(node, list):
        for child in node:
            yield from _walk(child)


def _island(answer, cls):
    return next(n for n in _walk(answer) if n.get("serverSideType") == type_name(cls))


def _search(island):
    route = island.get("route") or ""
    state = {**(island.get("initialData") or {}), "page": 0, "size": 10, "searchText": ""}
    return json.loads(HANDLER.handle(RunActionRq(
        route=route, consumed_route=route.split("?")[0], server_side_type=island["serverSideType"],
        action_id="search", initiator_component_id="t", component_state=state, parameters={},
    )).model_dump_json(by_alias=True))


def _rows(answer):
    return sorted({p[len("guest-of-"):] for p in json.dumps(answer).split('"') if p.startswith("guest-of-")})


@pytest.mark.parametrize("child", [Guests, GuestList], ids=["crud", "listing"])
def test_the_list_of_a_record_not_saved_yet_is_empty_and_its_store_is_not_asked(child):
    STORED.clear()
    form = _send("/new-record/bookings/new", type_name(Bookings))
    ASKED.clear()
    found = _search(_island(form, child))
    assert ASKED == []
    assert _rows(found) == []


@pytest.mark.parametrize("child", [Guests, GuestList], ids=["crud", "listing"])
def test_once_saved_the_record_lists_the_children_of_its_new_id(child):
    STORED.clear()
    b = Booking()
    b.id, b.name = "N1", "new"
    STORED["N1"] = b
    page = _send("/new-record/bookings/N1", type_name(Bookings))
    ASKED.clear()
    found = _search(_island(page, child))
    assert ASKED == ["N1"]
    assert _rows(found) == ["N1"]


@pytest.mark.parametrize("child", [Guests, GuestList], ids=["crud", "listing"])
def test_the_list_of_a_record_not_saved_yet_writes_nothing(child):
    STORED.clear()
    island = _island(_send("/new-record/bookings/new", type_name(Bookings)), child)
    route = island.get("route") or ""
    state = {**(island.get("initialData") or {}), "crud_selected_items": [{"id": "B-1"}], "name": "x"}
    for action in ("delete", "create", "save", "new"):
        ASKED.clear()
        answer = json.loads(HANDLER.handle(RunActionRq(
            route=route, consumed_route=route.split("?")[0], server_side_type=island["serverSideType"],
            action_id=action, initiator_component_id="t", component_state=copy.deepcopy(state), parameters={},
        )).model_dump_json(by_alias=True))
        assert ASKED == []
        assert [m["text"] for m in answer["messages"]] == ["Save the record first."]


@pytest.mark.parametrize("route", ["/new-record/bookings/ZZ", "/new-record/bookings/ZZ/edit"])
def test_a_record_that_does_not_exist_says_so_and_draws_no_form(route):
    STORED.clear()
    ASKED.clear()
    answer = _send(route, type_name(Bookings))
    shown = [n for n in _walk(answer) if n.get("type") == "NotFound"]
    assert shown and shown[0]["title"] == "Not found: ZZ"
    assert shown[0]["message"] == "It may have been deleted, or the link is wrong."
    assert shown[0]["backRoute"] == "/new-record/bookings" and shown[0]["backLabel"] == "Go back"
    assert not any(n.get("serverSideType") == type_name(Guests) for n in _walk(answer))
    assert ASKED == []
