using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class LooseRow
{
    public string Open { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "own-new";
}

[UI("loose-rows")]
public class LooseRows
{
    public List<LooseRow> Lines { get; set; } = Rows();
    public List<List<LooseRow>> Groups { get; set; } = Rows().Select(r => new List<LooseRow> { r }).ToList();

    [Button] public Message Tell() => new($"{Said(Lines)} | {Said(Groups.SelectMany(g => g))}");

    private static List<LooseRow> Rows() => "abcd".Select(x => new LooseRow { Open = $"{x}", Own = $"own-{x}" }).ToList();
    private static string Said(IEnumerable<LooseRow> rows) => string.Join(' ', rows.Select(r => $"{r.Open}:{r.Own}"));
}

/// <summary>A page whose list has rows without a visible id is never refused: the rows left as they were keep what the user
/// is not shown, and of the ones nothing tells it is what the class says.</summary>
public sealed class RowsOfAPageTests
{
    [Theory]
    [InlineData("""[{"open":"a"},{"open":"X"},{"open":"Y"}]""", "a:own-a X:own-new Y:own-new")]
    [InlineData("""[{"open":"X","_rowNumber":1},{"open":"Y","_rowNumber":1},{"open":"d","_rowNumber":3}]""", "X:own-new Y:own-new d:own-d")]
    [InlineData("""[{"open":"X","_rowNumber":-1},{"open":"b"}]""", "X:own-new b:own-b")]
    [InlineData("""[{"open":"d"},{"open":"a"}]""", "d:own-d a:own-a")]
    [InlineData("""[{"open":"X"},{"open":"Y"}]""", "X:own-new Y:own-new")]
    public void A_page_is_not_refused(string rows, string expected)
    {
        var groups = new JsonArray(JsonNode.Parse(rows)!.AsArray().Select(r => (JsonNode)new JsonArray(new JsonObject { ["open"] = $"{r!["open"]}" })).ToArray());
        var state = new JsonObject { ["lines"] = JsonNode.Parse(rows), ["groups"] = groups };
        var answer = JsonSerializer.SerializeToNode(new SyncHandler(new MateuRegistry(typeof(LooseRows).Assembly), identity: () => new Identity(Roles: ["staff"])).Handle(new RunActionRqDto
        {
            Route = "/loose-rows", ConsumedRoute = "/loose-rows", InitiatorComponentId = "x", ServerSideType = typeof(LooseRows).FullName,
            ActionId = "tell", ComponentState = state.Deserialize<Dictionary<string, object?>>()!, Parameters = [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        Assert.Equal($"{expected} | {expected}", $"{answer["messages"]![0]!["text"]}");
    }
}
