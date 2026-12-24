"""conformance/who-sees-what/places.json, ``subclasses``: a save does not change the class of what a record holds, nor
lose what is only of that class. Nobody has a role, and nothing is hidden."""

import copy
import json
from typing import Any

import pytest

from mateu_ui.core.naming import camel_case
from mateu_ui.core.reflection import view_fields
from mateu_ui.uidl import Crud, ui

from . import test_untouched_saves as saves

KIN = saves.TABLE["subclasses"]
STORED: list = []


class KinRow:
    open: str = ""


class KinSubRow(KinRow):
    extra: str = ""


class KinPet:
    id: str = ""
    open: str = ""


class KinSubPet(KinPet):
    extra: str = ""


class KinBase:
    id: str = ""
    name: str = ""
    one: KinPet = None
    pets: list[KinPet] = None
    no_id: list[KinRow] = None
    by_key: dict[str, KinPet] = None
    grid: list[list[KinRow]] = None
    same: list[KinRow] = None
    same_grid: list[list[KinRow]] = None
    any: list = None


class KinSub(KinBase):
    extra: str = ""


SUBS = {KinRow: KinSubRow, KinPet: KinSubPet, KinBase: KinSub}


def _of(cls: type, says: Any) -> Any:
    if isinstance(says, list):
        return [_of(cls, one) for one in says]
    one = SUBS[cls]() if says.get("is") else cls()
    for key, value in says.items():
        if key != "is":
            setattr(one, key, value)
    return one


def _stored() -> KinBase:
    says = copy.deepcopy(KIN["record"])
    return _of(KinBase, {
        "is": says["is"], "id": says["id"], "name": says["name"], "extra": says["extra"], "one": _of(KinPet, says["one"]),
        "pets": _of(KinPet, says["pets"]), "no_id": _of(KinRow, says["noId"]),
        "by_key": {k: _of(KinPet, v) for k, v in says["byKey"].items()}, "grid": _of(KinRow, says["grid"]),
        "same": _of(KinRow, says["same"]), "same_grid": _of(KinRow, says["sameGrid"]), "any": _of(KinRow, says["any"]),
    })


@ui("kin")
class KinCrud(Crud[KinBase]):
    def fetch(self, search):
        return [_stored()]

    def get(self, id):
        return _stored() if id == "1" else None

    def save(self, record):
        STORED.append(record)

    def delete(self, id):
        pass


def _said(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _said(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_said(v) for v in value]
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    out = {camel_case(f.name): _said(getattr(value, f.name, None)) for f in view_fields(type(value))}
    return ({"is": "sub"} if type(value) in SUBS.values() else {}) | out


def _shown(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _shown(v) for k, v in value.items() if k not in ("is", "extra")}
    return [_shown(v) for v in value] if isinstance(value, list) else value


def _named(value: Any) -> Any:
    if isinstance(value, dict):
        inside = {k: _named(v) for k, v in value.items()}
        return inside | {k: f"{__name__}.KinSubPet" for k in ("is", "@class", "$type", "__class__")} if "open" in value else inside
    return [_named(v) for v in value] if isinstance(value, list) else value


def _ask(tmp_path, monkeypatch):
    monkeypatch.setattr(saves, "__name__", __name__)
    return saves._server(tmp_path, monkeypatch, {"class": "page", "files": {}}, "KinCrud")


@pytest.mark.parametrize("case", KIN["cases"], ids=lambda c: c["case"])
def test_a_save_keeps_the_class_of_what_is_stored(tmp_path, monkeypatch, case):
    ask = _ask(tmp_path, monkeypatch)
    state = saves._state_of(ask("anyone", "/kin/1/edit", "", {}))
    expected = copy.deepcopy(KIN["record"])
    for key in ("byKey", "grid", "sameGrid"):
        state.setdefault(key, _shown(expected[key]))
    state["any"] = [{k: v for k, v in row.items() if k != "is"} for row in expected["any"]]
    monkeypatch.setitem(saves.UNTOUCHED, "fresh", {})
    for change in ("order", "add", "set"):
        if change in case:
            saves._apply({change: case[change]}, state, expected)
    if case.get("named"):
        state = _named(state)
    STORED.clear()
    answer = ask("anyone", "/kin/1/edit", "save", state)
    if case.get("refused"):
        assert not STORED
        assert "can't be told apart" in json.dumps(answer)
        return
    assert STORED, answer
    assert _said(STORED[-1]) == expected


def test_a_record_that_is_created_is_what_it_says(tmp_path, monkeypatch):
    ask = _ask(tmp_path, monkeypatch)
    STORED.clear()
    answer = ask("anyone", "/kin/new", "create", copy.deepcopy(KIN["created"]))
    assert STORED, answer
    said = _said(STORED[-1])
    assert {k: v for k, v in said.items() if k in KIN["created"]} == KIN["created"]
