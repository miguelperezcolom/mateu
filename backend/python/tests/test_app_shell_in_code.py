"""The app shell authored in code beyond title/menu (the Python mirror of Java's
AppSupplierSyncTest / AppWidgetExtractor tests): a code shell's lists come BEFORE the app class's,
a WidgetSupplier wins over Widget() fields, and the shell's presentation set on the class."""

import sys
from pathlib import Path
from typing import Annotated

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mateu_ui.core.mapper import ReflectionMapper  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    AppActionsSupplier, AppHeaderAction, AppNotificationsSource, AppShell, AppSupplier, Widget,
    WidgetSupplier, app, ui,
)
from mateu_ui.uidl.components import Text  # noqa: E402
from mateu_ui.uidl.rest_sources import RestDataSource  # noqa: E402


@ui("/shell-lists")
@app("Lists")
class ShellListsApp(AppSupplier, AppActionsSupplier):
    def get_app(self) -> AppShell:
        return AppShell(
            title="Lists",
            header_actions=[AppHeaderAction(action_id="mine", label="Mine", route="/r")],
            notifications=AppNotificationsSource(source=RestDataSource(ref="inbox")),
            chromeless=True,
        )

    def app_actions(self):
        return [AppHeaderAction(action_id="theirs", label="Theirs")]


@ui("/both-widgets")
@app("Both")
class BothWidgetsApp(WidgetSupplier):
    ignored: Annotated[Text, Widget()] = Text(text="field")

    def widgets(self):
        return [Text(text="supplied")]


def _app(cls):
    return ReflectionMapper().map_app(cls)


def test_a_code_shells_header_actions_come_first_and_their_routes_are_absolute():
    actions = _app(ShellListsApp).metadata.context_actions
    assert [a.action_id for a in actions] == ["mine", "theirs"]
    assert actions[0].route == "/shell-lists/r"


def test_a_code_shell_turns_on_the_bell_over_its_source_and_chromeless_implies_the_command_center():
    meta = _app(ShellListsApp).metadata
    assert meta.notifications_enabled and meta.notifications_source.ref == "inbox"
    assert meta.chromeless and meta.command_center_enabled
    assert "notifications" in meta.required_capabilities
    assert "command-center" in meta.required_capabilities


def test_a_widget_supplier_wins_over_widget_fields():
    widgets = _app(BothWidgetsApp).children
    assert [w.metadata.text for w in widgets] == ["supplied"]
    assert all(w.slot == "widgets" for w in widgets)
