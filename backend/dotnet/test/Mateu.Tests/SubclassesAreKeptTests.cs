using System.Collections;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class KinRow { public string Open { get; set; } = ""; }
public class KinSubRow : KinRow { public string Extra { get; set; } = ""; }
public class KinPet { public string Id { get; set; } = ""; public string Open { get; set; } = ""; }
public class KinSubPet : KinPet { public string Extra { get; set; } = ""; }
public class KinBase
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public KinPet? One { get; set; }
    public List<KinPet> Pets { get; set; } = [];
    public List<KinRow> NoId { get; set; } = [];
    public Dictionary<string, KinPet> ByKey { get; set; } = [];
    public List<List<KinRow>> Grid { get; set; } = [];
    public List<KinRow> Same { get; set; } = [];
    public List<List<KinRow>> SameGrid { get; set; } = [];
    public List<object> Any { get; set; } = [];
}
public class KinSub : KinBase { public string Extra { get; set; } = ""; }

[UI("kin")]
public class KinCrud : Crud<KinBase>
{
    internal static readonly AsyncLocal<List<KinBase>> Saved = new();
    public override IEnumerable<KinBase> Fetch(string? search) => [Get("1")!];
    public override KinBase? Get(string id) => id == "1" ? SubclassesAreKeptTests.Stored() : null;
    public override void Save(KinBase entity) => Saved.Value!.Add(entity);
    public override void Delete(string id) { }
}

/// <summary>conformance/who-sees-what/places.json, <c>subclasses</c>: a save does not change the class of what a record
/// holds, nor lose what is only of that class. Nobody has a role, and nothing is hidden.</summary>
public sealed class SubclassesAreKeptTests
{
    private static JsonObject Kin => SavedTable.All["subclasses"]!.AsObject();

    private static T Of<T, TSub>(JsonNode says) where TSub : T => says["is"] is null ? says.Deserialize<T>(SavedTable.Web)! : says.Deserialize<TSub>(SavedTable.Web)!;

    internal static KinBase Stored()
    {
        var says = Kin["record"]!;
        return new KinSub
        {
            Id = $"{says["id"]}", Name = $"{says["name"]}", Extra = $"{says["extra"]}", One = Of<KinPet, KinSubPet>(says["one"]!),
            Pets = [.. says["pets"]!.AsArray().Select(r => Of<KinPet, KinSubPet>(r!))],
            NoId = [.. says["noId"]!.AsArray().Select(r => Of<KinRow, KinSubRow>(r!))],
            ByKey = says["byKey"]!.AsObject().ToDictionary(e => e.Key, e => Of<KinPet, KinSubPet>(e.Value!)),
            Grid = [.. says["grid"]!.AsArray().Select(g => g!.AsArray().Select(r => Of<KinRow, KinSubRow>(r!)).ToList())],
            Same = [.. says["same"]!.AsArray().Select(r => Of<KinRow, KinSubRow>(r!))],
            SameGrid = [.. says["sameGrid"]!.AsArray().Select(g => g!.AsArray().Select(r => Of<KinRow, KinSubRow>(r!)).ToList())],
            Any = [.. says["any"]!.AsArray().Select(r => Of<KinRow, KinSubRow>(r!))],
        };
    }

    /// <summary>What is stored, each object of a subclass saying so.</summary>
    private static JsonNode? Said(object? value)
    {
        if (value is null or string) return JsonValue.Create((string?)value);
        if (value is IDictionary map) return new JsonObject(map.Keys.Cast<string>().Select(k => KeyValuePair.Create(k, Said(map[k]))));
        if (value is IEnumerable items) return new JsonArray([.. items.Cast<object>().Select(Said)]);
        var said = new JsonObject();
        if (value is KinSub or KinSubPet or KinSubRow) said["is"] = "sub";
        foreach (var p in value.GetType().GetProperties()) said[JsonNamingPolicy.CamelCase.ConvertName(p.Name)] = Said(p.GetValue(value));
        return said;
    }

    private static JsonNode? Shown(JsonNode? value) => value switch
    {
        JsonObject o => new JsonObject(o.Where(e => e.Key is not ("is" or "extra")).Select(e => KeyValuePair.Create(e.Key, Shown(e.Value)))),
        JsonArray a => new JsonArray([.. a.Select(Shown)]),
        _ => value?.DeepClone(),
    };

    private static JsonNode? Named(JsonNode? value)
    {
        if (value is JsonArray a) return new JsonArray([.. a.Select(Named)]);
        if (value is not JsonObject o) return value?.DeepClone();
        var named = new JsonObject(o.Select(e => KeyValuePair.Create(e.Key, Named(e.Value))));
        if (o.ContainsKey("open")) foreach (var key in new[] { "is", "@class", "$type" }) named[key] = typeof(KinSubPet).FullName;
        return named;
    }

