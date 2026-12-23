"""Each way a save can speak of the ONE object a field holds stores what conformance/client/another-object.json says.
The table is the same for .NET, Python and TypeScript."""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from typing import Annotated

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.identity import Identity
from mateu_ui.core.naming import camel_case
from mateu_ui.dtos import Option
from mateu_ui.uidl import Crud, EyesOnly, GeneratedValue, Lookup, ReadOnly, UserFacingException, ui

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


class AoOrder(AoRow):
    rows: list[AoRow] = None


CLASSES = {"value": AoValue, "value_kept": AoValueKept, "chosen": AoValue, "chosen_kept": AoValueKept, "record": AoRecord, "record_kept": AoRecordKept}
SAVED: list = []
ROUTES = {"create": "ao-orders/new", "edit": "ao-orders/1/edit", "edit none": "ao-orders/2/edit", "edit no id": "ao-orders/3/edit"}
IDS = {"edit": "1", "edit none": "2", "edit no id": "3"}


def filled(order, id):
    order.id = id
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


def test_an_object_of_a_row_never_gets_what_another_one_keeps():
    """A row stores less than a form does (known issues), so only what it must not do is asked."""
    wrong, changed = [], {"staff": 0, "boss": 0}
    for field, mode, sent, beside, *_ in TABLE["cases"]:
        for role in changed:
            stored = saved(role, field, mode, sent, beside, in_row=True)
            id, *_, code, credit = (stored.split("/") + ["", ""])[:5] if "/" in stored else ("", "", "")
            changed[role] += "Bo" in stored or "Eve" in stored
            forged = (mode == "edit" and id == "1" and code == "x") or (role == "staff" and credit == "x")
            if "saved" in stored or forged or (role == "staff" and credit == "hush" and id not in ("", "1")):
                wrong.append(f"{role} {field} {mode} {json.dumps(sent)} beside {json.dumps(beside)}: {stored}")
    assert not wrong, f"{len(wrong)} wrong\n" + "\n".join(wrong)
    assert min(changed.values()) > 500, changed
