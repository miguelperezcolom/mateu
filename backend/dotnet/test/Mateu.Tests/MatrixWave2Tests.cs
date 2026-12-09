using System.Globalization;
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>Wave 2 of the matrix grid (date matrices): the month × day strip helper and the readers
/// of what the browser sends back (selection, batch edits) — mirrors Java's MatrixWave2SyncTest.</summary>
public class MatrixWave2Tests
{
    private static JsonElement Json(string json) => JsonDocument.Parse(json).RootElement.Clone();

    [Fact]
    public void A_month_day_strip_has_one_row_per_month_and_31_day_columns()
    {
        var strip = MatrixGrid.MonthDayStrip("inv", new DateOnly(2026, 1, 15), new DateOnly(2026, 3, 2),
            d => MatrixCell.Of(d.Day));

        Assert.Equal(MatrixSelectionMode.RowRange, strip.Selection);
        Assert.Equal(31, strip.Columns.Count);
        Assert.Equal(("d1", "1"), (strip.Columns[0].Id, strip.Columns[0].Label));
        Assert.Equal(("d31", "31"), (strip.Columns[30].Id, strip.Columns[30].Label));
        var rows = Assert.Single(strip.Sections).Rows;
        Assert.Equal(["2026-01", "2026-02", "2026-03"], rows.Select(r => r.Id));
        Assert.Equal(["January 2026", "February 2026", "March 2026"], rows.Select(r => r.Label));
        // February 2026 has 28 days: 29–31 are cells that do not exist
        var february = rows[1].Cells;
        Assert.Equal("28", february[27].Value);
        Assert.All(february.Skip(28), c => Assert.True(c.Disabled));
        Assert.False(february[27].Disabled);
    }

