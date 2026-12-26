"""conformance/who-sees-what/ways.json: who gets what from a list, by what closes it. Java, .NET and TypeScript run the
same table."""

import http.server
import json
import sys
import threading
import types
from pathlib import Path
from typing import Annotated

import fastapi
import pytest
from fastapi.testclient import TestClient

from mateu_ui import uidl
from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, idempotency_keys, offline, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.offline import CrudSyncSource
from mateu_ui.fastapi import add_mateu
from mateu_ui.uidl import Identity

TABLE = json.loads((Path(__file__).resolve().parents[3] / "conformance/who-sees-what/ways.json").read_text(encoding="utf-8"))["python"]
DID: list[str] = []


class _Source(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        DID.append(f"called {self.path}")
        body = b'[{"value": "SEVEN", "label": "SEVEN"}]'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


@pytest.fixture(scope="module", autouse=True)
def source():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Source)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server
    server.shutdown()


# a list with one record (7, SEVEN), its offline dataset, and what the application serves
CLASSES = '''
class WayExtra:
    note: str = ""

    @button
    def accept(self):
        DID.append("accept")


@rest_data(url=SOURCE + "/data/${state.id}", proxy=True)
class WaySheet:
    id: str = ""
    name: str = ""
    country: Annotated[str, RestOptions(url=SOURCE + "/countries", proxy=True)] = ""
    room: Annotated[str, RestOptions(url=SOURCE + "/rooms/${state.id}", proxy=True)] = ""
    extra: WayExtra = None

    def __init__(self):
        self.extra = WayExtra()

    @button
    def ring(self):
        DID.append("ring")


OWN
@offline_screen(dataset="ways")
class WaySheets(Crud[WaySheet], Restorable[str]):
    def fetch(self, search):
        return [self.get("7")]

    def get(self, id):
        if id != "7":
            return None
        found = WaySheet()
        found.id, found.name = "7", "SEVEN"
        return found

    def save(self, entity):
        DID.append(f"save {entity.id}")

    def delete(self, id):
        DID.append(f"delete {id}")

    def restore_all_by_id(self, ids, http_request=None):
        DID.append(f"restore {ids}")


@offline_dataset("ways", direction=SyncDirection.BOTH)
class WaySync(CrudSyncSource):
    def __init__(self):
        super().__init__(WaySheets)


@ui("/ways-anyone")
class Anyone:
    name: str = "Anyone"


@ui("/ways-other")
@app("Other")
class Other:
    pass
'''
ADAPTER = '''
class WayAdapter(ComponentAdapter[WaySheet]):
    def type(self):
        return WaySheet

    def adapt(self, sheet):
        return AdaptedView(components=[], state={"id": sheet.id}, actions=["ring"])

    def deserialize(self, state):
        sheet = WaySheet()
        sheet.id = state.get("id", "")
        return sheet
'''
MINE = '''
@ui("/way-mine")
class WayMine:
    name: str = "Mine"
    MEMBER
'''
OTHER = '''
@ui("/way-other")
class WayOther(Crud[WaySheet]):
    def fetch(self, search):
        return []
'''
BOSS = '@eyes_only(roles=["boss"])'
OWN = '@ui("/way")'
PAGE = '''
@ui("/way")
ASKS
class WayPage:
    name: str = "Page"
    sheets: Annotated[WaySheets, Subresource()FIELD] = None
'''
APP = '''
@ui("/way")
@app("Way")
ASKS
class WayApp:
    ENTRY
    @menu_item("Sheets")
    def sheets(self) -> WaySheets:
        return WaySheets()
'''


def _mine(*member: str) -> str:
    return ADAPTER + MINE.replace("MEMBER", "\n    ".join(member))


ANSWERS = ("def mine(self) -> WaySheet:", "    return WaySheet()")


def _in(shell: str, asks: str = "", field: str = "", entry: str = "") -> str:
    return shell.replace("ASKS", asks).replace("FIELD", field).replace("    ENTRY\n", f"    {entry}\n" if entry else "")


