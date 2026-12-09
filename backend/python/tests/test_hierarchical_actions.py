"""Hierarchical actions (design/backoffice-components.md §B, implementation contract, wave 0):
nested groups, sections, separators, enabled_when/visible_when/disabled_reason/confirm on every
button model, the server-compiled ``selection`` and the server re-check of ``enabled_when`` (D-B2).
The fluent wire shape is pinned by the action-tree / action-tree-refused conformance cases."""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.core import action_enablement, proxy_expression  # noqa: E402
from mateu_ui.core.yaml_preview import build_from_yaml  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    AppActionsSupplier,
    AppHeaderAction,
    ComponentTreeSupplier,
    Message,
    UserFacingException,
    app,
    button,
    title,
    toolbar,
    ui,
)
from mateu_ui.uidl import components as fl  # noqa: E402
from mateu_ui.uidl.method_decorators import Selection  # noqa: E402

CORPUS = Path(__file__).resolve().parents[3] / "conformance" / "client" / "action-enablement.json"
CALLS: list[str] = []


# ── fixtures ────────────────────────────────────────────────────────────────────
@ui("/ha-declared")
@title("Orders")
class DeclaredActions:
    status: str = "OPEN"
    code: str = "A-7"

    @toolbar(group="Documents", section="Bill", enabled_when="state.status == 'OPEN'",
             disabled_reason="Order ${state.code} is not open")
    def invoice(self):
        CALLS.append("invoice")

    @toolbar(group="Documents/Print")
    def labels(self):
        CALLS.append("labels")

    @toolbar(group="Documents/Print", confirm="Print the note?")
    def note(self):
        CALLS.append("note")

    @toolbar(selection="many")
    def merge(self):
        CALLS.append("merge")

    @toolbar(selection=Selection.ONE, enabled_when="state.status == 'OPEN'")
    def split_order(self):
        CALLS.append("splitOrder")

    @button(selection="none", visible_when="appState.role === 'admin'")
    def reset(self):
        CALLS.append("reset")

    @button(enabled_when="data.canExport")
    def export(self):
        CALLS.append("export")


@ui("/ha-fluent")
class FluentActions(ComponentTreeSupplier):
    def style(self):
        return None

    def component(self):
        return fl.Form(title="Fluent", toolbar=(
            fl.Button(label="Close", action_id="closeOrder", enabled_when="state.open"),
        ))

    def close_order(self):
        CALLS.append("closeOrder")
        return Message(text="closed")


@ui("/ha-app")
@app("Header app")
class HeaderApp(AppActionsSupplier):
    def app_actions(self):
        return [AppHeaderAction.menu("Admin", None, [
            AppHeaderAction(action_id="purge", label="Purge", section="Danger", separator_before=True,
                            enabled_when="appState.role === 'admin'", disabled_reason="Admins only",
                            confirm="Purge everything?"),
        ])]

    def purge(self):
        CALLS.append("purge")


def _handler():
    return SyncHandler(MateuRegistry(sys.modules[__name__]))


def _run(cls, route, action_id="", state=None, app_state=None):
    return _handler().handle(RunActionRq(
        route=route, consumed_route=route, action_id=action_id,
        server_side_type=f"{__name__}.{cls.__name__}", component_state=state or {},
        app_state=app_state or {},
    ))


# ── fluent ──────────────────────────────────────────────────────────────────────
def test_sections_and_separators_flatten_into_the_items():
    group = fl.Button.group(
        "Docs",
        fl.MenuSeparator(),
        fl.Button(label="A", action_id="a"),
        fl.ActionSection("Export", fl.Button(label="CSV", action_id="csv"), fl.Button(label="PDF", action_id="pdf")),
        fl.MenuSeparator(),
        fl.Button.group("Print", fl.Button(label="Labels", action_id="labels")),
        fl.MenuSeparator(),
        section="Main", visible_when="state.x",
    )
    a, csv, pdf, printing = group.buttons
    assert not a.separator_before  # a leading separator is dropped
    assert (csv.section, pdf.section) == ("Export", "Export")
    assert printing.separator_before and printing.buttons[0].action_id == "labels"
    assert len(group.buttons) == 4  # the trailing separator too
    assert group.section == "Main" and group.visible_when == "state.x"


def test_a_split_buttons_more_can_carry_sections():
    split = fl.Button.split(fl.Button(label="Save", action_id="save"),
                            fl.ActionSection("Close", fl.Button(label="Save and close", action_id="saveAndClose")))
    assert split.action_id == "save" and split.buttons[0].section == "Close"


