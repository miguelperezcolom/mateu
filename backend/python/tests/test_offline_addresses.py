"""A change made offline of a record whose address is closed to its user is answered as rejected: the device keeps it
and says so. The other changes of the queue are judged one by one."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import offline_fixtures as fx  # noqa: E402
from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, idempotency_keys, offline, type_name  # noqa: E402
from mateu_ui.uidl import Identity, app, eyes_only, menu_item, ui  # noqa: E402
from mateu_ui.uidl import offline as offline_screen  # noqa: E402
from test_offline_sync_corpus import _client, answer  # noqa: E402


@pytest.mark.parametrize("op", ["update", "delete"])
@pytest.mark.parametrize("at", [f"jobs/{fx.J1}", "jobs/:id", "jobs/:id/edit"])
def test_a_change_of_a_record_closed_to_its_user_is_rejected(op, at, tmp_path, monkeypatch):
    (tmp_path / "routes.yaml").write_text(
        f"type: Routes\nroutes:\n  - {{route: '{at}', access: {{roles: [boss]}}}}\n", encoding="utf-8"
    )
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    fx.reset()
    offline.reset()
    idempotency_keys.clear()

    def push(who: str, key: str, version: int) -> dict:
        change = {"op": op, "key": key, "baseVersion": version, "changeId": f"{op}-{who}-{key}"}
        if op == "update":
            change |= {"record": {"title": "Changed", "customer": "C"}, "changedFields": {"title": "Changed"}}
        return answer(_client(), {"as": who, "action": "_offline-push", "parameters": {"dataset": "jobs", "change": change}})

    if at == "jobs/:id/edit" and op == "delete":
        assert push("staff", fx.J1, 3)["result"] == "accepted"
        return
    assert push("staff", fx.J1, 3) == {"result": "rejected", "message": "You are not allowed to do this.", "fieldErrors": {}}
    assert fx.JOBS[fx.J1].title == "Fix pump"
    # nor under another way to write its id that the list understands
    monkeypatch.setattr(fx.Jobs, "get", lambda self, id_: fx.JOBS.get(id_.strip()))
    assert push("staff", f" {fx.J1}", 3)["result"] == "rejected"
    assert push("staff", fx.J2, 0)["result"] == ("accepted" if at == f"jobs/{fx.J1}" else "rejected")
    assert push("boss", fx.J1, 3)["result"] == "accepted"
    offline.reset()
    fx.reset()


@pytest.fixture
def pull(tmp_path, monkeypatch):
    fx.reset()
    offline.reset()

    def ask(who: str, cursor=None, closed: str | None = f"jobs/{fx.J1}", dataset: str = "jobs") -> dict:
        (tmp_path / "routes.yaml").write_text(
            "type: Routes\nroutes:\n" + (f"  - {{route: '{closed}', access: {{roles: [boss]}}}}\n" if closed else "  []\n"),
            encoding="utf-8",
        )
        monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
        parameters = {"dataset": dataset, "cursor": cursor}
        client = _client()
        from test_offline_sync_corpus import _CALLER
        from mateu_ui.uidl import Identity

        _CALLER["identity"] = Identity(name=who, roles=(who,))
        body = client.post("/mateu/v3/sync/", json={
            "route": "", "consumedRoute": "", "serverSideType": offline_shell(), "actionId": "_offline-pull",
            "initiatorComponentId": "app", "componentState": {}, "parameters": parameters}).json()
        return next(iter(body["fragments"][0]["data"].values()))

    yield ask
    offline.reset()
    fx.reset()


def offline_shell() -> str:
    from mateu_ui.core import type_name

    return type_name(fx.Shell)


def _keys(page: dict) -> list:
    return [r["id"] for r in page["upserts"]]


def test_a_device_is_not_sent_the_records_closed_to_its_user(pull):
    staff = pull("staff")
    assert _keys(staff) == [fx.J2, fx.J3] and fx.J1 not in str(staff) and staff["deletedKeys"] == []
    again = pull("staff", staff["nextCursor"])
    assert (again["upserts"], again["resetRequired"], again["nextCursor"]) == ([], False, staff["nextCursor"])
    # nor is it told that one of them changed
    fx.JOBS[fx.J1].title = "Changed"
    assert pull("staff", staff["nextCursor"]) == again
    fx.JOBS[fx.J2].title = "Changed"
    assert _keys(pull("staff", staff["nextCursor"])) == [fx.J2, fx.J3]


def test_a_role_taken_away_and_given_back_takes_the_record_and_brings_it(pull):
    boss = pull("boss")
    assert _keys(boss) == [fx.J1, fx.J2, fx.J3]
    taken = pull("staff", boss["nextCursor"])
    assert taken["resetRequired"] and _keys(taken) == [fx.J2, fx.J3] and fx.J1 not in str(taken)
    back = pull("boss", taken["nextCursor"])
    assert back["resetRequired"] and _keys(back) == [fx.J1, fx.J2, fx.J3]


@pytest.mark.parametrize("who, closed", [("boss", "jobs/:id"), ("staff", "other/:id"), ("staff", "parts/:id"), ("staff", "jobs/:id/edit"),
                                         ("staff", "jobs/new")])
def test_who_has_nothing_closed_gets_the_same_as_ever(pull, who, closed):
    first = pull(who, closed=closed)
    assert first == pull(who, closed=None)
    assert "~" not in first["nextCursor"]
    again = pull(who, first["nextCursor"], closed=closed)
    assert (again["upserts"], again["resetRequired"]) == ([], False)


def test_a_source_that_says_who_holds_it_decides(pull, monkeypatch):
    monkeypatch.setattr(fx.JobsSync, "__mateu_eyes_only__", None, raising=False)
    eyes_only(roles=["staff"])(fx.JobsSync)
    assert _keys(pull("staff")) == [fx.J1, fx.J2, fx.J3]


def test_a_dataset_for_a_role_waits_for_its_user_to_sign_in(monkeypatch):
    from test_offline_sync_corpus import _CALLER

    fx.reset()
    offline.reset()
    monkeypatch.setattr(fx.JobsSync, "__mateu_eyes_only__", None, raising=False)
    eyes_only(roles=["staff"])(fx.JobsSync)
    client = _client()

    def ask(who: str | None, action: str, **parameters):
        _CALLER["identity"] = Identity(name=who, roles=(who,)) if who else None
        return client.post("/mateu/v3/sync/", json={
            "route": "", "consumedRoute": "", "serverSideType": offline_shell(), "actionId": action,
            "initiatorComponentId": "app", "componentState": {}, "parameters": parameters})

    def offered(who: str | None) -> tuple:
        manifest = ask(who, "_offline-manifest").json()["fragments"][0]["data"]["_offline_manifest"]
        return "jobs" in [d["name"] for d in manifest["datasets"]], manifest.get("signedOut")

    assert [offered("staff"), offered("other"), offered(None)] == [(True, None), (False, None), (False, True)]
    change = {"op": "delete", "key": fx.J1, "baseVersion": 3, "changeId": "waits"}
    for action, parameters in {"_offline-push": {"change": change}, "_offline-upload-ticket": {"field": "photo"}, "_offline-pull": {}}.items():
        said = [ask(who, action, dataset=of, **parameters).status_code for who, of in ((None, "jobs"), ("other", "jobs"), (None, "nothing"))]
        assert said == [401, 403, 403], action
    assert fx.J1 in fx.JOBS
    _CALLER["identity"] = None
    offline.reset()
    fx.reset()


# the same dataset in two apps, each with a list of its own


@ui("front")
@app("Front")
class Front:
    @menu_item
    def jobs(self) -> fx.Jobs: ...


@ui("front-jobs")
@offline_screen(dataset="jobs")
class FrontJobs(fx.Jobs):
    pass


@ui("back")
@app("Back")
class Back:
    @menu_item
    def tasks(self) -> FrontJobs: ...


@pytest.mark.parametrize("closed, sent", [
    ([f"jobs/{fx.J1}"], True),  # the other list opens it
    ([f"jobs/{fx.J1}", f"front-jobs/{fx.J1}"], False),
])
def test_the_app_that_is_asked_decides_nothing(closed, sent, tmp_path, monkeypatch):
    (tmp_path / "routes.yaml").write_text(
        "type: Routes\nroutes:\n" + "".join(f"  - {{route: '{at}', access: {{roles: [boss]}}}}\n" for at in closed), encoding="utf-8"
    )
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    fx.reset()
    offline.reset()
    idempotency_keys.clear()
    handler = SyncHandler(
        MateuRegistry(Front, Back, fx.Jobs, FrontJobs, fx.JobsSync),
        identity_provider=lambda: Identity(name="staff", roles=("staff",)),
    )

    def ask(app_cls, action, **parameters):
        out = handler.handle(RunActionRq(
            route="", consumed_route="", server_side_type=type_name(app_cls), action_id=action,
            initiator_component_id="app", parameters={"dataset": "jobs", **parameters}))
        return next(iter(out.model_dump(by_alias=True, mode="json")["fragments"][0]["data"].values()))

    for app_cls in (Front, Back):
        assert (fx.J1 in _keys(ask(app_cls, "_offline-pull", cursor=None))) is sent
        change = {"op": "update", "key": fx.J1, "baseVersion": fx.JOBS[fx.J1].version, "changeId": f"two-{app_cls.__name__}",
                  "record": {"title": "Changed", "customer": "C"}, "changedFields": {"title": "Changed"}}
        assert ask(app_cls, "_offline-push", change=change)["result"] == ("accepted" if sent else "rejected")
    offline.reset()
    fx.reset()
