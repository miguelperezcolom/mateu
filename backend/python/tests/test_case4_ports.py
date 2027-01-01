"""What the cases added in Java (ports 3): focus from the server, free values in a combobox, fixed rows of a
list, bulk buttons that bring their row boxes, and a record page's banners and buttons."""

from __future__ import annotations

import sys
from dataclasses import dataclass
from typing import Annotated

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.dtos import UICommand
from mateu_ui.uidl import (
    AllowCustomValue, BannerSupplier, BannerTheme, Editable, ListingData, Listing, Message, Navigable,
    NotCreatable, NotDeletable, PageBanner, Stereotype, action, button, list_toolbar_button, toolbar, ui,
)


@dataclass
class Row:
    id: str = ""
    guest: str = ""


@ui("c4-mail")
class Mail:
    to: Annotated[list[str], Stereotype("combobox"), AllowCustomValue()] = []
    folders: Annotated[list[str], Stereotype("combobox")] = []

    @action()
    def next(self):
        return UICommand.focus("folders")


@dataclass
class Guest:
    name: str = ""


@ui("c4-stay")
class Stay:
    guests: Annotated[list[Guest], NotCreatable(), NotDeletable()] = []
    visitors: list[Guest] = []


class Record(BannerSupplier):
    id: str = ""
    guest: str = ""

    def banners(self):
        return [PageBanner(BannerTheme.WARNING, "Overdue", "Since May")]

    @button()
    def pay(self):
        return Message(f"paid {self.guest}")

    @toolbar()
    def send(self):
        return Message(f"sent {self.guest}")


def record(id):
    one = Record()
    one.id = id
    one.guest = "Ann"
    return one


@ui("c4-stays")
class Stays(Listing[Row], Navigable[Record, str]):
    def search(self, request, http=None):
        return ListingData.of([Row("1", "Ann")])

    def view(self, id):
        return record(id)


@ui("c4-edited")
class Edited(Listing[Row], Navigable[Record, str], Editable[Record, str]):
    def search(self, request, http=None):
        return ListingData.of([Row("1", "Ann")])

    def view(self, id):
        return record(id)

    def edit(self, id):
        return record(id)

    def save(self, editor):
        return "1"


@ui("c4-plain")
class Plain(Listing[Row]):
    def search(self, request, http=None):
        return ListingData.of([Row("1", "Ann")])

    @list_toolbar_button
    def archive_all(self, rows: list[Row]):
        return Message("archived")


def run(view, route, act="", state=None, **kwargs):
    registry = MateuRegistry(sys.modules[__name__])
    return SyncHandler(registry).handle(RunActionRq(
        route=route, consumed_route=route.strip("/").split("/")[0], action_id=act,
        component_state=state or {}, server_side_type=type_name(view), **kwargs)).model_dump_json(by_alias=True)


def test_focus_and_free_values():
    loaded = run(Mail, "/c4-mail")
    assert loaded.count('"allowCustomValue":true') == 1
    assert '"type":"Focus","data":"folders"' in run(Mail, "/c4-mail", "next")


def test_fixed_rows_are_neither_advertised_nor_served():
    loaded = run(Stay, "/c4-stay")
    assert '"rowsNotCreatable":true' in loaded and '"rowsNotDeletable":true' in loaded
    assert "visitors_add" in loaded and "guests_move-up" in loaded
    for gone in ("guests_add", "guests_create", "guests_remove"):
        assert gone not in loaded
    rows = {"guests": [{"name": "Ann", "_rowNumber": 0}], "visitors": []}
    for act in ("guests_add", "guests_create", "guests_remove"):
        answer = run(Stay, "/c4-stay", act, rows)
        assert "The rows of this list are fixed." in answer and "_rowNumber" not in answer


def test_a_record_only_opened_shows_and_runs_its_banners_and_buttons():
    page = run(Stays, "/c4-stays/1")
    assert "Overdue" in page
    assert '"actionId":"action-on-view-pay"' in page and '"actionId":"action-on-view-send"' in page
    assert "paid Ann" in run(Stays, "/c4-stays/1", "action-on-view-pay", {"id": "1"})


def test_banners_on_the_edit_form():
    assert "Overdue" in run(Edited, "/c4-edited/1/edit")
    assert "action-on-view-pay" not in run(Edited, "/c4-edited/1")


def test_a_bulk_button_brings_the_boxes_and_reads_as_words():
    page = run(Plain, "/c4-plain")
    assert '"rowsSelectionEnabled":true' in page and '"label":"Archive all"' in page
    assert '"rowsSelectedRequired":true' in page
