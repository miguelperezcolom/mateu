"""Offline sync, the edges of the server side: manifest resolution when producers are broken or
incomplete, offline.yaml files that cannot be read, the gates of every action, pull paging and
cursors, the Crud adapter's conflict/gone paths and the one-time startup warnings."""

import logging
import sys
from pathlib import Path
from typing import Annotated

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import pytest  # noqa: E402

import offline_fixtures as fx  # noqa: E402
from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, offline, type_name  # noqa: E402
from mateu_ui.core.action_guard import MateuForbiddenException  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    ChangeOp,
    ConflictPolicy,
    Crud,
    Lookup,
    OfflineDatasetDefinition,
    OfflineDatasetSupplier,
    OfflineManifest,
    OfflineManifestSupplier,
    Preload,
    PushOutcome,
    RecordChange,
    RestOptions,
    SyncDirection,
    SyncPage,
    SyncSource,
    UserFacingException,
    app,
    menu_item,
    offline as offline_screen,
    offline_dataset,
    ui,
)


def handler(*classes, identity=None) -> SyncHandler:
    offline.reset()
    return SyncHandler(MateuRegistry(*classes), identity_provider=lambda: identity)


def run(h: SyncHandler, app_cls, action: str, **parameters):
    increment = h.handle(
        RunActionRq.model_validate({
            "route": "", "consumedRoute": "", "serverSideType": type_name(app_cls), "actionId": action,
            "initiatorComponentId": "app", "parameters": parameters,
        }),
        "",
    )
    return next(iter(increment.fragments[0].data.values()))


@pytest.fixture(autouse=True)
def _no_specs(monkeypatch, tmp_path):
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path / "none"))
    fx.reset()


def warnings(caplog) -> str:
    return "\n".join(r.getMessage() for r in caplog.records if r.name == "mateu.offline")


# ------------------------------------------------------------------ fixtures of these tests


class Thing:
    id: str | None = None
    name: str | None = None
    customer_id: Annotated[str | None, Lookup()] = None
    part_id: Annotated[str | None, RestOptions(source="things-parts")] = None


class Counted:
    """A record keyed by a number."""

    id: int | None = None
    label: str | None = None


class PagedSource(SyncSource):
    """A source that pages by its cursor and answers more than its dataset's maxRecords."""

    record_type = fx.Part
    calls: list = []

    def pull(self, cursor, limit):
        PagedSource.calls.append((cursor, limit))
        if cursor == "end":
            return None  # nothing to say: answered as unchanged
        parts = [fx._part(f"q{i}", f"Q{i}", i) for i in range(5)]
        return SyncPage(upserts=parts, deleted_keys=["gone-1"], next_cursor="end", more=True, reset_required=False)

    def estimate(self):
        raise RuntimeError("no idea")


class BrokenSource(SyncSource):
    def __init__(self):
        raise RuntimeError("cannot be built")


class NumberedSource(SyncSource):
    record_type = Counted

    def push(self, change):
        return PushOutcome.rejected("nope")


class OddOutcomeSource(SyncSource):
    record_type = dict

    def push(self, change):
        return "something else"


class ConflictingSource(SyncSource):
    record_type = dict

    def push(self, change):
        return PushOutcome.conflict({"id": change.key, "b": 2, "a": 1}, 9)


class Suppliers(OfflineDatasetSupplier):
    def datasets(self):
        return [
            OfflineDatasetDefinition.down("paged", PagedSource, max_records=3),
            OfflineDatasetDefinition.up("numbered", "numberedSource"),
            OfflineDatasetDefinition.both("maps", OddOutcomeSource(), key="id"),
            OfflineDatasetDefinition.both("conflicting", ConflictingSource()),
            OfflineDatasetDefinition.down("unknown-source", "no.such.Source"),
        ]


class FailingSupplier(OfflineDatasetSupplier):
    def datasets(self):
        raise RuntimeError("supplier down")


@ui("things")
@offline_screen(dataset="things")
class Things(Crud[Thing]):
    def fetch(self, search):
        return []


@ui("edge/inside")
@offline_screen(dataset="paged")
class Inside:
    pass


@ui("edge")
@app("Edges")
class EdgeApp:
    @menu_item
    def things(self) -> Things:
        return Things()


class BrokenManifestApp(OfflineManifestSupplier):
    def offline(self):
        raise RuntimeError("manifest down")


BrokenManifestApp = app("Broken")(ui("broken")(BrokenManifestApp))


