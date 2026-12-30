"""``Crud.can_view()`` False: a crud with no record page (Java's ``canView`` / not navigable)."""

from __future__ import annotations

import json
from dataclasses import dataclass

import pytest

from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, title, ui


@dataclass
class Item:
    id: str = ""
    name: str = ""


class Base(Crud[Item]):
    def fetch(self, search=None):
        return [Item("1", "one")]

    def get(self, id):
        return Item("1", "one") if id == "1" else None

    def save(self, item):
        return "1"

    def delete(self, ids):
        pass


@ui("/seen")
@title("Seen")
class Seen(Base):
    pass


@ui("/unseen")
@title("Unseen")
class Unseen(Base):
    def can_view(self):
        return False


def run(cls, route, action_id="", state=None):
    base = "seen" if cls is Seen else "unseen"
    handler = SyncHandler(MateuRegistry(Seen, Unseen))
    return json.loads(handler.handle(RunActionRq(
        route=route, consumed_route=base, server_side_type=type_name(cls), action_id=action_id,
        component_state=state or {}, parameters={},
    )).model_dump_json(by_alias=True))


def test_the_first_column_opens_no_record():
    assert '"actionId": "view"' in json.dumps(run(Seen, "seen"))
    assert '"actionId": "view"' not in json.dumps(run(Unseen, "unseen"))


def test_the_record_page_is_not_served():
    assert "NotFound" not in json.dumps(run(Seen, "seen/1"))
    answer = json.dumps(run(Unseen, "unseen/1"))
    assert "Not found: 1" in answer and '"one"' not in answer


def test_a_forced_view_action_is_refused():
    with pytest.raises(MateuForbiddenException):
        run(Unseen, "unseen", "view", {"_clickedRow": {"id": "1"}})


def test_editing_goes_on_and_cancel_returns_to_the_list():
    assert '"one"' in json.dumps(run(Unseen, "unseen/1/edit"))
    commands = run(Unseen, "unseen/1/edit", "cancel-edit")["commands"]
    assert [c["data"] for c in commands if c["type"] == "NavigateTo"] == ["/unseen"]
