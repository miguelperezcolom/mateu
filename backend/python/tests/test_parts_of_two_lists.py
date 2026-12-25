"""conformance/who-sees-what/two-lists.json: a class that two lists declare stays open only if the caller can open one of
the places that declare it. Java, .NET and TypeScript run the same table."""

import json
import sys
import types
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui import uidl
from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, idempotency_keys, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.uidl import Identity

TABLE = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/who-sees-what/two-lists.json").read_text(encoding="utf-8"))
PARTS = {"inner": "Inner", "innerrow": "InnerRow", "nested": "Nested", "opened": "Opened"}
DID: list[str] = []
CODE = '''
class Piece:
    id: str = ""
    name: str = ""

    @button
    def ring(self):
        DID.append("ring")


class Row(Piece): pass
class Nested(Piece): pass
class Opened(Piece): pass
class InnerRow(Piece): pass


def seven(row):
    row.id, row.name = "7", "SEVEN"
    return row


class Inner(Listing[InnerRow]):
    def search(self, request, http=None):
        return [seven(InnerRow())]


class First(Piece):
    nested: Nested = None
    inner: Annotated[Inner, Subresource()] = None

    @button
    def open(self) -> Opened:
        return Opened()


class Second(Piece):
    nested: Nested = None
    inner: Annotated[Inner, Subresource()] = None

    @button
    def open(self) -> Opened:
        return Opened()


@ui("/two-first")
FIRST
class Cruds(Crud[First]):
    def fetch(self, search):
        return [seven(First())]

    def get(self, id):
        return seven(First())

    def save(self, entity): ...

    def delete(self, id): ...


@ui("/two-second")
SECOND
class Lists(Listing[Row], Navigable[Second, str]):
    def search(self, request, http=None):
        return [Row()]

    def view(self, id, http=None):
        return Second()


def adapter(model):
    class Adapter(ComponentAdapter[model]):
        def type(self):
            return model

        def adapt(self, piece):
            return AdaptedView(components=[], state={"id": piece.id}, actions=["ring"])

        def deserialize(self, state):
            return model()

    Adapter.__name__ = Adapter.__qualname__ = model.__name__ + "Adapter"
    return Adapter


for each in (Nested, Opened, InnerRow):
    globals()[each.__name__ + "Adapter"] = adapter(each)
'''


@pytest.mark.parametrize("second", TABLE["ways"])
@pytest.mark.parametrize("first", TABLE["ways"])
def test_a_part_stays_open_only_where_one_of_its_lists_opens_it(first, second, tmp_path, monkeypatch):
    closed = ["two-other"]
    for at, way in (("two-first", first), ("two-second", second)):
        closed += {"address": [at], "record address": [at + "/:id"]}.get(way, [])
    (tmp_path / "routes.yaml").write_text(
        "type: Routes\nroutes:\n" + "".join(f"  - {{route: '{at}', access: {{roles: [boss]}}}}\n" for at in closed),
        encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    mod = types.ModuleType("two_mod")
    mod.__dict__.update({name: getattr(uidl, name) for name in dir(uidl) if not name.startswith("_")}, Annotated=Annotated, DID=DID)
    monkeypatch.setitem(sys.modules, "two_mod", mod)
    code = CODE
    for word, way in (("FIRST", first), ("SECOND", second)):
        code = code.replace(word, '@eyes_only(roles=["boss"])' if way == "role" else "")
    exec(compile(code, "two_mod", "exec"), mod.__dict__)  # noqa: S102
    caller = ["boss"]
    handler = SyncHandler(MateuRegistry(mod), identity_provider=lambda: Identity(name=caller[0], roles=(caller[0],)))

    def answers(who: str, part: str) -> bool:
        caller[0] = who
        DID.clear()
        idempotency_keys.clear()
        inner = part == "inner"
        try:
            answer = handler.handle(RunActionRq(
                route="/_subresource/First/inner" if inner else "", consumed_route="_empty",
                server_side_type=type_name(getattr(mod, PARTS[part])), action_id="search" if inner else "ring",
                initiator_component_id="x", component_state={"id": "7"}, parameters={}))
        except MateuForbiddenException:
            return False
        return "SEVEN" in answer.model_dump_json() if inner else bool(DID)

    says = TABLE["one of them closed by nothing" if "nothing" in (first, second) else "both closed"]
    assert {part: answers("boss", part) for part in PARTS} == dict.fromkeys(PARTS, True)
    assert {part: answers("staff", part) for part in PARTS} == dict.fromkeys(PARTS, says == "the same")
