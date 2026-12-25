using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>Matrix grid layers and date-window paging (3.4) — mirrors Java's MatrixLayersSyncTest.</summary>
public class MatrixLayersTests
{
    private static MatrixGridMetadataDto Meta(MatrixGrid grid) =>
        (MatrixGridMetadataDto)((ClientSideComponentDto)ComponentMapper.Map(grid)).Metadata;

    [Fact]
    public void The_wire_carries_the_layers_and_the_cells_values()
    {
        var meta = Meta(new MatrixGrid
        {
            Id = "stock",
            Layers =
            [
                new MatrixLayer("allotment", "Allotment") { Editable = true, Editor = MatrixEditor.Integer(0, null) },
                new MatrixLayer("sold"),
                new MatrixLayer("allotment", "Again"),
                new MatrixLayer(" ", "No id"),
            ],
            WindowActionId = "move",
            WindowStart = " ",
            Columns = [new MatrixColumn("c1", "C1")],
            Sections = [new MatrixSection { Rows = [new MatrixRow("r", "R") { Cells = [MatrixCell.OfLayers([new("allotment", 10), new("sold", null)])] }] }],
        });
        Assert.Equal(["allotment", "sold"], meta.Layers.Select(l => l.Id));
        Assert.Equal("Allotment", meta.Layers[0].Label);
        Assert.Equal("sold", meta.Layers[1].Label);
        Assert.Equal("integer", meta.Layers[0].Editor!.Type);
        Assert.Equal("move", meta.WindowActionId);
        Assert.Null(meta.WindowStart);
        var cell = meta.Sections[0].Rows[0].Cells[0];
        Assert.Equal(new Dictionary<string, string> { ["allotment"] = "10" }, cell.Values);
        // a blank plain value travels as the first layer's, for clients that know no layers
        Assert.Equal("10", cell.Value);
    }

    [Fact]
    public void A_cell_without_layers_carries_no_values()
    {
        var meta = Meta(new MatrixGrid
        {
            Id = "g",
            Columns = [new MatrixColumn("c1", "C1")],
            Sections = [new MatrixSection { Rows = [new MatrixRow("r", "R") { Cells = [MatrixCell.Of(3)] }] }],
        });
        Assert.Null(meta.Sections[0].Rows[0].Cells[0].Values);
        Assert.Empty(meta.Layers);
    }

    [Fact]
    public void Each_layer_is_read_from_its_own_state_key()
    {
        var rq = new RunActionRqDto
        {
            ComponentState = new()
            {
                ["stock_edits_rate"] = new Dictionary<string, object?> { ["dbl"] = new Dictionary<string, object?> { ["c1"] = "99.5" } },
                ["stock_edits"] = new Dictionary<string, object?> { ["dbl"] = new Dictionary<string, object?> { ["c1"] = "1" } },
            },
        };
        Assert.Equal([new MatrixEdits.Edit("dbl", "c1", "99.5")], MatrixEdits.From(rq, "stock", "rate"));
        Assert.Equal([new MatrixEdits.Edit("dbl", "c1", "1")], MatrixEdits.From(rq, "stock", null));
        Assert.Equal("stock_edits_sold", MatrixEdits.StateKey("stock", "sold"));
        Assert.Equal("stock_edits", MatrixEdits.StateKey("stock", ""));
    }

    [Fact]
    public void The_window_action_reads_its_direction_and_start()
    {
        var rq = new RunActionRqDto { Parameters = new() { ["_direction"] = "previous", ["_windowStart"] = "2026-05-11" } };
        Assert.Equal(-1, MatrixWindow.Step(rq));
        Assert.Equal("2026-05-11", MatrixWindow.Start(rq));
        Assert.Equal(0, MatrixWindow.Step(new RunActionRqDto()));
        Assert.Null(MatrixWindow.Start(null));
    }
}
