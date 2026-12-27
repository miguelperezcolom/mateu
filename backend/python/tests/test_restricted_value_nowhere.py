"""A value the caller may not read is in no answer, wherever the object that holds it is drawn. One restricted
field of each kind, each with a value of its own: none of them may be anywhere in the raw answer (Java's
RestrictedValueNowhereSyncTest)."""

from __future__ import annotations

import base64
import json
import re
import sys
from datetime import date
from decimal import Decimal
from enum import Enum
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.titles import record_title, titled_by_data
from mateu_ui.uidl.markers import Avatar as PageAvatar, Footer as PageFooter, Header as PageHeader
from mateu_ui.uidl import (
    Aside, AutoEditableView, ComponentTreeSupplier, Crud, Dashboard, EyesOnly, Foldout, HeaderBadge,
    Identity, ItemOverview, Lookup, Step, Subresource, Wizard, LookupLabelSupplier, Message, Panel,
    Timestamp, UserFacingException, Welcome, button, components as fluent, edit_in_drawer, kpi,
    list_toolbar_button, ui,
)

RESTRICTED = re.compile(r"HUSH-[a-z-]+|77700\d|2077-07-0\d")
BOSS = EyesOnly(roles=["boss"])


class Level(Enum):
    LOW = "LOW"
    HUSH = "HUSH-enum"


class Inner:
    note: str = "OPEN-INNER"
    inner_secret: Annotated[str, BOSS] = "HUSH-inner"
    inner_lookup: Annotated[str, Lookup(), BOSS] = "HUSH-inner-lookup"


class WholeInner:
    note: str = "HUSH-whole-inner"


class Line:
    note: str = "OPEN-LINE"
    line_secret: Annotated[str, BOSS] = "HUSH-line"


class WholeLine:
    note: str = "HUSH-whole-line"


class Everything(LookupLabelSupplier):
    """One restricted field of each kind."""

    id: str = "1"
    name: str = "OPEN-NAME"
    ref: Annotated[str, Lookup()] = "OPEN-REF"
    text: Annotated[str, BOSS] = "HUSH-text"
    number: Annotated[int, BOSS] = 777001
    decimal: Annotated[Decimal, BOSS] = Decimal("777002")
    day: Annotated[date, BOSS] = date(2077, 7, 1)
    level: Annotated[Level, BOSS] = Level.HUSH
    tags: Annotated[list[str], BOSS] = ["HUSH-tag"]
    map: Annotated[dict[str, str], BOSS] = {"k": "HUSH-map"}
    inner: Annotated[WholeInner, BOSS] = WholeInner()
    lines: Annotated[list[WholeLine], BOSS] = [WholeLine()]
    lookup: Annotated[str, Lookup(), BOSS] = "HUSH-lookup"
    lookups: Annotated[list[str], Lookup(), BOSS] = ["HUSH-lookups"]
    figure: Annotated[str, kpi("Figure"), BOSS] = "HUSH-kpi"
    badge: Annotated[str, HeaderBadge(), BOSS] = "HUSH-badge"
    at: Annotated[str, Timestamp("At"), BOSS] = "HUSH-timestamp"
    component: Annotated[fluent.Component, BOSS] = fluent.Text(text="HUSH-component")
    aside: Annotated[fluent.Component, Aside(), BOSS] = fluent.Text(text="HUSH-aside")
    header: Annotated[fluent.Component, PageHeader(), BOSS] = fluent.Text(text="HUSH-header")
    footer: Annotated[fluent.Component, PageFooter(), BOSS] = fluent.Text(text="HUSH-footer")
    avatar: Annotated[fluent.Component, PageAvatar(), BOSS] = fluent.Avatar(name="HUSH-avatar")
    open: Inner = Inner()
    open_lines: list[Line] = [Line()]

    def __str__(self) -> str:
        return self.name

    def label(self, field_name, id):
        return f"LABEL-{id}"


