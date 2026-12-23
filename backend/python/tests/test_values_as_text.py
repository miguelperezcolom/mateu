"""What the caller may not read is not in a text either: the recap of a wizard, a badge, a key figure, the timestamp of
a page, a grid a page fills by hand."""

import dataclasses
import json
import sys
from typing import Annotated

import pytest

from mateu_ui.uidl import EyesOnly, HeaderBadge, Step, Timestamp, Wizard, kpi, ui, wizard_layout
from mateu_ui.uidl import more_components as mc
from mateu_ui.uidl.listing import PageResult

from . import test_untouched_saves as saves


@dataclasses.dataclass
class TextHeld:
    open: str = "SAID"
    own: Annotated[str, EyesOnly(roles="boss")] = "HUSH-in"


@dataclasses.dataclass
class TextNamed(TextHeld):
    def __str__(self) -> str:
        return "NAMED"


@ui("text-wizard")
@wizard_layout("accumulative")
class TextWizard(Wizard):
    name: Annotated[str, Step(1)] = "NAME"
    own: Annotated[str, Step(1), EyesOnly(roles="boss")] = "HUSH-7"
    held: Annotated[TextHeld, Step(1)] = None
    many: Annotated[list[TextHeld], Step(1)] = None
    named: Annotated[TextNamed, Step(1)] = None
    two: Annotated[str, Step(2)] = "TWO"

    def __init__(self):
        self.held, self.many, self.named = TextHeld(), [TextHeld()], TextNamed()


@ui("text-page")
class TextPage:
    badge: Annotated[TextHeld, HeaderBadge()] = None
    figure: Annotated[TextHeld, kpi("Figure")] = None
    at: Annotated[TextHeld, Timestamp("At")] = None
    grid: mc.Grid = None

    def __init__(self):
        self.badge, self.figure, self.at = TextHeld(), TextHeld(), TextHeld()
        self.grid = mc.Grid(content=(), page=PageResult(content=[TextHeld()], total_elements=1))


@pytest.mark.parametrize(("page", "action", "state", "shown"), [
    ("TextWizard", "next", {"__step": 1, "name": "NAME"}, ["NAME", "Previous answers"]),
    ("TextPage", "", {}, ["SAID"]),
])
def test_a_text_does_not_say_what_is_hidden(tmp_path, monkeypatch, page, action, state, shown):
    monkeypatch.setattr(saves, "__name__", __name__)
    ask = saves._server(tmp_path, monkeypatch, {"class": "page", "files": {}}, page)
    route = "/" + {"TextWizard": "text-wizard", "TextPage": "text-page"}[page]
    staff, boss = (json.dumps(ask(role, route, action, state)) for role in ("staff", "boss"))
    assert "HUSH" not in staff
    assert "HUSH" in boss
    for text in shown:
        assert text in staff
