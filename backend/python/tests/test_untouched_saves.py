"""conformance/who-sees-what/places.json, ``untouched``: whoever may not see or change something and saves what
they were sent loses nothing of it."""

import copy
import dataclasses
import json
import pathlib
import sys
from typing import Annotated, Any

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from mateu_ui.core.naming import camel_case
from mateu_ui.core.reflection import view_fields
from mateu_ui.fastapi import add_mateu
from mateu_ui.uidl import (
    Crud,
    CrudDisplay,
    EyesOnly,
    Identity,
    ReadOnlyUnless,
    Toggle,
    edit_in_drawer,
    inline_editing,
    ui,
)

TABLE = json.loads((pathlib.Path(__file__).parents[3] / "conformance/who-sees-what/places.json").read_text())
CODE = {"guard": "the roles in the code", "class": "coded", "files": {}}
GUARDS = [CODE] + [g for g in TABLE["anyRoute"]["guards"] if not g.get("only") and g.get("hosted", True)]
UNTOUCHED = TABLE["untouched"]


class SavedPart:
    id: str = ""
    open: str = ""
    own: str = "own-new"
    fixed: str = "fixed-new"


@ui("own-page")
class SavedOwnPart(SavedPart):
    pass


class SavedCodedPart:
    id: str = ""
    open: str = ""
    own: Annotated[str, EyesOnly(roles=("boss",))] = "own-new"
    fixed: Annotated[str, ReadOnlyUnless(roles=("boss",))] = "fixed-new"


@ui("other-page")
class SavedOther:
    name: str = "other"


SAVED: list = []


def _crud(part: type) -> type:
    class SavedMiddle:
        note: str = ""
        held: part = None  # type: ignore[valid-type]

    class SavedGroup:
        id: str = ""
        many: list[part] = None  # type: ignore[valid-type]

    class SavedRecord:
        id: str = ""
        name: str = ""
        held: part = None  # type: ignore[valid-type]
        rows: list[part] = None  # type: ignore[valid-type]
        mid: SavedMiddle = None
        by_key: dict[str, part] = None  # type: ignore[valid-type]
        gone: part = None  # type: ignore[valid-type]
        groups: list[SavedGroup] = None
        table: list[list[part]] = None  # type: ignore[valid-type]

    def filled(cls: type, says: dict) -> Any:
        one = cls()
        for key, value in says.items():
            setattr(one, key, value)
        return one

    def stored() -> SavedRecord:
        says = copy.deepcopy(UNTOUCHED["record"])
        return filled(SavedRecord, {
            "id": says["id"], "name": says["name"], "held": filled(part, says["held"]),
            "rows": [filled(part, row) for row in says["rows"]],
            "mid": filled(SavedMiddle, {**says["mid"], "held": filled(part, says["mid"]["held"])}),
            "by_key": {key: filled(part, one) for key, one in says["byKey"].items()}, "gone": None,
            "groups": [filled(SavedGroup, {**g, "many": [filled(part, one) for one in g["many"]]}) for g in says["groups"]],
            "table": [[filled(part, one) for one in row] for row in says["table"]],
        })

    @ui("saved")
    class SavedCrud(Crud[SavedRecord]):
        def fetch(self, search):
            return [stored()]

        def get(self, id):
            return stored() if id == "1" else None

        def save(self, record):
            SAVED.append(record)

        def delete(self, id):
            pass

    for cls in (SavedMiddle, SavedGroup, SavedRecord, SavedCrud):
        cls.__qualname__ = cls.__name__
        setattr(sys.modules[__name__], cls.__name__, cls)
    return SavedCrud


def _plain(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(v) for v in value]
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return {camel_case(f.name): _plain(getattr(value, f.name, None)) for f in view_fields(type(value))}


def _shown(value: Any, role: str) -> Any:
    if isinstance(value, dict):
        return {k: _shown(v, role) for k, v in value.items() if role == "boss" or k != "own"}
    return [_shown(v, role) for v in value] if isinstance(value, list) else value


def _at(root: Any, path: list) -> Any:
    for step in path:
        root = root[step]
    return root


def _apply(case: dict, state: dict, expected: dict) -> None:
    """The change of the case, in what is posted and in what is to be stored. What a nested field edits travels
    under its own key too."""
    if "set" in case:
        path, value = case["set"]
        for root in (state, expected):
            _at(root, path[:-1])[path[-1]] = value
        flat = "-".join(map(str, path))
        if flat in state:
            state[flat] = value
        for i in range(1, len(path) - 1):  # each level carries its own flattened keys
            inner = "-".join(map(str, path[i:]))
            holder = _at(state, path[:i])
            if isinstance(holder, dict) and inner in holder:
                holder[inner] = value
            below = state.get("-".join(map(str, path[:i + 1])))
            if isinstance(below, dict) and path[i + 1] in below:
                _at(below, path[i + 1:-1])[path[-1]] = value
    if "order" in case:
        path, order = case["order"]
        for root in (state, expected):
            rows = _at(root, path)
            rows[:] = [rows[i] for i in order]
    if "add" in case:
        path, row = case["add"]
        _at(state, path).append(dict(row))
        _at(expected, path).append({**row, **UNTOUCHED["fresh"]})


