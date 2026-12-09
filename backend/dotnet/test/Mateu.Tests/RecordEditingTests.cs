using Required = System.ComponentModel.DataAnnotations.RequiredAttribute;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests.RecordEditing;

// Fixtures of RecordEditingTests (Java's RecordEditingSyncTest).

public class ReRoom
{
    public string? Id { get; set; }
    [Required] public string? Name { get; set; }
    public int Beds { get; set; }
}

public static class ReRoomStore
{
    public static readonly List<ReRoom> Rooms = [];
}

public abstract class ReRoomsBase : Crud<ReRoom>
{
    public override IEnumerable<ReRoom> Fetch(string? search) => ReRoomStore.Rooms;
    public override ReRoom? Get(string id) => ReRoomStore.Rooms.FirstOrDefault(r => r.Id == id);

    public override void Save(ReRoom room)
    {
        var i = ReRoomStore.Rooms.FindIndex(r => r.Id == room.Id);
        if (i >= 0) ReRoomStore.Rooms[i] = room;
        else ReRoomStore.Rooms.Add(room);
    }

    public override void Delete(string id) => ReRoomStore.Rooms.RemoveAll(r => r.Id == id);
}

[UI("/re-rooms"), Title("Rooms"), RecordPage(EditInPlace = true)]
public class ReRooms : ReRoomsBase;

[UI("/re-rooms-classic"), Title("Rooms")]
public class ReClassicRooms : ReRoomsBase;

[Title("Hotel")]
public class ReHotel
{
    public string? Id { get; set; }
    [Tab("General", Key = "general"), Required] public string? Name { get; set; } = "Hotel 42";
    [Tab("Prices", Key = "prices")] public RePrices Prices { get; set; } = new();
    [Tab("Allotment", Key = "allotment", Load = TabLoad.OnOpen)] public ReAllotment Allotment { get; set; } = new();
    [Tab("Offers", Key = "offers"), Inline(ParticipatesInHostSave = true)] public ReOffersView Offers { get; set; } = new();

    [Toolbar]
    public Message Save() =>
        new($"Saved {Name} / double {Prices.RoomRates.DoubleRoom} / released {Allotment.Released}");
}

public class RePrices
{
    public string? Season { get; set; } = "High";
    public ReRoomRates RoomRates { get; set; } = new();

    [Toolbar]
    public Dialog EditRates() => new()
    {
        Id = "edit-rates", HeaderTitle = "Edit rates", Bind = "roomRates", Content = new EmbeddedView(RoomRates),
    };

    [Toolbar]
    public Drawer EditSeason() => new() { Id = "edit-season", HeaderTitle = "Season", Bind = "season" };
}

public class ReRoomRates
{
    public int DoubleRoom { get; set; } = 120;
    public int SingleRoom { get; set; } = 90;
}

public class ReAllotment
{
    public int Released { get; set; }
}

public class ReOffer
{
    public string? Id { get; set; } = "o1";
    public string? Headline { get; set; } = "Early booking";
}

public static class ReOffers
{
    public static readonly List<ReOffer> Saved = [];
}

[UI("/_re/offers"), Title("Offers")]
public class ReOffersView : AutoEditableView<ReOffer>
{
    public override ReOffer Load() => new();
    public override void Persist(ReOffer entity) => ReOffers.Saved.Add(entity);
}

public class ReRoutes : IRouteEntrySupplier
{
    public IReadOnlyList<RouteEntry> Routes() =>
    [
        RouteEntry.Of("_re/hotel/:id", typeof(ReHotel).FullName!),
        RouteEntry.Of("_re/plain-hotel", typeof(ReNonParticipatingHotel).FullName!),
    ];
}

/// <summary>Wave 1 of design/backoffice-components.md, record editing across levels — the .NET
/// mirror of Java's RecordEditingSyncTest: A1 edit-in-place record pages, A2 bound dialogs/drawers
/// and islands taking part in the host's save, A5 lazy tabs whose level is an island.</summary>
[Collection(ProcessWideStateCollection.Name)]
public class RecordEditingTests
{
    private readonly SyncHandler _handler = new(new MateuRegistry(typeof(ReHotel).Assembly));

