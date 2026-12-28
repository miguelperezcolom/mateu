using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class NlCityRow
{
    public string Id { get; set; } = "";
}

[UI("nl-cities"), Title("Cities")]
public class NlCities : Listing<HotelFilters, NlCityRow>, ISelector<NlCityRow>
{
    public override ListingData<NlCityRow> Search(SearchRequest request) => ListingData.From<NlCityRow>([]);

    public SelectedItem Selected(NlCityRow row) => new(row.Id, row.Id);
}

public class NlAddress
{
    [Lookup] public string? City { get; set; } = "";
    [Searchable(typeof(NlCities))] public string? Code { get; set; } = "";
}

public class NlSupplier : IOptionsSupplier
{
    public string? Name { get; set; } = "none";
    [Lookup] public string? City { get; set; } = "";
    [Searchable(typeof(NlCities))] public string? Code { get; set; } = "";
    [Lookup, EyesOnly(Roles = ["boss"])] public string? Secret { get; set; } = "";
    [Lookup, Hidden] public string? Undrawn { get; set; } = "";
    public NlAddress Address { get; set; } = new();

    public IReadOnlyList<Option> Options(string fieldName) =>
        fieldName is "city" or "secret" or "undrawn" ? [new("own", $"{fieldName} of {Name}"), new("x", "another")] : [];
}

public static class NlPageOptions
{
    public static IReadOnlyList<Option> Of(string field) =>
        field is "city" or "supplier-address-city" ? [new("page", $"page's {field}")] : [];
}

public class NlPurchase
{
    public string Id { get; set; } = "";
    [Lookup] public string? City { get; set; } = "";
    public NlSupplier Supplier { get; set; } = new();
}

[UI("nl-page")]
public class NlPage : IOptionsSupplier
{
    [Lookup] public string? City { get; set; } = "";
    [Searchable(typeof(NlCities))] public string? Code { get; set; } = "";
    public NlSupplier Supplier { get; set; } = new();
    [EyesOnly(Roles = ["boss"])] public NlSupplier Closed { get; set; } = new();

    public IReadOnlyList<Option> Options(string fieldName) => NlPageOptions.Of(fieldName);
}

[UI("nl-crud")]
public class NlPurchases : Crud<NlPurchase>, IOptionsSupplier
{
    public static readonly NlPurchase Stored = new() { Id = "1" };

    public override IEnumerable<NlPurchase> Fetch(string? search) => [Stored];
    public override NlPurchase? Get(string id) => Stored;
    public override void Save(NlPurchase entity) { }

    public IReadOnlyList<Option> Options(string fieldName) => NlPageOptions.Of(fieldName);
}

[UI("nl-listing")]
public class NlPurchaseListing : IListing<NlPurchase>, INavigable<NlPurchase, string>, IEditable<NlPurchase, string>,
    ICreatable<NlPurchase, string>, IOptionsSupplier
{
    public ListingData<NlPurchase> Search(SearchRequest request) => ListingData.From<NlPurchase>([NlPurchases.Stored]);
    public NlPurchase View(string id) => NlPurchases.Stored;
    public NlPurchase Edit(string id) => NlPurchases.Stored;
    public string Save(NlPurchase editor) => editor.Id;
    public NlPurchase CreationForm() => new();
    public string Create(NlPurchase form) => "2";

    public IReadOnlyList<Option> Options(string fieldName) => NlPageOptions.Of(fieldName);
}

[UI("nl-view")]
public class NlPurchaseView : AutoEditableView<NlPurchase>, IOptionsSupplier
{
    public override NlPurchase Load() => NlPurchases.Stored;
    public override void Persist(NlPurchase entity) { }

    public IReadOnlyList<Option> Options(string fieldName) => NlPageOptions.Of(fieldName);
}

[UI("nl-wizard")]
public class NlWizard : Wizard, IOptionsSupplier
{
    [Step(1), Lookup] public string? City { get; set; } = "";
    [Step(1)] public NlSupplier Supplier { get; set; } = new();
    [Step(2)] public NlSupplier Later { get; set; } = new();

    public override Message Complete() => new("done");

    public IReadOnlyList<Option> Options(string fieldName) => NlPageOptions.Of(fieldName);
}

[UI("nl-free-form")]
public class NlFreeForm
{
    public Dictionary<string, object?> Any { get; set; } = [];
    public JsonNode? Tree { get; set; }
    public NlAddress Address { get; set; } = new() { City = "Palma" };

    [Action] public NlFreeForm Again() => this;
}

[UI("nl-labels")]
public class NlLabels : IOptionsSupplier
{
    public NlSupplier Supplier { get; set; } = new() { Name = "Acme", City = "own", Secret = "own", Address = new() { City = "page" } };
    public NlAddress Unnamed { get; set; } = new() { City = "7" };

    public IReadOnlyList<Option> Options(string fieldName) => NlPageOptions.Of(fieldName);
}

