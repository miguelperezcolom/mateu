using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class PsItem
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";

    public static List<PsItem> All() =>
        Enumerable.Range(0, 60).Select(i => new PsItem { Id = $"{i}", Name = $"Item {i}" }).ToList();
}

[UI("ps-crud"), PageSize(25)]
public class PsCrud : Crud<PsItem>
{
    public override IEnumerable<PsItem> Fetch(string? search) => PsItem.All();
    public override PsItem? Get(string id) => null;
    public override void Save(PsItem entity) { }
    public override void Delete(string id) { }
}

// the supplier wins over the attribute (Java's PageSizeSupplier over @PageSize)
[UI("ps-listing"), PageSize(7)]
public class PsListing : IListing<PsItem>, IPageSizeSupplier
{
    public int PageSize() => 3;
    public ListingData<PsItem> Search(SearchRequest request) => ListingData.From(PsItem.All());
}

[UI("ps-plain")]
public class PsPlainListing : IListing<PsItem>
{
    public ListingData<PsItem> Search(SearchRequest request) => ListingData.From(PsItem.All());
}

[App("Dark by default", DefaultColorScheme = ColorScheme.Dark)]
public class DarkDefaultApp
{
    [MenuItem("Things")] public Things Home() => new();
}

/// <summary>A listing's declared DEFAULT page size ([PageSize] / IPageSizeSupplier → CrudlDto
/// pageSize, used by a search that asks no size; the user's size wins) and an app's DEFAULT colour
/// scheme ([App(DefaultColorScheme)] → AppDto.defaultColorScheme + the served page's
/// mateu-color-scheme meta). Java's @PageSize / @App(defaultColorScheme).</summary>
public class PageSizeAndColorSchemeTests
{
    private static SyncHandler Handler() => new(new MateuRegistry(typeof(PsCrud).Assembly));

    private static string Render(UIIncrementDto inc) =>
        JsonSerializer.Serialize(inc, new JsonSerializerOptions(JsonSerializerDefaults.Web));

    private static JsonNode SearchPage(Type view, Dictionary<string, object?> state)
    {
        var inc = Handler().Handle(new RunActionRqDto { ServerSideType = view.FullName, ActionId = "search", ComponentState = state });
        return JsonNode.Parse(Render(inc))!["fragments"]![0]!["data"]!["crud"]!["page"]!;
    }

    [Fact]
    public void A_crud_carries_its_declared_page_size_on_the_wire()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(PsCrud).FullName }));
        Assert.Contains("\"pageSize\":25", json);
    }

    [Fact]
    public void A_listing_supplier_wins_over_the_attribute()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(PsListing).FullName }));
        Assert.Contains("\"pageSize\":3", json);
    }

    [Fact]
    public void An_undeclared_listing_keeps_the_renderer_default()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(PsPlainListing).FullName }));
        Assert.Contains("\"pageSize\":10", json);
    }

    [Fact]
    public void A_search_without_a_size_uses_the_declared_default()
    {
        var page = SearchPage(typeof(PsCrud), new() { ["page"] = 0 });
        Assert.Equal(25, page["pageSize"]!.GetValue<int>());
        Assert.Equal(25, page["content"]!.AsArray().Count);
        var listing = SearchPage(typeof(PsListing), new() { ["page"] = 1 });
        Assert.Equal(3, listing["pageSize"]!.GetValue<int>());
        Assert.Equal(3, listing["content"]!.AsArray().Count);
    }

    [Fact]
    public void The_users_size_wins_over_the_declared_default()
    {
        var page = SearchPage(typeof(PsCrud), new() { ["page"] = 0, ["size"] = 5 });
        Assert.Equal(5, page["pageSize"]!.GetValue<int>());
        Assert.Equal(5, page["content"]!.AsArray().Count);
    }

    [Fact]
    public void An_app_declares_its_default_colour_scheme()
    {
        var dark = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(DarkDefaultApp).FullName }));
        Assert.Contains("\"defaultColorScheme\":\"dark\"", dark);
        // System (the default) leaves it out: the device decides
        var plain = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(ThemeToggleApp).FullName }));
        Assert.DoesNotContain("defaultColorScheme", plain);
    }

    [Fact]
    public void The_wire_value_is_light_dark_or_nothing()
    {
        Assert.Equal("dark", ColorSchemes.WireValue(ColorScheme.Dark));
        Assert.Equal("light", ColorSchemes.WireValue(ColorScheme.Light));
        Assert.Null(ColorSchemes.WireValue(ColorScheme.System));
        Assert.Equal("dark", ColorSchemes.FromText(" Dark "));
        Assert.Null(ColorSchemes.FromText("system"));
        Assert.Null(ColorSchemes.FromText("purple"));
        Assert.Equal("dark", ColorSchemes.Of(typeof(DarkDefaultApp)));
        Assert.Equal("light", ColorSchemes.Of(null, new Dictionary<object, object> { ["defaultColorScheme"] = "light" }));
    }

    [Fact]
    public void The_served_page_carries_the_scheme_right_after_head()
    {
        const string page = "<!doctype html><html><head lang=\"x\"><script src=\"/assets/mateu-theme.js\"></script></head></html>";
        Assert.Equal(
            "<!doctype html><html><head lang=\"x\"><meta name=\"mateu-color-scheme\" content=\"dark\"><script src=\"/assets/mateu-theme.js\"></script></head></html>",
            ColorSchemes.Head(page, "dark"));
        Assert.Equal(page, ColorSchemes.Head(page, null));
        Assert.Equal(page, ColorSchemes.Head(page, "purple"));
        var once = ColorSchemes.Head(page, "light");
        Assert.Equal(once, ColorSchemes.Head(once, "dark"));
        Assert.Equal("<p>no head</p>", ColorSchemes.Head("<p>no head</p>", "dark"));
    }

    [Fact]
    public void A_yaml_app_shell_declares_it_too()
    {
        var shell = new Dictionary<object, object> { ["title"] = "Y", ["defaultColorScheme"] = "dark" };
        var meta = (AppMetadataDto)YamlAppShell.Map(shell, "/y", null, null).Metadata;
        Assert.Equal("dark", meta.DefaultColorScheme);
        var system = (AppMetadataDto)YamlAppShell.Map(new Dictionary<object, object> { ["title"] = "Y", ["defaultColorScheme"] = "system" }, "/y", null, null).Metadata;
        Assert.Null(system.DefaultColorScheme);
    }
}
