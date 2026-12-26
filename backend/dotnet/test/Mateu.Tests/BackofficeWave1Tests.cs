using System.Text.Json;
using System.Text.Json.Serialization;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>Back-office wave 1 (3.0.23): app-wide density, icons and tone rules on listing columns
/// and rows, parent-span grouping and the summary band that follows the search. Mirrors Java's
/// AppDensitySyncTest + CellRenderingSyncTest.</summary>
public class BackofficeWave1Tests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private static SyncHandler Handler() => new(new MateuRegistry(typeof(BackofficeWave1Tests).Assembly));

    private static AppMetadataDto AppOf(UIIncrementDto increment) =>
        Assert.IsType<AppMetadataDto>(Assert.IsType<ClientSideComponentDto>(increment.Fragments![0].Component).Metadata);

    private static UIIncrementDto Run(Type ui, string route, string actionId, Dictionary<string, object?>? state = null) =>
        Handler().Handle(new RunActionRqDto
        {
            Route = route,
            ConsumedRoute = route,
            ServerSideType = ui.FullName,
            ActionId = actionId,
            ComponentState = state ?? new Dictionary<string, object?>(),
        });

    private static JsonElement Wire(UIIncrementDto inc) => JsonSerializer.SerializeToElement(inc, Json);

    private static JsonElement FindCrud(JsonElement node)
    {
        if (node.ValueKind == JsonValueKind.Object)
        {
            if (node.TryGetProperty("type", out var t) && t.ValueKind == JsonValueKind.String && t.GetString() == "Crud")
                return node;
            foreach (var p in node.EnumerateObject())
                if (FindCrud(p.Value) is { ValueKind: not JsonValueKind.Undefined } found) return found;
        }
        else if (node.ValueKind == JsonValueKind.Array)
        {
            foreach (var e in node.EnumerateArray())
                if (FindCrud(e) is { ValueKind: not JsonValueKind.Undefined } found) return found;
        }
        return default;
    }

    // ── §1 density ──────────────────────────────────────────────────────────────

    [Fact]
    public void The_app_carries_its_density_and_the_user_switch()
    {
        var compact = AppOf(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(DensityCompactApp).FullName }));
        Assert.Equal("compact", compact.Density);
        Assert.True(compact.DensityToggle);
        var dense = AppOf(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(DensityDenseApp).FullName }));
        Assert.Equal("dense", dense.Density);
        Assert.False(dense.DensityToggle);
        var plain = AppOf(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(DensityPlainApp).FullName }));
        Assert.Null(plain.Density);
        Assert.False(plain.DensityToggle);
        var json = JsonSerializer.Serialize(plain, Json);
        Assert.DoesNotContain("\"density\"", json);
        Assert.DoesNotContain("\"densityToggle\"", json);
    }

    [Fact]
    public void A_code_shell_decides_its_own_density()
    {
        var app = AppOf(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(DensityCodeShellApp).FullName }));
        Assert.Equal("compact", app.Density);
        Assert.False(app.DensityToggle);
    }

    [Fact]
    public void A_yaml_shell_reads_density_in_any_case_and_its_switch()
    {
        foreach (var (written, expected) in new[] { ("COMPACT", "compact"), ("compact", "compact"), ("DENSE", "dense"), ("Dense", "dense"), ("DEFAULT", (string?)null) })
        {
            var dir = Path.Combine(Path.GetTempPath(), "mateu-density-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            try
            {
                File.WriteAllText(Path.Combine(dir, "routes.yaml"), """
                    type: Routes
                    routes:
                      - route: ""
                        layout: shell.yaml
                    """);
                File.WriteAllText(Path.Combine(dir, "shell.yaml"), $"""
                    type: AppShell
                    title: Back office
                    density: {written}
                    densityToggle: true
                    menu:
                      - {"{"}type: RouteLink, label: Home, route: home{"}"}
                    """);
                var handler = new SyncHandler(new MateuRegistry(typeof(Mateu.Uidl.Form).Assembly), specsDir: dir);
                var app = AppOf(handler.Handle(new RunActionRqDto { Route = "/", ConsumedRoute = "_empty", ActionId = "" }));
                Assert.Equal(expected, app.Density);
                Assert.True(app.DensityToggle);
            }
            finally
            {
                Directory.Delete(dir, recursive: true);
            }
        }
    }

    // ── §2 cells ────────────────────────────────────────────────────────────────

    [Fact]
    public void Columns_carry_icons_by_value_and_tone_rules_and_the_listing_its_row_rules()
    {
        var crud = FindCrud(Wire(Run(typeof(Wave1Shipments), "/wave1-shipments", "")));
        var columns = crud.GetProperty("columns").EnumerateArray()
            .Select(c => c.GetProperty("metadata")).ToDictionary(c => c.GetProperty("id").GetString()!);
        var icons = columns["mode"].GetProperty("icons");
        Assert.Equal("vaadin:airplane", icons.GetProperty("AIR").GetProperty("icon").GetString());
        Assert.Equal("Air", icons.GetProperty("AIR").GetProperty("label").GetString());
        Assert.False(icons.GetProperty("AIR").TryGetProperty("tone", out _)); // blank tone omitted
        Assert.Equal("info", icons.GetProperty("SEA").GetProperty("tone").GetString());
        var rules = columns["amount"].GetProperty("toneWhen").EnumerateArray().ToList();
        Assert.Equal(["row.amount < 0", "row.amount > 1000"], rules.Select(r => r.GetProperty("expression").GetString()));
        Assert.False(columns["ref"].TryGetProperty("toneWhen", out _));
        // the blank rule on the row class is dropped
        var rowRules = crud.GetProperty("rowToneWhen").EnumerateArray().ToList();
        Assert.Single(rowRules);
        Assert.Equal("danger", rowRules[0].GetProperty("tone").GetString());
    }

    [Fact]
    public void Span_grouping_names_the_parent_columns_and_defaults_them_to_the_group_column()
    {
        var declared = FindCrud(Wire(Run(typeof(Wave1Lines), "/wave1-lines", "")));
        Assert.Equal("span", declared.GetProperty("groupDisplay").GetString());
        Assert.Equal(["orderRef", "customer"], declared.GetProperty("groupColumns").EnumerateArray().Select(c => c.GetString()));
        var implicitColumns = FindCrud(Wire(Run(typeof(Wave1PlainSpanLines), "/wave1-plain-span", "")));
        Assert.Equal(["orderRef"], implicitColumns.GetProperty("groupColumns").EnumerateArray().Select(c => c.GetString()));
        Assert.Equal("bottom", implicitColumns.GetProperty("summaryPosition").GetString());
    }

    // ── §3 summary band ─────────────────────────────────────────────────────────

    private static List<(string Label, double Amount)> BandOf(UIIncrementDto inc)
    {
        var crud = Wire(inc).GetProperty("fragments")[0].GetProperty("data").GetProperty("crud");
        return crud.GetProperty("summary").GetProperty("lines").EnumerateArray()
            .Select(l => (l.GetProperty("label").GetString()!, l.GetProperty("values")[0].GetProperty("value").GetDouble()))
            .ToList();
    }

    [Fact]
    public void The_summary_band_of_a_crud_covers_the_whole_filtered_set_and_follows_the_filters()
    {
        // page size 1: the band still adds up every matching row, not only the visible one
        var all = BandOf(Run(typeof(Wave1PaymentsCrud), "/wave1-payments", "search",
            new Dictionary<string, object?> { ["size"] = 1 }));
        Assert.Equal([("eur", 12.5), ("USD", 4.0)], all);
        var filtered = BandOf(Run(typeof(Wave1PaymentsCrud), "/wave1-payments", "search",
            new Dictionary<string, object?> { ["size"] = 1, ["currency"] = "USD" }));
        Assert.Equal([("USD", 4.0)], filtered);
    }

    [Fact]
    public void A_custom_listing_keeps_the_band_it_computed_itself()
    {
        var band = BandOf(Run(typeof(Wave1OwnBandListing), "/wave1-own-band", "search"));
        Assert.Equal([("All", 99.0)], band);
    }
}

