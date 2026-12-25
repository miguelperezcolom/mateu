"""A request that names a class to open it is judged as one that runs something on it, and before anything of it is
created or read. Java, .NET and TypeScript have the same test (OpeningAPart)."""

import json
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.uidl import (
    AdaptedView, ComponentAdapter, Identity, Listing, Navigable, PostHydrationHandler, Subresource, button, eyes_only, ui,
)

TABLE = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/who-sees-what/opening.json").read_text(encoding="utf-8"))["python"]
READS: list[str] = []


class Loads(PostHydrationHandler):
    """Loads by the id the request says."""

    id: str = ""
    told: str = ""

    def on_hydrated(self):
        READS.append(self.id)
        self.told = f"TOLD-{self.id}"

    @button
    def ring(self):
        pass


# no route and no adapter of their own: the server knows them only by what holds them
class OfTheDetail(Loads): pass
class OfThePage(Loads): pass


@eyes_only(roles=["boss"])
class OfThePageForTheBoss(Loads): pass


class Registered(Loads): pass


class InnerRow(Loads): pass


class Inner(Listing[InnerRow], Navigable[InnerRow, str]):
    def search(self, request, http=None):
        READS.append("rows")
        return [InnerRow()]

    def view(self, id, http=None):
        READS.append(id)
        return InnerRow()


class Detail(Loads):
    lazy: OfTheDetail = None
    inner: Annotated[Inner, Subresource()] = None


class Row(Loads): pass


class Lists(Listing[Row], Navigable[Detail, str]):
    def search(self, request, http=None):
        return [Row()]

    def view(self, id, http=None):
        return Detail()


@ui("/opening")
class Open(Lists): pass


@ui("/opening")
@eyes_only(roles=["boss"])
class ByRole(Lists): pass


@ui("/opening-page")
class Page:
    lazy: OfThePage = None
    own: OfThePageForTheBoss = None
    registered: Registered = None


class RegisteredAdapter(ComponentAdapter[Registered]):
    def type(self):
        return Registered

    def adapt(self, form):
        return AdaptedView(components=[], state={"told": form.told}, actions=["ring"])

    def deserialize(self, state):
        form = Registered()
        form.id = state.get("id", "")
        form.on_hydrated()
        return form


@eyes_only(roles=["boss"])
class ListForTheBoss(Inner): pass


class Holds:
    form: OfThePageForTheBoss = None
    list: Annotated[ListForTheBoss, Subresource()] = None


@ui("/opening-by-address")
class ByAddress(Holds): pass


@ui("/opening-by-role")
@eyes_only(roles=["boss"])
class ByItsRole(Holds): pass


@ui("/opening-anyone")
class Anyone:
    name: str = ""


FILE = """
layout:
  type: VerticalLayout
  content:
    - {type: FormField, id: lazy, dataType: string%s}
"""
KEPT = ", eyesOnly: {roles: [boss]}"
OF_THE_DETAIL = {OfTheDetail: "/_level/Detail/lazy", Inner: "/_subresource/Detail/inner"}
OF_THE_PAGE = {OfThePage: "/_level/Page/lazy"}


