"""The Python half of ``conformance/lists-in-tabs/page-kinds.json``: the parent of an embedded list comes
from the page's address for EVERY kind of page. The kinds are read off the dispatcher's own source, so a
new one fails here until it is covered; and nothing but ``page_scope`` may bind a request to a page."""

from __future__ import annotations

import ast
import inspect
import itertools
import json
from pathlib import Path
from typing import Annotated

import pytest

import mateu_ui.uidl as uidl
from mateu_ui.core import page_scope, progress
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.request_context import MateuRequest, bound_request
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import (
    CollectionDetail, ComponentTreeSupplier, Crud, EditableView, GeneralOverview, MasterDetailView, ReadOnly,
    Step, Subresource, Wizard, button, ui, view_toolbar_button,
)
from mateu_ui.uidl.progress import LongTask
from mateu_ui.uidl.suppliers import PostHydrationHandler
from mateu_ui.uidl.components import Dialog, Drawer, EmbeddedView, VerticalLayout

CASES = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/page-kinds.json").read_text(encoding="utf-8")
)
SPEC = CASES["kinds"]
CORE = Path(page_scope.__file__).resolve().parent
STORE: list[str | None] = []


class Row:
    id: str = "r1"
    name: str = "row"


@ui("/kinds/rows")
class Rows(Crud[Row]):
    parent_id: str | None = None

    def fetch(self, search):
        STORE.append(self.parent_id)
        return [Row()]

    def get(self, id):
        STORE.append(self.parent_id)
        return Row()


@ui("/kinds/built-rows")
class BuiltRows(Rows):
    pass


#: a crud with no other home than its address
class OwnRows(Rows):
    __mateu_ui__ = None


Fed = Annotated[Rows, Subresource(context=("parentId",))]
Said = Annotated[str | None, ReadOnly()]


class Plain:
    parent_id: Said = None
    rows: Fed = None  # type: ignore[assignment]


def _about(cls, parent):
    made = cls()
    made.parent_id = parent
    return made


class Section:
    parent_id: Annotated[str, ReadOnly()] = "A"
    rows: Fed = None  # type: ignore[assignment]


class SectionPage:
    title: str = "section"
    section: Section = Section()


class WizardPage(Wizard):
    parent_id: Annotated[str | None, ReadOnly(), Step(1)] = None
    rows: Annotated[Rows, Subresource(context=("parentId",)), Step(1)] = None  # type: ignore[assignment]


class LaterStep(Wizard):
    parent_id: Annotated[str | None, ReadOnly(), Step(1)] = None
    note: Annotated[str | None, Step(1)] = None
    rows: Annotated[Rows, Subresource(context=("parentId",)), Step(2)] = None  # type: ignore[assignment]
    more: Annotated[str | None, Step(3)] = None


class MasterDetail(MasterDetailView):
    parent_id: Said = None
    rows: Fed = None  # type: ignore[assignment]


@ui("/kinds/master-detail-home")
class MasterDetailHome(MasterDetailView):
    parent_id: Annotated[str, ReadOnly()] = "A"
    rows: Fed = None  # type: ignore[assignment]


@ui("/kinds/editable-view")
class Editable(EditableView[Plain, Plain]):
    parent_id: Annotated[str, ReadOnly()] = "A"

    def view(self):
        return _about(Plain, self.parent_id)

    def editor(self):
        return self.view()

    def save(self, editor):
        pass


class Overview(GeneralOverview):
    parent_id: Said = None

    def switcher_options(self):
        return []

    def load(self, record_id):
        return Row()

    def overview(self, row):
        return self.empty_overview()

    def empty_overview(self):
        return VerticalLayout(content=(EmbeddedView(_about(Plain, self.parent_id)),))


class Collection(CollectionDetail):
    parent_id: Said = None

    def rows(self, search):
        return [Row()]

    def id_of(self, row):
        return row.id

    def title_of(self, row):
        return row.name

    def detail(self, row):
        return self.empty_detail()

    def empty_detail(self):
        return VerticalLayout(content=(EmbeddedView(_about(Plain, self.parent_id)),))


class Tree(ComponentTreeSupplier):
    parent_id: str | None = None

    def component(self):
        return VerticalLayout(content=(EmbeddedView(_about(Plain, self.parent_id)),))


