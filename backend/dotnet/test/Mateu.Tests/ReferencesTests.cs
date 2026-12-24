using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class RfPlace { public string? Town { get; set; } }

public class RfPlain
{
    public RfPlace? Place { get; set; }
    public long? Id { get; set; }
    public string? Name { get; set; }
    public string? City { get; set; }
    [ReadOnly] public string? Code { get; set; } = "new";
}

public class RfHidden
{
    [Hidden] public long? Id { get; set; }
    public string? Name { get; set; }
    public string? City { get; set; }
    [ReadOnly] public string? Code { get; set; } = "new";
}

public class RfReadOnly
{
    [ReadOnly] public long? Id { get; set; }
    public string? Name { get; set; }
    public string? City { get; set; }
    [ReadOnly] public string? Code { get; set; } = "new";
}

public class RfRecord
{
    [Id] public long? Id { get; set; }
    public string? Name { get; set; }
}

public class RfKept
{
    public long? Id { get; set; }
    public string? Name { get; set; }
    [EyesOnly(Roles = ["boss"])] public string? Credit { get; set; } = "none";
}

public class RfOrder
{
    public string? Id { get; set; }
    public RfPlain? Plain { get; set; }
    public RfHidden? Hidden { get; set; }
    public RfReadOnly? ReadOnly { get; set; }
    [Lookup] public RfPlain? Chosen { get; set; }
    [Lookup] public RfKept? Kept { get; set; }
    public RfKept? Owned { get; set; }
    public RfRecord? Record { get; set; }
    [ReadOnlyUnless(Roles = ["boss"])] public RfPlain? Locked { get; set; }
}

[UI("rf-orders")]
public class RfOrders : Crud<RfOrder>, IOptionsSupplier
{
    public IReadOnlyList<Option> Options(string fieldName) => [new("", "No id"), new("2", "Bo")];
    internal static readonly AsyncLocal<List<RfOrder>> Saved = new();
    public override IEnumerable<RfOrder> Fetch(string? search) => [Get("1")!];
    public override RfOrder? Get(string id) => id != "1" ? null : new()
    {
        Id = "1", Plain = new() { Id = 1, Name = "Ana", City = "Palma", Code = "c1", Place = new() { Town = "Deia" } }, Hidden = new() { Id = 1, Name = "Ana", City = "Palma", Code = "c1" },
        ReadOnly = new() { Id = 1, Name = "Ana", City = "Palma", Code = "c1" }, Chosen = new() { Id = 1, Name = "Ana", City = "Palma", Code = "c1", Place = new() { Town = "Deia" } },
        Kept = new() { Id = 1, Name = "Ana", Credit = "hush" }, Owned = new() { Id = 1, Name = "Ana", Credit = "hush" }, Locked = new() { Id = 1, Name = "Ana" }, Record = new() { Id = 1, Name = "Ana" },
    };
    public override void Save(RfOrder entity)
    {
        entity.Id ??= "9";
        Saved.Value!.Add(entity);
    }
    public override void Delete(string id) { }
}

