using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/page-calls.json</c>: what the server does on a
/// page's behalf uses the page's checked values, whichever way the page declares it. A request that says
/// something else with no signature of the page is refused: the user reloads the page.</summary>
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
        [RestAction("http://up.test/pay/${state.parentId}", Body = """{"id":"${state.parentId}","status":"${state.status}"}""", Proxy = true), Button] public void Write() { }
        [Button] public Calls Reopen()
        {
            Status = "open";
            return this;
        }
        [Button(EnabledWhen = IsOpen, DisabledReason = "closed")] public void Pay() => Ran.Value![0]++;
    }

    [UI("/calls/derived")]
    [RestData("http://up.test/derived/${state.bookingId}/${state.tripId}", Proxy = true)]
    public class Derived : IPostHydrationHandler
    {
        public string? Slot { get; set; }
        [ReadOnly] public string? BookingId { get; set; }
        [ReadOnly] public string? TripId { get; set; }
        public void OnHydrated()
        {
            if (!string.IsNullOrEmpty(BookingId)) return;
            BookingId = Slot switch { "1" => "A", "2" => "B", _ => null };
            TripId = Load(Slot)?.Id;
        }
        private static Trip? Load(string? slot) => slot is "1" or "2" ? new Trip("T" + slot) : null;
        [Button(EnabledWhen = "state.bookingId == 'B'", DisabledReason = "closed")] public void Pay() => Ran.Value![0]++;
    }

    private sealed record Trip(string Id);

    public class Routes : IRouteEntrySupplier
    {
        IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() => [RouteEntry.Of("calls/page/:parentId", typeof(Calls).FullName!), RouteEntry.Of("calls/slot/:slot", typeof(Derived).FullName!)];
    }

    private sealed class Upstream : HttpMessageHandler
    {
        public List<string> Asked { get; } = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Asked.Add(request.RequestUri!.AbsolutePath + (request.Content is null ? "" : " " + await request.Content.ReadAsStringAsync(cancellationToken)));
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[]") };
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
        try
        {
            await Send("__restfetch__", state, parameters);
            Assert.Equal([$"{c["asks"]}"], _upstream.Asked);
        }
        catch (UserFacingException reload)
        {
            Assert.Contains("Reload", reload.Message);
            Assert.False(isSealed);
            Assert.NotNull(c["state"]);
            Assert.Empty(_upstream.Asked);
        }
    }

    [Fact]
    public async Task A_button_is_enabled_by_what_the_page_says()
    {
        Assert.Equal(IsOpen, $"{Spec["enabledWhen"]!["expression"]}");
        var drawn = StateOf(await Send());
        foreach (var state in new[] { new() { ["status"] = "open" }, new(drawn) { ["status"] = "open" }, drawn, [] })
            Assert.Contains(state.Count == 1 ? "Reload" : "closed", (await Assert.ThrowsAsync<UserFacingException>(() => Send("pay", state))).Message);
        Assert.Equal(0, Ran.Value![0]);
        var reopened = StateOf(await Send("reopen", drawn));
        Assert.Equal("open", $"{reopened["status"]}");
        await Send("pay", reopened);
        Assert.Equal(1, Ran.Value![0]);
    }

    public static IEnumerable<object[]> DerivedCases() => Spec["derived"]!["requests"]!.AsArray().Select(c => new object[] { (string)c!["name"]! });

    [Theory]
    [MemberData(nameof(DerivedCases))]
    public async Task What_a_pages_code_derives_from_its_address_is_of_that_address(string name)
    {
        var c = Spec["derived"]!["requests"]!.AsArray().Single(x => (string)x!["name"]! == name)!;
        async Task<JsonNode> To(string action = "", Dictionary<string, object?>? held = null, Dictionary<string, object?>? parameters = null) =>
            JsonSerializer.SerializeToNode(await Handler.HandleAsync(new RunActionRqDto
            {
                Route = "/calls/slot/1", ConsumedRoute = "/calls/slot/1", ServerSideType = typeof(Derived).FullName, ActionId = action,
                ComponentState = held ?? [], Parameters = parameters ?? [],
            }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        var state = (bool)c["drawn"]! ? StateOf(await To()) : [];
        if (!(bool)c["token"]!) state.Remove("_pageSeal");
        foreach (var (key, value) in Map(c["state"])) state[key] = value;
        try
        {
            await To("__restfetch__", state, new() { ["_sourceKind"] = "data" });
            Assert.Equal([(string)Spec["derived"]!["asks"]!], _upstream.Asked);
        }
        catch (UserFacingException reload)
        {
            Assert.Contains("Reload", reload.Message);
            Assert.Empty(_upstream.Asked);
        }
        await Assert.ThrowsAsync<UserFacingException>(() => To("pay", state));
        Assert.Equal(0, Ran.Value![0]);
    }

    [Fact]
    public async Task A_write_is_made_for_what_the_page_says()
    {
        var drawn = StateOf(await Send());
        var forged = Map(JsonNode.Parse("""{"parentId":"B","status":"open"}"""));
        var action = new Dictionary<string, object?> { ["_sourceKind"] = "action", ["_sourceId"] = "write" };
        await Send("__restfetch__", drawn, action);
        await Send("__restfetch__", drawn.Where(e => !forged.ContainsKey(e.Key)).Concat(forged).ToDictionary(e => e.Key, e => e.Value), action);
        await Send("__restfetch__", drawn, action.Concat(forged).ToDictionary(e => e.Key, e => e.Value));
        Assert.Equal(Enumerable.Repeat("""/pay/A {"id":"A","status":"closed"}""", 3), _upstream.Asked);
    }

    /// <summary>What its code changed since it was drawn, nothing signs: refused, never read as it was.</summary>
    [Fact]
    public async Task A_page_opened_before_this_version_asks_to_be_loaded_again()
    {
        var reopened = StateOf(await Send("reopen", StateOf(await Send())));
        var old = reopened.Where(e => e.Key != "_pageSeal").ToDictionary(e => e.Key, e => e.Value);
        var forged = new Dictionary<string, object?>(reopened) { ["_pageSeal"] = $"{reopened["_pageSeal"]}"[..^1] + "x" };
        foreach (var state in new[] { old, forged })
        {
            Assert.Contains("Reload", (await Assert.ThrowsAsync<UserFacingException>(() => Send("pay", state))).Message);
            Assert.Contains("Reload", (await Assert.ThrowsAsync<UserFacingException>(() => Send("__restfetch__", state, new() { ["_sourceKind"] = "data" }))).Message);
        }
        Assert.Empty(_upstream.Asked);
        Assert.Equal(0, Ran.Value![0]);
    }

    [Fact]
    public async Task A_signature_is_of_one_user()
    {
        var user = "ana";
        _handler = new(new MateuRegistry(typeof(PageCallsTests).Assembly), identity: () => new Identity { Name = user }, http: new HttpClient(_upstream));
        var reopened = StateOf(await Send("reopen", StateOf(await Send())));
        await Send("pay", reopened);
        user = "leo";
        Assert.Contains("Reload", (await Assert.ThrowsAsync<UserFacingException>(() => Send("pay", reopened))).Message);
        Assert.Equal(1, Ran.Value![0]);
    }
}
