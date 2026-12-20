"""How the rows of a grid field are edited: in their own form or in the row itself, and the words the
server writes for it."""

import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Annotated

# Make the backend/python packages importable when run from anywhere.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.uidl import DetailForm, Translator, title, ui  # noqa: E402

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
