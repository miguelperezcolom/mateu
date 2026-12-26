"""The matrix grid (rows × date columns, collapsible sections, link and editable cells) — the
Python mirror of Java's ``MatrixGridSyncTest``: the wire carries one cell per column whatever the
row declared, a blank section id gets a stable one, and a cell action receives the cell it came
from as parameters."""

import sys
from pathlib import Path

# Make the backend/python packages importable when run from anywhere.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import ComponentTreeSupplier, Message, action, title, ui  # noqa: E402
from mateu_ui.uidl import components as fluent  # noqa: E402


@ui("matrix")
@title("Availability")
class AvailabilityPage(ComponentTreeSupplier):
    def component(self):
        return fluent.MatrixGrid(
            id="availability",
            row_header_label="Room type",
            cell_action_id="openCell",
            edit_action_id="setOverbooking",
            columns=(
                fluent.MatrixColumn("2026-10-10", "Sat 10", "Oct 2026", "neutral"),
                fluent.MatrixColumn("2026-10-11", "Sun 11", "Oct 2026", "neutral"),
                fluent.MatrixColumn("2026-10-12", "Mon 12"),
            ),
            sections=(
                fluent.MatrixSection(
                    title="Occupancy",
                    rows=(
                        fluent.MatrixRow(
                            id="available",
                            label="Available",
                            emphasis=True,
                            cells=(
                                fluent.MatrixCell.of(12),
                                fluent.MatrixCell("-1", "danger", True),
                                fluent.MatrixCell.of(4),
                            ),
                        ),
                    ),
                ),
                fluent.MatrixSection(
                    id="controls",
                    title="Controls",
                    collapsed=True,
                    rows=(
                        fluent.MatrixRow(
                            id="overbooking",
                            label="Overbooking",
                            editable=True,
                            cells=(fluent.MatrixCell.of(2),),
                        ),
                    ),
                ),
            ),
        )

    @action
    def open_cell(self, request: RunActionRq) -> Message:
        p = request.parameters or {}
        return Message(f"{p.get('_rowId')}@{p.get('_columnId')}={p.get('_value')}")


MODULE = sys.modules[__name__]


def handler() -> SyncHandler:
    return SyncHandler(MateuRegistry(MODULE))


def walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from walk(v)


def test_grid_travels_with_sections_and_one_cell_per_column():
    inc = handler().handle(RunActionRq(server_side_type=type_name(AvailabilityPage)))
    root = inc.model_dump(by_alias=True, mode="json")["fragments"][0]["component"]
    grids = [n for n in walk(root) if n.get("type") == "MatrixGrid"]
    assert len(grids) == 1
    grid = grids[0]
    assert grid["rowHeaderLabel"] == "Room type"
    assert grid["cellActionId"] == "openCell"
    assert grid["editActionId"] == "setOverbooking"
    assert [(c["id"], c["group"], c["tone"]) for c in grid["columns"]] == [
        ("2026-10-10", "Oct 2026", "neutral"),
        ("2026-10-11", "Oct 2026", "neutral"),
        ("2026-10-12", None, None),
    ]
    # a section without id gets a stable one; the collapsed flag travels
    assert [s["id"] for s in grid["sections"]] == ["section0", "controls"]
    assert grid["sections"][1]["collapsed"] is True
    available = grid["sections"][0]["rows"][0]
    assert available["emphasis"] is True
    assert [(c["value"], c["tone"], c["link"]) for c in available["cells"]] == [
        ("12", None, False),
        ("-1", "danger", True),
        ("4", None, False),
    ]
    # the overbooking row declared ONE cell: padded to the three columns
    overbooking = grid["sections"][1]["rows"][0]
    assert overbooking["editable"] is True
    assert [c["value"] for c in overbooking["cells"]] == ["2", "", ""]


def test_the_grids_action_ids_with_a_handler_are_advertised():
    inc = handler().handle(RunActionRq(server_side_type=type_name(AvailabilityPage)))
    actions = inc.model_dump(by_alias=True, mode="json")["fragments"][0]["component"]["actions"] or []
    ids = [a["id"] for a in actions]
    # the web client only sends advertised actions; the view handles openCell…
    assert "openCell" in ids
    # …but has no set_overbooking, which may be an enclosing component's
    assert "setOverbooking" not in ids


def test_a_cell_action_receives_the_cell_it_came_from():
    inc = handler().handle(
        RunActionRq(
            route="/matrix",
            action_id="openCell",
            server_side_type=type_name(AvailabilityPage),
            initiator_component_id="cmp-1",
            component_state={},
            parameters={"_rowId": "available", "_columnId": "2026-10-11", "_value": "-1"},
        )
    )
    assert [m.text for m in inc.messages] == ["available@2026-10-11=-1"]


# ── wave 2: the server helpers and the new wire members (Java's MatrixWave2SyncTest) ───────────

import dataclasses  # noqa: E402
from datetime import date  # noqa: E402

