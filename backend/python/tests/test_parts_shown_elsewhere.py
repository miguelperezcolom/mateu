"""What a button of a list's record says it opens goes with the list (test_parts_of_a_list.py); where something open
shows it too, it stays open. Each class here is shown by one place only."""

import sys
import types

import pytest

from mateu_ui import uidl
from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, idempotency_keys, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.uidl import Identity

DID: list[str] = []
CODE = '''
class Piece:
    id: str = ""

    @button
    def ring(self):
        DID.append("ring")


class Row(Piece): pass
class OfAMenu(Piece): pass
class OfAPage(Piece): pass
class OfAnotherList(Piece): pass
class Parent(Piece): pass
class ChildOfAPage(Parent): pass


class Detail(Piece):
    @button
    def open_of_a_menu(self) -> OfAMenu: ...

    @button
    def open_of_a_page(self) -> OfAPage: ...

    @button
    def open_of_another_list(self) -> OfAnotherList: ...

    @button
    def open_a_parent(self) -> Parent: ...


@ui("/shown")
OWN
class Shown(Listing[Row], Navigable[Detail, str]):
    def search(self, request, http=None):
        return [Row()]

    def view(self, id, http=None):
        return Detail()
'''
ELSEWHERE = '''
@ui("/shown-another")
class Another(Listing[OfAnotherList]):
    def search(self, request, http=None):
        return [OfAnotherList()]


@ui("/shown-page")
class APage:
    one: OfAPage = None
    child: ChildOfAPage = None


@app("Menu", route="/shown-menu")
class AMenu:
    @menu_item("Entry")
    def entry(self) -> OfAMenu:
        return OfAMenu()
'''
ADAPTERS = '''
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


for each in (OfAMenu, OfAPage, OfAnotherList, ChildOfAPage):
    globals()[each.__name__ + "Adapter"] = adapter(each)
'''


@pytest.mark.parametrize("closed_by", ["nothing", "role", "shown", "shown/:id"])
def test_it_stays_open(closed_by, tmp_path, monkeypatch):
    (tmp_path / "routes.yaml").write_text(
        "type: Routes\nroutes:\n  - {route: 'shown-other', access: {roles: [boss]}}\n"
        + (f"  - {{route: '{closed_by}', access: {{roles: [boss]}}}}\n" if closed_by.startswith("shown") else ""), encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))

    def rings(elsewhere: str) -> dict:
        mod = types.ModuleType("shown_mod")
        mod.__dict__.update({name: getattr(uidl, name) for name in dir(uidl) if not name.startswith("_")}, DID=DID)
        monkeypatch.setitem(sys.modules, "shown_mod", mod)
        code = CODE.replace("OWN", '@eyes_only(roles=["boss"])' if closed_by == "role" else "")
        exec(compile(code + elsewhere + ADAPTERS, "shown_mod", "exec"), mod.__dict__)  # noqa: S102
        caller = ["boss"]
        handler = SyncHandler(MateuRegistry(mod), identity_provider=lambda: Identity(name=caller[0], roles=(caller[0],)))
        given = {}
        for part in ("OfAMenu", "OfAPage", "OfAnotherList", "ChildOfAPage"):
            for who in ("boss", "staff"):
                caller[0] = who
                DID.clear()
                idempotency_keys.clear()
                try:
                    handler.handle(RunActionRq(
                        route="", consumed_route="_empty", server_side_type=type_name(getattr(mod, part)),
                        action_id="ring", initiator_component_id="x", component_state={"id": "7"}, parameters={}))
                except MateuForbiddenException:
                    pass
                given[part, who] = bool(DID)
        return given

    assert all(rings(ELSEWHERE).values())
    # and nobody without the role gets it where nothing open shows it; the child is not named by the record
    alone = rings("")
    assert {part for (part, who), rang in alone.items() if not rang} == (
        set() if closed_by == "nothing" else {"OfAMenu", "OfAPage", "OfAnotherList"})
    assert all(alone[part, "boss"] for part, _ in alone)
