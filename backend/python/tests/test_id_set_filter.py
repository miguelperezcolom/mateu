"""``?ids=A,B`` on every listing (Java's ``IdSetFilter``): the renderer puts it in the listing's state under
``ids``; a listing that does not honour ``request.ids`` itself is narrowed."""

from __future__ import annotations

import base64
import json
from enum import Enum

import pytest

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, Listing, ListingData, title, ui


class Item:
    id: str = ""
    name: str = ""

    def __init__(self, id="", name=""):
        self.id, self.name = id, name


ALL = [Item(f"i{n}", f"item {n}") for n in range(1, 6)]
ASKED: list = []


@ui("/ids/crud")
@title("Crud")
class IdsCrud(Crud[Item]):
    def csv_exportable(self):
        return True

    def fetch(self, search):
        return list(ALL)

    def get(self, id):
        return next((i for i in ALL if i.id == id), None)


@ui("/ids/listing")
@title("Listing")
class IdsListing(Listing[Item]):
    def search(self, request, http=None):
        ASKED.append(tuple(request.ids))
        return list(ALL)


@ui("/ids/paged")
@title("Paged")
class IdsPaged(Listing[Item]):
    def search(self, request, http=None):
        return ListingData(rows=list(ALL[:3]), total_elements=500)


def run(cls, state, action="search"):
    handler = SyncHandler(MateuRegistry(IdsCrud, IdsListing, IdsPaged))
    route = "/" + cls.__mateu_ui__.strip("/")
    return json.loads(handler.handle(RunActionRq(
        route=route, consumed_route=route, server_side_type=type_name(cls), action_id=action,
        initiator_component_id="c", component_state=state,
    )).model_dump_json(by_alias=True))


def page(answer):
    return answer["fragments"][0]["data"]["crud"]["page"]


def ids(answer):
    return [row["id"] for row in page(answer)["content"]]


@pytest.mark.parametrize("cls", [IdsCrud, IdsListing], ids=["crud", "listing"])
@pytest.mark.parametrize("value", ["i4, i2,,i2", ["i4", "i2"]], ids=["text", "list"])
def test_only_those_rows_are_shown(cls, value):
    answer = run(cls, {"ids": value})
    assert ids(answer) == ["i2", "i4"]
    assert page(answer)["totalElements"] == 2


@pytest.mark.parametrize("cls", [IdsCrud, IdsListing], ids=["crud", "listing"])
def test_no_ids_is_every_row(cls):
    assert len(ids(run(cls, {"ids": " "}))) == 5


def test_the_search_is_told_the_ids():
    ASKED.clear()
    run(IdsListing, {"ids": "i1,i3"})
    assert ASKED == [("i1", "i3")]


def test_a_page_the_listing_paged_itself_is_narrowed():
    answer = run(IdsPaged, {"ids": "i2"})
    assert ids(answer) == ["i2"]
    assert page(answer)["totalElements"] == 1
    # one that honoured the filter is left as it is, with its total
    assert page(run(IdsPaged, {"ids": "i1,i2,i3"}))["totalElements"] == 500


def test_an_export_holds_those_rows_only():
    answer = run(IdsCrud, {"ids": "i5"}, "export-csv")
    csv = base64.b64decode(answer["commands"][0]["data"]["base64Content"]).decode("utf-8-sig")
    assert "item 5" in csv and "item 4" not in csv


class Colour(Enum):
    RED = "r"
    BLUE = "b"


class Tint:
    id: Colour = Colour.RED

    def __init__(self, id=Colour.RED):
        self.id = id


@ui("/ids/tints")
class Tints(Listing[Tint]):
    def search(self, request, http=None):
        return [Tint(Colour.RED), Tint(Colour.BLUE)]


def test_an_enum_id_is_asked_for_as_its_row_shows_it():
    handler = SyncHandler(MateuRegistry(Tints))
    answer = json.loads(handler.handle(RunActionRq(
        route="/ids/tints", server_side_type=type_name(Tints), action_id="search", component_state={"ids": "BLUE"},
    )).model_dump_json(by_alias=True))
    assert ids(answer) == ["BLUE"]