/// <summary>A lookup is searched, and a selector opened, wherever it is drawn: as one of the page's own fields or
/// in a nested form at any depth. And a state repeats, flattened, only its declared nested forms.</summary>
public class NestedLookupTests
{
    private static JsonNode Ask(string route, Type view, string actionId = "", JsonNode? state = null, string text = "", string role = "anyone")
    {
        var increment = new SyncHandler(new MateuRegistry(typeof(NestedLookupTests).Assembly), identity: () => new Identity(Roles: [role]))
            .Handle(new RunActionRqDto
            {
                Route = "/" + route,
                ConsumedRoute = "/" + route.Split('/')[0],
                ServerSideType = view.FullName,
                ActionId = actionId,
                ComponentState = state is null ? [] : JsonSerializer.Deserialize<Dictionary<string, object?>>(state.ToJsonString())!,
                Parameters = new() { ["searchText"] = JsonSerializer.SerializeToElement(text) },
            });
        return JsonNode.Parse(JsonSerializer.Serialize<object>(increment, new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;
    }

    [Fact]
    public void A_nested_forms_lookup_shows_its_label_on_load()
    {
        var data = Ask("nl-labels", typeof(NlLabels))["fragments"]![0]!["data"]!.AsObject();
        Assert.Equal("city of Acme", (string)data["supplier-city-label"]!);
        Assert.Equal("page's supplier-address-city", (string)data["supplier-address-city-label"]!);
        Assert.Equal("own", (string)data["supplier-city"]!["content"]![0]!["value"]!);
        Assert.False(data.ContainsKey("supplier-secret-label")); // not shown to this caller
        Assert.False(data.ContainsKey("unnamed-city-label")); // nobody names it: the id is shown
    }

    private static (JsonNode Page, List<string> Actions) Loaded(string route, Type view)
    {
        var page = Ask(route, view)["fragments"]![0]!;
        return (page, page["component"]!["actions"]!.AsArray().Select(a => (string)a!["id"]!).ToList());
    }

    public static TheoryData<string, Type> Places => new()
    {
        { "nl-page", typeof(NlPage) },
        { "nl-crud/new", typeof(NlPurchases) },
        { "nl-crud/1/edit", typeof(NlPurchases) },
        { "nl-listing/new", typeof(NlPurchaseListing) },
        { "nl-listing/1/edit", typeof(NlPurchaseListing) },
        { "nl-view/edit", typeof(NlPurchaseView) },
        { "nl-wizard", typeof(NlWizard) },
    };

    [Theory]
    [MemberData(nameof(Places))]
    public void A_lookup_is_declared_and_searched(string route, Type view)
    {
        var (page, actions) = Loaded(route, view);
        var state = page["state"]!;
        state["supplier-name"] = "Acme";
        foreach (var (field, text, label) in new[]
                 {
                     ("city", "", "page's city"),
                     ("supplier-city", "OF", "city of Acme"),
                     ("supplier-address-city", "", "page's supplier-address-city"),
                 })
        {
            Assert.Contains($"\"search-{field}\"", page["component"]!["children"]!.ToJsonString());
            Assert.Contains($"search-{field}", actions);
            var found = Ask(route, view, $"search-{field}", state, text)["fragments"]![0]!["data"]![field]!;
            Assert.Equal(label, (string)Assert.Single(found["content"]!.AsArray())!["label"]!);
            Assert.Equal(1, (int)found["totalElements"]!);
        }
        Assert.Equal("none", NlPurchases.Stored.Supplier.Name);
    }

    [Theory]
    [MemberData(nameof(Places))]
    public void A_selector_is_declared_and_opened(string route, Type view)
    {
        var (page, actions) = Loaded(route, view);
        foreach (var field in new[] { "supplier-code", "supplier-address-code" })
        {
            Assert.Contains($"codesearch-{field}", actions);
            var dialog = Ask(route, view, $"codesearch-{field}", page["state"])["fragments"]![0]!;
            Assert.Equal("Add", (string)dialog["action"]!);
            Assert.Contains($"\"_fieldId\":\"{field}\"", dialog.ToJsonString());
        }
    }

    [Fact]
    public void A_page_declares_its_own_selectors() => Assert.Contains("codesearch-code", Loaded("nl-page", typeof(NlPage)).Actions);

    [Theory]
    [InlineData("search-closed-city")]
    [InlineData("codesearch-closed-code")]
    [InlineData("search-supplier-secret")]
    [InlineData("search-supplier-undrawn")]
    [InlineData("search-supplier-name")]
    [InlineData("search-supplier-nothing")]
    [InlineData("search-nothing-city")]
    [InlineData("codesearch-supplier-city")]
    public void What_is_not_drawn_for_the_caller_is_neither_declared_nor_answered(string actionId)
    {
        Assert.DoesNotContain(actionId, Loaded("nl-page", typeof(NlPage)).Actions);
        Assert.Throws<MateuForbiddenException>(() => Ask("nl-page", typeof(NlPage), actionId));
    }

    [Fact]
    public void Who_may_see_the_form_is_answered() =>
        Assert.Contains("city of none", Ask("nl-page", typeof(NlPage), "search-closed-city", role: "boss").ToJsonString());

    [Fact]
    public void Another_step_s_lookup_is_refused() =>
        Assert.Throws<MateuForbiddenException>(() =>
            Ask("nl-wizard", typeof(NlWizard), "search-later-city", new JsonObject { ["__step"] = 1 }));

    [Fact]
    public void Free_form_data_travels_whole_and_once()
    {
        JsonNode deep = new JsonObject { ["leaf"] = "v" };
        for (var i = 0; i < 12; i++) deep = new JsonObject { ["leaf"] = "v", ["a"] = deep };
        var state = Ask("nl-free-form", typeof(NlFreeForm), "again", new JsonObject { ["any"] = deep, ["tree"] = deep.DeepClone() })
            ["fragments"]![0]!["state"]!.AsObject();
        Assert.DoesNotContain(state, entry => entry.Key.StartsWith("any-") || entry.Key.StartsWith("tree-"));
        Assert.True(state.ToJsonString().Length < 5000);
        Assert.Equal("Palma", (string)state["address-city"]!);
        Assert.Equal("Palma", (string)state["address"]!["city"]!);
    }
}
