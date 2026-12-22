"""Back-office wave 1 (3.0.23): app-wide density (``@app(density, density_toggle)``, a code
shell, a YAML shell), cell icons and tone rules (``IconFor``/``ToneWhen`` markers,
``@tone_when`` on the row class), parent-span grouping (``GroupBy(display=SPAN, columns)``) and
the summary band (``@summary(by, position)``) that follows the search filters — the Python
mirror of Java's AppDensitySyncTest / CellRenderingSyncTest."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Annotated

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_yaml_app_shell import handler as yaml_handler  # noqa: E402

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.dtos import MenuItem  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Aggregate,
    AggregateFunction,
    AppShell,
    AppSupplier,
    Crud,
    Density,
    GroupBy,
    GroupDisplay,
    IconFor,
    Listing,
    ListingData,
    ListingSummaryBand,
    Money,
    SummaryLine,
    SummaryPosition,
    SummaryValue,
    ToneWhen,
    app,
    menu_item,
    summary,
    tone_when,
    ui,
)

MODULE = sys.modules[__name__]


def handler() -> SyncHandler:
    return SyncHandler(MateuRegistry(MODULE))


def first(cls, **rq) -> dict:
    inc = handler().handle(RunActionRq(server_side_type=type_name(cls), **rq))
    return inc.model_dump(by_alias=True, mode="json", exclude_none=True)["fragments"][0]


# ── §1 density ─────────────────────────────────────────────────────────────────


@ui("/wave1-tests/compact")
@app("Compact", density=Density.COMPACT, density_toggle=True)
class CompactApp:
    @menu_item("Overview")
    def overview(self):
        return None


@ui("/wave1-tests/dense")
@app("Dense", density=Density.DENSE)
class DenseApp:
    @menu_item("Overview")
    def overview(self):
        return None


@ui("/wave1-tests/plain")
@app("Plain")
class PlainApp:
    @menu_item("Overview")
    def overview(self):
        return None


@ui("/wave1-tests/code")
@app("Code", density="compact")
class CodeShellApp(AppSupplier):
    def get_app(self):
        return AppShell(
            title="Code",
            menu=[MenuItem(label="Overview", route="/overview", server_side_type="")],
            density=Density.DEFAULT,
            density_toggle=True,
        )


def test_the_app_carries_its_density_and_switch():
    meta = first(CompactApp)["component"]["metadata"]
    assert meta["density"] == "compact" and meta["densityToggle"] is True


def test_a_dense_app_says_so():
    meta = first(DenseApp)["component"]["metadata"]
    assert meta["density"] == "dense" and meta.get("densityToggle") is False


def test_an_ordinary_app_sends_no_density_and_no_switch():
    meta = first(PlainApp)["component"]["metadata"]
    assert "density" not in meta and meta.get("densityToggle") is False


def test_a_code_shell_decides_its_own_density():
    meta = first(CodeShellApp)["component"]["metadata"]
    assert "density" not in meta and meta["densityToggle"] is True


def test_an_unknown_density_is_refused():
    with pytest.raises(ValueError):
        app("Bad", density="tiny")


@pytest.mark.parametrize("written,expected", [("COMPACT", "compact"), ("compact", "compact"), ("DENSE", "dense"), ("Dense", "dense"), ("DEFAULT", None)])
def test_a_yaml_shell_reads_density_case_insensitively(tmp_path, written, expected):
    (tmp_path / "routes.yaml").write_text('type: Routes\nroutes:\n  - route: ""\n    layout: shell.yaml\n')
    (tmp_path / "shell.yaml").write_text(
        "type: AppShell\ntitle: Records\n"
        f"density: {written}\ndensityToggle: true\n"
        "menu:\n  - {type: RouteLink, label: Home, route: home}\n"
    )
    meta = yaml_handler(tmp_path).handle(RunActionRq(route="")).model_dump(by_alias=True, mode="json")[
        "fragments"
    ][0]["component"]["metadata"]
    assert meta.get("density") == expected and meta["densityToggle"] is True


# ── §2 cells ───────────────────────────────────────────────────────────────────


@tone_when("row.amount < 0", "danger")
@tone_when("  ", "warning")  # blank: dropped
@tone_when("row.amount == 0", "neutral")
class Move:
    ref: str = ""
    mode: Annotated[str, IconFor("AIR", "vaadin:airplane", label="Air"), IconFor("SEA", "vaadin:boat", tone=" ")] = ""
    amount: Annotated[float, ToneWhen("row.amount > 10", "success")] = 0.0

    def __init__(self, ref="", mode="", amount=0.0):
        self.ref, self.mode, self.amount = ref, mode, amount


@ui("/wave1-tests/moves")
class Moves(Listing[Move]):
    def search(self, request, http=None):
        return [Move("M-1", "AIR", 12.0)]


def crud_meta(cls) -> dict:
    page = first(cls)["component"]["children"][0]
    return page["children"][0]["metadata"]


def test_columns_carry_icons_by_value_and_tone_rules():
    columns = {c["metadata"]["id"]: c["metadata"] for c in crud_meta(Moves)["columns"]}
    assert columns["mode"]["icons"] == {"AIR": {"icon": "vaadin:airplane", "label": "Air"}, "SEA": {"icon": "vaadin:boat"}}
    assert columns["amount"]["toneWhen"] == [{"expression": "row.amount > 10", "tone": "success"}]
    assert "icons" not in columns["ref"] and "toneWhen" not in columns["ref"]


def test_row_tone_rules_keep_their_written_order_and_drop_blank_ones():
    assert crud_meta(Moves)["rowToneWhen"] == [
        {"expression": "row.amount < 0", "tone": "danger"},
        {"expression": "row.amount == 0", "tone": "neutral"},
    ]


class Line:
    order: Annotated[str, GroupBy(display=GroupDisplay.SPAN)] = ""
    item: str = ""


class HeadedLine:
    order: Annotated[str, GroupBy()] = ""
    item: str = ""


@ui("/wave1-tests/lines")
class Lines(Listing[Line]):
    def search(self, request, http=None):
        return []


@ui("/wave1-tests/headed-lines")
class HeadedLines(Listing[HeadedLine]):
    def search(self, request, http=None):
        return []


def test_span_grouping_names_the_group_column_when_no_columns_are_declared():
    meta = crud_meta(Lines)
    assert meta["groupBy"] == "order" and meta["groupDisplay"] == "span" and meta["groupColumns"] == ["order"]


def test_heading_grouping_keeps_the_previous_wire():
    meta = crud_meta(HeadedLines)
    assert meta["groupBy"] == "order" and "groupDisplay" not in meta and "groupColumns" not in meta


# ── §3 summary band ────────────────────────────────────────────────────────────


@summary(by="currency", position=SummaryPosition.BOTTOM)
class Payment:
    id: str = ""
    currency: str = ""
    payer: str = ""
    amount: Annotated[float, Money(), Aggregate(AggregateFunction.sum)] = 0.0
    nights: Annotated[int, Aggregate(AggregateFunction.max)] = 0

    def __init__(self, id="", currency="", payer="", amount=0.0, nights=0):
        self.id, self.currency, self.payer, self.amount, self.nights = id, currency, payer, amount, nights


PAYMENTS = [
    Payment("1", "usd", "Ann", 4.0, 1),
    Payment("2", "EUR", "Bob", 10.5, 3),
    Payment("3", "EUR", "Ann", 2.0, 2),
]


@ui("/wave1-tests/payments")
class Payments(Crud[Payment]):
    def fetch(self, search):
        return list(PAYMENTS)

    def get(self, id):
        return None

    def save(self, entity):
        pass

    def delete(self, id):
        pass


def search(cls, state: dict | None = None) -> dict:
    inc = handler().handle(
        RunActionRq(server_side_type=type_name(cls), action_id="search", initiator_component_id="c",
                    component_state=state or {})
    )
    return inc.model_dump(by_alias=True, mode="json")["fragments"][0]["data"]["crud"]


def test_the_summary_band_has_one_line_per_key_in_case_insensitive_order():
    band = search(Payments, {"size": 1})["summary"]  # the band covers the whole set, not the page
    assert band == {"lines": [
        {"label": "EUR", "values": [
            {"label": "Amount", "value": 12.5, "dataType": "money"},
            {"label": "Nights", "value": 3.0, "dataType": "integer"},
        ]},
        {"label": "usd", "values": [
            {"label": "Amount", "value": 4.0, "dataType": "money"},
            {"label": "Nights", "value": 1.0, "dataType": "integer"},
        ]},
    ]}


def test_the_summary_band_follows_the_search_filters():
    band = search(Payments, {"payer": "bob"})["summary"]
    assert [line["label"] for line in band["lines"]] == ["EUR"]
    assert band["lines"][0]["values"][0]["value"] == 10.5


def test_the_crud_metadata_places_the_band_at_the_bottom():
    meta = first(Payments)["component"]
    # the crud's listing metadata, wherever the mediator puts it
    import json

    assert '"summaryPosition": "bottom"' in json.dumps(meta)


@ui("/wave1-tests/own-band")
class OwnBand(Listing[Payment]):
    def search(self, request, http=None):
        band = ListingSummaryBand(lines=(SummaryLine(None, (SummaryValue("Total", 1, "integer"),)),))
        return ListingData(PAYMENTS, summary=band)


def test_a_listing_may_return_its_own_band():
    assert search(OwnBand)["summary"] == {"lines": [{"values": [{"label": "Total", "value": 1, "dataType": "integer"}]}]}


class Plain:
    id: str = ""


@ui("/wave1-tests/no-band")
class NoBand(Listing[Plain]):
    def search(self, request, http=None):
        return [Plain()]


def test_rows_without_summary_carry_no_band():
    assert "summary" not in search(NoBand)


def test_a_yaml_listing_reads_icons_tone_rules_span_grouping_and_the_band_position():
    from mateu_ui.core.mapper import ReflectionMapper
    from mateu_ui.core.yaml_preview import build_from_yaml

    listing = build_from_yaml("""
