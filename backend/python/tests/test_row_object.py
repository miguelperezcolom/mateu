"""The object inside an EXISTING row of a list (#1675), as a browser edits it: the row's form shows the object's fields by
the name of their inputs (``address-city``), its Save keeps what was typed in that row, and the page's save stores it. In a
crud and on an ordinary page."""

from __future__ import annotations

import copy
import json
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Annotated

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import Crud, DetailForm, EyesOnly, Hidden, Identity, button, ui  # noqa: E402

SAVED: list = []


@dataclass
class RobGeo:
    zone: str | None = None
    grid: Annotated[str | None, Hidden()] = None
    exact: bool = True


@dataclass
class RobAddress:
    street: str | None = None
    city: str | None = None
    floor: int = 0
    note: str | None = "as made"
    code: Annotated[str | None, Hidden()] = None
    secret: Annotated[str | None, EyesOnly(roles="boss")] = "none"
    geo: RobGeo | None = None
    main: bool = True
    lift: bool = False
    tags: list[str] | None = None


@dataclass
class RobLine:
    concept: str = ""
    address: RobAddress | None = None


def line(concept, city):
    return RobLine(concept, city and RobAddress(
        f"Street of {city}", city, 3, None, f"code-{city}", f"secret-{city}", RobGeo(f"zone-{city}", f"grid-{city}")))


def stored():
    return [line("a", "Palma"), line("b", "Inca"), line("c", None)]


@dataclass
class RobOrder:
    id: str = ""
    name: str = ""
    lines: Annotated[list[RobLine], DetailForm()] = field(default_factory=list)


@ui("row-object-crud")
class RobOrders(Crud[RobOrder]):
    def fetch(self, search=None):
        return [self.get("1")]

    def get(self, id):
        return RobOrder("1", "one", stored())

    def save(self, entity):
        SAVED.append(copy.deepcopy(entity.lines))

    def delete(self, id):
        pass


@ui("row-object-page")
@dataclass
class RobPage:
    name: str = "one"
    lines: Annotated[list[RobLine], DetailForm()] = field(default_factory=stored)

    @button()
    def save(self):
        SAVED.append(copy.deepcopy(self.lines))


class Browser:
    """What a browser has on screen: the page's state and, while a row is open, its editor's."""

    def __init__(self, where, role="boss"):
        self.cls, self.root = (RobOrders, "row-object-crud") if where == "crud" else (RobPage, "row-object-page")
        self.route = self.root + ("/1/edit" if where == "crud" else "")
        self.handler = SyncHandler(MateuRegistry(sys.modules[__name__]), identity_provider=lambda: Identity(roles=[role]))
        self.state, self.editor = {}, {}

        def walk(node):
            if isinstance(node, dict):
                for key in ("initialData", "state"):
                    if isinstance(node.get(key), dict) and "lines" in node[key]:
                        self.state.update(node[key])
                for value in node.values():
                    walk(value)
            elif isinstance(node, list):
                for value in node:
                    walk(value)

        walk(self.ask(""))
        self.number()

    def number(self):
        # the grid numbers the rows that came without their number, as it is drawn
        for i, row in enumerate(self.state["lines"]):
            row.setdefault("_rowNumber", i)

    def ask(self, action, **parameters):
        answer = self.handler.handle(RunActionRq(
            route=self.route, consumed_route=self.root, action_id=action, initiator_component_id="x",
            server_side_type=type_name(self.cls), component_state=copy.deepcopy(self.state),
            parameters=copy.deepcopy(parameters)))
        return json.loads(json.dumps(answer.model_dump(by_alias=True, mode="json")))

    def take(self, answer):
        # as the web client takes it: a new component starts afresh, a state is merged
        assert answer["fragments"], answer
        for fragment in answer["fragments"]:
            mine = self.editor if fragment["targetComponentId"] == "lines-container" else self.state
            if fragment.get("component"):
                mine.clear()
                mine.update(fragment["component"].get("initialData") or {})
            mine.update(fragment.get("state") or {})
        self.number()
        return self

    def open(self, row):
        return self.take(self.ask("lines_select", **self.state["lines"][row]))

    def move(self, to):
        return self.take(self.ask("lines_" + to, initiatorState=self.editor))

    def type(self, name, value):
        self.editor[name] = value
        return self

    def save_row(self):
        return self.take(self.ask("lines_save", initiatorState=self.editor))

    def save(self):
        SAVED.clear()
        answer = self.ask("save")
        assert len(SAVED) == 1, answer
        return [asdict(one) for one in SAVED[0]]


