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
    Creatable,
    Crud,
    CrudDisplay,
    Deletable,
    Editable,
    EditableOnlyWhenCreating,
    Identity,
    InMemoryPresenceStore,
    Listing,
    Message,
    Navigable,
    Restorable,
    Subresource,
    Toggle,
    UserFacingException,
    app,
    button,
    edit_in_drawer,
    inline_editing,
    list_toolbar_button,
    menu_item,
    ui,
    view_toolbar_button,
)

TABLE = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance" / "who-sees-what" / "addresses.json").read_text(encoding="utf-8")
)
DID: list[str] = []


class AddressedExtra:
    note: str = ""

    @button
    def accept(self):
        DID.append("accept")


class AddressedRoom:
    id: str = ""
    name: str = ""
    extra: AddressedExtra = None  # type: ignore[assignment]

    def __init__(self):
        self.extra = AddressedExtra()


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
    def display(self):
        return CrudDisplay(save_and_next=Toggle.on)

    def next_id_after(self, current_id):
        return "8" if current_id == "7" else "7"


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


@ui("/addressed-loose")
class AddressedLoose(AddressedTyped):
    """The list that finds record 7 under 07, too."""

    def get(self, id):
        return super().get(id.strip().lstrip("+0"))


@ui("/addressed-hand")
class AddressedHand(
    Listing[AddressedByHand], Navigable[AddressedByHand, str], Editable[AddressedByHand, str],
    Creatable[AddressedByHand, str], Deletable[str],
):
    """The list that writes its own save and create."""

    def search(self, request):
        return _Store().fetch(None)

    def view(self, id):
        return self.edit(id)

    def edit(self, id):
        stored = _Store().get(id)
        found = AddressedByHand()
        found.id, found.name = id, stored.name if stored else ""
        return found if stored else None

    def save(self, editor):
        DID.append(f"save {editor.id}")
        return editor.id

    def creation_form(self):
        return AddressedByHand()

    def create(self, form):
        DID.append(f"create {form.id}")
        return form.id

    def delete_all_by_id(self, ids):
        DID.extend(f"delete {id_}" for id_ in ids)


class AddressedNumber:
    id: int = 0
    name: str = ""


@ui("/addressed-numbers")
class AddressedNumbered(Listing[AddressedNumber], Navigable[AddressedNumber, int], Editable[AddressedNumber, int]):
    """The list that writes its own save, whose ids are numbers."""

    def search(self, request):
        return [r for r in (self.view(7), self.view(8)) if r]

    def view(self, id):
        return self.edit(id)

    def edit(self, id):
        stored = _Store().get(str(int(id)))
        found = AddressedNumber()
        found.id, found.name = int(id), stored.name if stored else ""
        return found if stored else None

    def save(self, editor):
        DID.append(f"save {editor.id}")
        return editor.id


class AddressedTwice(_Store, Crud[AddressedRoom]):
    """The list with two addresses in the routes file."""


class AddressedWithin(_Store, Crud[AddressedRoom]):
    """The list inside a page."""


@ui("/addressed-page")
class AddressedPage:
    name: str = "Page"
    rooms: Annotated[AddressedWithin, Subresource()] = None  # type: ignore[assignment]


class AddressedPerson:
    """The record whose page shows the list."""

    id: str = ""
    rooms: Annotated[AddressedWithin, Subresource()] = None  # type: ignore[assignment]


@ui("/addressed-people")
class AddressedPeople(_Store, Crud[AddressedPerson]):
    pass


class AddressedFolder:
    """The page that only the routes file names."""

    rooms: Annotated[AddressedWithin, Subresource()] = None  # type: ignore[assignment]


class AddressedHouse:
    rooms: Annotated[AddressedWithin, Subresource()] = None  # type: ignore[assignment]


@ui("/addressed-street")
class AddressedStreet:
    """The page whose items show the list."""

    houses: list[AddressedHouse] = []


class AddressedInMenus(_Store, Crud[AddressedRoom]):
    """The list that only a menu shows."""


@ui("/addressed-front-desk")
@app("Front desk")
class AddressedFrontDesk:
    @menu_item("Rooms")
    def rooms(self) -> AddressedInMenus:
        return AddressedInMenus()


@ui("/addressed-closed/7")
class AddressedClosed:
    name: str = "Closed"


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
    "loose": ("/addressed-loose", AddressedLoose),
    "byhand": ("/addressed-hand", AddressedHand),
    "numbered": ("/addressed-numbers", AddressedNumbered),
    "twice": ("/addressed-front/list", AddressedTwice),
    "within": ("/_subresource/AddressedPage/rooms", AddressedWithin),
    "menus": ("/addressed-front-desk/rooms", AddressedInMenus),
}
# the only address that asks for the role
ALONE = {
    "page": "addressed-closed/7",
    "unknown": "addressed-stays/7",
    "tied": "addressed-page/rooms/7",
    "below": "addressed-people/:id/rooms/7",
    "bound": "addressed-folders/:folder/rooms/:id",
    "deep": "addressed-street/houses/:house/rooms/:id",
    "menu": "addressed-front-desk/rooms/:id",
    "served": "addressed-desk/addressed/:id",
}