class TreeList(ComponentTreeSupplier):
    parent_id: str | None = None

    def component(self):
        return VerticalLayout(content=(EmbeddedView(_about(BuiltRows, self.parent_id)),))


class Record:
    id: str = "1"
    parent_id: str = "A"
    rows: Fed = None  # type: ignore[assignment]


@ui("/kinds/records")
class Records(Crud[Record]):
    def fetch(self, search):
        return [Record()]

    def get(self, id):
        return Record()

    @view_toolbar_button
    def touch(self, record: Record):
        return None


class Opening:
    parent_id: str | None = None

    @button
    def drawer(self):
        return Drawer(header_title="d", content=EmbeddedView(_about(Plain, self.parent_id)))

    @button
    def dialog(self):
        return Dialog(header_title="d", content=EmbeddedView(_about(Plain, self.parent_id)))


class RenamedPath(PostHydrationHandler):
    ref: str | None = None
    rows: BuiltRows = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.rows = _about(BuiltRows, self.ref)


class SectionPath(PostHydrationHandler):
    parent_id: str | None = None
    section: Plain = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.section = _about(Plain, self.parent_id)


class Renamed(PostHydrationHandler):
    ref: Said = None
    rows: BuiltRows = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.ref = self.ref or "A"
        self.rows = _about(BuiltRows, self.ref)


class RenamedTree(ComponentTreeSupplier, PostHydrationHandler):
    ref: Said = None

    def on_hydrated(self):
        self.ref = self.ref or "A"

    def component(self):
        return VerticalLayout(content=(EmbeddedView(_about(BuiltRows, self.ref)),))


class RenamedAction(PostHydrationHandler):
    ref: Said = None

    def on_hydrated(self):
        self.ref = self.ref or "A"

    @button
    def open(self):
        return Dialog(header_title="d", content=EmbeddedView(_about(Plain, self.ref)))


class Converted:
    num: int | None = None

    @button
    def open(self):
        return Dialog(header_title="d", content=EmbeddedView(_about(Plain, str(self.num))))


class Streaming:
    parent_id: str | None = None

    @button
    def run(self):
        return LongTask.create("t").run(
            lambda progress: iter([Dialog(header_title="d", content=EmbeddedView(_about(Plain, self.parent_id)))])
        )


#: kind → (its page, the action to ask for, the list drawn), and the framework's base class it is
KINDS: dict[str, tuple[type, str, type]] = {
    "plain": (Plain, "", Rows),
    "section": (SectionPage, "", Rows),
    "wizard": (WizardPage, "", Rows),
    "wizard-next": (LaterStep, "next", Rows),
    "master-detail": (MasterDetail, "", Rows),
    "master-detail-home": (MasterDetailHome, "", Rows),
    "editable-view": (Editable, "", Rows),
    "overview": (Overview, "", Rows),
    "collection-detail": (Collection, "", Rows),
    "tree": (Tree, "", Rows),
    "tree-list": (TreeList, "", BuiltRows),
    "record": (Records, "", Rows),
    "record-action": (Records, "action-on-view-touch", Rows),
    "own-list": (OwnRows, "search", OwnRows),
    "renamed-path": (RenamedPath, "", BuiltRows),
    "section-path": (SectionPath, "", Rows),
    "renamed": (Renamed, "", BuiltRows),
    "renamed-tree": (RenamedTree, "", BuiltRows),
    "renamed-action": (RenamedAction, "open", Rows),
    "converted": (Converted, "open", Rows),
    "streamed": (Streaming, "run", Rows),
    "drawer": (Opening, "drawer", Rows),
    "dialog": (Opening, "dialog", Rows),
}

#: base classes of a page the dispatcher tells apart → the kind above that stands for it
BASES = {
    "Wizard": "wizard", "MasterDetailView": "master-detail", "EditableView": "editable-view",
    "AutoEditableView": "editable-view", "GeneralOverview": "overview", "CollectionDetail": "collection-detail",
    "ComponentTreeSupplier": "tree", "Crud": "own-list", "Listing": "own-list", "HeroSearch": "own-list",
    "HeroSearchListing": "own-list", "SmartSearchPage": "own-list",
    # trees built by the framework from the page's own fields and methods: bound and checked as `tree`
    "Dashboard": "tree", "Foldout": "tree", "ItemOverview": "tree", "Welcome": "tree", "TodoList": "tree",
    "CalendarPage": "tree", "GanttPage": "tree", "DataManagement": "tree",
}


