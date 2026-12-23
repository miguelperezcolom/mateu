using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public interface IPageGuest { string Name { get; set; } string Credit { get; set; } string Lock { get; set; } }

public class NoId : IPageGuest
{
    public string Name { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Credit { get; set; } = "none";
    [ReadOnlyUnless(Roles = ["boss"])] public string Lock { get; set; } = "open";
}

public class HiddenId : NoId { [EyesOnly(Roles = ["boss"])] public int Id { get; set; } }
public class SeenId : NoId { public int Id { get; set; } }

public static class PageGuests
{
    public static T Of<T>(int number) where T : IPageGuest, new()
    {
        var row = new T();
        typeof(T).GetProperty("Id")?.SetValue(row, number);
        return number switch { 1 => With(row, "Ana", "HUSH1", "LK1"), 2 => With(row, "Bea", "HUSH2", "LK2"), _ => With(row, "Cid", "HUSH9", "LK9") };
    }

    public static T With<T>(T row, string name, string? credit = null, string? key = null) where T : IPageGuest
    {
        (row.Name, row.Credit, row.Lock) = (name, credit ?? row.Credit, key ?? row.Lock);
        return row;
    }

    /// <summary>What the page's own code leaves in the list.</summary>
    public static List<T> Left<T>(string how) where T : IPageGuest, new()
    {
        Func<int, T> g = Of<T>;
        return how switch
        {
            "first" => [g(9), g(2)],
            "last" => [g(1), g(9)],
            "whole" => [g(9)],
            "appended" => [g(1), g(2), g(9)],
            "removed" => [g(2)],
            "moved" => [g(2), g(1)],
            "changed" => [g(1), With(g(2), "Eve")],
            "only its lock" => [g(1), With(g(2), "Bea", "HUSH9", "LK9")],
            _ => [g(1), g(2)],
        };
    }

    public static string Said<T>(IEnumerable<T> rows) where T : IPageGuest => string.Join(' ', rows.Select(r => $"{r.Name}/{r.Credit}/{r.Lock}"));
}

[UI("no-id-rows")]
public class NoIdPage
{
    public List<NoId> Lines { get; set; } = PageGuests.Left<NoId>("");
    public string How { get; set; } = "";

    [Button] public object Change() { Lines = PageGuests.Left<NoId>(How); return this; }
    [Button] public Message Tell() => new(PageGuests.Said(Lines));
}

[UI("hidden-id-rows")]
public class HiddenIdPage
{
    public List<HiddenId> Lines { get; set; } = PageGuests.Left<HiddenId>("");
    public string How { get; set; } = "";

    [Button] public object Change() { Lines = PageGuests.Left<HiddenId>(How); return this; }
    [Button] public Message Tell() => new(PageGuests.Said(Lines));
}

[UI("seen-id-rows")]
public class SeenIdPage
{
    public List<SeenId> Lines { get; set; } = PageGuests.Left<SeenId>("");
    public string How { get; set; } = "";

    [Button] public object Change() { Lines = PageGuests.Left<SeenId>(How); return this; }
    [Button] public Message Tell() => new(PageGuests.Said(Lines));
}

[UI("alike-rows")]
public class AlikeRows
{
    public List<HiddenId> Lines { get; set; } = Two<HiddenId>("HUSH3");
    public List<HiddenId> Same { get; set; } = Two<HiddenId>("HUSH1");
    public List<NoId> Bare { get; set; } = Two<NoId>("HUSH3");

    [Button] public Message Tell() => new($"{PageGuests.Said(Lines)} | {PageGuests.Said(Same)} | {PageGuests.Said(Bare)}");

