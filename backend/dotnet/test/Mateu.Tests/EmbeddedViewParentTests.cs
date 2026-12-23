using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>A crud or listing the page's code builds with its parent and shows through an
/// <see cref="EmbeddedView"/> in a dialog or a drawer keeps that parent on its own requests: its
/// search, and a record created from it, ask the store for the page's parent only (they used to ask
/// with none, and a store that then returns everything listed every parent's rows).</summary>
public sealed class EmbeddedViewParentTests
{
    public class Guest
    {
        public string? Id { get; set; }
        public string? Name { get; set; }
    }

    private sealed class Log
    {
        public List<string?> Asked { get; } = [];
        public List<string?> Saved { get; } = [];
    }

    private static readonly AsyncLocal<Log?> Current = new();

    private static IEnumerable<Guest> Of(string? booking)
    {
        Current.Value!.Asked.Add(booking);
        return (booking is null ? new[] { "A", "B" } : [booking]).Select(b => new Guest { Id = b + "-1", Name = "guest-of-" + b });
    }

    [UI("/embedded-parent/guests")]
    public class HeldGuests : Crud<Guest>
    {
        public string? BookingId { get; set; }
        public override IEnumerable<Guest> Fetch(string? searchText) => Of(BookingId);
        public override Guest? Get(string id) => new() { Id = id };
        public override void Save(Guest entity) { Current.Value!.Saved.Add(BookingId); entity.Id ??= "n1"; }
        public override void Delete(string id) { }
    }

    [UI("/embedded-parent/guest-list")]
    public class HeldGuestList : IListing<Guest>
    {
        public string? BookingId { get; set; }
        public ListingData<Guest> Search(SearchRequest request) => ListingData.From(Of(BookingId));
    }

    [UI("/embedded-parent/dialogs")]
    public class DialogPage
    {
        public string? Note { get; set; }
        [Button] public object CrudDialog() => new Dialog { HeaderTitle = "Guests", Content = new EmbeddedView(new HeldGuests { BookingId = "A" }) };
        [Button] public object ListingDialog() => new Dialog { HeaderTitle = "Guests", Content = new EmbeddedView(new HeldGuestList { BookingId = "A" }) };
        [Button] public object CrudDrawer() => new Drawer { HeaderTitle = "Guests", Content = new EmbeddedView(new HeldGuests { BookingId = "A" }) };
        [Button] public object ListingDrawer() => new Drawer { HeaderTitle = "Guests", Content = new EmbeddedView(new HeldGuestList { BookingId = "A" }) };
    }

    private readonly SyncHandler _handler = new(new MateuRegistry(typeof(EmbeddedViewParentTests).Assembly));

    private JsonNode Send(string route, string? type, string action, JsonObject state) =>
        JsonSerializer.SerializeToNode(_handler.Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route.Split('?')[0], ServerSideType = type, ActionId = action,
            InitiatorComponentId = "t", ComponentState = state.Deserialize<Dictionary<string, object?>>()!, Parameters = [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static IEnumerable<JsonObject> Walk(JsonNode? node) => node switch
    {
        JsonObject o => new[] { o }.Concat(o.SelectMany(p => Walk(p.Value))),
        JsonArray a => a.SelectMany(Walk),
        _ => [],
    };

    private static string[] Rows(JsonNode answer) =>
        [.. System.Text.RegularExpressions.Regex.Matches(answer.ToJsonString(), "guest-of-(\\w)").Select(m => m.Groups[1].Value).Distinct().Order()];

    [Theory]
    [InlineData("crudDialog")]
    [InlineData("listingDialog")]
    [InlineData("crudDrawer")]
    [InlineData("listingDrawer")]
    public void An_embedded_list_keeps_the_parent_its_page_gave_it(string action)
    {
        var log = Current.Value = new Log();
        var answer = Send("/embedded-parent/dialogs", typeof(DialogPage).FullName, action, []);
        var island = Walk(answer).First(n => $"{n["serverSideType"]}" is var t
            && (t == typeof(HeldGuests).FullName || t == typeof(HeldGuestList).FullName));
        var state = island["initialData"]?.DeepClone() as JsonObject ?? [];
        state["page"] = 0; state["size"] = 10; state["searchText"] = "";
        var route = $"{island["route"]}";
        var found = Send(route, $"{island["serverSideType"]}", "search", state);
        Assert.Equal(["A"], log.Asked);
        Assert.Equal(["A"], Rows(found));
        if ($"{island["serverSideType"]}" == typeof(HeldGuests).FullName)
        {
            var form = (JsonObject)state.DeepClone();
            form["name"] = "new guest";
            Send(route.TrimEnd('/') + "/new", $"{island["serverSideType"]}", "create", form);
            if (log.Saved.Count == 0) Send(route.TrimEnd('/') + "/new", $"{island["serverSideType"]}", "save", form);
            Assert.Equal(["A"], log.Saved);
        }
    }

    [Fact]
    public void A_list_the_page_gives_no_values_is_drawn_as_before()
    {
        var bare = new ReflectionMapper().MapEmbeddedView(new HeldGuests());
        var given = new ReflectionMapper().MapEmbeddedView(new HeldGuests { BookingId = "A" });
        string Json(object o) => JsonSerializer.Serialize(o, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.DoesNotContain("bookingId", Json(bare.InitialData));
        Assert.Contains("\"bookingId\":\"A\"", Json(given.InitialData));
        // nothing else of the island changes
        Assert.Equal(Json(bare with { Id = "x", InitialData = new() }), Json(given with { Id = "x", InitialData = new() }));
    }
}
