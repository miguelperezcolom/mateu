"""What the caller may not read is not in a text either: the recap of a wizard, a badge, a key figure, the timestamp of
a page, a grid a page fills by hand, an object given to a component or to a command, a cell with a status, the order and the
filters of a list, an exported file, what the MCP tools answer."""

import base64
import dataclasses
import json
import sys
from collections import deque
from typing import Annotated

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from mateu_ui.dtos import UICommand
from mateu_ui.fastapi import add_mateu
from mateu_ui.uidl import Crud, EyesOnly, GroupBy, HeaderBadge, Identity, Lookup, Status, Step, Timestamp, Wizard, button, kpi, ui, wizard_layout
from mateu_ui.uidl import components as fluent
from mateu_ui.uidl import more_components as mc
from mateu_ui.uidl.export import ExportedFile, ExportFormat, ListingExport, ListingExporter
from mateu_ui.uidl.listing import PageResult

from . import test_untouched_saves as saves


@dataclasses.dataclass
class TextHeld:
    open: str = "SAID"
    own: Annotated[str, EyesOnly(roles="boss")] = "HUSH-in"


@dataclasses.dataclass
class TextNamed(TextHeld):
    def __str__(self) -> str:
        return "NAMED"


@ui("text-wizard")
@wizard_layout("accumulative")
class TextWizard(Wizard):
    name: Annotated[str, Step(1)] = "NAME"
    own: Annotated[str, Step(1), EyesOnly(roles="boss")] = "HUSH-7"
    held: Annotated[TextHeld, Step(1)] = None
    many: Annotated[list[TextHeld], Step(1)] = None
    named: Annotated[TextNamed, Step(1)] = None
    two: Annotated[str, Step(2)] = "TWO"

    def __init__(self):
        self.held, self.many, self.named = TextHeld(), [TextHeld()], TextNamed()


@ui("text-page")
class TextPage:
    badge: Annotated[TextHeld, HeaderBadge()] = None
    figure: Annotated[TextHeld, kpi("Figure")] = None
    at: Annotated[TextHeld, Timestamp("At")] = None
    grid: mc.Grid = None

    def __init__(self):
        self.badge, self.figure, self.at = TextHeld(), TextHeld(), TextHeld()
        self.grid = mc.Grid(content=(), page=PageResult(content=[TextHeld()], total_elements=1))


@pytest.mark.parametrize(("page", "action", "state", "shown"), [
    ("TextWizard", "next", {"__step": 1, "name": "NAME"}, ["NAME", "Previous answers"]),
    ("TextPage", "", {}, ["SAID"]),
    ("TextParts", "", {}, ["SAID", "x-part"]),
    ("TextParts", "tell", {}, ["SAID", "eventName", "told", "x-part"]),
    ("TextRows", "search", {}, ["SAID", "r1"]),
])
def test_a_text_does_not_say_what_is_hidden(tmp_path, monkeypatch, page, action, state, shown):
    monkeypatch.setattr(saves, "__name__", __name__)
    ask = saves._server(tmp_path, monkeypatch, {"class": "page", "files": {}}, page)
    route = "/" + {"TextWizard": "text-wizard", "TextPage": "text-page", "TextParts": "text-parts", "TextRows": "text-rows"}[page]
    staff, boss = (json.dumps(ask(role, route, action, state)) for role in ("staff", "boss"))
    assert "HUSH" not in staff
    assert "HUSH" in boss
    for text in shown:
        assert text in staff


@dataclasses.dataclass
class TextStay:
    id: str = "1"
    name: str = "SAID"
    own: Annotated[str, EyesOnly(roles="boss")] = "HUSH-9"
    filed: str = "HUSH-file"
    held: TextHeld = dataclasses.field(default_factory=TextHeld)


@dataclasses.dataclass
class TextRow:
    id: str
    held: Annotated[TextHeld, Status({})]
    plain: TextHeld


@ui("text-rows")
class TextRows(Crud[TextRow]):
    def fetch(self, search):
        return [TextRow(i, TextHeld(own=own), TextHeld(own=own)) for i, own in (("r1", "HUSH-b"), ("r2", "HUSH-a"), ("r3", "HUSH-c"))]