@ui("rv-page")
class Page(Everything):
    @button()
    def again(self) -> object:
        return self

    @button()
    def nothing(self) -> None:
        pass

    @button()
    def message(self) -> object:
        return Message("done")

    @button()
    def dialog(self) -> object:
        return fluent.Dialog(content=fluent.EmbeddedView(Everything()))

    @button()
    def drawer(self) -> object:
        return fluent.Drawer(content=fluent.EmbeddedView(Everything()))

    @button()
    def several(self) -> object:
        return [Message("done"), self]


@ui("rv-tree")
class Tree(ComponentTreeSupplier):
    secret: Annotated[str, BOSS] = "HUSH-text"

    def component(self):
        return fluent.VerticalLayout(content=[fluent.EmbeddedView(Everything())])


@ui("rv-blocks")
class Blocks:
    one: fluent.Component = fluent.EmbeddedView(Everything())
    two: Annotated[fluent.Component, BOSS] = fluent.Text(text="HUSH-block")


CARD = fluent.MetricCard(title="HUSH-card", value="777004")
OPEN_CARD = fluent.MetricCard(title="OPEN-CARD", value="1")


@ui("rv-dashboard")
class Board(Dashboard):
    open: fluent.MetricCard = OPEN_CARD
    card: Annotated[fluent.MetricCard, BOSS] = CARD
    tile: Annotated[fluent.Component, Panel(title="HUSH-panel"), BOSS] = fluent.Text(text="HUSH-tile")


@ui("rv-welcome")
class Hello(Welcome):
    open: Annotated[fluent.Component, Panel(title="OPEN-PANEL")] = fluent.Text(text="OPEN-TILE")
    tile: Annotated[fluent.Component, Panel(title="HUSH-panel"), BOSS] = fluent.Text(text="HUSH-tile")


@ui("rv-item")
class Item(ItemOverview):
    key: Annotated[fluent.Component, BOSS] = fluent.Text(text="HUSH-key")
    open: Annotated[fluent.Component, Panel(title="OPEN-PANEL")] = fluent.Text(text="OPEN-TILE")
    tile: Annotated[fluent.Component, Panel(title="HUSH-panel"), BOSS] = fluent.Text(text="HUSH-tile")


@ui("rv-panels")
class Panels(Foldout):
    overview: fluent.Component = fluent.Text(text="OPEN-OVERVIEW")
    tile: Annotated[fluent.Component, Panel(title="HUSH-panel"), BOSS] = fluent.Text(text="HUSH-tile")


@ui("rv-editable")
class Editable(AutoEditableView[Everything]):
    own: Annotated[str, BOSS] = "HUSH-own"

    def load(self):
        return Everything()

    def persist(self, entity):
        pass


class _Records(Crud[Everything]):
    own: Annotated[str, BOSS] = "HUSH-own"

    def csv_exportable(self) -> bool:
        return True

    def fetch(self, search):
        return [Everything()]

    def get(self, id):
        return Everything()

    def save(self, entity):
        if entity.name == "fail":
            raise UserFacingException("not saved")

    def delete(self, id):
        pass


@ui("rv-crud")
class Records(_Records):
    pass


@ui("rv-drawer")
@edit_in_drawer
class InDrawer(_Records):
    pass


@ui("rv-held")
class Held(_Records):
    """A list a page holds is about what the page says: here, something its reader may not read."""

    scope: str = "OPEN-SCOPE"
    own: Annotated[str, BOSS] = ""
    asked: str = ""

    def fetch(self, search):
        ASKED.append(f"{self.scope}/{self.own}")
        return super().fetch(search)

    @list_toolbar_button
    def again(self):
        ASKED.append(f"{self.scope}/{self.own}")
        return self

    @list_toolbar_button
    def broken(self):
        ASKED.append(f"{self.scope}/{self.own}")
        raise RuntimeError("it broke")


ASKED: list[str] = []


def _held() -> Held:
    held = Held()
    held.own = "HUSH-own"
    return held