[UI("density-tests/compact"), App("Compact", Density = Density.Compact, DensityToggle = true)]
public class DensityCompactApp
{
    [MenuItem("Overview")] public void Overview() { }
}

[UI("density-tests/dense"), App("Dense", Density = Density.Dense)]
public class DensityDenseApp
{
    [MenuItem("Overview")] public void Overview() { }
}

[UI("density-tests/plain"), App("Plain")]
public class DensityPlainApp
{
    [MenuItem("Overview")] public void Overview() { }
}

[UI("density-tests/code"), App("Code", DensityToggle = true)]
public class DensityCodeShellApp : IAppSupplier
{
    public AppShell GetApp() => new("Code", [new MenuItemDto("Overview", "/overview", "")])
    {
        Density = Density.Compact,
        DensityToggle = false,
    };
}

[ToneWhen("row.amount < 0", "danger"), ToneWhen(" ", "warning")]
public class Wave1Shipment
{
    public string Ref { get; set; } = "";
    [IconFor("AIR", "vaadin:airplane", Label = "Air", Tone = " "), IconFor("SEA", "vaadin:boat", Tone = "info")]
    public string Mode { get; set; } = "";
    [ToneWhen("row.amount < 0", "danger"), ToneWhen("row.amount > 1000", "success")]
    public double Amount { get; set; }
}

