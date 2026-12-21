"""How the rows of a grid field are edited: in their own form or in the row itself, and the words the
server writes for it."""

import sys
from dataclasses import dataclass, field
from datetime import date, datetime
from enum import Enum
from pathlib import Path
from typing import Annotated

import pytest

# Make the backend/python packages importable when run from anywhere.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.core.row_editing import in_place, is_blank_row  # noqa: E402
from mateu_ui.core.mapper import ReflectionMapper  # noqa: E402
from mateu_ui.core.reflection import view_fields  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    DetailForm,
    Hidden,
    HiddenInList,
    InlineEditing,
    Lookup,
    Max,
    Min,
    Money,
    Multiline,
    OnRowSelected,
    ReadOnly,
    Required,
    Translator,
    button,
    title,
    ui,
)

MODULE = sys.modules[__name__]


@dataclass
class EditingLine:
    concept: str = ""
    quantity: int = 0


@ui("grid-editing")
@title("Grid editing")
@dataclass
class GridEditingForm:
    # edited in its own form, by declaration
    formed: Annotated[list[EditingLine], DetailForm(position="right")] = field(
        default_factory=lambda: [EditingLine("Room", 2)]
    )


class Spanish(Translator):
    def translate(self, key: str) -> str:
        return {"Edit": "Editar"}.get(key, key)


def grid(name: str, translator=None) -> dict:
    increment = SyncHandler(MateuRegistry(MODULE), translator).handle(
        RunActionRq(route="grid-editing", consumed_route="grid-editing")
    )
    found = []

    def walk(node):
        if isinstance(node, dict):
            if node.get("fieldId") == name and "columns" in node:
                found.append(node)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(increment.model_dump(by_alias=True, mode="json"))
    return found[0]


def edit_text(meta: dict) -> str | None:
    return next((c["metadata"]["text"] for c in meta["columns"] if c["id"] == "_select"), None)


def test_the_edit_button_of_a_row_goes_through_the_translator():
    assert edit_text(grid("formed")) == "Edit"
    assert edit_text(grid("formed", Spanish())) == "Editar"


class Vat(Enum):
    GENERAL = "GENERAL"
    REDUCED = "REDUCED"


@dataclass
class SmallRow:
    id: Annotated[str, Hidden()] = ""
    concept: Annotated[str, Required()] = ""
    quantity: Annotated[int, Min(1), Max(99)] = 0
    price: Annotated[float, Money()] = 0
    vat: Vat = Vat.REDUCED
    day: date | None = None
    total: Annotated[str, ReadOnly()] = ""


@dataclass
class SixFields:
    a: str = ""
    b: str = ""
    c: str = ""
    d: str = ""
    e: str = ""
    f: str = ""


@dataclass
class WithNotes:
    notes: Annotated[str, Multiline()] = ""


@dataclass
class WithLookup:
    supplier: Annotated[str, Lookup()] = ""


@dataclass
class WithMoment:
    at: datetime | None = None


@dataclass
class NotAllShown:
    concept: str = ""
    internal: Annotated[str, HiddenInList()] = ""


@dataclass
class Conditional:
    concept: Annotated[str, Hidden("state.x")] = ""


@dataclass
class WithButton:
    concept: str = ""

    @button()
    def go(self):
        pass


@ui("row-editing")
@title("Row editing")
@dataclass
class RowEditingForm:
    small: list[SmallRow] = field(default_factory=list)
    six: list[SixFields] = field(default_factory=list)
    notes: list[WithNotes] = field(default_factory=list)
    lookup: list[WithLookup] = field(default_factory=list)
    moment: list[WithMoment] = field(default_factory=list)
    part: list[NotAllShown] = field(default_factory=list)
    conditional: list[Conditional] = field(default_factory=list)
    behaviour: list[WithButton] = field(default_factory=list)
    declared_in_row: Annotated[list[SixFields], InlineEditing()] = field(default_factory=list)
    declared_form: Annotated[list[SmallRow], DetailForm()] = field(default_factory=list)
    opens: Annotated[list[SmallRow], OnRowSelected("open")] = field(default_factory=list)

    @button()
    def save(self):
        SAVED.append(self.small)

    def open(self):
        pass


SAVED: list = []


def edited_in_place(name: str) -> bool:
    return in_place(ReflectionMapper(), next(f for f in view_fields(RowEditingForm) if f.name == name))


def test_a_small_row_of_plain_fields_is_edited_in_place():
    assert edited_in_place("small")


@pytest.mark.parametrize(
    "name", ["six", "notes", "lookup", "moment", "part", "conditional", "behaviour"]
)
def test_a_row_that_does_not_fit_its_cells_keeps_its_form(name):
    assert not edited_in_place(name)


def test_what_the_app_declares_wins():
    assert edited_in_place("declared_in_row")
    assert not edited_in_place("declared_form")
    assert not edited_in_place("opens")


def run(action: str, *rows: dict):
    SAVED.clear()
    return SyncHandler(MateuRegistry(MODULE)).handle(
        RunActionRq(
            route="row-editing",
            consumed_route="row-editing",
            action_id=action,
            server_side_type=f"{__name__}.RowEditingForm",
            component_state={"small": list(rows)},
        )
    )


def row(concept: str, quantity, added: bool = False) -> dict:
    out = {"concept": concept, "quantity": quantity, "vat": "REDUCED"}
    return {**out, "_initial": {"vat": "REDUCED"}} if added else out


def refusal(*rows) -> str:
    """What the user is told, whichever way this server tells it."""
    try:
        return str(run("save", *rows).model_dump(by_alias=True, mode="json")["messages"])
    except Exception as e:  # noqa: BLE001
        return str(e)


def test_add_appends_an_empty_row_and_opens_no_form():
    fragments = run("small_add", row("Room", 2)).fragments
    assert len(fragments) == 1 and fragments[0].component is None
    rows = fragments[0].state["small"]
    assert len(rows) == 2
    assert is_blank_row(rows[1]) and not is_blank_row(rows[0])


def test_saving_refuses_a_broken_cell_and_says_which_row():
    text = refusal(row("Room", 2), row("", 0))
    assert not SAVED
    assert "Small 2 · Concept: Cannot be empty" in text
    assert "Small 2 · Quantity: Must be at least 1" in text
    assert "Small 1" not in text


def test_saving_drops_the_rows_left_empty():
    run("save", row("Room", 2), row("", None, added=True), row("", "", added=True))
    assert [r.concept for r in SAVED[0]] == ["Room"]


def test_an_emptied_number_cell_is_an_absent_value_not_an_error():
    run("save", row("Room", ""))
    assert [(r.concept, r.quantity) for r in SAVED[0]] == [("Room", None)]