@ui("rv-holder")
class Holder:
    name: str = "OPEN-NAME"
    list: Held

    def __init__(self):
        self.list = _held()


class _Plain(Crud[Everything]):
    def fetch(self, search):
        return [Everything()]

    def get(self, id):
        return Everything()

    def save(self, entity):
        if entity.name == "fail":
            raise UserFacingException("not saved")

    def delete(self, id):
        pass


@ui("rv-under")
class Under(_Plain):
    """Its own field is anybody's; what the page takes it from is not."""

    scope: str = "OPEN-SCOPE"
    about: str = ""

    def fetch(self, search):
        ASKED.append(f"{self.scope}/{self.about}")
        return super().fetch(search)

    @list_toolbar_button
    def again(self):
        ASKED.append(f"{self.scope}/{self.about}")
        return self

    @list_toolbar_button
    def broken(self):
        ASKED.append(f"{self.scope}/{self.about}")
        raise RuntimeError("it broke")


@ui("rv-over")
class Over:
    name: str = "OPEN-NAME"
    own: Annotated[str, BOSS] = "HUSH-own"
    list: Annotated[Under, Subresource(context=("about=own",))] = None


@ui("rv-built")
class Built(ComponentTreeSupplier):
    def component(self):
        return fluent.VerticalLayout(content=[fluent.EmbeddedView(_held())])


@ui("rv-wizard")
class Steps(Wizard):
    email: Annotated[str, Step(1)] = "OPEN-EMAIL"
    own: Annotated[str, Step(1), BOSS] = "HUSH-own"
    plan: Annotated[str, Step(2)] = ""
    next: Annotated[str, Step(2), Lookup(), BOSS] = "HUSH-lookup"

    def complete(self):
        return Message("done")


VIEWS = (Holder, Held, Under, Over, Built, Steps, Page, Tree, Blocks, Board, Hello, Item, Panels, Editable, Records, InDrawer)


HANDLERS: dict[str, SyncHandler] = {}


def _handler(role: str) -> SyncHandler:
    if role not in HANDLERS:  # one per caller: a seal opens where it was made
        registry = MateuRegistry(sys.modules[__name__])
        for cls in VIEWS:
            registry._register(cls)
        HANDLERS[role] = SyncHandler(registry, identity_provider=lambda: Identity(name="ann", roles=(role,)))
    return HANDLERS[role]


def _call(route: str, action: str, role: str) -> str:
    handler = _handler(role)
    state = {"id": "1", "name": "fail" if action.startswith("fail:") else "OPEN-NAME"}
    return handler.handle(RunActionRq(
        route=route, action_id=action.removeprefix("fail:"), component_state=state,
        parameters={"id": "1", "_clickedRow": {"id": "1", "name": "OPEN-NAME"}},
    )).model_dump_json(by_alias=True)


def _restricted_in(text: str, where: str = "", depth: int = 0) -> set[str]:
    """What of the restricted values an answer carries, in the open or inside a file or a token."""
    # a random id may hold any digits, and so may the hash of a structure that has one
    text = re.sub(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])", "", text)
    found = {where + v for v in RESTRICTED.findall(text)}
    for encoded in re.findall(r"[A-Za-z0-9+/_-]{12,}={0,2}", text) if depth < 4 else ():
        plain = encoded.rstrip("=").replace("-", "+").replace("_", "/")
        try:
            decoded = base64.b64decode(plain + "=" * (-len(plain) % 4)).decode("utf-8", "replace")
        except ValueError:
            continue
        found |= _restricted_in(decoded, "encoded:", depth + 1)
    return found


