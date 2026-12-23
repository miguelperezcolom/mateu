"""Each way a save can speak of the ONE object a field holds stores what conformance/client/another-object.json says.
The table is the same for .NET, Python and TypeScript."""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.identity import Identity
from mateu_ui.core.naming import camel_case
from mateu_ui.dtos import Option
from mateu_ui.uidl import Crud, EyesOnly, GeneratedValue, Lookup, ReadOnly, UserFacingException, button, ui

TABLE = json.loads((Path(__file__).resolve().parents[3] / "conformance/client/another-object.json").read_text())


class AoValue:
    id: str = None
    name: str = None
    city: str = None
    code: Annotated[str, ReadOnly()] = "new"


class AoValueKept(AoValue):
    credit: Annotated[str, EyesOnly(roles="boss")] = "none"


class AoRecord(AoValue):
    id: Annotated[str, GeneratedValue(lambda: "9")] = None


class AoRecordKept(AoRecord):
    credit: Annotated[str, EyesOnly(roles="boss")] = "none"


class AoNumber:
    id: int = None
    name: str = None
    credit: Annotated[str, EyesOnly(roles="boss")] = "none"


class AoText:
    id: str = None
    name: str = None
    credit: Annotated[str, EyesOnly(roles="boss")] = "none"


class AoRow:
    def options(self, field_name):
        return offered(field_name)

    id: str = None
    value: AoValue = None
    value_kept: AoValueKept = None
    chosen: Annotated[AoValue, Lookup()] = None
    chosen_kept: Annotated[AoValueKept, Lookup()] = None
    record: AoRecord = None
    record_kept: AoRecordKept = None
    number: AoNumber = None
    text: AoText = None


class AoOrder(AoRow):
    rows: list[AoRow] = None


CLASSES = {"value": AoValue, "value_kept": AoValueKept, "chosen": AoValue, "chosen_kept": AoValueKept, "record": AoRecord, "record_kept": AoRecordKept}
SAVED: list = []
ROUTES = {"create": "ao-orders/new", "edit": "ao-orders/1/edit", "edit none": "ao-orders/2/edit", "edit no id": "ao-orders/3/edit"}
IDS = {"edit": "1", "edit none": "2", "edit no id": "3"}


def filled(order, id):
    order.id = id
    order.number, order.text = AoNumber(), AoText()
    order.number.id, order.text.id = 1, "1"
    order.number.credit = order.text.credit = "hush"
    for field, cls in CLASSES.items():
        one = cls()
        one.id, one.name, one.city, one.code = "1" if id == "1" else None, "Ana", "Palma", "c1"
        if hasattr(one, "credit"):
            one.credit = "hush"
        setattr(order, field, one if id != "2" else None)
    return order


def offered(field):
    """What the list of a field offers: none of it is ever taken for what was sent, whatever its id."""
    options = []
    for id in (None, "1", "2"):
        one = {camel_case(f): c for f, c in CLASSES.items()}.get(camel_case(field), AoValue)()
        one.id, one.name, one.city = id, "Zed", "Zaragoza"
        options.append(Option(value=one, label="Zed"))
    return options


@ui("ao-orders")
class AoOrders(Crud[AoOrder]):
    def options(self, field_name):
        return offered(field_name)

    def fetch(self, search=None):
        return [self.get("1")]

    def get(self, id):
        order = filled(AoOrder(), id)
        order.rows = [filled(AoRow(), one) for one in IDS.values()]
        return order

    def save(self, entity):
        entity.id = entity.id or "9"
        SAVED.append(entity)

    def delete(self, id):
        pass


@ui("ao-page")
class AoPage(AoRow):
    def __init__(self):
        filled(self, "1")

    @button()
    def keep(self):
        SAVED.append(self)


def said(one):
    id = "" if one is None or one.id in (None, "0") else one.id  # 0 says no id
    if one is None or not (id or one.name or one.city):
        return "none"
    return "/".join([id, one.name or "", one.city or "", one.code, *([one.credit] if hasattr(one, "credit") else [])])