def _part_of(guard: dict) -> type:
    return {"coded": SavedCodedPart, "page": SavedPart}.get(guard["class"], SavedOwnPart)


def _server(tmp_path, monkeypatch, guard: dict, crud: str) -> Any:
    names = {"{page}": f"{__name__}.SavedPart", "{class}": f"{__name__}.{_part_of(guard).__name__}"}
    for name, text in guard["files"].items():
        for mark, cls in names.items():
            text = text.replace(mark, cls)
        (tmp_path / name).write_text(text)
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    api = FastAPI()

    @api.middleware("http")
    async def who(request: Request, call_next):
        role = request.headers["x-role"]
        request.state.mateu_identity = Identity(name=role, roles=(role,))
        return await call_next(request)

    add_mateu(api, sys.modules[__name__], uploads_secret="s3cret")
    client = TestClient(api, raise_server_exceptions=False)

    def ask(role: str, path: str, action: str, state: dict, parameters: dict | None = None, kind: str | None = None) -> Any:
        route = path.split("?")[0]
        body = {"route": path, "consumedRoute": "/" + route.split("/")[1], "serverSideType": kind or (crud and f"{__name__}.{crud}"),
                "actionId": action, "initiatorComponentId": "x", "componentState": state, "appState": {},
                "parameters": parameters or {}}
        return client.post(f"/mateu/v3/sync{path}", json=body, headers={"x-role": role}).json()

    return ask


@pytest.mark.parametrize("case", UNTOUCHED["cases"], ids=lambda c: c["case"])
@pytest.mark.parametrize("guard", GUARDS, ids=lambda g: g["guard"])
def test_what_is_not_shown_is_not_lost(tmp_path, monkeypatch, guard, case):
    part = _part_of(guard)
    _crud(part)
    ask = _server(tmp_path, monkeypatch, guard, "SavedCrud")
    for role in ("staff", "boss"):
        state = _state_of(ask(role, "/saved/1/edit", "", {}))
        expected = copy.deepcopy(UNTOUCHED["record"])
        for key in ("byKey", "table"):  # no form of its own: a client that says it says what it was shown of it
            state.setdefault(key, _shown(expected[key], role))
        path = (case.get("set") or case.get("order") or case.get("add") or [["id"]])[0]
        if path[0] not in state or (path[:2] == ["mid", "held"] and "held" not in state["mid"]):
            assert part is SavedOwnPart  # a routed view in a field is an island: the record's form says nothing of it
            continue
        _apply(case, state, expected)
        if role == "boss" and "add" in case:  # hers is stored as she sends it
            path, row = case["add"]
            _at(expected, path)[-1] = row
        SAVED.clear()
        answer = ask(role, "/saved/1/edit", "save", state)
        assert SAVED, answer
        assert _plain(SAVED[-1]) == expected, role


class SavedLine:
    open: str = ""
    own: str = "own-new"
    fixed: str = "fixed-new"


class SavedCodedLine:
    open: str = ""
    own: Annotated[str, EyesOnly(roles=("boss",))] = "own-new"
    fixed: Annotated[str, ReadOnlyUnless(roles=("boss",))] = "fixed-new"


@pytest.mark.parametrize("run", UNTOUCHED["noId"]["runs"], ids=lambda r: r["case"])
@pytest.mark.parametrize("guard", [g for g in GUARDS if g["class"] in ("page", "coded")], ids=lambda g: g["guard"])
def test_rows_without_an_id(tmp_path, monkeypatch, guard, run):
    line, rows = SavedCodedLine if guard["class"] == "coded" else SavedLine, UNTOUCHED["noId"]["rows"]

    class SavedDocument:
        id: str = ""
        name: str = ""
        lines: list[line] = None  # type: ignore[valid-type]

    class SavedLines(Crud[SavedDocument]):
        def fetch(self, search):
            return [self.get("1")]

        def get(self, id):
            one = SavedDocument()
            one.id, one.name, one.lines = "1", "REC", []
            for row in rows:
                one.lines.append(line())
                for key, value in row.items():
                    setattr(one.lines[-1], key, value)
            return one

        def save(self, record):
            SAVED.append(record)

        def delete(self, id):
            pass

    SavedLines.__qualname__ = "SavedLines"
    monkeypatch.setattr(sys.modules[__name__], "SavedLines", ui("saved-lines")(SavedLines), raising=False)
    files = {name: text.replace("{page}", f"{__name__}.SavedLine") for name, text in guard["files"].items()}
    ask = _server(tmp_path, monkeypatch, {**guard, "files": files}, "SavedLines")
    for role in ("staff", "boss"):
        state = _state_of(ask(role, "/saved-lines/1/edit", "", {}))
        shown = state["lines"]
        state["lines"] = [{**shown[at], **(change[0] if change else {})} for at, *change in run["rows"]]
        SAVED.clear()
        answer = ask(role, "/saved-lines/1/edit", "save", state)
        if run.get("refused") and role == "staff":
            assert not SAVED
            assert "can't be told apart" in json.dumps(answer)
            continue
        assert SAVED, answer
        assert _plain(SAVED[-1])["lines"] == [{**rows[at], **(change[0] if change else {})} for at, *change in run["rows"]], role


