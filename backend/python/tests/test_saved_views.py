"""Saved listing views kept on the server — mirrors Java's SavedViewsSyncTest."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuForbiddenException, MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core.saved_views import MAX_VIEWS_PER_LISTING, InMemorySavedViewStore  # noqa: E402
from mateu_ui.uidl import Identity, UserFacingException, app, ui  # noqa: E402

MODULE = sys.modules[__name__]


@ui("sv-app")
@app("Saved views")
class SavedViewsApp:
    pass


def handler(who, storage="server"):
    h = SyncHandler(MateuRegistry(MODULE))
    h.mapper.identity_provider = (lambda: Identity(name=who)) if who else None
    h.mapper.saved_views_storage = storage
    h.saved_view_store = STORE
    return h


STORE = InMemorySavedViewStore()


@pytest.fixture(autouse=True)
def fresh_store():
    global STORE
    STORE = InMemorySavedViewStore()


def run(who, action, parameters, storage="server"):
    return handler(who, storage).handle(
        RunActionRq(
            route="/sv-app",
            server_side_type=type_name(SavedViewsApp),
            action_id="_saved-views-" + action,
            parameters=parameters,
        )
    )


def views(increment):
    return increment.fragments[0].data["_savedViews"]


def test_save_list_delete_and_the_default_view():
    assert views(run("ana", "list", {"scope": "/orders"})) == []
    saved = views(run("ana", "save", {"scope": "/orders", "name": "  Open ACME  ", "values": {
        "searchText": "acme", "status": ["OPEN", "HELD"], "total_from": 100, "empty": ""}}))
    assert saved == [{"name": "Open ACME", "isDefault": False,
                      "values": {"searchText": "acme", "status": ["OPEN", "HELD"], "total_from": 100}}]
    run("ana", "save", {"scope": "/orders", "name": "Mine", "values": {"owner": "me"}})
    assert [v["isDefault"] for v in views(run("ana", "default", {"scope": "/orders", "name": "Mine"}))] == [False, True]
    assert [v["isDefault"] for v in views(run("ana", "default", {"scope": "/orders", "name": "Open ACME"}))] == [True, False]
    assert [v["isDefault"] for v in views(run("ana", "default", {"scope": "/orders", "name": None}))] == [False, False]
    run("ana", "save", {"scope": "/orders", "name": "Mine", "values": {"owner": "you"}})
    assert len(views(run("ana", "list", {"scope": "/orders"}))) == 2
    assert [v["name"] for v in views(run("ana", "delete", {"scope": "/orders", "name": "Mine"}))] == ["Open ACME"]
    assert views(run("ana", "list", {"scope": "/invoices"})) == []


def test_a_view_is_renamed_keeping_its_values_and_its_star():
    values = {"status": "OPEN", "_sort": ["total:descending"], "_columnOrder": ["total"], "_pageSize": 50}
    run("ana", "save", {"scope": "/orders", "name": "Big", "values": values})
    run("ana", "save", {"scope": "/orders", "name": "Other", "values": {"x": 1}})
    run("ana", "default", {"scope": "/orders", "name": "Big"})
    renamed = views(run("ana", "rename", {"scope": "/orders", "name": "Big", "newName": " Big orders "}))
    big = [v for v in renamed if v["name"] == "Big orders"]
    assert len(big) == 1 and big[0]["isDefault"] is True and big[0]["values"] == values
    assert all(v["name"] != "Big" for v in renamed)
    for parameters, message in [
        ({"scope": "/orders", "name": "Other", "newName": "Big orders"}, "A view with that name already exists."),
        ({"scope": "/orders", "name": "Gone", "newName": "X"}, "That view no longer exists."),
    ]:
        with pytest.raises(UserFacingException) as refused:
            run("ana", "rename", parameters)
        assert str(getattr(refused.value, "message", refused.value)) == message


def test_a_caller_never_sees_somebody_elses_views():
    run("ana", "save", {"scope": "/orders", "name": "Ana's", "values": {"searchText": "x"}})
    assert views(run("bob", "list", {"scope": "/orders", "owner": "ana"})) == []
    run("bob", "delete", {"scope": "/orders", "name": "Ana's"})
    assert len(views(run("ana", "list", {"scope": "/orders"}))) == 1


def test_anonymous_callers_and_browser_storage_are_refused():
    with pytest.raises(MateuForbiddenException):
        run(None, "list", {"scope": "/orders"})
    with pytest.raises(MateuForbiddenException):
        run("ana", "list", {"scope": "/orders"}, storage="browser")
    assert handler("ana").mapper.saved_views_on_server()
    assert not handler(None).mapper.saved_views_on_server()
    assert not handler("ana", "browser").mapper.saved_views_on_server()


@pytest.mark.parametrize("action,parameters,message", [
    ("save", {"scope": "/o", "name": " ", "values": {"a": "b"}}, "Give the view a name."),
    ("save", {"scope": "/o", "name": "x" * 101, "values": {"a": "b"}}, "That name is too long."),
    ("save", {"scope": "/o", "name": "E", "values": {"a": ""}}, "Apply some filters first."),
    ("save", {"scope": "/o", "name": "N", "values": {"a": {"b": 1}}}, "That view cannot be saved."),
    ("save", {"scope": "/o", "name": "H", "values": {"a": "y" * 2001}}, "That view cannot be saved."),
    ("list", {"scope": ""}, "Which listing?"),
    ("default", {"scope": "/o", "name": "Nope"}, "That view no longer exists."),
])
def test_what_the_browser_sends_is_checked(action, parameters, message):
    with pytest.raises(UserFacingException) as refused:
        run("ana", action, parameters)
    assert str(refused.value.message if hasattr(refused.value, "message") else refused.value) == message


def test_a_listing_keeps_at_most_fifty_views():
    for i in range(MAX_VIEWS_PER_LISTING):
        run("ana", "save", {"scope": "/many", "name": f"v{i}", "values": {"n": i}})
    with pytest.raises(UserFacingException):
        run("ana", "save", {"scope": "/many", "name": "one more", "values": {"n": 0}})
    assert len(views(run("ana", "save", {"scope": "/many", "name": "v0", "values": {"n": 99}}))) == MAX_VIEWS_PER_LISTING
