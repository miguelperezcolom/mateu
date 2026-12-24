"""conformance/who-sees-what/addresses.json: the address of a record says who may open it, however it is written and
wherever the request names the record. Java, .NET and TypeScript run the same table."""

import json
import sys
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.route_registry import final_address
from mateu_ui.uidl import (
    Crud,
    EditableOnlyWhenCreating,
    Identity,
    InMemoryPresenceStore,
    Message,
    Restorable,
    UserFacingException,
    app,
    edit_in_drawer,
    inline_editing,
    list_toolbar_button,
    ui,
    view_toolbar_button,
)

TABLE = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance" / "who-sees-what" / "addresses.json").read_text(encoding="utf-8")
)
DID: list[str] = []


class AddressedRoom:
    id: str = ""
    name: str = ""


def _room(id_: str, name: str) -> AddressedRoom:
    room = AddressedRoom()
    room.id, room.name = id_, name
    return room


class _Store:
    def fetch(self, search):
        return [_room("7", "SEVEN"), _room("8", "EIGHT")]

    def get(self, id):
        return next((r for r in self.fetch(None) if r.id == id), None)

    def save(self, entity):
        entity.id = entity.id or "9"
        DID.append(f"save {entity.id}")

    def delete(self, id):
        DID.append(f"delete {id}")


@ui("/addressed")
class AddressedRooms(_Store, Crud[AddressedRoom], Restorable[str]):
    def restore_all_by_id(self, deleted_ids, http=None):
        DID.extend(f"restore {id_}" for id_ in deleted_ids)

    @list_toolbar_button
    def mark(self, rows: list[AddressedRoom]):
        DID.extend(f"mark {r.id}" for r in rows)

    @view_toolbar_button
    def approve(self, record: AddressedRoom):
        DID.append(f"approve {record.id}")
        return Message("approved")


class AddressedNested(_Store, Crud[AddressedRoom]):
    pass


class AddressedMounted(_Store, Crud[AddressedRoom]):
    pass


@ui("/addressed-drawer")
@edit_in_drawer
class AddressedDrawer(_Store, Crud[AddressedRoom]):
    pass


@ui("/addressed-inline")
@inline_editing
class AddressedInline(_Store, Crud[AddressedRoom]):
    pass


class AddressedByHand:
    id: Annotated[str, EditableOnlyWhenCreating()] = ""
    name: str = ""


@ui("/addressed-typed")
class AddressedTyped(_Store, Crud[AddressedByHand]):
    pass


@ui("/addressed-desk")
@app("Desk", presence=True)
class AddressedDesk:
    pass


LISTS = {
    "rooms": ("/addressed", AddressedRooms),
    "drawer": ("/addressed-drawer", AddressedDrawer),
    "inline": ("/addressed-inline", AddressedInline),
    "typed": ("/addressed-typed", AddressedTyped),
    "nested": ("/addressed-guests/3/rooms", AddressedNested),
    "mounted": ("/addressed-shop/list", AddressedMounted),
}


def _server(closed: str, who: str, tmp_path, monkeypatch) -> SyncHandler:
    id_ = "7" if closed == "one" else ":id"
    (tmp_path / "routes.yaml").write_text(
        "type: Routes\nroutes:\n"
        + "".join(f"  - {{route: '{at[1:]}/{id_}', access: {{roles: [boss]}}}}\n" for at, cls in LISTS.values()
                  if cls not in (AddressedNested, AddressedMounted))
        + f"  - {{route: 'addressed-guests/:guest/rooms', viewModel: {type_name(AddressedNested)}}}\n"
        + f"  - {{route: 'addressed-guests/:guest/rooms/{id_}', access: {{roles: [boss]}}}}\n",
        encoding="utf-8",
    )
    (tmp_path / "shop").mkdir(exist_ok=True)
    (tmp_path / "shop" / "routes.yaml").write_text(
        "type: Routes\nbasePath: /addressed-shop\nroutes:\n"
        + f"  - {{route: list, viewModel: {type_name(AddressedMounted)}}}\n"
        + f"  - {{route: 'list/{id_}', access: {{roles: [boss]}}}}\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    handler = SyncHandler(
        MateuRegistry(sys.modules[__name__]), identity_provider=lambda: Identity(name=who, roles=(who,))
    )
    handler.presence_store = InMemoryPresenceStore()
    return handler


def _ask(server: SyncHandler, case: dict):
    at, cls = LISTS[case["list"]]
    DID.clear()
    try:
        answer = server.handle(RunActionRq(
            route=case.get("address", at), consumed_route=at, server_side_type=type_name(cls),
            action_id=case.get("action", ""), component_state=case.get("state", {}),
            parameters=case.get("parameters", {}),
        )).model_dump_json()
    except UserFacingException:
        return "answered", False, ";".join(DID)
    except MateuForbiddenException:
        return "refused", False, ";".join(DID)
    return "answered", "SEVEN" in answer and "EIGHT" not in answer, ";".join(DID)


CASES = [(t, c) for t in ("closed", "one") for c in TABLE[t] if "python" not in c.get("notIn", [])]


@pytest.mark.parametrize("closed, case", CASES, ids=[f"{t}: {c['name']}" for t, c in CASES])
def test_the_address_of_a_record_says_who_opens_it(closed, case, tmp_path, monkeypatch):
    boss = _ask(_server(closed, "boss", tmp_path, monkeypatch), case)
    staff = _ask(_server(closed, "staff", tmp_path, monkeypatch), case)

    assert boss[0] == "answered"
    if case.get("shows"):
        assert boss[1]
    if "does" in case:
        assert boss[2] == case["does"]
    if case["staff"] == "refused":
        assert staff == ("refused", False, "")
    elif case["staff"] == "allowed":
        assert staff == boss
    else:
        assert not staff[1] and "7" not in staff[2]


def test_an_address_is_read_in_its_final_form():
    assert [final_address(sent) for sent, _ in TABLE["final"]] == [final for _, final in TABLE["final"]]
    assert final_address(None) is None


@pytest.mark.parametrize("route", TABLE["presence"]["closed"])
def test_who_may_not_open_a_record_is_not_told_who_is_on_it(route, tmp_path, monkeypatch):
    def on(who: str) -> list:
        answer = _server("one", who, tmp_path, monkeypatch).handle(RunActionRq(
            route="/addressed-desk", server_side_type=type_name(AddressedDesk), action_id="_presence",
            parameters={"route": route, "view": "", "tab": who, "state": "viewing"},
        ))
        return [c.data for c in answer.commands if c.type == "PresenceChanged"]

    assert [d["key"] if isinstance(d, dict) else d.key for d in on("boss")] == [TABLE["presence"]["record"] + "|"]
    assert on("staff") == []