[UI("wave1-shipments"), Title("Shipments")]
public class Wave1Shipments : IListing<Wave1Shipment>
{
    public ListingData<Wave1Shipment> Search(SearchRequest request) => ListingData.From(new List<Wave1Shipment>());
}

public class Wave1Line
{
    [GroupBy(Display = GroupDisplay.Span, Columns = ["orderRef", "customer"])]
    public string OrderRef { get; set; } = "";
    public string Customer { get; set; } = "";
    public int Qty { get; set; }
}

[UI("wave1-lines"), Title("Lines")]
public class Wave1Lines : IListing<Wave1Line>
{
    public ListingData<Wave1Line> Search(SearchRequest request) => ListingData.From(new List<Wave1Line>());
}

[Summary(Position = SummaryPosition.Bottom)]
public class Wave1PlainSpanLine
{
    [GroupBy(Display = GroupDisplay.Span)] public string OrderRef { get; set; } = "";
    public int Qty { get; set; }
}

[UI("wave1-plain-span"), Title("Lines")]
public class Wave1PlainSpanLines : IListing<Wave1PlainSpanLine>
{
    public ListingData<Wave1PlainSpanLine> Search(SearchRequest request) => ListingData.From(new List<Wave1PlainSpanLine>());
}

[Summary("currency")]
public class Wave1Payment
{
    public string Id { get; set; } = "";
    public string Currency { get; set; } = "";
    [Money, Aggregate(AggregateFunction.Sum)] public double Amount { get; set; }
}

[UI("wave1-payments"), Title("Payments")]
public class Wave1PaymentsCrud : Crud<Wave1Payment>
{
    private static readonly List<Wave1Payment> Store =
    [
        new() { Id = "1", Currency = "USD", Amount = 4 },
        new() { Id = "2", Currency = "eur", Amount = 10.5 },
        new() { Id = "3", Currency = "eur", Amount = 2 },
    ];

    public override IEnumerable<Wave1Payment> Fetch(string? search) => Store;
    public override Wave1Payment? Get(string id) => Store.FirstOrDefault(p => p.Id == id);
}

[UI("wave1-own-band"), Title("Payments")]
public class Wave1OwnBandListing : IListing<Wave1Payment>
{
    public ListingData<Wave1Payment> Search(SearchRequest request) =>
        ListingData.From(new List<Wave1Payment> { new() { Id = "1", Currency = "EUR", Amount = 1 } })
            .WithSummary(new ListingSummaryBand([new SummaryLine("All", [new SummaryValue("Amount", 99.0, "money")])]));
}
