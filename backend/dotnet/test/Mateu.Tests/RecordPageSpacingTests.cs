using System.Text.Json;
using System.Text.Json.Serialization;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

// ── Fixtures (mirror the Java RecordPageSpacingSyncTest fixtures) ───────────

public record SpacingLine(string Description, string Status);

[UI("record-spacing-zones"), Title("Zoned record"), ReadOnly]
[Zone("a", "60%"), Zone("b", "40%")]
public class SpacingZonedRecord
{
    [Section("Booking", Zone = "a", PropertyList = true)] public string? Audit { get; set; } = "IKABRTOVA (06/12/2026)";
    [Section("Sale", Zone = "b", PropertyList = true)] public string? Net { get; set; } = "147.00";
}

[UI("record-spacing-sections"), Title("Sectioned record"), ReadOnly]
public class SpacingSectionedRecord
{
    [Section("Header")] public string? Locator { get; set; } = "1411569";
    [Section("Services")] public List<SpacingLine> Services { get; set; } = [new("Hotel", "OK")];
    [Section("Notes")] public string? Note { get; set; } = "n";
    [Section("Notes")] public List<SpacingLine> Notes { get; set; } = [new("Late", "OK")];
    [Section("Other"), Label("Lines")] public List<SpacingLine> Other { get; set; } = [new("x", "OK")];
}

[UI("record-spacing-tabs"), Title("Tabbed record"), ReadOnly]
public class SpacingTabbedRecord
{
    [Tab("Passengers")] public List<SpacingLine> Passengers { get; set; } = [new("Ana", "OK")];
    [Tab("Rooms")] public List<SpacingLine> Lines { get; set; } = [new("DBL", "OK")];
}

/// <summary>A back-office record page (the "record page spacing" report, 2026-12): zoned columns
/// keep a real gutter, and a grid that opens a section or a tab named like it does not repeat that
/// title as its own label. Ported from the Java RecordPageSpacingSyncTest.</summary>
public class RecordPageSpacingTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    private static List<JsonElement> Of(Type viewType, string type)
    {
        var root = JsonSerializer.SerializeToElement(
            new SyncHandler(new MateuRegistry(typeof(SpacingZonedRecord).Assembly))
                .Handle(new RunActionRqDto { ServerSideType = viewType.FullName, ComponentState = new() }), Json);
        return Objects(root)
            .Where(o => o.TryGetProperty("type", out var t) && t.ValueKind == JsonValueKind.String && t.GetString() == type)
            .ToList();
    }

    private static string? LabelOf(Type viewType, string fieldId) =>
        Of(viewType, "FormField").First(f => f.GetProperty("fieldId").GetString() == fieldId)
            .GetProperty("label").GetString();

    [Fact]
    public void Zoned_columns_keep_a_gutter() =>
        Assert.Equal("2rem", Of(typeof(SpacingZonedRecord), "ResponsiveGrid")[0].GetProperty("gap").GetString());

    [Fact]
    public void A_grid_opening_a_section_named_like_it_drops_its_label() =>
        Assert.Equal("", LabelOf(typeof(SpacingSectionedRecord), "services"));

    [Fact]
    public void A_grid_named_like_the_tab_it_opens_drops_its_label() =>
        Assert.Equal("", LabelOf(typeof(SpacingTabbedRecord), "passengers"));

    [Fact]
    public void A_grid_after_other_fields_keeps_its_label() =>
        Assert.Equal("Notes", LabelOf(typeof(SpacingSectionedRecord), "notes"));

    [Fact]
    public void A_grid_named_otherwise_keeps_its_label()
    {
        Assert.Equal("Lines", LabelOf(typeof(SpacingSectionedRecord), "other"));
        Assert.Equal("Lines", LabelOf(typeof(SpacingTabbedRecord), "lines"));
    }

    private static IEnumerable<JsonElement> Objects(JsonElement el)
    {
        switch (el.ValueKind)
        {
            case JsonValueKind.Object:
                yield return el;
                foreach (var property in el.EnumerateObject())
                foreach (var nested in Objects(property.Value))
                    yield return nested;
                break;
            case JsonValueKind.Array:
                foreach (var item in el.EnumerateArray())
                foreach (var nested in Objects(item))
                    yield return nested;
                break;
        }
    }
}
