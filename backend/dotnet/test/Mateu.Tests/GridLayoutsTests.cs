using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class GlProduct
{
    public string Name { get; set; } = "";
    public double Price { get; set; }
}

public class GlFilters;

public abstract class GlProducts : Listing<GlFilters, GlProduct>
{
    public override ListingData<GlProduct> Search(SearchRequest request) =>
        ListingData.From(new List<GlProduct> { new() { Name = "Desk", Price = 199 } });
}

[UI("gl-switchable"), Title("Products")]
public class GlSwitchable : GlProducts
{
    public override IReadOnlyList<string> GridLayouts() => ["table", "list", "cards"];
}

[UI("gl-declared-default"), Title("Products")]
public class GlDeclaredDefault : GlProducts
{
    public override string GridLayout() => "cards";
    public override IReadOnlyList<string> GridLayouts() => ["table", "masterDetail"];
}

[UI("gl-listed-default"), Title("Products")]
public class GlListedDefault : GlProducts
{
    public override string GridLayout() => "list";
    public override IReadOnlyList<string> GridLayouts() => ["table", "list", "cards"];
}

[UI("gl-single"), Title("Products")]
public class GlSingle : GlProducts
{
    public override IReadOnlyList<string> GridLayouts() => ["cards", "tree", "auto", "cards"];
}

[UI("gl-plain"), Title("Products")]
public class GlPlain : GlProducts;

public class GlItem
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
}

[UI("gl-items"), Title("Items")]
public class GlItemsCrud : Crud<GlItem>
{
    public override IEnumerable<GlItem> Fetch(string? search) => [new() { Id = "1", Name = "One" }];
    public override void Save(GlItem entity) { }
    public override IReadOnlyList<string> GridLayouts() => ["cards", "table"];
}

/// <summary>User-switchable result views: a listing's GridLayouts() travel as gridLayouts, with
/// gridLayout the default — mirrors Java's GridLayoutsSyncTest.</summary>
public class GridLayoutsTests
{
    private static CrudMetadataDto Listing(Type view, string route)
    {
        var inc = new SyncHandler(new MateuRegistry(typeof(GridLayoutsTests).Assembly))
            .Handle(new RunActionRqDto { Route = route, ConsumedRoute = route, ServerSideType = view.FullName, ActionId = "" });
        return Find(inc.Fragments!.Select(f => f.Component))
               ?? throw new Xunit.Sdk.XunitException("no listing in the increment");
    }

    private static CrudMetadataDto? Find(IEnumerable<ComponentDto?> components)
    {
        foreach (var c in components)
        {
            if (c is null) continue;
            if (c is ClientSideComponentDto { Metadata: CrudMetadataDto crud }) return crud;
            var children = c switch
            {
                ClientSideComponentDto cs => cs.Children,
                ServerSideComponentDto ss => ss.Children,
                _ => null,
            };
            if (Find(children ?? []) is { } found) return found;
        }
        return null;
    }

    [Fact]
    public void The_first_declared_layout_is_the_default()
    {
        var listing = Listing(typeof(GlSwitchable), "/gl-switchable");
        Assert.Equal(["table", "list", "cards"], listing.GridLayouts!);
        Assert.Equal("table", listing.GridLayout);
    }

    [Fact]
    public void A_declared_grid_layout_is_the_default_and_offered_first_when_the_list_leaves_it_out()
    {
        var listing = Listing(typeof(GlDeclaredDefault), "/gl-declared-default");
        Assert.Equal("cards", listing.GridLayout);
        Assert.Equal(["cards", "table", "masterDetail"], listing.GridLayouts!);
    }

    [Fact]
    public void A_declared_grid_layout_the_list_holds_keeps_the_developers_order()
    {
        var listing = Listing(typeof(GlListedDefault), "/gl-listed-default");
        Assert.Equal("list", listing.GridLayout);
        Assert.Equal(["table", "list", "cards"], listing.GridLayouts!);
    }

    [Fact]
    public void Tree_auto_and_duplicates_are_not_choices_and_one_choice_is_no_switcher()
    {
        var listing = Listing(typeof(GlSingle), "/gl-single");
        Assert.Null(listing.GridLayouts);
        Assert.Equal("auto", listing.GridLayout);
    }

    [Fact]
    public void A_listing_that_declares_nothing_offers_no_switcher()
    {
        var listing = Listing(typeof(GlPlain), "/gl-plain");
        Assert.Null(listing.GridLayouts);
        Assert.Equal("auto", listing.GridLayout);
        Assert.DoesNotContain("gridLayouts", System.Text.Json.JsonSerializer.Serialize(listing,
            new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web)));
    }

    [Fact]
    public void A_crud_offers_its_layouts_too()
    {
        var listing = Listing(typeof(GlItemsCrud), "/gl-items");
        Assert.Equal(["cards", "table"], listing.GridLayouts!);
        Assert.Equal("cards", listing.GridLayout);
    }

    [Fact]
    public void A_fluent_listing_and_a_tree_declared_default_follow_the_same_rules()
    {
        var crud = Assert.IsType<CrudMetadataDto>(Assert.IsType<ClientSideComponentDto>(ComponentMapper.Map(
            new ListingComponent { GridLayouts = ["list", "cards"] })).Metadata);
        Assert.Equal(["list", "cards"], crud.GridLayouts!);
        Assert.Equal("list", crud.GridLayout);
        var tree = Assert.IsType<CrudMetadataDto>(Assert.IsType<ClientSideComponentDto>(ComponentMapper.Map(
            new ListingComponent { GridLayout = "tree", GridLayouts = ["list", "cards"] })).Metadata);
        Assert.Null(tree.GridLayouts);
        Assert.Equal("tree", tree.GridLayout);
    }
}
