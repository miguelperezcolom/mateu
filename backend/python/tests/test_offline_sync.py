"""Offline operation + sync, the server side (mirrors Java's OfflineSyncSyncTest and
OfflineManifestSourcesSyncTest): the manifest's producers and their precedence (offline.yaml > the
app's supplier > dataset suppliers > decorated sources), the startup warnings, the AppMetadata
flag, the Crud adapter's cursor and the pack's empty template record."""

import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import pytest  # noqa: E402

import offline_fixtures as fx  # noqa: E402
from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, offline, type_name  # noqa: E402
from mateu_ui.core.action_guard import MateuForbiddenException  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Identity,
    OfflineDatasetDefinition,
    OfflineDatasetSupplier,
    OfflineManifest,
    OfflineManifestSupplier,
    Preload,
    SyncDirection,
    app,
    ui,
)


def handler(*sources, identity=None) -> SyncHandler:
    offline.reset()
    return SyncHandler(MateuRegistry(*sources), identity_provider=lambda: identity)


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


def names(manifest) -> list:
    return [d["name"] for d in manifest["datasets"]]


def test_the_decorated_sources_and_the_menu_screens_make_the_manifest():
    m = run(handler(*fx.SOURCES), fx.Shell, offline.MANIFEST)
    assert names(m) == ["jobs", "parts", "readings", "inspections"]
    assert m["routes"] == [{"route": "/jobs", "dataset": "jobs"}, {"route": "/parts", "dataset": "parts"}]