    private static List<T> Two<T>(string credit) where T : IPageGuest, new() =>
        [PageGuests.Of<T>(1), PageGuests.With(PageGuests.Of<T>(1), "Ana", credit), PageGuests.Of<T>(2)];
}

/// <summary>What a page's own code does with the rows of a list between two actions: which rows are still known in the next
/// one. Rows with an id the user can't see are told only by all that the user sees of them, so another row never gets what
/// the one that was there keeps from the user. Rows without any id are told by their number too, and one put in the place of
/// another one is taken for it.</summary>
public sealed class RowsAPageReplacesTests
{
    private static JsonNode Ask(Type page, string role, string action, JsonObject state)
    {
        var route = "/" + page.GetCustomAttributes(typeof(UIAttribute), false).Cast<UIAttribute>().Single().Route;
        return JsonSerializer.SerializeToNode(new SyncHandler(new MateuRegistry(page.Assembly), identity: () => new Identity(Roles: [role])).Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, InitiatorComponentId = "x", ServerSideType = page.FullName,
            ActionId = action, ComponentState = state.Deserialize<Dictionary<string, object?>>()!, Parameters = [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
    }

    private static JsonArray? LinesIn(JsonNode? node) => node switch
    {
        JsonObject one when one["lines"] is JsonArray lines && one.ContainsKey("how") => lines,
        JsonObject one => one.Select(e => LinesIn(e.Value)).FirstOrDefault(l => l is not null),
        JsonArray all => all.Select(LinesIn).FirstOrDefault(l => l is not null),
        _ => null,
    };

    [Theory]
    [InlineData(typeof(NoIdPage), "first", "Cid/HUSH1/LK1 Bea/HUSH2/LK2")]
    [InlineData(typeof(NoIdPage), "last", "Ana/HUSH1/LK1 Cid/HUSH2/LK2")]
    [InlineData(typeof(NoIdPage), "whole", "Cid/none/open")]
    [InlineData(typeof(NoIdPage), "appended", "Ana/HUSH1/LK1 Bea/HUSH2/LK2 Cid/none/open")]
    [InlineData(typeof(NoIdPage), "removed", "Bea/HUSH2/LK2")]
    [InlineData(typeof(NoIdPage), "moved", "Bea/HUSH2/LK2 Ana/HUSH1/LK1")]
    [InlineData(typeof(NoIdPage), "changed", "Ana/HUSH1/LK1 Eve/HUSH2/LK2")]
    [InlineData(typeof(NoIdPage), "rebuilt", "Ana/HUSH1/LK1 Bea/HUSH2/LK2")]
    [InlineData(typeof(NoIdPage), "only its lock", "Ana/HUSH1/LK1 Bea/HUSH2/LK2")]
    [InlineData(typeof(HiddenIdPage), "first", "Cid/none/open Bea/HUSH2/LK2")]
    [InlineData(typeof(HiddenIdPage), "last", "Ana/HUSH1/LK1 Cid/none/open")]
    [InlineData(typeof(HiddenIdPage), "whole", "Cid/none/open")]
    [InlineData(typeof(HiddenIdPage), "appended", "Ana/HUSH1/LK1 Bea/HUSH2/LK2 Cid/none/open")]
    [InlineData(typeof(HiddenIdPage), "removed", "Bea/HUSH2/LK2")]
    [InlineData(typeof(HiddenIdPage), "moved", "Bea/HUSH2/LK2 Ana/HUSH1/LK1")]
    [InlineData(typeof(HiddenIdPage), "changed", "Ana/HUSH1/LK1 Eve/none/open")]
    [InlineData(typeof(HiddenIdPage), "rebuilt", "Ana/HUSH1/LK1 Bea/HUSH2/LK2")]
    [InlineData(typeof(HiddenIdPage), "only its lock", "Ana/HUSH1/LK1 Bea/none/open")]
    [InlineData(typeof(SeenIdPage), "first", "Cid/none/open Bea/HUSH2/LK2")]
    [InlineData(typeof(SeenIdPage), "last", "Ana/HUSH1/LK1 Cid/none/open")]
    [InlineData(typeof(SeenIdPage), "whole", "Cid/none/open")]
    [InlineData(typeof(SeenIdPage), "appended", "Ana/HUSH1/LK1 Bea/HUSH2/LK2 Cid/none/open")]
    [InlineData(typeof(SeenIdPage), "removed", "Bea/HUSH2/LK2")]
    [InlineData(typeof(SeenIdPage), "moved", "Bea/HUSH2/LK2 Ana/HUSH1/LK1")]
    [InlineData(typeof(SeenIdPage), "changed", "Ana/HUSH1/LK1 Eve/HUSH2/LK2")]
    [InlineData(typeof(SeenIdPage), "rebuilt", "Ana/HUSH1/LK1 Bea/HUSH2/LK2")]
    [InlineData(typeof(SeenIdPage), "only its lock", "Ana/HUSH1/LK1 Bea/HUSH2/LK2")]
    public void The_rows_the_page_left_there(Type page, string how, string staff)
    {
        foreach (var role in new[] { "staff", "boss" })
        {
            var drawn = LinesIn(Ask(page, role, "change", new JsonObject { ["how"] = how }))!;
            Assert.Equal(role == "boss", drawn[0]!.AsObject().ContainsKey("credit"));
            var told = Ask(page, role, "tell", new JsonObject { ["how"] = how, ["lines"] = drawn.DeepClone() });
            Assert.Equal((role, role == "staff" ? staff : PageGuests.Said(PageGuests.Left<NoId>(how))), (role, $"{told["messages"]![0]!["text"]}"));
        }
    }

    [Fact]
    public void The_ones_that_look_the_same()
    {
        var rows = JsonNode.Parse("""[{"name":"Ana","lock":"LK1","_rowNumber":0},{"name":"Ana","lock":"LK1","_rowNumber":1},{"name":"Bea","lock":"LK2","_rowNumber":2}]""")!;
        var told = Ask(typeof(AlikeRows), "staff", "tell", new JsonObject { ["lines"] = rows.DeepClone(), ["same"] = rows.DeepClone(), ["bare"] = rows.DeepClone() });
        // nothing tells one from the other, unless what they keep is the same or they have no id
        Assert.Equal("Ana/none/open Ana/none/open Bea/HUSH2/LK2 | Ana/HUSH1/LK1 Ana/HUSH1/LK1 Bea/HUSH2/LK2 | Ana/HUSH1/LK1 Ana/HUSH3/LK1 Bea/HUSH2/LK2",
            $"{told["messages"]![0]!["text"]}");
    }
}
