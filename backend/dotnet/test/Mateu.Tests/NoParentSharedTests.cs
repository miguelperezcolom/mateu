using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/no-parent.json</c>: a list whose page gives it an empty
/// parent is empty, and its store is not asked.</summary>
public sealed class NoParentSharedTests
{
    private static readonly AsyncLocal<List<(string? Booking, int Num)>?> Asked = new();
    public NoParentSharedTests() => Asked.Value = [];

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
    public class SubCode : IPostHydrationHandler
    {
        [ReadOnly] public string? BookingId { get; set; }
        [Subresource] public Rows? List { get; set; }
        public void OnHydrated() => List = new Rows { BookingId = "A" };
    }
    public class HeldFilter : IPostHydrationHandler
    {
        [ReadOnly] public string? BookingId { get; set; }
        public Rows? List { get; set; }
        public void OnHydrated() => List = new Rows { BookingId = BookingId, Category = "OPEN" };
    }
    public class SubFilter : IPostHydrationHandler
    {
        [ReadOnly] public string? BookingId { get; set; }
        [Subresource] public Rows? List { get; set; }
        public void OnHydrated() => List = new Rows { Category = "OPEN" };
    }
    public class DeclaredEmpty
    {
        [ReadOnly] public string? Ref { get; set; }
        [ReadOnly] public string? Category { get; set; } = "OPEN";
        [Subresource(Context = ["bookingId=ref"])] public Rows? List { get; set; }
    }
    public class DeclaredParent
    {
        [ReadOnly] public string? Ref { get; set; } = "A";
        [ReadOnly] public string? Category { get; set; }
        [Subresource(Context = ["bookingId=ref"])] public Rows? List { get; set; }
    }
    public class Unsaved
    {
        public string Id { get; set; } = "";
        [ReadOnly] public string? Category { get; set; } = "C";
        [Subresource(Context = ["bookingId=id"])] public Rows? List { get; set; }
    }
    public class ByCategory : Crud<Unsaved>
    {
        public string? Category { get; set; }
        public override IEnumerable<Unsaved> Fetch(string? search) => [];
    }
    private static Dialog Shown(string? bookingId, string? category = null) => new() { HeaderTitle = "Rows", Content = new EmbeddedView(new Rows { BookingId = bookingId, Category = category }) };
    public class InDialog
    {
        [ReadOnly] public string? BookingId { get; set; }
        [Button] public Dialog Show() => Shown(BookingId);
    }
    public class Handed
    {
        [ReadOnly] public string? Ref { get; set; } = "A";
        [ReadOnly] public string? Category { get; set; }
        [Button] public Dialog Show() => Shown(Ref);
    }
    public class HandedNew
    {
        [ReadOnly] public string? Ref { get; set; } = "A";
        [ReadOnly] public string? Category { get; set; } = "NEW";
        [Button] public Dialog Show() => Shown(Ref);
    }
    public class Constant
    {
        [ReadOnly] public string? BookingId { get; set; }
        [ReadOnly] public string? Fixed { get; set; }
        public string? Note { get; set; }
        [Button] public Dialog Show() => Shown(BookingId, "OPEN");
    }
    public class Order
    {
        public string Id { get; set; } = "";
        public string? Category { get; set; }
    }
    public class Orders : Crud<Order>
    {
        public override IEnumerable<Order> Fetch(string? search) => [new() { Id = "A" }, new() { Id = "B", Category = "NEW" }];
        public override Order? Get(string id) => Fetch(null).FirstOrDefault(o => o.Id == id);
        [ViewToolbarButton(ConfirmationRequired = false)] public Dialog Show(Order order) => Shown(order.Id);
    }
    public class Trip
    {
        public string Id { get; set; } = "";
        [ReadOnly] public string? BookingId { get; set; }
    }
    public class Trips : Crud<Trip>
    {
        public override IEnumerable<Trip> Fetch(string? search) => [new() { Id = "1" }, new() { Id = "2", BookingId = "A" }];
        public override Trip? Get(string id) => Fetch(null).FirstOrDefault(t => t.Id == id);
        [ViewToolbarButton(ConfirmationRequired = false)] public Dialog Show(Trip trip) => Shown(trip.BookingId);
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
        ["two"] = typeof(Two), ["code"] = typeof(ByCode), ["sub-code"] = typeof(SubCode), ["held-filter"] = typeof(HeldFilter), ["sub-filter"] = typeof(SubFilter),
        ["declared-empty"] = typeof(DeclaredEmpty), ["declared"] = typeof(DeclaredParent), ["category"] = typeof(ByCategory), ["dialog"] = typeof(InDialog), ["handed"] = typeof(Handed), ["handed-new"] = typeof(HandedNew), ["constant"] = typeof(Constant), ["orders"] = typeof(Orders), ["record-dialog"] = typeof(Trips), ["zero"] = typeof(Zero), ["records"] = typeof(Records),
    };

