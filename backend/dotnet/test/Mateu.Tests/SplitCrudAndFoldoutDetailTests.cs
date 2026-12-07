using System.Text.Json;
using System.Text.Json.Serialization;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("split-things"), Title("Things"), SplitCrud]
public class SplitThings : Crud<Thing>
{
    public static readonly List<Thing> Stored =
        [new() { Id = "1", Name = "Alpha" }, new() { Id = "2", Name = "Beta" }];

    public override IEnumerable<Thing> Fetch(string? search) => Stored;

    public override void Save(Thing entity)
    {
        if (string.IsNullOrEmpty(entity.Id)) entity.Id = Guid.NewGuid().ToString();
        Stored.RemoveAll(t => t.Id == entity.Id);
        Stored.Add(entity);
    }
}

[FoldoutDetail(Overview = ["Reserva", "Importes"], Folded = ["Seguimiento"])]
public class FoldoutReserva
{
    [Section("Reserva")] public string? Locator { get; set; } = "QN29HB";
    public string? Hotel { get; set; } = "MRU01";
    public string? Partner { get; set; } = "";
    [Section("Titular")] public string? Holder { get; set; } = "Giulia Keller";
    public string? Phone { get; set; }
    [Section("Pagos")] public List<string> Payments { get; set; } = [];
    [Section("Importes")] public string? Total { get; set; } = "306.00 EUR";
    [Section("Cancelación")] public string? Cancellation { get; set; } = " ";
    [Section("Seguimiento")] public string? Version { get; set; } = "2";
}

[UI("foldout-reserva")]
public class FoldoutReservaPage : AutoEditableView<FoldoutReserva>
{
    public override FoldoutReserva Load() => new();
    public override void Persist(FoldoutReserva entity) { }
}

