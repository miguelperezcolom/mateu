using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class SmHotel
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public static readonly Dictionary<string, string> Names = new() { ["h1"] = "Hotel One", ["h2"] = "Hotel Two", ["h3"] = "Hotel Three" };
}

public class SmNoFilters;

[UI("/multi-hotels")]
public class SmHotels : Listing<SmNoFilters, SmHotel>, ISelector<SmHotel>, ILookupLabelSupplier
{
    public override ListingData<SmHotel> Search(SearchRequest request) =>
        ListingData<SmHotel>.From(SmHotel.Names.Select(n => new SmHotel { Id = n.Key, Name = n.Value }).ToList());

    public SelectedItem Selected(SmHotel row) => new(row.Id, row.Name);

    public string? Label(string fieldName, object id) => SmHotel.Names.GetValueOrDefault($"{id}");
}

public class SmCode
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
}

/// <summary>Reads the checked rows itself.</summary>
[UI("/multi-codes")]
public class SmCodes : Listing<SmNoFilters, SmCode>, ISelectedItemsSupplier<SmCode>
{
    public override ListingData<SmCode> Search(SearchRequest request) =>
        ListingData<SmCode>.From([new SmCode { Id = 1, Name = "One" }, new SmCode { Id = 2, Name = "Two" }]);

    public SelectedItem Selected(SmCode row) => new(row.Id, row.Name);

    public IEnumerable<SelectedItem> SelectedItems(IReadOnlyList<SmCode> rows) => rows.Select(r => new SelectedItem(r.Id, "#" + r.Name));
}

[UI("/multi-search")]
public class SmForm
{
    public static SmForm? Captured;

    [Searchable(typeof(SmHotels))] public List<string> Hotels { get; set; } = ["h1", "h3"];
    [Searchable(typeof(SmCodes))] public HashSet<long> Codes { get; set; } = [];
    [Searchable(typeof(SmHotels))] public Guid[] Refs { get; set; } = [];
    [Searchable(typeof(SmHotels))] public string Hotel { get; set; } = "h2";

    [Button]
    public void Capture() => Captured = this;
}

[UI("/multi-strict")]
public class SmStrict : Listing<SmNoFilters, SmHotel>, ISelector<SmHotel>, ILookupLabelSupplier
{
    public override ListingData<SmHotel> Search(SearchRequest request) => ListingData<SmHotel>.From([]);
    public SelectedItem Selected(SmHotel row) => new(row.Id, row.Name);
    public string? Label(string fieldName, object id) => SmHotel.Names[$"{id}"];
}

public class SmPlace
{
    [Searchable(typeof(SmHotels))] public List<string> Hotels { get; set; } = ["h1"];
}

[UI("/multi-edges")]
public class SmEdges
{
    public static SmEdges? Captured;

    public SmPlace Place { get; set; } = new();
    [Searchable(typeof(SmCodes))] public List<int> Numbers { get; set; } = [];
    [Searchable(typeof(SmStrict))] public List<string> Strict { get; set; } = [];
    [EyesOnly(Roles = ["boss"]), Searchable(typeof(SmHotels))] public List<string> Secret { get; set; } = [];

    [Button]
    public void Capture() => Captured = this;
}