def _server(closed: str, who: str, tmp_path, monkeypatch) -> SyncHandler:
    id_ = {"one": "7", "edit": ":id/edit", "new": "new"}.get(closed, ":id")
    (tmp_path / "routes.yaml").write_text(
        "type: Routes\nroutes:\n"
        + "".join(f"  - {{route: '{at[1:]}/{id_}', access: {{roles: [boss]}}}}\n" for at, cls in LISTS.values()
                  if cls not in (AddressedNested, AddressedMounted, AddressedTwice, AddressedWithin, AddressedInMenus))
        + "".join(f"  - {{route: 'addressed-{at}/list', viewModel: {type_name(AddressedTwice)}}}\n" for at in ("front", "back"))
        + f"  - {{route: 'addressed-back/list/{id_}', access: {{roles: [boss]}}}}\n"
        + f"  - {{route: 'addressed-guests/:guest/rooms', viewModel: {type_name(AddressedNested)}}}\n"
        + f"  - {{route: 'addressed-guests/:guest/rooms/{id_}', access: {{roles: [boss]}}}}\n",
        encoding="utf-8",
    )
    alone = closed in ALONE
    if alone:
        (tmp_path / "routes.yaml").write_text(
            f"type: Routes\nroutes:\n  - {{route: '{ALONE[closed]}', access: {{roles: [boss]}}}}\n"
            f"  - {{route: 'addressed-folders/:folder', viewModel: {type_name(AddressedFolder)}}}\n", encoding="utf-8")
    (tmp_path / "shop").mkdir(exist_ok=True)
    (tmp_path / "shop" / "routes.yaml").write_text(
        "type: Routes\n" if alone else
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


def _ask(server: SyncHandler, case: dict, as_record: bool = False):
    at, cls = LISTS[case["list"]]
    DID.clear()
    try:
        answer = server.handle(RunActionRq(
            route=case.get("address", at + case.get("under", "")), consumed_route=case.get("consumed", at),
            server_side_type=type_name(AddressedRoom if as_record else cls),
            action_id=case.get("action", ""), component_state=case.get("state", {}),
            parameters=case.get("parameters", {}),
        )).model_dump_json()
    except UserFacingException:
        return "answered", False, ";".join(DID)
    except MateuForbiddenException:
        return "refused", False, ";".join(DID)
    return "answered", "SEVEN" in answer and "EIGHT" not in answer, ";".join(DID)


CASES = [(t, c) for t in ("closed", "one", "edit", "new", *ALONE) for c in TABLE[t] if "python" not in c.get("notIn", [])]


@pytest.mark.parametrize("closed, case", CASES, ids=[f"{t}: {c['name']}" for t, c in CASES])
def test_the_address_of_a_record_says_who_opens_it(closed, case, tmp_path, monkeypatch):
    boss = _ask(_server(closed, "boss", tmp_path, monkeypatch), case)
    staff = _ask(_server(closed, "staff", tmp_path, monkeypatch), case)

    if "python" in case.get("nowhere", []):
        assert (boss[1:], staff[1:]) == ((False, ""), (False, ""))
        return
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
    if case.get("entity"):  # no route of this server serves the class of a record: whoever sends it gets nothing
        assert _ask(_server(closed, "staff", tmp_path, monkeypatch), case, as_record=True)[2] == ""
    for consumed in ("", "_empty", "/addressed-elsewhere", None):
        varied = {**case, "consumed": consumed}
        staff = _ask(_server(closed, "staff", tmp_path, monkeypatch), varied)
        if case["staff"] == "allowed":
            assert staff == _ask(_server(closed, "boss", tmp_path, monkeypatch), varied), consumed
        else:
            assert not staff[1] and "7" not in staff[2], consumed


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


@pytest.mark.parametrize("tool, arguments, did", [
    ("mateu_run_action", {"route": "addressed/7", "actionId": "nested-form-action-extra-accept", "componentState": {"id": "7", "name": "X"}}, ["accept"]),
    ("mateu_run_action", {"route": "addressed/7", "actionId": "save", "componentState": {"id": "7", "name": "X"}}, ["save 7"]),
    ("mateu_run_action", {"route": "addressed", "actionId": "delete", "componentState": {"crud_selected_items": [{"id": "7", "name": "X"}]}}, ["delete 7"]),
])
def test_an_agent_opens_no_more_than_the_caller(tool, arguments, did, tmp_path, monkeypatch):
    from mateu_ui.core import mcp
    from mateu_ui.core.action_guard import MateuForbiddenException

    for who in ("boss", "staff"):
        server = _server("closed", who, tmp_path, monkeypatch)
        DID.clear()

        def ask(route, action_id, component_state, parameters, server=server):
            return server.handle(RunActionRq(
                route=route or "", action_id=action_id or "", component_state=component_state or {}, parameters=parameters or {},
            )).model_dump(by_alias=True, mode="json")

        try:
            mcp.handle_jsonrpc({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": arguments}}, ask)
        except MateuForbiddenException:
            assert who == "staff"
        assert DID == (did if who == "boss" else [])