# what the list asks for, the classes beside it, and what the routes file says
WAYS = {
    "open": (OWN, "", None),
    "address": (OWN, "", "{route: way, access: {roles: [boss]}}"),
    "record address": (OWN, "", "{route: 'way/:id', access: {roles: [boss]}}"),
    "address for a new one": (OWN, "", "{route: way/new, access: {roles: [boss]}}"),
    "role": (f"{OWN}\n{BOSS}", "", None),
    "address, and an adapter draws its record": (OWN, ADAPTER, "{route: way, access: {roles: [boss]}}"),
    "record address, and an adapter draws its record": (OWN, ADAPTER, "{route: 'way/:id', access: {roles: [boss]}}"),
    "role, and an adapter draws its record": (f"{OWN}\n{BOSS}", ADAPTER, None),
    "role, and the routes file gives its record an address for it": (
        f"{OWN}\n{BOSS}", "", "{route: 'way-sheet/:id', viewModel: ways_mod.WaySheet, access: {roles: [boss]}}"),
    "role, and the routes file gives its record an open address": (
        f"{OWN}\n{BOSS}", "", "{route: 'way-sheet/:id', viewModel: ways_mod.WaySheet}"),
    "role, and a button of an open page answers its record": (f"{OWN}\n{BOSS}", _mine("@button", *ANSWERS), None),
    "role, and a button for that role answers its record": (f"{OWN}\n{BOSS}", _mine("@button", BOSS, *ANSWERS), None),
    "role, and a method that is no button answers its record": (f"{OWN}\n{BOSS}", _mine(*ANSWERS), None),
    "role, and an open page shows its record": (f"{OWN}\n{BOSS}", _mine("mine: WaySheet = None"), None),
    "role, and an open list has its records": (f"{OWN}\n{BOSS}", ADAPTER + OTHER, None),
    "role of the page": ("", _in(PAGE, asks=BOSS), None),
    "address of the page": ("", _in(PAGE), "{route: way, access: {roles: [boss]}}"),
    "address of the page, and one of its own for the list": (
        "", _in(PAGE), "{route: way, access: {roles: [boss]}}\n  - {route: way-list, viewModel: ways_mod.WaySheets, access: {roles: [boss]}}"),
    "role of the field": ("", _in(PAGE, field=', EyesOnly(roles=("boss",))'), None),
    "role of the app": ("", _in(APP, asks=BOSS), None),
    "address of the app": ("", _in(APP), "{route: way, access: {roles: [boss]}}"),
    "role of the menu entry": ("", _in(APP, entry=BOSS), None),
}
RECORD = {"id": "7", "name": "X"}


def _source_of(kind: str, id_: str) -> tuple:
    return "WaySheet", "__restfetch__", RECORD, {"_sourceKind": kind, "_sourceId": id_}


ASKED = {
    "button": ("WaySheet", "ring", RECORD, {}),
    "nested button": ("WaySheet", "nested-form-action-extra-accept", RECORD, {}),
    "options": _source_of("options", "country"),
    "options by record": _source_of("options", "room"),
    "options by the list": ("WaySheets", *_source_of("options", "room")[1:]),
    "data": _source_of("data", ""),
    "rows": ("WaySheets", "search", {}, {}),
    "delete": ("WaySheets", "delete", {"crud_selected_items": [RECORD]}, {}),
    "undo": ("WaySheets", "restore-deleted", {}, {"_restoreIds": ["7"]}),
    "download": ("Other", "_offline-pull", {}, {"dataset": "ways"}),
    "offer": ("Other", "_offline-manifest", {}, {}),
    "again": ("Other", "_offline-pull", {}, {"dataset": "ways", "cursor": "1"}),
    "send new": ("Other", "_offline-push", {}, {"dataset": "ways", "change": {
        "key": "9", "op": "create", "record": {"id": "9", "name": "X"}, "changedFields": {"id": "9", "name": "X"}, "changeId": "n"}}),
    "send deleted": ("Other", "_offline-push", {}, {"dataset": "ways", "change": {"key": "7", "op": "delete", "changeId": "d"}}),
    "send": ("Other", "_offline-push", {}, {"dataset": "ways", "change": {
        "key": "7", "op": "update", "record": RECORD, "changedFields": {"name": "X"}, "changeId": "c"}}),
}