/// <summary>[Searchable] on a multi-valued field (Java's SearchableSelection).</summary>
public class SearchableMultiTests
{
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(SearchableMultiTests).Assembly));

    private static JsonNode Run(Type type, string action = "", Dictionary<string, object?>? state = null, Dictionary<string, object?>? parameters = null) =>
        JsonSerializer.SerializeToNode(Handler.Handle(JsonSerializer.Deserialize<RunActionRqDto>(JsonSerializer.Serialize(new
        {
            route = "multi-search", consumedRoute = "_empty", serverSideType = type.FullName, actionId = action,
            initiatorComponentId = "ms", componentState = state ?? [], parameters = parameters ?? [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static IEnumerable<JsonObject> Find(JsonNode? node, Func<JsonObject, bool> wanted)
    {
        if (node is JsonObject o)
        {
            if (wanted(o)) yield return o;
            foreach (var (_, child) in o)
                foreach (var found in Find(child, wanted)) yield return found;
        }
        if (node is JsonArray a)
            foreach (var child in a)
                foreach (var found in Find(child, wanted)) yield return found;
    }

    private static JsonObject Field(JsonNode answer, string name) =>
        Find(answer, n => $"{n["fieldId"]}" == name && n.ContainsKey("dataType")).First();

    private static JsonNode? Event(JsonNode answer, string name, string? key = null) => answer["commands"]!.AsArray()
        .Where(c => $"{c!["data"]?["eventName"]}" == name && (key is null || $"{c["data"]!["detail"]!["key"]}" == key))
        .Select(c => c!["data"]!["detail"]).FirstOrDefault();

    private static string Value(JsonNode answer) => Event(answer, "value-changed")!["value"]!.ToJsonString();

    private static Dictionary<string, object?> Multi(string field, object[] values, Dictionary<string, string> labels) => new()
    {
        ["fieldId"] = field, ["_searchableField"] = field, ["_searchableMulti"] = true,
        ["_searchableValues"] = values, ["_searchableLabels"] = labels,
    };

    private static object Row(object id, string name) => new { id, name };

    [Fact]
    public void A_multi_valued_field_is_a_searchable_array()
    {
        var answer = Run(typeof(SmForm));
        foreach (var name in new[] { "hotels", "codes", "refs" })
        {
            Assert.Equal("array", $"{Field(answer, name)["dataType"]}");
            Assert.Equal("searchable", $"{Field(answer, name)["stereotype"]}");
        }
        Assert.Equal("string", $"{Field(answer, "hotel")["dataType"]}");
    }

    [Fact]
    public void The_labels_of_every_id_travel_in_data_and_an_unknown_id_shows_as_itself()
    {
        var data = Run(typeof(SmForm))["fragments"]![0]!["data"]!;
        Assert.Equal("Hotel One, Hotel Three", $"{data["hotels-label"]}");
        Assert.Equal("Hotel Three", $"{data["hotels-labels"]!["h3"]}");
        Assert.Equal("Hotel Two", $"{data["hotel-label"]}");

        data = Run(typeof(SmForm), "", new() { ["hotels"] = new[] { "h2", "zz" } })["fragments"]![0]!["data"]!;
        Assert.Equal("Hotel Two, zz", $"{data["hotels-label"]}");
    }

    [Fact]
    public void The_selector_opens_to_add_to_what_the_field_holds()
    {
        var answer = Run(typeof(SmForm), "codesearch-hotels", new() { ["hotels"] = new[] { "h1", "h3" } });
        var selector = Find(answer, n => $"{n["serverSideType"]}" == typeof(SmHotels).FullName).First();
        var data = selector["initialData"]!;
        Assert.True((bool)data["_searchableMulti"]!);
        Assert.Equal("""["h1","h3"]""", data["_searchableValues"]!.ToJsonString());
        Assert.Equal("Hotel Three", $"{data["_searchableLabels"]!["h3"]}");
        Assert.Equal("hotels", $"{data["fieldId"]}");
        Assert.Equal("hotels", $"{data["_searchableField"]}");
        var listing = Find(selector, n => n.ContainsKey("rowsSelectionEnabled")).First();
        Assert.True((bool)listing["rowsSelectionEnabled"]!);
        Assert.Contains("action-on-row-select-selected", listing["toolbar"]!.ToJsonString());
        Assert.Contains("action-on-row-select-selected", selector["actions"]!.ToJsonString());
    }

    [Fact]
    public void A_single_valued_field_opens_it_without_selection()
    {
        var answer = Run(typeof(SmForm), "codesearch-hotel", new() { ["hotel"] = "h2" });
        var selector = Find(answer, n => $"{n["serverSideType"]}" == typeof(SmHotels).FullName).First();
        Assert.Equal("""{"_fieldId":"hotel"}""", selector["initialData"]!.ToJsonString());
        Assert.DoesNotContain("select-selected", selector.ToJsonString());
    }

    [Fact]
    public void Add_selected_merges_the_checked_rows()
    {
        var state = Multi("hotels", ["h1"], new() { ["h1"] = "Hotel One" });
        state["crud_selected_items"] = new[] { Row("h3", "Hotel Three"), Row("h1", "Hotel One") };
        var answer = Run(typeof(SmHotels), "action-on-row-select-selected", state);
        Assert.Equal("""["h1","h3"]""", Value(answer));
        Assert.Equal("Hotel Three", $"{Event(answer, "data-changed", "hotels-labels")!["value"]!["h3"]}");
        Assert.Equal("Hotel One, Hotel Three", $"{Event(answer, "data-changed", "hotels-label")!["value"]}");
        Assert.Contains("close-modal-requested", answer["commands"]!.ToJsonString());

        var asParameters = Run(typeof(SmHotels), "action-on-row-select-selected", Multi("hotels", [], []),
            new() { ["crud_selected_items"] = new[] { Row("h2", "Hotel Two") } });
        Assert.Equal("""["h2"]""", Value(asParameters));

        var nothing = Run(typeof(SmHotels), "action-on-row-select-selected", Multi("hotels", ["h1"], []));
        Assert.Equal("""["h1"]""", Value(nothing));
    }

    [Fact]
    public void A_row_click_adds_that_row_or_sets_a_single_id()
    {
        var added = Run(typeof(SmHotels), "action-on-row-select", Multi("hotels", ["h1"], []), new() { ["_clickedRow"] = Row("h2", "Hotel Two") });
        Assert.Equal("""["h1","h2"]""", Value(added));

        var set = Run(typeof(SmHotels), "action-on-row-select", new() { ["_fieldId"] = "hotel" }, new() { ["_clickedRow"] = Row("h2", "Hotel Two") });
        Assert.Equal("\"h2\"", Value(set));
        Assert.Equal("Hotel Two", $"{Event(set, "data-changed", "hotel-label")!["value"]}");
    }

    [Fact]
    public void A_selector_may_read_the_checked_rows_itself_and_numbers_stay_numbers()
    {
        var state = Multi("codes", [2], new() { ["2"] = "Two" });
        state["crud_selected_items"] = new[] { Row(1, "One") };
        var answer = Run(typeof(SmCodes), "action-on-row-select-selected", state);
        Assert.Equal("[2,1]", Value(answer));
        Assert.Equal("Two, #One", $"{Event(answer, "data-changed", "codes-label")!["value"]}");
    }

    [Fact]
    public void The_ids_round_trip_into_lists_sets_and_arrays()
    {
        SmForm.Captured = null;
        var guid = Guid.NewGuid();
        Run(typeof(SmForm), "capture", new()
        {
            ["hotels"] = new[] { "h2", "h1" }, ["codes"] = new object[] { 7, "8", 7 },
            ["refs"] = new[] { guid.ToString() }, ["hotel"] = "h3",
        });
        Assert.Equal(["h2", "h1"], SmForm.Captured!.Hotels);
        Assert.Equal([7L, 8L], SmForm.Captured.Codes.Order());
        Assert.Equal([guid], SmForm.Captured.Refs);
        Assert.Equal("h3", SmForm.Captured.Hotel);
    }

    [Fact]
    public void Numbers_are_ids_and_not_rows()
    {
        Assert.Equal("searchable", $"{Field(Run(typeof(SmEdges)), "numbers")["stereotype"]}");
        Run(typeof(SmEdges), "capture", new()
        {
            ["numbers"] = new[] { 1, 2 }, ["place-hotels"] = new[] { "h1", "h2" },
        });
        Assert.Equal([1, 2], SmEdges.Captured!.Numbers);
        Assert.Equal(["h1", "h2"], SmEdges.Captured.Place.Hotels);
    }

    [Fact]
    public void The_selector_of_a_nested_form_s_field_adds_too()
    {
        var answer = Run(typeof(SmEdges), "codesearch-place-hotels", new() { ["place-hotels"] = new[] { "h1", "h3" } });
        var data = Find(answer, n => n["initialData"] is JsonObject d && d.ContainsKey("_searchableMulti")).First()["initialData"]!;
        Assert.Equal("""["h1","h3"]""", data["_searchableValues"]!.ToJsonString());
        Assert.Equal("""{"h1":"Hotel One","h3":"Hotel Three"}""", data["_searchableLabels"]!.ToJsonString());
    }

    [Fact]
    public void An_id_the_supplier_fails_on_shows_as_itself()
    {
        var answer = Run(typeof(SmEdges), "", new() { ["strict"] = new[] { "h1", "gone" } });
        Assert.Equal("""{"h1":"Hotel One","gone":"gone"}""",
            answer["fragments"]![0]!["data"]!["strict-labels"]!.ToJsonString());
    }

    [Fact]
    public void The_selector_of_a_field_the_caller_may_not_see_is_refused() =>
        Assert.Throws<MateuForbiddenException>(() => Run(typeof(SmEdges), "codesearch-secret", new() { ["secret"] = new[] { "h1" } }));
}
