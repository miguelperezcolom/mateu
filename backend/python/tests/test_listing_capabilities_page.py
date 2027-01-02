"""What a listing with capabilities declares besides its rows works as on any other page: its own actions and
toolbar, and the page of the record it opens (Java's ListingCapabilitiesPageSyncTest)."""

from __future__ import annotations

import logging
import sys
from dataclasses import dataclass, field
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.dtos import UICommand
from mateu_ui.uidl import (
    ColumnAction,
    ComponentTreeSupplier,
    HeaderBadge,
    kpi,
    Listing,
    ListingData,
    Message,
    Navigable,
    OnRowSelected,
    ReadOnly,
    action,
    button,
    list_toolbar_button,
    shortcut,
    split_crud,
    toolbar,
    ui,
)
from mateu_ui.uidl.components import Button, Text, VerticalLayout
from mateu_ui.uidl.suppliers import ToolbarSupplier


@dataclass
class Mail:
    id: str = ""
    subject: str = ""


@dataclass
class Conversation(ComponentTreeSupplier, ToolbarSupplier):
    id: str = ""
    secret: str = "raw field"

    def component(self, http=None):
        return VerticalLayout(content=[Text("Dear " + self.id), Button("Reply", "reply")])

    def toolbar(self, http=None):
        return [Button("Forward", "forward")]

    def forward(self):
        return Message("forwarded " + self.id)

    @action
    def reply(self):
        return Message("replied " + self.id)


@split_crud
class MailBox(Listing[Mail], Navigable[Conversation, str]):
    def search(self, request, http=None):
        return ListingData.from_list([Mail("m1", "Hello")])

    def view(self, id, http=None):
        return Conversation(id)


DONE: list[str] = []


@ui("inbox")
class Inbox(MailBox):
    @kpi("Unread")
    def unread(self):
        return 3

    @list_toolbar_button
    @shortcut("e")
    def archive(self, mails: list[Mail]):
        return Message("1 archived")

    @action
    def undo_last(self):
        DONE.append("undone")

    @action
    def again(self):
        return UICommand(target_component_id="", type="RunAction", data={"actionId": "search"})

    @toolbar
    @shortcut("c")
    def compose(self):
        return Message("composing")

    @button
    def lonely(self):
        return Message("never drawn")

    def helper(self):
        DONE.append("helped")


@ui("supplying")
class Supplying(Listing[Mail], Navigable[Mail, str], ToolbarSupplier):
    def search(self, request, http=None):
        return ListingData.from_list([])

    def view(self, id, http=None):
        return Mail(id)

    def toolbar(self, http=None):
        return [Button("Sync", "sync")]

    def sync(self):
        return Message("synced")


STATES: dict[str, str] = {}


@dataclass
class Task:
    id: str = ""
    name: str = ""
    tick: ColumnAction = field(default_factory=lambda: ColumnAction("tick", "Tick"))


@dataclass
class Order(ToolbarSupplier):
    id: str = ""
    state: Annotated[str, HeaderBadge()] = "NEW"
    tasks: Annotated[list[Task], ReadOnly(), OnRowSelected("chosen")] = field(
        default_factory=lambda: [Task("t1", "Oil")])

    def toolbar(self, http=None):
        return [Button("Finish it", "finish")]

    def finish(self):
        STATES[self.id] = "DONE"
        return [order(self.id), Message("now done")]

    def tick(self, task: Task):
        STATES[self.id] = "DONE"
        return Message("ticked " + task.name)

    @action
    def tick_and_show(self, task: Task):
        STATES[self.id] = "DONE"
        return [order(self.id), Message("ticked " + task.name)]

    @action
    def tick_in_place(self, task: Task):
        STATES[self.id] = "DONE"
        self.state = "DONE"

    @action
    def chosen(self):
        return Message("chosen")


def order(id: str) -> Order:
    return Order(id, STATES.get(id, "NEW"))


@ui("orders")
class Orders(Listing[Mail], Navigable[Order, str]):
    def search(self, request, http=None):
        return ListingData.from_list([Mail("o1", "First")])

    def view(self, id, http=None):
        return order(id)


