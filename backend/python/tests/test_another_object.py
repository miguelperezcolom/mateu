"""Each way a save can speak of the ONE object a field holds stores what conformance/client/another-object.json says.
The table is the same for .NET, Python and TypeScript."""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from typing import Annotated

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.naming import camel_case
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


class AoOrder:
    id: str = None
    value: AoValue = None
    value_kept: AoValueKept = None
    chosen: Annotated[AoValue, Lookup()] = None
    chosen_kept: Annotated[AoValueKept, Lookup()] = None
    record: AoRecord = None
    record_kept: AoRecordKept = None


CLASSES = {"value": AoValue, "value_kept": AoValueKept, "chosen": AoValue, "chosen_kept": AoValueKept, "record": AoRecord, "record_kept": AoRecordKept}
SAVED: list = []
ROUTES = {"create": "ao-orders/new", "edit": "ao-orders/1/edit", "edit none": "ao-orders/2/edit", "edit no id": "ao-orders/3/edit"}


@ui("ao-orders")
class AoOrders(Crud[AoOrder]):
    def fetch(self, search=None):
        return [self.get("1")]

    def get(self, id):
        order = AoOrder()
        order.id = id
        for field, cls in CLASSES.items():
            one = cls()
            one.id, one.name, one.city, one.code = "1" if id == "1" else None, "Ana", "Palma", "c1"
            if hasattr(one, "credit"):
                one.credit = "hush"
            setattr(order, field, one if id != "2" else None)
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


def test_a_save_stores_what_the_table_says_of_the_object_of_a_field():
    handler = SyncHandler(MateuRegistry(sys.modules[__name__]))
    wrong = []
    for field, mode, sent, beside, expected in TABLE["cases"]:
        state = {f"{field}-{k}": v for k, v in beside.items()} | ({} if sent == "(absent)" else {field: copy.deepcopy(sent)})
        SAVED.clear()
        try:
            handler.handle(RunActionRq(
                route=ROUTES[mode], consumed_route="ao-orders", action_id="save",
                server_side_type=type_name(AoOrders), component_state=state))
            stored = said(next(getattr(SAVED[0], f) for f in CLASSES if camel_case(f) == field)) if SAVED else "not saved"
        except UserFacingException:
            stored = "refused" if not SAVED else "refused and saved"
        if stored != expected:
            wrong.append(f"{field} {mode} {json.dumps(sent)} beside {json.dumps(beside)}: {stored}, not {expected}")
    assert len(TABLE["cases"]) > 1000 and not wrong, f"{len(wrong)} wrong\n" + "\n".join(wrong)
