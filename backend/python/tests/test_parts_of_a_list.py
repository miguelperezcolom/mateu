"""conformance/who-sees-what/parts.json: the classes a list declares go with that list. Java, .NET and TypeScript run
the same table."""

import http.server
import json
import sys
import threading
import types
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui import uidl
from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, idempotency_keys, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.uidl import Identity

TABLE = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/who-sees-what/parts.json").read_text(encoding="utf-8"))["closed by"]
PARTS = ("detail", "editor", "form", "row", "filters", "part", "deep", "line", "range", "shared", "kept", "inner", "innerrow", "selector", "selectorrow", "usual", "opened")
LISTS = {"inner": "Inner", "selector": "Choice", "usual": "Usual"}
CLASSES_OF = {"innerrow": "InnerRow", "selectorrow": "SelectorRow", **LISTS}
# the dialog of a field opens only a list with a route in Python, which is a page then
NOBODY = {"selector", "usual"}
AT = {"inner": "/_subresource/Detail/inner"}
DID: list[str] = []


class _Source(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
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


CLASSES = '''
class Piece:
    id: str = ""
    country: Annotated[str, RestOptions(url=SOURCE + "/countries", proxy=True)] = ""

    @button
    def ring(self):
        DID.append("ring")


class Line(Piece): pass
class Shared(Piece): pass
class Kept(Piece): pass
class Editor(Piece): pass
class Form(Piece): pass
class Row(Piece): pass
class Range(Piece): pass
class InnerRow(Piece): pass
class SelectorRow(Piece): pass
class Opened(Piece): pass
class Untold(Piece): pass
@eyes_only(roles=["boss"])
class UntoldForTheBoss(Piece): pass
class UsualRow(Piece): pass


def seven(row):
    row.country = "SEVEN"
    return row


class Inner(Listing[InnerRow]):
    def search(self, request, http=None):
        return [seven(InnerRow())]


class Choice(Listing[SelectorRow], Selector):
    def search(self, request, http=None):
        return [seven(SelectorRow())]


class Usual(Listing[UsualRow], Selector):
    def search(self, request, http=None):
        return [seven(UsualRow())]


class Deep(Piece):
    back: "Part | None" = None


class Part(Piece):
    deep: Deep = None


Deep.__annotations__ = {**Deep.__annotations__, "back": Part}


class Detail(Piece):
    part: Part = None
    lines: list[Line] = None
    shared: Shared = None
    kept: Kept = None
    inner: Annotated[Inner, Subresource()] = None
    chosen: Annotated[str, Searchable(Choice)] = ""
    usual: Annotated[str, Searchable(Usual)] = ""

    @button
    def open(self) -> Opened:
        return Opened()

    @button
    def ask(self):
        return Untold()

    @button
    def ask_the_boss(self):
        return UntoldForTheBoss()


class Filters(Piece):
    range: Range = None


OWN
class PartsList(Listing[Row], FILTERABLE, Navigable[Detail, str], Editable[Editor, str], Creatable[Form, str]):
    EXPLICIT

    def options(self, field_name):
        return [("7", "SEVEN")]

    def search(self, request, http=None):
        return [Row()]

    def view(self, id, http=None):
        return Detail()

    def edit(self, id, http=None):
        return Editor()

    def save(self, editor, http=None):
        return "7"

    def creation_form(self, http=None):
        return Form()

    def create(self, form, http=None):
        return "7"


@ui("/parts-anyone")
class Anyone:
    shared: Shared = None
    usual: Annotated[str, Searchable(Usual)] = ""


@ui("/parts-kept")
class KeptPage:
    kept: Kept = None


@ui("/parts-app")
@app("Parts")
class PartsApp:
    pass


def adapter(model):
    class Adapter(ComponentAdapter[model]):
        def type(self):
            return model

        def adapt(self, piece):
            return AdaptedView(components=[], state={"id": piece.id}, actions=["ring"])

        def deserialize(self, state):
            piece = model()
            piece.id = state.get("id", "")
            return piece

    Adapter.__name__ = Adapter.__qualname__ = model.__name__ + "Adapter"
    return Adapter


for each in (Detail, Editor, Form, Row, Filters, Part, Deep, Line, Range, Shared, Kept, InnerRow, SelectorRow, Opened, Untold, UntoldForTheBoss):
    globals()[each.__name__ + "Adapter"] = adapter(each)
'''
CLOSED = {
    "nothing": None, "role": None, "address": "parts-list", "record address": "parts-list/:id",
    "address for a new one": "parts-list/new",
}


@pytest.mark.parametrize("filterable", ["Filterable[Filters]", "Filterable"])
@pytest.mark.parametrize("closed_by", list(TABLE))
def test_what_a_list_declares_goes_with_it(closed_by, filterable, tmp_path, monkeypatch, source):
    at = CLOSED[closed_by]
    (tmp_path / "routes.yaml").write_text(
        "type: Routes\nroutes:\n" + "".join(
            f"  - {{route: '{each}', access: {{roles: [boss]}}}}\n" for each in ("parts-kept", at) if each),
        encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    mod = types.ModuleType("parts_mod")
    mod.__dict__.update({name: getattr(uidl, name) for name in dir(uidl) if not name.startswith("_")})
    mod.__dict__.update(Annotated=Annotated, DID=DID, SOURCE=f"http://127.0.0.1:{source.server_address[1]}")
    monkeypatch.setitem(sys.modules, "parts_mod", mod)
    own = '@ui("/parts-list")' + ('\n@eyes_only(roles=["boss"])' if closed_by == "role" else "")
    code = CLASSES.replace("OWN", own).replace("FILTERABLE", filterable)
    code = code.replace("EXPLICIT", "pass" if "[" in filterable else "filters_class = Filters")
    exec(compile(code, "parts_mod", "exec"), mod.__dict__)  # noqa: S102
    caller = ["boss"]
    handler = SyncHandler(MateuRegistry(mod), identity_provider=lambda: Identity(name=caller[0], roles=(caller[0],)))

    def run(of: str, action: str, says: dict) -> str:
        idempotency_keys.clear()
        try:
            return handler.handle(RunActionRq(
                route=AT.get(of, "/parts-anyone"), consumed_route="_empty", server_side_type=type_name(getattr(mod, CLASSES_OF.get(of, of if of[0].isupper() else of.capitalize()))),
                action_id=action, initiator_component_id="x", component_state={"id": "7"}, parameters=says)).model_dump_json()
        except MateuForbiddenException:
            return ""

    def ask(who: str, of: str) -> str:
        caller[0] = who
        if of in LISTS:
            return "rows" if "SEVEN" in run(of, "search", {}) else "nothing"
        gave = ["options"] if "SEVEN" in run(of, "__restfetch__", {"_sourceKind": "options", "_sourceId": "country"}) else []
        DID.clear()
        run(of, "ring", {})
        return " ".join(gave + (["button"] if DID else [])) or "nothing"

    says = TABLE[closed_by]
    given, expected = {}, {}
    for part in PARTS:
        everything = "rows" if part in LISTS else "options button"
        assert ask("boss", part) == (everything if part not in NOBODY else "nothing"), part
        given[part] = ask("staff", part)
        expected[part] = everything if part not in NOBODY and says.get(part, says["rest"]) == "the same" else "nothing"
    assert given == expected
    # what a button opens without saying its class needs a role of its own
    assert [ask(who, "Untold") for who in ("boss", "staff")] == ["options button"] * 2
    assert [ask(who, "UntoldForTheBoss") for who in ("boss", "staff")] == ["options button", "nothing"]
    # the options of a lookup field are asked of the list itself
    for who in ("boss", "staff"):
        caller[0] = who
        assert ("SEVEN" in run("PartsList", "search-town", {})) == (who == "boss" or closed_by not in ("role", "address")), who
