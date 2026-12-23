using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/host-shapes.json</c>: what a page fixes for a
/// list it embeds is the server's, however the page comes to be drawn. Java, Python and TypeScript walk
/// the same shapes.</summary>
public sealed class ScopeHostShapesTests
{
    // each test runs in its own async context: nothing is shared with the ones beside it
    private static readonly AsyncLocal<List<string?>?> Current = new();

    /// <summary>The parent of every call to a store.</summary>
    private static List<string?> Store => Current.Value!;

    public ScopeHostShapesTests() => Current.Value = [];

    public class Row
    {
        public string? Id { get; set; } = "r1";
        public string? Name { get; set; } = "row";
    }

    public abstract class OfParent : Crud<Row>
    {
        public string? ParentId { get; set; }
        public override IEnumerable<Row> Fetch(string? searchText)
        {
            Store.Add(ParentId);
            return [new Row()];
        }
        public override Row? Get(string id) => new();
    }

    [UI("/shapes/of-record")] public class OfRecord : OfParent;
    [UI("/shapes/of-section")] public class OfSection : OfParent;
    [UI("/shapes/held")] public class Held : OfParent;

    public class Parent
    {
        public string? Id { get; set; } = "7";
        public string? ParentId { get; set; } = "7";
        [Subresource(Context = ["parentId"])] public OfRecord? List { get; set; }
    }

    [UI("/shapes/parents")]
    public class Parents : Crud<Parent>
    {
        public override IEnumerable<Parent> Fetch(string? searchText) => [new Parent()];
        public override Parent? Get(string id) => new();
    }

    public class Section
    {
        public string? ParentId { get; set; } = "7";
        [Subresource(Context = ["parentId"])] public OfSection? List { get; set; }
    }

    [UI("/shapes/section-page")]
    public class SectionPage
    {
        public string Title { get; set; } = "section";
        public Section Section { get; set; } = new();
    }

    [UI("/shapes/held-page")]
    public class HeldPage
    {
        public string Title { get; set; } = "held";
        public Held List { get; set; } = new() { ParentId = "7" };
    }

    // ── a list whose rows the server asks another service for ──
    [UI("/shapes/proxied"), RestListing("https://rows.example.com/parents/${state.parentId}/rows", Proxy = true)]
    public class Proxied : OfParent;

    [UI("/shapes/proxied-page")]
    public class ProxiedPage
    {
        public string Title { get; set; } = "proxied";
        public Proxied List { get; set; } = new() { ParentId = "7" };
    }

    private sealed class Upstream : HttpMessageHandler
    {
        public List<string> Paths { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Paths.Add(request.RequestUri!.AbsolutePath);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[]") });
        }
    }

    // ── a crud both in a tab and under its parent's route ──
    public class Routed : OfParent;

    public class RoutedHost
    {
        public string? ParentId { get; set; }
        [Subresource(Context = ["parentId"])] public Routed? List { get; set; }
    }

    public class Routes : IRouteEntrySupplier
    {
        IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() =>
        [
            RouteEntry.Of("shapes/hosts/:parentId", typeof(RoutedHost).FullName!),
            RouteEntry.Of("shapes/by-route/:parentId", typeof(RoutedHost).FullName!),
            RouteEntry.Of("shapes/by-route/:parentId/rows", typeof(Routed).FullName!),
        ];
    }

    // ── an editable view that takes part in its host's save ──
    public class Doc
    {
        public string? Number { get; set; }
    }

    [UI("/shapes/doc-view")]
    public class DocView : EditableView<Doc, Doc>
    {
        public string? ParentId { get; set; }
        public override Doc View()
        {
            Store.Add(ParentId);
            return new Doc();
        }
        public override Doc Editor() => new();
        public override void Save(Doc editor) => Store.Add(ParentId);
    }

    [UI("/shapes/doc-page")]
    public class DocPage
    {
        public string Title { get; set; } = "doc";
        [Inline(ParticipatesInHostSave = true)] public DocView Doc { get; set; } = new() { ParentId = "7" };
        [Button] public void Store() { }
    }

    private static readonly Dictionary<string, (string Page, Type List)> Shapes = new()
    {
        ["record"] = ("/shapes/parents/7", typeof(OfRecord)),
        ["section"] = ("/shapes/section-page", typeof(OfSection)),
        ["held"] = ("/shapes/held-page", typeof(Held)),
    };

    private static readonly JsonObject Spec = ReadSpec();