def test_offline_yaml_wins_and_only_its_datasets_travel(monkeypatch, tmp_path):
    specs = tmp_path / "specs"
    specs.mkdir()
    (specs / "offline.yaml").write_text(
        "type: Offline\n"
        "datasets:\n"
        "  - name: parts\n"
        "    direction: down\n"
        "    source: partsSync\n"
        "    preload: wifiOnly\n"
        "    keepFor: 12h\n"
        "  - name: catalogue\n"
        "    direction: DOWN\n"
        "    source: offline_fixtures.Parts\n"
        "screens:\n"
        "  - route: /catalogue\n"
        "    dataset: catalogue\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("MATEU_SPECS_DIR", str(specs))
    m = run(handler(*fx.SOURCES), fx.Shell, offline.MANIFEST)
    # authored: parts + catalogue; the derived jobs is named by a menu screen, so it travels too
    assert names(m) == ["jobs", "parts", "catalogue"]
    parts = next(d for d in m["datasets"] if d["name"] == "parts")
    assert (parts["preload"], parts["keepForSeconds"]) == ("wifiOnly", 43200)
    assert {"route": "/catalogue", "dataset": "catalogue"} in m["routes"]


def test_a_yaml_of_another_mount_does_not_apply(monkeypatch, tmp_path):
    specs = tmp_path / "specs"
    specs.mkdir()
    (specs / "offline.yaml").write_text(
        "type: Offline\nmount: /elsewhere\ndatasets:\n  - name: parts\n    direction: down\n"
        "    source: partsSync\n    preload: onDemand\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("MATEU_SPECS_DIR", str(specs))
    m = run(handler(*fx.SOURCES), fx.Shell, offline.MANIFEST)
    assert next(d for d in m["datasets"] if d["name"] == "parts")["preload"] == "always"


class ExtraDatasets(OfflineDatasetSupplier):
    def datasets(self):
        return [OfflineDatasetDefinition.down("parts", fx.Parts, preload=Preload.ON_DEMAND)]


@ui("supplied")
@app("Supplied")
class SuppliedApp(OfflineManifestSupplier):
    def offline(self):
        return (
            OfflineManifest.builder()
            .dataset(OfflineDatasetDefinition.down("parts", fx.PartsSync, preload=Preload.WIFI_ONLY))
            .screen("/stock", "parts")
            .build()
        )


@ui("plain")
@app("Plain")
class PlainApp:
    pass


def test_a_dataset_supplier_replaces_a_decorated_source_by_name():
    m = run(handler(fx.Shell, fx.Jobs, fx.Parts, fx.PartsSync, ExtraDatasets), fx.Shell, offline.MANIFEST)
    assert next(d for d in m["datasets"] if d["name"] == "parts")["preload"] == "onDemand"


def test_the_app_supplier_wins_over_the_suppliers_and_yaml_over_it(monkeypatch, tmp_path):
    sources = (SuppliedApp, fx.Parts, fx.PartsSync, ExtraDatasets)
    m = run(handler(*sources), SuppliedApp, offline.MANIFEST)
    assert names(m) == ["parts"]
    assert m["datasets"][0]["preload"] == "wifiOnly"
    assert m["routes"] == [{"route": "/stock", "dataset": "parts"}]
    specs = tmp_path / "specs"
    specs.mkdir()
    (specs / "field.yaml").write_text(
        "type: Offline\nmount: /supplied\ndatasets:\n  - name: parts\n    direction: down\n"
        "    source: offline_fixtures.PartsSync\n    preload: always\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("MATEU_SPECS_DIR", str(specs))
    m = run(handler(*sources), SuppliedApp, offline.MANIFEST)
    assert m["datasets"][0]["preload"] == "always"


def test_a_key_that_is_no_uuid_warns_once_at_resolution(caplog):
    with caplog.at_level(logging.WARNING, logger="mateu.offline"):
        h = handler(*fx.SOURCES)
        offline.resolve(h, fx.Shell)
        offline.invalidate(h)
        offline.resolve(h, fx.Shell)
    texts = [r.getMessage() for r in caplog.records if "cannot create records offline" in r.getMessage()]
    assert len(texts) == 1 and "readings" in texts[0]


def test_the_app_says_whether_it_works_offline():
    h = handler(*fx.SOURCES)
    meta = h.mapper.map_app(fx.Shell, "").metadata
    assert meta.offline is True
    plain = handler(PlainApp).mapper.map_app(PlainApp, "").metadata
    assert plain.offline is False


def test_only_a_manager_may_hold_payroll():
    assert "payroll" not in names(run(handler(*fx.SOURCES), fx.Shell, offline.MANIFEST))
    manager = handler(*fx.SOURCES, identity=Identity(name="m", roles=("manager",)))
    assert "payroll" in names(run(manager, fx.Shell, offline.MANIFEST))
    with pytest.raises(MateuForbiddenException):
        run(handler(*fx.SOURCES), fx.Shell, offline.PULL, dataset="payroll")


def test_an_unchanged_crud_answers_nothing_on_its_cursor():
    h = handler(*fx.SOURCES)
    first = run(h, fx.Shell, offline.PULL, dataset="parts")
    assert first["resetRequired"] and len(first["upserts"]) == 2
    again = run(h, fx.Shell, offline.PULL, dataset="parts", cursor=first["nextCursor"])
    assert (again["upserts"], again["more"], again["resetRequired"]) == ([], False, False)
    fx.PARTS["p3"] = fx._part("p3", "Gasket", 1.0)
    moved = run(h, fx.Shell, offline.PULL, dataset="parts", cursor=first["nextCursor"])
    assert len(moved["upserts"]) == 3 and moved["nextCursor"] != first["nextCursor"]


def test_the_pack_draws_its_templates_for_an_empty_record():
    h = handler(*fx.SOURCES)
    pack = run(h, fx.Shell, offline.PACK, route="/jobs")
    text = str(pack["view"]) + str(pack["edit"])
    assert offline.TEMPLATE_ID in text
    for value in ("Fix pump", "Acme", "Owes us money"):
        assert value not in text
    assert pack["edit"] is not None and pack["create"] is not None
    parts = run(h, fx.Shell, offline.PACK, route="/parts")
    # a DOWN dataset: no edit, no create, read-only actions
    assert parts["edit"] is None and parts["create"] is None
    assert parts["offlineActions"] == ["search", "view"]
    assert parts["fieldTypes"] == {"id": "string", "name": "string", "price": "numberPrimitive"}


def test_keep_for_reads_iso_and_short_forms():
    assert offline.seconds("7d") == 604800
    assert offline.seconds("PT12H") == 43200
    assert offline.seconds("P1DT1H") == 90000
    assert offline.seconds("") is None
    assert offline.seconds("soon") is None


def _crud_filters_and_columns(node, filters=None, columns=None):
    """Every filter fieldId and column of the listings a (dumped) answer draws."""
    filters = [] if filters is None else filters
    columns = [] if columns is None else columns
    if isinstance(node, dict):
        if node.get("type") == "Crud":
            filters += [f.get("fieldId") for f in node.get("filters") or []]
            columns += [str(c) for c in node.get("columns") or []]
        for value in node.values():
            _crud_filters_and_columns(value, filters, columns)
    elif isinstance(node, list):
        for value in node:
            _crud_filters_and_columns(value, filters, columns)
    return filters, columns


def test_a_field_the_caller_may_not_read_is_no_filter_column_nor_offline_index():
    def load(identity):
        increment = handler(*fx.SOURCES, identity=identity).handle(
            RunActionRq.model_validate({"route": "jobs", "consumedRoute": "", "actionId": "",
                                        "initiatorComponentId": "app"}), "")
        return increment.model_dump(by_alias=True)

    filters, columns = _crud_filters_and_columns(load(None))
    assert "title" in filters
    assert "internalNote" not in filters
    assert not any("internalNote" in c for c in columns)
    manager_filters, _ = _crud_filters_and_columns(load(Identity(name="m", roles=("manager",))))
    assert "internalNote" in manager_filters
    # the offline pack copies what the listing offers the caller
    pack = run(handler(*fx.SOURCES), fx.Shell, offline.PACK, route="/jobs")
    assert "internalNote" not in [f.get("fieldId") if isinstance(f, dict) else f for f in pack["filters"]]
    assert "internalNote" not in pack["indexFields"]
    assert "internalNote" not in str(pack["list"])
