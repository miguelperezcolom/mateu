"""A field locked or hidden for the caller keeps its value whatever the name of the application's module is."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import collections_app  # noqa: E402
from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core.naming import is_of  # noqa: E402
from mateu_ui.uidl import Identity  # noqa: E402

SENT = {"comment": "mine", "secret": "SENT", "rate": "SENT"}


@pytest.mark.parametrize("route, view, action", [
    ("/collections-page", collections_app.CollectionsPage, "store"),
    ("/collections-staff/7/edit", collections_app.CollectionsStaff, "save"),
])
@pytest.mark.parametrize("role, got", [("staff", ("mine", "HUSH", "server")), ("boss", ("mine", "SENT", "SENT"))])
def test_an_object_takes_only_what_the_caller_may_write(route, view, action, role, got):
    collections_app.GOT.clear()
    handler = SyncHandler(MateuRegistry(collections_app), identity_provider=lambda: Identity(roles=(role,)))
    handler.handle(RunActionRq(
        route=route, consumed_route=route, server_side_type=type_name(view), action_id=action,
        component_state={"id": "7", "pay": SENT, **{f"pay-{k}": v for k, v in SENT.items()}},
    ))
    assert collections_app.GOT == [got]


def test_a_class_is_of_a_package_by_its_whole_name():
    assert is_of(collections_app.Pay, "collections_app") and not is_of(collections_app.Pay, "collections")
    assert is_of(__import__("collections").OrderedDict, "collections")