/// <summary>To change the customer of an order is to say another one, by an id that no form may let anybody edit: that one
/// is saved, with nothing of the one before. With the same id its own fixed fields stay as they are; with none there is no
/// customer any more. The four backends.</summary>
public class ReferencesTests
{
    private const string Edit = "rf-orders/1/edit";
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static UIIncrementDto Ask(string action, JsonObject state, string route) =>
        new SyncHandler(new MateuRegistry(typeof(RfOrders).Assembly)).Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = "rf-orders", ActionId = action, ServerSideType = typeof(RfOrders).FullName,
            ComponentState = state.ToDictionary(kv => kv.Key, kv => (object?)JsonSerializer.SerializeToElement(kv.Value)),
        });

    // the form as the browser sends it: each object, and its inputs beside it
    private static JsonObject Form(string route = Edit) =>
        JsonSerializer.SerializeToNode(Ask("", [], route).Fragments[0].State, Web)!.AsObject();

    private static RfOrder Save(JsonObject state, string route = Edit)
    {
        RfOrders.Saved.Value = [];
        var answer = Ask("save", state, route);
        Assert.True(RfOrders.Saved.Value.Count == 1, JsonSerializer.Serialize(answer.Messages));
        return RfOrders.Saved.Value[0];
    }

    private static JsonObject Bo(long id = 2) => new() { ["id"] = id, ["name"] = "Bo", ["city"] = "Inca", ["code"] = "c2", ["place"] = new JsonObject { ["town"] = "Inca" } };

    private static object? The(RfOrder order, string field) =>
        typeof(RfOrder).GetProperty(char.ToUpperInvariant(field[0]) + field[1..])!.GetValue(order);

    private static string Text(RfOrder order, string field)
    {
        var one = JsonSerializer.SerializeToNode(The(order, field), Web)!;
        return $"{one["id"]}/{one["name"]}/{one["city"]}/{one["code"]}";
    }

    [Theory, InlineData("plain"), InlineData("hidden"), InlineData("readOnly"), InlineData("chosen")]
    public void Another_is_saved_with_nothing_of_the_one_before(string field)
    {
        var state = Form();
        state[field] = Bo();
        Assert.Equal("2/Bo/Inca/c2", Text(Save(state), field));
    }

    [Theory, InlineData("plain"), InlineData("hidden"), InlineData("readOnly"), InlineData("chosen"), InlineData("kept"), InlineData("owned"), InlineData("locked")]
    public void With_none_there_is_none_any_more(string field)
    {
        var state = Form();
        state[field] = null;
        var order = Save(state);
        // the reference itself is not for them to change in the last one
        Assert.Equal(field == "locked" ? [] : [field], new[] { "plain", "hidden", "readOnly", "chosen", "kept", "owned", "locked" }.Where(f => The(order, f) is null));
    }

    [Theory, InlineData("plain"), InlineData("hidden"), InlineData("readOnly"), InlineData("chosen")]
    public void The_same_keeps_what_nobody_edits(string field)
    {
        var state = Form();
        state[field]!["code"] = "F";
        state[field + "-code"] = "F";
        state[field + "-city"] = "Soller";
        Assert.Equal("1/Ana/Soller/c1", Text(Save(state), field));
    }

    [Theory, InlineData("plain"), InlineData("hidden"), InlineData("readOnly"), InlineData("chosen")]
    public void A_new_record_has_the_one_it_says(string field)
    {
        var state = Form("rf-orders/new");
        state[field] = Bo();
        Assert.Equal("2/Bo/Inca/c2", Text(Save(state, "rf-orders/new"), field));
        state = Form("rf-orders/new");
        state[field] = Bo(0);
        Assert.EndsWith("/Bo/Inca/new", Text(Save(state, "rf-orders/new"), field));
    }

    [Fact]
    public void The_id_of_a_value_is_one_more_field()
    {
        JsonObject Typed(string field, string name)
        {
            var state = Form();
            state[field + "-id"] = 2;
            state[field + "-name"] = name;
            return state;
        }
        Assert.Equal("2/Ana/Palma/c1", Text(Save(Typed("plain", "Ana")), "plain"));
        Assert.Equal("2/Bo/Palma/c1", Text(Save(Typed("plain", "Bo")), "plain"));
        Assert.Equal("1/Bo/Palma/c1", Text(Save(Typed("hidden", "Bo")), "hidden"));
        Assert.Equal("1/Bo/Palma/c1", Text(Save(Typed("readOnly", "Bo")), "readOnly"));
        RfOrders.Saved.Value = [];
        Assert.Contains("data that you can't see", Assert.Throws<UserFacingException>(() => Ask("save", Typed("owned", "Ana"), Edit)).Message);
        Assert.Empty(RfOrders.Saved.Value);
    }

    [Theory, InlineData("chosen"), InlineData("kept"), InlineData("record")]
    public void Another_id_written_in_its_input_is_not_saved(string field)
    {
        foreach (var name in new[] { null, "Bo" })
            foreach (var whole in new bool?[] { true, false, null })
            {
                var state = Form();
                state[field + "-id"] = 2;
                if (name is not null) state[field + "-name"] = name;
                if (whole is false) state.Remove(field);
                if (whole is null) state[field] = null;
                RfOrders.Saved.Value = [];
                Assert.Contains("can't be changed by its id alone", Assert.Throws<UserFacingException>(() => Ask("save", state, Edit)).Message);
                Assert.Empty(RfOrders.Saved.Value);
            }
    }

    [Theory, InlineData("plain"), InlineData("hidden"), InlineData("readOnly"), InlineData("chosen")]
    public void One_sent_whole_is_saved_whatever_its_inputs_say(string field)
    {
        var state = Form();
        state[field] = Bo();
        state[field + "-id"] = 2;
        Assert.Equal("2/Bo/Inca/c2", Text(Save(state), field));
    }

    [Theory, InlineData("plain"), InlineData("hidden"), InlineData("readOnly"), InlineData("chosen")]
    public void A_new_record_may_say_only_the_id_of_the_one_it_has(string field)
    {
        foreach (var state in new[] { Form("rf-orders/new"), [] })
        {
            state[field] = new JsonObject { ["id"] = 2 };
            Assert.Equal("2///new", Text(Save(state, "rf-orders/new"), field));
        }
    }

    [Theory, InlineData("plain"), InlineData("hidden"), InlineData("readOnly")]
    public void A_value_is_not_emptied_by_what_was_not_sent(string field)
    {
        foreach (var part in new[] { """{"id":2}""", """{"id":2,"name":"Bo"}""" })
            foreach (var state in new[] { Form(), [] })
            {
                state[field] = JsonNode.Parse(part);
                RfOrders.Saved.Value = [];
                Assert.Contains("only part of its fields", Assert.Throws<UserFacingException>(() => Ask("save", state, Edit)).Message);
                Assert.Empty(RfOrders.Saved.Value);
            }
    }

    [Fact]
    public void A_record_may_be_said_by_its_id_alone()
    {
        var state = Form();
        state["record"] = new JsonObject { ["id"] = 2 };
        var record = Save(state).Record!;
        Assert.Equal((2, null), (record.Id, record.Name));
    }

    [Theory, InlineData("chosen")]
    public void What_the_form_still_says_of_the_one_before_is_not_of_another(string field)
    {
        var state = Form();
        Assert.Equal("Ana", (string?)state[field + "-name"]);
        state[field] = new JsonObject { ["id"] = 2 };
        state[field + "-place-town"] = "Deia";
        var order = Save(state);
        Assert.Equal("2///new", Text(order, field));
        Assert.True(string.IsNullOrEmpty(order.Chosen!.Place?.Town));
    }

    [Theory, InlineData("plain"), InlineData("chosen"), InlineData("record"), InlineData("kept")]
    public void One_with_no_id_is_never_taken_for_one_of_the_options(string field)
    {
        foreach (var said in new[] { """{"name":"Eve"}""", """{"id":null,"name":"Eve"}""", """{"id":"","name":"Eve"}""" })
        {
            foreach (var state in new[] { Form("rf-orders/new"), [] })
            {
                state[field] = JsonNode.Parse(said);
                Assert.Equal("Eve", Named(Save(state, "rf-orders/new")));
            }
            var there = Form();
            there[field] = JsonNode.Parse(said);
            var order = Save(there);
            Assert.Equal("Eve", Named(order));
            Assert.Contains((string?)JsonSerializer.SerializeToNode(The(order, field), Web)!["id"]?.ToString(), new[] { null, "1" });
        }
        string? Named(RfOrder order) => (string?)JsonSerializer.SerializeToNode(The(order, field), Web)!["name"];
    }

    [Fact]
    public void One_with_something_its_user_may_not_see_is_never_half_of_each()
    {
        var state = Form();
        state["kept"] = new JsonObject { ["id"] = 2, ["name"] = "Bo" };
        RfOrders.Saved.Value = [];
        Assert.Contains("data that you can't see", Assert.Throws<UserFacingException>(() => Ask("save", state, Edit)).Message);
        Assert.Empty(RfOrders.Saved.Value);
        state = Form();
        state["kept"]!["name"] = "Bo";
        var order = Save(state);
        Assert.Equal(("Bo", "hush"), (order.Kept!.Name, order.Kept.Credit));
    }
}
