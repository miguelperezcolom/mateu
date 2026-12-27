"""A lookup is searched, and a selector opened, wherever it is drawn: as one of the page's own fields or in a nested
form at any depth. And a state repeats, flattened, only its declared nested forms."""

import json
from dataclasses import dataclass, field
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.uidl import (
    AutoEditableView, Creatable, Crud, Editable, EyesOnly, Hidden, Label, Listing, Lookup, Navigable, Searchable, Selector, Step, Wizard, action, title, ui,
    wizard_completion_action,
)


@dataclass
class CityRow:
    id: str = ""


@title("Cities")
class Cities(Listing[CityRow], Selector):
    def search(self, request, http):
        return []

    def selected(self, row):
        return Label(row.id, row.id)


@dataclass
class Address:
    city: Annotated[str, Lookup()] = ""
    code: Annotated[str, Searchable(Cities)] = ""


@dataclass
class Supplier:
    name: str = "none"
    city: Annotated[str, Lookup()] = ""
    code: Annotated[str, Searchable(Cities)] = ""
    secret: Annotated[str, Lookup(), EyesOnly(roles=["boss"])] = ""
    undrawn: Annotated[str, Lookup(), Hidden()] = ""
    address: Address = field(default_factory=Address)

    def options(self, name):
        return [("own", f"{name} of {self.name}"), ("x", "another")] if name in ("city", "secret", "undrawn") else []


class OfThePage:
    def options(self, name):
        return [("page", f"page's {name}")] if name in ("city", "supplier-address-city") else []


@dataclass
class Purchase(OfThePage):
    id: str = ""
    city: Annotated[str, Lookup()] = ""
    supplier: Supplier = field(default_factory=Supplier)


@ui("/nested-lookup")
class NestedLookupPage(OfThePage):
    city: Annotated[str, Lookup()] = ""
    supplier: Supplier
    closed: Annotated[Supplier, EyesOnly(roles=["boss"])]

    def __init__(self):
        self.supplier = Supplier()
        self.closed = Supplier()


STORED = Purchase(id="1")


@ui("/nested-lookup-crud")
class Purchases(OfThePage, Crud[Purchase]):
    def fetch(self, *_):
        return [STORED]

    def get(self, id_):
        return STORED

    def save(self, entity):
        pass

    def delete(self, id_):
        pass


@ui("/nested-lookup-listing")
class PurchaseListing(OfThePage, Listing[Purchase], Navigable[Purchase, str], Editable[Purchase, str], Creatable[Purchase, str]):
    def search(self, request, http):
        return [STORED]

    def view(self, id_, http):
        return STORED

    def edit(self, id_, http):
        return STORED

    def save(self, editor, http):
        return "1"

    def creation_form(self, http):
        return Purchase()

    def create(self, form, http):
        return "2"


@ui("/nested-lookup-view")
class PurchaseView(OfThePage, AutoEditableView[Purchase]):
    def load(self):
        return STORED

    def persist(self, model):
        pass


@ui("/nested-lookup-wizard")
class PurchaseWizard(OfThePage, Wizard):
    city: Annotated[str, Step(1), Lookup()] = ""
    supplier: Annotated[Supplier, Step(1)]
    later: Annotated[Supplier, Step(2)]
    any: Annotated[dict, Step(2)]

    def __init__(self):
        self.any = {}
        self.supplier = Supplier()
        self.later = Supplier()

    @wizard_completion_action("Finish")
    def finish(self):
        return None


@dataclass
class Note:
    text: str = "t"
    about: "Note | None" = None


@ui("/free-form")
class FreeForm:
    any: dict
    address: Address
    note: Note

    def __init__(self):
        self.any = {}
        self.address = Address(city="Palma")
        self.note = Note()

    @action
    def again(self):
        return self


VIEWS = [NestedLookupPage, Purchases, PurchaseListing, PurchaseView, PurchaseWizard, FreeForm]
PLACES = [
    ("/nested-lookup", NestedLookupPage), ("/nested-lookup-crud/new", Purchases), ("/nested-lookup-crud/1/edit", Purchases),
    ("/nested-lookup-listing/new", PurchaseListing), ("/nested-lookup-listing/1/edit", PurchaseListing),
    ("/nested-lookup-view/edit", PurchaseView), ("/nested-lookup-wizard", PurchaseWizard),
]