def expected(**changes):
    """The stored rows with ``{"0-address-city": value}`` changed."""
    rows = [asdict(one) for one in stored()]
    for path, value in changes.items():
        at, *steps = path.split("-")
        one = rows[int(at)]
        for step in steps[:-1]:
            one = one[step]
        one[steps[-1]] = value
    return rows


both = pytest.mark.parametrize("where", ["crud", "page"])


@both
def test_the_form_of_a_row_shows_what_its_object_has(where):
    editor = Browser(where).open(1).editor
    assert [editor.get(k) for k in ("concept", "address-street", "address-city", "address-floor", "address-geo-zone")] == [
        "b", "Street of Inca", "Inca", 3, "zone-Inca"]


@both
def test_a_change_in_the_object_is_saved_in_its_row(where):
    browser = Browser(where).open(1).type("address-city", "Soller").type("address-geo-zone", "north").save_row()
    assert browser.save() == expected(**{"1-address-city": "Soller", "1-address-geo-zone": "north"})
    editor = browser.open(1).editor
    assert (editor["address-city"], editor["address-geo-zone"]) == ("Soller", "north")


@both
def test_two_rows_keep_each_its_own(where):
    browser = Browser(where).open(0).type("address-city", "Deia").save_row().open(1).type("address-city", "Soller").save_row()
    assert browser.open(0).type("address-street", "Major").save_row().save() == expected(
        **{"0-address-city": "Deia", "0-address-street": "Major", "1-address-city": "Soller"})


@both
def test_an_untouched_object_stays_as_it_was(where):
    browser = Browser(where)
    before = [copy.deepcopy(r["address"]) for r in browser.state["lines"]]
    browser.open(0).save_row().open(1).type("concept", "other").save_row().open(2).save_row()
    assert [r["address"] for r in browser.state["lines"]] == before
    assert browser.save() == expected(**{"1-concept": "other"})


def test_what_the_user_is_not_told_of_the_object_survives():
    browser = Browser("crud", "staff").open(0)
    assert "secret" not in json.dumps(browser.editor)
    assert browser.type("address-city", "Deia").save_row().save() == expected(**{"0-address-city": "Deia"})


@both
def test_a_field_of_the_object_can_be_emptied(where):
    assert Browser(where).open(0).type("address-city", None).save_row().save() == expected(**{"0-address-city": None})


@both
def test_a_row_without_the_object_has_none_until_one_is_typed(where):
    browser = Browser(where).open(2)
    assert browser.editor.get("address-city") is None
    assert browser.save_row().save() == expected()
    assert browser.open(2).type("address-city", "").type("address-street", "").save_row().save() == expected()
    assert browser.open(2).type("address-city", "Deia").save_row().save()[2]["address"] == asdict(RobAddress(city="Deia"))


@both
def test_moving_to_another_row_shows_the_object_of_that_one(where):
    browser = Browser(where).open(0).move("next")
    assert browser.editor["address-city"] == "Inca"
    browser.move("next")
    assert browser.editor["address-city"] is None and browser.editor["address-geo-zone"] is None
    assert browser.save_row().save() == expected()
    assert browser.open(2).move("prev").type("address-city", "Soller").save_row().save() == expected(**{"1-address-city": "Soller"})


@both
def test_untouched_inputs_of_no_object_make_none(where):
    def untouched():
        return (Browser(where).open(2).type("address-main", False).type("address-lift", False)
                .type("address-city", "").type("address-tags", [])
                .type("address-geo-exact", False))

    assert untouched().save_row().save() == expected()
    # with something typed there is one, with what its form shows; and none inside it
    browser = untouched().type("address-city", "Deia").save_row()
    address = browser.save()[2]["address"]
    assert (address["city"], address["main"], address["geo"]) == ("Deia", False, None)
    # and what is unchecked in it later is kept
    assert browser.open(2).type("address-main", True).save_row().save()[2]["address"]["main"] is True
    assert browser.open(2).type("address-main", False).save_row().save()[2]["address"]["main"] is False
    assert Browser(where).open(2).type("address-lift", True).save_row().save()[2]["address"]["lift"] is True
    # one that is there can be unchecked
    assert Browser(where).open(0).type("address-main", False).save_row().save() == expected(**{"0-address-main": False})