    [Fact]
    public void A_strip_names_its_months_in_the_given_culture()
    {
        var strip = MatrixGrid.MonthDayStrip("inv", new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 1),
            _ => null, CultureInfo.GetCultureInfo("es"));
        var row = Assert.Single(strip.Sections[0].Rows);
        Assert.Equal("Mayo 2026", row.Label);
        // a null cell is a blank one
        Assert.Equal("", row.Cells[0].Value);
    }

    [Fact]
    public void The_selection_comes_from_the_parameter_else_the_state()
    {
        var fromParameter = new RunActionRqDto
        {
            Parameters = new() { ["_selection"] = Json("""[{"rowId":"2026-05","columnIds":["d30","d31"]},{"rowId":"2026-06","columnIds":["d1"]}]""") },
            ComponentState = new() { ["inventory_selection"] = Json("""[{"rowId":"x","columnIds":["y"]}]""") },
        };
        Assert.Equal(
            [new MatrixSelection.Cell("2026-05", "d30"), new MatrixSelection.Cell("2026-05", "d31"), new MatrixSelection.Cell("2026-06", "d1")],
            MatrixSelection.From(fromParameter, "inventory"));
        Assert.Equal(
            [new DateOnly(2026, 5, 30), new DateOnly(2026, 5, 31), new DateOnly(2026, 6, 1)],
            MatrixSelection.Dates(fromParameter, "inventory"));

        var fromState = new RunActionRqDto
        {
            ComponentState = new()
            {
                ["inventory_selection"] = new List<object?>
                {
                    new Dictionary<string, object?> { ["rowId"] = "2026-02", ["columnIds"] = new List<object?> { "d28", "d30", "x1" } },
                },
            },
        };
        // a day February does not have and a non-day column are left out of the dates
        Assert.Equal(3, MatrixSelection.From(fromState, "inventory").Count);
        Assert.Equal([new DateOnly(2026, 2, 28)], MatrixSelection.Dates(fromState, "inventory"));
        Assert.Empty(MatrixSelection.From(null, "inventory"));
        Assert.Empty(MatrixSelection.From(new RunActionRqDto(), "inventory"));
    }

    [Fact]
    public void Batch_edits_are_read_in_the_order_the_state_carries_them()
    {
        var rq = new RunActionRqDto
        {
            ComponentState = new()
            {
                ["allotment_edits"] = Json("""{"b":{"c2":"5","c1":6},"a":{"c3":"2"}}"""),
            },
        };
        Assert.Equal(
            [new MatrixEdits.Edit("b", "c2", "5"), new MatrixEdits.Edit("b", "c1", "6"), new MatrixEdits.Edit("a", "c3", "2")],
            MatrixEdits.From(rq, "allotment"));
        Assert.Equal("allotment_edits", MatrixEdits.StateKey("allotment"));
        Assert.Empty(MatrixEdits.From(new RunActionRqDto(), "allotment"));
    }

    [Fact]
    public void The_selection_and_edit_mode_travel_absent_at_their_default()
    {
        var root = JsonSerializer.SerializeToElement(new Core.SyncHandler(new Core.MateuRegistry(typeof(MatrixWave2Tests).Assembly))
            .Handle(new RunActionRqDto { ServerSideType = typeof(Wire.AllotmentPage).FullName }),
            new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var text = root.GetRawText();
        Assert.Contains("\"selection\":\"range\"", text);
        Assert.Contains("\"editMode\":\"batch\"", text);

        var plain = JsonSerializer.SerializeToElement(new Core.SyncHandler(new Core.MateuRegistry(typeof(MatrixWave2Tests).Assembly))
            .Handle(new RunActionRqDto { ServerSideType = typeof(MatrixGridView).FullName }),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)).GetRawText();
        Assert.Contains("\"selection\":null", plain);
        Assert.Contains("\"editMode\":null", plain);
    }

    [Fact]
    public void Editors_name_their_kind()
    {
        Assert.Equal("integer", MatrixEditor.Integer().Type);
        Assert.Null(MatrixEditor.Integer().Min);
        Assert.Equal("number", MatrixEditor.Number().Type);
    }

    [Fact]
    public void The_selection_is_read_from_the_initiators_state_too()
    {
        var rq = new RunActionRqDto
        {
            Parameters = new() { ["initiatorState"] = Json("""{"inv_selection":[{"rowId":"2026-02","columnIds":["d1","d29","x3","dz",7]}]}""") },
        };
        Assert.Equal([new DateOnly(2026, 2, 1)], MatrixSelection.Dates(rq, "inv"));
        Assert.Equal(5, MatrixSelection.From(rq, "inv").Count);
        Assert.Equal("7", MatrixSelection.From(rq, "inv")[4].ColumnId);
    }

    [Fact]
    public void Selection_dates_leave_out_what_is_not_a_day()
    {
        var rq = new RunActionRqDto
        {
            ComponentState = new() { ["inv_selection"] = new List<object?>
            {
                new Dictionary<string, object?> { ["rowId"] = "not-a-month", ["columnIds"] = new List<object?> { "d1" } },
                new Dictionary<string, object?> { ["rowId"] = "2026-03", ["columnIds"] = new List<object?> { "d0", "d31", null } },
                new Dictionary<string, object?> { ["rowId"] = null, ["columnIds"] = new List<object?> { "d1" } },
                new Dictionary<string, object?> { ["rowId"] = "2026-03", ["columnIds"] = "d1" },
                "garbage",
            } },
            Parameters = null!,
        };
        Assert.Equal([new DateOnly(2026, 3, 31)], MatrixSelection.Dates(rq, "inv"));
        Assert.Empty(MatrixSelection.From(null, "inv"));
        Assert.Empty(MatrixSelection.CellsOf("not a list"));
        Assert.Empty(MatrixSelection.From(new RunActionRqDto { Parameters = null!, ComponentState = null! }, "inv"));
    }

    [Fact]
    public void Edits_are_read_from_the_initiators_state_and_keep_json_values_as_typed()
    {
        var rq = new RunActionRqDto
        {
            Parameters = new() { ["initiatorState"] = Json("""{"g_edits":{"r1":{"c1":12.50,"c2":true,"c3":false,"c4":null,"c5":[1]},"r2":"x"}}""") },
        };
        var edits = MatrixEdits.From(rq, "g");
        Assert.Equal(
            [new MatrixEdits.Edit("r1", "c1", "12.50"), new("r1", "c2", "true"), new("r1", "c3", "false"),
             new("r1", "c4", ""), new("r1", "c5", "System.Collections.Generic.List`1[System.Object]")],
            edits);
        Assert.Empty(MatrixEdits.From(null, "g"));
        Assert.Empty(MatrixEdits.From(new RunActionRqDto { Parameters = null!, ComponentState = null! }, "g"));
        Assert.Empty(MatrixEdits.EditsOf("not a map"));
    }

    [Fact]
    public void Edits_built_in_code_read_any_dictionary_and_format_numbers_invariantly()
    {
        var row = new System.Collections.Hashtable { ["c1"] = 1.5m };
        var edits = MatrixEdits.EditsOf(new Dictionary<string, object?> { ["r1"] = row, ["r2"] = new object() });
        Assert.Equal([new MatrixEdits.Edit("r1", "c1", "1.5")], edits);
    }
}
