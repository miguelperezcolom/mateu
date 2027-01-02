"""The ``Version()`` of an ``Editable`` listing's editor guards its save (CapabilityListingSyncTest's
"twoPeopleEditing…" and "aVersionAhead…")."""

from __future__ import annotations

import logging
import sys
from dataclasses import dataclass, replace
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import Editable, Hidden, Listing, ListingData, Version, ui


@dataclass
class Ticket:
    id: str = ""
    title: str = ""
    version: Annotated[int, Version(), Hidden("true")] = 0


TICKETS: dict[str, Ticket] = {}


@dataclass
class Stuck(Ticket):
    pass


@ui("editable-tickets")
class EditableTickets(Listing[Ticket], Editable[Ticket, str]):
    def search(self, request, http=None):
        return ListingData.from_list(list(TICKETS.values()))

    def edit(self, id, http=None):
        return replace(TICKETS[id])

    def save(self, editor, http=None):
        TICKETS[editor.id] = replace(editor, version=editor.version + 1)
        return editor.id


@ui("stuck-tickets")
class StuckTickets(Listing[Ticket], Editable["Stuck", str]):
    def search(self, request, http=None):
        return ListingData.from_list([])

    def edit(self, id, http=None):
        return Stuck(id, "Leak", 1)

    def save(self, editor, http=None):
        return editor.id


def save(state: dict, parameters: dict | None = None, cls=EditableTickets, route="/editable-tickets", action="save") -> str:
    return SyncHandler(MateuRegistry(sys.modules[__name__])).handle(RunActionRq(
        route=route, consumed_route=route, server_side_type=type_name(cls), action_id=action,
        component_state=state, parameters=parameters or {},
    )).model_dump_json()


def stored(version: int) -> None:
    TICKETS.clear()
    TICKETS["t1"] = Ticket("t1", "Leak", version)


def test_two_people_editing_the_same_record_do_not_overwrite_each_other():
    stored(1)
    save({"id": "t1", "title": "Leak in 204", "version": 1})
    assert TICKETS["t1"] == Ticket("t1", "Leak in 204", 2)

    # the second one opened it before that save: told, and nothing is written
    late = {"id": "t1", "title": "Broken tap", "version": 1}
    told = save(late)
    assert "changed while you were editing" in told and "cancel-edit" in told
    assert TICKETS["t1"].title == "Leak in 204"

    # overwriting on purpose goes on from the stored version, not from the old one
    save(late, {"_forceOverwrite": True})
    assert TICKETS["t1"] == Ticket("t1", "Broken tap", 3)


def test_the_dialogs_buttons_close_it_and_reload_shows_the_stored_record():
    stored(2)
    press = {"_conflictDialog": True}
    late = {"id": "t1", "title": "Broken tap", "version": 1}
    reloaded = save(late, press, action="cancel-edit")
    assert "CloseModal" in reloaded and "Leak" in reloaded
    assert "CloseModal" in save(late, {**press, "_forceOverwrite": True})


def test_a_version_ahead_of_the_stored_one_or_missing_is_saved_from_the_stored_one():
    stored(4)
    save({"id": "t1", "title": "a", "version": "999"})
    assert TICKETS["t1"] == Ticket("t1", "a", 5)
    save({"id": "t1", "title": "b"})
    assert TICKETS["t1"] == Ticket("t1", "b", 6)


def test_a_version_the_save_leaves_as_it_was_is_warned_of_once(caplog: pytest.LogCaptureFixture):
    stored(1)
    with caplog.at_level(logging.WARNING):
        for _ in range(2):
            save({"id": "t1", "title": "x", "version": 1}, cls=StuckTickets, route="/stuck-tickets")
    assert [r.getMessage() for r in caplog.records if "@Version" in r.getMessage() or "Version()" in r.getMessage()].__len__() == 1