    public RecordEditingTests()
    {
        ReRoomStore.Rooms.Clear();
        ReRoomStore.Rooms.Add(new ReRoom { Id = "r1", Name = "Double", Beds = 2 });
        ReOffers.Saved.Clear();
    }

    // ── A1 ──────────────────────────────────────────────────────────────────────

    [Fact]
    public void An_edit_in_place_record_page_is_its_edit_form()
    {
        var wire = Run("/re-rooms/r1", "/re-rooms", typeof(ReRooms), "");
        var name = Nodes(wire, n => n["fieldId"]?.GetValue<string>() == "name"
                                    && n["type"]?.GetValue<string>() == "FormField").Single();
        Assert.NotEqual(true, name["readOnly"]?.GetValue<bool>());
        var buttons = ActionIds(wire);
        Assert.Contains("save", buttons);
        Assert.Contains("cancel-edit", buttons);
        Assert.DoesNotContain("edit", buttons);
        Assert.Equal(["Reload"], Buttons(wire).Where(b => b["actionId"]!.GetValue<string>() == "cancel-edit")
            .Select(b => b["label"]!.GetValue<string>()));
        Assert.Contains(Nodes(wire, n => n["type"]?.GetValue<string>() == "ServerSide"),
            s => s["confirmOnNavigationIfDirty"]?.GetValue<bool>() == true);
    }

    [Fact]
    public void Without_the_opt_in_the_record_page_stays_read_only()
    {
        var wire = Run("/re-rooms-classic/r1", "/re-rooms-classic", typeof(ReClassicRooms), "");
        Assert.DoesNotContain("save", ActionIds(wire));
        Assert.All(Nodes(wire, n => n["fieldId"]?.GetValue<string>() == "name"
                                    && n["type"]?.GetValue<string>() == "FormField"),
            f => Assert.True(f["readOnly"]?.GetValue<bool>()));
    }

    [Fact]
    public void Saving_an_edit_in_place_record_persists()
    {
        Run("/re-rooms/r1", "/re-rooms", typeof(ReRooms), "save",
            """{"id":"r1","name":"Double deluxe","beds":2}""");
        Assert.Equal("Double deluxe", ReRoomStore.Rooms[0].Name);
    }

    // ── A2: bound overlays ──────────────────────────────────────────────────────

    [Fact]
    public void A_bound_dialog_edits_the_hosts_state_under_the_levels_path()
    {
        var wire = Hotel("nested-form-action-prices-editRates", """{"id":"42"}""");
        var dialog = Nodes(wire, n => n["type"]?.GetValue<string>() == "Dialog").Single();
        Assert.Equal("prices-roomRates", dialog["boundStatePath"]!.GetValue<string>());
        var footer = Buttons(dialog["footer"]!);
        Assert.Equal(["bound-cancel", "bound-apply"], footer.Select(b => b["actionId"]!.GetValue<string>()));
        Assert.Equal(["Cancel", "Apply"], footer.Select(b => b["label"]!.GetValue<string>()));
        Assert.Equal("primary", footer[1]["buttonStyle"]!.GetValue<string>());
    }

    [Fact]
    public void A_bound_drawer_carries_its_path_too()
    {
        var wire = Hotel("nested-form-action-prices-editSeason", """{"id":"42"}""");
        var drawer = Nodes(wire, n => n["type"]?.GetValue<string>() == "Drawer").Single();
        Assert.Equal("prices-season", drawer["boundStatePath"]!.GetValue<string>());
    }

    [Fact]
    public void An_overlay_without_bind_has_no_path_nor_bound_footer()
    {
        var dto = ComponentMapper.Map(new Dialog { HeaderTitle = "Plain" });
        var json = JsonNode.Parse(JsonSerializer.Serialize<ComponentDto>(dto, Web))!;
        Assert.Null(json["metadata"]!["boundStatePath"]);
        Assert.Null(json["metadata"]!["footer"]);
    }

