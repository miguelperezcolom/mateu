using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/journey.json</c>: New, open, Edit, Cancel,
/// Back and Save in a list embedded in a page's tab. Java, Python and TypeScript walk the same
/// steps.</summary>
public sealed class ListsInTabsTests
{
    public class Guest
    {
        public string? Id { get; set; }
        public string? Name { get; set; }
    }

    // each test runs in its own async context: nothing is shared with the ones beside it
    private static readonly AsyncLocal<Store?> Current = new();

    private sealed class Store
    {
        public List<(string Booking, Guest Guest)> Rows { get; } = [];
        public List<(string? Booking, string? Name)> Saved { get; } = [];
        /// <summary>Every call the lists make to their store.</summary>
        public List<string> Calls { get; } = [];
    }

    private static List<Guest> RowsOf(string? booking)
    {
        Current.Value!.Calls.Add("rows");
        return [.. Current.Value!.Rows.Where(r => booking is null || r.Booking == booking).Select(r => r.Guest)];
    }

    private static Guest? Known(string id)
    {
        Current.Value!.Calls.Add("find");
        return Current.Value!.Rows.Select(r => r.Guest).FirstOrDefault(g => g.Id == id);
    }

    private static string Keep(string? booking, Guest guest)
    {
        var store = Current.Value!;
        store.Calls.Add("save");
        guest.Id = string.IsNullOrEmpty(guest.Id) ? $"g{10 + store.Saved.Count}" : guest.Id;
        store.Saved.Add((booking, guest.Name));
        var at = store.Rows.FindIndex(r => r.Guest.Id == guest.Id);
        if (at < 0) store.Rows.Add((booking ?? "", guest));
        else store.Rows[at] = (store.Rows[at].Booking, guest);
        return guest.Id;
    }

    /// <summary>Whose rows: the booking its page fixes, or none when it has its own route.</summary>
    public abstract class OfBooking : Crud<Guest>
    {
        public string? BookingId { get; set; }
        public override IEnumerable<Guest> Fetch(string? searchText) => RowsOf(BookingId);
        public override Guest? Get(string id) => Known(id);
        public override void Save(Guest entity) => Keep(BookingId, entity);
        public override void Delete(string id) => Current.Value!.Calls.Add("delete");
    }

    [UI("/conformance/lists-in-tabs/guests"), Title("Guests")]
    public class Guests : OfBooking;

    [Title("Notes")]
    public class Notes : OfBooking;

    /// <summary>The same with a listing that declares what it can do.</summary>
    [Title("Calls")]
    public class Calls : IListing<Guest>, INavigable<Guest, string>, IEditable<Guest, string>, ICreatable<Guest, string>
    {
        public string? BookingId { get; set; }
        public ListingData<Guest> Search(SearchRequest request) => ListingData.From(RowsOf(BookingId));
        public Guest View(string id) => Known(id)!;
        public Guest Edit(string id) => new() { Id = id, Name = Known(id)!.Name };
        public string Save(Guest editor) => Keep(BookingId, editor);
        public Guest CreationForm() => new();
        public string Create(Guest form) => Keep(BookingId, form);
    }

    [Title("Booking")]
    public class BookingPage
    {
        [ReadOnly] public string? BookingId { get; set; }
        [Subresource(Tab = "guests", Context = ["bookingId"])] public Guests? Guests { get; set; }
        [Subresource(Tab = "notes", Context = ["bookingId"])] public Notes? Notes { get; set; }
        [Subresource(Tab = "calls", Context = ["bookingId"])] public Calls? Calls { get; set; }
    }

    public class Routes : IRouteEntrySupplier
    {
        IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() =>
            [RouteEntry.Of("conformance/lists-in-tabs/bookings/:bookingId", typeof(BookingPage).FullName!)];
    }

    private static readonly JsonObject Spec = ReadSpec("journey.json");
    private static readonly JsonObject Forged = ReadSpec("forged-scope.json");

