"""The Python half of ``conformance/lists-in-tabs/page-parent.json``: the address decides whose list a
page embeds, so a check on the address and a check on the page's field see the parent the list answers
for. Java, .NET and TypeScript walk the same cases."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.request_context import MateuRequest, bound_request
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, ReadOnly, Subresource, button, ui, view_toolbar_button
from mateu_ui.uidl.suppliers import PostHydrationHandler

SPEC = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/page-parent.json").read_text(encoding="utf-8")
)
STORE: list[tuple] = []
SEEN: list[str | None] = []


class Row:
    id: str = "r1"


@ui("/parent/rows")
class Rows(Crud[Row]):
    parent_id: str | None = None
    owner_id: str | None = None

    def fetch(self, search):
        STORE.append((self.parent_id, self.owner_id))
        return [Row()]

    def get(self, id):
        return Row()


Fed = Annotated[Rows, Subresource(context=("parentId", "ownerId"))]


class Loads(PostHydrationHandler):
    parent_id: Annotated[str | None, ReadOnly()] = None
    owner_id: Annotated[str | None, ReadOnly()] = None
    rows: Fed = None  # type: ignore[assignment]

    def on_hydrated(self):
        SEEN.append(self.parent_id)
        self.owner_id = f"owner-of-{self.parent_id}"


class LoadsIfEmpty(PostHydrationHandler):
    parent_id: Annotated[str | None, ReadOnly()] = None
    owner_id: Annotated[str | None, ReadOnly()] = None
    rows: Fed = None  # type: ignore[assignment]

    def on_hydrated(self):
        SEEN.append(self.parent_id)
        if self.owner_id is None:
            self.owner_id = f"owner-of-{self.parent_id}"


class Initial(PostHydrationHandler):
    parent_id: Annotated[str | None, ReadOnly()] = None
    owner_id: Annotated[str, ReadOnly()] = "me"
    rows: Fed = None  # type: ignore[assignment]

    def on_hydrated(self):
        SEEN.append(self.parent_id)


class Mine(PostHydrationHandler):
    parent_id: Annotated[str | None, ReadOnly()] = None
    owner_id: Annotated[str | None, ReadOnly()] = None
    rows: Fed = None  # type: ignore[assignment]

    def on_hydrated(self):
        SEEN.append(self.parent_id)
        self.owner_id = self.owner_id or signed_in()


def signed_in() -> str:
    return "ana"


class Opened(PostHydrationHandler):
    parent_id: Annotated[str | None, ReadOnly()] = None
    owner_id: Annotated[str | None, ReadOnly()] = None
    rows: Fed = None  # type: ignore[assignment]

    def on_hydrated(self):
        SEEN.append(self.parent_id)
        if self.owner_id is None:
            raise LookupError("no owner to load")


class Unset(PostHydrationHandler):
    parent_id: Annotated[str | None, ReadOnly()] = None
    owner_id: Annotated[str | None, ReadOnly()] = None
    rows: Fed = None  # type: ignore[assignment]

    def on_hydrated(self):
        SEEN.append(self.parent_id)


class Typed(PostHydrationHandler):
    parent_id: str | None = None
    owner_id: str | None = None
    rows: Fed = None  # type: ignore[assignment]

    def on_hydrated(self):
        SEEN.append(self.parent_id)


class Moving:
    parent_id: Annotated[str | None, ReadOnly()] = None
    owner_id: Annotated[str, ReadOnly()] = "first"
    rows: Fed = None  # type: ignore[assignment]

    @button
    def next(self):
        self.owner_id = "second"
        return self


class Record:
    id: str = "7"
    parent_id: str = "7"
    rows: Annotated[Rows, Subresource(context=("parentId",))] = None  # type: ignore[assignment]


@ui("/parent/records")
class Records(Crud[Record]):
    def fetch(self, search):
        return [Record()]

    def get(self, id):
        return Record()

    @view_toolbar_button
    def touch(self, record: Record):
        return None


PAGES = {"loads": Loads, "loads-if-empty": LoadsIfEmpty, "initial": Initial, "unset": Unset, "mine": Mine, "opened": Opened, "typed": Typed, "moving": Moving}


class Routes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route=f"parent/{name}/:parentId", view_model=type_name(cls)) for name, cls in PAGES.items()]


@pytest.fixture()
def handler():
    STORE.clear()
    SEEN.clear()
    return SyncHandler(MateuRegistry(Rows, Records, *PAGES.values(), Routes))


def _send(handler, query=None, **rq):
    with bound_request(MateuRequest(query_params=query or {})):
        return json.loads(handler.handle(RunActionRq(**rq)).model_dump_json(by_alias=True))


def _all(tree, key, value):
    if isinstance(tree, dict):
        return ([tree] if tree.get(key) == value else []) + [x for c in tree.values() for x in _all(c, key, value)]
    return [x for c in tree for x in _all(c, key, value)] if isinstance(tree, list) else []


def _asked(handler, answer):
    """What the list's store is asked for when it searches with what the page gave it."""
    island = next(n for n in _all(answer, "serverSideType", type_name(Rows)) if "_seal" in (n.get("initialData") or {}))
    STORE.clear()
    _send(
        handler, route=island["route"], consumed_route="/parent/rows", server_side_type=type_name(Rows),
        action_id="search", component_state=island["initialData"],
    )
    return STORE[-1]


@pytest.mark.parametrize("known", [False, True], ids=["load", "typed-load"])
@pytest.mark.parametrize("case", SPEC["cases"], ids=[f"{c['page']} {json.dumps(c.get('query', {}))} {json.dumps(c['state'])}" for c in SPEC["cases"]])
def test_the_list_answers_for_the_parent_the_address_names(handler, case, known):
    route = f"/parent/{case['page']}/A"
    rq = dict(
        route=route, consumed_route=route if known else "_empty",
        server_side_type=type_name(PAGES[case["page"]]) if known else None, component_state=copy.deepcopy(case["state"]),
        query=case.get("query"),
    )
    if case.get("refused"):
        with pytest.raises(MateuForbiddenException):
            _send(handler, **rq)
        return
    answer = _send(handler, **rq)
    assert set(SEEN) == {case["sees"]}
    assert _asked(handler, answer) == (case["parent"], case["owner"])


def test_what_the_server_set_lasts_and_cannot_be_changed_by_hand(handler):
    page = dict(route="/parent/moving/A", consumed_route="/parent/moving/A", server_side_type=type_name(Moving))
    state = _send(handler, **page)["fragments"][0]["state"]
    moved = _send(handler, **page, action_id="next", component_state=state)
    assert _asked(handler, moved) == ("A", SPEC["moves"]["second"])
    state = moved["fragments"][0]["state"]
    assert _asked(handler, _send(handler, **page, component_state=state)) == ("A", SPEC["moves"]["second"])
    assert _asked(handler, _send(handler, **page, component_state={**state, "ownerId": "B"})) == ("A", SPEC["moves"]["second"])
    # the page's own seal opens no list, and is no use at another address
    assert _asked(handler, _send(handler, **{**page, "route": "/parent/moving/C"}, component_state=state))[0] == "C"


def test_a_records_button_draws_the_lists_of_the_stored_record(handler):
    answer = _send(
        handler, route="/parent/records/7", consumed_route="/parent/records", server_side_type=type_name(Records),
        action_id="action-on-view-touch", component_state={"id": "7", "parentId": "8"},
    )
    assert _asked(handler, answer)[0] == "7"