@ui("text-parts")
class TextParts:
    looked: Annotated[TextHeld, Lookup()] = None
    custom: fluent.Component = None
    field: fluent.Component = None
    remote: fluent.Component = None
    menu: fluent.Component = None

    def __init__(self):
        self.looked = TextHeld()
        self.custom = fluent.CustomComponent(name="x-part", props={"it": TextHeld(), "n": 1})
        self.field = fluent.FormField(field_id="f", data_type="string", label="F", initial_value=TextHeld())
        self.remote = fluent.MicroFrontend(base_url="/r", route="/x", app_state={"it": TextHeld()})
        self.menu = mc.ContextMenu(wrapped=fluent.Text(text="t"), menu=[mc.MenuEntry(label="M", item_data=TextHeld())])

    @button
    def tell(self):
        return [UICommand.dispatch_event("told", {"it": TextHeld()}), fluent.Dialog(
            header_title="D", content=fluent.CustomComponent(name="x-part", props={"it": [TextHeld()]}))]


@ui("text-stays")
class TextStays(Crud[TextStay]):
    def csv_exportable(self) -> bool:
        return True

    def excel_exportable(self) -> bool:
        return True

    def pdf_exportable(self) -> bool:
        return True

    def fetch(self, search):
        return [TextStay()]

    def get(self, id):
        return TextStay()


class _TextExporter(ListingExporter):
    def export(self, export: ListingExport) -> ExportedFile:
        return ExportedFile("\n".join(c.label + "=" + c.text_of(r) for r in export.rows for c in export.columns).encode())


class TextExcel(_TextExporter):
    format = ExportFormat.EXCEL


class TextPdf(_TextExporter):
    format = ExportFormat.PDF


FILE = """viewModel: '%s.TextStay'
layout:
  type: VerticalLayout
  content:
    - {type: FormField, id: name, dataType: string}
    - {type: FormField, id: filed, dataType: string, eyesOnly: {roles: [boss]}}
"""


def _client(tmp_path, monkeypatch) -> TestClient:
    (tmp_path / "text-stay.yaml").write_text(FILE % __name__)
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    api = FastAPI()

    @api.middleware("http")
    async def who(request: Request, call_next):
        role = request.headers["x-role"]
        request.state.mateu_identity = Identity(name=role, roles=(role,))
        return await call_next(request)

    add_mateu(api, sys.modules[__name__], uploads_secret="s3cret", mcp=True)
    return TestClient(api, raise_server_exceptions=False)


@pytest.mark.parametrize(("tool", "arguments"), [
    ("mateu_describe_screen", {"route": "text-stays/1"}),
    ("mateu_describe_screen", {"route": "text-stays/1/edit"}),
    ("mateu_search", {"route": "text-stays"}),
    ("mateu_search", {"route": "text-stays", "searchText": "HUSH"}),
    ("mateu_describe_screen", {"route": "text-page"}),
    ("mateu_run_action", {"route": "text-wizard", "actionId": "next", "componentState": {"__step": 1, "name": "NAME"}}),
])
def test_the_mcp_tools(tmp_path, monkeypatch, tool, arguments):
    client = _client(tmp_path, monkeypatch)
    staff, boss = (
        client.post("/mateu/mcp", headers={"x-role": role}, json={
            "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": arguments},
        }).text for role in ("staff", "boss")
    )
    assert "HUSH" not in staff.replace(json.dumps(arguments.get("searchText") or "-"), "")
    assert "isError" not in staff
    if tool != "mateu_describe_screen" or arguments["route"] != "text-page":
        assert "HUSH" in boss


