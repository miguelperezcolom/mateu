"""``test_restricted_value_nowhere`` for the shapes with a harness of their own: the master and its
details, a collection and its detail, a notification's detail, and a page whose YAML layout says who
sees each field (Java's RestrictedValueElsewhereSyncTest)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import type_name
from mateu_ui.core.route_registry import RouteRegistry
from mateu_ui.core import mcp
from mateu_ui.core.progress import collecting_streams
from mateu_ui.core.yaml_spec_loader import YamlSpecLoader
from mateu_ui.uidl import (
    AppNotification, AutoEditableView, CollectionDetail, DetailPart, Identity, LongTask, Lookup, LookupLabelSupplier, MasterDetailView,
    Message, NotificationsSupplier, Section, Step, Subresource, UserFacingException, Wizard, action, app, app_context, banner,
    components as fluent, eyes_only, fab, kpi, list_toolbar_button, ui,
    wizard_completion_action,
)

from mateu_ui.uidl.progress import LongTaskRun

from .test_restricted_value_nowhere import BOSS, Everything, _Plain, _places_in, _restricted_in, _served


@ui("rv-says")
class Says:
    """What its methods say, instead of its fields."""
    open: str = "OPEN-NAME"

    @eyes_only(roles=["boss"])
    @banner(title_="HUSH-banner")
    def notice(self) -> str:
        return "HUSH-notice"

    @eyes_only(roles=["boss"])
    @kpi("HUSH-kpi")
    def figure(self) -> str:
        return "HUSH-figure"


@ui("rv-desk-app")
@app("OPEN-APP")
class DeskApp:
    @eyes_only(roles=["boss"])
    @app_context("HUSH-context")
    def place(self):
        return [("1", "HUSH-place")]

    @eyes_only(roles=["boss"])
    @fab("vaadin:plus", "HUSH-fab")
    def add(self):
        return Message("done")


@ui("rv-master")
class Master(MasterDetailView):
    summary: Annotated[Everything, Section("Summary")] = None
    own: Annotated[str, Section("Own"), BOSS] = "HUSH-own"
    part: Annotated[Everything, DetailPart(label="OPEN-PART", key="open", order=1)] = None
    hidden: Annotated[Everything, BOSS, DetailPart(label="HUSH-part", key="hush", order=2)] = None

    def load(self) -> None:
        self.summary, self.part, self.hidden = Everything(), Everything(), Everything()


@ui("rv-collection")
class Collection(CollectionDetail):
    own: Annotated[str, BOSS] = "HUSH-own"

    def rows(self, search):
        return [Everything()]

    def id_of(self, row):
        return "1"

    def title_of(self, row):
        return row.name

    def detail(self, row):
        return fluent.EmbeddedView(row)


@ui("rv-shell")
class Shell(NotificationsSupplier):
    name: str = "OPEN-NAME"

    def notifications(self, request):
        return [AppNotification(id="n1", title="OPEN-NOTICE", has_detail=True)]

    def mark_notifications_read(self, ids, request):
        pass

    def notification_detail(self, id, request):
        return fluent.Drawer(header_title="OPEN-NOTICE", content=fluent.EmbeddedView(Everything()))


class Pay:
    open: str = "OPEN-PAY"
    salary: str = "HUSH-salary"


class Bound(LookupLabelSupplier):
    open: str = "OPEN-NAME"
    text: str = "HUSH-text"
    ref: Annotated[str, Lookup()] = "HUSH-ref"
    refs: Annotated[list[str], Lookup()] = None
    pay: Pay = None

    def __init__(self):
        self.refs, self.pay = ["HUSH-refs"], Pay()

    def label(self, field_name, id):
        return "HUSH-label-of-" + field_name if field_name.startswith("ref") else "OPEN"

    @action
    def again(self):
        return self

    @action
    def opened(self):
        return fluent.Drawer(header_title="OPEN-DRAWER", content=fluent.EmbeddedView(self))

    @action
    def work(self) -> LongTaskRun:
        return _of(self)

    @action
    def said(self):
        return Message("done")

    @action
    def broken(self):
        raise UserFacingException("it broke")


@ui("rv-long")
class Long:
    name: str = "OPEN-NAME"

    @action
    def work(self) -> LongTaskRun:
        def steps(p):
            yield p.step("OPEN-STEP", done=1, total=2)
            yield Everything()
            yield fluent.Dialog(header_title="OPEN-DIALOG", content=fluent.EmbeddedView(Everything()))

        return LongTask.create("OPEN-WORK").run(steps)


@ui("rv-steps")
class Steps(Wizard):
    email: Annotated[str, Step(1)] = "OPEN-EMAIL"
    own: Annotated[str, Step(1), BOSS] = "HUSH-own"
    plan: Annotated[str, Step(2)] = "OPEN-PLAN"
    next_one: Annotated[str, Step(2), Lookup(), BOSS] = "HUSH-lookup"
    last: Annotated[str, Step(3)] = "OPEN-LAST"

    def complete(self):
        return Message("done")


class Note:
    note: str = "OPEN-NOTE"


@ui("rv-card")
class Card(AutoEditableView[Note]):
    about: str = ""

    def load(self):
        ABOUT.append(self.about)
        return Note()

    def save(self, data):
        ABOUT.append(self.about)


@ui("rv-desk")
class Desk:
    name: str = "OPEN-NAME"
    own: Annotated[str, BOSS] = "HUSH-own"
    card: Annotated[Card, Subresource(context=("about=own",))] = None


ABOUT: list[str] = []


def _of(view):
    """What a view's task streams of itself: as it is, and inside a drawer."""

    def steps(p):
        yield p.step("OPEN-STEP", done=1, total=2)
        yield view
        yield fluent.Drawer(header_title="OPEN-DRAWER", content=fluent.EmbeddedView(view))

    return LongTask.create("OPEN-WORK").run(steps)