class AuthoredApp(OfflineManifestSupplier):
    def offline(self):
        return (
            OfflineManifest.builder()
            .dataset(OfflineDatasetDefinition("", SyncDirection.DOWN, "pagedSource"))
            .dataset(OfflineDatasetDefinition("nodirection", None, "pagedSource"))  # type: ignore[arg-type]
            .dataset(OfflineDatasetDefinition("things", SyncDirection.BOTH, Things, covers=("Thing", "NoSuchType")))
            .dataset(OfflineDatasetDefinition("things-parts", SyncDirection.DOWN, "pagedSource"))
            .screen("/things", "things")
            .screen("/ghost", "ghost")
            .screen("", "things")
            .build()
        )


AuthoredApp = app("Authored")(ui("authored")(AuthoredApp))

EDGE = [EdgeApp, Things, Inside, PagedSource, NumberedSource, OddOutcomeSource, ConflictingSource,
        Suppliers, FailingSupplier, BrokenSource, BrokenManifestApp, AuthoredApp, Thing]


@offline_dataset(name="broken", direction=SyncDirection.DOWN)
class DecoratedBroken(BrokenSource):
    pass


# ------------------------------------------------------------------ helpers of the module


def test_the_small_helpers_read_every_spelling():
    assert offline.enum_of(Preload, "wifi-only") is Preload.WIFI_ONLY
    assert offline.enum_of(Preload, Preload.ON_DEMAND) is Preload.ON_DEMAND
    assert offline.enum_of(Preload, "  ") is None
    assert offline.enum_of(Preload, "sometimes") is None
    assert offline.normalise(None) == "/"
    assert offline.normalise("///") == "/"
    assert offline.normalise("a/b/") == "/a/b"
    assert offline.seconds("P1W") == 604800
    assert offline.seconds("30m") == 1800
    assert offline.seconds("45s") == 45
    assert offline.seconds("P") is None
    assert offline.schema_of("not a type") == ""
    assert offline.is_offline_action("_offline-pull")
    assert not offline.is_offline_action("_offline-other")
    assert not offline.is_template(offline.TEMPLATE_ID)  # only inside a pack's sub-request


# ------------------------------------------------------------------ manifest resolution


def test_broken_producers_are_warned_once_and_left_out(caplog):
    caplog.set_level(logging.WARNING, logger="mateu.offline")
    h = handler(*EDGE, DecoratedBroken)
    manifest = run(h, EdgeApp, offline.MANIFEST)
    names = [d["name"] for d in manifest["datasets"]]
    assert "paged" in names and "numbered" in names and "maps" in names
    assert "unknown-source" not in names and "broken" not in names
    paged = next(d for d in manifest["datasets"] if d["name"] == "paged")
    assert paged["estimatedRecords"] is None  # a failing estimate is only a missing hint
    assert paged["maxRecords"] == 3
    numbered = next(d for d in manifest["datasets"] if d["name"] == "numbered")
    assert numbered["canCreateOffline"] is False
    text = warnings(caplog)
    assert "supplier down" in text
    assert "could not be instantiated" in text
    assert "is no SyncSource nor Crud class" in text
    assert "cannot create records offline" in text
    # the screens the app reaches: its menu entry and a @ui class under its mount
    routes = {r["route"]: r["dataset"] for r in manifest["routes"]}
    assert routes["/inside"] == "paged"
    assert "/things" not in routes  # no dataset 'things' in the derived half


def test_an_authored_manifest_skips_what_it_cannot_use(caplog):
    caplog.set_level(logging.WARNING, logger="mateu.offline")
    h = handler(*EDGE)
    manifest = run(h, AuthoredApp, offline.MANIFEST)
    names = [d["name"] for d in manifest["datasets"]]
    assert names == ["things", "things-parts"]
    assert [r["route"] for r in manifest["routes"]] == ["/things"]
    text = warnings(caplog)
    assert "has no name" in text
    assert "has no direction" in text
    assert "NoSuchType, which is no class" in text
    assert "/ghost names the dataset ghost" in text
    # the lookup no dataset answers is warned; the REST source a pulled dataset is named like is not
    assert "the options of customer_id" in text
    assert "the options of part_id" not in text
    pack = run(h, AuthoredApp, offline.PACK, route="/things")
    assert pack["lookups"]["partId"]["dataset"] == "things-parts"
    assert pack["lookups"]["partId"]["labelField"] == "name"
    assert "customerId" not in pack["lookups"]