    private static JsonObject ReadSpec()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "lists-in-tabs"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "lists-in-tabs", "host-shapes.json")))!;
    }

    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(ScopeHostShapesTests).Assembly));

    private static JsonNode Send(RunActionRqDto rq, SyncHandler? handler = null) =>
        JsonSerializer.SerializeToNode((handler ?? Handler).Handle(rq), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static IEnumerable<JsonObject> Objects(JsonNode? tree) => tree switch
    {
        JsonObject o => new[] { o }.Concat(o.SelectMany(e => Objects(e.Value))),
        JsonArray a => a.SelectMany(Objects),
        _ => [],
    };

    private static JsonObject Island(string page, Type type, SyncHandler? handler = null) =>
        Objects(Send(new RunActionRqDto { Route = page, ConsumedRoute = "_empty" }, handler))
            .First(o => $"{o["serverSideType"]}" == type.FullName && (o["initialData"] as JsonObject)?["_seal"] is not null);

    private static Dictionary<string, object?> StateOf(JsonNode state) => state.Deserialize<Dictionary<string, object?>>()!;

    private static string WithoutSeal(string route) => Regex.Replace(route, "&_seal=[^&]*", "");

    public static IEnumerable<object[]> Cases() =>
        from shape in Spec["shapes"]!.AsObject().Select(e => e.Key)
        from c in Spec["cases"]!.AsArray()
        select new object[] { shape, $"{c!["name"]}" };

    [Theory]
    [MemberData(nameof(Cases))]
    public void The_parent_is_the_pages(string shape, string name)
    {
        var c = Spec["cases"]!.AsArray().First(x => $"{x!["name"]}" == name)!;
        var (page, type) = Shapes[shape];
        var island = Island(page, type);
        var state = island["initialData"]!.DeepClone().AsObject();
        Assert.Equal("7", $"{state["parentId"]}");
        var route = $"{island["route"]}";
        var baseRoute = route.Split('?')[0];
        switch (c["seal"]?.GetValue<string>())
        {
            case "stripped":
                route = WithoutSeal(route);
                state.Remove("_seal");
                break;
            case "tampered":
                var seal = $"{state["_seal"]}";
                var dot = seal.IndexOf('.');
                seal = seal[..(dot + 1)] + (seal[dot + 1] == 'A' ? 'B' : 'A') + seal[(dot + 2)..];
                state["_seal"] = seal;
                route = WithoutSeal(route) + "&_seal=" + seal;
                break;
        }
        if (c["own"]?.GetValue<bool>() == true) (route, state) = (baseRoute, []);
        foreach (var (k, v) in c["state"]?.AsObject() ?? []) state[k] = v!.DeepClone();
        Store.Clear();
        var rq = new RunActionRqDto
        {
            Route = route, ConsumedRoute = baseRoute, ServerSideType = type.FullName, ActionId = "search",
            ComponentState = StateOf(state),
        };
        if (c["refused"]?.GetValue<bool>() == true)
        {
            Assert.Throws<MateuForbiddenException>(() => Send(rq));
            Assert.Empty(Store);
            return;
        }
        Send(rq);
        Assert.Equal([c["parent"]?.GetValue<string>()], Store.Distinct());
    }

    [Fact]
    public void The_pages_own_request_does_not_say_what_the_list_is_about()
    {
        foreach (var state in Spec["pageStates"]!["states"]!.AsArray())
        {
            var answer = Send(new RunActionRqDto
            {
                Route = "/shapes/held-page", ConsumedRoute = "/shapes/held-page",
                ServerSideType = typeof(HeldPage).FullName, ComponentState = StateOf(state!),
            });
            var drawn = Objects(answer).Where(o => $"{o["serverSideType"]}" == typeof(Held).FullName
                                                   && (o["initialData"] as JsonObject)?["_seal"] is not null);
            Assert.Equal(["7"], drawn.Select(o => $"{o["initialData"]!["parentId"]}"));
        }
    }

    [Fact]
    public void A_crud_under_its_parents_route_keeps_it()
    {
        Send(new RunActionRqDto
        {
            Route = "/shapes/by-route/9/rows", ConsumedRoute = "/shapes/by-route/9/rows",
            ServerSideType = typeof(Routed).FullName, ActionId = "search",
            ComponentState = new() { ["parentId"] = "8" },
        });
        Assert.Equal(["9"], Store);
    }

    [Fact]
    public void A_call_the_server_makes_for_the_list_names_the_pages_parent()
    {
        var upstream = new Upstream();
        var handler = new SyncHandler(new MateuRegistry(typeof(ScopeHostShapesTests).Assembly), http: new HttpClient(upstream));
        var island = Island("/shapes/proxied-page", typeof(Proxied), handler);
        var state = StateOf(island["initialData"]!);
        state["parentId"] = "8";
        var rq = new RunActionRqDto
        {
            Route = $"{island["route"]}", ConsumedRoute = "/shapes/proxied", ServerSideType = typeof(Proxied).FullName,
            ActionId = "__restfetch__", ComponentState = state,
            Parameters = new() { ["_sourceKind"] = "rows", ["_sourceId"] = "crud", ["parentId"] = "8" },
        };
        Send(rq, handler);
        Assert.Equal(["/parents/7/rows"], upstream.Paths);
        upstream.Paths.Clear();
        state.Remove("_seal");
        Assert.Throws<MateuForbiddenException>(() => Send(rq with { Route = WithoutSeal(rq.Route!), ComponentState = state }, handler));
        Assert.Empty(upstream.Paths);
    }

    [Fact]
    public void An_editable_view_the_page_holds_is_the_pages_alone_and_saved_with_its_host()
    {
        var island = Island("/shapes/doc-page", typeof(DocView));
        var state = StateOf(island["initialData"]!);
        state["parentId"] = "8";
        Store.Clear();
        var answer = Send(new RunActionRqDto
        {
            Route = "/shapes/doc-view?_embeddedMediator=1", ConsumedRoute = "/shapes/doc-view",
            ServerSideType = typeof(DocView).FullName, ActionId = "cancel-edit", ComponentState = state,
        });
        Assert.Equal(["7"], Store);
        Assert.Contains(Objects(answer), o => $"{o["_seal"]}" == $"{state["_seal"]}");
        var host = new RunActionRqDto
        {
            Route = "/shapes/doc-page", ConsumedRoute = "/shapes/doc-page", ServerSideType = typeof(DocPage).FullName,
            ActionId = "store", ComponentState = new() { ["_islands"] = new Dictionary<string, object?> { ["doc"] = state } },
        };
        Store.Clear();
        Send(host);
        Assert.Equal("7", Store[0]);
        Assert.DoesNotContain("8", Store);
        Store.Clear();
        state.Remove("_seal");
        state.Remove("_embeddedMediator");
        Assert.Throws<MateuForbiddenException>(() => Send(host));
        Assert.Empty(Store);
    }
}
