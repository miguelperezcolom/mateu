"""The Python half of ``conformance/lists-in-tabs/page-calls.json``: what the server does on a page's
behalf uses the page's checked values, whichever way the page declares it."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated
from urllib.parse import urlsplit

import pytest

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.request_context import MateuRequest, bound_request
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.core.sync_handler import proxy
from mateu_ui.uidl import PostHydrationHandler, ReadOnly, RestOptions, button, rest_action, rest_data, ui
from mateu_ui.uidl.messages import UserFacingException

SPEC = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/lists-in-tabs/page-calls.json").read_text(encoding="utf-8")
)
URL = "http://up.test/${state.parentId}/${state.status}/${state.note}/${state.section.ref}/${state.extra}"
OPEN = SPEC["enabledWhen"]["expression"]


class Section:
    ref: Annotated[str, ReadOnly()] = "in"
    text: str = ""


@ui("/calls/home")
@rest_data(url=URL, proxy=True)
class Calls:
    parent_id: Annotated[str | None, ReadOnly()] = None
    status: Annotated[str, ReadOnly()] = "closed"
    note: str = ""
    section: Section = None  # type: ignore[assignment]
    option: Annotated[str | None, RestOptions(url=URL, proxy=True)] = None
    ran = 0

    def __init__(self):
        self.section = Section()

    @rest_action(url=URL, method="GET", proxy=True)
    @button
    def call(self):
        pass

    @button
    def reopen(self):
        self.status = "open"
        return self

    @button(enabled_when=OPEN, disabled_reason="closed")
    def pay(self):
        Calls.ran += 1


class Trip:
    def __init__(self, slot):
        self.id = {"1": "T1", "2": "T2"}.get(slot)


@ui("/calls/derived")
@rest_data(url="http://up.test/derived/${state.bookingId}/${state.tripId}", proxy=True)
class Derived(PostHydrationHandler):
    slot: str = ""
    booking_id: Annotated[str | None, ReadOnly()] = None
    trip_id: Annotated[str | None, ReadOnly()] = None
    ran = 0

    def on_hydrated(self):
        if not self.booking_id:
            self.booking_id = {"1": "A", "2": "B"}.get(self.slot)
            self.trip_id = Trip(self.slot).id

    @button(enabled_when=SPEC["derived"]["enabledWhen"], disabled_reason="closed")
    def pay(self):
        Derived.ran += 1


class Routes(RouteEntrySupplier):
    def routes(self):
        return [
            RouteEntry(route="calls/page/:parentId", view_model=type_name(Calls)),
            RouteEntry(route="calls/slot/:slot", view_model=type_name(Derived)),
        ]


@pytest.fixture()
def handler():
    Calls.ran = 0
    return SyncHandler(MateuRegistry(Calls, Section, Derived, Routes))


@pytest.fixture()
def asked(monkeypatch):
    paths: list[str] = []

    class Answer:
        status = 200
        headers: dict = {}

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def read(self, *_):
            return b"[]"

    monkeypatch.setattr(proxy, "_open", lambda request, timeout: paths.append(urlsplit(request.full_url).path) or Answer())
    return paths


def _send(handler, action="", state=None, parameters=None, query=None, route="/calls/page/A", cls=Calls, consumed=None):
    with bound_request(MateuRequest(query_params=query or {})):
        return json.loads(handler.handle(RunActionRq(
            route=route, consumed_route=consumed or route, server_side_type=type_name(cls), action_id=action,
            component_state=state or {}, parameters=parameters or {},
        )).model_dump_json(by_alias=True))


@pytest.mark.parametrize("sealed", [False, True], ids=["bare", "with-the-page-seal"])
@pytest.mark.parametrize(("kind", "source"), [("data", ""), ("options", "option"), ("action", "call")])
@pytest.mark.parametrize("case", SPEC["calls"], ids=lambda c: c["name"])
def test_a_proxied_call_is_made_for_what_the_page_says(handler, asked, case, kind, source, sealed):
    state = _send(handler)["fragments"][0]["state"] if sealed else {}
    _send(handler, "__restfetch__", {**state, **case.get("state", {})},
          {"_sourceKind": kind, "_sourceId": source, **case.get("parameters", {})}, case.get("query"))
    assert asked == [case["asks"]]


def test_a_button_is_enabled_by_what_the_page_says(handler):
    drawn = _send(handler)["fragments"][0]["state"]
    for state in ({"status": "open"}, {**drawn, "status": "open"}, drawn, {}):
        with pytest.raises(UserFacingException, match="closed"):
            _send(handler, "pay", state)
    assert Calls.ran == 0
    reopened = _send(handler, "reopen", drawn)["fragments"][0]["state"]
    assert reopened["status"] == "open"
    _send(handler, "pay", reopened)
    assert Calls.ran == 1


@pytest.mark.parametrize("case", SPEC["derived"]["requests"], ids=lambda c: c["name"])
def test_what_a_pages_code_derives_from_its_address_is_of_that_address(handler, asked, case):
    def send(action="", state=None, parameters=None):
        return _send(handler, action, state, parameters, route="/calls/slot/1", cls=Derived)

    Derived.ran = 0
    state = send()["fragments"][0]["state"] if case["drawn"] else {}
    if not case["token"]:
        state.pop("_pageSeal", None)
    state.update(case["state"])
    try:
        send("__restfetch__", state, {"_sourceKind": "data"})
        assert asked == [SPEC["derived"]["asks"]]
    except UserFacingException as reload:
        assert "Reload" in str(reload)
        assert asked == []
    with pytest.raises(UserFacingException):
        send("pay", state)
    assert Derived.ran == 0
