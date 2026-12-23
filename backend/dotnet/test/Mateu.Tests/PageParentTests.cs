using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/page-parent.json</c>: the address decides whose
/// list a page embeds, so a check on the address and a check on the page's property see the parent the
/// list answers for. Java, Python and TypeScript walk the same cases.</summary>
public sealed class PageParentTests
{
    // each test runs in its own async context: nothing is shared with the ones beside it
    private static readonly AsyncLocal<(List<(string?, string?)> Store, List<string?> Seen)?> Current = new();
    private static List<(string? Parent, string? Owner)> Store => Current.Value!.Value.Store;
    private static List<string?> Seen => Current.Value!.Value.Seen;
    public PageParentTests() => Current.Value = ([], []);

    public class Row
    {
        public string? Id { get; set; } = "r1";
    }

    [UI("/parent/rows")]
    public class Rows : Crud<Row>
    {
        public string? ParentId { get; set; }
        public string? OwnerId { get; set; }
        public override IEnumerable<Row> Fetch(string? searchText)
        {
            Store.Add((ParentId, OwnerId));
            return [new Row()];
        }
        public override Row? Get(string id) => new();
    }

    public abstract class ParentPage : IPostHydrationHandler
    {
        [ReadOnly] public string? ParentId { get; set; }
        [ReadOnly] public string? OwnerId { get; set; }
        [Subresource(Context = ["parentId", "ownerId"])] public Rows? List { get; set; }
        public virtual void OnHydrated() => Seen.Add(ParentId);
    }

    public class Loads : ParentPage
    {
        public override void OnHydrated()
        {
            base.OnHydrated();
            OwnerId = "owner-of-" + ParentId;
        }
    }

    public class LoadsIfEmpty : ParentPage
    {
        public override void OnHydrated()
        {
            base.OnHydrated();
            OwnerId ??= "owner-of-" + ParentId;
        }
    }

    public class Initial : ParentPage
    {
        public Initial() => OwnerId = "me";
    }

    public class Mine : ParentPage
    {
        public override void OnHydrated()
        {
            base.OnHydrated();
            OwnerId ??= SignedIn();
        }
        private static string SignedIn() => "ana";
    }

    public class Opened : ParentPage
    {
        public override void OnHydrated()
        {
            base.OnHydrated();
            if (OwnerId is null) throw new InvalidOperationException("no owner to load");
        }
    }

    public class Unset : ParentPage;

