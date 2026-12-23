"""The categorised action panel ("I want to…") — the Python mirror of Java's
``ActionPanelSyncTest``: categories travel in order with their actions, a count implies populated,
and the defaults (label, 10 per column) are filled on the server so every renderer gets the same
panel."""

import sys
from pathlib import Path

# Make the backend/python packages importable when run from anywhere.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import ComponentTreeSupplier, title, ui  # noqa: E402
from mateu_ui.uidl import components as fluent  # noqa: E402


@ui("action-panel")
@title("Reservation")
class ReservationPage(ComponentTreeSupplier):
    def component(self):
        return fluent.ActionPanel(
            shortcut="ctrl+i",
            hide_unpopulated_toggle=True,
            categories=(
                fluent.ActionPanelCategory(
                    title="Modify",
                    actions=(
                        fluent.ActionPanelItem(label="Check out", action_id="checkOut"),
                        fluent.ActionPanelItem(label="Traces", action_id="traces", count=3),
                    ),
                ),
                fluent.ActionPanelCategory(
                    title="Go to",
                    actions=(
                        fluent.ActionPanelItem(
                            label="Billing",
                            action_id="goTo",
                            parameters={"target": "billing"},
                            populated=True,
                        ),
                        fluent.ActionPanelItem(label="Reinstate", action_id="reinstate", disabled=True),
                    ),
                ),
            ),
        )


@ui("link-cloud")
@title("Customer")
class LinkCloudPage(ComponentTreeSupplier):
    """A record page's related records drawn IN the page — mirrors Java's ``CustomerPage``."""

    def component(self):
        return fluent.ActionPanel(
            inline=True,
            shortcut="ctrl+i",
            hide_unpopulated_toggle=True,
            categories=(
                fluent.ActionPanelCategory(
                    title="Activity",
                    actions=(
                        fluent.ActionPanelItem(label="Notes", action_id="notes", count=3),
                        fluent.ActionPanelItem(label="Changes", action_id="changes"),
                    ),
                ),
            ),
        )


MODULE = sys.modules[__name__]


def walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from walk(v)


def test_panel_travels_with_its_categories_and_defaults():
    handler = SyncHandler(MateuRegistry(MODULE))
    inc = handler.handle(RunActionRq(server_side_type=type_name(ReservationPage)))
    root = inc.model_dump(by_alias=True, mode="json")["fragments"][0]["component"]
    panels = [n for n in walk(root) if n.get("type") == "ActionPanel"]
    assert len(panels) == 1
    panel = panels[0]
    assert panel["label"] == "I want to…"
    assert panel["shortcut"] == "ctrl+i"
    assert panel["maxPerCategory"] == 10
    assert panel["hideUnpopulatedToggle"] is True
    assert [c["title"] for c in panel["categories"]] == ["Modify", "Go to"]
    modify = panel["categories"][0]["actions"]
    assert [(a["actionId"], a["populated"]) for a in modify] == [("checkOut", False), ("traces", True)]
    assert modify[1]["count"] == 3
    go_to = panel["categories"][1]["actions"]
    assert go_to[0]["parameters"] == {"target": "billing"}
    assert go_to[1]["disabled"] is True


def _panel_of(page):
    handler = SyncHandler(MateuRegistry(MODULE))
    inc = handler.handle(RunActionRq(server_side_type=type_name(page)))
    root = inc.model_dump(by_alias=True, mode="json")["fragments"][0]["component"]
    panels = [n for n in walk(root) if n.get("type") == "ActionPanel"]
    assert len(panels) == 1
    return panels[0]


def test_inline_panel_is_a_link_cloud_with_three_columns_by_default_and_no_trigger_label():
    panel = _panel_of(LinkCloudPage)
    assert panel["inline"] is True
    assert panel["columns"] == 3
    assert panel["label"] is None
    assert panel["shortcut"] is None
    actions = panel["categories"][0]["actions"]
    assert [(a["actionId"], a["populated"]) for a in actions] == [("notes", True), ("changes", False)]


