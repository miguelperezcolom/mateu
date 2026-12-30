"""``Searchable`` on a multi-valued field (Java's ``SearchableSelection``): the selector adds the checked rows to
the ids the field holds, and the labels travel as chips."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Annotated

import pytest

from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import EyesOnly, Listing, LookupLabelSupplier, Searchable, SelectedItem, Selector, action, title, ui

NAMES = {"h1": "Hotel One", "h2": "Hotel Two", "h3": "Hotel Three"}


class HotelRow:
    id: str = ""
    name: str = ""

    def __init__(self, id="", name=""):
        self.id, self.name = id, name


@ui("/multi-hotels")
class HotelSelector(Listing[HotelRow], Selector, LookupLabelSupplier):
    def search(self, request, http=None):
        return [HotelRow(k, v) for k, v in NAMES.items()]

    def selected(self, row):
        return SelectedItem(row.id, row.name)

    def label(self, field_name, id):
        return NAMES.get(id)


@ui("/multi-strict")
class StrictSelector(HotelSelector):
    def label(self, field_name, id):
        return NAMES[id]


class CodeRow:
    id: int = 0
    name: str = ""

    def __init__(self, id=0, name=""):
        self.id, self.name = id, name


@ui("/multi-codes")
class CodeSelector(Listing[CodeRow], Selector):
    def search(self, request, http=None):
        return [CodeRow(1, "One"), CodeRow(2, "Two")]

    def selected(self, row):
        return SelectedItem(row.id, "#" + row.name)


CAPTURED: list = []


@ui("/multi-search")
@title("Multi")
class MultiForm:
    hotels: Annotated[list[str], Searchable(HotelSelector)] = None  # type: ignore[assignment]
    codes: Annotated[set[int], Searchable(CodeSelector)] = None  # type: ignore[assignment]
    hotel: Annotated[str, Searchable(HotelSelector)] = "h2"

    def __init__(self):
        self.hotels = ["h1", "h3"]
        self.codes = set()

    @action()
    def capture(self):
        CAPTURED.append((self.hotels, self.codes))


def run(cls, action_id="", state=None, parameters=None):
    handler = SyncHandler(MateuRegistry(MultiForm, HotelSelector, CodeSelector))
    return json.loads(handler.handle(RunActionRq(
        route="/multi-search", consumed_route="_empty", server_side_type=type_name(cls), action_id=action_id,
        initiator_component_id="ms", component_state=state or {}, parameters=parameters or {},
    )).model_dump_json(by_alias=True))


def find(tree, pred):
    found = []
    if isinstance(tree, dict):
        if pred(tree):
            found.append(tree)
        tree = list(tree.values())
    if isinstance(tree, list):
        for child in tree:
            found += find(child, pred)
    return found


def field_named(answer, name):
    return find(answer, lambda n: n.get("fieldId") == name and "dataType" in n)[0]


def commands(answer):
    return {
        (c["data"]["eventName"], (c["data"].get("detail") or {}).get("key")): c["data"].get("detail")
        for c in answer["commands"] if c["type"] == "DispatchEvent"
    }


def picked(answer):
    found = commands(answer)
    return found[("value-changed", None)], found


def multi(field_id, values, labels):
    return {"fieldId": field_id, "_searchableField": field_id, "_searchableMulti": True,
            "_searchableValues": values, "_searchableLabels": labels}


def test_a_multi_valued_field_is_a_searchable_array():
    answer = run(MultiForm)
    assert (field_named(answer, "hotels")["dataType"], field_named(answer, "hotels")["stereotype"]) == ("array", "searchable")
    assert field_named(answer, "codes")["dataType"] == "array"
    assert field_named(answer, "hotel")["dataType"] == "string"


def test_the_labels_of_every_id_travel_in_data():
    data = run(MultiForm)["fragments"][0]["data"]
    assert data["hotels-labels"] == {"h1": "Hotel One", "h3": "Hotel Three"}
    assert data["hotels-label"] == "Hotel One, Hotel Three"
    assert data["hotel-label"] == "Hotel Two"


def test_an_id_with_no_label_shows_as_itself():
    data = run(MultiForm, "", {"hotels": ["h2", "zz"]})["fragments"][0]["data"]
    assert data["hotels-labels"] == {"h2": "Hotel Two", "zz": "zz"}


def test_the_selector_opens_to_add_to_what_the_field_holds():
    answer = run(MultiForm, "codesearch-hotels", {"hotels": ["h1", "h3"]})
    selector = find(answer, lambda n: n.get("type") == "ServerSide" and n["serverSideType"].endswith("HotelSelector"))[0]
    data = selector["initialData"]
    assert data["_searchableMulti"] is True
    assert data["_searchableValues"] == ["h1", "h3"]
    assert data["_searchableLabels"]["h3"] == "Hotel Three"
    assert data["_searchableField"] == data["fieldId"] == "hotels"
    listing = find(selector, lambda n: "rowsSelectionEnabled" in n)[0]
    assert listing["rowsSelectionEnabled"] is True
    assert "action-on-row-select-selected" in json.dumps(listing["toolbar"])
    assert "action-on-row-select-selected" in json.dumps(selector["actions"])


def test_a_single_valued_field_opens_it_without_selection():
    answer = run(MultiForm, "codesearch-hotel", {"hotel": "h2"})
    selector = find(answer, lambda n: n.get("type") == "ServerSide" and n["serverSideType"].endswith("HotelSelector"))[0]
    assert selector["initialData"] == {"_fieldId": "hotel"}
    listing = find(selector, lambda n: "rowsSelectionEnabled" in n)[0]
    assert listing["rowsSelectionEnabled"] is False
    assert "select-selected" not in json.dumps(listing["toolbar"])


def test_add_selected_merges_the_checked_rows():
    state = multi("hotels", ["h1"], {"h1": "Hotel One"})
    state["crud_selected_items"] = [{"id": "h3", "name": "Hotel Three"}, {"id": "h1", "name": "Hotel One"}]
    value, found = picked(run(HotelSelector, "action-on-row-select-selected", state))
    assert value == {"fieldId": "hotels", "value": ["h1", "h3"]}
    assert found[("data-changed", "hotels-labels")]["value"] == {"h1": "Hotel One", "h3": "Hotel Three"}
    assert found[("data-changed", "hotels-label")]["value"] == "Hotel One, Hotel Three"
    assert ("close-modal-requested", None) in found


def test_the_checked_rows_may_come_as_parameters():
    value, _ = picked(run(HotelSelector, "action-on-row-select-selected", multi("hotels", [], {}),
                          {"crud_selected_items": [{"id": "h2", "name": "Hotel Two"}]}))
    assert value["value"] == ["h2"]


def test_a_row_click_adds_that_row():
    value, found = picked(run(HotelSelector, "action-on-row-select", multi("hotels", ["h1"], {"h1": "Hotel One"}),
                              {"_clickedRow": {"id": "h2", "name": "Hotel Two"}}))
    assert value["value"] == ["h1", "h2"]
    assert found[("data-changed", "hotels-labels")]["value"]["h2"] == "Hotel Two"


def test_a_row_click_on_a_single_valued_field_sets_the_id():
    value, found = picked(run(HotelSelector, "action-on-row-select", {"fieldId": "hotel", "_searchableField": "hotel"},
                              {"_clickedRow": {"id": "h2", "name": "Hotel Two"}}))
    assert value == {"fieldId": "hotel", "value": "h2"}
    assert found[("data-changed", "hotel-label")]["value"] == "Hotel Two"


def test_nothing_checked_keeps_the_ids():
    value, _ = picked(run(HotelSelector, "action-on-row-select-selected", multi("hotels", ["h1"], {})))
    assert value["value"] == ["h1"]


def test_numbers_keep_their_type_and_labels_come_from_the_pick():
    state = multi("codes", [2], {"2": "Two"})
    state["crud_selected_items"] = [{"id": 1, "name": "One"}]
    value, found = picked(run(CodeSelector, "action-on-row-select-selected", state))
    assert value["value"] == [2, 1]
    assert found[("data-changed", "codes-label")]["value"] == "Two, #One"


def test_the_ids_round_trip_into_lists_and_sets():
    CAPTURED.clear()
    run(MultiForm, "capture", {"hotels": ["h2", "h1"], "codes": [7, "8", 7], "hotel": "h3"})
    assert CAPTURED == [(["h2", "h1"], {7, 8})]


@dataclass
class Place:
    hotels: Annotated[list[str], Searchable(HotelSelector)] = field(default_factory=list)


@ui("/multi-edges")
class EdgeForm:
    place: Place
    numbers: Annotated[list[int], Searchable(CodeSelector)] = None  # type: ignore[assignment]
    maybe: Annotated[list[int] | None, Searchable(CodeSelector)] = None
    strict: Annotated[list[str], Searchable(StrictSelector)] = None  # type: ignore[assignment]
    secret: Annotated[list[str], Searchable(HotelSelector), EyesOnly(roles=["boss"])] = None  # type: ignore[assignment]

    def __init__(self):
        self.place = Place(["h1"])

    @action()
    def capture(self):
        CAPTURED.append((self.place.hotels, self.numbers, self.maybe))


def run_edges(action_id="", state=None):
    handler = SyncHandler(MateuRegistry(EdgeForm, HotelSelector, CodeSelector, StrictSelector))
    return json.loads(handler.handle(RunActionRq(
        route="/multi-edges", consumed_route="_empty", server_side_type=type_name(EdgeForm), action_id=action_id,
        initiator_component_id="ms", component_state=state or {}, parameters={},
    )).model_dump_json(by_alias=True))


def test_numbers_are_ids_and_not_rows():
    assert (field_of := field_named(run_edges(), "numbers"))["dataType"] == "array"
    assert field_of["stereotype"] == "searchable"
    CAPTURED.clear()
    run_edges("capture", {"numbers": [1, 2], "maybe": [2], "place-hotels": ["h1", "h2"]})
    assert CAPTURED == [(["h1", "h2"], [1, 2], [2])]


def test_the_selector_of_a_nested_form_s_field_adds_too():
    answer = run_edges("codesearch-place-hotels", {"place-hotels": ["h1", "h3"]})
    data = find(answer, lambda n: (n.get("initialData") or {}).get("_searchableMulti"))[0]["initialData"]
    assert data["_searchableValues"] == ["h1", "h3"]
    assert data["_searchableLabels"] == {"h1": "Hotel One", "h3": "Hotel Three"}


def test_an_id_the_supplier_fails_on_shows_as_itself():
    data = run_edges("", {"strict": ["h1", "gone"]})["fragments"][0]["data"]
    assert data["strict-labels"] == {"h1": "Hotel One", "gone": "gone"}


def test_the_selector_of_a_field_the_caller_may_not_see_is_refused():
    with pytest.raises(MateuForbiddenException):
        run_edges("codesearch-secret", {"secret": ["h1"]})