@pytest.mark.parametrize("way", list(TABLE))
def test_who_gets_what_from_a_list(way, tmp_path, monkeypatch, source):
    own, beside, file = WAYS[way]
    (tmp_path / "routes.yaml").write_text(f"type: Routes\nroutes:\n  - {file}\n" if file else "type: Routes\nroutes: []\n", encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    mod = types.ModuleType("ways_mod")
    mod.__dict__.update({name: getattr(uidl, name) for name in dir(uidl) if not name.startswith("_")})
    mod.__dict__.update(offline_screen=uidl.offline, Annotated=Annotated, CrudSyncSource=CrudSyncSource, DID=DID,
                        SOURCE=f"http://127.0.0.1:{source.server_address[1]}")
    monkeypatch.setitem(sys.modules, "ways_mod", mod)
    exec(compile(CLASSES.replace("OWN\n", f"{own}\n" if own else "") + beside, "ways_mod", "exec"), mod.__dict__)  # noqa: S102
    offline.reset()

    caller = ["boss"]
    # one server for every request: it learns the classes a file names as it opens them
    handler = SyncHandler(MateuRegistry(mod), identity_provider=lambda: Identity(name=caller[0], roles=(caller[0],)) if caller[0] else None)
    own_address = "/ways-anyone" if own else "/way/sheets" if "WayApp" in beside else "/_subresource/WayPage/sheets"
    record_address = "/way-sheet/7" if file and "way-sheet" in file else "/ways-anyone"
    if "way-sheet" in record_address:
        handler.handle(RunActionRq(route="/way-sheet/7", consumed_route="_empty"))

    def ask(who: str, of: str, action: str, state: dict, says: dict) -> str:
        DID.clear()
        idempotency_keys.clear()
        caller[0] = who
        at = {"Other": "", "WaySheets": own_address, "WaySheet": record_address}[of]
        try:
            answer = handler.handle(RunActionRq(
                route=at, consumed_route="_empty", server_side_type=type_name(getattr(mod, of)), action_id=action,
                initiator_component_id="x", component_state=state, parameters=says)).model_dump_json()
        except MateuForbiddenException as refused:
            if refused.status == 401:
                return "sign in"
            answer = ""
        if not who and '"nextCursor":"1"' in answer:
            return "kept"
        gives = "SEVEN" in answer or (action == "_offline-manifest" and '"ways"' in answer)
        return f"{DID}{' SEVEN' if gives else ''}" if DID or gives else "nothing"

    says = TABLE[way]
    wrong = {}
    closed = set()
    for request, asked in ASKED.items():
        boss, staff = ask("boss", *asked), ask("staff", *asked)
        expected = says.get(request, says["rest"])
        if expected == "nobody":
            assert boss == "nothing", request
        else:
            assert boss != "nothing", request
        if staff != ("nothing" if expected in ("nothing", "nobody") else boss):
            wrong[request] = staff
        if staff == "nothing" != boss:
            closed.add(request)
    # nobody has signed in: a device keeps what it has, and what it could not send waits
    if "offer" not in closed:
        for request in sorted(r for r in closed if r.startswith("send")):
            assert ask("", *ASKED[request]) == "sign in", request
        if {"again", "send new"} <= closed:
            assert ask("", *ASKED["again"]) == "kept"
    if way == "role":  # on a real server too: 401, which a device waits on; 403 would empty it
        app = fastapi.FastAPI()
        add_mateu(app, mod)
        response = TestClient(app).post("/mateu/v3/sync/x", json={
            "route": "", "actionId": "_offline-push", "serverSideType": type_name(mod.Other),
            "initiatorComponentId": "app", "parameters": ASKED["send deleted"][3]})
        assert response.status_code == 401
    offline.reset()
    assert wrong == {}


def test_each_way_is_asked():
    assert list(WAYS) == list(TABLE)