    [Fact]
    public void The_hosts_save_reads_what_the_bound_dialog_applied()
    {
        var wire = Hotel("save", """{"id":"42","name":"Hotel 42","prices-roomRates-doubleRoom":135}""");
        Assert.Contains(Messages(wire), m => m.Contains("double 135"));
    }

    // ── A2: islands in the host save ────────────────────────────────────────────

    [Fact]
    public void A_participating_island_shows_its_editor_without_its_own_save()
    {
        var host = Run("/_re/hotel/42", "", typeof(ReHotel), "");
        var island = Island(host, typeof(ReOffersView));
        Assert.Equal("offers", island["initialData"]!["_hostSave"]!.GetValue<string>());
        Assert.Contains("_hostSave=offers", island["route"]!.GetValue<string>());
        var load = Run(island["route"]!.GetValue<string>(), "/_re/offers", typeof(ReOffersView), "",
            """{"_hostSave":"offers","_embeddedMediator":true}""");
        var headline = Nodes(load, n => n["fieldId"]?.GetValue<string>() == "headline"
                                        && n["type"]?.GetValue<string>() == "FormField").Single();
        Assert.NotEqual(true, headline["readOnly"]?.GetValue<bool>());
        var buttons = ActionIds(load);
        Assert.DoesNotContain("save", buttons);
        Assert.DoesNotContain("cancel-edit", buttons);
        Assert.DoesNotContain("edit", buttons);
    }

    [Fact]
    public void The_hosts_save_saves_the_participating_island_with_the_state_it_posted()
    {
        var wire = Hotel("save", """
            {"id":"42","name":"Hotel 42",
             "_islands":{"offers":{"id":"o1","headline":"Last minute","_hostSave":"offers"}}}
            """);
        Assert.Contains(Messages(wire), m => m.StartsWith("Saved"));
        Assert.Equal("Last minute", Assert.Single(ReOffers.Saved).Headline);
    }

    [Fact]
    public void The_hosts_save_is_refused_before_any_island_is_saved()
    {
        // the host's own constraints first: an empty name refuses the save before any island is saved
        Assert.Throws<UserFacingException>(() =>
            Hotel("save", """{"id":"42","name":"","_islands":{"offers":{"headline":"Last minute"}}}"""));
        Assert.Empty(ReOffers.Saved);
    }

    // ── A5: lazy tabs ───────────────────────────────────────────────────────────

    [Fact]
    public void A_lazy_tab_is_lazy_on_the_wire_and_its_level_is_an_island_loaded_when_shown()
    {
        var host = Run("/_re/hotel/42", "", typeof(ReHotel), "");
        var tabs = Nodes(host, n => n["type"]?.GetValue<string>() == "Tab");
        Assert.True(tabs.Single(t => t["routeKey"]?.GetValue<string>() == "allotment")["lazy"]!.GetValue<bool>());
        Assert.NotEqual(true, tabs.Single(t => t["routeKey"]?.GetValue<string>() == "prices")["lazy"]?.GetValue<bool>());
        var fieldIds = Nodes(host, n => n["fieldId"] is not null && n["type"]?.GetValue<string>() == "FormField")
            .Select(n => n["fieldId"]!.GetValue<string>()).ToList();
        Assert.DoesNotContain("allotment-released", fieldIds);
        Assert.Contains("prices-season", fieldIds);
        var island = Island(host, typeof(ReAllotment));
        var route = island["route"]!.GetValue<string>();
        Assert.Contains("_lazy=1", route);
        Assert.Contains("_hostSave=allotment", route);
        Assert.Equal(0, island["initialData"]!["released"]!.GetValue<int>());
        Assert.NotEmpty(Nodes(island, n => n["type"]?.GetValue<string>() == "App"));
    }

    [Fact]
    public void A_lazy_level_loads_on_its_own_without_a_window_title()
    {
        var host = Run("/_re/hotel/42", "", typeof(ReHotel), "");
        var route = Island(host, typeof(ReAllotment))["route"]!.GetValue<string>();
        var load = Run(route, route[..route.IndexOf('?')], typeof(ReAllotment), "",
            """{"released":7,"_level":true,"_hostSave":"allotment"}""");
        Assert.DoesNotContain("Not found", load.ToJsonString());
        Assert.Contains(Nodes(load, n => n["fieldId"] is not null), n => n["fieldId"]!.GetValue<string>() == "released");
        Assert.DoesNotContain(load["commands"]?.AsArray() ?? [], c => c?["type"]?.GetValue<string>() == "SetWindowTitle");
    }

