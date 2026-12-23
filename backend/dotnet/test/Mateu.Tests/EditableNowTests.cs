using System.Net;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/editable-now.json</c>: what is drawn with no input is not
/// the request's to say, whatever locks it.</summary>
public sealed class EditableNowTests
{
    private const string Url = "http://up.test/now/${state.bookingId}";
    private static readonly AsyncLocal<List<string?>?> Ran = new(), Listed = new();
    public EditableNowTests() => (Ran.Value, Listed.Value) = ([], []);

    public class Row { public string? Id { get; set; } }
    public class Rows : Crud<Row>
    {
        public string? BookingId { get; set; }
        public override IEnumerable<Row> Fetch(string? search)
        {
            Listed.Value!.Add(BookingId);
            return [];
        }
        public override void Save(Row entity) { }
    }
    public class ValueOfNow : IValueGenerator { public object Generate() => "x"; }

    [RestData(Url, Proxy = true)]
    public abstract class Page
    {
        [ReadOnly] public string? Kept { get; set; } = "k";
        [Button(EnabledWhen = "state.bookingId == 'B'", DisabledReason = "not for [${state.bookingId}]")]
        public void Pay() => Ran.Value!.Add("ran");
    }
    [UI("/now/free")] public class Free : Page { public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/readOnly")] public class ReadOnlyOne : Page { [ReadOnly] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/plainText")] public class PlainTextOne : Page { [PlainText] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/disabled")] public class DisabledOne : Page { [Disabled] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/hidden")] public class HiddenOne : Page { [Hidden] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/generatedValue")] public class Generated : Page { [GeneratedValue(typeof(ValueOfNow))] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/editableOnlyWhenCreating")] public class OnlyCreating : Page { [EditableOnlyWhenCreating] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/readOnlyUnless")] public class Unless : Page { [ReadOnlyUnless(Roles = ["boss"])] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/disabledUnless")] public class DisUnless : Page { [DisabledUnless(Roles = ["boss"])] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/eyesOnly")] public class Eyes : Page { [EyesOnly(Roles = ["boss"])] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/notice")] public class NoticeOne : Page { [Notice] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/text")] public class TextOne : Page { [Text] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/badgeStereotype")] public class Badge : Page { [Stereotype("badge")] public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/dense")] public class DenseOne : Page { [Section("One", Dense = true)] public string? BookingId { get; set; } = "A"; [Section("Two"), Subresource] public Rows? Rows { get; set; } }
    [UI("/now/propertyList")] public class ListedOne : Page { [Section("One", PropertyList = true)] public string? BookingId { get; set; } = "A"; [Section("Two"), Subresource] public Rows? Rows { get; set; } }
    [ReadOnly, UI("/now/readOnlyClass")] public class ReadOnlyClass : Page { public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [ReadOnlyUnless(Roles = ["boss"]), UI("/now/readOnlyUnlessClass")] public class UnlessClass : Page { public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } }
    [UI("/now/readOnlySupplier")] public class ReadOnlySupplied : Page, IReadOnlySupplier { public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } public bool IsReadOnly(string name) => name == "BookingId"; }
    [UI("/now/visibilitySupplier")] public class HiddenSupplied : Page, IVisibilitySupplier { public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } public bool IsHidden(string name) => name == "BookingId"; }
    [UI("/now/disabledSupplier")] public class DisabledSupplied : Page, IDisabledSupplier { public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } public bool IsDisabled(string name) => name == "BookingId"; }
    [UI("/now/stereotypeSupplier")] public class ShownSupplied : Page, IStereotypeSupplier { public string? BookingId { get; set; } = "A"; [Subresource] public Rows? Rows { get; set; } public string? Stereotype(string name) => name == "BookingId" ? "plainText" : null; }

    public class Part { public string? Ref { get; set; } = "A"; }
    [ReadOnly] public class ShutPart { public string? Ref { get; set; } = "A"; }
    private const string SectionUrl = "http://up.test/now/${state.section.ref}";
    [UI("/now/section/readOnlyField"), RestData(SectionUrl, Proxy = true)] public class ShutField { [ReadOnly] public Part Section { get; set; } = new(); }
    [UI("/now/section/readOnlyClass"), RestData(SectionUrl, Proxy = true)] public class ShutClass { public ShutPart Section { get; set; } = new(); }
    [UI("/now/section/readOnlyUnlessField"), RestData(SectionUrl, Proxy = true)] public class ShutRole { [ReadOnlyUnless(Roles = ["boss"])] public Part Section { get; set; } = new(); }

    [UI("/now/form")]
    [RestData("http://up.test/form/${state.address}/${state.discount}/${state.two}/${state.three}/${state.left}/${state.right}/${state.broken}", Proxy = true)]
    public class Form : IReadOnlySupplier
    {
        public bool Other { get; set; }
        public string? One { get; set; } = "";
        public string? Left { get; set; } = "";
        public string? Right { get; set; } = "";
        public string? Note { get; set; } = "";
        [ReadOnly] public bool Admin { get; set; }
        [ReadOnly] public bool Confirmed { get; set; }
        public string? Address { get; set; } = "home";
        public string? Discount { get; set; } = "none";
        public string? Two { get; set; } = "2";
        public string? Three { get; set; } = "3";
        public string? Broken { get; set; } = "b";
        public bool IsReadOnly(string name) => name switch
        {
            "Address" => Confirmed || !Other,
            "Discount" => !Admin,
            "Two" => One != "go",
            "Three" => Two != "go",
            "Left" => !string.IsNullOrEmpty(Right),
            "Right" => !string.IsNullOrEmpty(Left),
            "Broken" when Note == "fail" => throw new InvalidOperationException("nobody knows"),
            _ => false,
        };
        [Button] public Form Confirm()
        {
            Confirmed = true;
            return this;
        }
    }

    [UI("/now/fails"), RestData(Url, Proxy = true)]
    public class Fails : IPostHydrationHandler
    {
        private string? _note = "";
        [ReadOnly] public string? BookingId { get; set; } = "A";
        public string? Note { get => _note; set => _note = value == "write" ? throw new InvalidOperationException("it cannot be written") : value; }
        public void OnHydrated()
        {
            if (Note == "bound") throw new InvalidOperationException("it cannot go on");
        }
    }
    [UI("/now/trimmed")] public class Trimmed
    {
        [ReadOnly] public string? Status { get; set; } = "closed";
        public string? Note { get; set; } = "";
        [Button(EnabledWhen = "state.note.trim() != 'x' && state.status == 'open'")] public void Pay() => Ran.Value!.Add("ran");
    }
    [UI("/now/tree")] public class Tree : IComponentTreeSupplier
    {
        [ReadOnly] public string? Status { get; set; } = "closed";
        public string? Note { get; set; } = "";
        public IComponent Component() => Note == "fail" ? throw new InvalidOperationException("it cannot be drawn")
            : new Button("Pay", "pay") { EnabledWhen = "state.status == 'open'" };
        [Action] public void Pay() => Ran.Value!.Add("ran");
    }
    public class Shown
    {
        [ReadOnly] public string? Status { get; set; } = "closed";
        public string? Note { get; set; } = "";
        [Button(EnabledWhen = "state.status == 'open'")] public void Pay() => Ran.Value!.Add("ran");
        [Button(EnabledWhen = "state.status == 'closed'")] public void Open() => Ran.Value!.Add("honest");
    }
    [UI("/now/shown")] public class ShownView : AutoEditableView<Shown>
    {
        public override Shown Load() => new();
        public override void Persist(Shown entity) { }
    }

    private static readonly JsonNode Spec = Read();
    private static JsonNode Read()
    {
        var dir = AppContext.BaseDirectory;
        while (!Directory.Exists(Path.Combine(dir, "conformance", "lists-in-tabs"))) dir = Path.GetDirectoryName(dir)!;
        return JsonNode.Parse(File.ReadAllText(Path.Combine(dir, "conformance", "lists-in-tabs", "editable-now.json")))!;
    }
    private static IEnumerable<string> Names(JsonNode? of) => of!.AsArray().Select(n => (string)n!);
    private static Type PageAt(string route) => typeof(EditableNowTests).GetNestedTypes()
        .Single(t => t.GetCustomAttribute<UIAttribute>() is { } at && at.Route.TrimStart('/') == "now/" + route);

    private sealed class Upstream : HttpMessageHandler
    {
        public List<string> Asked { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            Asked.Add(request.RequestUri!.AbsolutePath);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[]") });
        }
    }
    private readonly Upstream _upstream = new();
    private string[] _roles = [];
    private SyncHandler? _handler;
    private SyncHandler Handler => _handler ??= new(new MateuRegistry(typeof(EditableNowTests).Assembly),
        identity: () => new Identity { Roles = _roles }, http: new HttpClient(_upstream));

    private async Task<JsonNode> Send(Type type, string route, string action = "", Dictionary<string, object?>? state = null,
        Dictionary<string, object?>? parameters = null, SyncHandler? handler = null) =>
        JsonSerializer.SerializeToNode(await (handler ?? Handler).HandleAsync(new RunActionRqDto
        {
            Route = route, ConsumedRoute = type == typeof(Rows) ? route.Split('?')[0] : "_empty", ServerSideType = type.FullName, ActionId = action,
            ComponentState = state ?? [], Parameters = parameters ?? [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static Dictionary<string, object?> StateOf(JsonNode answer)
    {
        var state = new Dictionary<string, object?>();
        foreach (var part in new[] { answer["fragments"]![0]!["component"]?["initialData"], answer["fragments"]![0]!["state"] })
            foreach (var (key, value) in part as JsonObject ?? []) state[key] = value is null ? null : JsonSerializer.SerializeToElement(value);
        return state;
    }
    private static Dictionary<string, object?> With(Dictionary<string, object?> state, string key, object? value, bool bare = false)
    {
        var made = new Dictionary<string, object?>(state) { [key] = JsonSerializer.SerializeToElement(value) };
        if (bare) made.Remove("_pageSeal");
        return made;
    }
    private static IEnumerable<JsonObject> All(JsonNode? node) => node switch
    {
        JsonObject o => o.SelectMany(e => All(e.Value)).Prepend(o),
        JsonArray a => a.SelectMany(All),
        _ => [],
    };

    /// <summary>Where the source called, or null when a reload was asked for (or the page refused).</summary>
    private async Task<string?> Called(Type type, string route, Dictionary<string, object?> state)
    {
        _upstream.Asked.Clear();
        try
        {
            await Send(type, route, "__restfetch__", state, new() { ["_sourceKind"] = "data" });
        }
        catch (Exception refused)
        {
            if (refused is UserFacingException) Assert.Contains("Reload", refused.Message);
            Assert.Empty(_upstream.Asked);
            return null;
        }
        return Assert.Single(_upstream.Asked);
    }

    public static IEnumerable<object[]> Kinds() => Names(Spec["locks"]!["kinds"]).Append("free").Select(k => new object[] { k });

    [Theory]
    [MemberData(nameof(Kinds))]
    public async Task What_is_drawn_and_what_is_accepted_agree(string kind)
    {
        var (type, route, free) = (PageAt(kind), "/now/" + kind, kind == "free");
        var page = await Send(type, route);
        var inputs = All(page).Any(n => (string?)(n["fieldId"] as JsonValue) == "bookingId" && !On(n, "readOnly") && !On(n, "propertyRow") && !On(n, "propertyCell")
                                        && (string?)(n["stereotype"] as JsonValue) is not ("plainText" or "badge"));
        Assert.Equal(free || kind is "disabled" or "hidden" or "disabledUnless" or "disabledSupplier", inputs);
        var drawn = StateOf(page);
        Assert.Equal("/now/A", await Called(type, route, drawn));
        foreach (var state in new[] { With(drawn, "bookingId", "B"), With(drawn, "bookingId", "B", bare: true), With([], "bookingId", "B") })
        {
            Assert.Contains(await Called(type, route, state), free ? ["/now/B"] : new[] { "/now/A", null });
            Ran.Value!.Clear();
            try { await Send(type, route, "pay", state); }
            catch (UserFacingException) { }
            Assert.Equal(free, Ran.Value.Count > 0);
            Listed.Value!.Clear();
            try
            {
                if (All(await Send(type, route, "", state)).FirstOrDefault(n => (n["serverSideType"] as JsonValue)?.ToString() == typeof(Rows).FullName && n["route"] is JsonValue) is { } island)
                    await Send(typeof(Rows), (string)island["route"]!, "search", (island["initialData"] as JsonObject ?? []).ToDictionary(e => e.Key, e => (object?)JsonSerializer.SerializeToElement(e.Value)));
            }
            catch (Exception refused) when (refused is UserFacingException or MateuForbiddenException) { }
            Assert.All(Listed.Value, parent => Assert.Equal(free ? "B" : "A", parent));
        }
        static bool On(JsonObject n, string flag) => n[flag] is JsonValue v && v.TryGetValue<bool>(out var on) && on;
    }

    public static IEnumerable<object[]> SectionKinds() => Names(Spec["sections"]!["kinds"]).Select(k => new object[] { k });

    [Theory]
    [MemberData(nameof(SectionKinds))]
    public async Task A_locked_section_locks_what_it_holds(string kind)
    {
        var (type, route) = (PageAt("section/" + kind), "/now/section/" + kind);
        var drawn = StateOf(await Send(type, route));
        Assert.Equal("/now/A", await Called(type, route, drawn));
        foreach (var state in new[]
                 {
                     With(drawn, "section", new { @ref = "B" }), With(drawn, "section-ref", "B"), With(drawn, "section", new { @ref = "B" }, bare: true), With([], "section-ref", "B"),
                 })
            Assert.Contains(await Called(type, route, state), new[] { "/now/A", null });
    }

    public static IEnumerable<object[]> Unlocks() => Spec["unlocks"]!["cases"]!.AsArray().Select(c => new object[] { (string)c!["name"]! });

    [Theory]
    [MemberData(nameof(Unlocks))]
    public async Task What_unlocks_a_field_is_something_the_user_could_edit(string name)
    {
        var c = Spec["unlocks"]!["cases"]!.AsArray().Single(x => (string)x!["name"]! == name)!;
        var drawn = c["drawn"] is null ? StateOf(await Send(typeof(Form), "/now/form")) : [];
        if (c["after"] is { } after) drawn = StateOf(await Send(typeof(Form), "/now/form", (string)after!, drawn));
        if (!(bool)c["token"]!) drawn.Remove("_pageSeal");
        foreach (var (key, value) in c["state"]!.AsObject()) drawn[key] = JsonSerializer.SerializeToElement(value);
        Assert.Equal(c["asks"] is { } asks ? "/form/" + (string)asks! : null, await Called(typeof(Form), "/now/form", drawn));
    }

    [Theory]
    [InlineData("write")]
    [InlineData("bound")]
    public async Task A_page_that_cannot_be_made_of_a_request_leaves_it_nothing_to_say(string note)
    {
        var drawn = StateOf(await Send(typeof(Fails), "/now/fails"));
        foreach (var state in new[] { With(drawn, "bookingId", "B"), With(drawn, "bookingId", "B", bare: true), With([], "bookingId", "B") })
            Assert.Contains(await Called(typeof(Fails), "/now/fails", With(state, "note", note)), new[] { "/now/A", null });
    }

    [Fact]
    public async Task What_one_caller_can_edit_is_not_kept_for_another()
    {
        foreach (var (roles, says) in new[] { (new[] { "boss" }, "/now/B"), ([], "/now/A"), (["boss"], "/now/B") })
        {
            _roles = roles;
            Assert.Equal(says, await Called(typeof(Unless), "/now/readOnlyUnless", With(StateOf(await Send(typeof(Unless), "/now/readOnlyUnless")), "bookingId", "B")));
        }
    }

    [Fact]
    public async Task A_reason_does_not_say_what_the_user_may_not_see()
    {
        var drawn = StateOf(await Send(typeof(Eyes), "/now/eyesOnly"));
        Assert.EndsWith("not for []", (await Assert.ThrowsAsync<UserFacingException>(() => Send(typeof(Eyes), "/now/eyesOnly", "pay", drawn))).Message);
    }

    [Fact]
    public async Task What_fails_opens_no_button()
    {
        foreach (var note in new object?[] { null, new { }, new[] { 1 } })
            await Assert.ThrowsAsync<UserFacingException>(() => Send(typeof(Trimmed), "/now/trimmed", "pay", With(With([], "status", "open"), "note", note)));
        foreach (var note in new[] { "", "fail" })
            await Assert.ThrowsAsync<UserFacingException>(() => Send(typeof(Tree), "/now/tree", "pay", With(With([], "status", "open"), "note", note)));
        Assert.Empty(Ran.Value!);
    }

    [Theory]
    [InlineData("/now/shown")]
    [InlineData("/now/shown/view")]
    [InlineData("/now/shown/edit")]
    public async Task What_an_editable_view_shows_is_what_was_loaded(string route)
    {
        await Assert.ThrowsAsync<UserFacingException>(() => Send(typeof(ShownView), route, "pay", With([], "status", "open")));
        Assert.Empty(Ran.Value!);
        await Send(typeof(ShownView), route, "open", With([], "status", "open"));
        Assert.Equal(["honest"], Ran.Value!);
    }

    [Theory]
    [InlineData("readOnlyUnless")]
    [InlineData("disabledUnless")]
    [InlineData("eyesOnly")]
    [InlineData("free")]
    public async Task A_page_with_no_class_locks_too(string kind)
    {
        var free = kind == "free";
        var (dir, name) = (Directory.CreateTempSubdirectory("now-").FullName, "now-yaml-" + kind);
        var field = ((string)Spec["yaml"]!["field"]!).Replace("<lock>", free ? "required: false" : ((string)Spec["yaml"]!["lock"]!).Replace("<kind>", kind));
        File.WriteAllText(Path.Combine(dir, "routes.yaml"), $"type: Routes\nroutes:\n  - {{route: {name}, layout: {name}.yaml, state: {{bookingId: A}}}}\n");
        File.WriteAllText(Path.Combine(dir, name + ".yaml"),
            "actions:\n  - id: load\n    restAction:\n      source: {url: \"http://up.test/now/${state.bookingId}\", method: GET, proxy: true}\n"
            + $"layout:\n  type: VerticalLayout\n  content:\n    - {field}\n");
        var asked = new Dictionary<string, string>();
        var handler = new SyncHandler(new MateuRegistry(typeof(EditableNowTests).Assembly), identity: () => new Identity(), http: new HttpClient(_upstream), specsDir: dir)
        {
            RequestQuery = () => asked,
        };
        async Task<List<string>> Load(Dictionary<string, object?> state, string? parameter = null, string? query = null)
        {
            _upstream.Asked.Clear();
            asked.Clear();
            if (query is not null) asked["bookingId"] = query;
            var parameters = new Dictionary<string, object?> { ["_sourceKind"] = "action", ["_sourceId"] = "load" };
            if (parameter is not null) parameters["bookingId"] = parameter;
            await handler.HandleAsync(new RunActionRqDto { Route = "/" + name, ConsumedRoute = "/" + name, ServerSideType = "", ActionId = "__restfetch__", ComponentState = state, Parameters = parameters });
            return _upstream.Asked;
        }
        Assert.Equal([free ? "/now/B" : "/now/A"], await Load(With([], "bookingId", "B")));
        if (free) return;
        Assert.Equal(["/now/A"], await Load([]));
        Assert.Equal(["/now/A"], await Load(With([], "bookingId", "A"), parameter: "B"));
        Assert.Equal(["/now/A"], await Load([], query: "B"));
    }

    [Fact]
    public void Every_marker_says_whether_it_locks()
    {
        var known = new[] { "lock", "sometimes", "no" }.SelectMany(kind => Names(Spec["markers"]![kind])).ToHashSet();
        var ours = typeof(ReadOnlyAttribute).Assembly.GetTypes()
            .Where(t => t is { IsPublic: true, IsAbstract: false } && typeof(Attribute).IsAssignableFrom(t))
            .Where(t => ((AttributeUsageAttribute?)t.GetCustomAttribute(typeof(AttributeUsageAttribute)))?.ValidOn.HasFlag(AttributeTargets.Property) != false)
            .Select(t => char.ToLowerInvariant(t.Name[0]) + t.Name[1..^"Attribute".Length]);
        Assert.Equal([], ours.Except(known).ToArray()); // say in editable-now.json whether it locks
    }
}
