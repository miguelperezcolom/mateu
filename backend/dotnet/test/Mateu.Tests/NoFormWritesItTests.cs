using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class FwCode { public string Generate() => "made"; }

public class Fw
{
    public string? Name { get; set; }
    [Hidden] public string? Owner { get; set; } = "new-owner";
    [ReadOnly] public string? Total { get; set; } = "new-total";
    [HiddenInEditor] public string? Note { get; set; } = "new-note";
    [GeneratedValue(typeof(FwCode))] public string? Code { get; set; } = "new-code";
    [EditableOnlyWhenCreating] public string? Kind { get; set; } = "new-kind";
    [HiddenInCreate] public string? Later { get; set; } = "new-later";
    [Hidden("!state.special")] public string? Maybe { get; set; } = "new-maybe";
}

public class FwIdLine : Fw { [Hidden] public string? Id { get; set; } = "new-id"; }
public class FwKeyLine : Fw { public string? Id { get; set; } = "new-id"; }

[ReadOnly] public class FwSealed { public string? Name { get; set; } = "sealed"; }

public class FwRecord
{
    public string? Id { get; set; }
    public string? Title { get; set; }
    [Hidden] public string? Tenant { get; set; } = "new-tenant";
    public Fw? Inner { get; set; }
    public Fw? Absent { get; set; }
    public FwSealed? Sealed { get; set; }
    public List<Fw> Plain { get; set; } = [];
    public List<FwIdLine> HiddenId { get; set; } = [];
    public List<FwKeyLine> Keyed { get; set; } = [];
    public Dictionary<string, Fw> ByName { get; set; } = [];
    [Lookup] public FwIdLine? Picked { get; set; }
}

[UI("fw-crud")]
public class FwCrud : Crud<FwRecord>
{
    internal static readonly AsyncLocal<List<FwRecord>> Saved = new();
    public override IEnumerable<FwRecord> Fetch(string? search) => [Get("1")!];
    public override FwRecord? Get(string id) => id == "1" ? NoFormWritesItTests.Stored() : null;
    public override void Save(FwRecord entity) => Saved.Value!.Add(With9(entity));
    private static FwRecord With9(FwRecord entity)
    {
        entity.Id ??= "9";
        return entity;
    }

    public override void Delete(string id) { }
}

/// <summary>What no form lets anybody write (a hidden, a read-only, a hidden in the editor value) keeps what the server
/// has also inside a row and an object of the record that is saved, whatever the request says. The four backends.</summary>
public class NoFormWritesItTests
{
    private static readonly string[] Names = ["owner", "total", "note", "code", "kind", "later", "maybe"];
    private const string New = "new-owner,new-total,forged,forged,forged,new-later,forged";

    private static string Kept(string name) =>
        string.Join(",", Names.Select(n => n is "later" or "maybe" ? "forged" : $"{name}-{n}"));

    private static string Values(Fw one) =>
        string.Join(",", one.Owner, one.Total, one.Note, one.Code, one.Kind, one.Later, one.Maybe);

    private static T Make<T>(string name) where T : Fw, new() => new()
    {
        Name = name, Owner = name + "-owner", Total = name + "-total", Note = name + "-note", Code = name + "-code",
        Kind = name + "-kind", Later = name + "-later", Maybe = name + "-maybe",
    };

    private static T With<T>(T one, Action<T> put) { put(one); return one; }

    internal static FwRecord Stored() => new()
    {
        Id = "1", Title = "one", Tenant = "acme", Inner = Make<Fw>("in"), Sealed = new() { Name = "kept" },
        Plain = [Make<Fw>("a"), Make<Fw>("b"), Make<Fw>("c")],
        HiddenId = [With(Make<FwIdLine>("a"), l => l.Id = "A"), With(Make<FwIdLine>("b"), l => l.Id = "B")],
        Keyed = [With(Make<FwKeyLine>("a"), l => l.Id = "A"), With(Make<FwKeyLine>("b"), l => l.Id = "B")],
        ByName = new() { ["k"] = Make<Fw>("m") }, Picked = With(Make<FwIdLine>("p"), l => l.Id = "P"),
    };

    private static JsonObject Forged(string name, params (string Key, JsonNode? Value)[] more)
    {
        var raw = new JsonObject { ["name"] = name };
        foreach (var n in Names) raw[n] = "forged";
        foreach (var (key, value) in more) raw[key] = value;
        return raw;
    }