    public class Typed : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public string? OwnerId { get; set; }
        [Subresource(Context = ["parentId", "ownerId"])] public Rows? List { get; set; }
        public void OnHydrated() => Seen.Add(ParentId);
    }

    [UI("/parent/moving-page")]
    public class Moving
    {
        [ReadOnly] public string? ParentId { get; set; }
        [ReadOnly] public string? OwnerId { get; set; } = "first";
        [Subresource(Context = ["parentId", "ownerId"])] public Rows? List { get; set; }
        [Button] public Moving Next()
        {
            OwnerId = "second";
            return this;
        }
    }

    public class Record
    {
        public string? Id { get; set; } = "7";
        public string? ParentId { get; set; } = "7";
        [Subresource(Context = ["parentId"])] public Rows? List { get; set; }
    }

    [UI("/parent/records")]
    public class Records : Crud<Record>
    {
        public override IEnumerable<Record> Fetch(string? searchText) => [new Record()];
        public override Record? Get(string id) => new();
        [ViewToolbarButton] public void Touch() { }
    }

    private static readonly Dictionary<string, Type> Pages = new()
    {
        ["loads"] = typeof(Loads), ["loads-if-empty"] = typeof(LoadsIfEmpty), ["initial"] = typeof(Initial),
        ["unset"] = typeof(Unset), ["mine"] = typeof(Mine), ["opened"] = typeof(Opened), ["typed"] = typeof(Typed), ["moving"] = typeof(Moving),
    };

    public class Routes : IRouteEntrySupplier
    {
        IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() =>
            [.. Pages.Select(p => RouteEntry.Of($"parent/{p.Key}/:parentId", p.Value.FullName!))];
    }

    private static readonly JsonObject Spec = ReadSpec();

    private static JsonObject ReadSpec()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "lists-in-tabs"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "lists-in-tabs", "page-parent.json")))!;
    }

    private static readonly AsyncLocal<IReadOnlyDictionary<string, string>?> Query = new();

    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(PageParentTests).Assembly))
    {
        RequestQuery = () => Query.Value ?? new Dictionary<string, string>(),
    };

    private static JsonNode Send(RunActionRqDto rq) =>
        JsonSerializer.SerializeToNode(Handler.Handle(rq), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static IEnumerable<JsonObject> Objects(JsonNode? tree) => tree switch
    {
        JsonObject o => new[] { o }.Concat(o.SelectMany(e => Objects(e.Value))),
        JsonArray a => a.SelectMany(Objects),
        _ => [],
    };

    private static Dictionary<string, object?> StateOf(JsonNode? state) => state.Deserialize<Dictionary<string, object?>>()!;

    /// <summary>What the list's store is asked for when it searches with what the page gave it.</summary>
    private static (string? Parent, string? Owner) Asked(JsonNode answer)
    {
        var island = Objects(answer).First(o => $"{o["serverSideType"]}" == typeof(Rows).FullName
                                                && (o["initialData"] as JsonObject)?["_seal"] is not null);
        Store.Clear();
        Send(new RunActionRqDto
        {
            Route = $"{island["route"]}", ConsumedRoute = "/parent/rows", ServerSideType = typeof(Rows).FullName,
            ActionId = "search", ComponentState = StateOf(island["initialData"]),
        });
        return Store[^1];
    }

    public static IEnumerable<object[]> Cases() =>
        from i in Enumerable.Range(0, Spec["cases"]!.AsArray().Count)
        from known in new[] { false, true }
        select new object[] { i, known };

    [Theory]
    [MemberData(nameof(Cases))]
    public void The_list_answers_for_the_parent_the_address_names(int index, bool known)
    {
        var c = Spec["cases"]!.AsArray()[index]!;
        var route = $"/parent/{c["page"]}/A";
        var rq = new RunActionRqDto
        {
            Route = route, ConsumedRoute = known ? route : "_empty",
            ServerSideType = known ? Pages[$"{c["page"]}"].FullName : null, ComponentState = StateOf(c["state"]),
        };
        Query.Value = c["query"]?.Deserialize<Dictionary<string, string>>();
        if (c["refused"]?.GetValue<bool>() == true)
        {
            Assert.Throws<MateuForbiddenException>(() => Send(rq));
            return;
        }
        var answer = Send(rq);
        Query.Value = null;
        Assert.Equal([$"{c["sees"]}"], Seen.Distinct());
        Assert.Equal((c["parent"]?.GetValue<string>(), c["owner"]?.GetValue<string>()), Asked(answer));
    }

    [Fact]
    public void What_the_server_set_lasts_and_cannot_be_changed_by_hand()
    {
        var page = new RunActionRqDto { Route = "/parent/moving/A", ConsumedRoute = "/parent/moving/A", ServerSideType = typeof(Moving).FullName };
        var second = $"{Spec["moves"]!["second"]}";
        var drawn = Send(page);
        var moved = Send(page with { ActionId = "next", ComponentState = StateOf(drawn["fragments"]![0]!["state"]) });
        Assert.Equal(("A", second), Asked(moved));
        var state = StateOf(moved["fragments"]![0]!["state"]);
        Assert.Equal(("A", second), Asked(Send(page with { ComponentState = state })));
        Assert.Equal(("A", second), Asked(Send(page with { ComponentState = new(state) { ["ownerId"] = "B" } })));
        // the page's own seal is no use at another address
        Assert.Equal("C", Asked(Send(page with { Route = "/parent/moving/C", ComponentState = state })).Parent);
    }

    [Fact]
    public void A_records_button_draws_the_lists_of_the_stored_record()
    {
        var answer = Send(new RunActionRqDto
        {
            Route = "/parent/records/7", ConsumedRoute = "/parent/records", ServerSideType = typeof(Records).FullName,
            ActionId = "action-on-view-touch", ComponentState = new() { ["id"] = "7", ["parentId"] = "8" },
        });
        Assert.Equal("7", Asked(answer).Parent);
    }
}