#: the kinds whose address names another field than `parentId`
PARAMETER = {"renamed-path": "ref", "renamed": "other", "renamed-tree": "other", "renamed-action": "other", "converted": "num"}


class Routes(RouteEntrySupplier):
    def routes(self):
        return [
            RouteEntry(route=f"kinds/{kind}/:{PARAMETER.get(kind, 'parentId')}", view_model=type_name(cls))
            for kind, (cls, _action, _list) in KINDS.items()
            if getattr(cls, "__mateu_ui__", None) is None
        ] + [
            RouteEntry(route="states/changing/:parentId" if cls is Changing else f"states/{cls.__name__}", view_model=type_name(cls))
            for cls in (*STATES.values(), Opened) if cls not in (Opening, NewRecord)
        ]


@pytest.fixture()
def handler():
    STORE.clear()
    pages = dict.fromkeys(cls for cls, _a, _l in KINDS.values())
    return SyncHandler(MateuRegistry(Rows, BuiltRows, Section, *pages, *STATES.values(), Opened, NewRecordToo, UnsavedToo, Homeless, Routes))


def _send(handler, **rq):
    return json.loads(handler.handle(RunActionRq(**rq)).model_dump_json(by_alias=True))


def _streamed(handler, **rq):
    """What the SSE endpoint streams: the rest of the task is drawn once the request is over."""
    streams: list = []
    token = progress.pending_streams.set(streams)
    try:
        first = _send(handler, **rq)
    finally:
        progress.pending_streams.reset(token)
    return [first, *(json.loads(i.model_dump_json(by_alias=True)) for stream in streams for i in stream)]


def _all(tree, key, value):
    if isinstance(tree, dict):
        return ([tree] if tree.get(key) == value else []) + [x for c in tree.values() for x in _all(c, key, value)]
    return [x for c in tree for x in _all(c, key, value)] if isinstance(tree, list) else []


def _asked(handler, answer, rows):
    """What the list's store is asked for when it searches with what the page gave it."""
    island = next(n for n in _all(answer, "serverSideType", type_name(rows)) if n.get("initialData"))
    STORE.clear()
    _send(
        handler, route=island["route"], consumed_route=island["route"].split("?")[0], server_side_type=type_name(rows),
        action_id="search", component_state=island["initialData"],
    )
    return STORE[-1]


@pytest.mark.parametrize("state", [{}, {"parentId": "B", "section": {"parentId": "B"}, "id": "1", "__step": 1, "ref": "B", "num": "07"}], ids=["honest", "forged"])
@pytest.mark.parametrize("kind", SPEC)
def test_the_list_of_every_kind_of_page_answers_for_the_address(handler, kind, state):
    cls, action, rows = KINDS[kind]
    home = getattr(cls, "__mateu_ui__", None)
    says = "1" if kind == "converted" else "A"  # what the address names: a number there
    route = "/kinds/records/1" if cls is Records else home or f"/kinds/{kind}/{says}"
    rq = dict(
        route=route, consumed_route=route if cls is not Records else "/kinds/records", server_side_type=type_name(cls),
        action_id=action, component_state=state,
    )
    if kind == "own-list":
        _send(handler, **rq)
        assert STORE[-1] == "A"
        return
    answer = _streamed(handler, **rq) if kind == "streamed" else _send(handler, **rq)
    if SPEC[kind].get("forbidden") and state:
        with pytest.raises(MateuForbiddenException):
            _asked(handler, answer, rows)
        assert STORE == []
        return
    assert _asked(handler, answer, rows) == says
    if not action and cls is not Records:
        # and when nobody has said yet what the type is: a fresh link
        assert _asked(handler, _send(handler, **{**rq, "server_side_type": None, "consumed_route": "_empty"}), rows) == says


class Emptied(PostHydrationHandler):
    ref: Said = "A"
    rows: BuiltRows = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.rows = _about(BuiltRows, self.ref)


class SwitchedOff(PostHydrationHandler):
    locked: Annotated[bool, ReadOnly()] = True
    rows: BuiltRows = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.rows = _about(BuiltRows, "A" if self.locked else "B")


class AskedOff(PostHydrationHandler):
    locked: Annotated[bool, ReadOnly()] = False
    rows: BuiltRows = None  # type: ignore[assignment]

    def on_hydrated(self):
        self.rows = _about(BuiltRows, "B" if self.locked else "A")