def test_a_section_takes_items_by_keyword_too():
    assert fl.ActionSection("S", items=[fl.Button(label="x", action_id="x")]).items[0].action_id == "x"
    with pytest.raises(TypeError):
        fl.Button.group("G", "not a button")


# ── declarative ─────────────────────────────────────────────────────────────────
def _toolbar():
    return _run(DeclaredActions, "/ha-declared").fragments[0].component.children[0].metadata.toolbar


def test_group_paths_nest_and_members_carry_their_look():
    documents = _toolbar()[0]
    assert documents.label == "Documents" and documents.action_id == ""
    invoice, printing = documents.children
    assert invoice.section == "Bill"
    assert invoice.enabled_when == "state.status == 'OPEN'"
    assert invoice.disabled_reason == "Order ${state.code} is not open"
    assert printing.label == "Print" and [c.action_id for c in printing.children] == ["labels", "note"]
    assert printing.children[1].confirm == "Print the note?"


def test_selection_is_compiled_on_the_server():
    by_id = {b.action_id: b for b in _toolbar()}
    merge = by_id["merge"]
    assert merge.enabled_when == "selectionCount >= 1"
    assert merge.disabled_reason == "Select at least one row"
    assert merge.rows_selected_required is True
    split = by_id["splitOrder"]
    assert split.enabled_when == "(selectionCount == 1) && (state.status == 'OPEN')"
    assert split.disabled_reason is None  # a declared enabled_when has no default reason
    assert split.rows_selected_required is False


def test_compile_selection_rules():
    assert action_enablement.compile_selection("none", None, None) == ("selectionCount == 0", "Clear the selection first", False)
    assert action_enablement.compile_selection("one", None, "Mine") == ("selectionCount == 1", "Mine", False)
    assert action_enablement.compile_selection(Selection.ANY, "x", None) == ("x", None, False)
    assert action_enablement.compile_selection(None, None, None) == (None, None, False)
    with pytest.raises(ValueError):
        toolbar(selection="some")(lambda self: None)


def test_form_buttons_carry_their_look():
    page = _run(DeclaredActions, "/ha-declared").fragments[0].component
    buttons = {}

    def walk(node):
        meta = getattr(node, "metadata", None)
        if getattr(meta, "type", None) == "Button":
            buttons[meta.action_id] = meta
        for child in getattr(node, "children", None) or []:
            walk(child)
        for b in getattr(meta, "buttons", None) or []:
            buttons[b.action_id] = b

    walk(page)
    reset = buttons["reset"]
    assert reset.enabled_when == "selectionCount == 0" and reset.visible_when == "appState.role === 'admin'"
    assert reset.disabled_reason == "Clear the selection first"


# ── the server re-check (D-B2) ──────────────────────────────────────────────────
def _refusal(fn):
    try:
        fn()
    except UserFacingException as e:
        return e.message
    return None


def test_a_disabled_declared_action_is_refused_with_its_interpolated_reason():
    CALLS.clear()
    assert _refusal(lambda: _run(DeclaredActions, "/ha-declared", "invoice", {"status": "CLOSED", "code": "B-2"})) \
        == "Order B-2 is not open"
    assert CALLS == []
    _run(DeclaredActions, "/ha-declared", "invoice", {"status": "OPEN"})
    assert CALLS == ["invoice"]


def test_the_compiled_selection_is_rechecked():
    CALLS.clear()
    assert _refusal(lambda: _run(DeclaredActions, "/ha-declared", "merge", {"crud_selected_items": []})) \
        == "Select at least one row"
    _run(DeclaredActions, "/ha-declared", "merge", {"crud_selected_items": [{"id": 1}]})
    assert _refusal(lambda: _run(DeclaredActions, "/ha-declared", "splitOrder",
                                 {"status": "OPEN", "orders_selected_items": [{"id": 1}, {"id": 2}]})) \
        == action_enablement.NOT_AVAILABLE
    _run(DeclaredActions, "/ha-declared", "splitOrder", {"status": "OPEN", "orders_selected_items": [{"id": 1}]})
    assert CALLS == ["merge", "splitOrder"]


def test_an_expression_naming_a_client_only_root_is_not_checked():
    CALLS.clear()
    _run(DeclaredActions, "/ha-declared", "export", {})
    assert CALLS == ["export"]


