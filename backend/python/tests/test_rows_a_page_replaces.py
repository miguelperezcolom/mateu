"""What a page's own code does with the rows of a list between two actions: which rows are still known in the next one.
Rows with an id the user can't see are told only by all that the user sees of them, so another row never gets what the one
that was there keeps from the user. Rows without any id are told by their number too, and one put in the place of another
one is taken for it."""

import dataclasses
from typing import Annotated

import pytest

from mateu_ui.uidl import EyesOnly, Message, ReadOnlyUnless, button, ui

from . import test_untouched_saves as saves


@dataclasses.dataclass
class NoId:
    name: str = ""
    credit: Annotated[str, EyesOnly(roles="boss")] = "none"
    lock: Annotated[str, ReadOnlyUnless(roles="boss")] = "open"


@dataclasses.dataclass
class HiddenId(NoId):
    id: Annotated[int, EyesOnly(roles="boss")] = 0


@dataclasses.dataclass
class SeenId(NoId):
    id: int = 0


GUESTS = {1: ("Ana", "HUSH1", "LK1"), 2: ("Bea", "HUSH2", "LK2"), 9: ("Cid", "HUSH9", "LK9")}


def guest(cls, number, **but):
    row = cls(*GUESTS[number])
    if hasattr(row, "id"):
        row.id = number
    return dataclasses.replace(row, **but)


#: what the code leaves in the list
CODE = {
    "first": lambda g: [g(9), g(2)],
    "last": lambda g: [g(1), g(9)],
    "whole": lambda g: [g(9)],
    "appended": lambda g: [g(1), g(2), g(9)],
    "removed": lambda g: [g(2)],
    "moved": lambda g: [g(2), g(1)],
    "changed": lambda g: [g(1), g(2, name="Eve")],
    "rebuilt": lambda g: [g(1), g(2)],
    "only its lock": lambda g: [g(1), g(2, credit="HUSH9", lock="LK9")],
}

#: what each row is for staff in the next action
BY_WHAT_THEY_SEE = {
    "first": "Cid/none/open Bea/HUSH2/LK2",
    "last": "Ana/HUSH1/LK1 Cid/none/open",
    "whole": "Cid/none/open",
    "appended": "Ana/HUSH1/LK1 Bea/HUSH2/LK2 Cid/none/open",
    "removed": "Bea/HUSH2/LK2",
    "moved": "Bea/HUSH2/LK2 Ana/HUSH1/LK1",
    "changed": "Ana/HUSH1/LK1 Eve/none/open",
    "rebuilt": "Ana/HUSH1/LK1 Bea/HUSH2/LK2",
    "only its lock": "Ana/HUSH1/LK1 Bea/none/open",
}
BY_THE_ID = BY_WHAT_THEY_SEE | {
    "changed": "Ana/HUSH1/LK1 Eve/HUSH2/LK2",
    "only its lock": "Ana/HUSH1/LK1 Bea/HUSH2/LK2",
}
BY_THE_NUMBER = BY_WHAT_THEY_SEE | {
    "first": "Cid/HUSH1/LK1 Bea/HUSH2/LK2",
    "last": "Ana/HUSH1/LK1 Cid/HUSH2/LK2",
    "changed": "Ana/HUSH1/LK1 Eve/HUSH2/LK2",
    "only its lock": "Ana/HUSH1/LK1 Bea/HUSH2/LK2",
}


def _said(rows):
    return " ".join(f"{r.name}/{r.credit}/{r.lock}" for r in rows)


def _page(cls, route):
    class Page:
        lines: list[cls]
        how: str = ""

        def __init__(self):
            self.lines = CODE["rebuilt"](lambda number: guest(cls, number))

        @button
        def change(self):
            self.lines = CODE[self.how](lambda number, **but: guest(cls, number, **but))
            return self

        @button
        def tell(self):
            return Message(_said(self.lines))

    Page.__name__ = Page.__qualname__ = f"{cls.__name__}Page"
    Page.__annotations__ = {"lines": list[cls], "how": str}
    return ui(route)(Page)


NoIdPage = _page(NoId, "no-id-rows")
HiddenIdPage = _page(HiddenId, "hidden-id-rows")
SeenIdPage = _page(SeenId, "seen-id-rows")


@ui("alike-rows")
class AlikeRows:
    lines: list[HiddenId]
    same: list[HiddenId]
    bare: list[NoId]

    def __init__(self):
        self.lines = [guest(HiddenId, 1), guest(HiddenId, 1, credit="HUSH3"), guest(HiddenId, 2)]
        self.same = [guest(HiddenId, 1), guest(HiddenId, 1), guest(HiddenId, 2)]
        self.bare = [guest(NoId, 1), guest(NoId, 1, credit="HUSH3"), guest(NoId, 2)]

    @button
    def tell(self):
        return Message(" | ".join(map(_said, (self.lines, self.same, self.bare))))


def _lines(node):
    if isinstance(node, dict):
        if isinstance(node.get("lines"), list) and "how" in node:
            return node["lines"]
        node = list(node.values())
    return next((found for one in node if (found := _lines(one)) is not None), None) if isinstance(node, list) else None


@pytest.mark.parametrize("how", CODE)
@pytest.mark.parametrize(("cls", "route", "staff"), [
    (NoId, "/no-id-rows", BY_THE_NUMBER), (HiddenId, "/hidden-id-rows", BY_WHAT_THEY_SEE), (SeenId, "/seen-id-rows", BY_THE_ID),
])
def test_the_rows_the_page_left_there(tmp_path, monkeypatch, cls, route, staff, how):
    monkeypatch.setattr(saves, "__name__", __name__)
    ask = saves._server(tmp_path, monkeypatch, {"class": "page", "files": {}}, f"{cls.__name__}Page")
    for role in ("staff", "boss"):
        drawn = _lines(ask(role, route, "change", {"how": how}))
        assert ("credit" in drawn[0]) == (role == "boss")
        told = ask(role, route, "tell", {"how": how, "lines": drawn})["messages"][0]["text"]
        assert told == (staff[how] if role == "staff" else _said(CODE[how](lambda number, **but: guest(cls, number, **but))))


def test_the_ones_that_look_the_same(tmp_path, monkeypatch):
    monkeypatch.setattr(saves, "__name__", __name__)
    ask = saves._server(tmp_path, monkeypatch, {"class": "page", "files": {}}, "AlikeRows")
    rows = [{"name": n, "lock": k, "_rowNumber": i} for i, (n, k) in enumerate((("Ana", "LK1"), ("Ana", "LK1"), ("Bea", "LK2")))]
    # nothing tells one from the other, unless what they keep is the same or they have no id
    assert ask("staff", "/alike-rows", "tell", {"lines": rows, "same": rows, "bare": rows})["messages"][0]["text"] == (
        "Ana/none/open Ana/none/open Bea/HUSH2/LK2 | Ana/HUSH1/LK1 Ana/HUSH1/LK1 Bea/HUSH2/LK2"
        " | Ana/HUSH1/LK1 Ana/HUSH3/LK1 Bea/HUSH2/LK2"
    )