def saved(role, field, mode, sent, beside, in_row=False):
    handler = SyncHandler(MateuRegistry(sys.modules[__name__]), identity_provider=lambda: Identity(name="ann", roles=(role,)))
    state = {f"{field}-{k}": v for k, v in beside.items()} | ({} if sent == "(absent)" else {field: copy.deepcopy(sent)})
    if in_row:
        state = {"rows": [{**({} if mode == "create" else {"id": IDS[mode]}), **state}]}
    SAVED.clear()
    if mode == "page":
        handler.handle(RunActionRq(
            route="ao-page", consumed_route="ao-page", action_id="keep", server_side_type=type_name(AoPage), component_state=state))
        return said(next(getattr(SAVED[0], f) for f in CLASSES if camel_case(f) == field)) if SAVED else "not called"
    try:
        handler.handle(RunActionRq(
            route="ao-orders/1/edit" if in_row else ROUTES[mode], consumed_route="ao-orders", action_id="save",
            server_side_type=type_name(AoOrders), component_state=state))
        if not SAVED:
            return "not saved"
        at = SAVED[0].rows[0] if in_row else SAVED[0]
        return said(next(getattr(at, f) for f in CLASSES if camel_case(f) == field))
    except UserFacingException:
        return "refused" if not SAVED else "refused and saved"


def test_a_save_stores_what_the_table_says_of_the_object_of_a_field():
    wrong = []
    for field, mode, sent, beside, *expected in TABLE["cases"]:
        for role, what in zip(("staff", "boss"), expected, strict=True):
            if (stored := saved(role, field, mode, sent, beside)) != what:
                wrong.append(f"{role} {field} {mode} {json.dumps(sent)} beside {json.dumps(beside)}: {stored}, not {what}")
    assert len(TABLE["cases"]) > 1000 and not wrong, f"{len(wrong)} wrong\n" + "\n".join(wrong)


@pytest.mark.parametrize("inside", [True, False])
@pytest.mark.parametrize("field,id,stored", [
    *(("number", id, (1, "hush")) for id in (1, "1", " 1", "1 ", "01", 1.0, "1.0", "", None, "0")),
    ("number", 2, (2, "none")), ("number", " 2", (2, "none")), ("number", "one", (None, "none")),
    *(("text", id, ("1", "hush")) for id in ("1", 1, "", None, "0")),
    *(("text", id, (str(id), "none")) for id in ("2", "01", "1.0", " 1", "1 ", "one")),
])
def test_an_id_is_compared_once_it_is_of_its_field_s_type(field, id, stored, inside):
    state = {field: {"id": id, "name": "Eve"}} if inside else {f"{field}-id": id, f"{field}-name": "Eve"}
    for route, action, view in (("ao-page", "keep", AoPage), ("ao-orders/1/edit", "save", AoOrders)):
        SAVED.clear()
        rq = RunActionRq(
            route=route, consumed_route=route.split("/")[0], action_id=action, server_side_type=type_name(view), component_state=state)
        handler = SyncHandler(MateuRegistry(sys.modules[__name__]))
        if action == "save" and stored[1] == "none":  # another one, and the one there keeps something from the caller
            with pytest.raises(UserFacingException):
                handler.handle(rq)
            assert not SAVED
            continue
        handler.handle(rq)
        one = getattr(SAVED[0], field)
        assert (one.name, one.credit) == ("Eve", stored[1])
        assert one.id == stored[0] if stored[0] is not None else one.id != 1


@pytest.mark.parametrize("id,theirs", [("1", True), (1, True), ("01", False), ("1.0", False), (" 1", False)])
def test_a_row_is_known_by_its_id_as_its_type_says(id, theirs):
    SAVED.clear()
    SyncHandler(MateuRegistry(sys.modules[__name__])).handle(RunActionRq(
        route="ao-orders/1/edit", consumed_route="ao-orders", action_id="save", server_side_type=type_name(AoOrders),
        component_state={"rows": [{"id": id}]}))
    row = SAVED[0].rows[0]
    assert (row.id, said(row.value_kept)) == (str(id), "1/Ana/Palma/c1/hush" if theirs else "none")


def test_an_object_of_a_row_never_gets_what_another_one_keeps():
    """A row stores less than a form does (known issues), so only what it must not do is asked."""
    wrong, changed = [], {"staff": 0, "boss": 0}
    for field, mode, sent, beside, *_ in (case for case in TABLE["cases"] if case[1] != "page"):
        for role in changed:
            stored = saved(role, field, mode, sent, beside, in_row=True)
            id, *_, code, credit = (stored.split("/") + ["", ""])[:5] if "/" in stored else ("", "", "")
            changed[role] += "Bo" in stored or "Eve" in stored
            forged = (mode == "edit" and id == "1" and code == "x") or (role == "staff" and credit == "x")
            if "saved" in stored or forged or (role == "staff" and credit == "hush" and id not in ("", "1")):
                wrong.append(f"{role} {field} {mode} {json.dumps(sent)} beside {json.dumps(beside)}: {stored}")
    assert not wrong, f"{len(wrong)} wrong\n" + "\n".join(wrong)
    assert min(changed.values()) > 500, changed
