"""An export runs only on a listing that offers it (``csv_exportable()`` & co). The button is only
drawn when it does; a request naming the action anyway is refused like any action the page does
not offer (403) — in Java it used to run, handing the whole filtered set of ANY listing to whoever
asked (ExportActionRunner). This port was not affected; the tests pin it."""

import sys

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.uidl import Crud, Listing, ui


class Row:
    id: str = ""

    def __init__(self, id=""):
        self.id = id


@ui("export-not-offered-crud")
class PlainRows(Crud[Row]):
    def fetch(self, search):
        return [Row(f"r{i}") for i in range(30)]


@ui("export-offered-crud")
class CsvRows(Crud[Row]):
    def fetch(self, search):
        return [Row(f"r{i}") for i in range(30)]

    def csv_exportable(self):
        return True


@ui("export-not-offered-listing")
class PlainListing(Listing[Row]):
    def search(self, request, http=None):
        return [Row(f"r{i}") for i in range(30)]


MODULE = sys.modules[__name__]


def run(type_, route, action):
    return SyncHandler(MateuRegistry(MODULE)).handle(RunActionRq(
        route=route, consumed_route=route, server_side_type=type_name(type_), action_id=action,
        initiator_component_id="c1", component_state={},
    ))


@pytest.mark.parametrize("type_, route", [
    (PlainRows, "/export-not-offered-crud"), (PlainListing, "/export-not-offered-listing"),
])
@pytest.mark.parametrize("action", ["export-csv", "export-excel", "export-pdf"])
def test_an_export_the_listing_does_not_offer_is_refused(type_, route, action):
    with pytest.raises(MateuForbiddenException):
        run(type_, route, action)


def test_only_the_format_offered_runs():
    assert [c.type for c in run(CsvRows, "/export-offered-crud", "export-csv").commands] == ["DownloadFile"]
    for action in ("export-excel", "export-pdf"):
        with pytest.raises(MateuForbiddenException):
            run(CsvRows, "/export-offered-crud", action)
