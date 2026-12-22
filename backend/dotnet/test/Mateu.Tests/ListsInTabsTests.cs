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
    }

    private static List<Guest> RowsOf(string? booking) =>
        [.. Current.Value!.Rows.Where(r => booking is null || r.Booking == booking).Select(r => r.Guest)];

    private static Guest? Known(string id) => RowsOf(null).FirstOrDefault(g => g.Id == id);

    private static string Keep(string? booking, Guest guest)
    {
        var store = Current.Value!;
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
        public override void Delete(string id) { }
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

    private static readonly JsonObject Spec = ReadSpec();

    private static JsonObject ReadSpec()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "lists-in-tabs"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "lists-in-tabs", "journey.json")))!;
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
