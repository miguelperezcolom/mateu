"""A page whose list has rows without a visible id is never refused: the rows left as they were keep what the user is not
shown, and of the ones nothing tells it is what the class says. It is said in the log."""

import dataclasses
from typing import Annotated

import pytest

from mateu_ui.core import held_values
from mateu_ui.uidl import EyesOnly, Message, button, ui

from . import test_untouched_saves as saves


@dataclasses.dataclass
class LooseRow:
    open: str = ""
    own: Annotated[str, EyesOnly(roles="boss")] = "own-new"


def _rows():
    return [LooseRow(x, f"own-{x}") for x in "abcd"]


@ui("loose-rows")
class LooseRows:
    lines: list[LooseRow]
    groups: list[list[LooseRow]]

    def __init__(self):
        self.lines = _rows()
        self.groups = [[row] for row in _rows()]

    @button
    def tell(self):
        flat = [row for group in self.groups for row in group]
        return Message(" ".join(f"{r.open}:{r.own}" for r in self.lines) + " | " + " ".join(f"{r.open}:{r.own}" for r in flat))


CASES = [
    ([{"open": "a"}, {"open": "X"}, {"open": "Y"}], "a:own-a X:own-new Y:own-new"),
    ([{"open": "X", "_rowNumber": 1}, {"open": "Y", "_rowNumber": 1}, {"open": "d", "_rowNumber": 3}], "X:own-new Y:own-new d:own-d"),
    ([{"open": "X", "_rowNumber": -1}, {"open": "b"}], "X:own-new b:own-b"),
    ([{"open": "d"}, {"open": "a"}], "d:own-d a:own-a"),
    ([{"open": "X"}, {"open": "Y"}], "X:own-new Y:own-new"),
]


@pytest.mark.parametrize(("rows", "expected"), CASES)
def test_a_page_is_not_refused(tmp_path, monkeypatch, caplog, rows, expected):
    monkeypatch.setattr(saves, "__name__", __name__)
    held_values._said_unclear.clear()
    ask = saves._server(tmp_path, monkeypatch, {"class": "page", "files": {}}, "LooseRows")
    state = {"lines": rows, "groups": [[{"open": row["open"]}] for row in rows]}
    for _ in range(2):
        assert ask("staff", "/loose-rows", "tell", state)["messages"][0]["text"] == f"{expected} | {expected}"
    assert sum("can't be told apart" in r.getMessage() for r in caplog.records) == 1