def test_a_manifest_supplier_that_fails_leaves_the_derived_half(caplog):
    caplog.set_level(logging.WARNING, logger="mateu.offline")
    manifest = run(handler(*EDGE), BrokenManifestApp, offline.MANIFEST)
    assert "paged" in [d["name"] for d in manifest["datasets"]]
    assert "manifest down" in warnings(caplog)


def test_a_broken_manifest_never_breaks_the_app_shell(monkeypatch, caplog):
    caplog.set_level(logging.WARNING, logger="mateu.offline")
    h = handler(*EDGE)

    def boom(*_):
        raise RuntimeError("resolution failed")

    monkeypatch.setattr(offline, "_resolve", boom)
    assert offline.any_held_by(h, EdgeApp) is False
    assert "resolution failed" in warnings(caplog)


def test_unreadable_and_foreign_yaml_files_are_skipped(monkeypatch, tmp_path, caplog):
    caplog.set_level(logging.WARNING, logger="mateu.offline")
    specs = tmp_path / "specs"
    (specs / "deep").mkdir(parents=True)
    (specs / "offline.yaml").write_text(  # the conventional file needs no type:
        "datasets:\n"
        "  - not a map\n"
        "  - name: paged\n"
        "    direction: down\n"
        "    source: pagedSource\n"
        "    maxRecords: -4\n"
        "    fileFields: photo\n"
        "    covers: []\n"
        "screens:\n"
        "  - just text\n"
        "  - route: /paged\n"
        "    dataset: paged\n",
        encoding="utf-8",
    )
    (specs / "deep" / "broken.yaml").write_text("type: Offline\ndatasets: [unclosed\n", encoding="utf-8")
    (specs / "deep" / "list.yaml").write_text("- type: Offline\n", encoding="utf-8")
    (specs / "deep" / "routes.yaml").write_text("type: Routes\nroutes: []\n", encoding="utf-8")
    (specs / "notes.txt").write_text("type: Offline\n", encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(specs))
    files = [path for path, _ in offline.offline_files()]
    assert files == ["offline.yaml"]
    assert "Failed to read deep/broken.yaml" in warnings(caplog)
    manifest = run(handler(*EDGE), EdgeApp, offline.MANIFEST)
    paged = next(d for d in manifest["datasets"] if d["name"] == "paged")
    assert paged["maxRecords"] == 10000
    assert paged["fileFields"] == ["photo"]
    assert {"route": "/paged", "dataset": "paged"} in manifest["routes"]


def test_a_missing_specs_directory_has_no_files(tmp_path):
    assert offline.offline_files(tmp_path / "nowhere") == []


# ------------------------------------------------------------------ pull


def test_a_pull_is_capped_at_max_records_and_paged_by_the_cursor(monkeypatch, caplog):
    caplog.set_level(logging.WARNING, logger="mateu.offline")
    monkeypatch.setenv(offline.MAX_PAGE_SIZE_ENV, "2")
    PagedSource.calls.clear()
    h = handler(*EDGE)
    first = run(h, EdgeApp, offline.PULL, dataset="paged", limit="nonsense")
    assert [r["id"] for r in first["upserts"]] == ["q0", "q1", "q2"]
    assert first["more"] is False  # cut at maxRecords: the device stops asking
    assert first["deletedKeys"] == ["gone-1"]
    assert "more than its maxRecords" in warnings(caplog)
    unchanged = run(h, EdgeApp, offline.PULL, dataset="paged", cursor="end", limit=0)
    assert unchanged == {"upserts": [], "deletedKeys": [], "nextCursor": "end", "more": False,
                         "resetRequired": False, "versionField": None}
    run(h, EdgeApp, offline.PULL, dataset="paged", limit=900)
    assert PagedSource.calls == [(None, 2), ("end", 2), (None, 2)]  # capped by the max page size


def test_an_unreadable_max_page_size_falls_back(monkeypatch):
    monkeypatch.setenv(offline.MAX_PAGE_SIZE_ENV, "many")
    assert offline._max_page_size() == 1000
    assert offline._limit_of(None) == offline.DEFAULT_LIMIT
    assert offline._limit_of(-3) == offline.DEFAULT_LIMIT


def test_a_crud_pull_answers_nothing_new_on_its_own_cursor():
    h = handler(*fx.SOURCES)
    first = run(h, fx.Shell, offline.PULL, dataset="parts")
    again = run(h, fx.Shell, offline.PULL, dataset="parts", cursor=first["nextCursor"])
    assert again["upserts"] == [] and again["resetRequired"] is False