def opened(tmp_path, monkeypatch, role: str, list_type: type, closed: str | None, parts: dict, file: str | None = None) -> dict:
    routes = [f"  - {{route: '{at}', access: {{roles: [boss]}}}}" for at in ("opening-none", closed) if at]
    if file is not None:
        (tmp_path / "holder.yaml").write_text(file, encoding="utf-8")
        routes.append(f"  - {{route: 'opening-bound', layout: holder.yaml, viewModel: '{type_name(Page)}'}}")
    (tmp_path / "routes.yaml").write_text("type: Routes\nroutes:\n" + "\n".join(routes) + "\n", encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    handler = SyncHandler(MateuRegistry(list_type, Detail, Page, RegisteredAdapter, Anyone), identity_provider=lambda: Identity(name=role, roles=(role,)))
    out = {}
    for part, at in parts.items():
        for action in ("", None):
            for state in ({"id": "7"}, {}):
                READS.clear()
                try:
                    handler.handle(RunActionRq(
                        route=at, consumed_route="_empty", server_side_type=type_name(part), action_id=action,
                        initiator_component_id="x", component_state=state, parameters={}))
                    out[f"{part.__name__} {action} {state}"] = True
                except MateuForbiddenException:
                    out[f"{part.__name__} {action} {state}"] = False
                    assert READS == []
                else:
                    assert READS or issubclass(part, Listing)
    return out


@pytest.mark.parametrize("closed", ["nothing", "role", "opening", "opening/:id"])
def test_what_only_a_list_holds_goes_with_it(closed, tmp_path, monkeypatch):
    list_type = ByRole if closed == "role" else Open
    at = closed if closed.startswith("opening") else None
    assert set(opened(tmp_path, monkeypatch, "boss", list_type, at, OF_THE_DETAIL).values()) == {True}
    assert set(opened(tmp_path, monkeypatch, "staff", list_type, at, OF_THE_DETAIL).values()) == {closed == "nothing"}


@pytest.mark.parametrize("way, closed, parts", [
    ("held by an open page", None, OF_THE_PAGE),
    ("held by a closed page", "opening-page", OF_THE_PAGE),
    ("held by a closed page, and registered", "opening-page", {Registered: "/7"}),
    ("held by a closed page, with a role of its own", "opening-page", {OfThePageForTheBoss: "/_level/Page/own"}),
])
def test_what_a_page_holds(way, closed, parts, tmp_path, monkeypatch):
    assert set(opened(tmp_path, monkeypatch, "boss", Open, closed, parts).values()) == {True}
    assert set(opened(tmp_path, monkeypatch, "staff", Open, closed, parts).values()) == {TABLE[way] == "the same"}


@pytest.mark.parametrize("kept", [True, False])
def test_what_the_file_of_a_page_keeps_from_somebody_is_not_shown_to_them(kept, tmp_path, monkeypatch):
    file = FILE % (KEPT if kept else "")
    assert set(opened(tmp_path, monkeypatch, "boss", Open, None, OF_THE_PAGE, file).values()) == {True}
    assert set(opened(tmp_path, monkeypatch, "staff", Open, None, OF_THE_PAGE, file).values()) == {not kept}


@pytest.mark.parametrize("page", [ByAddress, ByItsRole])
def test_a_role_on_the_class_closes_what_a_closed_page_holds(page, tmp_path, monkeypatch):
    (tmp_path / "routes.yaml").write_text(
        "type: Routes\nroutes:\n  - {route: 'opening-by-address', access: {roles: [boss]}}\n", encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    caller = ["boss"]
    handler = SyncHandler(MateuRegistry(page, ListForTheBoss, Anyone), identity_provider=lambda: Identity(name=caller[0], roles=(caller[0],)))
    name = page.__name__
    ways = [(part, at, action, state)
            for part, own in ((OfThePageForTheBoss, f"/_level/{name}/form"), (ListForTheBoss, f"/_subresource/{name}/list"))
            for at in (own, "", "/7", f"/opening-by-{'address' if page is ByAddress else 'role'}")
            for action in ("", None, "ring", "search") for state in ({"id": "7"}, {})]

    def ask(who, part, at, action, state):
        caller[0] = who
        READS.clear()
        try:
            answer = handler.handle(RunActionRq(
                route=at, consumed_route="_empty", server_side_type=type_name(part), action_id=action,
                initiator_component_id="x", component_state=state, parameters={}))
        except MateuForbiddenException:
            return "refused", list(READS)
        # away from its page the server does not know the class
        return "unknown" if not answer.fragments and "Route not found" in answer.messages[0].text else "answers", list(READS)

    # the role holder reads both, where the page has them
    assert ask("boss", *ways[0])[1] and ask("boss", *next(w for w in ways if w[0] is ListForTheBoss and w[2] == "search"))[1]
    assert len(ways) == 64
    given = [ask("staff", *way) for way in ways]
    assert (given.count(("refused", [])), given.count(("unknown", []))) == (32, 32)