    private static JsonNode Ask(string route, string action, JsonObject state)
    {
        try
        {
            return JsonSerializer.SerializeToNode(new SyncHandler(new MateuRegistry(typeof(KinCrud).Assembly)).Handle(new RunActionRqDto
            {
                Route = route, ConsumedRoute = "/kin", InitiatorComponentId = "x", ServerSideType = typeof(KinCrud).FullName, ActionId = action,
                ComponentState = state.Deserialize<Dictionary<string, object?>>()!, Parameters = new Dictionary<string, object?>(),
            }), SavedTable.Web)!;
        }
        catch (UserFacingException said) { return JsonValue.Create(said.Message)!; }
    }

    private static JsonObject StateOf(JsonNode answer)
    {
        var found = new JsonObject();
        void Walk(JsonNode? node)
        {
            if (node is JsonObject o)
            {
                foreach (var key in new[] { "initialData", "state" })
                    if (o[key] is JsonObject held && held.ContainsKey("name")) foreach (var (k, v) in held) found[k] = v?.DeepClone();
                foreach (var (_, child) in o) Walk(child);
            }
            else if (node is JsonArray a) foreach (var child in a) Walk(child);
        }
        Walk(answer);
        return found;
    }

    private static JsonNode At(JsonNode root, IEnumerable<JsonNode?> path) =>
        path.Aggregate(root, (node, step) => step!.GetValueKind() == JsonValueKind.Number ? node[(int)step]! : node[(string)step!]!);

    private static void Apply(JsonNode one, JsonObject state, JsonObject expected)
    {
        if (one["order"] is { } order)
            foreach (var root in new[] { state, expected })
            {
                var rows = At(root, order[0]!.AsArray()).AsArray();
                var all = rows.Select(r => r!.DeepClone()).ToList();
                rows.Clear();
                foreach (var i in order[1]!.AsArray()) rows.Add(all[(int)i!].DeepClone());
            }
        if (one["add"] is { } add)
            foreach (var root in new[] { state, expected }) At(root, add[0]!.AsArray()).AsArray().Add(add[1]!.DeepClone());
        if (one["set"] is not { } set) return;
        var path = set[0]!.AsArray();
        foreach (var root in new[] { state, expected }) At(root, path.Take(path.Count - 1))[(string)path[^1]!] = set[1]!.DeepClone();
        var flat = string.Join("-", path.Select(s => $"{s}"));
        if (state.ContainsKey(flat)) state[flat] = set[1]!.DeepClone();
    }

    public static IEnumerable<object[]> Cases() => Kin["cases"]!.AsArray().Select(c => new object[] { $"{c!["case"]}" });

    [Theory]
    [MemberData(nameof(Cases))]
    public void A_save_keeps_the_class_of_what_is_stored(string named)
    {
        var one = Kin["cases"]!.AsArray().First(c => $"{c!["case"]}" == named)!;
        var state = StateOf(Ask("/kin/1/edit", "", []));
        var expected = Kin["record"]!.DeepClone().AsObject();
        // a client that says a map or a list of lists says it without what is only of the subclass
        foreach (var key in new[] { "byKey", "grid", "sameGrid" }) state[key] = Shown(expected[key]);
        state["any"] = new JsonArray([.. expected["any"]!.AsArray().Select(r => (JsonNode?)new JsonObject(r!.AsObject().Where(e => e.Key != "is").Select(e => KeyValuePair.Create(e.Key, e.Value?.DeepClone()))))]);
        Apply(one, state, expected);
        if (one["named"] is not null) state = Named(state)!.AsObject();
        KinCrud.Saved.Value = [];
        var answer = Ask("/kin/1/edit", "save", state);
        if (one["refused"] is not null)
        {
            Assert.Empty(KinCrud.Saved.Value);
            Assert.Contains("can't be told apart", $"{answer}");
            return;
        }
        Assert.True(KinCrud.Saved.Value.Count == 1, answer.ToJsonString());
        var saved = Said(KinCrud.Saved.Value[0])!;
        Assert.True(JsonNode.DeepEquals(expected, saved), $"expected {expected.ToJsonString()}\nstored   {saved.ToJsonString()}");
    }

    [Fact]
    public void A_record_that_is_created_is_what_it_says()
    {
        KinCrud.Saved.Value = [];
        var answer = Ask("/kin/new", "create", Kin["created"]!.DeepClone().AsObject());
        Assert.True(KinCrud.Saved.Value.Count == 1, answer.ToJsonString());
        var saved = Said(KinCrud.Saved.Value[0])!;
        foreach (var (key, value) in Kin["created"]!.AsObject()) Assert.True(JsonNode.DeepEquals(value, saved[key]), $"{key}: {saved[key]?.ToJsonString()}");
    }
}