@ui("rv-live-list")
class LiveList(_Plain):
    about: str = ""

    @list_toolbar_button
    def work(self) -> LongTaskRun:
        ABOUT.append(self.about)
        return _of(self)


@ui("rv-live-card")
class LiveCard(AutoEditableView[Note]):
    about: str = ""

    def load(self):
        return Note()

    @action
    def work(self) -> LongTaskRun:
        ABOUT.append(self.about)
        return _of(self)


@ui("rv-live")
class Live:
    name: str = "OPEN-NAME"
    own: Annotated[str, BOSS] = "HUSH-own"
    list: Annotated[LiveList, Subresource(context=("about=own",))] = None
    card: Annotated[LiveCard, Subresource(context=("about=own",))] = None


@ui("rv-ends")
class Ends(Wizard):
    email: Annotated[str, Step(1)] = "OPEN-EMAIL"
    confirm: Annotated[bool, Step(2)] = True
    said: Annotated[str, Step(3)] = ""
    outcome: Annotated[str, Step(3), BOSS] = ""

    @wizard_completion_action("Run")
    def run(self) -> LongTaskRun:
        def steps(p):
            self.said, self.outcome = "OPEN-DONE", "HUSH-outcome"
            yield p.step("OPEN-STEP", done=1, total=1)

        return LongTask.create("OPEN-WORK").run(steps)


def _handler(role: str) -> SyncHandler:
    registry = MateuRegistry(sys.modules[__name__])
    for cls in (Says, DeskApp, Master, Collection, Shell, Bound, Long, Steps, Card, Desk, LiveList, LiveCard, Live, Ends):
        registry._register(cls)
    return SyncHandler(registry, identity_provider=lambda: Identity(name="ann", roles=(role,)))


def _call(cls, route: str, action_id: str, role: str) -> str:
    return _handler(role).handle(RunActionRq(
        route=route, server_side_type=type_name(cls), action_id=action_id, component_state={},
        parameters={"id": "n1" if action_id.startswith("_notif") else "1", "_clickedRow": {"id": "1"}},
    )).model_dump_json(by_alias=True)