CALLS = [
    ("rv-holder", ""), ("rv-built", ""), ("rv-wizard", ""), ("rv-wizard", "wizard-next"),
    ("rv-page", ""), ("rv-page", "again"), ("rv-page", "nothing"), ("rv-page", "message"), ("rv-page", "dialog"),
    ("rv-page", "drawer"), ("rv-page", "several"), ("rv-tree", ""), ("rv-blocks", ""), ("rv-dashboard", ""),
    ("rv-welcome", ""), ("rv-item", ""), ("rv-panels", ""), ("rv-editable", ""), ("rv-editable", "edit"),
    ("rv-editable", "save"), ("rv-crud", ""), ("rv-crud", "search"), ("rv-crud", "export-csv"), ("rv-crud/1", ""),
    ("rv-crud/1/edit", ""), ("rv-crud/new", ""), ("rv-crud/1/edit", "save"), ("rv-crud/1/edit", "fail:save"),
    ("rv-crud/new", "create"), ("rv-crud", "delete"), ("rv-drawer", "new"), ("rv-drawer", "view"),
    ("rv-drawer", "edit"), ("rv-drawer", "save"), ("rv-drawer", "fail:save"),
]


@pytest.mark.parametrize(("route", "action"), CALLS)
def test_no_answer_carries_a_value_the_caller_may_not_read(route, action):
    try:
        answer = _call(route, action, "clerk")
    except UserFacingException as e:
        answer = str(e)
    assert "Something went wrong" not in answer
    assert _restricted_in(answer) == set(), "\n".join(
        answer[max(0, m.start() - 110):m.end() + 10] for m in RESTRICTED.finditer(answer)
    )


def test_who_may_read_them_gets_them():
    """The test above says something only if the values are there for who may read them."""
    assert _restricted_in(_call("rv-page", "", "boss")) >= {
        "HUSH-text", "777001", "777002", "2077-07-01", "HUSH-tag", "HUSH-whole-inner", "HUSH-whole-line",
        "HUSH-lookup", "HUSH-lookups", "HUSH-kpi", "HUSH-badge", "HUSH-timestamp", "HUSH-component",
        "HUSH-aside", "HUSH-header", "HUSH-footer", "HUSH-avatar", "HUSH-inner", "HUSH-inner-lookup", "HUSH-line",
    }
    for route in ("rv-tree", "rv-blocks", "rv-dashboard", "rv-welcome", "rv-item", "rv-panels", "rv-editable", "rv-crud/1/edit"):
        assert _restricted_in(_call(route, "", "boss")), route
    assert "HUSH-text" in _restricted_in(_call("rv-crud", "search", "boss"))
    assert "encoded:HUSH-text" in _restricted_in(_call("rv-crud", "export-csv", "boss"))
    assert "HUSH-text" in _restricted_in(_call("rv-drawer", "edit", "boss"))


class Unresolvable:
    """An annotation whose type is not there at run time (imported for the type checker only)."""

    name: str = "OPEN-NAME"
    text: Annotated[str, BOSS] = "HUSH-text"
    missing: NotImported | None = None  # noqa: F821
    typed: Annotated[NotImported | None, BOSS] = "HUSH-typed"  # noqa: F821
    listed: Annotated[NotImported[int], BOSS] = "HUSH-listed"  # noqa: F821


@ui("rv-unresolvable")
class UnresolvablePage(Unresolvable):
    pass


VIEWS = (*VIEWS, UnresolvablePage)


def test_a_type_that_does_not_resolve_opens_no_field():
    answer = _call("rv-unresolvable", "", "clerk")
    assert "OPEN-NAME" in answer
    assert _restricted_in(answer) == set()
    assert _restricted_in(_call("rv-unresolvable", "", "boss")) >= {"HUSH-text", "HUSH-typed"}


def _served(component: dict | list, type_: str):
    """The component of a view in an answer, wherever it is drawn."""
    if isinstance(component, dict) and str(component.get("serverSideType", "")).endswith(type_) and component.get("initialData"):
        return component
    for v in component.values() if isinstance(component, dict) else component if isinstance(component, list) else ():
        if found := _served(v, type_):
            return found
    return None