    private static JsonObject ReadSpec(string file)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "lists-in-tabs"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "lists-in-tabs", file)))!;
    }

    public static IEnumerable<object[]> ForgedCases() =>
        from list in new[] { ("guests", typeof(Guests)), ("notes", typeof(Notes)), ("calls", typeof(Calls)) }
        from c in Forged["cases"]!.AsArray()
        select new object[] { list.Item1, list.Item2, $"{c!["name"]}" };

    [Theory]
    [MemberData(nameof(ForgedCases))]
    public void A_forged_scope_is_refused_or_ignored(string list, Type type, string name)
    {
        Assert.Contains(list, Forged["lists"]!.AsArray().Select(l => $"{l}"));
        var c = Forged["cases"]!.AsArray().First(x => $"{x!["name"]}" == name)!;
        var store = Stored();
        var tab = new Tab(type);
        tab.Open($"{Forged["page"]}");
        var other = new Tab(type == typeof(Notes) ? typeof(Guests) : typeof(Notes));
        other.Open($"{Forged["page"]}");
        if (c["after"] is { } after) tab.Press($"{after}");
        var seal = tab.Seal;
        switch (c["seal"]?.GetValue<string>())
        {
            case "tampered":
                var dot = seal!.IndexOf('.');
                seal = seal[..(dot + 1)] + (seal[dot + 1] == 'A' ? 'B' : 'A') + seal[(dot + 2)..];
                break;
            case "another list": seal = other.Seal; break;
            case "stripped": seal = null; break;
        }
        tab.Forge(seal);
        foreach (var (k, v) in c["state"]?.AsObject() ?? []) tab.State[k] = v!.DeepClone();
        store.Calls.Clear();
        store.Saved.Clear();
        if (c["refused"]?.GetValue<bool>() == true)
        {
            Assert.Throws<MateuForbiddenException>(() => tab.Press($"{c["action"]}", c["row"]?.GetValue<string>()));
            Assert.Empty(store.Calls);
            return;
        }
        tab.Press($"{c["action"]}", c["row"]?.GetValue<string>());
        if (c["rows"] is JsonArray rows) Assert.Equal(rows.Select(r => $"{r}"), tab.Rows);
        if (c["saved"] is { } saved) Assert.Equal([($"{saved["bookingId"]}", $"{saved["name"]}")], store.Saved);
    }

    [Fact]
    public void A_list_on_its_own_page_takes_no_scope_from_the_request()
    {
        Stored();
        var handler = new SyncHandler(new MateuRegistry(typeof(ListsInTabsTests).Assembly));
        var answer = JsonSerializer.SerializeToNode(handler.Handle(new RunActionRqDto
        {
            Route = "/conformance/lists-in-tabs/guests", ConsumedRoute = "/conformance/lists-in-tabs/guests",
            ServerSideType = typeof(Guests).FullName, ActionId = "search",
            ComponentState = new() { ["bookingId"] = "8" },
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        var names = answer["fragments"]!.AsArray()
            .SelectMany(f => f!["data"]?["crud"]?["page"]?["content"]?.AsArray() ?? [])
            .Select(r => $"{r!["name"]}").ToList();
        Assert.Equal(3, names.Count);
    }

    [Fact]
    public void A_list_with_no_route_is_reached_only_through_its_page()
    {
        var store = Stored();
        var handler = new SyncHandler(new MateuRegistry(typeof(ListsInTabsTests).Assembly));
        Assert.Throws<MateuForbiddenException>(() => handler.Handle(new RunActionRqDto
        {
            Route = "/_subresource/BookingPage/notes", ConsumedRoute = "/_subresource/BookingPage/notes",
            ServerSideType = typeof(Notes).FullName, ActionId = "search",
            ComponentState = new() { ["bookingId"] = "8" },
        }));
        Assert.Empty(store.Calls);
    }

    [Fact]
    public void A_seal_is_the_callers_own_expires_and_is_no_upload_ticket()
    {
        var uploads = new FileUploads([], "s");
        var ana = FileUploads.CallerHash("ana", new Identity());
        var seal = uploads.IssueSeal("app.Notes", "BookingPage.notes", new Dictionary<string, object?> { ["bookingId"] = "7" }, ana,
            DateTimeOffset.FromUnixTimeSeconds(1000));
        var opened = uploads.OpenSeal(seal, ana, DateTimeOffset.FromUnixTimeSeconds(1001));
        Assert.Equal(("app.Notes", "BookingPage.notes", "7"), (opened!.IslandType, opened.Origin, $"{opened.Scope["bookingId"]}"));
        Assert.Null(uploads.OpenSeal(seal, FileUploads.CallerHash("luis", new Identity()), DateTimeOffset.FromUnixTimeSeconds(1001)));
        Assert.Null(uploads.OpenSeal(seal, ana, DateTimeOffset.FromUnixTimeSeconds(1000 + 8 * 3600)));
        Assert.Null(new FileUploads([], "other").OpenSeal(seal, ana, DateTimeOffset.FromUnixTimeSeconds(1001)));
        Assert.Null(uploads.Verify(seal, ana, DateTimeOffset.FromUnixTimeSeconds(1001)));
        var ticket = uploads.Issue("", "file", 10, "", false, ana, DateTimeOffset.FromUnixTimeSeconds(1000));
        Assert.Null(uploads.OpenSeal(ticket, ana, DateTimeOffset.FromUnixTimeSeconds(1001)));
        foreach (var garbage in new[] { "", "x", "a.b.c", "Zm9v.YmFy" }) Assert.Null(uploads.OpenSeal(garbage, ana));
    }

    private static Store Stored()
    {
        var store = new Store();
        foreach (var row in Spec["rows"]!.AsArray())
            store.Rows.Add(($"{row!["bookingId"]}", new Guest { Id = $"{row["id"]}", Name = $"{row["name"]}" }));
        return Current.Value = store;
    }

    [Theory]
    [InlineData("guests", typeof(Guests))]
    [InlineData("notes", typeof(Notes))]
    [InlineData("calls", typeof(Calls))]
    public void A_list_in_a_tab_moves_inside_its_tab(string list, Type type)
    {
        Assert.True(Spec["lists"]!.AsObject().ContainsKey(list));
        var store = Stored();
        var tab = new Tab(type);
        foreach (var step in Spec["steps"]!.AsArray())
        {
            var at = step!.ToJsonString();
            var action = $"{step["action"]}";
            // the browser's Back off the entry the renderer wrote for the record: the page again
            if (action.Length == 0 || action == "browser-back") tab.Open($"{Spec["page"]}");
            else if (action == "back") tab.Back();
            else
            {
                foreach (var (k, v) in step["type"]?.AsObject() ?? []) tab.State[k] = v!.DeepClone();
                tab.Press(action, step["row"]?.GetValue<string>());
            }
            foreach (var never in Spec["neverSent"]!.AsArray())
                Assert.False(tab.Commands.Contains($"{never}"), $"{never} sent at {at}");
            if (step["shows"] is { } shows) Assert.True($"{shows}" == tab.Shown(), $"{tab.Shown()} shown at {at}");
            if (step["name"] is { } name) Assert.True($"{name}" == $"{tab.State["name"]}", $"{tab.State["name"]} at {at}");
            if (step["rows"] is JsonArray rows)
                Assert.True(rows.Select(r => $"{r}").SequenceEqual(tab.Rows), $"{string.Join(", ", tab.Rows)} at {at}");
            if (step["saved"] is { } saved)
                Assert.Equal(($"{saved["bookingId"]}", $"{saved["name"]}"), store.Saved[^1]);
        }
    }

    [Fact]
    public void What_the_page_fixes_wins_over_a_form_that_names_it()
    {
        var store = Stored();
        var tab = new Tab(typeof(Guests));
        tab.Open($"{Spec["page"]}");
        tab.Press("new");
        tab.State["name"] = "Eve";
        tab.State["bookingId"] = "8";
        tab.Press("create");
        Assert.Equal([("7", "Eve")], store.Saved);
    }

    /// <summary>What a browser does with a list in a tab: loads it, presses its buttons, follows its
    /// moves.</summary>
    private sealed class Tab(Type type)
    {
        private readonly SyncHandler _handler = new(new MateuRegistry(typeof(ListsInTabsTests).Assembly));
        private string _base = "";
        private string _query = "";
        private JsonObject _seed = [];   // what the page gives the list
        private JsonNode _page = new JsonObject();
        public JsonObject State { get; private set; } = [];
        public List<string> Rows { get; private set; } = [];
        public List<string> Commands { get; } = [];

        /// <summary>The seal the page gave the list.</summary>
        public string? Seal => _seed["_seal"]?.GetValue<string>();

        /// <summary>The list's next requests carry <paramref name="seal"/> (none when null), in the
        /// route and the state, as a forged request could.</summary>
        public void Forge(string? seal)
        {
            _query = System.Text.RegularExpressions.Regex.Replace(_query, "&_seal=[^&]*",
                seal is null ? "" : "&_seal=" + Uri.EscapeDataString(seal));
            if (seal is null) State.Remove("_seal");
            else State["_seal"] = seal;
        }

        public void Open(string host)
        {
            var island = All(Send(host, "_empty", null, "", null, []), "type", "ServerSide")
                .First(n => $"{n["serverSideType"]}" == type.FullName);
            _seed = island["initialData"]!.AsObject();
            var home = All(island, "variant", "MEDIATOR").First();
            _base = $"{home["homeConsumedRoute"]}";
            _query = $"{home["homeRoute"]}"[_base.Length..];
            Commands.Clear();
            Load("");
        }

        public void Press(string action, string? row = null)
        {
            Commands.Clear();
            Apply(Send(_base + _query, _base, type.FullName, action, row, State));
        }

        public void Back()
        {
            foreach (var kind in new[] { "edit", "view" })
                if (Shown() == kind) Press("cancel-" + kind);
        }

        public string Shown()
        {
            var buttons = All(_page, "type", "Button").Select(b => $"{b["actionId"]}").ToHashSet();
            return new[] { "new", "edit", "view" }.FirstOrDefault(kind => buttons.Contains("cancel-" + kind)) ?? "list";
        }

        /// <summary>Another page of the crud: nothing of the one before carries over.</summary>
        private void Load(string inner)
        {
            State = _seed.DeepClone().AsObject();
            Apply(Send(_base + inner + _query, _base, type.FullName, "", null, State));
        }

        private void Apply(JsonNode answer)
        {
            Commands.AddRange(answer["commands"]!.AsArray().Select(c => $"{c!["type"]}"));
            foreach (var fragment in answer["fragments"]!.AsArray())
            {
                foreach (var (k, v) in fragment!["state"]?.AsObject() ?? []) State[k] = v?.DeepClone();
                if (fragment["data"]?["crud"]?["page"]?["content"] is JsonArray rows)
                    Rows = [.. rows.Select(r => $"{r!["name"]}")];
                if (fragment["component"] is { } page)
                {
                    _page = page;
                    if (All(page, "variant", "MEDIATOR").Any()) Load("/list");
                    else if (Shown() == "list") Apply(Send(_base + _query, _base, type.FullName, "search", null, State));
                }
                else if (fragment["state"]?["_route"] is { } moved) Load($"{moved}");
            }
        }

        private JsonNode Send(string route, string consumed, string? serverSideType, string action, string? row, JsonObject state)
        {
            var increment = _handler.Handle(new RunActionRqDto
            {
                Route = route, ConsumedRoute = consumed, ServerSideType = serverSideType, ActionId = action,
                InitiatorComponentId = "tab",
                ComponentState = state.Deserialize<Dictionary<string, object?>>()!,
                Parameters = row is null ? [] : new() { ["id"] = row },
            });
            return JsonSerializer.SerializeToNode(increment, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        }

        /// <summary>Every object of the tree whose <paramref name="key"/> is <paramref name="value"/>.</summary>
        private static IEnumerable<JsonObject> All(JsonNode? tree, string key, string value) => tree switch
        {
            JsonObject o => (o[key] is JsonValue v && $"{v}" == value ? [o] : Array.Empty<JsonObject>())
                .Concat(o.SelectMany(e => All(e.Value, key, value))),
            JsonArray a => a.SelectMany(e => All(e, key, value)),
            _ => [],
        };
    }
}