def test_a_fluent_buttons_enabled_when_is_rechecked():
    CALLS.clear()
    assert _refusal(lambda: _run(FluentActions, "/ha-fluent", "closeOrder", {"open": False})) \
        == action_enablement.NOT_AVAILABLE
    _run(FluentActions, "/ha-fluent", "closeOrder", {"open": True})
    assert CALLS == ["closeOrder"]


def test_an_app_header_action_carries_its_members_and_is_rechecked():
    CALLS.clear()
    shell = _handler().mapper.map_context_actions(HeaderApp)
    purge = shell[0].children[0]
    dumped = purge.model_dump(by_alias=True)
    assert dumped["section"] == "Danger" and dumped["separatorBefore"] is True
    assert dumped["enabledWhen"] == "appState.role === 'admin'" and dumped["disabledReason"] == "Admins only"
    assert dumped["confirm"] == "Purge everything?"
    assert _refusal(lambda: _run(HeaderApp, "/ha-app", "purge", app_state={"role": "clerk"})) == "Admins only"
    _run(HeaderApp, "/ha-app", "purge", app_state={"role": "admin"})
    assert CALLS == ["purge"]


# ── the evaluator ───────────────────────────────────────────────────────────────
def test_extra_roots_do_not_change_the_existing_scope():
    assert proxy_expression.evaluate("appState?.x", {}, None) is proxy_expression.UNDEFINED
    assert proxy_expression.evaluate("appState.x", {}, None, None, {"appState": {"x": 1}}) == 1
    assert proxy_expression.evaluate("selectionCount + 1", {"selectionCount": 5}, None) == 6
    assert proxy_expression.evaluate("selectionCount + 1", {}, None, None, {"selectionCount": 2.0}) == 3
    assert proxy_expression.names_root("data.a && x", ("data",))
    assert not proxy_expression.names_root("state.data", ("data",))
    assert not proxy_expression.names_root("'data'", ("data",))


def test_selection_of_follows_the_corpus():
    for case in json.loads(CORPUS.read_text())["selectionOf"]:
        if case.get("listingId"):
            continue  # the server has no listing id: the rule without it
        assert len(action_enablement.selection_of(case["state"])) == case["expectedCount"], case["name"]


@pytest.mark.parametrize("case", [c for c in json.loads(CORPUS.read_text())["enablement"]
                                  if c["button"].get("enabledWhen")], ids=lambda c: c["name"])
def test_the_server_agrees_with_the_client_corpus(case):
    """Where the server evaluates the expression, its verdict and reason are the client's."""
    scope = case["scope"]
    state = dict(scope.get("state") or {})
    if "selection" in scope:
        state["crud_selected_items"] = scope["selection"]
    rq = RunActionRq(component_state=state, app_state=scope.get("appState") or {})
    action_enablement.begin(rq)
    button_ = case["button"]
    refused = _refusal(lambda: action_enablement.ensure_enabled(button_["enabledWhen"], button_.get("disabledReason")))
    if proxy_expression.names_root(button_["enabledWhen"], action_enablement.CLIENT_ONLY):
        assert refused is None
        return
    expected = case["expected"]
    if expected["enabled"]:
        assert refused is None
    else:
        assert refused == (expected["reason"] or action_enablement.NOT_AVAILABLE)


# ── YAML ────────────────────────────────────────────────────────────────────────
def test_a_yaml_button_group_takes_items():
    form = build_from_yaml("""
type: Form
title: Orders
toolbar:
  - type: ButtonGroup
    label: Documents
    items:
      - {type: Button, label: Invoice, actionId: invoice, enabledWhen: "state.open", disabledReason: Closed}
      - type: ButtonGroup
        label: Print
        buttons:
          - {type: Button, label: Labels, actionId: labels}
      - type: ActionSection
        label: Export
        items:
          - {type: Button, label: CSV, actionId: csv, confirm: "Sure?"}
      - {type: MenuSeparator}
      - {type: Button, label: Archive, actionId: archive, visibleWhen: "appState.admin"}
""")
    invoice, printing, csv, archive = form.toolbar[0].buttons
    assert invoice.enabled_when == "state.open" and invoice.disabled_reason == "Closed"
    assert printing.buttons[0].action_id == "labels"
    assert csv.section == "Export" and csv.confirm == "Sure?"
    assert archive.separator_before and archive.visible_when == "appState.admin"