def _places_in(answer: str) -> list[str]:
    """Where they are, for whoever reads a failure."""

    def walk(node, at=""):
        if isinstance(node, str):
            return [f"{at} = {node[:60]}"] if _restricted_in(node) else []
        items = node.items() if isinstance(node, dict) else enumerate(node) if isinstance(node, list) else ()
        return [found for k, v in items for found in walk(v, f"{at}/{k}")]

    return walk(json.loads(answer)) if answer.startswith("{") else [answer]


@pytest.mark.parametrize("role", ["clerk", "boss"])
@pytest.mark.parametrize("page", ["rv-holder", "rv-built", "rv-over"])
@pytest.mark.parametrize("action", ["", "new", "view", "fail:create", "fail:save", "search", "action-on-row-again", "action-on-row-broken"])
def test_a_list_a_page_holds_is_still_about_what_the_page_said(page, role, action, caplog):
    """Its next request is rebuilt from what its page sent."""
    if role == "clerk":
        pytest.importorskip("cryptography")
    drawn = _call(page, "", role)
    if role == "clerk":
        assert _restricted_in(drawn) == set()
    island = _served(json.loads(drawn), ".Under" if page == "rv-over" else ".Held")
    ASKED.clear()
    own_route = "rv-under" if page == "rv-over" else "rv-held"
    route = island["route"] if "_embedded" in island["route"] or "?" in island["route"] else own_route
    caplog.set_level("DEBUG")
    try:
        answer = _handler(role).handle(RunActionRq(
            route=route, consumed_route=route, server_side_type=island["serverSideType"], action_id=action.replace("fail:", ""),
            component_state=island["initialData"] | ({"_islandRoute": "/new" if "create" in action else "/1/edit", "name": "fail", "id": "1"} if "fail:" in action else {}),
            parameters={"crud_selected_items": [{"id": "1", "name": "OPEN-NAME"}], "_clickedRow": {"id": "1", "name": "OPEN-NAME"}, "id": "1"},
        )).model_dump_json(by_alias=True)
    except (RuntimeError, UserFacingException) as e:
        answer = str(e)
    if action == "search" or "row" in action:
        assert ASKED[-1:] == ["OPEN-SCOPE/HUSH-own"], answer
    if role == "clerk":
        assert _restricted_in(answer) | _restricted_in(caplog.text) == set(), _places_in(answer)
    # and what it answered is enough for the request after it
    if again := answer.startswith("{") and _served(json.loads(answer), island["serverSideType"]):
        ASKED.clear()
        _handler(role).handle(RunActionRq(
            route=own_route, server_side_type=island["serverSideType"], action_id="search", component_state=again["initialData"],
        ))
        assert ASKED[-1:] == ["OPEN-SCOPE/HUSH-own"]


def test_without_the_library_the_list_is_refused_and_the_page_is_not(monkeypatch):
    """What its reader may not see would only travel encrypted: the list cannot say what it is about."""
    monkeypatch.setitem(sys.modules, "cryptography.hazmat.primitives.ciphers.aead", None)
    for page, type_ in (("rv-holder", ".Held"), ("rv-over", ".Under")):
        drawn = _call(page, "", "clerk")
        assert "OPEN-NAME" in drawn and _restricted_in(drawn) == set()
        island = _served(json.loads(drawn), type_)
        ASKED.clear()
        with pytest.raises(MateuForbiddenException):
            _handler("clerk").handle(RunActionRq(
                route=island["route"], consumed_route=island["route"], server_side_type=island["serverSideType"],
                action_id="search", component_state=island["initialData"],
            ))
        assert ASKED == []


class Dumped:
    """Its ``__repr__`` is one a library writes into the class (``attrs``): every field in it."""

    id: str = "1"
    text: Annotated[str, BOSS] = "HUSH-text"

    def __repr__(self) -> str:
        return f"Dumped(id={self.id!r}, text={self.text!r})"


def test_a_generated_repr_titles_nothing():
    assert record_title(Dumped, Dumped()) == "Dumped"
    assert titled_by_data(Dumped, Dumped()) is False
