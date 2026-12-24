"""What no form lets anybody write (a hidden, a read-only, a hidden in the editor value) keeps what the server has also
inside a row and an object of the record that is saved, whatever the request says. The four backends."""

from __future__ import annotations

import json
import sys
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import (
    Crud, DetailForm, EditableOnlyWhenCreating, GeneratedValue, Hidden, HiddenInCreate, HiddenInEditor, Lookup, ReadOnly, read_only, ui,
)


class Fw:
    name: str = ""
    owner: Annotated[str, Hidden()] = "new-owner"
    total: Annotated[int, ReadOnly()] = 1
    note: Annotated[str, HiddenInEditor()] = "new-note"
    code: Annotated[str, GeneratedValue(lambda: "made")] = "new-code"
    kind: Annotated[str, EditableOnlyWhenCreating()] = "new-kind"
    later: Annotated[str, HiddenInCreate()] = "new-later"
    maybe: Annotated[str, Hidden("!state.special")] = "new-maybe"


class FwIdLine(Fw):
    id: Annotated[str, Hidden()] = "new-id"


class FwKeyLine(Fw):
    id: str = "new-id"


@read_only
class FwSealed:
    name: str = "sealed"


class FwRecord:
    id: str = ""
    title: str = ""
    tenant: Annotated[str, Hidden()] = "new-tenant"
    inner: Fw = None
    absent: Fw = None
    sealed: FwSealed = None
    plain: list[Fw] = []
    hidden_id: list[FwIdLine] = []
    keyed: list[FwKeyLine] = []
    by_name: dict[str, Fw] = {}
    picked: Annotated[FwIdLine, Lookup()] = None


NAMES = ("name", "owner", "total", "note", "code", "kind", "later", "maybe")
FORGED = {"owner": "forged", "total": 666, "note": "forged", "code": "forged", "kind": "forged", "later": "typed", "maybe": "typed"}
NEW: dict = {"owner": "new-owner", "total": 1, "note": "forged", "code": "forged", "kind": "forged", "later": "new-later", "maybe": "typed"}


def make(cls, name, **more):
    one = cls()
    for key in NAMES[1:]:
        setattr(one, key, 9 if key == "total" else f"{name}-{key}")
    one.name = name
    for key, value in more.items():
        setattr(one, key, value)
    return one


def record():
    one = FwRecord()
    one.id, one.title, one.tenant = "1", "one", "acme"
    one.inner = make(Fw, "in")
    one.sealed = FwSealed()
    one.sealed.name = "kept"
    one.plain = [make(Fw, "a"), make(Fw, "b"), make(Fw, "c")]
    one.hidden_id = [make(FwIdLine, "a", id="A"), make(FwIdLine, "b", id="B")]
    one.keyed = [make(FwKeyLine, "a", id="A"), make(FwKeyLine, "b", id="B")]
    one.by_name = {"k": make(Fw, "m")}
    one.picked = make(FwIdLine, "p", id="P")
    return one


SAVED: list[FwRecord] = []


@ui("fw-crud")
class FwCrud(Crud[FwRecord]):
    def fetch(self, search):
        return [record()]

    def get(self, id):
        return record() if id == "1" else None

    def save(self, record):
        record.id = record.id or "9"
        SAVED.append(record)

    def delete(self, id):
        pass


@ui("fw-rows")
class FwRows:
    rows: Annotated[list[Fw], DetailForm()] = []


HANDLER = SyncHandler(MateuRegistry(sys.modules[__name__]))


def save(route="fw-crud/1/edit", **state):
    SAVED.clear()
    answer = HANDLER.handle(
        RunActionRq(route=route, consumed_route="fw-crud", action_id="save", server_side_type=type_name(FwCrud),
                    component_state={"id": "1", "title": "changed", **state})
    )
    assert SAVED, answer
    return SAVED[0]


def values(one):
    return {key: getattr(one, key) for key in FORGED}


def kept(name):
    return {**{k: f"{name}-{k}" for k in FORGED}, "total": 9, "later": "typed", "maybe": "typed"}


def test_the_record_itself():
    one = save(tenant="forged")
    assert (one.title, one.tenant) == ("changed", "acme")


@pytest.mark.parametrize("flat", [False, True])
def test_an_object_inside_it(flat):
    raw = {"name": "typed", **FORGED}
    one = save(**({f"inner-{k}": v for k, v in raw.items()} if flat else {"inner": raw}))
    assert one.inner.name == "typed" and values(one.inner) == kept("in")


