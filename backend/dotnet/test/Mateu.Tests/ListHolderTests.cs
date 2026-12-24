using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class LhRoom
{
    public string? Name { get; set; }
    public int Beds { get; set; } = 2;
    [EyesOnly(Roles = ["boss"])] public string Cost { get; set; } = "hush";
}

[UI("lh-form")]
public class LhForm
{
    public string? Hotel { get; set; } = "H1";
    [DetailForm] public List<LhRoom> Rooms { get; set; } = [];
}

[UI("lh-wizard")]
public class LhWizard : Wizard
{
    [Step(1), DetailForm] public List<LhRoom> Rooms { get; set; } = [];
    public override Message Complete() => new($"{Rooms.Count} rooms");
}

/// <summary>The server half of <c>conformance/client/list-holder.json</c>: the answer that opens a row's editor says, in
/// the state of the form that holds the list, that the list is its own, or the web client sends the row in the form's
/// place and the list comes back empty; and a list action that comes without its list changes nothing.</summary>
public class ListHolderTests
{
    private static readonly JsonObject Server = Read();

    private static JsonObject Read()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "client"))) dir = dir.Parent;
        return JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "client", "list-holder.json")))!["server"]!.AsObject();
    }

    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(LhForm).Assembly));

    private static UIIncrementDto Run(Type type, string route, string suffix, JsonObject state, JsonObject parameters) =>
        Handler.Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, ActionId = "rooms" + suffix, ServerSideType = type.FullName,
            InitiatorComponentId = "host", ComponentState = Wire(state), Parameters = Wire(parameters),
        });

    private static Dictionary<string, object?> Wire(JsonObject from) =>
        from.ToDictionary(kv => kv.Key, kv => (object?)JsonSerializer.SerializeToElement(kv.Value));

    private static JsonObject StateOf(UIFragmentDto fragment) =>
        JsonSerializer.SerializeToNode(fragment.State, new JsonSerializerOptions(JsonSerializerDefaults.Web))!.AsObject();

    private static JsonObject Over(JsonObject under, JsonObject over)
    {
        var all = under.DeepClone().AsObject();
        foreach (var (key, value) in over) all[key] = value?.DeepClone();
        return all;
    }

    [Theory]
    [InlineData(typeof(LhForm), "lh-form", "_select", "_save", "101,new")]
    [InlineData(typeof(LhForm), "lh-form", "_add", "_create", "101,102,new")]
    [InlineData(typeof(LhWizard), "lh-wizard", "_select", "_save", "101,new")]
    [InlineData(typeof(LhWizard), "lh-wizard", "_add", "_create", "101,102,new")]
    public void The_rows_nobody_touched_are_still_there(Type type, string route, string opener, string save, string names)
    {
        var key = "rooms" + (string)Server["key"]!;
        Assert.Contains(Server["opens"]!.AsArray(), o => (string)o! == opener);
        var state = JsonNode.Parse("""{"__step":0,"rooms":[{"name":"101","beds":2,"_rowNumber":0},{"name":"102","beds":3,"_rowNumber":1}]}""")!.AsObject();
        var opened = Run(type, route, opener, state, new JsonObject { ["_rowNumber"] = 1 });
        state = Over(state, StateOf(opened.Fragments[0]));
        Assert.True(state.ContainsKey(key));
        var row = Over(StateOf(opened.Fragments[1]), new JsonObject { ["name"] = "new" });
        Assert.DoesNotContain("hush", row.ToJsonString());
        // what the web client sends as the component's state (common.ts)
        var saved = StateOf(Run(type, route, save, state.ContainsKey(key) ? state : row,
            new JsonObject { ["initiatorState"] = row.DeepClone() }).Fragments[0]);
        Assert.Equal(names, string.Join(",", saved["rooms"]!.AsArray().Select(r => (string)r!["name"]!)));
        Assert.DoesNotContain("hush", saved.ToJsonString());
    }

    [Fact]
    public void A_list_action_without_its_list_changes_nothing()
    {
        foreach (var suffix in Server["without"]!.AsArray())
        {
            var answer = Run(typeof(LhForm), "lh-form", (string)suffix!, new JsonObject { ["name"] = "101", ["_rowNumber"] = 0 },
                new JsonObject { ["initiatorState"] = new JsonObject { ["name"] = "101" } });
            Assert.Equal("error", Assert.Single(answer.Messages).Variant);
            Assert.Empty(answer.Fragments ?? []);
        }
    }
}
