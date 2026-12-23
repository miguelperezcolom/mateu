using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/no-parent.json</c>: a list whose page gives it an empty
/// parent is empty, and its store is not asked.</summary>
public sealed class NoParentTests
{
    private static readonly AsyncLocal<List<(string? Booking, int Num)>?> Asked = new();
    public NoParentTests() => Asked.Value = [];

    public class Row
    {
        public string Id { get; set; } = "";
    }

    [UI("/np/rows")]
    public class Rows : Crud<Row>
    {
        public string? BookingId { get; set; }
        public string? Category { get; set; }
        public int Num { get; set; }
        public override IEnumerable<Row> Fetch(string? search)
        {
            Asked.Value!.Add((BookingId, Num));
            return [];
        }
        public override void Delete(string id) => Asked.Value!.Add(("delete", 0));
    }

    public class ByPath { [ReadOnly] public string? BookingId { get; set; } [Subresource] public Rows? List { get; set; } }
    public class Nobody { [ReadOnly] public string? BookingId { get; set; } [Subresource] public Rows? List { get; set; } }
    public class Concealed { [Hidden] public string? BookingId { get; set; } [Subresource] public Rows? List { get; set; } }
    public class Pick { public string? BookingId { get; set; } [Subresource] public Rows? List { get; set; } }
    public class Own { [ReadOnly] public string? Title { get; set; } [Subresource] public Rows? List { get; set; } }
    public class Two
    {
        [ReadOnly] public string? BookingId { get; set; } = "A";
        [ReadOnly] public string? Category { get; set; }
        [Subresource] public Rows? List { get; set; }
    }
    public class ByCode : IPostHydrationHandler
    {
        [ReadOnly] public string? BookingId { get; set; }
        public Rows? List { get; set; }
        public void OnHydrated() => List = new Rows { BookingId = "A" };
    }
    public class Zero { [ReadOnly] public int Num { get; set; } [Subresource] public Rows? List { get; set; } }
    public class Booking
    {
        public string Id { get; set; } = "";
        [ReadOnly] public string? BookingId { get; set; }
        [Subresource] public Rows? List { get; set; }
    }
    public class Records : Crud<Booking>
    {
        public override IEnumerable<Booking> Fetch(string? search) => [new() { Id = "A", BookingId = "A" }];
        public override Booking? Get(string id) => Fetch(null).FirstOrDefault(b => b.Id == id);
    }

    private static readonly Dictionary<string, Type> Pages = new()
    {
        ["path"] = typeof(ByPath), ["nobody"] = typeof(Nobody), ["hidden"] = typeof(Concealed), ["pick"] = typeof(Pick), ["own"] = typeof(Own),
        ["two"] = typeof(Two), ["code"] = typeof(ByCode), ["zero"] = typeof(Zero), ["records"] = typeof(Records),
    };

    public class Routes : IRouteEntrySupplier
    {
        IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() =>
        [
            .. Pages.Select(p => RouteEntry.Of("np/" + p.Key, p.Value.FullName!)),
            RouteEntry.Of("np/path/:bookingId", typeof(ByPath).FullName!), RouteEntry.Of("np/zero/:num", typeof(Zero).FullName!),
        ];
    }

    private static readonly JsonObject Spec = ReadSpec();

    private static JsonObject ReadSpec()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (!Directory.Exists(Path.Combine(dir!.FullName, "conformance", "lists-in-tabs"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir.FullName, "conformance", "lists-in-tabs", "no-parent.json")))!;
    }

    private static IEnumerable<JsonObject> All(JsonNode? node, string key, string value) => node switch
    {
        JsonObject o => (o[key] is JsonValue v && v.ToString() == value ? new[] { o } : []).Concat(o.SelectMany(e => All(e.Value, key, value))),
        JsonArray a => a.SelectMany(e => All(e, key, value)),
        _ => [],
    };

    public static IEnumerable<object[]> Cases() => Spec["cases"]!.AsArray().Select(c => new object[] { (string)c!["name"]! });

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_list_with_an_empty_parent_is_empty(string name)
    {
        var c = Spec["cases"]!.AsArray().Single(x => (string)x!["name"]! == name)!;
        var query = c["query"].Deserialize<Dictionary<string, string>>() ?? [];
        var handler = new SyncHandler(new MateuRegistry(typeof(NoParentTests).Assembly)) { RequestQuery = () => query };
        async Task<JsonNode> Send(string route, Type type, string action = "", Dictionary<string, object?>? state = null) =>
            JsonSerializer.SerializeToNode(await handler.HandleAsync(new RunActionRqDto
            {
                Route = route, ConsumedRoute = type == typeof(Records) ? "np/records" : route, ServerSideType = type.FullName,
                ActionId = action, ComponentState = state ?? [], Parameters = [],
            }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

        var page = await Send((string)c["route"]!, Pages[(string)c["page"]!]);
        query = [];
        var lists = All(page, "serverSideType", typeof(Rows).FullName!).Where(n => n["route"] is not null).ToList();
        var then = (string)c["then"]!;
        if (then == "missing")
        {
            var found = All(page, "type", "NotFound").First();
            Assert.Equal((string)Spec["missing"]!["title"]!, (string)found["title"]!);
            Assert.Equal((string)Spec["missing"]!["message"]!, (string)found["message"]!);
            Assert.Empty(lists);
            return;
        }
        var route = (string)lists[0]["route"]!;
        var state = lists[0]["initialData"].Deserialize<Dictionary<string, object?>>()!;
        state["crud_selected_items"] = JsonSerializer.SerializeToElement(new[] { new { id = "x" } });
        Asked.Value!.Clear();
        var answer = await Send(route, typeof(Rows), "search", state);
        if (then != "empty")
        {
            var asked = Asked.Value[0];
            Assert.Equal(c["for"]?.ToString() ?? "", then == "asks-number" ? asked.Num.ToString() : asked.Booking ?? "");
            return;
        }
        Assert.Empty(answer["fragments"]![0]!["data"]!["crud"]!["page"]!["content"]!.AsArray());
        Assert.Equal((string)Spec["nothing"]!, (string)(await Send(route, typeof(Rows), "delete", state))["messages"]![0]!["text"]!);
        Assert.Empty(Asked.Value);
    }
}