# ------------------------------------------------------------------ push


def _push(h, app_cls, dataset, **change):
    return run(h, app_cls, offline.PUSH, dataset=dataset, change=change)


def test_a_malformed_change_is_refused_with_its_reason():
    h = handler(*fx.SOURCES)
    with pytest.raises(UserFacingException, match="Which change"):
        run(h, fx.Shell, offline.PUSH, dataset="jobs", change="not a map")
    with pytest.raises(UserFacingException, match="says nothing"):
        _push(h, fx.Shell, "jobs", key=fx.J1)
    with pytest.raises(UserFacingException, match="Unknown change"):
        _push(h, fx.Shell, "jobs", key=fx.J1, op="upsert")
    with pytest.raises(UserFacingException, match="names no record"):
        _push(h, fx.Shell, "jobs", key="  ", op="update")


def test_the_crud_adapter_answers_conflicts_and_gone_records():
    h = handler(*fx.SOURCES)
    stale_delete = _push(h, fx.Shell, "jobs", key=fx.J1, op="delete", baseVersion=1)
    assert stale_delete["result"] == "conflict" and stale_delete["currentVersion"] == 3
    assert fx.J1 in fx.JOBS
    gone = _push(h, fx.Shell, "jobs", key="0190a8a8-0000-7000-8000-00000000ffff", op="delete")
    assert gone == {"result": "accepted", "newVersion": None, "stored": None}
    missing = _push(h, fx.Shell, "jobs", key="0190a8a8-0000-7000-8000-00000000ffff", op="update",
                    record={"title": "x"}, changedFields={"title": "x"})
    assert missing["result"] == "rejected" and missing["message"] == offline.GONE
    textual = _push(h, fx.Shell, "jobs", key=fx.J2, op="update", record={"title": "Y"},
                    changedFields={"title": "Y"}, baseVersion="0", madeAt="not a date")
    assert textual["result"] == "accepted" and textual["newVersion"] == 1


def test_map_records_and_odd_outcomes():
    h = handler(*EDGE)
    with pytest.raises(RuntimeError, match="answered no outcome"):
        _push(h, EdgeApp, "maps", key="m1", op="update", record={"a": 1})
    conflict = _push(h, EdgeApp, "conflicting", key="c1", op="update", record={"a": 1},
                     changedFields={"a": 1}, madeAt="2026-11-29T10:00:00Z")
    assert conflict == {"result": "conflict", "current": {"a": 1, "b": 2, "id": "c1"}, "currentVersion": 9}
    rejected = _push(h, EdgeApp, "numbered", key="7", op="update", record={"label": "x"})
    assert rejected == {"result": "rejected", "message": "nope", "fieldErrors": {}}
    with pytest.raises(MateuForbiddenException):
        _push(h, EdgeApp, "numbered", key="7", op="create", record={"label": "x"})


def test_a_read_only_crud_refuses_offline_writes_and_packs_none():
    @ui("ro")
    @offline_screen(dataset="ro")
    class ReadOnlyThings(Crud[Thing]):
        def can_edit(self):
            return False

        def can_create(self):
            return False

        def can_delete(self):
            return False

        def fetch(self, search):
            return []

    @ui("roapp")
    @app("RO")
    class RoApp(OfflineManifestSupplier):
        def offline(self):
            return (OfflineManifest.builder()
                    .dataset(OfflineDatasetDefinition("ro", SyncDirection.BOTH, ReadOnlyThings))
                    .screen("/ro", "ro").build())

    h = handler(RoApp, ReadOnlyThings, Thing)
    with pytest.raises(MateuForbiddenException):
        _push(h, RoApp, "ro", key="0190a8a8-0000-7000-8000-0000000000aa", op="update", record={"name": "x"})
    pack = run(h, RoApp, offline.PACK, route="/ro")
    assert pack["offlineActions"] == ["search", "view"]
    assert pack["edit"] is None and pack["create"] is None


# ------------------------------------------------------------------ pack


def test_a_pack_of_a_dataset_the_caller_may_not_hold_is_refused():
    @ui("payapp")
    @app("Pay")
    class PayApp(OfflineManifestSupplier):
        def offline(self):
            return OfflineManifest.builder().screen("/pay", "payroll").build()

    h = handler(PayApp, *fx.SOURCES)
    assert run(h, PayApp, offline.MANIFEST)["routes"] == []
    with pytest.raises(MateuForbiddenException):
        run(h, PayApp, offline.PACK, route="/pay")
    with pytest.raises(UserFacingException):
        run(h, PayApp, offline.PACK)


