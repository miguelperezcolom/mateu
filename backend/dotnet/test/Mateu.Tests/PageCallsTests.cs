using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/page-calls.json</c>: what the server does on a
/// page's behalf uses the page's checked values, whichever way the page declares it.</summary>
public sealed class PageCallsTests
{
    private const string Url = "http://up.test/${state.parentId}/${state.status}/${state.note}/${state.section.ref}/${state.extra}";
    private const string IsOpen = "state.status == 'open'";
    private static readonly AsyncLocal<int[]?> Ran = new();
    public PageCallsTests() => Ran.Value = [0];

    public class Section
    {
        [ReadOnly] public string? Ref { get; set; } = "in";
        public string? Text { get; set; } = "";
    }

    [UI("/calls/home")]
    [RestData(Url, Proxy = true)]
    public class Calls
    {
        [ReadOnly] public string? ParentId { get; set; }
        [ReadOnly] public string? Status { get; set; } = "closed";
        public string? Note { get; set; } = "";
        public Section Section { get; set; } = new();
        [RestOptions(Url, Proxy = true)] public string? Option { get; set; }
        [RestAction(Url, Method = "GET", Proxy = true), Button] public void Call() { }
        [Button] public Calls Reopen()
        {
            Status = "open";
            return this;
        }
        [Button(EnabledWhen = IsOpen, DisabledReason = "closed")] public void Pay() => Ran.Value![0]++;
    }

    public class Routes : IRouteEntrySupplier
    {
        IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() => [RouteEntry.Of("calls/page/:parentId", typeof(Calls).FullName!)];
    }

    private sealed class Upstream : HttpMessageHandler
    {
        public List<string> Asked { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Asked.Add(request.RequestUri!.AbsolutePath);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[]") });
        }
    }

    private static readonly JsonObject Spec = ReadSpec();

    private static JsonObject ReadSpec()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (!Directory.Exists(Path.Combine(dir!.FullName, "conformance", "lists-in-tabs"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir.FullName, "conformance", "lists-in-tabs", "page-calls.json")))!;
    }

    private readonly Upstream _upstream = new();
    private SyncHandler Handler => _handler ??= new(new MateuRegistry(typeof(PageCallsTests).Assembly), http: new HttpClient(_upstream))
    {
        RequestQuery = () => _query,
    };
    private Dictionary<string, string> _query = [];
    private SyncHandler? _handler;

    private async Task<JsonNode> Send(string action = "", Dictionary<string, object?>? state = null, Dictionary<string, object?>? parameters = null) =>
        JsonSerializer.SerializeToNode(await Handler.HandleAsync(new RunActionRqDto
        {
            Route = "/calls/page/A", ConsumedRoute = "/calls/page/A", ServerSideType = typeof(Calls).FullName, ActionId = action,
            ComponentState = state ?? [], Parameters = parameters ?? [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static Dictionary<string, object?> Map(JsonNode? node) => node?.Deserialize<Dictionary<string, object?>>() ?? [];
    private static Dictionary<string, object?> StateOf(JsonNode answer) => Map(answer["fragments"]![0]!["state"]);

    public static IEnumerable<object[]> Cases() =>
        from i in Enumerable.Range(0, Spec["calls"]!.AsArray().Count)
        from kind in new[] { "data", "options", "action" }
        from isSealed in new[] { false, true }
        select new object[] { i, kind, isSealed };

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_proxied_call_is_made_for_what_the_page_says(int index, string kind, bool isSealed)
    {
        var c = Spec["calls"]!.AsArray()[index]!;
        var state = isSealed ? StateOf(await Send()) : [];
        foreach (var (k, v) in Map(c["state"])) state[k] = v;
        var parameters = new Dictionary<string, object?>(Map(c["parameters"]))
        {
            ["_sourceKind"] = kind, ["_sourceId"] = kind == "options" ? "option" : kind == "action" ? "call" : "",
        };
        _query = c["query"]?.Deserialize<Dictionary<string, string>>() ?? [];
        await Send("__restfetch__", state, parameters);
        Assert.Equal([$"{c["asks"]}"], _upstream.Asked);
    }

    [Fact]
    public async Task A_button_is_enabled_by_what_the_page_says()
    {
        Assert.Equal(IsOpen, $"{Spec["enabledWhen"]!["expression"]}");
        var drawn = StateOf(await Send());
        foreach (var state in new[] { new() { ["status"] = "open" }, new(drawn) { ["status"] = "open" }, drawn, [] })
            Assert.Equal("closed", (await Assert.ThrowsAsync<UserFacingException>(() => Send("pay", state))).Message);
        Assert.Equal(0, Ran.Value![0]);
        var reopened = StateOf(await Send("reopen", drawn));
        Assert.Equal("open", $"{reopened["status"]}");
        await Send("pay", reopened);
        Assert.Equal(1, Ran.Value![0]);
    }
}