    private static UIIncrementDto Ask(string action, JsonObject state, string route = "fw-crud/1/edit") =>
        new SyncHandler(new MateuRegistry(typeof(FwCrud).Assembly)).Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = "fw-crud", ActionId = action, ServerSideType = typeof(FwCrud).FullName,
            ComponentState = state.ToDictionary(kv => kv.Key, kv => (object?)JsonSerializer.SerializeToElement(kv.Value)),
        });

    private static FwRecord Save(params (string Key, JsonNode? Value)[] said)
    {
        var state = new JsonObject { ["id"] = "1", ["title"] = "changed" };
        foreach (var (key, value) in said) state[key] = value;
        return Save(state);
    }

    private static FwRecord Save(JsonObject state, string route = "fw-crud/1/edit")
    {
        FwCrud.Saved.Value = [];
        var answer = Ask("save", state, route);
        Assert.True(FwCrud.Saved.Value.Count == 1, JsonSerializer.Serialize(answer));
        return FwCrud.Saved.Value[0];
    }

    [Fact]
    public void The_record_itself()
    {
        var one = Save(("tenant", "forged"));
        Assert.Equal(("changed", "acme"), (one.Title, one.Tenant));
    }

    [Theory, InlineData(true), InlineData(false)]
    public void An_object_inside_it(bool flat)
    {
        var raw = Forged("typed");
        var one = flat ? Save([.. raw.Select(e => ("inner-" + e.Key, e.Value?.DeepClone()))]) : Save(("inner", raw));
        Assert.Equal("typed", one.Inner!.Name);
        Assert.Equal(Kept("in"), Values(one.Inner));
    }

    [Fact]
    public void An_object_changed_in_a_browser_comes_by_the_names_of_its_fields_beside_the_one_it_was()
    {
        // as the web client sends it: the whole state the page came with, and the field that was edited over it
        var state = JsonSerializer.SerializeToNode(Ask("", []).Fragments[0].State, new JsonSerializerOptions(JsonSerializerDefaults.Web))!.AsObject();
        Assert.Equal("in", (string)state["inner"]!["name"]!);
        state["inner-name"] = "typed";
        state["inner-total"] = "forged";
        var one = Save(state);
        Assert.Equal(("typed", "in-total", "in-owner", "in-maybe"), (one.Inner!.Name, one.Inner.Total, one.Inner.Owner, one.Inner.Maybe));
        Assert.Null(one.Absent);
        Assert.Equal(["a", "b", "c"], one.Plain.Select(p => p.Name!));
    }

    [Fact]
    public void An_object_of_a_read_only_class() =>
        Assert.Equal("kept", Save(("sealed", new JsonObject { ["name"] = "forged" })).Sealed!.Name);

    [Fact]
    public void An_object_that_was_not_there()
    {
        // the form of a record that is there draws what only a creation form hides, so what is typed in it is taken
        var one = Save(("absent", Forged("typed")));
        Assert.Equal("typed", one.Absent!.Name);
        Assert.Equal(New.Replace("new-later", "forged"), Values(one.Absent));
    }

    [Theory, InlineData("hiddenId"), InlineData("keyed")]
    public void A_row_is_found_by_its_id_and_one_that_is_none_is_new(string field)
    {
        var one = Save((field, new JsonArray(Forged("typed", ("id", "B")), Forged("added", ("id", "Z")))));
        List<(string?, string?, string)> rows = field == "keyed" ? [.. one.Keyed.Select(r => (r.Name, r.Id, Values(r)))]
            : [.. one.HiddenId.Select(r => (r.Name, r.Id, Values(r)))];
        Assert.Equal([("typed", "B", Kept("b")), ("added", field == "keyed" ? "Z" : "new-id", New)], rows);
    }

    [Fact]
    public void Rows_without_an_id_are_told_by_their_number_and_never_refused()
    {
        // one taken out and the two others changed: nothing else tells them
        var rows = Save(("plain", new JsonArray(Forged("x", ("_rowNumber", 2)), Forged("y", ("_rowNumber", 0)),
            Forged("z", ("_rowNumber", "added-1"))))).Plain;
        Assert.Equal([("x", Kept("c")), ("y", Kept("a")), ("z", New)], rows.Select(r => (r.Name!, Values(r))));
    }

    [Fact]
    public void The_values_of_a_map()
    {
        var one = Save(("byName", new JsonObject { ["k"] = Forged("typed"), ["n"] = Forged("added") }));
        Assert.Equal((Kept("m"), New), (Values(one.ByName["k"]), Values(one.ByName["n"])));
    }

    [Fact]
    public void Rows_numbered_again_are_told_by_what_came_with_them()
    {
        // the first one taken out, the others numbered again and changed, and one added: as many as there were
        JsonNode Came(string name, int number) => new JsonObject([
            .. JsonSerializer.SerializeToNode(Make<Fw>(name), new JsonSerializerOptions(JsonSerializerDefaults.Web))!.AsObject()
                .Where(e => e.Key != "name").Select(e => KeyValuePair.Create(e.Key, e.Value?.DeepClone())),
            KeyValuePair.Create("name", (JsonNode?)(name + "!")), KeyValuePair.Create("_rowNumber", (JsonNode?)number)]);
        var rows = Save(("plain", new JsonArray(Came("b", 0), Came("c", 1), Forged("z", ("_rowNumber", "added-1"))))).Plain;
        Assert.Equal([("b!", "b-owner"), ("c!", "c-owner"), ("z", "new-owner")], rows.Select(r => (r.Name!, r.Owner!)));
    }

    [Fact]
    public void An_object_chosen_among_others_is_another_one()
    {
        var picked = Save(("picked", Forged("other", ("id", "Q")))).Picked!;
        Assert.Equal(("Q", "forged"), (picked.Id, picked.Owner));
    }

    [Fact]
    public void A_new_record_has_new_objects()
    {
        var one = Save(new JsonObject { ["title"] = "t", ["inner"] = Forged("typed"), ["plain"] = new JsonArray(Forged("typed", ("_rowNumber", 0))) }, "fw-crud/new");
        Assert.Equal((New, New), (Values(one.Inner!), Values(one.Plain[0])));
    }
}
