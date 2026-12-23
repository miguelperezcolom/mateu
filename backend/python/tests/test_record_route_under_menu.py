"""A RECORD route an author registered under a menu entry's route (Java's
RecordRouteUnderMenuEntrySyncTest): the «Runs» entry opens the runs list, and ``rr-ops/runs/:id`` — a
RouteEntrySupplier's, absolute, so it names the mount — is one run's page. A record link's load names
the APP by type (Redwood's does): the app shell must not answer it again; a menu entry's own load (the
entry's type, as the menu wire says) still opens the list."""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier  # noqa: E402
from mateu_ui.uidl import app, menu_item, ui  # noqa: E402

MODULE = sys.modules[__name__]


@ui("/rr-ops/runs")
class RrRunList:
    heading: str = "All the runs"


@ui("/rr-ops/schedules")
class RrSchedules:
    heading: str = "Every schedule"


class RrRunPage:
    id: str = ""
    heading: str = "The run"


@ui("/rr-ops")
@app("Ops")
class RrOps:
    @menu_item("Runs")
    def runs(self) -> RrRunList:
        return RrRunList()

    @menu_item("Schedules")
    def schedules(self) -> RrSchedules:
        return RrSchedules()


class RrRoutes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route="rr-ops/runs/:id", view_model=type_name(RrRunPage))]


def _content(route: str, cls=RrOps) -> str:
    increment = SyncHandler(MateuRegistry(MODULE)).handle(
        RunActionRq(route="/rr-ops" + route, consumed_route="/rr-ops", server_side_type=type_name(cls), action_id="")
    )
    return json.dumps(increment.model_dump(by_alias=True, mode="json"))


def test_an_authored_record_route_under_a_menu_entry_opens_the_record():
    wire = _content("/runs/r-7")
    assert "The run" in wire and "r-7" in wire
    assert "All the runs" not in wire


def test_the_menu_entry_itself_still_opens_its_page():
    wire = _content("/runs", RrRunList)
    assert "All the runs" in wire and "The run" not in wire


def test_a_menu_entry_with_no_authored_route_under_it_is_untouched():
    assert "Every schedule" in _content("/schedules", RrSchedules)