def test_overlay_panel_sends_no_inline_members():
    panel = _panel_of(ReservationPage)
    assert "inline" not in panel
    assert "columns" not in panel

# ── an action answered with a panel (a record's "Actions…", 3.4) ─────────────────────────────────

from mateu_ui.core.sync_handler.actions import opened_action_panel  # noqa: E402
from mateu_ui.uidl import button  # noqa: E402

PANELS_BUILT = []


def order_panel():
    PANELS_BUILT.append(1)
    return fluent.ActionPanel(
        label="Order O-1001",
        hide_unpopulated_toggle=True,
        categories=(
            fluent.ActionPanelCategory(
                title="View",
                actions=(
                    fluent.ActionPanelItem(label="Notes", action_id="notes", count=3),
                    fluent.ActionPanelItem(
                        label="Payments", action_id="payments", parameters={"kind": "card"}
                    ),
                ),
            ),
        ),
    )


@ui("order-actions")
@title("Order")
class OrderActions:
    code: str = "O-1001"

    @button()
    def actions(self):
        return order_panel()

    @button()
    def related(self):
        return fluent.ActionPanel(inline=True, categories=order_panel().categories)


def test_an_action_answered_with_a_panel_opens_it_as_an_overlay():
    handler = SyncHandler(MateuRegistry(MODULE))
    PANELS_BUILT.clear()
    handler.handle(RunActionRq(route="order-actions", consumed_route="order-actions"))
    assert PANELS_BUILT == [], "the panel is built only when it is asked for"
    inc = handler.handle(
        RunActionRq(
            route="order-actions",
            consumed_route="order-actions",
            action_id="actions",
            server_side_type=type_name(OrderActions),
            initiator_component_id="c1",
        )
    )
    assert PANELS_BUILT == [1]
    fragment = inc.model_dump(by_alias=True, mode="json")["fragments"][0]
    assert fragment["action"] == "Add"
    panel = fragment["component"]["metadata"]
    assert panel["type"] == "ActionPanel"
    assert panel["overlay"] is True
    notes = panel["categories"][0]["actions"][0]
    assert notes["actionId"] == "notes", "not a row action: the items keep their own ids"
    assert notes["populated"] is True


def test_a_row_action_binds_the_panels_actions_to_its_row():
    handler = SyncHandler(MateuRegistry(MODULE))
    row = {"id": "O-1001"}
    component = opened_action_panel(
        handler.mapper.map_component(order_panel()),
        "action-on-row-actionsFor",
        {"_clickedRow": row},
    )
    assert component.metadata.overlay is True
    payments = component.metadata.categories[0].actions[1]
    assert payments.action_id == "action-on-row-payments"
    assert payments.parameters == {"kind": "card", "_clickedRow": row}


def test_one_declared_inline_opens_as_a_layer_too_not_as_a_link_cloud():
    handler = SyncHandler(MateuRegistry(MODULE))
    inc = handler.handle(
        RunActionRq(
            route="order-actions",
            consumed_route="order-actions",
            action_id="related",
            server_side_type=type_name(OrderActions),
        )
    )
    panel = inc.model_dump(by_alias=True, mode="json")["fragments"][0]["component"]["metadata"]
    assert panel["overlay"] is True
    assert "inline" not in panel
    assert panel["label"] == "I want to…"


def test_an_item_cannot_name_another_row():
    handler = SyncHandler(MateuRegistry(MODULE))
    panel = fluent.ActionPanel(
        categories=(
            fluent.ActionPanelCategory(
                title="View",
                actions=(
                    fluent.ActionPanelItem(
                        label="Payments", action_id="payments", parameters={"_clickedRow": {"id": "O-9"}}
                    ),
                ),
            ),
        )
    )
    component = opened_action_panel(
        handler.mapper.map_component(panel), "action-on-row-actionsFor", {"_clickedRow": {"id": "O-1001"}}
    )
    assert component.metadata.categories[0].actions[0].parameters == {"_clickedRow": {"id": "O-1001"}}
