"""The supplier interfaces beyond what the conformance corpus pins (page-suppliers, page-title,
field-suppliers): the hydration hooks' order, @toolbar/@button methods hidden or disabled by the
view per request, and the window title a PageTitleSupplier names (Java's SuppliersAndFilesSyncTest,
PageHeaderSourcesSyncTest)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    DisabledSupplier,
    Hydratable,
    PageTitleSupplier,
    PostHydrationHandler,
    VisibilitySupplier,
    button,
    page_title,
    toolbar,
    ui,
)

MODULE = sys.modules[__name__]


@ui("/supplier-hydration")
class HydratedView(Hydratable, PostHydrationHandler):
    total: int = 0
    calls: list | None = None

    def hydrate(self):
        self.calls = (self.calls or []) + [f"hydrate:{self.total}"]

    def on_hydrated(self):
        self.calls = (self.calls or []) + ["on_hydrated"]


@ui("/supplier-buttons")
class GatedButtons(VisibilitySupplier, DisabledSupplier):
    name: str = "x"

    @toolbar
    def approve(self):
        pass

    @toolbar
    def purge(self):
        pass

    @button
    def archive(self):
        pass

    def is_hidden(self, field_name):
        return field_name == "purge"

    def is_disabled(self, member_name):
        return member_name == "archive"


@ui("/supplier-tab-title")
@page_title("Static tab title")
class TabTitled(PageTitleSupplier):
    name: str = "x"

    def page_title(self):
        return "Booking 42 — Hotel"


def _load(cls) -> dict:
    inc = SyncHandler(MateuRegistry(MODULE)).handle(RunActionRq(server_side_type=type_name(cls)))
    return inc.model_dump(by_alias=True, mode="json")


def test_hydrate_runs_after_binding_and_before_on_hydrated():
    view = HydratedView()
    SyncHandler(MateuRegistry(MODULE)).bind_state(view, {"total": 7})
    assert view.calls == ["hydrate:7", "on_hydrated"]


def test_a_hidden_button_method_is_neither_drawn_nor_advertised_and_a_disabled_one_is_inert():
    out = _load(GatedButtons)
    component = out["fragments"][0]["component"]
    page = component["children"][0]["metadata"]
    assert [b["actionId"] for b in page["toolbar"]] == ["approve"]
    assert [(b["actionId"], b.get("disabled")) for b in page["buttons"]] == [("archive", True)]
    assert "purge" not in [a["id"] for a in component["actions"]]


def test_the_page_title_supplier_wins_for_the_tab_and_names_the_window():
    out = _load(TabTitled)
    page = out["fragments"][0]["component"]["children"][0]["metadata"]
    assert page["pageTitle"] == "Booking 42 — Hotel"
    assert out["commands"][0] == {**out["commands"][0], "type": "SetWindowTitle", "data": "Booking 42 — Hotel"}