class SavedKept(SavedPart):
    pass


class SavedSub(SavedKept):
    extra: str = ""


class SavedSubSub(SavedSub):
    pass


class SavedCodedSub(SavedCodedPart):
    extra: str = ""


class SavedCodedSubSub(SavedCodedSub):
    pass


def _made(cls: type, values: dict) -> Any:
    one = cls()
    for key, value in values.items():
        setattr(one, key, value)
    return one


@pytest.mark.parametrize("guard", [g for g in GUARDS if g["class"] in ("page", "coded")], ids=lambda g: g["guard"])
def test_what_a_class_inherits_is_still_kept(tmp_path, monkeypatch, guard):
    said, coded = UNTOUCHED["inherited"], guard["class"] == "coded"
    top, sub, last = (SavedCodedPart, SavedCodedSub, SavedCodedSubSub) if coded else (SavedKept, SavedSub, SavedSubSub)

    class SavedDocument:
        id: str = ""
        name: str = ""
        held: top = None  # type: ignore[valid-type]
        lines: list[top] = None  # type: ignore[valid-type]

    class SavedFamily(Crud[SavedDocument]):
        def fetch(self, search):
            return [self.get("1")]

        def get(self, id):
            return _made(SavedDocument, {
                "id": "1", "name": "REC", "held": _made(last, said["held"]),
                "lines": [_made(cls, row) for cls, row in zip((top, sub, last), said["lines"], strict=True)],
            })

        def save(self, record):
            SAVED.append(record)

        def delete(self, id):
            pass

    class SavedSubs(Crud[sub]):  # type: ignore[valid-type]
        def fetch(self, search):
            return [self.get("5")]

        def get(self, id):
            return _made(sub, said["record"])

        def save(self, record):
            SAVED.append(record)

        def delete(self, id):
            pass

    for name, cls in (("SavedFamily", SavedFamily), ("SavedSubs", SavedSubs)):
        cls.__qualname__ = name
        monkeypatch.setattr(sys.modules[__name__], name, ui(name.lower())(cls), raising=False)
    files = {name: text.replace("{page}", f"{__name__}.{top.__name__}") for name, text in guard["files"].items()}
    files |= {name: text.replace("{sub}", f"{__name__}.{sub.__name__}") for name, text in said["sub"].items()}
    ask = _server(tmp_path, monkeypatch, {**guard, "files": files}, "")
    forged = {"open": "changed", "own": "forged", "fixed": "forged", "extra": "forged"}

    def stored(row: dict, role: str) -> dict:
        return {**row, **{k: v for k, v in forged.items() if k in row and (role == "boss" or k == "open")}}

    for role in ("staff", "boss"):
        answers = [ask(role, path, action, {}) for path, action in (
            ("/savedfamily/1/edit", ""), ("/savedfamily/1", ""), ("/savedsubs", "search"), ("/savedsubs/5/edit", ""), ("/savedsubs/5", ""))]
        assert ["own-" in json.dumps(a) for a in answers] == [role == "boss"] * 5
        state = _state_of(answers[0])
        state = {k: v for k, v in state.items() if not k.startswith("held-")}
        state["held"] |= forged
        state["lines"] = [{**row, **{k: v for k, v in forged.items() if k != "extra" or at}} for at, row in enumerate(state["lines"])]
        SAVED.clear()
        answer = ask(role, "/savedfamily/1/edit", "save", state)
        assert SAVED, answer
        saved = SAVED[-1]
        assert type(saved.held) is last
        assert _plain(saved.held) == stored(said["held"], role)
        if role == "staff":
            assert [type(row) for row in saved.lines] == [top, sub, last]
            assert [_plain(row) for row in saved.lines] == [stored(row, role) for row in said["lines"]]
        else:  # hers are made anew from what she sends, as always: of the class the list declares
            assert [(row.open, row.own, row.fixed) for row in saved.lines] == [("changed", "forged", "forged")] * 3
        SAVED.clear()
        answer = ask(role, "/savedsubs/5/edit", "save", {**said["record"], **forged})
        assert SAVED, answer
        assert _plain(SAVED[-1]) == stored(said["record"], role)