def test_the_corpus_type_names_and_label_fields():
    class Shapes:
        flag: bool = False
        maybe: bool | None = None
        count: int = 0
        amount: float | None = None
        when: "object" = None
        tags: list[str] = []

    fields = {f.name: f for f in offline._fields(Shapes)}
    assert offline.corpus_type(fields["flag"], Shapes) == "booleanPrimitive"
    assert offline.corpus_type(fields["maybe"], Shapes) == "boolean"
    assert offline.corpus_type(fields["count"], Shapes) == "integerPrimitive"
    assert offline.corpus_type(fields["amount"], Shapes) == "number"
    assert offline.corpus_type(fields["tags"], Shapes) == "array"
    numbered = offline.Dataset(OfflineDatasetDefinition("n", SyncDirection.DOWN, None), None, Counted, "id",
                               None, False, "", "")
    assert offline.label_field_of(numbered) == "label"
    keyed_only = offline.Dataset(OfflineDatasetDefinition("k", SyncDirection.DOWN, None), None, dict, "id",
                                 None, False, "", "")
    assert offline.label_field_of(keyed_only) == "id"


def test_record_change_and_outcomes_carry_what_they_were_given():
    change = RecordChange(key="k", op=ChangeOp.UPDATE, record=None, changed_fields={"a": 1},
                          base_version=2, made_at=None, change_id="c")
    assert change.changed_fields == {"a": 1}
    assert PushOutcome.accepted().new_version is None
    assert ConflictPolicy.MERGE_FIELDS.value == "mergeFields"


# ------------------------------------------------------------------ outside a request, and the pack's walks


def test_the_crud_adapter_works_outside_a_request_too():
    source = offline.CrudSyncSource(fx.Jobs())
    page = source.pull(None, 10)
    assert len(page.upserts) == 3 and page.reset_required
    assert source.pull(page.next_cursor, 10).upserts == []
    change = RecordChange(key=fx.J3, op=ChangeOp.UPDATE, record=None, changed_fields={"title": "Boiler"},
                          base_version=None, made_at=None, change_id=None)
    outcome = source.push(change)
    assert outcome.new_version == 2 and fx.JOBS[fx.J3].title == "Boiler"
    assert offline._attr({"createdBy": "x"}, "created_by") == "x"
    assert offline._attr(None, "x") is None
    assert offline._stale({"v": None}, "v", 1) is False
    assert offline._stale({"v": "a"}, "v", "b") is True


def test_the_pack_walks_find_the_mediator_the_rows_and_the_filters():
    answer = {
        "fragments": [
            "not a fragment",
            {"component": "nope"},
            {"state": {"_route": "list"},
             "component": {"children": [{"metadata": {"type": "App", "variant": "MEDIATOR", "homeRoute": "/x"}}]}},
        ],
    }
    home = offline._mediator_home(answer)
    assert home["homeRoute"] == "/x" and home["_state"] == {"_route": "list"}
    assert offline._mediator_home({"fragments": []}) is None
    listing = {"a": [{"page": {"content": [1, 2], "totalElements": 2}}],
               "b": {"type": "Crud", "filters": [{"fieldId": "due_from"}, {"fieldId": "due_to"}, "odd"]}}
    offline._strip_rows(listing)
    assert listing["a"][0]["page"] == {"content": [], "totalElements": 0}
    filters = offline._filters_of([listing])
    assert offline._index_fields(filters) == ["due"]
    assert offline._filters_of({"x": 1}) is None
    deep: dict = {}
    node = deep
    for _ in range(70):
        node["n"] = {}
        node = node["n"]
    node.update({"type": "Crud", "filters": []})
    assert offline._filters_of(deep) is None  # beyond the walk's depth
    offline._strip_rows(deep)


def test_a_screen_that_fails_to_load_packs_no_template(monkeypatch):
    h = handler(*fx.SOURCES)

    def failing(*_args, **_kwargs):
        raise RuntimeError("no screen")

    monkeypatch.setattr(h, "handle", failing)
    rq = RunActionRq.model_validate({"route": "", "actionId": offline.PACK, "initiatorComponentId": "app"})
    assert offline._load(h, rq, "/jobs", False) is None


def test_the_build_id_falls_back_when_its_provider_fails():
    h = handler(*fx.SOURCES)

    def broken():
        raise RuntimeError("no build")

    h.build_id_provider = broken
    assert isinstance(offline._build_id(h), str)