CASES = [
    (Says, "rv-says", ""), (DeskApp, "rv-desk-app", ""),
    (Master, "rv-master", ""), (Master, "rv-master?detail=open", ""), (Master, "rv-master?detail=hush", ""),
    (Master, "rv-master", "__md_pick:hush"),
    (Collection, "rv-collection", ""), (Collection, "rv-collection", "search"), (Collection, "rv-collection", "view"),
    (Shell, "rv-shell", "_notifications-list"), (Shell, "rv-shell", "_notifications-open"),
]


@pytest.mark.parametrize(("cls", "route", "action_id"), CASES)
def test_no_answer_carries_them(cls, route, action_id):
    if action_id == "__md_pick:hush":  # no part of theirs
        with pytest.raises(MateuForbiddenException):
            _call(cls, route, action_id, "clerk")
        return
    answer = _call(cls, route, action_id, "clerk")
    assert _restricted_in(answer) == set(), _places_in(answer)


@pytest.mark.parametrize(("cls", "route", "action_id"), [CASES[2], CASES[8], CASES[10]])
def test_who_may_read_them_gets_them(cls, route, action_id):
    assert "HUSH-text" in _restricted_in(_call(cls, route, action_id, "boss"))


def test_who_may_see_what_a_method_says_gets_it():
    assert _restricted_in(_call(Says, "rv-says", "", "boss")) >= {"HUSH-banner", "HUSH-notice", "HUSH-kpi", "HUSH-figure"}
    assert _restricted_in(_call(DeskApp, "rv-desk-app", "", "boss")) >= {"HUSH-context", "HUSH-place", "HUSH-fab"}


def _bound(tmp_path: Path, action_id: str, role: str) -> str:
    (tmp_path / "routes.yaml").write_text(
        f"type: Routes\nroutes:\n  - route: rv-bound\n    layout: bound.yaml\n    viewModel: {type_name(Bound)}\n"
    )
    (tmp_path / "bound.yaml").write_text("layout:\n  type: VerticalLayout\n  content:\n" + "".join(
        f"    - {{{node}}}\n" for node in (
            "type: FormField, id: open, label: Open, dataType: string",
            "type: FormField, id: text, label: Text, dataType: string, eyesOnly: boss",
            "type: FormField, id: ref, label: Ref, dataType: string, eyesOnly: boss",
            "type: FormField, id: refs, label: Refs, dataType: array, eyesOnly: boss",
            "type: FormField, id: pay-salary, label: Pay, dataType: string, eyesOnly: boss",
            'type: Text, text: "HUSH-words", eyesOnly: boss',
            *(f"type: Button, label: B{a}, actionId: {a}" for a in ("again", "opened", "work", "said", "broken")),
        )
    ))
    h = _handler(role)
    h.routes = RouteRegistry(str(tmp_path))
    h.yaml_specs = YamlSpecLoader(str(tmp_path), h.routes)
    rq = RunActionRq(
        route="/rv-bound", server_side_type=type_name(Bound) if action_id else None, action_id=action_id,
        component_state={"open": "OPEN-NAME"},
    )
    try:
        return _streamed(h, rq) if action_id == "work" else h.handle(rq).model_dump_json(by_alias=True)
    except UserFacingException as e:
        return str(e)


@pytest.mark.parametrize("action_id", ["", "again", "opened", "work", "said", "broken"])
def test_what_the_layout_hides_is_in_no_answer_either(tmp_path, action_id):
    answer = _bound(tmp_path, action_id, "clerk")
    assert _restricted_in(answer) == set(), [place for line in answer.splitlines() for place in _places_in(line)]


def test_who_the_layout_shows_it_to_gets_it(tmp_path):
    assert _restricted_in(_bound(tmp_path, "", "boss")) >= {"HUSH-text", "HUSH-ref", "HUSH-refs", "HUSH-words"}
    for action_id in ("opened", "work"):
        assert "HUSH-text" in _restricted_in(_bound(tmp_path, action_id, "boss"))


# ── every way of writing an access key ────────────────────────────────────────────────────────