/// <summary>[SplitCrud] (port idiom: a modeless create/edit drawer beside the listing, no Cancel on
/// the creation form, no Back to list) and [FoldoutDetail] + [Section(PanelWidth)], mirroring
/// Java's SplitCrud / FoldoutDetailSyncTest and Python's test_split_crud_and_foldout_detail.</summary>
public class SplitCrudAndFoldoutDetailTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static SyncHandler Handler() => new(new MateuRegistry(typeof(SplitThings).Assembly));

    private static JsonElement Tree(UIIncrementDto inc) =>
        JsonDocument.Parse(JsonSerializer.Serialize(inc, Json)).RootElement;

    private static IEnumerable<JsonElement> Walk(JsonElement e)
    {
        yield return e;
        if (e.ValueKind == JsonValueKind.Object)
            foreach (var p in e.EnumerateObject())
                foreach (var x in Walk(p.Value)) yield return x;
        else if (e.ValueKind == JsonValueKind.Array)
            foreach (var v in e.EnumerateArray())
                foreach (var x in Walk(v)) yield return x;
    }

    private static IEnumerable<JsonElement> OfType(UIIncrementDto inc, string type) =>
        Walk(Tree(inc)).Where(e => e.ValueKind == JsonValueKind.Object
            && e.TryGetProperty("type", out var t) && t.ValueKind == JsonValueKind.String && t.GetString() == type);

    private static UIIncrementDto Act(string actionId, Dictionary<string, object?>? parameters = null) =>
        Handler().Handle(new RunActionRqDto
        {
            Route = "/split-things", ActionId = actionId, Parameters = parameters ?? [],
            ServerSideType = typeof(SplitThings).FullName, InitiatorComponentId = "ux_list",
        });

    private static List<string?> ToolbarIds(UIIncrementDto inc) =>
        OfType(inc, "Page").SelectMany(p => p.GetProperty("toolbar").EnumerateArray())
            .Select(b => b.GetProperty("actionId").GetString()).ToList();

    [Fact]
    public void Split_crud_opens_the_form_in_a_modeless_drawer_beside_the_listing()
    {
        var inc = Act("new");
        Assert.Equal("Add", Assert.Single(inc.Fragments).Action);
        var drawer = Assert.IsType<DrawerMetadataDto>(((ClientSideComponentDto)inc.Fragments[0].Component!).Metadata);
        Assert.True(drawer.Modeless);
    }

    [Fact]
    public void Split_crud_creation_form_has_no_cancel()
    {
        var ids = ToolbarIds(Act("new"));
        Assert.DoesNotContain("cancel-new", ids);
        Assert.Contains("create", ids);
    }

    [Fact]
    public void Split_crud_edit_keeps_cancel_and_the_view_page_has_no_back_to_list()
    {
        Assert.Contains("cancel-edit", ToolbarIds(Act("view", new() { ["id"] = "1" })));
        var view = Handler().Handle(new RunActionRqDto { Route = "/split-things/1", ActionId = "" });
        Assert.DoesNotContain("cancel-view", ToolbarIds(view));
    }

    [Fact]
    public void Split_crud_save_refreshes_the_listing()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            Route = "/split-things/new", ActionId = "create",
            ComponentState = new Dictionary<string, object?> { ["name"] = "Gamma" },
            ServerSideType = typeof(SplitThings).FullName, InitiatorComponentId = "ux_list",
        });
        Assert.Contains(SplitThings.Stored, t => t.Name == "Gamma");
        Assert.Contains(inc.Commands, c => c.Type == "RunAction");
    }

    private static UIIncrementDto View() => Handler().Handle(new RunActionRqDto
    {
        Route = "/foldout-reserva/view", ConsumedRoute = "/foldout-reserva", ActionId = "",
        ServerSideType = typeof(FoldoutReservaPage).FullName,
    });

    [Fact]
    public void The_read_only_view_is_an_overview_plus_one_panel_per_section_with_content()
    {
        var foldout = Assert.Single(OfType(View(), "FoldoutLayout"));
        var panels = foldout.GetProperty("panels").EnumerateArray().ToList();
        Assert.Equal(["Titular", "Seguimiento"], panels.Select(p => p.GetProperty("title").GetString()));
        Assert.Equal([true, false], panels.Select(p => p.GetProperty("open").GetBoolean()));
        Assert.Equal("vertical", foldout.GetProperty("orientation").GetString());
    }

    [Fact]
    public void Empty_fields_are_left_out()
    {
        var ids = OfType(View(), "FormField").Select(f => f.GetProperty("fieldId").GetString()).ToHashSet();
        Assert.Superset(new HashSet<string?> { "locator", "hotel", "total", "holder", "version" }, ids);
        Assert.DoesNotContain("partner", ids);
        Assert.DoesNotContain("phone", ids);
        Assert.DoesNotContain("payments", ids);
        Assert.DoesNotContain("cancellation", ids);
    }

    [Fact]
    public void The_editor_is_not_a_foldout()
    {
        var edit = Handler().Handle(new RunActionRqDto
        {
            Route = "/foldout-reserva/edit", ConsumedRoute = "/foldout-reserva", ActionId = "",
            ServerSideType = typeof(FoldoutReservaPage).FullName,
        });
        Assert.Empty(OfType(edit, "FoldoutLayout"));
    }

    private sealed class Short { public string? A { get; set; } public string? B { get; set; } }
    private sealed class Longer
    {
        public string? A { get; set; } public string? B { get; set; } public string? C { get; set; }
        public string? D { get; set; } public string? E { get; set; }
    }
    private sealed class Listy { public List<string> Rows { get; set; } = []; }

    [Fact]
    public void Panel_widths_follow_the_section_or_the_content()
    {
        var shortProps = typeof(Short).GetProperties();
        var longProps = typeof(Longer).GetProperties();
        var listProps = typeof(Listy).GetProperties();
        Assert.Equal("20rem", ReflectionMapper.PanelWidthOf(null, shortProps));
        Assert.Equal("28rem", ReflectionMapper.PanelWidthOf(null, longProps));
        Assert.Equal("44rem", ReflectionMapper.PanelWidthOf(null, listProps));
        Assert.Equal("28rem", ReflectionMapper.PanelWidthOf(new SectionAttribute("x") { PanelWidth = PanelWidth.Medium }, shortProps));
        Assert.Equal("44rem", ReflectionMapper.PanelWidthOf(new SectionAttribute("x") { PanelWidth = PanelWidth.Wide }, shortProps));
        Assert.Equal("20rem", ReflectionMapper.PanelWidthOf(new SectionAttribute("x") { PanelWidth = PanelWidth.Narrow }, listProps));
    }
}