ROWS = TABLE["rows"]


class SavedMoreLine(SavedLine):
    more: str = ""


class SavedCodedMoreLine(SavedCodedLine):
    more: str = ""


@pytest.mark.parametrize("case", ROWS["cases"], ids=lambda c: c["case"])
@pytest.mark.parametrize("guard", [g for g in GUARDS if g["class"] in ("page", "coded")], ids=lambda g: g["guard"])
def test_which_row_is_which(tmp_path, monkeypatch, guard, case):
    line = SavedCodedMoreLine if guard["class"] == "coded" else SavedMoreLine

    class SavedDocument:
        id: str = ""
        name: str = ""
        lines: list[line] = None  # type: ignore[valid-type]

    class SavedMore(Crud[SavedDocument]):
        def fetch(self, search):
            return []

        def get(self, id):
            return _made(SavedDocument, {"id": "1", "lines": [_made(line, r) for r in ROWS["twins" if case.get("twins") else "stored"]]})

        def save(self, record):
            SAVED.append(record)

        def delete(self, id):
            pass

    SavedMore.__qualname__ = "SavedMore"
    monkeypatch.setattr(sys.modules[__name__], "SavedMore", ui("saved-more")(SavedMore), raising=False)
    files = {name: text.replace("{page}", f"{__name__}.SavedMoreLine") for name, text in guard["files"].items()}
    ask = _server(tmp_path, monkeypatch, {**guard, "files": files}, "SavedMore")
    for role in ("staff", "boss"):
        SAVED.clear()
        answer = ask(role, "/saved-more/1/edit", "save", {"id": "1", "lines": case["posted"]})
        if role == "staff" and case.get("refused"):
            assert not SAVED
            assert ROWS["message"] in json.dumps(answer)
            continue
        assert SAVED, answer
        saved = [f"{r.open}/{r.own}/{r.fixed}" for r in SAVED[-1].lines]
        if role == "staff":
            assert saved == case["saved"]
        else:
            assert [r.open for r in SAVED[-1].lines] == [r["open"] for r in case["posted"]]
            assert all(r.own == p["own"] for r, p in zip(SAVED[-1].lines, case["posted"], strict=True) if "own" in p)


@pytest.mark.parametrize("run", UNTOUCHED["itself"]["runs"])
@pytest.mark.parametrize("guard", GUARDS, ids=lambda g: g["guard"])
def test_the_record_of_a_crud_keeps_what_its_reader_may_not_change(tmp_path, monkeypatch, guard, run):
    part, record = _part_of(guard), UNTOUCHED["itself"]["record"]

    class SavedItself(Crud[part]):  # type: ignore[valid-type]
        def display(self):
            return dataclasses.replace(CrudDisplay.defaults(), save_and_next=Toggle.on)

        def fetch(self, search):
            return [self.get("1")]

        def get(self, id):
            if id != "1":
                return None
            one = part()
            for key, value in record.items():
                setattr(one, key, value)
            return one

        def save(self, saved):
            SAVED.append(saved)

        def delete(self, id):
            pass

    SavedItself.__qualname__ = "SavedItself"
    cls = ui("itself")(inline_editing(SavedItself))
    if run == "save-and-next":
        cls = edit_in_drawer(cls)
    monkeypatch.setattr(sys.modules[__name__], "SavedItself", cls, raising=False)
    ask = _server(tmp_path, monkeypatch, guard, "SavedItself")
    sent = {**record, "open": "changed", "own": "forged", "fixed": "forged"}
    for role in ("staff", "boss"):
        SAVED.clear()
        if run == "update-row":
            answer = ask(role, "/itself", run, {}, {"_editedRow": sent})
        else:
            answer = ask(role, "/itself/new" if run == "create" else "/itself/1/edit", run,
                         {**sent, "id": "2"} if run == "create" else sent)
        assert SAVED, answer
        saved = _plain(SAVED[-1])
        kept = UNTOUCHED["fresh"] if run == "create" else record
        assert saved["open"] == "changed"
        assert (saved["own"], saved["fixed"]) == (("forged", "forged") if role == "boss" else (kept["own"], kept["fixed"])), role


def _state_of(answer: dict) -> dict:
    found: dict = {}

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            for key in ("initialData", "state"):
                if isinstance(node.get(key), dict) and "name" in node[key]:
                    found.update(copy.deepcopy(node[key]))
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(answer)
    return found