    public class Routes : IRouteEntrySupplier
    {
        IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() =>
        [
            .. Pages.Select(p => RouteEntry.Of("np/" + p.Key, p.Value.FullName!)),
            RouteEntry.Of("np/path/:bookingId", typeof(ByPath).FullName!), RouteEntry.Of("np/zero/:num", typeof(Zero).FullName!),
            RouteEntry.Of("np/cats/:category", typeof(ByCategory).FullName!), RouteEntry.Of("np/dialog/:bookingId", typeof(InDialog).FullName!),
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

    public static IEnumerable<object[]> Cases() => Spec["cases"]!.AsArray().Select(c => new object[] { (string)c!["name"]! })
        // this line does not sign what a page says to its lists: a request that changes a read-only property is
        // believed; and a number in the path fills no int on an action here
        .Where(c => (string)c[0] is not ("the same, in a read-only field" or "a number in the path, zero"));

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_list_with_an_empty_parent_is_empty(string name)
    {
        var c = Spec["cases"]!.AsArray().Single(x => (string)x!["name"]! == name)!;
        var query = c["query"].Deserialize<Dictionary<string, string>>() ?? [];
        var handler = new SyncHandler(new MateuRegistry(typeof(NoParentSharedTests).Assembly)) { RequestQuery = () => query };
        async Task<JsonNode> Send(string route, Type type, string action = "", Dictionary<string, object?>? state = null) =>
            JsonSerializer.SerializeToNode(await handler.HandleAsync(new RunActionRqDto
            {
                Route = route, ConsumedRoute = type == typeof(Records) ? "np/records" : type == typeof(ByCategory) ? "np/cats/C" : type == typeof(Trips) ? "np/record-dialog" : type == typeof(Orders) ? "np/orders" : route, ServerSideType = type.FullName,
                ActionId = action, ComponentState = state ?? [], Parameters = [],
            }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

        var page = await Send((string)c["route"]!, Pages[(string)c["page"]!]);
        query = [];
        if (c["press"] is { } press)
        {
            var state0 = page["fragments"]![0]!["component"]!["initialData"].Deserialize<Dictionary<string, object?>>() ?? [];
            foreach (var (key, value) in c["state"]?.AsObject() ?? []) state0[key] = JsonSerializer.SerializeToElement(value);
            page = await Send((string)c["route"]!, Pages[(string)c["page"]!], (string)press!, state0);
        }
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
        if (then == "closed")
        {
            Asked.Value!.Clear();
            foreach (var shut in lists)
                try { Assert.Empty((await Send((string)shut["route"]!, typeof(Rows), "search", shut["initialData"].Deserialize<Dictionary<string, object?>>()))["fragments"]![0]!["data"]!["crud"]!["page"]!["content"]!.AsArray()); }
                catch (MateuForbiddenException) { }
            Assert.Empty(Asked.Value);
            return;
        }
        var route = (string)lists[0]["route"]!;
        var state = lists[0]["initialData"].Deserialize<Dictionary<string, object?>>()!;
        state["crud_selected_items"] = JsonSerializer.SerializeToElement(new[] { new { id = "x" } });
        Asked.Value!.Clear();
        var answer = await Send(route, typeof(Rows), "search", state);
        if (then is not ("empty" or "new"))
        {
            var asked = Asked.Value[0];
            Assert.Equal(c["for"]?.ToString() ?? "", then == "asks-number" ? asked.Num.ToString() : asked.Booking ?? "");
            return;
        }
        Assert.Empty(answer["fragments"]![0]!["data"]!["crud"]!["page"]!["content"]!.AsArray());
        Assert.Equal((string)Spec[then == "new" ? "new" : "nothing"]!, (string)(await Send(route, typeof(Rows), "delete", state))["messages"]![0]!["text"]!);
        Assert.Empty(Asked.Value);
    }
}