SHORT_FORMS = (
    "type: FormField, id: open, label: Open, dataType: string",
    "type: FormField, id: a, label: A, dataType: string, eyesOnly: [boss, chief]",
    "type: FormField, id: b, label: B, dataType: string, access: {roles: boss}",
    "type: FormField, id: c, label: C, dataType: string, access: boss",
    "type: Card, content: {type: FormField, id: d, label: D, dataType: string, eyesOnly: {roles: [boss]}}",
    "type: Card, content: {type: FormField, id: e, label: E, dataType: string, access: boss}",
    "type: Text, text: HUSH-words, access: boss",
)


def _definition(tmp_path: Path, role: str, root: str = "") -> str:
    (tmp_path / "routes.yaml").write_text(
        "type: Routes\nroutes:\n  - route: rv-forms\n    layout: forms.yaml\n    state: {open: OPEN-NAME, "
        + ", ".join(f"{n}: HUSH-{n}" for n in "abcde") + "}\n"
    )
    (tmp_path / "forms.yaml").write_text(
        f"layout:\n  type: VerticalLayout\n{root}  content:\n" + "".join(f"    - {{{n}}}\n" for n in SHORT_FORMS)
    )
    h = _handler(role)
    h.routes = RouteRegistry(str(tmp_path))
    h.yaml_specs = YamlSpecLoader(str(tmp_path), h.routes)
    return h.handle(RunActionRq(route="/rv-forms")).model_dump_json(by_alias=True)


def test_every_form_of_an_access_key_hides(tmp_path):
    answer = _definition(tmp_path, "clerk")
    assert "OPEN-NAME" in answer
    assert _restricted_in(answer) == set(), _places_in(answer)
    assert _restricted_in(_definition(tmp_path, "boss")) >= {"HUSH-words", *(f"HUSH-{n}" for n in "abcde")}


@pytest.mark.parametrize("key", ["access: boss", "eyesOnly: boss", "access: {roles: [boss]}", "eyesOnly: [boss]"])
def test_a_page_whose_layout_is_for_others_is_refused(tmp_path, key):
    with pytest.raises(MateuForbiddenException):
        _definition(tmp_path, "clerk", f"  {key}\n")
    assert "HUSH-words" in _definition(tmp_path, "boss", f"  {key}\n")


# ── one request after another ─────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("role", ["clerk", "boss"])
def test_a_wizard_carries_them_neither_forward_nor_back(role):
    h, state = _handler(role), {}
    for action_id, shows in (("", "OPEN-EMAIL"), ("next", "OPEN-PLAN"), ("next", "OPEN-LAST"), ("back", "OPEN-PLAN"), ("back", "OPEN-EMAIL")):
        inc = h.handle(RunActionRq(route="/rv-steps", server_side_type=type_name(Steps), action_id=action_id, component_state=state))
        answer = inc.model_dump_json(by_alias=True)
        assert shows in answer
        if role == "clerk":
            assert _restricted_in(answer) == set(), _places_in(answer)
        state = inc.model_dump(by_alias=True, mode="json")["fragments"][-1]["state"]


@pytest.mark.parametrize("role", ["clerk", "boss"])
def test_what_streams_carries_them_no_more_than_an_answer(role):
    answer = _handler(role).handle(RunActionRq(route="/rv-long", server_side_type=type_name(Long), action_id="work")).model_dump_json(by_alias=True)
    assert "OPEN-DIALOG" in answer
    assert ("HUSH-text" in _restricted_in(answer)) == (role == "boss")
    if role == "clerk":
        assert _restricted_in(answer) == set(), _places_in(answer)