    [Fact]
    public void A_level_route_naming_another_type_is_not_a_level()
    {
        var load = Run("/_level/ReHotel/allotment?_embeddedMediator=1&_level=1", "/_level/ReHotel/allotment",
            typeof(ReRoomRates), "");
        Assert.Empty(Nodes(load, n => n["fieldId"]?.GetValue<string>() == "doubleRoom"));
    }

    [Fact]
    public void The_hosts_save_merges_the_lazy_levels_posted_state()
    {
        var wire = Hotel("save", """
            {"id":"42","name":"Hotel 42","allotment":{"released":0},"allotment-released":0,
             "_islands":{"allotment":{"released":12,"_level":true}}}
            """);
        Assert.Contains(Messages(wire), m => m.Contains("released 12"));
    }

    [Fact]
    public void An_island_the_host_did_not_declare_cannot_be_saved_through_it()
    {
        var registry = new MateuRegistry(typeof(ReHotel).Assembly);
        var refused = Assert.ThrowsAny<Exception>(() => new SyncHandler(registry).Handle(Request(
            "/_re/plain-hotel", "/_re/plain-hotel", typeof(ReNonParticipatingHotel), "save",
            """{"name":"x","_islands":{"offers":{"headline":"Sneaky"}}}""")));
        Assert.Equal("MateuForbiddenException", refused.GetType().Name);
        Assert.Empty(ReOffers.Saved);
    }

    // ── helpers ─────────────────────────────────────────────────────────────────

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private JsonNode Hotel(string actionId, string state) =>
        Run("/_re/hotel/42", "/_re/hotel/42", typeof(ReHotel), actionId, state);

    private JsonNode Run(string route, string consumed, Type type, string actionId, string state = "{}") =>
        JsonNode.Parse(JsonSerializer.Serialize(_handler.Handle(Request(route, consumed, type, actionId, state)), Web))!;

    private static RunActionRqDto Request(string route, string consumed, Type type, string actionId, string state) => new()
    {
        Route = route,
        ConsumedRoute = consumed,
        ServerSideType = type.FullName,
        ActionId = actionId,
        ComponentState = JsonSerializer.Deserialize<Dictionary<string, object?>>(state)!,
        InitiatorComponentId = "host",
    };

    private static JsonNode Island(JsonNode root, Type type) =>
        Nodes(root, n => n["type"]?.GetValue<string>() == "ServerSide"
                         && n["serverSideType"]?.GetValue<string>() == type.FullName).First();

    private static List<string> Messages(JsonNode wire) =>
        (wire["messages"]?.AsArray() ?? []).Select(m => m!["text"]?.GetValue<string>() ?? "").ToList();

    private static List<JsonNode> Buttons(JsonNode root) =>
        Nodes(root, n => n["actionId"] is JsonValue && n["label"] is not null);

    private static List<string> ActionIds(JsonNode root) =>
        Buttons(root).Select(b => b["actionId"]!.GetValue<string>()).ToList();

    private static List<JsonNode> Nodes(JsonNode? root, Func<JsonObject, bool> match)
    {
        var found = new List<JsonNode>();
        void Walk(JsonNode? node)
        {
            switch (node)
            {
                case JsonObject o:
                    if (match(o)) found.Add(o);
                    foreach (var (_, v) in o) Walk(v);
                    break;
                case JsonArray a:
                    foreach (var v in a) Walk(v);
                    break;
            }
        }
        Walk(root);
        return found;
    }
}

/// <summary>The same offers island, NOT declared to take part in its host's save.</summary>
[Title("Hotel")]
public class ReNonParticipatingHotel
{
    [Required] public string? Name { get; set; }
    [Inline] public ReOffersView Offers { get; set; } = new();

    [Toolbar]
    public Message Save() => new("Saved");
}