class Inside:
    ref: Said = "A"


class Around:
    inner: Inside = None  # type: ignore[assignment]

    def __init__(self):
        self.inner = Inside()


class AskedInside(PostHydrationHandler):
    outer: Around = None  # type: ignore[assignment]
    rows: BuiltRows = None  # type: ignore[assignment]

    def __init__(self):
        self.outer = Around()

    def on_hydrated(self):
        self.rows = _about(BuiltRows, self.outer.inner.ref)


@ui("/states/asked-loaded")
class AskedLoaded(MasterDetailView):
    ref: Said = None
    rows: BuiltRows = None  # type: ignore[assignment]

    def load(self):
        self.ref = self.ref or "A"
        self.rows = _about(BuiltRows, self.ref)


class AskedComposed(ComponentTreeSupplier):
    ref: Said = None

    def component(self):
        self.ref = self.ref or "A"
        return VerticalLayout(content=(EmbeddedView(_about(BuiltRows, self.ref)),))


class Derived:
    ref: Said = None
    other: Said = None

    @button
    def derive(self):
        self.other = self.ref
        return self

    @button
    def open(self):
        return Dialog(header_title="d", content=EmbeddedView(_about(Plain, self.other)))


class Changing(PostHydrationHandler):
    parent_id: str | None = None
    updated: Said = None
    lines: Annotated[list[str], ReadOnly()] = []  # noqa: RUF012

    def on_hydrated(self):
        self.updated = str(next(CLOCK))
        self.lines = [self.updated]

    @button
    def open(self):
        return Dialog(header_title="d", content=EmbeddedView(_about(Plain, self.parent_id)))


class Opener:
    @button
    def open(self):
        opened = Opened()
        opened.ref = "A"
        return Dialog(header_title="d", content=EmbeddedView(opened))


class Opened:
    ref: Said = None

    @button
    def open(self):
        return Dialog(header_title="d", content=EmbeddedView(_about(Plain, self.ref)))


class Told:
    ref: Said = None
    note: str = ""


class Flattened:
    section: Told = None  # type: ignore[assignment]

    def __init__(self):
        self.section = Told()

    @button
    def fill(self):
        self.section.ref = "A"
        return self

    @button
    def open(self):
        return Dialog(header_title="d", content=EmbeddedView(_about(Plain, self.section.ref)))


class Unsaved:
    id: str = ""
    rows: Annotated[Rows, Subresource(context=("parentId=id",))] = None  # type: ignore[assignment]


class Homeless(Rows):
    """A list with no route of its own: it answers on ``_subresource/<page>/<field>``."""

    __mateu_ui__ = None


class UnsavedToo:
    id: str = ""
    rows: Annotated[Homeless, Subresource(context=("parentId=id",))] = None  # type: ignore[assignment]


@ui("/states/unsaved-too")
class NewRecordToo(Crud[UnsavedToo]):
    def fetch(self, search):
        return []

    def get(self, id):
        return None


@ui("/states/unsaved")
class NewRecord(Crud[Unsaved]):
    def fetch(self, search):
        return []

    def get(self, id):
        return None


CLOCK = itertools.count(1)
STATES = {"emptied": Emptied, "switched-off": SwitchedOff, "asked-off": AskedOff, "asked-inside": AskedInside, "asked-loaded": AskedLoaded, "asked-composed": AskedComposed, "emptied-path": Opening, "flattened": Flattened, "new-record": NewRecord, "derived": Derived, "changing": Changing, "opened": Opener}


def _page(handler, cls, action="", state=None):
    route = "/states/changing/A" if cls is Changing else f"/states/{cls.__name__}"
    return _send(handler, route=route, consumed_route=route, server_side_type=type_name(cls), action_id=action,
                 component_state=state or {})


def _sent_back(answer, cls):
    """The state a browser holds after ``answer``: what the page was answered with, unchanged."""
    return next(n["initialData"] for n in _all(answer, "serverSideType", type_name(cls)) if n.get("initialData"))


def _refused(handler, answer, rows):
    STORE.clear()
    with pytest.raises(MateuForbiddenException):
        _asked(handler, answer, rows)
    assert STORE == []


def test_every_state_is_covered():
    assert set(CASES["states"]) == set(STATES)