def test_an_object_of_a_read_only_class():
    assert save(sealed={"name": "forged"}).sealed.name == "kept"


def test_an_object_that_was_not_there():
    # the form of a record that is there draws what only a creation form hides, so what is typed in it is taken
    one = save(absent={"name": "typed", **FORGED})
    assert one.absent.name == "typed" and values(one.absent) == {**NEW, "later": "typed"}


@pytest.mark.parametrize("field", ["hidden_id", "keyed"])
def test_a_row_is_found_by_its_id_and_one_that_is_none_is_new(field):
    key = "hiddenId" if field == "hidden_id" else field
    rows = getattr(save(**{key: [{"id": "B", "name": "typed", **FORGED}, {"id": "Z", "name": "added", **FORGED}]}), field)
    assert [(r.name, r.id) for r in rows] == [("typed", "B"), ("added", "new-id" if field == "hidden_id" else "Z")]
    assert values(rows[0]) == kept("b") and values(rows[1]) == NEW


def test_rows_without_an_id_are_told_by_their_number_and_never_refused():
    # one taken out and the two others changed: nothing else tells them
    rows = save(plain=[{"_rowNumber": 2, "name": "x", **FORGED}, {"_rowNumber": 0, "name": "y", **FORGED},
                       {"_rowNumber": "added-1", "name": "z", **FORGED}]).plain
    assert [r.name for r in rows] == ["x", "y", "z"]
    assert [values(r) for r in rows] == [kept("c"), kept("a"), NEW]


def test_rows_numbered_again_are_told_by_what_came_with_them():
    # the first one taken out, the others numbered again and changed, and one added: as many as there were
    def came(name, number):
        return {"_rowNumber": number, "name": name + "!", **{k: getattr(make(Fw, name), k) for k in FORGED}}

    rows = save(plain=[came("b", 0), came("c", 1), {"_rowNumber": "added-1", "name": "z", **FORGED}]).plain
    assert [(r.name, r.total, r.owner) for r in rows] == [("b!", 9, "b-owner"), ("c!", 9, "c-owner"), ("z", 1, "new-owner")]


def test_an_object_chosen_among_others_is_another_one():
    one = save(picked={"id": "Q", "name": "other", **FORGED})
    assert (one.picked.id, one.picked.owner) == ("Q", "forged")


def test_a_new_record_has_new_objects():
    one = save("fw-crud/new", inner={"name": "typed", **FORGED}, plain=[{"_rowNumber": 0, "name": "typed", **FORGED}])
    assert values(one.inner) == NEW and values(one.plain[0]) == NEW


@pytest.mark.parametrize("action,hidden,typed", [("rows_add", "later", "kind"), ("rows_select", "note", "later")])
def test_the_form_of_a_row_asks_for_what_a_save_takes(action, hidden, typed):
    answer = HANDLER.handle(
        RunActionRq(route="fw-rows", consumed_route="fw-rows", action_id=action, server_side_type=type_name(FwRows),
                    component_state={"rows": [{"_rowNumber": 0, "name": "a"}]}, parameters={"_rowNumber": 0})
    )
    form = json.dumps(answer.fragments[1].component.model_dump(by_alias=True), default=str)
    assert f'"fieldId": "{hidden}"' not in form and f'"fieldId": "{typed}"' in form


def test_the_values_of_a_map():
    one = save(byName={"k": {"name": "typed", **FORGED}, "n": {"name": "added", **FORGED}})
    assert values(one.by_name["k"]) == kept("m") and values(one.by_name["n"]) == NEW


def test_an_object_changed_in_a_browser_comes_by_the_names_of_its_fields_beside_the_one_it_was():
    # as the web client sends it: the whole state the page came with, and the field that was edited over it
    page = HANDLER.handle(RunActionRq(route="fw-crud/1/edit", consumed_route="fw-crud", server_side_type=type_name(FwCrud)))
    state = json.loads(json.dumps(page.fragments[0].state, default=str))
    assert state["inner"]["name"] == "in"
    one = save(**{**state, "inner-name": "typed", "inner-total": 666})
    assert (one.inner.name, one.inner.total, one.inner.owner, one.inner.maybe) == ("typed", 9, "in-owner", "in-maybe")
    assert one.absent is None and [r.name for r in one.plain] == ["a", "b", "c"]
