using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>A list whose parent is empty is empty: the child list of a record that is not saved yet
/// shows no rows and its store is not asked, to read or to write; once the record is saved its page
/// lists the children of the new id. A record that does not exist shows a not-found page and no
/// form.</summary>
public sealed class NoParentTests
{
    public class Guest
    {
        public string? Id { get; set; }
        public string? Name { get; set; }
    }

    private sealed class Log
    {
        public List<string?> Asked { get; } = [];
        public Dictionary<string, Booking> Stored { get; } = [];
    }

    private static readonly AsyncLocal<Log?> Current = new();

    private static IEnumerable<Guest> Of(string? booking)
    {
        Current.Value!.Asked.Add(booking);
        return (string.IsNullOrEmpty(booking) ? new[] { "A", "B" } : [booking]).Select(b => new Guest { Id = b + "-1", Name = "guest-of-" + b });
    }

    public class Guests : Crud<Guest>
    {
        public string? BookingId { get; set; }
        public override IEnumerable<Guest> Fetch(string? searchText) => Of(BookingId);
        public override Guest? Get(string id) => new() { Id = id };
        public override void Save(Guest entity) => Current.Value!.Asked.Add("save:" + BookingId);
        public override void Delete(string id) => Current.Value!.Asked.Add("delete:" + BookingId);
    }

    public class GuestList : IListing<Guest>
    {
        public string? BookingId { get; set; }
        public ListingData<Guest> Search(SearchRequest request) => ListingData.From(Of(BookingId));
    }

    public class Booking
    {
        public string? Id { get; set; }
        public string? Name { get; set; }
        [Subresource(Context = ["bookingId=id"])] public Guests? Guests { get; set; }
        [Subresource(Context = ["bookingId=id"])] public GuestList? GuestList { get; set; }
    }

    [UI("/no-parent/bookings")]
    public class Bookings : Crud<Booking>
    {
        public override IEnumerable<Booking> Fetch(string? searchText) => Current.Value!.Stored.Values;
        public override Booking? Get(string id) => Current.Value!.Stored.GetValueOrDefault(id);
        public override void Save(Booking entity) { entity.Id ??= "N1"; Current.Value!.Stored[entity.Id] = entity; }
        public override void Delete(string id) { }
    }

    private readonly SyncHandler _handler = new(new MateuRegistry(typeof(NoParentTests).Assembly));

    private JsonNode Send(string route, string? type, string action, JsonObject state, string? consumed = null) =>
        JsonSerializer.SerializeToNode(_handler.Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = consumed ?? route.Split('?')[0], ServerSideType = type, ActionId = action,
            InitiatorComponentId = "t", ComponentState = state.Deserialize<Dictionary<string, object?>>()!, Parameters = [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private JsonNode Page(string route) => Send(route, typeof(Bookings).FullName, "", [], "/no-parent/bookings");

    private static IEnumerable<JsonObject> Walk(JsonNode? node) => node switch
    {
        JsonObject o => new[] { o }.Concat(o.SelectMany(p => Walk(p.Value))),
        JsonArray a => a.SelectMany(Walk),
        _ => [],
    };

    private static JsonObject Island(JsonNode page, Type type) => Walk(page).First(n => $"{n["serverSideType"]}" == type.FullName);

    private JsonNode Ask(JsonObject island, string action, Action<JsonObject>? extra = null)
    {
        var state = island["initialData"]?.DeepClone() as JsonObject ?? [];
        state["page"] = 0; state["size"] = 10;
        extra?.Invoke(state);
        return Send($"{island["route"]}", $"{island["serverSideType"]}", action, state);
    }

    private static string[] Rows(JsonNode answer) =>
        [.. System.Text.RegularExpressions.Regex.Matches(answer.ToJsonString(), "guest-of-(\\w+)").Select(m => m.Groups[1].Value).Distinct().Order()];

    [Theory]
    [InlineData(typeof(Guests))]
    [InlineData(typeof(GuestList))]
    public void The_list_of_a_record_not_saved_yet_is_empty_and_its_store_is_not_asked(Type child)
    {
        var log = Current.Value = new Log();
        var island = Island(Page("/no-parent/bookings/new"), child);
        Assert.Empty(Rows(Ask(island, "search")));
        Assert.Empty(Rows(Ask(island, "search", s => s["bookingId"] = "B")));
        Assert.Empty(log.Asked);
    }

    [Theory]
    [InlineData(typeof(Guests))]
    [InlineData(typeof(GuestList))]
    public void The_list_of_a_record_not_saved_yet_writes_nothing(Type child)
    {
        var log = Current.Value = new Log();
        var island = Island(Page("/no-parent/bookings/new"), child);
        foreach (var action in new[] { "create", "save", "delete", "new" })
        {
            var answer = Ask(island, action, s => { s["name"] = "x"; s["crud_selected_items"] = new JsonArray(new JsonObject { ["id"] = "B-1" }); });
            Assert.Equal(["Save the record first."], answer["messages"]!.AsArray().Select(m => $"{m!["text"]}"));
        }
        Assert.Empty(log.Asked);
    }

    [Theory]
    [InlineData(typeof(Guests))]
    [InlineData(typeof(GuestList))]
    public void Once_saved_the_record_lists_the_children_of_its_new_id(Type child)
    {
        var log = Current.Value = new Log();
        log.Stored["N1"] = new Booking { Id = "N1", Name = "new" };
        var island = Island(Page("/no-parent/bookings/N1"), child);
        Assert.Equal(["N1"], Rows(Ask(island, "search")));
        Assert.Equal(["N1"], log.Asked);
    }

    [Theory]
    [InlineData("/no-parent/bookings/ZZ")]
    [InlineData("/no-parent/bookings/ZZ/edit")]
    public void A_record_that_does_not_exist_shows_a_not_found_page_and_no_form(string route)
    {
        var log = Current.Value = new Log();
        var page = Page(route);
        Assert.Contains("Not found: ZZ", page.ToJsonString());
        Assert.Contains(Walk(page), n => n["metadata"]?["type"]?.ToString() == "NotFound");
        Assert.DoesNotContain(Walk(page), n => $"{n["serverSideType"]}" == typeof(Guests).FullName);
        Assert.Empty(log.Asked);
    }
}
