using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>What the bank and transfers cases found, on the .NET server (Java is the reference).</summary>
public class Ports7Tests
{
    public enum P7Car
    {
        [Label("Sedan (3)")] Sedan = 3,
        PeopleMover = 9,
    }

    [UI("p7/names"), FormValidation("state.BirthDate != ''", "birthDate", "Say when")]
    public class P7Names : IOptionsSupplier
    {
        [Hidden("state.BirthDate != ''")] public string BirthDate { get; set; } = "";
        public string HomeCountry { get; set; } = "";
        public P7Car Car { get; set; } = P7Car.PeopleMover;
        public List<P7Car> Extras { get; set; } = [P7Car.Sedan];

        public IReadOnlyList<Option> Options(string fieldName) =>
            fieldName == nameof(HomeCountry) ? [new Option("es", "Spain")] : [];

        [Button("Read")]
        public Message Read() => new($"{Car == P7Car.Sedan} {string.Join(",", Extras)}");
    }

    public record P7Row(string Id, P7Car Car);

    [UI("p7/rows"), Title("Rows")]
    public class P7Rows : IListing<P7Row>
    {
        public ListingData<P7Row> Search(SearchRequest request) => ListingData.From([new P7Row("1", P7Car.Sedan)]);

        [Toolbar("Export")]
        public Message Export() => new("exported");
    }

    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    private static JsonNode Run(Type type, string route, string? actionId = null,
        Dictionary<string, object?>? state = null, bool named = true) =>
        JsonNode.Parse(JsonSerializer.Serialize(
            new SyncHandler(new MateuRegistry(typeof(Ports7Tests).Assembly)).Handle(new RunActionRqDto
            {
                Route = route, ConsumedRoute = route, ActionId = actionId, ServerSideType = named ? type.FullName : null,
                InitiatorComponentId = "ux_main", ComponentState = state ?? [], Parameters = [],
            }), Json))!;

    private static IEnumerable<JsonObject> Objects(JsonNode? node) => node switch
    {
        JsonObject o => new[] { o }.Concat(o.SelectMany(p => Objects(p.Value))),
        JsonArray a => a.SelectMany(Objects),
        _ => [],
    };

    private static List<string?> OptionsOf(JsonNode wire, string fieldId) =>
        Objects(wire).Where(o => (string?)o["fieldId"] == fieldId && o["options"] is JsonArray)
            .SelectMany(o => (JsonArray)o["options"]!).Select(o => (string?)o!["value"]).ToList();

    [Fact]
    public void Options_answer_to_the_name_in_the_source_too()
    {
        var wire = Run(typeof(P7Names), "p7/names");
        Assert.Equal(["es"], OptionsOf(wire, "homeCountry"));
    }

    [Fact]
    public void An_enum_comes_back_as_it_was_assigned()
    {
        var wire = Run(typeof(P7Names), "p7/names");
        Assert.Equal(["Sedan", "PeopleMover"], OptionsOf(wire, "car"));
        var component = wire["fragments"]![0]!["component"]!;
        Assert.Equal("PeopleMover", (string?)component["initialData"]!["car"]);
        Assert.Equal("""["Sedan"]""", component["initialData"]!["extras"]!.ToJsonString());
        var answer = Run(typeof(P7Names), "p7/names", "read", new()
        {
            ["car"] = JsonSerializer.SerializeToElement("Sedan"),
            ["extras"] = JsonSerializer.SerializeToElement(new[] { "Sedan", "PeopleMover" }),
        });
        Assert.Equal("True Sedan,PeopleMover", (string?)answer["messages"]![0]!["text"]);
    }

    [Fact]
    public void Every_component_of_the_catalogue_has_a_record_to_build_it_with()
    {
        // not components a view builds: app-wide data, wrappers the mapper makes itself, and Tab (TabPanel here)
        string[] notFluent = ["AppData", "AppState", "ButtonGroup", "CustomField", "Data", "FormRow",
            "FutureComponent", "KPI", "Partial", "State", "Tab"];
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "backend/shared/uidl/uidl-catalog.json")))
            dir = dir.Parent;
        var catalogue = JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "backend/shared/uidl/uidl-catalog.json")))!;
        var exported = typeof(UIAttribute).Assembly.GetExportedTypes().Select(t => t.Name.Split('`')[0]).ToHashSet();
        Assert.DoesNotContain(catalogue["components"]!.AsArray().Select(c => (string)c!["type"]!),
            // Java's Directory is DirectoryMenu here: Directory is System.IO's
            name => !notFluent.Contains(name) && !exported.Contains(name == "Directory" ? nameof(DirectoryMenu) : name));
    }

    [Fact]
    public void A_query_is_no_part_of_the_route()
    {
        var wire = Run(typeof(P7Names), "/p7/names?x=1&y=a/b", named: false);
        Assert.Equal(typeof(P7Names).FullName, (string?)wire["fragments"]![0]!["component"]!["serverSideType"]);
    }

    [Fact]
    public void A_listing_draws_and_runs_its_own_toolbar()
    {
        var wire = Run(typeof(P7Rows), "p7/rows");
        Assert.Contains(Objects(wire), o => (string?)o["actionId"] == "export" && (string?)o["label"] == "Export");
        Assert.Contains(Objects(wire), o => (string?)o["id"] == "export");
        Assert.Equal("exported", (string?)Run(typeof(P7Rows), "p7/rows", "export")["messages"]![0]!["text"]);
    }

    [Fact]
    public void Expressions_naming_a_property_as_the_source_does_are_told_the_wire_name() =>
        Assert.Equal(["BirthDate"], ExpressionNames.Misnamed(typeof(P7Names)).Select(m => m.Written).Distinct());
}