def ask(route, view, action_id="", state=None, text="", boss=False):
    handler = SyncHandler(MateuRegistry(VIEWS))
    if boss:
        handler.mapper.authorized = lambda *a, **k: True
    rq = RunActionRq(
        route=route, consumed_route="/" + route.split("/")[1], server_side_type=type_name(view), action_id=action_id,
        component_state=state or {}, parameters={"searchText": text},
    )
    return json.loads(handler.handle(rq).model_dump_json(by_alias=True))


def loaded(route, view):
    page = ask(route, view)["fragments"][0]
    return page, [a["id"] for a in page["component"]["actions"]]


@pytest.mark.parametrize("route, view", PLACES)
@pytest.mark.parametrize("name, label", [
    ("city", "page's city"), ("supplier-city", "city of Acme"), ("supplier-address-city", "page's supplier-address-city")])
def test_a_lookup_is_declared_and_searched(route, view, name, label):
    page, actions = loaded(route, view)
    assert f'"search-{name}"' in json.dumps(page["component"]["children"])
    assert f"search-{name}" in actions
    state = {**page["state"], "supplier-name": "Acme"}
    answer = ask(route, view, f"search-{name}", state, "OF" if name == "supplier-city" else "")
    found = answer["fragments"][0]["data"][name]
    assert [o["label"] for o in found["content"]] == [label] and found["totalElements"] == 1
    assert STORED.supplier.name == "none"


@pytest.mark.parametrize("route, view", PLACES)
@pytest.mark.parametrize("name", ["supplier-code", "supplier-address-code"])
def test_a_selector_is_declared_and_opened(route, view, name):
    page, actions = loaded(route, view)
    assert {f"code-{name}", f"codesearch-{name}"} <= set(actions)
    dialog = ask(route, view, f"codesearch-{name}", page["state"])["fragments"][0]
    assert dialog["action"] == "Add"
    assert dialog["component"]["metadata"]["content"]["initialData"] == {"_fieldId": name}


@pytest.mark.parametrize("action_id", [
    "search-closed-city", "codesearch-closed-code", "search-supplier-secret", "search-supplier-undrawn", "search-supplier-name",
    "search-supplier-nothing", "search-nothing-city", "codesearch-supplier-city"])
def test_what_is_not_drawn_for_the_caller_is_neither_declared_nor_answered(action_id):
    _, actions = loaded("/nested-lookup", NestedLookupPage)
    assert action_id not in actions
    with pytest.raises(MateuForbiddenException):
        ask("/nested-lookup", NestedLookupPage, action_id, {})


def test_who_may_see_the_form_is_answered():
    answer = ask("/nested-lookup", NestedLookupPage, "search-closed-city", {}, boss=True)
    assert "city of none" in json.dumps(answer)


def test_another_step_s_lookup_is_refused():
    with pytest.raises(MateuForbiddenException):
        ask("/nested-lookup-wizard", PurchaseWizard, "search-later-city", {"__step": 1})


def _deep(levels, each, within):
    return {**each, within: _deep(levels - 1, each, within)} if levels > 1 else dict(each)


def _again(state):
    return ask("/free-form", FreeForm, "again", state)["fragments"][0]["state"]


def test_free_form_data_travels_whole_and_once():
    anything = _deep(12, {"leaf": "v"}, "a")
    state = _again({"any": anything})
    assert [k for k in state if k.startswith("any-")] == []
    assert state.get("any") in (None, anything)


def test_free_form_data_of_a_wizard_travels_whole_and_once():
    anything = _deep(12, {"leaf": "v"}, "a")
    state = ask("/nested-lookup-wizard", PurchaseWizard, "next", {"__step": 1, "any": anything})["fragments"][0]["state"]
    assert state["any"] == anything
    assert [k for k in state if k.startswith("any-")] == []


def test_a_declared_form_travels_by_its_fields_too():
    state = _again({})
    assert state["address"]["city"] == state["address-city"] == "Palma"


def test_an_object_below_a_form_of_its_own_class_travels_once():
    state = _again({"note": _deep(12, {"text": "said"}, "about")})
    assert state["note-text"] == "said"
    assert [k for k in state if k.startswith("note-about-")] == []
    assert len(json.dumps(state)) < 5000