@pytest.mark.parametrize("role", ["clerk", "boss"])
@pytest.mark.parametrize("action_id", ["", "edit", "cancel-edit", "save"])
def test_a_view_works_with_what_its_page_gave_it_and_does_not_say_it(role, action_id):
    if role == "clerk":
        pytest.importorskip("cryptography")
    h = _handler(role)
    drawn = h.handle(RunActionRq(route="/rv-desk", component_state={})).model_dump_json(by_alias=True)
    card = _served(json.loads(drawn), ".Card")
    ABOUT.clear()
    answer = h.handle(RunActionRq(
        route=card["route"], server_side_type=card["serverSideType"], action_id=action_id, component_state=card["initialData"],
    )).model_dump_json(by_alias=True)
    assert ABOUT[-1:] == ["HUSH-own"], answer
    if role == "clerk":
        assert _restricted_in(drawn) | _restricted_in(answer) == set(), _places_in(answer)
    else:
        assert "HUSH-own" in _restricted_in(answer)


# Every way a view's state leaves this server, and what holds it to the rule:
# - the answer to a request (a page, an action, a partial answer, a record, a list or a view a page embeds, a
#   wizard's step): SyncHandler.handle -> test_restricted_value_nowhere, and this file;
# - what an agent reads (MCP): the same handle -> test_what_an_agent_reads...;
# - offline (pack, pull, push): the same handle, and the rows of a data set -> test_offline_sync, test_offline_edges;
# - the exported bundle: the same handle, for a caller with no role -> test_bundle_exporter;
# - what a task streams once its request is over, and the page it leads to: page_scope.later ->
#   test_what_streams..., test_what_a_view_streams..., test_the_page_a_task_leads_to...;
# - live updates, presence, the agent's channel, push and the inbox: messages the application or the framework
#   writes, no view's state: not covered here.


def _streamed(handler: SyncHandler, rq: RunActionRq) -> str:
    """The answer and what its task streams, drawn as the SSE endpoint has it drawn: once the request is over."""
    with collecting_streams() as streams:
        answer = handler.handle(rq).model_dump_json(by_alias=True)
    assert streams
    return answer + "\n" + "\n".join(inc.model_dump_json(by_alias=True) for stream in streams for inc in stream)


@pytest.mark.parametrize("role", ["clerk", "boss"])
@pytest.mark.parametrize(("type_", "action_id"), [(LiveList, "action-on-row-work"), (LiveCard, "work")])
def test_what_a_view_streams_of_itself_does_not_say_what_its_page_gave_it(role, type_, action_id):
    if role == "clerk":
        pytest.importorskip("cryptography")
    h = _handler(role)
    drawn = h.handle(RunActionRq(route="/rv-live", component_state={})).model_dump_json(by_alias=True)
    view = _served(json.loads(drawn), "." + type_.__name__)
    ABOUT.clear()
    answer = _streamed(h, RunActionRq(
        route=view["route"], server_side_type=view["serverSideType"], action_id=action_id, component_state=view["initialData"],
    ))
    assert ABOUT == ["HUSH-own"]
    assert "OPEN-DRAWER" in answer
    assert ("HUSH-own" in _restricted_in(answer)) == (role == "boss"), answer


@pytest.mark.parametrize("role", ["clerk", "boss"])
def test_the_page_a_task_leads_to_carries_them_no_more_than_an_answer(role):
    answer = _streamed(_handler(role), RunActionRq(
        route="/rv-ends", server_side_type=type_name(Ends), action_id="run", component_state={"__step": 2},
    ))
    assert "OPEN-DONE" in answer
    assert ("HUSH-outcome" in _restricted_in(answer)) == (role == "boss"), answer


@pytest.mark.parametrize("role", ["clerk", "boss"])
def test_what_an_agent_reads_carries_them_no_more_than_an_answer(role):
    def sync(route, action_id, component_state, parameters):
        return _handler(role).handle(RunActionRq(
            route=route or "", action_id=action_id or "", component_state=component_state or {}, parameters=parameters or {},
        )).model_dump(by_alias=True, mode="json")

    answer = json.dumps([
        mcp.dispatch_tool("mateu_describe_screen", {"route": "rv-desk"}, sync),
        mcp.dispatch_tool("mateu_run_action", {"route": "rv-steps", "action_id": "next"}, sync),
    ])
    assert "OPEN" in answer
    if role == "clerk":
        assert _restricted_in(answer) == set()
