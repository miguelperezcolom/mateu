"""The options a server fetches for a field of a list's record: its form asks for them with the class the page names,
which is the list's."""

import sys
from typing import Annotated

import pytest

from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler, proxy
from mateu_ui.uidl import Crud, EyesOnly, HiddenInList, Identity, ReadOnly, RestOptions, Subresource, eyes_only, ui

UP = "http://up.test"
BOSS = ["boss"]


def options(path, **more):
    return RestOptions(url=UP + path, proxy=True, **more)


class Sheet:
    id: str = ""
    name: str = ""
    country: Annotated[str, HiddenInList(), options("/countries")] = ""
    room: Annotated[str, HiddenInList(), options("/rooms/${state.id}")] = ""
    grade: Annotated[str, HiddenInList(), EyesOnly(roles=BOSS), options("/grades")] = ""
    owner: Annotated[str, HiddenInList(), ReadOnly()] = "nobody"
    mate: Annotated[str, HiddenInList(), options("/mates/${state.owner}")] = ""
    direct: Annotated[str, HiddenInList(), RestOptions(url=UP + "/direct")] = ""


@eyes_only(roles=BOSS)
class ClosedSheet(Sheet):
    pass


def crud(name, record):
    class Sheets(Crud[record]):
        def fetch(self, search):
            return [self.get("7")]

        def get(self, id):
            if id != "7":
                return None
            found = record()
            found.id, found.owner = "7", "eve"
            return found

        def save(self, entity):
            pass

    Sheets.__name__ = Sheets.__qualname__ = name
    Sheets.__module__ = __name__
    return Sheets


Open = ui("/sheets")(crud("Open", Sheet))
Closed = ui("/closed")(eyes_only(roles=BOSS)(crud("Closed", Sheet)))
Records = ui("/records")(crud("Records", ClosedSheet))


@pytest.fixture
def called(monkeypatch):
    urls: list[str] = []

    def fetch(self, source, state, *args, **kwargs):
        urls.append(source.url.replace("${state.id}", str(state.get("id"))).replace("${state.owner}", str(state.get("owner"))))
        return [{"value": "ES", "label": "Spain"}]

    monkeypatch.setattr(proxy.ProxyHandlerMixin, "_fetch_proxy", fetch)
    return urls


def handler(*roles):
    h = SyncHandler(MateuRegistry(sys.modules[__name__]))
    h.mapper.identity_provider = lambda: Identity(name="ana", roles=list(roles))
    return h


@ui("/holder")
class Holder:
    name: str = "Holder"
    sheets: Annotated[Open, Subresource()] = None


def named_by_the_page(route, base):
    """The class the form names, as the browser sends it back."""
    page = handler("boss").handle(RunActionRq(route=route, consumed_route=base))
    found = []

    def walk(node):
        if isinstance(node, dict):
            if node.get("type") == "ServerSide" and node.get("serverSideType"):
                found.append(node["serverSideType"])
            for v in node.values():
                walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(page.model_dump(by_alias=True, mode="json"))
    assert found, "the page names no class"
    return found[-1]


def ask(route, base, field, *roles, named=None, **state):
    return handler(*roles).handle(RunActionRq(
        route=route, consumed_route=base, action_id="__restfetch__", server_side_type=named or named_by_the_page(route, base),
        component_state={"id": "7", **state}, parameters={"_sourceKind": "options", "_sourceId": field},
    )).app_data["_restfetch"]


ANSWER = [{"value": "ES", "label": "Spain"}]


@pytest.mark.parametrize("route", ["/sheets/7/edit", "/sheets/new", "/sheets/7", "/sheets"])
def test_the_select_of_a_records_form_gets_its_options(route, called):
    assert ask(route, "/sheets", "country") == ANSWER
    assert len(called) == 1


def test_a_source_that_says_the_record_is_asked_for_that_record(called):
    assert ask("/sheets/7/edit", "/sheets", "room") == ANSWER
    assert called == [UP + "/rooms/7"]


@pytest.mark.parametrize("route, state, owner", [
    ("/sheets/7/edit", {}, "eve"),
    ("/sheets/7/edit", {"owner": "mallory"}, "eve"),
    ("/sheets", {"owner": "mallory"}, "eve"),  # in a drawer over the list
    ("/sheets/new", {"id": "", "owner": "mallory"}, "nobody"),
    ("/sheets", {"id": "", "owner": "mallory"}, "nobody"),
])
def test_what_the_user_cannot_change_is_the_records_to_say(route, state, owner, called):
    assert ask(route, "/sheets", "mate", **state) == ANSWER
    assert called == [f"{UP}/mates/{owner}"]


def test_records_not_everybody_may_open_and_new_ones_they_may_make(called, tmp_path, monkeypatch):
    (tmp_path / "routes.yaml").write_text("type: Routes\nroutes:\n  - {route: 'sheets/:id', access: {roles: [boss]}}\n", encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    with pytest.raises(MateuForbiddenException):
        ask("/sheets", "/sheets", "mate")
    assert called == []
    assert ask("/sheets", "/sheets", "mate", "boss") == ANSWER
    assert ask("/sheets", "/sheets", "mate", id="") == ANSWER
    assert called == [f"{UP}/mates/eve", f"{UP}/mates/nobody"]


def test_a_field_a_file_of_the_record_hides(called, tmp_path, monkeypatch):
    (tmp_path / "routes.yaml").write_text(
        f"type: Routes\nroutes:\n  - {{route: sheet-card, layout: sheet-card.yaml, viewModel: {type_name(Sheet)}}}\n", encoding="utf-8")
    (tmp_path / "sheet-card.yaml").write_text("layout:\n  type: VerticalLayout\n  content:\n    - {type: FormField, id: name, label: Name, dataType: string}\n    - {type: FormField, id: country, label: Country, dataType: string, eyesOnly: boss}\n", encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    with pytest.raises(MateuForbiddenException):
        ask("/sheets/7/edit", "/sheets", "country")
    assert called == []
    assert ask("/sheets/7/edit", "/sheets", "country", "boss") == ANSWER


@pytest.mark.parametrize("route", ["/_subresource/Holder/sheets", "/_subresource/Holder/sheets/7/edit"])
def test_a_list_inside_a_page_too(route, called):
    assert ask(route, "/holder", "room", named=type_name(Open)) == ANSWER
    assert called == [UP + "/rooms/7"]


@pytest.mark.parametrize("cls, base, field", [
    (Open, "/sheets", "grade"),  # the role is the field's
    (Closed, "/closed", "country"),  # the list's
    (Records, "/records", "country"),  # the record's class's
])
def test_without_the_role_nobody_asks_the_source(cls, base, field, called):
    at = base + "/7/edit"
    assert ask(at, base, field, "boss", named=type_name(cls)) == ANSWER
    called.clear()
    with pytest.raises(MateuForbiddenException):
        ask(at, base, field, "staff", named=type_name(cls))
    assert called == []


def test_what_the_record_does_not_declare_is_still_nothing(called):
    assert ask("/sheets/7/edit", "/sheets", "name") == {}
    assert ask("/sheets/7/edit", "/sheets", "nothing") == {}
    with pytest.raises(MateuForbiddenException):  # the browser's to call
        ask("/sheets/7/edit", "/sheets", "direct")
    assert called == []
