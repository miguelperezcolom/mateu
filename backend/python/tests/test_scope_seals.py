"""The seal of what a page fixes for a list it embeds (``scope_seals``): bound to the caller, the list,
where the page embeds it, and a lifetime; never a file-upload ticket; and a list on a page of its own
takes no scope from the request."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.core.uploads import Uploads

from . import test_lists_in_tabs as tabs
from .test_lists_in_tabs import BookingPage, Calls, Guests, Notes, Routes, Tab


@pytest.fixture(autouse=True)
def rows():
    tabs.SAVED.clear()
    tabs.STORE.clear()
    tabs.BY_BOOKING.clear()
    for row in tabs.SPEC["rows"]:
        tabs.BY_BOOKING.setdefault(row["bookingId"], {})[row["id"]] = tabs.Guest(row["id"], row["name"])


def test_a_seal_opens_with_what_it_was_issued_for():
    u = Uploads(secret="s")
    seal = u.issue_seal("app.Notes", "BookingPage.notes", {"bookingId": "7"}, None)
    opened = u.open_seal(seal, None)
    assert (opened.island_type, opened.origin, opened.scope) == ("app.Notes", "BookingPage.notes", {"bookingId": "7"})


def test_a_seal_is_the_callers_own():
    u = Uploads(secret="s")
    ana = SimpleNamespace(name="ana", roles=["agent"])
    seal = u.issue_seal("app.Notes", "BookingPage.notes", {"bookingId": "7"}, ana)
    assert u.open_seal(seal, ana) is not None
    assert u.open_seal(seal, SimpleNamespace(name="luis", roles=["agent"])) is None
    assert u.open_seal(seal, None) is None


def test_a_seal_expires():
    u = Uploads(secret="s")
    seal = u.issue_seal("app.Notes", "BookingPage.notes", {}, None, now=1000)
    assert u.open_seal(seal, None, now=1001) is not None
    assert u.open_seal(seal, None, now=1000 + 8 * 3600) is None


def test_a_seal_signed_with_another_secret_is_not_ours():
    seal = Uploads(secret="a").issue_seal("app.Notes", "BookingPage.notes", {}, None)
    assert Uploads(secret="b").open_seal(seal, None) is None


def test_an_upload_ticket_is_no_seal_and_a_seal_no_ticket():
    u = Uploads(secret="s")
    ticket = u.issue("", "file", 10, "", False, None)
    seal = u.issue_seal("app.Notes", "BookingPage.notes", {}, None)
    assert u.open_seal(ticket, None) is None
    assert u.verify(seal, None) is None


@pytest.mark.parametrize("garbage", ["", "x", "a.b.c", "é.é", "Zm9v.YmFy"])
def test_garbage_is_no_seal(garbage):
    assert Uploads(secret="s").open_seal(garbage, None) is None


def test_the_seal_follows_the_caller_of_the_page():
    """A seal drawn for one user, sent by another (a link, a shared screen): refused."""
    who = {"name": "ana"}
    identity = lambda: SimpleNamespace(name=who["name"], roles=[])  # noqa: E731
    handler = SyncHandler(MateuRegistry(Guests, Notes, Calls, BookingPage, Routes), identity_provider=identity)
    tab = Tab(Notes)
    tab.handler = handler
    tab.open(tabs.SPEC["page"])
    tab.press("search")
    assert tab.rows == ["Ana", "Luis"]
    who["name"] = "luis"
    tabs.STORE.clear()
    with pytest.raises(MateuForbiddenException):
        tab.press("search")
    assert tabs.STORE == []


def test_the_seal_of_one_place_does_not_open_another():
    """A list embedded in two places: each place's seal is for its own address."""
    from mateu_ui.core import scope_seals

    from .test_lists_in_tabs import _forge

    tab = Tab(Notes)
    tab.open(tabs.SPEC["page"])
    elsewhere = scope_seals.issue(tab.handler.mapper, Notes, "AnotherPage.notes", {"bookingId": "8"})
    tab.seed["_seal"] = elsewhere
    _forge(tab, None, tab)
    tabs.STORE.clear()
    with pytest.raises(MateuForbiddenException):
        tab.press("search")
    assert tabs.STORE == []


def test_a_list_on_its_own_page_takes_no_scope_from_the_request():
    """Guests has a menu route that shows everybody's rows: a request naming a booking does not make
    the store believe the page fixed it (the store reads ``booking_id`` to decide what to show)."""
    seen = []
    original = Guests.fetch

    def fetch(self, search):
        seen.append(self.booking_id)
        return original(self, search)

    Guests.fetch = fetch
    try:
        handler = SyncHandler(MateuRegistry(Guests, Notes, Calls, BookingPage, Routes))
        handler.handle(RunActionRq(
            route="/conformance/lists-in-tabs/guests", consumed_route="/conformance/lists-in-tabs/guests",
            server_side_type=type_name(Guests), action_id="search",
            component_state={"bookingId": "8", "searchText": "", "page": 0, "size": 10},
        ))
    finally:
        Guests.fetch = original
    assert seen and set(seen) == {None}


def test_a_list_with_no_route_is_reached_only_through_its_page():
    handler = SyncHandler(MateuRegistry(Guests, Notes, Calls, BookingPage, Routes))
    with pytest.raises(MateuForbiddenException):
        handler.handle(RunActionRq(
            route="/_subresource/BookingPage/notes", consumed_route="/_subresource/BookingPage/notes",
            server_side_type=type_name(Notes), action_id="search",
            component_state={"bookingId": "8"},
        ))
    assert tabs.STORE == []