@pytest.mark.parametrize("action", ["export-csv", "export-excel", "export-pdf"])
def test_an_exported_file(tmp_path, monkeypatch, action):
    client = _client(tmp_path, monkeypatch)
    texts = []
    for role in ("staff", "boss"):
        answer = client.post("/mateu/v3/sync/text-stays", headers={"x-role": role}, json={
            "route": "/text-stays", "consumedRoute": "/text-stays", "serverSideType": f"{__name__}.TextStays",
            "actionId": action, "initiatorComponentId": "x", "componentState": {}, "appState": {}, "parameters": {},
        }).json()
        texts.append(base64.b64decode(answer["commands"][0]["data"]["base64Content"]).decode())
    assert "HUSH" not in texts[0]
    assert "SAID" in texts[0]
    assert all(hush in texts[1] for hush in ("HUSH-9", "HUSH-file", "HUSH-in"))


@pytest.mark.parametrize(("state", "staff", "boss"), [
    ({"sort": [{"fieldId": "plain", "direction": "ascending"}]}, ["r1", "r2", "r3"], ["r2", "r1", "r3"]),
    ({"plain": "TextHeld(open='SAID', own='HUSH-a')"}, [], ["r2"]),
])
def test_the_order_and_the_filters_of_a_list(tmp_path, monkeypatch, state, staff, boss):
    monkeypatch.setattr(saves, "__name__", __name__)
    ask = saves._server(tmp_path, monkeypatch, {"class": "page", "files": {}}, "TextRows")
    for role, expected in (("staff", staff), ("boss", boss)):
        answer = ask(role, "/text-rows", "search", state)
        rows = answer["fragments"][0]["data"]["crud"]["page"]["content"]
        assert [r["id"] for r in rows] == expected, role


@dataclasses.dataclass(frozen=True)
class TextKey:
    own: Annotated[str, EyesOnly(roles="boss")] = "HUSH-key"


HOLDERS = {
    "optional": lambda held: held, "list": lambda held: [held], "tuple": lambda held: ("k", held), "map": lambda held: {"k": held},
    "deep": lambda held: ("k", {"a": [1, (held,)]}), "set": lambda held: frozenset({TextKey(held.own)}), "deque": lambda held: deque([held]),
    "key": lambda held: {TextKey(held.own): 1}, "values": lambda held: {"k": held}.values(),
}


@dataclasses.dataclass
class TextShape:
    id: str
    held: Annotated[object, GroupBy()]
    named: TextNamed


class Shape:
    holder = "optional"


@ui("text-shapes")
class TextShapes(Crud[TextShape]):
    def csv_exportable(self) -> bool:
        return True

    def excel_exportable(self) -> bool:
        return True

    def fetch(self, search):
        return [
            TextShape(i, HOLDERS[Shape.holder](TextHeld(own=own)), TextNamed())
            for i, own in (("r1", "HUSH-b"), ("r2", "HUSH-a"), ("r3", "HUSH-c"))
        ]


@pytest.mark.parametrize("holder", HOLDERS)
def test_each_way_to_hold_it(tmp_path, monkeypatch, holder):
    monkeypatch.setattr(Shape, "holder", holder)
    client = _client(tmp_path, monkeypatch)

    def ask(role, action, state):
        return client.post("/mateu/v3/sync/text-shapes", headers={"x-role": role}, json={
            "route": "/text-shapes", "consumedRoute": "/text-shapes", "serverSideType": f"{__name__}.TextShapes",
            "actionId": action, "initiatorComponentId": "x", "componentState": state, "appState": {}, "parameters": {},
        }).json()

    for action in ("export-csv", "export-excel"):
        texts = [base64.b64decode(ask(role, action, {})["commands"][0]["data"]["base64Content"]).decode() for role in ("staff", "boss")]
        assert "HUSH" not in texts[0]
        assert "NAMED" in texts[0]
        assert "HUSH" in texts[1]
    answer = ask("staff", "search", {"sort": [{"fieldId": "held", "direction": "ascending"}]})
    crud = answer["fragments"][0]["data"]["crud"]
    assert [r["id"] for r in crud["page"]["content"]] == ["r1", "r2", "r3"]
    assert "HUSH" not in json.dumps(answer)
    # the groups are of the whole list, also when the page has one row of it
    assert "HUSH" not in json.dumps(ask("staff", "search", {"size": 1}))