def send(cls, base: str, route: str, action_id: str, parameters: dict | None = None, state: dict | None = None):
    return SyncHandler(MateuRegistry(sys.modules[__name__])).handle(RunActionRq(
        route=route, consumed_route=base, server_side_type=type_name(cls), action_id=action_id,
        component_state=state or {}, parameters=parameters or {}, initiator_component_id="x",
    ))


def text(answer) -> str:
    return answer.model_dump_json(by_alias=True)


def inbox(route: str, action_id: str, **kwargs) -> str:
    return text(send(Inbox, "/inbox", route, action_id, **kwargs))


def orders(route: str, action_id: str, **kwargs) -> str:
    return text(send(Orders, "/orders", route, action_id, **kwargs))


ROW = {"_clickedRow": {"id": "t1", "name": "Oil"}}


@pytest.fixture(autouse=True)
def clean():
    STATES.clear()
    DONE.clear()


def test_a_record_made_of_components_shows_them_with_the_buttons_it_supplies():
    page = inbox("/inbox/m1", "")
    assert "Dear m1" in page and '"fieldId":"secret"' not in page
    assert '"actionId":"action-on-view-forward"' in page
    assert '"actionId":"reply"' in page and '"id":"reply"' in page


def test_its_buttons_run():
    assert "replied m1" in inbox("/inbox/m1", "reply")
    assert "forwarded m1" in inbox("/inbox/m1", "action-on-view-forward")


def test_toolbar_methods_are_buttons_and_both_kinds_of_actions_are_claimed_by_the_list():
    answer = send(Inbox, "/inbox", "/inbox", "")
    page = text(answer)
    assert '"label":"Compose","actionId":"action-on-row-compose"' in page
    actions = {a.id: a for a in answer.fragments[0].component.actions}
    for wanted in ("undoLast", "again", "action-on-row-compose", "action-on-row-archive"):
        assert not actions[wanted].bubble, wanted  # nothing above the list claims it here
    assert '"shortcut":"c"' in page and '"shortcut":"e"' in page
    assert '"kpis":[{' in page
    assert "composing" in inbox("/inbox", "action-on-row-compose")
    assert '"type":"Drawer"' in inbox("/inbox", "view", parameters={"id": "m1"})


def test_an_action_of_the_listing_runs_and_an_unmarked_method_does_not():
    assert "mateu-crud:listing-changed" in inbox("/inbox", "undoLast")
    assert DONE == ["undone"]
    with pytest.raises(Exception):
        inbox("/inbox", "helper")
    assert DONE == ["undone"]


def test_running_the_search_from_an_action_refreshes_the_list():
    assert "mateu-crud:listing-changed" in inbox("/inbox", "again")


def test_a_supplied_button_naming_a_method_of_the_listing_runs_it():
    page = text(send(Supplying, "/supplying", "/supplying", ""))
    assert '"actionId":"action-on-row-sync"' in page
    assert "synced" in text(send(Supplying, "/supplying", "/supplying", "action-on-row-sync"))


def test_the_record_a_toolbar_button_answers_is_shown_with_its_new_values():
    answer = orders("/orders/o1", "action-on-view-finish")
    assert "now done" in answer and '"state":"DONE"' in answer


def test_a_rows_button_that_only_says_something_shows_the_record_again():
    assert "action-on-row-*" in orders("/orders/o1", "")
    answer = orders("/orders/o1", "action-on-row-tick", parameters=ROW)
    assert "ticked Oil" in answer and "Back to list" in answer and '"state":"DONE"' in answer


@pytest.mark.parametrize("method", ["tickAndShow", "tickInPlace"])
def test_the_record_a_rows_button_answers_is_shown_on_its_page(method):
    answer = orders("/orders/o1", "action-on-row-" + method, parameters=ROW)
    assert "Back to list" in answer and "action-on-view-finish" in answer and '"state":"DONE"' in answer


def test_a_row_selected_runs_the_records_method():
    assert '"id":"chosen"' in orders("/orders/o1", "")
    assert "chosen" in orders("/orders/o1", "chosen")


def test_what_a_listing_declares_and_is_not_drawn_is_said_once(caplog: pytest.LogCaptureFixture):
    from mateu_ui.core.mapper import crud

    crud.WARNED_ABOUT.clear()
    with caplog.at_level(logging.WARNING):
        inbox("/inbox", "")
        inbox("/inbox", "")
    assert len([r for r in caplog.records if "lonely" in r.getMessage()]) == 1