from mateu_ui.core.mapper.components import _matrix_grid_metadata  # noqa: E402


def wire(grid) -> dict:
    return _matrix_grid_metadata(grid).model_dump(by_alias=True, mode="json")


def test_month_day_strip_has_a_row_per_month_and_31_day_columns():
    seen = []

    def cell_of(day):
        seen.append(day)
        return fluent.MatrixCell.of(day.day)

    grid = fluent.MatrixGrid.month_day_strip("inv", "2026-01", date(2026, 3, 15), cell_of)
    assert grid.id == "inv"
    assert grid.selection is fluent.MatrixSelectionMode.rowRange
    assert [c.id for c in grid.columns] == [f"d{d}" for d in range(1, 32)]
    assert [c.label for c in grid.columns] == [str(d) for d in range(1, 32)]
    rows = grid.sections[0].rows
    assert grid.sections[0].id == "months"
    assert [(r.id, r.label) for r in rows] == [
        ("2026-01", "January 2026"), ("2026-02", "February 2026"), ("2026-03", "March 2026"),
    ]
    # February 2026 has 28 days: 29..31 are disabled cells, never asked for
    feb = rows[1].cells
    assert [c.disabled for c in feb[27:]] == [False, True, True, True]
    assert len(seen) == 31 + 28 + 31
    assert seen[0] == date(2026, 1, 1) and seen[-1] == date(2026, 3, 31)
    w = wire(grid)
    assert w["selection"] == "rowRange"
    assert w["sections"][0]["rows"][1]["cells"][30]["disabled"] is True


def test_month_day_strip_crosses_the_year_and_fills_none_cells():
    grid = fluent.MatrixGrid.month_day_strip("y", (2026, 12), (2027, 1), lambda d: None)
    assert [r.id for r in grid.sections[0].rows] == ["2026-12", "2027-01"]
    assert grid.sections[0].rows[0].cells[0] == fluent.MatrixCell("")


def test_the_wave_2_defaults_travel_as_absent():
    w = wire(fluent.MatrixGrid(
        id="g", columns=(fluent.MatrixColumn("a", "A"),),
        selection=fluent.MatrixSelectionMode.none, edit_mode=fluent.MatrixEditMode.immediate,
        selection_action_id=" ", add_column_label="",
        tone_rules=(fluent.MatrixToneRule(" ", "danger"), fluent.MatrixToneRule("value < 0", "danger")),
        legend=(fluent.MatrixLegendItem("Plain", "info", None),),
        sections=(fluent.MatrixSection(header=" ", rows=(fluent.MatrixRow(
            id="r", cells=(fluent.MatrixCell("1", mark=" ", icon="", tooltip=None),),
            editor=fluent.MatrixEditor(None, min=1.0),
            attributes={"code": "X", "none": None},
            children=(fluent.MatrixRow(id="c", cells=()),),
        ),)),),
    ))
    assert w["selection"] is None and w["editMode"] is None
    assert w["selectionActionId"] is None and w["addColumnLabel"] is None
    assert w["toneRules"] == [{"when": "value < 0", "tone": "danger"}]
    assert w["legend"] == [{"label": "Plain", "tone": "info", "kind": "fill"}]
    section = w["sections"][0]
    assert section["header"] is None
    row = section["rows"][0]
    assert row["cells"][0]["mark"] is None and row["cells"][0]["icon"] is None
    assert row["editor"] == {"type": "text", "min": 1.0, "max": None, "step": None}
    assert row["attributes"] == {"code": "X"}
    # a child row is padded to the grid's columns too
    assert row["children"][0]["cells"] == [
        {"value": "", "tone": None, "link": False, "mark": None, "icon": None, "tooltip": None,
         "disabled": False, "past": False, "values": None}
    ]


def test_editor_factories_match_java():
    assert fluent.MatrixEditor.integer() == fluent.MatrixEditor("integer")
    assert fluent.MatrixEditor.integer(0, 30) == fluent.MatrixEditor("integer", 0.0, 30.0, 1.0)
    assert fluent.MatrixEditor.number().type == "number"
    assert fluent.MatrixEditor.text().type == "text"


class _Rq:
    def __init__(self, parameters=None, component_state=None):
        self.parameters = parameters or {}
        self.component_state = component_state or {}


def test_selection_reads_the_parameter_then_the_initiator_then_the_state():
    from_param = _Rq({"_selection": [{"rowId": "2026-05", "columnIds": ["d30", "d31"]},
                                     {"rowId": "2026-06", "columnIds": ["d1"]}]})
    assert fluent.MatrixSelection.from_request(from_param, "inv") == [
        fluent.MatrixSelection.Cell("2026-05", "d30"),
        fluent.MatrixSelection.Cell("2026-05", "d31"),
        fluent.MatrixSelection.Cell("2026-06", "d1"),
    ]
    assert fluent.MatrixSelection.dates(from_param, "inv") == [
        date(2026, 5, 30), date(2026, 5, 31), date(2026, 6, 1),
    ]
    initiator = _Rq({"initiatorState": {"inv_selection": [{"rowId": "r", "columnIds": ["c"]}]}})
    assert fluent.MatrixSelection.from_request(initiator, "inv") == [fluent.MatrixSelection.Cell("r", "c")]
    state = _Rq(component_state={"inv_selection": [{"rowId": "2026-02", "columnIds": ["d28", "d29", "x"]}]})
    # a day February does not have and a non-day column are left out of the dates
    assert fluent.MatrixSelection.dates(state, "inv") == [date(2026, 2, 28)]
    assert fluent.MatrixSelection.from_request(None, "inv") == []
    assert fluent.MatrixSelection.cells_of("junk") == []