@pytest.mark.parametrize("empty", ["", None, 0, False])
def test_a_field_the_user_cannot_edit_is_not_emptied(handler, empty):
    assert _asked(handler, _page(handler, Emptied), BuiltRows) == "A"
    answer = _page(handler, Emptied, state={"ref": empty})
    STORE.clear()
    try:
        assert _asked(handler, answer, BuiltRows) == "A"
    except MateuForbiddenException:
        assert STORE == []


@pytest.mark.parametrize("empty", ["", None, 0, False])
def test_a_field_the_address_names_is_not_emptied(handler, empty):
    rq = dict(route="/kinds/dialog/A", consumed_route="/kinds/dialog/A", server_side_type=type_name(Opening), action_id="dialog")
    answer = _send(handler, **rq, component_state={"parentId": empty})
    STORE.clear()
    try:
        assert _asked(handler, answer, Rows) == "A"
    except MateuForbiddenException:
        assert STORE == []


def test_a_field_the_user_cannot_edit_is_not_switched_off(handler):
    assert _asked(handler, _page(handler, SwitchedOff), BuiltRows) == "A"
    _refused(handler, _page(handler, SwitchedOff, state={"locked": False}), BuiltRows)


def test_the_query_string_does_not_switch_on_what_the_page_says_is_off(handler):
    with bound_request(MateuRequest(query_params={"locked": "true"})):
        answer = _page(handler, AskedOff)
    assert _asked(handler, answer, BuiltRows) == "A"


@pytest.mark.parametrize("page", [AskedLoaded, AskedComposed])
def test_the_query_string_does_not_win_over_what_the_page_fills_later(handler, page):
    with bound_request(MateuRequest(query_params={"ref": "B"})):
        answer = _page(handler, page)
    assert _asked(handler, answer, BuiltRows) == "A"


@pytest.mark.parametrize("name", ["outer-inner-ref", "outer.inner.ref"])
def test_the_query_string_says_nothing_of_a_field_inside_a_section(handler, name):
    with bound_request(MateuRequest(query_params={name: "B"})):
        answer = _page(handler, AskedInside)
    try:
        assert _asked(handler, answer, BuiltRows) == "A"
    except MateuForbiddenException:
        pass  # drawn without its seal: refused, never of B
    assert _asked(handler, _page(handler, AskedInside), BuiltRows) == "A"


def test_what_a_doubtful_page_derives_is_not_sealed(handler):
    state = _sent_back(_page(handler, Derived, "derive", {"ref": "B"}), Derived)
    assert state["other"] == "B"
    state.pop("ref")
    _refused(handler, _page(handler, Derived, "open", state), Rows)


@pytest.mark.parametrize(("page", "rows"), [(NewRecord, Rows), (NewRecordToo, Homeless)])
@pytest.mark.parametrize("state", [{}, {"id": "B", "parentId": "B"}])
def test_the_list_of_a_record_not_stored_yet_is_empty(handler, state, page, rows):
    """The server says so — it drew a creation form —, never the request."""
    answer = _send(handler, route=f"/{page.__mateu_ui__.strip('/')}/new", consumed_route=page.__mateu_ui__,
                   server_side_type=type_name(page), component_state=state)
    island = next(n for n in _all(answer, "serverSideType", type_name(rows)) if n.get("initialData"))

    def ask(action, inner="", markers=True):
        route, _, query = island["route"].partition("?")
        kept = {k: v for k, v in island["initialData"].items() if markers or k == "_seal"}
        return _send(handler, route=route + inner + (f"?{query}" if markers else ""), consumed_route=route,
                     server_side_type=type_name(rows), action_id=action, component_state={**kept, **state})

    assert ask("search")["fragments"][0]["data"]["crud"]["page"]["content"] == []
    assert ask("")["fragments"]
    assert [m["text"] for m in ask("new")["messages"]] == ["Save the record first"]
    # it is the seal that says so, not the markers beside it
    for action, inner in (("search", ""), ("save", ""), ("export-csv", ""), ("", "/r1"), ("", "/r1/edit"), ("save", "/r1")):
        for markers in (True, False):
            answer = ask(action, inner, markers)
            assert not _all(answer, "id", "r1"), (action, inner, markers)
    assert STORE == []