type: Listing
groupBy: orderRef
groupDisplay: span
groupColumns: [orderRef, customer]
summaryPosition: bottom
rowToneWhen:
  - {expression: "row.amount < 0", tone: danger}
  - {expression: " ", tone: warning}
columns:
  - type: GridColumn
    id: mode
    icons:
      AIR: {icon: "vaadin:airplane", label: Air}
      SEA: {icon: "vaadin:boat", tone: info}
    toneWhen:
      - {expression: "row.amount > 1000", tone: success}
  - type: GridColumn
    id: ref
""")
    m = ReflectionMapper().map_component(listing).model_dump(by_alias=True, exclude_none=True)["metadata"]
    assert m["groupDisplay"] == "span" and m["groupColumns"] == ["orderRef", "customer"]
    assert m["summaryPosition"] == "bottom"
    assert m["rowToneWhen"] == [{"expression": "row.amount < 0", "tone": "danger"}]
    mode, ref = (c["metadata"] for c in m["columns"])
    assert mode["icons"] == {"AIR": {"icon": "vaadin:airplane", "label": "Air"},
                             "SEA": {"icon": "vaadin:boat", "tone": "info"}}
    assert mode["toneWhen"] == [{"expression": "row.amount > 1000", "tone": "success"}]
    assert "icons" not in ref and "toneWhen" not in ref