def test_edits_read_the_state_then_the_initiator():
    rq = _Rq(component_state={"g_edits": {"a": {"x": 5, "y": None}, "b": "junk"}})
    assert fluent.MatrixEdits.from_request(rq, "g") == [
        fluent.MatrixEdits.Edit("a", "x", "5"), fluent.MatrixEdits.Edit("a", "y", ""),
    ]
    initiator = _Rq({"initiatorState": {"g_edits": {"r": {"c": "1"}}}})
    assert fluent.MatrixEdits.from_request(initiator, "g") == [fluent.MatrixEdits.Edit("r", "c", "1")]
    assert fluent.MatrixEdits.from_request(None, "g") == []
    assert fluent.MatrixEdits.state_key("g") == "g_edits"
    assert fluent.MatrixSelection.state_key("g") == "g_selection"


def test_strip_with_replace_keeps_the_strip_shape():
    grid = dataclasses.replace(
        fluent.MatrixGrid.month_day_strip("inv", "2026-05", "2026-05", lambda d: None),
        selection_actions=[fluent.MatrixSelectionAction("stopSell", "Stop sell", "lock")],
    )
    w = wire(grid)
    assert w["selectionActions"] == [{"actionId": "stopSell", "label": "Stop sell", "icon": "lock",
                                      "parameters": None, "group": None, "confirmation": None}]
    assert w["selection"] == "rowRange"


def test_layers_and_window_travel():
    w = wire(fluent.MatrixGrid(
        id="stock", columns=(fluent.MatrixColumn("c1", "C1"),),
        layers=(
            fluent.MatrixLayer("allotment", "Allotment", editable=True, editor=fluent.MatrixEditor.integer(0, None)),
            fluent.MatrixLayer("sold"),
            fluent.MatrixLayer("allotment", "Again"),
            fluent.MatrixLayer(" ", "No id"),
        ),
        window_action_id="move", window_start=" ", window_label="May",
        sections=(fluent.MatrixSection(rows=(fluent.MatrixRow(
            id="r", cells=(fluent.MatrixCell.of_layers({"allotment": 10, "sold": None}),),
        ),)),),
    ))
    assert [l["id"] for l in w["layers"]] == ["allotment", "sold"]
    assert w["layers"][1]["label"] == "sold"
    assert w["layers"][0]["editor"]["type"] == "integer"
    assert (w["windowActionId"], w["windowStart"], w["windowLabel"]) == ("move", None, "May")
    cell = w["sections"][0]["rows"][0]["cells"][0]
    assert cell["values"] == {"allotment": "10"}
    # a blank plain value travels as the first layer's, for clients that know no layers
    assert cell["value"] == "10"


def test_a_grid_without_layers_sends_no_values():
    w = wire(fluent.MatrixGrid(id="g", columns=(fluent.MatrixColumn("a", "A"),),
                               sections=(fluent.MatrixSection(rows=(fluent.MatrixRow(id="r", cells=(fluent.MatrixCell.of(3),)),)),)))
    assert w["layers"] == [] and w["sections"][0]["rows"][0]["cells"][0]["values"] is None


def test_each_layer_is_read_from_its_own_state_key():
    rq = _Rq(component_state={"stock_edits_rate": {"dbl": {"c1": "99.5"}}, "stock_edits": {"dbl": {"c1": "1"}}})
    assert fluent.MatrixEdits.from_request(rq, "stock", "rate") == [fluent.MatrixEdits.Edit("dbl", "c1", "99.5")]
    assert fluent.MatrixEdits.from_request(rq, "stock") == [fluent.MatrixEdits.Edit("dbl", "c1", "1")]
    assert fluent.MatrixEdits.state_key("stock", "sold") == "stock_edits_sold"
    assert fluent.MatrixEdits.state_key("stock", "") == "stock_edits"


def test_the_window_action_reads_its_direction_and_start():
    rq = _Rq({"_direction": "previous", "_windowStart": "2026-05-11"})
    assert fluent.MatrixWindow.step(rq) == -1
    assert fluent.MatrixWindow.start(rq) == "2026-05-11"
    assert fluent.MatrixWindow.step(_Rq({"_direction": "next"})) == 1
    assert fluent.MatrixWindow.step(None) == 0 and fluent.MatrixWindow.start(None) is None