def test_a_flattened_key_is_checked_as_the_binder_reads_it(handler):
    state = _sent_back(_page(handler, Flattened, "fill"), Flattened)
    assert _asked(handler, _page(handler, Flattened, "open", state), Rows) == "A"
    _refused(handler, _page(handler, Flattened, "open", {**state, "section": {"ref": "A"}, "section-ref": "B"}), Rows)


def test_a_field_that_changes_on_every_request_keeps_the_list(handler):
    state = _sent_back(_page(handler, Changing), Changing)
    assert _asked(handler, _page(handler, Changing, "open", state), Rows) == "A"
    _refused(handler, _page(handler, Changing, "open", {**state, "updated": "99"}), Rows)
    _refused(handler, _page(handler, Changing, "open", {**state, "lines": ["99"]}), Rows)


def test_a_page_an_action_opened_keeps_what_it_was_given(handler):
    state = _sent_back(_page(handler, Opener, "open"), Opened)
    assert _asked(handler, _page(handler, Opened, "open", state), Rows) == "A"
    _refused(handler, _page(handler, Opened, "open", {**state, "ref": "B"}), Rows)


def _names(tree: ast.AST) -> list[str]:
    """The classes the ``isinstance`` / ``issubclass`` calls of a module name."""
    named = []
    for call in ast.walk(tree):
        if isinstance(call, ast.Call) and getattr(call.func, "id", "") in ("isinstance", "issubclass") and len(call.args) == 2:
            of = call.args[1]
            for one in of.elts if isinstance(of, ast.Tuple) else [of]:
                named.append(getattr(one, "id", None) or getattr(one, "attr", None) or "")
    return [n.lstrip("_") for n in named]


def test_every_kind_of_page_the_dispatcher_tells_apart_is_covered():
    assert set(SPEC) == set(KINDS), "a kind of page-kinds.json this backend does not walk, or the other way round"
    assert set(BASES.values()) <= set(KINDS)
    tree_suppliers = {
        name for name, cls in inspect.getmembers(uidl, inspect.isclass)
        if issubclass(cls, (ComponentTreeSupplier, Wizard, MasterDetailView, EditableView, Crud, uidl.Listing))
    }
    told_apart = {
        name
        for module in ("dispatch", "render", "wizard", "editable_view", "listing", "crud")
        for name in _names(ast.parse((CORE / "sync_handler" / f"{module}.py").read_text(encoding="utf-8")))
        if inspect.isclass(getattr(uidl, name, None)) and _is_page(getattr(uidl, name))
    }
    missing = (tree_suppliers | told_apart) - set(BASES)
    assert not missing, f"a new kind of page: add it to BASES and, with a page of its own, to page-kinds.json: {missing}"


def _is_page(cls: type) -> bool:
    """A class an application extends to declare a page: not an interface a page adds, nor a value."""
    return hasattr(cls, "__mateu_page_type__") or issubclass(
        cls, (ComponentTreeSupplier, Wizard, MasterDetailView, EditableView, CollectionDetail, Crud, uidl.Listing)
    )


def test_only_the_binder_binds():
    """``_bind_state`` / ``_bind_and_hydrate`` (values with no rule) are the binder's own, and every seal is
    asked for with the page it is about."""
    for path in [*CORE.rglob("*.py")]:
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for call in (n for n in ast.walk(tree) if isinstance(n, ast.Call)):
            name = getattr(call.func, "attr", getattr(call.func, "id", ""))
            if name in ("_bind_state", "_bind_and_hydrate"):
                assert path.name == "helpers.py", f"{path}:{call.lineno} binds past page_scope"
            if name == "issue" and getattr(getattr(call.func, "value", None), "id", "") == "scope_seals":
                assert any(k.arg == "host" for k in call.keywords), f"{path}:{call.lineno} seals for nobody"


def test_a_page_filled_any_other_way_gives_its_list_no_seal(handler, monkeypatch):
    """A kind of page that takes the request's state by itself fails CLOSED."""
    def by_itself(raw, hooks, instance, state, **_):
        raw(instance, state or {})

    monkeypatch.setattr(page_scope, "bind", by_itself)
    rq = dict(route="/kinds/plain/A", consumed_route="/kinds/plain/A", server_side_type=type_name(Plain))
    answer = _send(handler, **rq, component_state={"parentId": "B"})
    with pytest.raises(MateuForbiddenException):
        _asked(handler, answer, Rows)
    assert STORE == []
