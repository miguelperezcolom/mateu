using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Serialization;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI(""), Title("Simple Form")]
public class SimpleForm
{
    [Required] public string? Name { get; set; }

    [Button] public Message Greet() => new($"Hello {Name}!");
    [Button] public PageBanner Warn() => new(BannerTheme.Warning, "Heads up", "Something to note");
    [Button] public PageBanners WarnMore() => PageBanners.Append(new PageBanner(BannerTheme.Success, "Saved"));
    [Button] public object[] WarnMixed() => [new Message("ok"), PageBanners.Append(new PageBanner(Title: "More"))];
    [Button] public PageBanners WarnOnly() => PageBanners.Replace(new PageBanner(Title: "Only"));
    [Button] public string GoHome() => "/things";
}

// A select whose options come from an arbitrary REST endpoint, fetched client-side.
[UI("rest-opts"), Title("Rest options")]
public class RestOptsForm
{
    [RestOptions("https://api.example.com/countries",
        Headers = ["Authorization: Bearer x"],
        ItemsPath = "data.countries", ValuePath = "code", LabelPath = "name.common")]
    public string Country { get; set; } = "";
}

// A listing whose rows come from an arbitrary REST endpoint, fetched client-side. Columns come
// from the Row type; Search() is never called.
[UI("rest-list"), Title("Rest listing"),
 RestListing("https://api.example.com/countries?q=${state.searchText}",
     Headers = ["Authorization: Bearer x"], ItemsPath = "data.countries")]
public class RestList : Listing<RestList.Filters, RestList.Row>
{
    public class Filters { }

    public class Row
    {
        public string? Code { get; set; }
        public string? Name { get; set; }
        public long Population { get; set; }
    }

    public override ListingData<Row> Search(SearchRequest request) => ListingData.From<Row>([]);
}

// A button that calls a REST endpoint client-side (fetch + toast + merge into the form state).
[UI("rest-action"), Title("Rest action")]
public class RestActionForm
{
    public string? Zip { get; set; } = "28001";
    public string? Street { get; set; }
    public string? City { get; set; }

    [Button, Label("Look up address")]
    [RestAction("https://api.example.com/zip/${state.zip}", Method = "GET",
        Headers = ["Authorization: Bearer x"], ResultPath = "address", SuccessMessage = "Address found")]
    public void Lookup() { }
}

// A screen whose initial data is fetched client-side from a REST endpoint on entry.
[UI("rest-data"), Title("Rest data"),
 RestData("https://api.example.com/me?token=${state.token}",
     Headers = ["Authorization: Bearer x"], ResultPath = "profile")]
public class RestDataForm
{
    public string? Name { get; set; }
    public string? Email { get; set; }
}

// Proxy mode: a [RestOptions(Proxy=true)] field routes the fetch through the Mateu server (the
// __restfetch__ action) instead of fetching the endpoint directly — the CORS/auth-hardening flag.
[UI("rest-proxy"), Title("Rest proxy")]
public class RestProxyForm
{
    [RestOptions("https://api.example.com/x?t=${secret.TOKEN}", Proxy = true)]
    public string ViaServer { get; set; } = "";

    [RestOptions("https://public.example.com/x")]
    public string Direct { get; set; } = "";
}

// A view with only a plain [RestOptions] (no proxy) — must NOT advertise __restfetch__.
[UI("rest-direct"), Title("Rest direct")]
public class RestDirectForm
{
    [RestOptions("https://public.example.com/x")]
    public string Direct { get; set; } = "";
}

// A fully-static screen: the client caches its whole response and skips the round-trip on return.
[UI("static-view"), Title("About"), StaticView]
public class StaticViewForm
{
    public string? Heading { get; set; } = "About";
}

// A plain logic class (no [UI]): a YAML page under specs/ui declares it as its modelView, so the
// YAML supplies the layout while this supplies the state (Name) and the action (Greet), bound by
// convention (FormField id="name" → Name, Button actionId="greet" → Greet()).
public class YamlBoundView
{
    public string? Name { get; set; } = "seed";
    public Message Greet() => new($"Hello {Name}!");
}

// Per-action transport knobs: two buttons that differ only in how the CLIENT should call them.
[UI("action-options"), Title("Action options")]
public class ActionOptionsForm
{
    public string? Q { get; set; }

    // A lookup the user waits on: give up quickly so they can retype instead of staring.
    [Button, ActionOptions(TimeoutMillis = 5000)]
    public Message QuickLookup() => new("looked up");

    // Batch work: a long ceiling, and safe for the client to re-send after a network blip.
    [Button, ActionOptions(TimeoutMillis = 120000, Idempotent = true)]
    public Message RecalculateTotals() => new("recalculated");

    [Button] public Message Save() => new("saved");
}

[UI("step-return"), Title("Step return")]
public class StepReturnForm
{
    public string? Name { get; set; } = "n";

    // A ModelView method may return a flow Step (or a list of them); each lowers to its wire
    // command (coherence-plan #3, Phase 2 — port parity with Java).
    [Button] public List<FlowStep> DoFlow() => new() { new Navigate("/next"), new Emit("done", new { ok = true }) };

    [Button] public FlowStep Single() => new MarkClean();

    [Button] public string Preview() => "No warnings.";
}

[UI("amounts"), Title("Amounts")]
public class AmountsForm
{
    public double Total { get; set; }
    public float Rate { get; set; }
    public decimal Price { get; set; }

    [Button] public Message Echo() => new($"{Total}|{Rate}|{Price}");
}

[UI("orders-db"), Title("Orders (DB)")]
public class DbOrders : Crud<Thing>
{
    public static Pageable? LastPageable;

    public override IEnumerable<Thing> Fetch(string? search) =>
        throw new InvalidOperationException("pushdown must skip Fetch");

    // Simulates a database query: count + page inside, real total.
    public override PageResult<Thing>? Find(
        string? searchText, IReadOnlyDictionary<string, object?> filters, Pageable pageable)
    {
        LastPageable = pageable;
        return new PageResult<Thing>([new Thing { Id = "42", Name = "From the DB" }], 1234);
    }
}

[App("Test App"), AI("/ai/chat")]
[RemoteMenu("Payments", "https://payments.example.com", Explode = true)]
public class TestApp : IAppActionsSupplier
{
    [MenuItem("Things")] public Things Things() => new();

    [AppContext("Hotel")]
    public IReadOnlyList<OptionDto> Hotel() => [new("1", "Hotel 1"), new("2", "Hotel 2")];

    public IReadOnlyList<AppHeaderAction> AppActions() =>
    [
        new("sync", "Sync now", "refresh"),
        AppHeaderAction.Menu("Export", "download",
            [new("exportPdf", "As PDF"), new("exportExcel", "As Excel")]),
    ];

    public Message Sync() => new("Synced");
}

// ── R2 fixtures: an app whose home route resolves to a REAL, distinct Screen class ──────────────
[UI("/r2app/screen")]
public class R2Screen
{
    public string Note { get; set; } = "R2 home content";
}

/// <summary>A multi-screen app whose home is a DISTINCT Screen (R2Screen), not the app itself
/// (coherence-plan #5, R2). The IAppSupplier shell points HomeRoute at /r2app/screen.</summary>
[App("R2 App"), UI("/r2app")]
public class R2App : IAppSupplier
{
    public AppShell GetApp() => new("R2 App", new List<MenuItemDto>
    {
        new("Screen", "/r2app/screen", ""),
    })
    {
        HomeRoute = "/r2app/screen",
    };
}

/// <summary>An app declared with the SINGLE [App(Route = "/x")] attribute (coherence-plan #5) — no
/// separate [UI]. It IS an app and IS served at /approute.</summary>
[App("App via App route", Route = "/approute")]
public class AppViaAppRoute
{
    [MenuItem("Screen")]
    public R2Screen Screen() => new();
}

public class Thing
{
    public string Id { get; set; } = "";
    [Required] public string Name { get; set; } = "";
}

[UI("capture"), Title("Capture")]
public class CaptureForm : IOptionsSupplier
{
    [Signature] public string Firma { get; set; } = "";
    [PhotoCapture] public string Foto { get; set; } = "";
    [TreeSelect(leavesOnly: true)] public string Zone { get; set; } = "";

    public IReadOnlyList<Option> Options(string fieldName) =>
        fieldName == "zone"
            ? [new Option("es", "Spain", [new Option("mca", "Mallorca")]), new Option("pt", "Portugal")]
            : [];
}

[UI("things"), Title("Things")]
public class Things : Crud<Thing>
{
    public override IEnumerable<Thing> Fetch(string? search) =>
        [new() { Id = "1", Name = "Alpha" }, new() { Id = "2", Name = "Beta" }];

    // the store assigns a new record's id (a create never takes it from the client)
    public override void Save(Thing entity) { if (string.IsNullOrEmpty(entity.Id)) entity.Id = "3"; }
}

/// <summary>A record that names itself (an overridden ToString), and one that does not.</summary>
public class NamedThing
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public override string ToString() => $"Thing {Name}";
}

[UI("named-things"), Title("Named things")]
public class NamedThings : Crud<NamedThing>
{
    public override IEnumerable<NamedThing> Fetch(string? search) =>
        [new() { Id = "1", Name = "Alpha" }, new() { Id = "2", Name = "Beta" }];
}

public enum BookingChannel { Web, Phone, Agency }

public class Booking
{
    public string Id { get; set; } = "";
    public string Guest { get; set; } = "";
    public bool Paid { get; set; }
    public BookingChannel Channel { get; set; }
    public DateOnly Created { get; set; }
    [RangeFilter] public double Total { get; set; }
}

[UI("bookings"), Title("Bookings")]
public class Bookings : Crud<Booking>
{
    public override IEnumerable<Booking> Fetch(string? search) =>
    [
        new() { Id = "b1", Guest = "Smith", Paid = true, Channel = BookingChannel.Web, Created = new DateOnly(2026, 1, 10), Total = 100 },
        new() { Id = "b2", Guest = "Jones", Paid = false, Channel = BookingChannel.Phone, Created = new DateOnly(2026, 2, 10), Total = 250 },
        new() { Id = "b3", Guest = "Brown", Paid = true, Channel = BookingChannel.Agency, Created = new DateOnly(2026, 3, 10), Total = 400 },
    ];
}

[UI("order"), Title("Order")]
public class OrderForm : IOptionsSupplier
{
    [Lookup] public string Supplier { get; set; } = "";

    public IReadOnlyList<Option> Options(string fieldName) =>
        fieldName == "supplier"
            ? [new Option("a1", "Acme Tools"), new Option("a2", "Acme Paint"), new Option("b1", "Bolts Inc")]
            : [];
}

// A SEMANTIC attribute: one domain word bundling framework configuration — the C# analogue of
// Java's composed annotations, resolved transitively by Meta.Find.
[AttributeUsage(AttributeTargets.Property)]
[Money, Label("Importe total")]
public sealed class ImporteTotalAttribute : Attribute;

[UI("invoice"), Title("Invoice")]
public class InvoiceForm
{
    [ImporteTotal] public decimal Total { get; set; }
}

[UI("booking-form"), Title("Booking")]
public class BookingWithLookup : IOptionsSupplier, ILookupLabelSupplier
{
    [Lookup] public string Supplier { get; set; } = "a2";
    [Searchable(typeof(HotelSelector))] public string Hotel { get; set; } = "h2";

    public IReadOnlyList<Option> Options(string fieldName) =>
        fieldName == "supplier" ? [new Option("a1", "Acme Tools"), new Option("a2", "Acme Paint")] : [];

    public string? Label(string fieldName, object id) =>
        fieldName == "supplier" && (string)id == "a2" ? "Acme Paint" : null;
}

[UI("secured-form"), Title("Secured")]
public class SecuredForm
{
    public string? Name { get; set; }
    [EyesOnly(Roles = ["staff"])] public string? InternalNotes { get; set; }
    [ReadOnlyUnless(Roles = ["manager"])] public decimal Discount { get; set; }
    [DisabledUnless(Permissions = ["approve"])] public bool Approved { get; set; }

    [Button, DisabledUnless(Roles = ["manager"])] public Message Close() => new("Closed");
}

// One declared model, projected per audience: [Audience] hides the member when an audience IS
// selected (appState["audience"], the [AppContext] selector named audience) and doesn't match.
// A UX projection, NOT security — combine with [EyesOnly] for real access control.
[UI("audience-form"), Title("Check-in")]
public class AudienceProjectedForm
{
    public string BookingCode { get; set; } = "B-42";
    [Audience("staff")] public string? InternalNotes { get; set; } = "VIP, late arrival";
    [Audience("cliente")] public string? WelcomeMessage { get; set; } = "Bienvenido";

    [Button, Audience("staff")] public Message Audit() => new("audited");
}

public class EditableGuest
{
    [ReadOnly] public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public int Age { get; set; }
}

[UI("editable-grid"), Title("Editable grid")]
public class EditableGridForm
{
    [InlineEditing]
    public List<EditableGuest> Guests { get; set; } = [new() { Id = "g1", Name = "Alice", Age = 34 }];

    [Button] public Message Save() => new($"{Guests.Count} guests: {Guests[0].Name}/{Guests[0].Age}");
}

[App("Grouped App", Variant = "TILES")]
public class ExplicitVariantApp
{
    [MenuItem("Things")] public Things T1() => new();
}

[App("Grouped Auto App")]
public class GroupedApp
{
    [MenuItem("Products", Group = "Catalog")] public Things P1() => new();
    [MenuItem("Prices", Group = "Catalog")] public Things P2() => new();
    [MenuItem("Home")] public Things H1() => new();
}

[UI("zoned"), Title("Zoned")]
[Zone("left", "64%"), Zone("right", "36%")]
public class ZonedForm
{
    [Section("Main", Zone = "left")] public string? A { get; set; }
    public string? B { get; set; }
    [Section("Side", Zone = "right")] public string? C { get; set; }
    [Section("Loose")] public string? D { get; set; }
}

[UI("zoned-bands"), Title("Zoned with bands")]
[Zone("left", "62%"), Zone("right")]
public class ZonedBandsForm
{
    [Section("Contact")] public string? Contact { get; set; }
    [Section("Account", Zone = "left")] public string? Account { get; set; }
    [Section("Customer", Zone = "right")] public string? Customer { get; set; }
    [Section("Notes")] public string? Notes { get; set; }
}

public enum BookingSource { Web, Phone, Agency }

public class BookingRow
{
    public string Locator { get; set; } = "";
    public string Guest { get; set; } = "";
    public BookingSource Source { get; set; }
    public DateOnly Created { get; set; }
    public double Total { get; set; }
}

public class BookingFilters
{
    public DateRange? Created { get; set; }
    public NumberRange? Total { get; set; }
    public ISet<BookingSource>? Sources { get; set; }
    public string? Guest { get; set; }
}

public class HotelRow
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
}

public class HotelFilters;

[UI("hotel-selector"), Title("Hotels")]
public class HotelSelector : Listing<HotelFilters, HotelRow>, ISelector<HotelRow>, ILookupLabelSupplier
{
    public override ListingData<HotelRow> Search(SearchRequest request) =>
        ListingData.From<HotelRow>([new() { Id = "h1", Name = "Palace" }, new() { Id = "h2", Name = "Marina" }]);

    public SelectedItem Selected(HotelRow row) => new(row.Id, row.Name);

    public string? Label(string fieldName, object id) =>
        Search(new SearchRequest()).Content.FirstOrDefault(h => h.Id == (string)id)?.Name;
}

[UI("reservation"), Title("Reservation")]
public class ReservationForm
{
    [Searchable(typeof(HotelSelector))] public string? Hotel { get; set; }
}

public class ZoneRow
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public List<ZoneRow> Children { get; set; } = [];
}

public class ZoneFilters;

[UI("zone-selector"), Title("Zones")]
public class ZoneSelector : Listing<ZoneFilters, ZoneRow>, ISelector<ZoneRow>
{
    public override string GridLayout() => "tree";

    public override ListingData<ZoneRow> Search(SearchRequest request) => ListingData.From<ZoneRow>(
    [
        new()
        {
            Id = "espana", Name = "España",
            Children =
            [
                new() { Id = "baleares", Name = "Baleares", Children = [new() { Id = "mallorca", Name = "Mallorca" }] },
            ],
        },
        new() { Id = "portugal", Name = "Portugal" },
    ]);

    public SelectedItem Selected(ZoneRow row) => new(row.Id, row.Name);
}

[UI("bookings-listing"), Title("Bookings (typed filters)")]
public class BookingsListing : Listing<BookingFilters, BookingRow>
{
    private static readonly List<BookingRow> Rows =
    [
        new() { Locator = "B-001", Guest = "Smith", Source = BookingSource.Web, Created = new DateOnly(2026, 7, 2), Total = 320 },
        new() { Locator = "B-002", Guest = "Jones", Source = BookingSource.Phone, Created = new DateOnly(2026, 7, 5), Total = 149.5 },
        new() { Locator = "B-003", Guest = "Garcia", Source = BookingSource.Agency, Created = new DateOnly(2026, 7, 9), Total = 890 },
        new() { Locator = "B-004", Guest = "Brown", Source = BookingSource.Web, Created = new DateOnly(2026, 7, 12), Total = 260 },
    ];

    public override ListingData<BookingRow> Search(SearchRequest request)
    {
        var filters = request.Filters<BookingFilters>() ?? new BookingFilters();
        return ListingData.From(Rows
            .Where(r => string.IsNullOrWhiteSpace(request.SearchText)
                        || (r.Guest + " " + r.Locator).Contains(request.SearchText, StringComparison.OrdinalIgnoreCase))
            .Where(r => filters.Created is null || filters.Created.Contains(r.Created))
            .Where(r => filters.Total is null || filters.Total.Contains((decimal)r.Total))
            .Where(r => filters.Sources is null || filters.Sources.Count == 0 || filters.Sources.Contains(r.Source)));
    }
}

public enum AssetKind { Machine, Vehicle, Tool }

public class AssetRow
{
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public AssetKind Kind { get; set; }
    public DateOnly Purchased { get; set; }
}

public class AssetFilters
{
    public DateRange? Purchased { get; set; }
    public ISet<AssetKind>? Kinds { get; set; }
    public string? Name { get; set; }
}

[UI("asset-search"), Title("Asset Search")]
public class AssetSearch : SmartSearchPage<AssetFilters, AssetRow>
{
    private static readonly List<AssetRow> Rows =
    [
        new() { Code = "A-001", Name = "Lathe", Kind = AssetKind.Machine, Purchased = new DateOnly(2025, 1, 15) },
        new() { Code = "A-002", Name = "Van", Kind = AssetKind.Vehicle, Purchased = new DateOnly(2025, 3, 10) },
        new() { Code = "A-003", Name = "Drill", Kind = AssetKind.Tool, Purchased = new DateOnly(2025, 5, 20) },
        new() { Code = "A-004", Name = "Truck", Kind = AssetKind.Vehicle, Purchased = new DateOnly(2025, 7, 1) },
    ];

    public override string? PageSubtitle() => "Find assets by kind, purchase date or name";

    public override ListingData<AssetRow> Search(SearchRequest request)
    {
        var filters = request.Filters<AssetFilters>() ?? new AssetFilters();
        return ListingData.From(Rows
            .Where(r => string.IsNullOrWhiteSpace(request.SearchText)
                        || (r.Name + " " + r.Code).Contains(request.SearchText, StringComparison.OrdinalIgnoreCase))
            .Where(r => filters.Purchased is null || filters.Purchased.Contains(r.Purchased))
            .Where(r => filters.Kinds is null || filters.Kinds.Count == 0 || filters.Kinds.Contains(r.Kind)));
    }
}

[UI("full-form"), Title("Full Form"), PageWidth(PageWidthStyle.FullWidth)]
public class FullWidthForm
{
    public string? Name { get; set; }
}

[UI("plain-form"), Title("Plain Form")]
public class PlainForm
{
    public string? Name { get; set; }
}

[UI("edge-fold"), Title("Edge Fold")]
public class EdgeFold : Foldout
{
    public Text Overview { get; } = new("the record overview");

    [Panel(Title = "Notes")]
    public Text Notes { get; } = new("some notes");
}

[UI("fixed-fold"), Title("Fixed Fold"), PageWidth(PageWidthStyle.Fixed)]
public class FixedFold : Foldout
{
    public Text Overview { get; } = new("the record overview");

    [Panel(Title = "Notes")]
    public Text Notes { get; } = new("some notes");
}

[UI("folded"), Title("Folded"), FoldedLayout]
public class FoldedForm
{
    [Section("One")] public string? A { get; set; }
    [Section("Two")] public string? B { get; set; }
}

public class Guest
{
    public string Name { get; set; } = "";
    public int Age { get; set; }
}

[UI("checkin"), Title("Check-in")]
public class CheckInForm
{
    public static string? LastSelected;

    [OnRowSelected("onGuestSelected", Shortcut = "ctrl+shift")]
    public List<Guest> Guests { get; set; } =
        [new() { Name = "Alice", Age = 34 }, new() { Name = "Bob", Age = 29 }];

    public Message OnGuestSelected(Guest guest)
    {
        LastSelected = $"{guest.Name}/{guest.Age}";
        return new Message($"Selected {guest.Name}");
    }
}

[UI("ruled"), Title("Ruled")]
public class RuledForm : IRuleSupplier
{
    public bool Special { get; set; }
    [Hidden("!state.special")] public string? SpecialCode { get; set; }
    [Disabled] public string? Locked { get; set; } = "fixed";

    public IReadOnlyList<Rule> Rules() => [Rule.Disable("specialCode", "state.locked == 'frozen'")];
}

[UI("long-doc"), Title("Long Doc"), Toc]
public class LongDocForm
{
    [Section("One")] public string? A { get; set; }
    [Section("Two")] public string? B { get; set; }
}

public class Hotel
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
}

[UI("hotel-search"), Title("Hotel Search")]
public class HotelSearch : HeroSearch<Hotel>
{
    public override string? HeroTitle() => "Find your stay";
    public override string? HeroSubtitle() => "Search 200 hotels";

    public override IEnumerable<Hotel> Fetch(string? search) =>
        [new() { Id = "h1", Name = "Palace" }];
}

[UI("overlays"), Title("Overlays")]
public class OverlayDemo
{
    [Button] public Drawer OpenPanel() => new()
    {
        HeaderTitle = "Edit contact",
        Width = "480px",
        Content = new Text("drawer body"),
    };

    [Button] public Drawer OpenGeneralDrawer() => new()
    {
        HeaderTitle = "Ada Lovelace",
        Subtitle = "Employee #100",
        Size = DrawerSize.L,
        Maximizable = true,
        PeerNav = new PeerNav(null, null, "Alan Turing", "/staff/2"),
        Content = new Text("read-only details"),
    };

    [Button] public Drawer OpenBottomDrawer() => new()
    {
        HeaderTitle = "Detalles",
        Position = DrawerPosition.Bottom,
        Collapsible = true,
        Content = new Text("bottom body"),
    };

    [Button] public Drawer OpenLayoutDrawer() => new()
    {
        HeaderTitle = "Filters",
        Layout = true,
        Content = new Text("push body"),
    };

    [Button] public ConfirmDialog OpenConfirmation() => new() { Header = "Discard it?", ConfirmActionId = "discarded" };

    [Button] public Dialog OpenDialog() => new()
    {
        HeaderTitle = "Confirm",
        Content = new Text("dialog body"),
    };

    [Button] public UICommandDto SaveAndClose() => UICommandDto.CloseModal("contact-saved", new { id = 7 });
}

public enum StockStatus { Ok, Low, Out }

public class StockItem
{
    [ReadOnly] public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public int Units { get; set; }
    public bool Active { get; set; }
    public StockStatus Status { get; set; }
}

[UI("stock"), Title("Stock"), InlineEditing]
public class StockCrud : Crud<StockItem>
{
    public static readonly Dictionary<string, StockItem> Store = new()
    {
        ["s1"] = new StockItem { Id = "s1", Name = "Bolts", Units = 12, Active = true, Status = StockStatus.Ok },
    };

    public override IEnumerable<StockItem> Fetch(string? search) => Store.Values;

    public override StockItem? Get(string id) => Store.GetValueOrDefault(id);

    public override void Save(StockItem entity) => Store[entity.Id] = entity;

    // A BULK list action over the grid's selected rows (List toolbar button).
    [ListToolbarButton]
    public void Deactivate(List<StockItem> rows)
    {
        foreach (var row in rows)
        {
            row.Active = false;
            Save(row);
        }
    }

    [ListToolbarButton(confirmationRequired: true, rowsSelectedRequired: false), Label("Restock everything")]
    public Message RestockAll() => new("Restocked");
}

// Optimistic locking: the [Version] property is bumped on every save and a save carrying an
// OLDER version than the stored one answers the conflict dialog (mirrors OptimisticLockSyncTest).
public class Article
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [Version] public long Version { get; set; }
}

[UI("articles"), Title("Articles"), InlineEditing]
public class Articles : Crud<Article>
{
    public static readonly Dictionary<string, Article> Store = new();

    public override IEnumerable<Article> Fetch(string? search) => Store.Values;

    public override Article? Get(string id) => Store.GetValueOrDefault(id);

    public override void Save(Article entity) => Store[entity.Id] = entity;
}

// The same optimistic locking with an int version (a ternary once boxed it as a long and the save crashed).
public class CountedArticle
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [Version] public int Version { get; set; }
}

[UI("counted-articles"), Title("Articles")]
public class CountedArticles : Crud<CountedArticle>
{
    public static readonly Dictionary<string, CountedArticle> Store = new();

    public override IEnumerable<CountedArticle> Fetch(string? search) => Store.Values;

    public override CountedArticle? Get(string id) => Store.GetValueOrDefault(id);

    public override void Save(CountedArticle entity) => Store[entity.Id] = entity;
}

// The same locked articles edited in the create/edit drawer.
[UI("articles-drawer"), Title("Articles")]
public class ArticlesInDrawer : Articles
{
    public override bool EditInDrawer => true;
}

// Notification inbox (mirrors the Java NotificationsSyncTest fixtures): an app implementing
// INotificationsSupplier over a static in-memory inbox, plus one without the interface.
[App("Inbox App")]
public class InboxApp : INotificationsSupplier
{
    public static readonly List<AppNotification> Inbox = [];

    [MenuItem("Things")] public Things Home() => new();

    public IReadOnlyList<AppNotification> Notifications() => [.. Inbox];

    public void MarkNotificationsRead(IReadOnlyList<string> ids)
    {
        for (var i = 0; i < Inbox.Count; i++)
            if (ids.Contains(Inbox[i].Id))
                Inbox[i] = Inbox[i] with { Unread = false };
    }
}

[App("No Inbox App")]
public class NoInboxApp
{
    [MenuItem("Things")] public Things Home() => new();
}

// Undoable toasts (mirrors the Java UndoableMessageSyncTest fixture): archive returns
// Message.Undoable and the Undo button's action reverses the effect (archive → restore).
[UI("archive-demo"), Title("Archive")]
public class ArchivePage
{
    public static readonly List<string> Archived = [];

    public string? Name { get; set; } = "x";

    [Button]
    public Message Archive()
    {
        Archived.Add("doc-7");
        return Message.Undoable("Documento archivado", "restore",
            new Dictionary<string, object?> { ["docId"] = "doc-7" });
    }

    // The undo target: a declared action without a button (only declared actions run).
    [Action]
    public Message Restore(RunActionRqDto rq)
    {
        // the Undo button's undoParameters travel as ACTION PARAMETERS (not component state)
        Archived.Remove(((JsonElement)rq.Parameters["docId"]!).GetString()!);
        return new Message("Documento restaurado");
    }
}

// Global entity search (mirrors the Java GlobalSearchSyncTest fixture): the app class implements
// IGlobalSearchSupplier and answers the app-level _globalsearch action.
[App("Searchable App")]
public class SearchableApp : IGlobalSearchSupplier
{
    [MenuItem("Things")] public Things Home() => new();

    public IReadOnlyList<GlobalSearchResult> GlobalSearch(string searchText) =>
        new List<GlobalSearchResult>
        {
            new("Acme S.L.", "CIF B123", "/customers/1", "Clientes"),
            new("Reserva R-42 (Acme)", null, "/reservations/42", "Reservas"),
            new("Globex", "CIF B999", "/customers/2", "Clientes"),
        }.Where(hit => hit.Label.Contains(searchText, StringComparison.OrdinalIgnoreCase)).ToList();
}

// Command center (the Ask-Oracle pattern): opt-in FAB + full-screen palette; chromeless implies it.
[App("Command Center App", CommandCenter = true)]
public class CommandCenterApp
{
    [MenuItem("Things")] public Things Home() => new();
}

[App("Chromeless App", Chromeless = true)]
public class ChromelessApp
{
    [MenuItem("Things")] public Things Home() => new();
}

// The header's light/dark switch: opt-in, mirrors Java's @App(themeToggle).
[App("Theme Toggle App", ThemeToggle = true)]
public class ThemeToggleApp
{
    [MenuItem("Things")] public Things Home() => new();
}

// Keyboard access keys (hold Alt to see them): opt-in, mirrors Java's AccessKeysSyncTest.
[App("Access Keys App", AccessKeys = true)]
public class AccessKeysApp
{
    [MenuItem("Things")] public Things Home() => new();
}

// A menu with a RULE LEAF: a [MenuItem] method typed Rule / IReadOnlyList<Rule> RUNS client-side
// rules when clicked instead of navigating (mirrors Java's @Menu Rule/List<Rule> → MenuOptionDto.rules).
[App("Rule Menu App")]
public class RuleMenuApp
{
    [MenuItem("Things")] public Things Home() => new();

    [MenuItem("Toggle debug")]
    public Rule ToggleDebug() => new("true", "SetDataValue", "debug", "hidden", null, "false");

    [MenuItem("Reset")]
    public IReadOnlyList<Rule> Reset() =>
    [
        Rule.Hide("a", "true"),
        Rule.Disable("b"),
    ];

    // a leaf that RUNS one of the app's own actions
    [MenuItem("Refresh")]
    public Rule Refresh() => new("true", "RunAction", null, null, null, null, ActionId: "refreshAll");

    public Message RefreshAll() => new("refreshed");
}

// Listing aggregates + row grouping: [Aggregate] columns total over the WHOLE filtered set,
// the [GroupBy] column groups the rows (implicit primary sort + per-group subtotals).
public class Sale
{
    public string Id { get; set; } = "";
    [GroupBy] public string Region { get; set; } = "";
    public string Product { get; set; } = "";
    [Aggregate(AggregateFunction.Sum)] public double Amount { get; set; }
    [Aggregate(AggregateFunction.Count)] public string? Invoice { get; set; }
}

[UI("sales"), Title("Sales")]
public class Sales : Crud<Sale>
{
    public override IEnumerable<Sale> Fetch(string? search) =>
    [
        new() { Id = "1", Region = "North", Product = "Widget", Amount = 100, Invoice = "F-1" },
        new() { Id = "2", Region = "South", Product = "Widget", Amount = 50, Invoice = "F-2" },
        new() { Id = "3", Region = "North", Product = "Gadget", Amount = 25, Invoice = "F-3" },
        new() { Id = "4", Region = "South", Product = "Gadget", Amount = 25, Invoice = null },
    ];
}

public class UpperTranslator : ITranslator
{
    public string Translate(string key) => key.ToUpperInvariant();
}

// Rich "primary" column (coherence-plan #6): [PrimaryColumn(Caption, Leading)] → stereotype
// "primary" + captionPath/leadingPath (mirrors Java's PrimaryColumnSyncTest).
public class PrimaryPerson
{
    public string Id { get; set; } = "";
    [PrimaryColumn(Caption = "email", Leading = "avatar")] public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string Avatar { get; set; } = "";
}

[UI("primary-people"), Title("People")]
public class PrimaryPeople : Crud<PrimaryPerson>
{
    public override IEnumerable<PrimaryPerson> Fetch(string? search) => [];
}

[UI("decorated"), Title("Decorated"), Subtitle("a subtitle")]
[Emits("ev-out"), SubscribeTo("ev-in", "act")]
public class Decorated
{
    [Banner(BannerTheme.Warning, "Careful")] public string Warn() => "be careful";
    public string? Field { get; set; }
}

[UI("plain-subscriber"), Title("Plain subscriber"), SubscribeTo("lab-ping", "onPing")]
public class PlainSubscriber
{
    public string? Heard { get; set; }
    public PlainSubscriber OnPing() { Heard = "pinged"; return this; }
}

[UI("wiz"), Title("Wiz")]
public class Wiz : Wizard
{
    [Step(1)] public string? A { get; set; }
    [Step(2)] public string? B { get; set; }
    public override Message Complete() => new("done");
}

[UI("linked"), Title("Linked")]
public class LinkedForm
{
    public string CustomerId { get; set; } = "42";

    [LinkTo("/customers/${state.customerId}")]
    public string? CustomerName { get; set; } = "Ada";

    [LinkTo("https://mateu.io", Icon = "vaadin:external-link", Title = "Abrir ${state.customerName}", Target = "_blank")]
    public string? Website { get; set; }

    public string? Plain { get; set; }
}

[UI("supplied-links"), Title("Supplied links")]
public class SuppliedLinkForm : ILinkSupplier
{
    [LinkTo("/annotated/${state.customerId}")]
    public string CustomerId { get; set; } = "42";

    public string OrderId { get; set; } = "A-1";

    public NavLink? Link(string memberName) =>
        memberName == nameof(OrderId) ? new NavLink("/orders/${state.orderId}", Icon: "vaadin:cart") : null;
}

[UI("featured"), Title("Featured"), Compact, ConfirmOnNavigationIfDirty]
public class Featured
{
    [Tab("One")] public string? Name { get; set; }
    [Tab("One"), Password] public string? Secret { get; set; }
    [Tab("Two"), Multiline] public string? Bio { get; set; }
    [Tab("Two"), Money] public decimal Salary { get; set; }
    [Tab("Two"), PlainText] public string? Joined { get; set; } = "2021-03-14";

    [Kpi("Tickets")] public string Tickets() => "42";
    [Fab("plus", "Add", 0)] public Message Add() => new("Added");
    [Button, Shortcut("ctrl+s")] public Message Save() => new($"Saved {Name}");
}

public class SyncHandlerTests
{
    internal static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    private static readonly JsonSerializerOptions Json = JsonOptions;

    private static SyncHandler Handler() => new(new MateuRegistry(typeof(SimpleForm).Assembly));

    private static string Render(UIIncrementDto inc) => JsonSerializer.Serialize(inc, Json);

    [Fact]
    public void Action_options_travel_on_the_action_dto()
    {
        var inc = Handler().Handle(
            new RunActionRqDto { Route = "action-options", ConsumedRoute = "action-options" });
        var json = Render(inc);

        Assert.Contains(
            "{\"id\":\"quickLookup\",\"validationRequired\":true,\"confirmationRequired\":false,"
            + "\"rowsSelectedRequired\":false,\"bubble\":false,"
            + "\"timeoutMillis\":5000,\"shortcut\":null,\"idempotent\":false,\"sse\":false,\"restAction\":null}", json);
        Assert.Contains(
            "{\"id\":\"recalculateTotals\",\"validationRequired\":true,\"confirmationRequired\":false,"
            + "\"rowsSelectedRequired\":false,\"bubble\":false,"
            + "\"timeoutMillis\":120000,\"shortcut\":null,\"idempotent\":true,\"sse\":false,\"restAction\":null}", json);
        // Safe defaults when nothing is declared: the client's own timeout applies, and the action
        // is never re-sent on its own — after a timeout the client cannot know whether the server
        // already applied it.
        Assert.Contains(
            "{\"id\":\"save\",\"validationRequired\":true,\"confirmationRequired\":false,"
            + "\"rowsSelectedRequired\":false,\"bubble\":false,"
            + "\"timeoutMillis\":0,\"shortcut\":null,\"idempotent\":false,\"sse\":false,\"restAction\":null}", json);
    }

    // ── route seeding (state / appState / data / appData) ──────────────────────────

    [Fact]
    public void A_route_entry_seeds_component_state_app_state_and_a_data_source()
    {
        // specs/ui/routes.yaml `seeded` route: state{status:seeded}, appState{hotel:berlin},
        // data: bookings, appData: profile → resolves the RegistryTickets view.
        var inc = Handler().Handle(new RunActionRqDto { Route = "seeded", ConsumedRoute = "seeded" });
        var json = Render(inc);

        // State seeded into componentState → the field arrives prefilled. The value now rides in
        // the component's initialData / the fragment state (Java parity), not a per-field initialValue.
        Assert.Contains("\"status\":\"seeded\"", json);
        // AppState merged UNDER the client's app state and emitted on the increment.
        Assert.Contains("\"appState\":{\"hotel\":\"berlin\"}", json);
        // Data → the __restdata__ client-side load path (action + OnLoad trigger), ref-only source.
        Assert.Contains("\"id\":\"__restdata__\"", json);
        Assert.Contains("\"type\":\"OnLoad\",\"actionId\":\"__restdata__\"", json);
        Assert.Contains("\"ref\":\"bookings\"", json);
    }

    [Fact]
    public void The_client_app_state_wins_over_a_route_app_state_seed()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            Route = "seeded",
            ConsumedRoute = "seeded",
            AppState = new() { ["hotel"] = "madrid" },
        });
        Assert.Contains("\"appState\":{\"hotel\":\"madrid\"}", Render(inc));
    }

    // ── Structure ETag / template-ref (phase b of the client structure cache) ──────

    private static ServerSideComponentDto ComponentOf(UIIncrementDto inc) =>
        (ServerSideComponentDto)inc.Fragments[0].Component!;

    [Fact]
    public void RouteLoad_carries_a_structure_hash()
    {
        var c = ComponentOf(Handler().Handle(new RunActionRqDto { Route = "", ConsumedRoute = "_empty" }));
        Assert.False(string.IsNullOrEmpty(c.StructureHash));
    }

    [Fact]
    public void App_route_declares_an_app_and_its_route_in_one_attribute()
    {
        // coherence-plan #5, .NET parity: [App(Route = "/approute")] with NO [UI] resolves at
        // /approute and renders as an app.
        var inc = Handler().Handle(new RunActionRqDto { Route = "/approute", ConsumedRoute = "" });
        var app = (ClientSideComponentDto)inc.Fragments[0].Component!;
        var meta = (AppMetadataDto)app.Metadata;
        Assert.Equal("App via App route", meta.Title);
        Assert.Equal(typeof(AppViaAppRoute).FullName, meta.ServerSideType);
    }

    [Fact]
    public void R2_a_home_that_resolves_to_a_distinct_screen_is_typed_with_that_screens_class()
    {
        // coherence-plan #5 (R2, App ≠ its Home Screen), .NET parity: /r2app's home route
        // (/r2app/screen) resolves to a REAL distinct registered type (R2Screen), so the home
        // fragment is typed with the home SCREEN's class — not the app class. The app's own
        // serverSideType stays the app (it renders the chrome around the content slot).
        var inc = Handler().Handle(new RunActionRqDto { Route = "/r2app", ConsumedRoute = "" });
        var app = (ClientSideComponentDto)inc.Fragments[0].Component!;
        var meta = (AppMetadataDto)app.Metadata;
        Assert.Equal("/r2app/screen", meta.HomeRoute);
        Assert.Equal(typeof(R2Screen).FullName, meta.HomeServerSideType);
        Assert.Equal(typeof(R2App).FullName, meta.ServerSideType);
        Assert.NotEqual(meta.ServerSideType, meta.HomeServerSideType);
    }

    [Fact]
    public void Structure_hash_is_stable_across_identical_loads()
    {
        var h1 = ComponentOf(Handler().Handle(new RunActionRqDto { Route = "", ConsumedRoute = "_empty" })).StructureHash;
        var h2 = ComponentOf(Handler().Handle(new RunActionRqDto { Route = "", ConsumedRoute = "_empty" })).StructureHash;
        Assert.Equal(h1, h2);
    }

    [Fact]
    public void The_structure_hash_ignores_the_page_values()
    {
        // values are state, not structure (mirrors Java StructureHashPostProcessor): a page whose
        // values changed must still get the state-only answer
        var c = ComponentOf(Handler().Handle(new RunActionRqDto { Route = "", ConsumedRoute = "_empty" }));
        var hashOf = typeof(SyncHandler).GetMethod("StructureHashOf",
            System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!;
        var other = c with { InitialData = new Dictionary<string, object?> { ["name"] = "something else" } };
        Assert.Equal(hashOf.Invoke(null, [c]), hashOf.Invoke(null, [other]));
        var nested = c with { Children = [c with { Id = Guid.NewGuid().ToString() }] };
        var nestedAgain = c with { Children = [c with { Id = Guid.NewGuid().ToString() }] };
        Assert.Equal(hashOf.Invoke(null, [nested]), hashOf.Invoke(null, [nestedAgain]));
    }

    [Fact]
    public void Echoing_the_matching_hash_omits_the_component_but_keeps_the_fragment()
    {
        var hash = ComponentOf(Handler().Handle(new RunActionRqDto { Route = "", ConsumedRoute = "_empty" })).StructureHash;
        var inc = Handler().Handle(
            new RunActionRqDto { Route = "", ConsumedRoute = "_empty", KnownStructureHash = hash });
        Assert.Single(inc.Fragments);
        Assert.Null(inc.Fragments[0].Component);
    }

    [Fact]
    public void A_stale_or_missing_hash_still_sends_the_full_structure()
    {
        var stale = Handler().Handle(
            new RunActionRqDto { Route = "", ConsumedRoute = "_empty", KnownStructureHash = "not-the-hash" });
        Assert.NotNull(stale.Fragments[0].Component);
        Assert.False(string.IsNullOrEmpty(ComponentOf(stale).StructureHash));

        var cold = Handler().Handle(new RunActionRqDto { Route = "", ConsumedRoute = "_empty" });
        Assert.NotNull(cold.Fragments[0].Component);
    }

    [Fact]
    public void StaticView_is_flagged_only_when_declared()
    {
        Assert.True(ComponentOf(Handler().Handle(new RunActionRqDto { Route = "static-view", ConsumedRoute = "_empty" })).StaticView);
        Assert.False(ComponentOf(Handler().Handle(new RunActionRqDto { Route = "", ConsumedRoute = "_empty" })).StaticView);
    }

    [Fact]
    public void A_static_view_is_never_omitted_even_when_the_hash_matches()
    {
        var hash = ComponentOf(Handler().Handle(new RunActionRqDto { Route = "static-view", ConsumedRoute = "_empty" })).StructureHash;
        var inc = Handler().Handle(
            new RunActionRqDto { Route = "static-view", ConsumedRoute = "_empty", KnownStructureHash = hash });
        Assert.NotNull(inc.Fragments[0].Component);
        Assert.True(ComponentOf(inc).StaticView);
    }

    [Fact]
    public void Contract_action_returns_the_bindable_fields_and_actions_on_appdata()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            ActionId = "__contract__",
            ServerSideType = typeof(SimpleForm).FullName,
            Route = "",
            ConsumedRoute = "_empty",
        });
        var json = Render(inc);
        Assert.Contains("\"_contract\"", json);
        Assert.Contains("\"modelView\":\"Mateu.Tests.SimpleForm\"", json);
        Assert.Contains("\"id\":\"name\"", json); // a bindable field
        Assert.Contains("\"dataType\":\"string\"", json);
        Assert.Contains("\"id\":\"greet\"", json); // a bindable action
    }

    [Fact]
    public void Preview_action_renders_arbitrary_yaml_page_text()
    {
        const string yaml = """
            type: VerticalLayout
            spacing: true
            content:
              - type: Text
                text: "Hi"
              - type: FormField
                id: email
                dataType: string
                label: "Email"
                required: true
              - type: Button
                label: "Save"
                actionId: "save"
                buttonStyle: primary
            """;
        var inc = Handler().Handle(new RunActionRqDto
        {
            ActionId = "__preview__",
            Route = "",
            ConsumedRoute = "_empty",
            Parameters = new() { ["_yaml"] = JsonSerializer.SerializeToElement(yaml) },
        });
        var json = Render(inc);
        Assert.Contains("\"type\":\"VerticalLayout\"", json);
        Assert.Contains("\"type\":\"Text\"", json);
        Assert.Contains("\"fieldId\":\"email\"", json); // YAML id → wire fieldId
        Assert.Contains("\"required\":true", json);
        Assert.Contains("\"actionId\":\"save\"", json);
    }

    [Fact]
    public void Preview_action_on_invalid_yaml_renders_a_notice_instead_of_failing()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            ActionId = "__preview__",
            Route = "",
            ConsumedRoute = "_empty",
            Parameters = new() { ["_yaml"] = JsonSerializer.SerializeToElement(":\n  - broken: [") },
        });
        Assert.NotNull(inc.Fragments[0].Component); // a notice fragment, not an exception
        Assert.Contains("Invalid YAML", Render(inc)); // says why (MCP authoring, 3.0-beta.4)
    }

    [Fact]
    public void Preview_action_with_no_yaml_says_so_like_java()
    {
        // the AI chat's built-in render target posts __preview__ from any page: no YAML is a
        // notice, never an attempt to run "__preview__" as an action of the page
        var inc = Handler().Handle(new RunActionRqDto { ActionId = "__preview__", Route = "", ConsumedRoute = "_empty" });
        Assert.Contains("Invalid or empty YAML", Render(inc));
    }

    [Fact]
    public void A_list_of_steps_is_lowered_to_commands_and_produces_no_fragment()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            Route = "step-return",
            ActionId = "doFlow",
            ServerSideType = "Mateu.Tests.StepReturnForm",
            ComponentState = new(),
        });
        Assert.Contains(inc.Commands, c => c.Type == "NavigateTo" && (string?)c.Data == "/next");
        Assert.Contains(inc.Commands, c => c.Type == "DispatchEvent");
        Assert.Empty(inc.Fragments);
    }

    [Fact]
    public void An_action_returning_text_shows_it_as_a_message_and_leaves_the_screen_alone()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            Route = "step-return",
            ActionId = "preview",
            ServerSideType = "Mateu.Tests.StepReturnForm",
            ComponentState = new(),
        });
        Assert.Equal("No warnings.", Assert.Single(inc.Messages).Text);
        Assert.Empty(inc.Fragments);
        Assert.Empty(inc.Commands);
    }

    [Fact]
    public void A_single_step_is_lowered_to_its_command()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            Route = "step-return",
            ActionId = "single",
            ServerSideType = "Mateu.Tests.StepReturnForm",
            ComponentState = new(),
        });
        Assert.Equal("MarkAsClean", Assert.Single(inc.Commands).Type);
        Assert.Empty(inc.Fragments);
    }

    [Fact]
    public void InitialLoad_emits_window_title_and_form_with_required_name_field_and_greet_button()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "", ConsumedRoute = "_empty" });
        var json = Render(inc);

        // Same wire shape the Java backend emits for SimpleForm.
        Assert.Contains("\"type\":\"SetWindowTitle\"", json);
        Assert.Contains("\"data\":\"Simple Form\"", json);
        Assert.Contains("\"type\":\"ServerSide\"", json);
        Assert.Contains("\"serverSideType\":\"Mateu.Tests.SimpleForm\"", json);
        Assert.Contains("\"type\":\"FormField\"", json);
        Assert.Contains("\"fieldId\":\"name\"", json);
        Assert.Contains("\"dataType\":\"string\"", json);
        Assert.Contains("\"required\":true", json);
        Assert.Contains("\"label\":\"Greet\"", json);
        Assert.Contains("\"actionId\":\"greet\"", json);
    }

    [Fact]
    public void Greet_action_returns_hello_message_built_from_componentState()
    {
        var rq = new RunActionRqDto
        {
            Route = "",
            ActionId = "greet",
            ServerSideType = typeof(SimpleForm).FullName,
            ComponentState = new() { ["name"] = JsonSerializer.SerializeToElement("Mateu") },
        };

        var inc = Handler().Handle(rq);

        var msg = Assert.Single(inc.Messages);
        Assert.Equal("Hello Mateu!", msg.Text);
        Assert.Equal("success", msg.Variant);
        Assert.Empty(inc.Fragments);
    }

    [Fact]
    public void Integer_state_values_pour_into_double_float_and_decimal_properties()
    {
        // The JS client integerizes whole doubles (343.0 travels as 343): numeric widening must
        // rebuild the typed properties. Pins the behavior the Java core guarantees after the
        // FieldValueConverter/TypeCoercionHelper widening fix.
        var rq = new RunActionRqDto
        {
            Route = "/amounts",
            ActionId = "echo",
            ServerSideType = typeof(AmountsForm).FullName,
            ComponentState = new()
            {
                ["total"] = JsonSerializer.SerializeToElement(343),
                ["rate"] = JsonSerializer.SerializeToElement(2),
                ["price"] = JsonSerializer.SerializeToElement(99),
            },
        };

        var inc = Handler().Handle(rq);

        var msg = Assert.Single(inc.Messages);
        Assert.Equal("343|2|99", msg.Text);
    }

    [Fact]
    public void App_shell_emits_menu_from_menuitem_methods()
    {
        var inc = Handler().Handle(new RunActionRqDto { ServerSideType = typeof(TestApp).FullName });
        var json = Render(inc);

        Assert.Contains("\"type\":\"App\"", json);
        Assert.Contains("\"title\":\"Test App\"", json);
        Assert.Contains("\"label\":\"Things\"", json);
        Assert.Contains("\"route\":\"/things\"", json);
    }

    [Fact]
    public void Capture_and_tree_fields_reach_the_wire()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "/capture", ServerSideType = typeof(CaptureForm).FullName });
        var json = Render(inc);

        Assert.Contains("\"stereotype\":\"signature\"", json);
        Assert.Contains("\"stereotype\":\"camera\"", json);
        Assert.Contains("\"stereotype\":\"treeSelect\"", json);
        Assert.Contains("\"treeLeavesOnly\":true", json);
        Assert.Contains("\"label\":\"Mallorca\"", json);
    }

    [Fact]
    public void App_context_selectors_reach_the_wire()
    {
        var inc = Handler().Handle(new RunActionRqDto { ServerSideType = typeof(TestApp).FullName });
        var json = Render(inc);

        Assert.Contains("\"contextSelectors\"", json);
        Assert.Contains("\"fieldName\":\"hotel\"", json);
        Assert.Contains("\"label\":\"Hotel 2\"", json);
    }

    [Fact]
    public void The_shells_home_content_load_renders_the_app_as_a_page_not_the_shell_again()
    {
        // an app with no home route aims its content area at "_no_home_route" with its own type:
        // the port answered the SHELL again, which the web client nested inside the first one and
        // which asked again — the browser's loop guard aborted it with console errors
        var shell = Handler().Handle(new RunActionRqDto { ServerSideType = typeof(TestApp).FullName });
        var shellMeta = (AppMetadataDto)((ClientSideComponentDto)shell.Fragments.Single().Component!).Metadata;
        // the shell lands on its first menu item now; the sentinel load below still answers a page
        Assert.NotEqual("_no_home_route", shellMeta.HomeRoute);

        var content = Handler().Handle(new RunActionRqDto
        {
            ServerSideType = typeof(TestApp).FullName,
            Route = "/_no_home_route",
            ConsumedRoute = "",
        });
        var component = Assert.Single(content.Fragments).Component;
        Assert.IsNotType<ClientSideComponentDto>(component);
        Assert.DoesNotContain("\"type\":\"App\"", Render(content));
    }

    [Fact]
    public void An_app_context_picker_searches_its_options_on_the_app_level_rail()
    {
        // the web picker asks _appcontext-search-<field> whenever it opens or the user types; the
        // port used to answer "action not found" — an error toast on every picker of a .NET app
        string Search(string text)
        {
            var inc = Handler().Handle(new RunActionRqDto
            {
                ServerSideType = typeof(TestApp).FullName,
                ActionId = "_appcontext-search-hotel",
                InitiatorComponentId = "appcontext-hotel",
                Parameters = new Dictionary<string, object?> { ["searchText"] = text },
            });
            Assert.Empty(inc.Messages);
            Assert.Equal("appcontext-hotel", Assert.Single(inc.Fragments).TargetComponentId);
            return Render(inc);
        }

        var all = Search("");
        Assert.Contains("\"_appcontext_hotel\"", all);
        Assert.Contains("\"label\":\"Hotel 1\"", all);
        Assert.Contains("\"label\":\"Hotel 2\"", all);
        var narrowed = Search("2");
        Assert.DoesNotContain("\"label\":\"Hotel 1\"", narrowed);
        Assert.Contains("\"label\":\"Hotel 2\"", narrowed);
    }

    [Fact]
    public void Command_center_flag_reaches_the_wire_when_opted_in()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(CommandCenterApp).FullName }));
        Assert.Contains("\"commandCenterEnabled\":true", json);
        Assert.Contains("\"chromeless\":false", json);
    }

    [Fact]
    public void Access_keys_are_opt_in()
    {
        var plain = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(CommandCenterApp).FullName }));
        Assert.Contains("\"accessKeys\":false", plain);
        var on = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(AccessKeysApp).FullName }));
        Assert.Contains("\"accessKeys\":true", on);
    }

    [Fact]
    public void The_theme_toggle_is_opt_in()
    {
        // [App(ThemeToggle = true)] draws the header's light/dark switch (Java's @App(themeToggle));
        // the port had no way to ask for it
        var plain = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(CommandCenterApp).FullName }));
        Assert.Contains("\"themeToggle\":false", plain);
        var on = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(ThemeToggleApp).FullName }));
        Assert.Contains("\"themeToggle\":true", on);
    }

    [Fact]
    public void Chromeless_implies_the_command_center()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(ChromelessApp).FullName }));
        Assert.Contains("\"chromeless\":true", json);
        Assert.Contains("\"commandCenterEnabled\":true", json);
    }

    [Fact]
    public void A_menu_entry_typed_rule_is_a_rule_leaf_carrying_rules_instead_of_a_route()
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(RuleMenuApp).Assembly));
        var app = (AppMetadataDto)((ClientSideComponentDto)handler
            .Handle(new RunActionRqDto { ServerSideType = typeof(RuleMenuApp).FullName })
            .Fragments.Single().Component!).Metadata;

        var navigating = app.Menu.Single(i => i.Label == "Things");
        Assert.Empty(navigating.Rules);
        Assert.NotEqual("", navigating.Route);

        // A Rule-typed leaf: no route, one rule.
        var single = app.Menu.Single(i => i.Label == "Toggle debug");
        Assert.Equal("", single.Route);
        Assert.Single(single.Rules);
        Assert.Equal("hidden", single.Rules[0].FieldAttribute);

        // A List<Rule>-typed leaf: no route, the declared rules.
        var many = app.Menu.Single(i => i.Label == "Reset");
        Assert.Equal("", many.Route);
        Assert.Equal(2, many.Rules.Count);
    }

    [Fact]
    public void A_rule_leafs_action_runs_on_the_app_whatever_screen_is_below()
    {
        // the web shell dispatches a menu rule's RunAction on the app-level rail (the app class, no
        // route of its own), like a header action: the app's method must answer it, not "not found"
        var handler = new SyncHandler(new MateuRegistry(typeof(RuleMenuApp).Assembly));
        var inc = handler.Handle(new RunActionRqDto
        {
            Route = "_no_route",
            ServerSideType = typeof(RuleMenuApp).FullName,
            ActionId = "refreshAll",
        });
        Assert.Equal("refreshed", Assert.Single(inc.Messages).Text);
    }

    [Fact]
    public void A_plain_app_enables_neither_command_center_flag()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(TestApp).FullName }));
        Assert.Contains("\"commandCenterEnabled\":false", json);
    }

    [Fact]
    public void App_header_actions_reach_the_wire()
    {
        var inc = Handler().Handle(new RunActionRqDto { ServerSideType = typeof(TestApp).FullName });
        var json = Render(inc);

        Assert.Contains("\"contextActions\":[" +
            "{\"actionId\":\"sync\",\"label\":\"Sync now\",\"icon\":\"refresh\",\"children\":null}," +
            "{\"actionId\":null,\"label\":\"Export\",\"icon\":\"download\",\"children\":[" +
            "{\"actionId\":\"exportPdf\",\"label\":\"As PDF\",\"icon\":null,\"children\":null}," +
            "{\"actionId\":\"exportExcel\",\"label\":\"As Excel\",\"icon\":null,\"children\":null}]}]", json);
    }

    [Fact]
    public void App_header_action_dispatches_against_the_app_class()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            ServerSideType = typeof(TestApp).FullName,
            ActionId = "sync",
        });

        var msg = Assert.Single(inc.Messages);
        Assert.Equal("Synced", msg.Text);
    }

    [Fact]
    public void Find_override_pushes_search_down_and_skips_the_in_memory_pipeline()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(DbOrders).FullName,
            ComponentState = new()
            {
                ["page"] = JsonSerializer.SerializeToElement(2),
                ["size"] = JsonSerializer.SerializeToElement(25),
                ["sort"] = JsonSerializer.SerializeToElement(new[] { new { field = "name", direction = "descending" } }),
            },
        };

        var json = Render(Handler().Handle(rq));

        // The page comes back verbatim with the query's real total (Fetch would have thrown)…
        Assert.Contains("\"totalElements\":1234", json);
        Assert.Contains("From the DB", json);
        // …and the request's paging + sort reached the override.
        Assert.Equal(2, DbOrders.LastPageable!.Page);
        Assert.Equal(25, DbOrders.LastPageable.Size);
        Assert.Equal(new SortSpec("name", true), Assert.Single(DbOrders.LastPageable.Sort));
    }

    [Fact]
    public void The_sort_a_grid_header_sends_reaches_the_crud_fetch()
    {
        // the grid sends {fieldId, direction}; reading only "field" dropped every header sort
        var rq = new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(DbOrders).FullName,
            ComponentState = new()
            {
                ["sort"] = JsonSerializer.SerializeToElement(new[] { new { fieldId = "name", direction = "descending" } }),
            },
        };

        Handler().Handle(rq);

        Assert.Equal(new SortSpec("name", true), Assert.Single(DbOrders.LastPageable!.Sort));
    }

    [Fact]
    public void Remote_menu_emits_a_federated_entry()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(TestApp).FullName }));

        Assert.Contains("\"label\":\"Payments\"", json);
        Assert.Contains("\"remote\":true", json);
        Assert.Contains("\"baseUrl\":\"https://payments.example.com\"", json);
        Assert.Contains("\"explode\":true", json);
    }

    [Fact]
    public void Micro_frontend_component_mounts_a_remote_island()
    {
        var dto = ComponentMapper.Map(new Mateu.Uidl.MicroFrontend("https://billing.example.com", "/invoices"));
        var json = JsonSerializer.Serialize<ComponentDto>(dto, Json);

        Assert.Contains("\"type\":\"MicroFrontend\"", json);
        Assert.Contains("\"baseUrl\":\"https://billing.example.com\"", json);
        Assert.Contains("\"route\":\"/invoices\"", json);
        // not declared: null, as in Java — the renderer loads it with "" (a content load)
        Assert.Contains("\"consumedRoute\":null", json);
        var declared = JsonSerializer.Serialize<ComponentDto>(ComponentMapper.Map(
            new Mateu.Uidl.MicroFrontend("https://billing.example.com", "/invoices") { ConsumedRoute = "/billing" }), Json);
        Assert.Contains("\"consumedRoute\":\"/billing\"", declared);
    }

    [Fact]
    public void App_metadata_carries_the_sse_chat_url()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(TestApp).FullName }));
        Assert.Contains("\"sseUrl\":\"/ai/chat\"", json);
    }

    [Fact]
    public void Preexisting_lookup_and_searchable_values_resolve_their_labels()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "booking-form", ConsumedRoute = "booking-form" });

        var frag = Assert.Single(inc.Fragments);
        var json = JsonSerializer.Serialize(frag.Data, Json);
        // [Lookup] resolves via the view's ILookupLabelSupplier / options…
        Assert.Contains("\"supplier-label\":\"Acme Paint\"", json);
        // …[Searchable] asks its selector (HotelSelector implements nothing → falls to null? It
        // must implement ILookupLabelSupplier to resolve; Marina comes from its Selected source).
        Assert.Contains("\"hotel-label\":\"Marina\"", json);
    }

    [Fact]
    public void Permission_gates_hide_readonly_and_disable_without_identity()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "secured-form", ConsumedRoute = "secured-form" }));

        // No identity: [EyesOnly] hides, [ReadOnlyUnless] locks, [DisabledUnless] disables.
        Assert.DoesNotContain("internalNotes", json);
        Assert.Contains("\"label\":\"Discount\",\"stereotype\":\"regular\",\"treeLeavesOnly\":false,\"required\":false,\"readOnly\":true", json);
        Assert.Contains("\"fieldId\":\"approved\"", json);
        Assert.Contains("\"fieldName\":\"approved\",\"fieldAttribute\":\"disabled\"", json);
        Assert.Contains("\"actionId\":\"close\",\"type\":\"Button\",\"disabled\":true", json);
    }

    [Fact]
    public void Permission_gates_open_up_for_an_authorized_identity()
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(SimpleForm).Assembly), null,
            () => new Identity(Roles: ["staff", "manager"], Permissions: ["approve"]));
        var json = JsonSerializer.Serialize(
            handler.Handle(new RunActionRqDto { Route = "secured-form", ConsumedRoute = "secured-form" }), Json);

        Assert.Contains("internalNotes", json);
        Assert.DoesNotContain("\"fieldName\":\"approved\",\"fieldAttribute\":\"disabled\"", json);
        Assert.Contains("\"actionId\":\"close\",\"type\":\"Button\",\"disabled\":false", json);
    }

    [Fact]
    public void Audience_unset_shows_every_projection()
    {
        // No audience selected → no projection active → the full model renders.
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "audience-form", ConsumedRoute = "audience-form" }));

        Assert.Contains("bookingCode", json);
        Assert.Contains("internalNotes", json);
        Assert.Contains("welcomeMessage", json);
        Assert.Contains("\"actionId\":\"audit\"", json);
    }

    [Fact]
    public void Audience_projection_hides_unmatched_fields_and_buttons()
    {
        var cliente = Render(Handler().Handle(new RunActionRqDto
        {
            Route = "audience-form",
            ConsumedRoute = "audience-form",
            AppState = new() { ["audience"] = JsonSerializer.SerializeToElement("cliente") },
        }));
        Assert.Contains("bookingCode", cliente);
        Assert.DoesNotContain("internalNotes", cliente);
        Assert.Contains("welcomeMessage", cliente);
        Assert.DoesNotContain("\"actionId\":\"audit\"", cliente);

        var staff = Render(Handler().Handle(new RunActionRqDto
        {
            Route = "audience-form",
            ConsumedRoute = "audience-form",
            AppState = new() { ["audience"] = JsonSerializer.SerializeToElement("staff") },
        }));
        Assert.Contains("bookingCode", staff);
        Assert.Contains("internalNotes", staff);
        Assert.DoesNotContain("welcomeMessage", staff);
        Assert.Contains("\"actionId\":\"audit\"", staff);
    }

    [Fact]
    public void Blank_audience_counts_as_unset()
    {
        var json = Render(Handler().Handle(new RunActionRqDto
        {
            Route = "audience-form",
            ConsumedRoute = "audience-form",
            AppState = new() { ["audience"] = JsonSerializer.SerializeToElement("") },
        }));
        Assert.Contains("internalNotes", json);
        Assert.Contains("welcomeMessage", json);
    }

    [Fact]
    public void Inline_editing_grid_field_emits_editable_cells_and_rows_bind_back()
    {
        var renderJson = Render(Handler().Handle(new RunActionRqDto { Route = "editable-grid", ConsumedRoute = "editable-grid" }));
        // Cells edit in place, [ReadOnly] row columns stay display-only.
        Assert.Contains("\"id\":\"name\",\"label\":\"Name\",\"type\":\"GridColumn\",\"dataType\":\"string\",\"stereotype\":\"regular\",\"captionPath\":null,\"leadingPath\":null,\"editable\":true,\"editorType\":\"text\"", renderJson);
        Assert.Contains("\"id\":\"id\",\"label\":\"Id\",\"type\":\"GridColumn\",\"dataType\":\"string\",\"stereotype\":\"regular\",\"captionPath\":null,\"leadingPath\":null,\"editable\":false", renderJson);

        // The edited rows travel in the form state and bind back into List<EditableGuest>.
        var rq = new RunActionRqDto
        {
            ActionId = "save",
            Route = "editable-grid",
            ServerSideType = typeof(EditableGridForm).FullName,
            ComponentState = new()
            {
                ["guests"] = JsonSerializer.SerializeToElement(
                    new[] { new { id = "g1", name = "Alice B.", age = 35 } }),
            },
        };
        var msg = Assert.Single(Handler().Handle(rq).Messages);
        Assert.Equal("1 guests: Alice B./35", msg.Text);
    }

    [Fact]
    public void App_variant_follows_the_java_auto_decision_table()
    {
        // Flat leaf menu → TABS.
        var flat = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(TestApp).FullName }));
        Assert.Contains("\"variant\":\"TABS\"", flat);

        // Grouped menu (folders, ≤7 top-level) → MENU_ON_TOP, entries nested as submenus.
        var grouped = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(GroupedApp).FullName }));
        Assert.Contains("\"variant\":\"MENU_ON_TOP\"", grouped);
        Assert.Contains("\"label\":\"Catalog\"", grouped);
        Assert.Contains("\"label\":\"Prices\"", grouped);

        // An explicit [App(Variant = ...)] always wins.
        var explicitVariant = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(ExplicitVariantApp).FullName }));
        Assert.Contains("\"variant\":\"TILES\"", explicitVariant);
    }

    [Fact]
    public void Semantic_attribute_bundles_framework_configuration()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "invoice", ConsumedRoute = "invoice" }));

        // [ImporteTotal] behaves as if the property carried [Money] + [Label] directly
        // (editable money fields keep the numeric data type; the stereotype carries the intent).
        Assert.Contains("\"dataType\":\"number\",\"label\":\"Importe total\",\"stereotype\":\"money\"", json);
        Assert.Contains("\"label\":\"Importe total\"", json);
    }

    [Fact]
    public void Tree_selector_emits_the_tree_grid_layout_without_a_children_column()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "zone-selector", ConsumedRoute = "zone-selector" }));

        Assert.Contains("\"gridLayout\":\"tree\"", json);
        // The children list rides inside the rows, never as a column…
        Assert.DoesNotContain("\"id\":\"children\"", json);
        // …and the selector wiring is intact.
        Assert.Contains("\"id\":\"select\"", json);
        Assert.Contains("action-on-row-select", json);
    }

    [Fact]
    public void Tree_search_returns_hierarchical_rows_with_nested_children()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(ZoneSelector).FullName,
        };

        var json = Render(Handler().Handle(rq));

        // Two roots; the whole hierarchy rides in one payload as nested children arrays.
        Assert.Contains("\"totalElements\":2", json);
        Assert.Contains(
            "\"name\":\"Baleares\",\"children\":[{\"id\":\"mallorca\",\"name\":\"Mallorca\",\"children\":[]}]",
            json);
        Assert.Contains("\"id\":\"portugal\",\"name\":\"Portugal\",\"children\":[]", json);
    }

    [Fact]
    public void Searchable_field_renders_with_the_searchable_stereotype()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "reservation", ConsumedRoute = "reservation" }));
        Assert.Contains("\"stereotype\":\"searchable\"", json);
    }

    [Fact]
    public void Action_returned_confirmation_is_an_add_fragment_on_the_initiator()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            ActionId = "openConfirmation", Route = "overlays", ServerSideType = typeof(OverlayDemo).FullName, InitiatorComponentId = "comp-9",
        });

        var frag = Assert.Single(inc.Fragments);
        Assert.Equal("comp-9", frag.TargetComponentId);
        Assert.Equal("Add", frag.Action);
        Assert.Contains("\"type\":\"ConfirmDialog\"", Render(inc));
    }

    [Fact]
    public void Codesearch_opens_the_selector_listing_in_a_dialog()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "codesearch-hotel",
            Route = "reservation",
            ServerSideType = typeof(ReservationForm).FullName,
            InitiatorComponentId = "comp-3",
        };

        var inc = Handler().Handle(rq);

        var frag = Assert.Single(inc.Fragments);
        Assert.Equal("comp-3", frag.TargetComponentId);
        Assert.Equal("Add", frag.Action);
        var json = Render(inc);
        // A Dialog whose content is the selector's own server-side listing…
        Assert.Contains("\"type\":\"Dialog\"", json);
        Assert.Contains(typeof(HotelSelector).FullName!, json);
        // …with the Select action column, the host field id, and its own search wiring.
        Assert.Contains("\"id\":\"select\",\"label\":\"Select\",\"type\":\"GridColumn\",\"dataType\":\"action\"", json);
        Assert.Contains("\"_fieldId\":\"hotel\"", json);
        Assert.Contains("action-on-row-select", json);
        Assert.Contains("\"OnLoad\"", json);
    }

    [Fact]
    public void Selecting_a_row_writes_id_and_label_back_and_closes_the_dialog()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "action-on-row-select",
            ServerSideType = typeof(HotelSelector).FullName,
            ComponentState = new() { ["_fieldId"] = JsonSerializer.SerializeToElement("hotel") },
            Parameters = new()
            {
                ["_clickedRow"] = JsonSerializer.SerializeToElement(new { id = "h2", name = "Marina" }),
            },
        };

        var inc = Handler().Handle(rq);

        Assert.Equal(3, inc.Commands.Count);
        var json = Render(inc);
        Assert.Contains("\"eventName\":\"value-changed\"", json);
        Assert.Contains("\"fieldId\":\"hotel\",\"value\":\"h2\"", json);
        Assert.Contains("\"eventName\":\"data-changed\"", json);
        Assert.Contains("\"key\":\"hotel-label\",\"value\":\"Marina\"", json);
        Assert.Contains("\"eventName\":\"close-modal-requested\"", json);
    }

    [Fact]
    public void Declarative_listing_emits_typed_filter_widgets_and_read_only_columns()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "bookings-listing", ConsumedRoute = "bookings-listing" }));

        // Typed filters render range/multi widgets — the type is the developer's explicit ask…
        Assert.Contains("\"fieldId\":\"created\",\"dataType\":\"date\",\"label\":\"Created\",\"stereotype\":\"dateRange\"", json);
        Assert.Contains("\"fieldId\":\"total\",\"dataType\":\"number\",\"label\":\"Total\",\"stereotype\":\"numberRange\"", json);
        Assert.Contains("\"fieldId\":\"sources\",\"dataType\":\"string\",\"label\":\"Sources\",\"stereotype\":\"multiSelect\"", json);
        // …plain fields keep single-value widgets, and the listing is read-only.
        Assert.Contains("\"fieldId\":\"guest\",\"dataType\":\"string\",\"label\":\"Guest\",\"stereotype\":\"regular\"", json);
        Assert.Contains("\"canEdit\":false", json);
        Assert.Contains("\"id\":\"locator\"", json);
    }

    [Fact]
    public void Listing_search_assembles_typed_filters_from_flat_state_keys()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(BookingsListing).FullName,
            ComponentState = new()
            {
                ["searchText"] = JsonSerializer.SerializeToElement(""),
                ["created_from"] = JsonSerializer.SerializeToElement("2026-07-04"),
                ["created_to"] = JsonSerializer.SerializeToElement("2026-07-10"),
                ["sources"] = JsonSerializer.SerializeToElement(new[] { "Phone", "Agency" }),
            },
        };

        var inc = Handler().Handle(rq);
        var json = Render(inc);

        // Only Jones (Phone, 07-05) and Garcia (Agency, 07-09) fall in range AND source set.
        Assert.Contains("\"totalElements\":2", json);
        Assert.Contains("Jones", json);
        Assert.Contains("Garcia", json);
        Assert.DoesNotContain("Smith", json);
        Assert.DoesNotContain("Brown", json);
    }

    [Fact]
    public void Listing_search_assembles_number_ranges_and_comma_joined_sets()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(BookingsListing).FullName,
            ComponentState = new()
            {
                ["total_from"] = JsonSerializer.SerializeToElement("200"),
                // Comma-joined after a URL restore; a stale constant is dropped, not fatal.
                ["sources"] = JsonSerializer.SerializeToElement("Web,Gone"),
            },
        };

        var json = Render(Handler().Handle(rq));

        Assert.Contains("\"totalElements\":2", json);
        Assert.Contains("Smith", json);
        Assert.Contains("Brown", json);
        Assert.DoesNotContain("Garcia", json);
    }

    [Fact]
    public void Folded_layout_puts_the_section_cards_in_one_horizontal_row()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "folded", ConsumedRoute = "folded" }));

        Assert.Contains("\"type\":\"HorizontalLayout\"", json);
        Assert.Contains("One", json);
        Assert.Contains("Two", json);
        // W-V-REFLOW-2: the row wraps and each column has a floor, so a phone stacks the sections.
        Assert.Contains("\"wrap\":true", json);
        Assert.Contains("min-width: min(20rem, 100%);", json);
    }

    [Fact]
    public void A_section_with_no_zone_is_a_full_width_band_around_the_zoned_row()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "zoned-bands", ConsumedRoute = "zoned-bands" }));

        // Only the zoned sections share the row: no leftover column for the bands…
        var tracks = System.Text.RegularExpressions.Regex.Matches(json, "\"gridTemplateColumns\":\"([^\"]*)\"");
        Assert.Single(tracks);
        Assert.Equal("62% 1fr", tracks[0].Groups[1].Value);
        // …and the bands stack around it in declaration order (mirrors Java's renderZones).
        var contact = json.IndexOf("\"Contact\"", StringComparison.Ordinal);
        var grid = json.IndexOf("\"ResponsiveGrid\"", StringComparison.Ordinal);
        var account = json.IndexOf("\"Account\"", StringComparison.Ordinal);
        var customer = json.IndexOf("\"Customer\"", StringComparison.Ordinal);
        var notes = json.IndexOf("\"Notes\"", StringComparison.Ordinal);
        Assert.True(contact >= 0 && contact < grid && grid < account && account < customer && customer < notes);
    }

    [Fact]
    public void Zones_lay_sections_out_as_side_by_side_columns()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "zoned", ConsumedRoute = "zoned" }));

        // Consolidated onto the one responsive grid (coherence-plan #9): a grid of columns…
        Assert.Contains("\"type\":\"ResponsiveGrid\"", json);
        Assert.Contains("width: 100%; align-items: start;", json);
        // …one grid track per declared zone — the unzoned "Loose" section is a full-width band
        // below the row, not a third column (Java's renderZones)…
        var tracks = System.Text.RegularExpressions.Regex.Matches(json, "\"gridTemplateColumns\":\"([^\"]*)\"");
        Assert.Single(tracks);
        Assert.Equal(2, tracks[0].Groups[1].Value.Split(' ').Length);
        // …and it stacks to one column on narrow containers…
        Assert.Contains("\"stackBelow\":\"40rem\"", json);
        // …and every section card survives.
        Assert.Contains("Main", json);
        Assert.Contains("Side", json);
        Assert.Contains("Loose", json);
    }

    [Fact]
    public void Percentage_zones_that_fill_the_row_share_what_the_gap_leaves()
    {
        // 62% + 38% + the column gap overflowed the page: as fr tracks they keep the ratio and fit.
        Assert.Equal(new[] { "62fr", "38fr" }, Mateu.Core.ReflectionMapper.ProportionalZoneTracks(["62%", "38%"]));
        Assert.Equal(new[] { "33.3fr", "33.3fr", "33.4fr" },
            Mateu.Core.ReflectionMapper.ProportionalZoneTracks(["33.3%", "33.3%", "33.4%"]));
        // any other track keeps the row as declared
        Assert.Equal(new[] { "64%", "36%", "1fr" }, Mateu.Core.ReflectionMapper.ProportionalZoneTracks(["64%", "36%", "1fr"]));
        Assert.Equal(new[] { "20rem", "1fr" }, Mateu.Core.ReflectionMapper.ProportionalZoneTracks(["20rem", "1fr"]));
    }

    [Fact]
    public void List_of_rows_property_renders_as_a_grid_form_field()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "checkin", ConsumedRoute = "checkin" }));

        Assert.Contains("\"dataType\":\"array\"", json);
        Assert.Contains("\"stereotype\":\"grid\"", json);
        Assert.Contains("\"itemIdPath\":\"_rowNumber\"", json);
        // Columns come from the row type, initial rows ride as camelCase dicts…
        Assert.Contains("\"id\":\"name\",\"label\":\"Name\"", json);
        Assert.Contains("\"id\":\"age\",\"label\":\"Age\"", json);
        Assert.Contains("Alice", json);
        // …and [OnRowSelected] wires the click + shortcut and advertises the action.
        Assert.Contains("\"onItemSelectionActionId\":\"onGuestSelected\"", json);
        Assert.Contains("\"rowSelectionShortcut\":\"ctrl\\u002Bshift\"", json);
        Assert.Contains("\"id\":\"onGuestSelected\"", json);
    }

    [Fact]
    public void Row_click_injects_the_clicked_row_into_the_method()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "onGuestSelected",
            Route = "checkin",
            ServerSideType = typeof(CheckInForm).FullName,
            Parameters = new()
            {
                ["_clickedRow"] = JsonSerializer.SerializeToElement(new { name = "Bob", age = 29 }),
            },
        };

        var inc = Handler().Handle(rq);

        var msg = Assert.Single(inc.Messages);
        Assert.Equal("Selected Bob", msg.Text);
        Assert.Equal("Bob/29", CheckInForm.LastSelected);
    }

    [Fact]
    public void Row_click_sent_as_loose_parameters_is_the_clicked_row_too()
    {
        // What the renderers send when a row is OPENED: the row's values as the action's own
        // parameters, not under _clickedRow (mirrors Java's HttpRequest.getClickedRow).
        var rq = new RunActionRqDto
        {
            ActionId = "onGuestSelected",
            Route = "checkin",
            ServerSideType = typeof(CheckInForm).FullName,
            Parameters = new()
            {
                ["name"] = JsonSerializer.SerializeToElement("Ann"),
                ["age"] = JsonSerializer.SerializeToElement(41),
                ["_internal"] = JsonSerializer.SerializeToElement("x"),
            },
        };

        var inc = Handler().Handle(rq);

        Assert.Equal("Selected Ann", Assert.Single(inc.Messages).Text);
        Assert.Equal("Ann/41", CheckInForm.LastSelected);
    }

    [Fact]
    public void Hidden_disabled_and_supplier_rules_ride_on_the_server_side_component()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "ruled", ConsumedRoute = "ruled" }));

        // [Hidden(expr)] → a hidden rule with the client-side expression…
        Assert.Contains("\"fieldName\":\"specialCode\",\"fieldAttribute\":\"hidden\",\"value\":null,\"expression\":\"!state.special\"", json);
        // …[Disabled] → an unconditional disabled rule…
        Assert.Contains("\"fieldName\":\"locked\",\"fieldAttribute\":\"disabled\",\"value\":null,\"expression\":\"true\"", json);
        // …and IRuleSupplier contributes programmatic rules (the apostrophes JSON-escape to ').
        Assert.Contains("state.locked == \\u0027frozen\\u0027", json);
        Assert.Contains("\"action\":\"SetDataValue\"", json);
        Assert.Contains("\"result\":\"Continue\"", json);
    }

    [Fact]
    public void Toc_marks_the_page_for_a_sticky_sections_index()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "long-doc", ConsumedRoute = "long-doc" }));
        Assert.Contains("\"toc\":true", json);
    }

    [Fact]
    public void Hero_search_renders_a_hero_over_a_cards_listing_and_does_not_preload()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "hotel-search", ConsumedRoute = "hotel-search" });
        var json = Render(inc);

        Assert.Contains("\"type\":\"HeroSection\"", json);
        Assert.Contains("\"title\":\"Find your stay\"", json);
        Assert.Contains("\"crudlType\":\"cards\"", json);
        // Starts empty: no OnLoad→search trigger (the user searches).
        Assert.DoesNotContain("\"OnLoad\"", json);
    }

    [Fact]
    public void Smart_search_page_renders_the_subtitle_over_a_read_only_listing_and_starts_empty()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "asset-search", ConsumedRoute = "asset-search" }));

        // The intro line rides over the crud as a Text component under the page title…
        Assert.Contains("\"type\":\"Text\"", json);
        Assert.Contains("\"id\":\"page-subtitle\"", json);
        Assert.Contains("Find assets by kind, purchase date or name", json);
        // …the listing columns come from the row type and stay read-only…
        Assert.Contains("\"id\":\"code\"", json);
        Assert.Contains("\"id\":\"name\"", json);
        Assert.Contains("\"canEdit\":false", json);
        // …and the page starts EMPTY: no OnLoad→search trigger (the user searches).
        Assert.DoesNotContain("\"OnLoad\"", json);
    }

    [Fact]
    public void Smart_search_page_emits_typed_filter_widgets()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "asset-search", ConsumedRoute = "asset-search" }));

        // Typed filters render range/multi widgets — the type is the developer's explicit ask…
        Assert.Contains("\"fieldId\":\"purchased\",\"dataType\":\"date\",\"label\":\"Purchased\",\"stereotype\":\"dateRange\"", json);
        Assert.Contains("\"fieldId\":\"kinds\",\"dataType\":\"string\",\"label\":\"Kinds\",\"stereotype\":\"multiSelect\"", json);
        // …plain fields keep single-value widgets.
        Assert.Contains("\"fieldId\":\"name\",\"dataType\":\"string\",\"label\":\"Name\",\"stereotype\":\"regular\"", json);
    }

    [Fact]
    public void Smart_search_page_search_assembles_typed_filters_and_returns_rows()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(AssetSearch).FullName,
            ComponentState = new()
            {
                ["searchText"] = JsonSerializer.SerializeToElement(""),
                ["purchased_from"] = JsonSerializer.SerializeToElement("2025-04-01"),
                ["kinds"] = JsonSerializer.SerializeToElement(new[] { "Vehicle" }),
            },
        };

        var json = Render(Handler().Handle(rq));

        // Only the Truck (Vehicle, 07-01) is a Vehicle purchased from April on.
        Assert.Contains("\"totalElements\":1", json);
        Assert.Contains("Truck", json);
        Assert.DoesNotContain("Lathe", json);
        Assert.DoesNotContain("Drill", json);
        Assert.DoesNotContain("Van", json);
    }

    [Fact]
    public void Page_width_travels_on_the_envelope_and_the_page_metadata_from_the_attribute()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "full-form", ConsumedRoute = "full-form" }));

        // Both the ServerSide envelope and the Page metadata carry the width (Java parity:
        // ServerSideComponentDto.pageWidth + PageDto.pageWidth) — hence two occurrences.
        Assert.Equal(2, json.Split("\"pageWidth\":\"fullWidth\"").Length - 1);
    }

    [Fact]
    public void Unannotated_view_leaves_the_page_width_null_so_the_renderer_infers()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "plain-form", ConsumedRoute = "plain-form" }));

        Assert.Contains("\"pageWidth\":null", json);
        Assert.DoesNotContain("\"pageWidth\":\"", json);
    }

    [Fact]
    public void Foldout_declares_edge_to_edge_through_the_supplier_hook()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "edge-fold", ConsumedRoute = "edge-fold" }));

        Assert.Contains("\"pageWidth\":\"edgeToEdge\"", json);
    }

    [Fact]
    public void The_page_width_attribute_wins_over_the_archetype_hook()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "fixed-fold", ConsumedRoute = "fixed-fold" }));

        Assert.Contains("\"pageWidth\":\"fixed\"", json);
        Assert.DoesNotContain("\"pageWidth\":\"edgeToEdge\"", json);
    }

    [Fact]
    public void Action_returned_drawer_is_an_add_fragment_on_the_initiator()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "openPanel",
            Route = "overlays",
            ServerSideType = typeof(OverlayDemo).FullName,
            InitiatorComponentId = "comp-9",
        };

        var inc = Handler().Handle(rq);

        var frag = Assert.Single(inc.Fragments);
        Assert.Equal("comp-9", frag.TargetComponentId);
        Assert.Equal("Add", frag.Action);
        var json = Render(inc);
        Assert.Contains("\"type\":\"Drawer\"", json);
        Assert.Contains("\"headerTitle\":\"Edit contact\"", json);
        Assert.Contains("\"position\":\"end\"", json);
        Assert.Contains("drawer body", json);
    }

    [Fact]
    public void General_drawer_carries_subtitle_size_maximizable_and_peer_nav()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "openGeneralDrawer",
            Route = "overlays",
            ServerSideType = typeof(OverlayDemo).FullName,
            InitiatorComponentId = "comp-9",
        };

        var inc = Handler().Handle(rq);

        var drawer = (DrawerMetadataDto)((ClientSideComponentDto)inc.Fragments.Single().Component!).Metadata;
        Assert.Equal("Employee #100", drawer.Subtitle);
        Assert.Equal("l", drawer.Size);
        Assert.True(drawer.Maximizable);
        Assert.NotNull(drawer.PeerNav);
        Assert.Null(drawer.PeerNav!.PrevRoute);
        Assert.Equal("/staff/2", drawer.PeerNav.NextRoute);
    }

    [Fact]
    public void Bottom_drawer_carries_the_bottom_position_and_collapsible_flag()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "openBottomDrawer",
            Route = "overlays",
            ServerSideType = typeof(OverlayDemo).FullName,
            InitiatorComponentId = "comp-9",
        };

        var drawer = (DrawerMetadataDto)((ClientSideComponentDto)Handler().Handle(rq).Fragments.Single().Component!).Metadata;
        Assert.Equal("bottom", drawer.Position);
        Assert.True(drawer.Collapsible);
    }

    [Fact]
    public void Layout_drawer_carries_the_layout_push_flag()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "openLayoutDrawer",
            Route = "overlays",
            ServerSideType = typeof(OverlayDemo).FullName,
            InitiatorComponentId = "comp-9",
        };

        var drawer = (DrawerMetadataDto)((ClientSideComponentDto)Handler().Handle(rq).Fragments.Single().Component!).Metadata;
        Assert.True(drawer.Layout);
    }

    [Fact]
    public void Action_returned_dialog_is_an_add_fragment_too()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "openDialog",
            Route = "overlays",
            ServerSideType = typeof(OverlayDemo).FullName,
        };

        var inc = Handler().Handle(rq);

        var frag = Assert.Single(inc.Fragments);
        Assert.Equal("Add", frag.Action);
        var json = Render(inc);
        Assert.Contains("\"type\":\"Dialog\"", json);
        Assert.Contains("\"closeButtonOnHeader\":true", json);
        Assert.Contains("dialog body", json);
    }

    [Fact]
    public void Close_modal_command_carries_the_named_event_and_detail()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "saveAndClose",
            Route = "overlays",
            ServerSideType = typeof(OverlayDemo).FullName,
        };

        var inc = Handler().Handle(rq);

        var cmd = Assert.Single(inc.Commands);
        Assert.Equal("CloseModal", cmd.Type);
        var json = Render(inc);
        Assert.Contains("\"eventName\":\"contact-saved\"", json);
        Assert.Contains("\"id\":7", json);
    }

    [Fact]
    public void Lookup_field_renders_a_remote_combobox_on_the_wire()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "order", ConsumedRoute = "order" });
        var json = Render(inc);

        Assert.Contains("\"stereotype\":\"combobox\"", json);
        Assert.Contains("\"remoteCoordinates\":{\"action\":\"search-supplier\"", json);
    }

    [Fact]
    public void RestOptions_field_is_a_select_carrying_the_endpoint_descriptor()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "rest-opts", ConsumedRoute = "rest-opts" });
        var json = Render(inc);

        Assert.Contains("\"stereotype\":\"select\"", json);
        Assert.Contains("\"optionsSource\":{", json);
        Assert.Contains("\"url\":\"https://api.example.com/countries\"", json);
        Assert.Contains("\"itemsPath\":\"data.countries\"", json);
        Assert.Contains("\"valuePath\":\"code\"", json);
        Assert.Contains("\"labelPath\":\"name.common\"", json);
        Assert.Contains("\"Authorization\":\"Bearer x\"", json); // header parsed from "Name: Value"
    }

    [Fact]
    public void RestListing_carries_the_endpoint_descriptor_and_columns_from_the_row_type()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "rest-list", ConsumedRoute = "rest-list" });
        var json = Render(inc);

        Assert.Contains("\"rowsSource\":{", json);
        Assert.Contains("\"url\":\"https://api.example.com/countries?q=${state.searchText}\"", json);
        Assert.Contains("\"itemsPath\":\"data.countries\"", json);
        Assert.Contains("\"Authorization\":\"Bearer x\"", json);
        Assert.DoesNotContain("\"type\":\"OnLoad\"", json); // a first search would replace the rows of the source
        // columns come from the Row type (the frontend keys each JSON item by column id)
        Assert.Contains("\"id\":\"code\"", json);
        Assert.Contains("\"id\":\"population\"", json);
    }

    [Fact]
    public void RestAction_button_advertises_the_endpoint_descriptor_on_its_action()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "rest-action", ConsumedRoute = "rest-action" });
        var json = Render(inc);

        Assert.Contains("\"restAction\":{", json);
        Assert.Contains("\"successMessage\":\"Address found\"", json);
        Assert.Contains("\"resultPath\":\"address\"", json);
        Assert.Contains("\"url\":\"https://api.example.com/zip/${state.zip}\"", json);
        Assert.Contains("\"Authorization\":\"Bearer x\"", json);
    }

    [Fact]
    public void RestData_advertises_an_onload_action_carrying_the_endpoint_descriptor()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "rest-data", ConsumedRoute = "rest-data" });
        var json = Render(inc);

        Assert.Contains("\"id\":\"__restdata__\"", json);
        Assert.Contains("\"restAction\":{", json);
        Assert.Contains("\"resultPath\":\"profile\"", json);
        Assert.Contains("\"url\":\"https://api.example.com/me?token=${state.token}\"", json);
        // an OnLoad trigger fires it on entry
        Assert.Contains("\"type\":\"OnLoad\",\"actionId\":\"__restdata__\"", json);
    }

    [Fact]
    public void Proxy_flag_travels_on_the_options_source_and_the_view_advertises_restfetch()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "rest-proxy", ConsumedRoute = "rest-proxy" }));

        // proxy=true on the proxied field's source; the ${secret.X} template rides on the wire...
        Assert.Contains("\"url\":\"https://api.example.com/x?t=${secret.TOKEN}\",\"method\":\"GET\"", json);
        Assert.Contains("\"proxy\":true", json);
        Assert.Contains("\"proxy\":false", json); // ...and the plain field stays direct
        // a proxy source makes the view advertise the reserved __restfetch__ action
        Assert.Contains("\"id\":\"__restfetch__\"", json);
    }

    [Fact]
    public void Direct_only_view_does_not_advertise_restfetch()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { Route = "rest-direct", ConsumedRoute = "rest-direct" }));
        Assert.DoesNotContain("__restfetch__", json);
    }

    [Fact]
    public void Lookup_search_filters_and_pages_the_suppliers_options()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "search-supplier",
            Route = "order",
            ServerSideType = typeof(OrderForm).FullName,
            InitiatorComponentId = "comp-1",
            Parameters = new()
            {
                ["searchText"] = JsonSerializer.SerializeToElement("acme"),
                ["page"] = JsonSerializer.SerializeToElement(0),
                ["size"] = JsonSerializer.SerializeToElement(10),
            },
        };

        var inc = Handler().Handle(rq);

        var frag = Assert.Single(inc.Fragments);
        Assert.Equal("comp-1", frag.TargetComponentId);
        var json = Render(inc);
        Assert.Contains("\"totalElements\":2", json);
        Assert.Contains("Acme Tools", json);
        Assert.Contains("Acme Paint", json);
        Assert.DoesNotContain("Bolts Inc", json);
    }

    [Fact]
    public void Inline_editing_marks_data_columns_editable_and_advertises_update_row()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "stock", ConsumedRoute = "stock" });
        var json = Render(inc);

        // Data columns edit in place with the widget matching their type…
        Assert.Contains("\"id\":\"name\",\"label\":\"Name\",\"type\":\"GridColumn\",\"dataType\":\"string\",\"stereotype\":\"regular\",\"captionPath\":null,\"leadingPath\":null,\"editable\":true,\"editorType\":\"text\"", json);
        Assert.Contains("\"editorType\":\"integer\"", json);
        Assert.Contains("\"editorType\":\"boolean\"", json);
        Assert.Contains("\"editorType\":\"select\"", json);
        // …enum editors carry their constants as options…
        Assert.Contains("\"editorOptions\":[{\"value\":\"Ok\"", json);
        // …the technical id is not a column at all (the row opens by click: W-V-TABLE-ID)…
        Assert.DoesNotContain("\"id\":\"id\",\"label\":\"Id\"", json);
        // …and the crud advertises the update-row action.
        Assert.Contains("update-row", json);
    }

    [Fact]
    public void List_toolbar_button_emits_toolbar_button_and_selection_flagged_action()
    {
        var inc = Handler().Handle(new RunActionRqDto { Route = "stock", ConsumedRoute = "stock" });
        var json = Render(inc);

        // The bulk method rides on the listing toolbar (label from [Label] or humanized name)…
        Assert.Contains("\"label\":\"Deactivate\",\"actionId\":\"action-on-row-deactivate\"", json);
        Assert.Contains("\"label\":\"Restock everything\",\"actionId\":\"action-on-row-restockAll\"", json);
        // …and its action advertises the confirmation/selection flags the frontend enforces
        // (same field names as Java's ActionDto).
        // The trailing transport knobs (timeoutMillis/idempotent) carry their safe defaults: the
        // client's own timeout applies and nothing is ever re-sent without the user asking.
        Assert.Contains(
            "{\"id\":\"action-on-row-deactivate\",\"validationRequired\":false,"
            + "\"confirmationRequired\":false,\"rowsSelectedRequired\":true,\"bubble\":false,"
            + "\"timeoutMillis\":0,\"shortcut\":null,\"idempotent\":false,\"sse\":false,\"restAction\":null}", json);
        Assert.Contains(
            "{\"id\":\"action-on-row-restockAll\",\"validationRequired\":false,"
            + "\"confirmationRequired\":true,\"rowsSelectedRequired\":false,\"bubble\":false,"
            + "\"timeoutMillis\":0,\"shortcut\":null,\"idempotent\":false,\"sse\":false,\"restAction\":null}", json);
        // The BUTTON carries the selection guard too, so the renderer can disable it while nothing
        // is selected without looking the advertised action up by id (Java's
        // ButtonDto.rowsSelectedRequired); a button that is not gated omits it.
        Assert.Matches("\"actionId\":\"action-on-row-deactivate\"[^{}]*\"rowsSelectedRequired\":true", json);
        Assert.DoesNotMatch("\"actionId\":\"action-on-row-restockAll\"[^{}]*\"rowsSelectedRequired\"", json);
    }

    [Fact]
    public void List_toolbar_button_dispatch_receives_typed_selected_rows_and_researches()
    {
        StockCrud.Store.Clear();
        StockCrud.Store["s1"] = new StockItem { Id = "s1", Name = "Bolts", Units = 12, Active = true, Status = StockStatus.Ok };
        StockCrud.Store["s2"] = new StockItem { Id = "s2", Name = "Nuts", Units = 5, Active = true, Status = StockStatus.Low };

        var inc = Handler().Handle(new RunActionRqDto
        {
            ActionId = "action-on-row-deactivate",
            ServerSideType = typeof(StockCrud).FullName,
            ComponentState = new()
            {
                ["crud_selected_items"] = JsonSerializer.SerializeToElement(new[]
                {
                    new { id = "s1", name = "Bolts", units = 12, active = true, status = "Ok" },
                }),
            },
        });

        // The selected rows reached the method TYPED — only s1 was deactivated.
        Assert.False(StockCrud.Store["s1"].Active);
        Assert.True(StockCrud.Store["s2"].Active);
        // A void method re-runs the search so the listing reflects the changes.
        var frag = Assert.Single(inc.Fragments);
        Assert.Null(frag.Component);
        Assert.Contains("\"totalElements\":2", Render(inc));
    }

    [Fact]
    public void List_toolbar_button_answering_a_message_shows_it_and_researches()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            ActionId = "action-on-row-restockAll",
            ServerSideType = typeof(StockCrud).FullName,
        });

        Assert.Equal("Restocked", Assert.Single(inc.Messages).Text);
        // the rows changed all the same: the listing is searched again (it used to stay stale)
        Assert.Contains("\"totalElements\":", Render(inc));
    }

    [Fact]
    public void Update_row_rebuilds_the_entity_and_saves_it()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "update-row",
            ServerSideType = typeof(StockCrud).FullName,
            Parameters = new()
            {
                ["_editedRow"] = JsonSerializer.SerializeToElement(
                    new { id = "s1", name = "Bolts XL", units = 20, active = false, status = "Low" }),
            },
        };

        var inc = Handler().Handle(rq);

        var msg = Assert.Single(inc.Messages);
        Assert.Equal("success", msg.Variant);
        var saved = StockCrud.Store["s1"];
        Assert.Equal("Bolts XL", saved.Name);
        Assert.Equal(20, saved.Units);
        Assert.False(saved.Active);
        Assert.Equal(StockStatus.Low, saved.Status);
    }

    [Fact]
    public void Crud_search_returns_rows_as_data_only_fragment()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(Things).FullName,
            ComponentState = new() { ["searchText"] = JsonSerializer.SerializeToElement("") },
        };

        var inc = Handler().Handle(rq);

        var frag = Assert.Single(inc.Fragments);
        // The data fragment goes back to the component that initiated the search: none named, an
        // empty target (the initiator echoed, as Java does — never a "ux_main" only the web knows).
        Assert.Equal("", frag.TargetComponentId);
        Assert.Null(frag.Component);
        Assert.Equal("crud1", Assert.Single(Handler().Handle(rq with { InitiatorComponentId = "crud1" }).Fragments).TargetComponentId);
        var json = Render(inc);
        Assert.Contains("\"totalElements\":2", json);
        Assert.Contains("Alpha", json);
        Assert.Contains("Beta", json);
    }

    /// <summary>Redwood paints a fragment aimed at "ux_main" nowhere (it is no surface it knows): a
    /// load with no initiator — what every renderer sends for the page — answers an EMPTY target,
    /// fragments and commands alike, and a placeholder command built in code follows the initiator.</summary>
    [Fact]
    public void An_answer_echoes_the_initiator_like_java()
    {
        var load = Handler().Handle(new RunActionRqDto { ActionId = "", ServerSideType = typeof(Things).FullName });
        Assert.NotEmpty(load.Fragments);
        Assert.All(load.Fragments, f => Assert.Equal("", f.TargetComponentId));
        Assert.All(load.Commands, c => Assert.True(string.IsNullOrEmpty(c.TargetComponentId)));
        var placeholder = UIIncrementDto.Of(
            commands: [UICommandDto.CloseModal()],
            fragments: [new UIFragmentDto("ux_main", null, null, null, "Replace", null)]);
        foreach (var (initiator, expected) in new (string?, string)[] { (null, ""), ("", ""), ("c-1", "c-1"), ("ux_main", "ux_main") })
        {
            var aimed = SyncHandler.AimedAtTheInitiator(placeholder, initiator);
            Assert.Equal(expected, Assert.Single(aimed.Fragments).TargetComponentId);
            Assert.Equal(expected, Assert.Single(aimed.Commands).TargetComponentId);
        }
    }

    [Fact]
    public void Crud_search_sorts_and_paginates()
    {
        var rq = new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(Things).FullName,
            ComponentState = new()
            {
                ["searchText"] = JsonSerializer.SerializeToElement(""),
                ["sort"] = JsonSerializer.SerializeToElement(new[] { new { field = "name", direction = "descending" } }),
                ["page"] = JsonSerializer.SerializeToElement(0),
                ["size"] = JsonSerializer.SerializeToElement(1),
            },
        };

        var inc = Handler().Handle(rq);
        var json = Render(inc);
        // total is the full dataset (2), the page carries one row, and descending sort puts Beta first
        Assert.Contains("\"totalElements\":2", json);
        Assert.Contains("\"pageSize\":1", json);
        Assert.Contains("Beta", json);
        Assert.DoesNotContain("Alpha", json);
    }

    [Fact]
    public void Crud_view_renders_prefilled_readonly_form_with_view_toolbar()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            Route = "/things/1",
            ServerSideType = typeof(Things).FullName,
        });
        var json = Render(inc);

        Assert.Contains("\"actionId\":\"cancel-view\"", json);
        Assert.Contains("\"actionId\":\"edit\"", json);
        // The entity value rides in the component initialData / fragment state (Java parity), not a
        // per-field initialValue.
        Assert.Contains("\"Alpha\"", json); // prefilled from Get("1")
        Assert.Contains("\"readOnly\":true", json);
    }

    [Fact]
    public void Crud_create_navigates_back_to_list_with_saved_message()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            Route = "/things/new",
            ActionId = "create",
            ServerSideType = typeof(Things).FullName,
            ComponentState = new() { ["name"] = JsonSerializer.SerializeToElement("Gamma") },
        });

        // MarkAsClean first: leaving a saved form must not ask "unsaved changes?"
        Assert.Equal(["MarkAsClean", "NavigateTo"], inc.Commands.Select(c => c.Type));
        var nav = inc.Commands[1];
        Assert.Equal("/things", nav.Data);
        var saved = Assert.Single(inc.Messages);
        Assert.Equal("Saved", saved.Text);
        // the create flow offers the next record: "Add another" rides the confirmation toast
        Assert.Equal("Add another", saved.UndoLabel);
        Assert.Equal("new", saved.UndoActionId);
    }

    [Fact]
    public void The_view_of_an_existing_record_offers_edit_but_not_add_another()
    {
        var json = Render(Handler().Handle(new RunActionRqDto
        {
            Route = "/things/1", ActionId = "", ServerSideType = typeof(Things).FullName,
        }));
        Assert.Contains("\"actionId\":\"edit\"", json);
        Assert.DoesNotContain("Add another", json);
    }

    [Fact]
    public void Crud_create_with_missing_required_field_returns_validation_error()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            Route = "/things/new",
            ActionId = "create",
            ServerSideType = typeof(Things).FullName,
            ComponentState = new(), // Name missing
        });

        Assert.Empty(inc.Commands);
        var msg = Assert.Single(inc.Messages);
        Assert.Equal("error", msg.Variant);
        Assert.Contains("Name", msg.Text);
    }

    [Fact]
    public void Translator_translates_titles_and_labels()
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(SimpleForm).Assembly), new UpperTranslator());
        var json = Render(handler.Handle(new RunActionRqDto { Route = "" }));

        Assert.Contains("SIMPLE FORM", json); // title translated
        Assert.Contains("\"label\":\"NAME\"", json); // field label translated
    }

    [Fact]
    public void Page_decorations_subtitle_and_banner_are_emitted()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(Decorated).FullName }));

        Assert.Contains("\"subtitle\":\"a subtitle\"", json);
        Assert.Contains("\"theme\":\"WARNING\"", json);
        Assert.Contains("\"title\":\"Careful\"", json);
        Assert.Contains("be careful", json);
    }

    [Fact]
    public void Events_emit_name_and_subscription_trigger()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(Decorated).FullName }));

        Assert.Contains("\"emitsName\":\"ev-out\"", json);
        Assert.Contains("\"type\":\"OnCustomEvent\"", json);
        Assert.Contains("\"eventName\":\"ev-in\"", json);
        Assert.Contains("\"actionId\":\"act\"", json);
    }

    [Fact]
    public void A_subscription_naming_a_plain_method_is_advertised()
    {
        // the web client only sends what the component advertises: unadvertised, the subscription
        // fired, bubbled out unclaimed and was lost (the actions walkthrough, 2026-10-12)
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(PlainSubscriber).FullName }));
        Assert.Contains("\"id\":\"onPing\"", json);
    }

    [Fact]
    public void Wizard_renders_steps_and_completes_on_finish()
    {
        var step1 = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(Wiz).FullName }));
        Assert.Contains("\"type\":\"ProgressBar\"", step1);
        Assert.Contains("\"actionId\":\"next\"", step1);

        var finish = Handler().Handle(new RunActionRqDto
        {
            ActionId = "next",
            ServerSideType = typeof(Wiz).FullName,
            ComponentState = new() { ["__step"] = JsonSerializer.SerializeToElement(2) },
        });
        Assert.Equal("done", Assert.Single(finish.Messages).Text);
    }

    [Fact]
    public void Tabs_stereotypes_kpis_fabs_shortcuts_and_page_flags_are_emitted()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(Featured).FullName }));

        // Tabs: a TabLayout with one Tab per [Tab] name.
        Assert.Contains("\"type\":\"TabLayout\"", json);
        Assert.Contains("\"type\":\"Tab\"", json);
        Assert.Contains("\"label\":\"One\"", json);
        Assert.Contains("\"label\":\"Two\"", json);

        // Field stereotypes. Editable [Money] fields keep the numeric data type — the money
        // STEREOTYPE carries the formatting intent (the money editor takes a plain number).
        Assert.Contains("\"stereotype\":\"password\"", json);
        Assert.Contains("\"stereotype\":\"textarea\"", json);
        Assert.Contains("\"multiline\":true", json);
        Assert.Contains("\"stereotype\":\"money\"", json);
        Assert.Contains("\"stereotype\":\"plainText\"", json);

        // KPIs and FABs. (The KPI value rides under "text" with a "KPIDto" discriminator, Java parity.)
        Assert.Contains("\"title\":\"Tickets\"", json);
        Assert.Contains("\"text\":\"42\"", json);
        Assert.Contains("\"icon\":\"plus\"", json);
        Assert.Contains("\"actionId\":\"add\"", json);

        // Button shortcut + page-level flags. (The '+' serializes as the + escape.)
        Assert.Contains("\"shortcut\":\"ctrl", json);
        Assert.Contains("\"confirmOnNavigationIfDirty\":true", json);
        Assert.Contains("--mateu-compact:1", json);
    }

    [Fact]
    public void LinkTo_travels_verbatim_for_client_side_interpolation_and_absent_links_are_null()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(LinkedForm).FullName }));

        // The annotation's href/title travel as RAW ${...} templates (interpolated client-side);
        // unset attribute members travel as "" — exactly like the Java @LinkTo defaults.
        Assert.Contains("\"link\":{\"href\":\"/customers/${state.customerId}\",\"icon\":\"\",\"title\":\"\",\"target\":\"\"}", json);
        Assert.Contains("\"link\":{\"href\":\"https://mateu.io\",\"icon\":\"vaadin:external-link\",\"title\":\"Abrir ${state.customerName}\",\"target\":\"_blank\"}", json);

        // Fields without [LinkTo] carry "link":null (Mateu's JSON keeps nulls, like the Java wire).
        Assert.Contains("\"link\":null", json);
    }

    [Fact]
    public void LinkSupplier_wins_over_the_attribute_and_null_falls_back_to_it()
    {
        var json = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(SuppliedLinkForm).FullName }));

        // The supplier's link (members it leaves unset serialize as null, like Java's builder).
        Assert.Contains("\"link\":{\"href\":\"/orders/${state.orderId}\",\"icon\":\"vaadin:cart\",\"title\":null,\"target\":null}", json);

        // The supplier returned null for CustomerId → the [LinkTo] attribute applies.
        Assert.Contains("\"link\":{\"href\":\"/annotated/${state.customerId}\",\"icon\":\"\",\"title\":\"\",\"target\":\"\"}", json);
    }

    [Fact]
    public void Fab_action_is_advertised_so_the_browser_sends_it()
    {
        // the web client only SENDS an advertised action: an unadvertised page FAB was a dead click
        var inc = Handler().Handle(new RunActionRqDto { ServerSideType = typeof(Featured).FullName });
        var page = Assert.IsType<ServerSideComponentDto>(inc.Fragments![0].Component);
        Assert.Contains(page.Actions, a => a.Id == "add");
    }

    [Fact]
    public void Fab_action_is_invoked_by_method_name()
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            ActionId = "add",
            ServerSideType = typeof(Featured).FullName,
        });
        Assert.Equal("Added", Assert.Single(inc.Messages).Text);
    }

    // ── Smart-search listing filters ─────────────────────────────────────────────

    [Fact]
    public void Crud_list_metadata_carries_the_smart_search_filters()
    {
        var json = Render(Handler().Handle(new RunActionRqDto
        {
            Route = "/bookings", ServerSideType = typeof(Bookings).FullName,
        }));

        Assert.Contains("\"filters\":[", json);
        // enum → multi-select with the constants as options
        Assert.Contains("\"fieldId\":\"channel\",\"dataType\":\"string\",\"label\":\"Channel\",\"stereotype\":\"multiSelect\"", json);
        Assert.Contains("{\"value\":\"Web\",\"label\":\"Web\"", json);
        // temporal → date range by default; [RangeFilter] numeric → number range
        Assert.Contains("\"fieldId\":\"created\",\"dataType\":\"date\",\"label\":\"Created\",\"stereotype\":\"dateRange\"", json);
        Assert.Contains("\"fieldId\":\"total\",\"dataType\":\"number\",\"label\":\"Total\",\"stereotype\":\"numberRange\"", json);
        // strings and bools keep the single-value widget
        Assert.Contains("\"fieldId\":\"guest\",\"dataType\":\"string\",\"label\":\"Guest\",\"stereotype\":\"regular\"", json);
        Assert.Contains("\"fieldId\":\"paid\",\"dataType\":\"bool\",\"label\":\"Paid\",\"stereotype\":\"regular\"", json);
    }

    private static UIIncrementDto SearchBookings(Dictionary<string, object?> state)
    {
        state.TryAdd("searchText", JsonSerializer.SerializeToElement(""));
        return Handler().Handle(new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(Bookings).FullName,
            ComponentState = state,
        });
    }

    [Fact]
    public void Crud_search_applies_the_enum_multi_select_as_IN()
    {
        var json = Render(SearchBookings(new()
        {
            ["channel"] = JsonSerializer.SerializeToElement(new[] { "Web", "Phone" }),
        }));
        Assert.Contains("Smith", json);
        Assert.Contains("Jones", json);
        Assert.DoesNotContain("Brown", json);

        // comma-joined after a URL restore behaves the same
        var restored = Render(SearchBookings(new()
        {
            ["channel"] = JsonSerializer.SerializeToElement("Web,Agency"),
        }));
        Assert.Contains("Smith", restored);
        Assert.Contains("Brown", restored);
        Assert.DoesNotContain("Jones", restored);
    }

    [Fact]
    public void Crud_search_applies_date_and_number_ranges()
    {
        var json = Render(SearchBookings(new()
        {
            ["created_from"] = JsonSerializer.SerializeToElement("2026-01-15"),
            ["created_to"] = JsonSerializer.SerializeToElement("2026-02-20"),
        }));
        Assert.Contains("Jones", json);
        Assert.DoesNotContain("Smith", json);
        Assert.DoesNotContain("Brown", json);

        var numeric = Render(SearchBookings(new()
        {
            ["total_from"] = JsonSerializer.SerializeToElement("200"),
        }));
        Assert.Contains("Jones", numeric);
        Assert.Contains("Brown", numeric);
        Assert.DoesNotContain("Smith", numeric);
    }

    [Fact]
    public void Crud_search_applies_string_containment_and_bool_equality()
    {
        var json = Render(SearchBookings(new()
        {
            ["guest"] = JsonSerializer.SerializeToElement("mi"),
        }));
        Assert.Contains("Smith", json);
        Assert.DoesNotContain("Jones", json);

        var paid = Render(SearchBookings(new()
        {
            ["paid"] = JsonSerializer.SerializeToElement(false),
        }));
        Assert.Contains("Jones", paid);
        Assert.DoesNotContain("Smith", paid);
        Assert.DoesNotContain("Brown", paid);
    }

    [Fact]
    public void Crud_search_ignores_blank_bounds_and_empty_selections()
    {
        var json = Render(SearchBookings(new()
        {
            ["created_from"] = JsonSerializer.SerializeToElement(""),
            ["channel"] = JsonSerializer.SerializeToElement(Array.Empty<string>()),
            ["guest"] = JsonSerializer.SerializeToElement(""),
        }));
        Assert.Contains("\"totalElements\":3", json);
    }

    // ── Listing aggregates + row grouping (mirrors Java's AggregatesSyncTest) ────

    private static UIIncrementDto SearchSales(Dictionary<string, object?> state)
    {
        state.TryAdd("searchText", JsonSerializer.SerializeToElement(""));
        return Handler().Handle(new RunActionRqDto
        {
            ActionId = "search",
            ServerSideType = typeof(Sales).FullName,
            ComponentState = state,
        });
    }

    [Fact]
    public void A_primary_column_carries_the_stereotype_and_the_caption_and_leading_paths()
    {
        var json = Render(Handler().Handle(new RunActionRqDto
        {
            Route = "/primary-people", ServerSideType = typeof(PrimaryPeople).FullName,
        }));

        Assert.Contains("\"id\":\"name\"", json);
        Assert.Contains("\"stereotype\":\"primary\"", json);
        Assert.Contains("\"captionPath\":\"email\"", json);
        Assert.Contains("\"leadingPath\":\"avatar\"", json);
    }

    [Fact]
    public void Crud_columns_carry_their_aggregate_and_the_crud_its_group_by_column()
    {
        var json = Render(Handler().Handle(new RunActionRqDto
        {
            Route = "/sales", ServerSideType = typeof(Sales).FullName,
        }));

        Assert.Contains("\"groupBy\":\"region\"", json);
        Assert.Contains("\"id\":\"amount\"", json);
        Assert.Contains("\"aggregate\":\"sum\"", json);
        Assert.Contains("\"aggregate\":\"count\"", json);
        // non-aggregated columns stay null
        Assert.Contains("\"aggregate\":null", json);
    }

    [Fact]
    public void Crud_search_totals_cover_the_whole_filtered_set_not_just_the_page()
    {
        var json = Render(SearchSales(new()
        {
            ["page"] = JsonSerializer.SerializeToElement(0),
            ["size"] = JsonSerializer.SerializeToElement(2),
        }));

        // page size 2 but totals cover all four rows; count skips nulls (row 4 has no invoice)
        Assert.Contains("\"totalElements\":4", json);
        Assert.Contains("\"aggregates\":{\"amount\":200,\"invoice\":3}", json);
    }

    [Fact]
    public void Crud_search_groups_carry_count_and_per_group_aggregates_and_rows_come_group_sorted()
    {
        var json = Render(SearchSales(new()
        {
            ["size"] = JsonSerializer.SerializeToElement(10),
        }));

        Assert.Contains(
            "\"groups\":[{\"value\":\"North\",\"count\":2,\"aggregates\":{\"amount\":125,\"invoice\":2}},"
            + "{\"value\":\"South\",\"count\":2,\"aggregates\":{\"amount\":75,\"invoice\":1}}]",
            json);
        // the [GroupBy] column is the implicit primary sort, so groups are contiguous:
        // North (rows 1, 3) travels before South (rows 2, 4)
        Assert.True(json.IndexOf("\"id\":\"1\"") < json.IndexOf("\"id\":\"3\""));
        Assert.True(json.IndexOf("\"id\":\"3\"") < json.IndexOf("\"id\":\"2\""));
        Assert.True(json.IndexOf("\"id\":\"2\"") < json.IndexOf("\"id\":\"4\""));
    }

    [Fact]
    public void Crud_search_filtering_recomputes_the_summaries_over_the_filtered_set_only()
    {
        var json = Render(SearchSales(new()
        {
            ["product"] = JsonSerializer.SerializeToElement("Widget"),
        }));

        Assert.Contains("\"aggregates\":{\"amount\":150,\"invoice\":2}", json);
        Assert.Contains(
            "\"groups\":[{\"value\":\"North\",\"count\":1,\"aggregates\":{\"amount\":100,\"invoice\":1}},"
            + "{\"value\":\"South\",\"count\":1,\"aggregates\":{\"amount\":50,\"invoice\":1}}]",
            json);
    }

    [Fact]
    public void A_record_page_is_titled_by_the_record_as_in_java()
    {
        // Java's CrudFormComponentBuilder titles the view/edit/new page with the ENTITY (its @Title,
        // a toString it declares, else its class name); the ports used the crud's title ("Things").
        static (string? Page, string? Window) Titles(UIIncrementDto inc)
        {
            var page = (ServerSideComponentDto)inc.Fragments[0].Component!;
            var meta = (PageMetadataDto)((ClientSideComponentDto)page.Children[0]).Metadata;
            var window = inc.Commands.FirstOrDefault(c => c.Type == "SetWindowTitle")?.Data as string;
            return (meta.Title, window);
        }
        var named = Titles(Handler().Handle(new RunActionRqDto { Route = "named-things/1/edit", ServerSideType = typeof(NamedThings).FullName }));
        Assert.Equal(("Thing Alpha", "Thing Alpha"), named);
        var viewed = Titles(Handler().Handle(new RunActionRqDto { Route = "named-things/2", ServerSideType = typeof(NamedThings).FullName }));
        Assert.Equal("Thing Beta", viewed.Page);
        // a record that does not name itself: its class name, not the crud's title
        var plain = Titles(Handler().Handle(new RunActionRqDto { Route = "things/1/edit", ServerSideType = typeof(Things).FullName }));
        Assert.Equal(("Thing", "Thing"), plain);
        // a class without a [Title] or its own ToString is named by its humanized class name (Java's rule)
        Assert.Equal("Simple Form", new ReflectionMapper().TitleOf(typeof(SimpleForm), new SimpleForm()));
    }

    [Fact]
    public void Page_banners_replace_and_append()
    {
        // Java's PageBanners: append accumulates across actions, replace (the default) swaps them —
        // the port had no way to say "append" (Python got it on 2026-10-12; .NET now).
        UIIncrementDto Run(string action) => Handler().Handle(new RunActionRqDto
        {
            ActionId = action, ServerSideType = typeof(SimpleForm).FullName,
            ComponentState = new() { ["name"] = JsonSerializer.SerializeToElement("Ann") },
        });
        var added = Run("warnMore");
        Assert.True(added.AppendBanners);
        Assert.Equal("Saved", ((BannerDto)added.Banners.Single()).Title);
        var replaced = Run("warnOnly");
        Assert.False(replaced.AppendBanners);
        Assert.Equal("Only", ((BannerDto)replaced.Banners.Single()).Title);
        var mixed = Run("warnMixed");
        Assert.True(mixed.AppendBanners);
        Assert.Equal("More", ((BannerDto)mixed.Banners.Single()).Title);
        Assert.Single(mixed.Messages);
        Assert.Contains("\"appendBanners\":true", Render(added));
    }

    [Fact]
    public void Action_returns_page_banner()
    {
        // the form's required name is filled: a [Button] is checked against the form's constraints
        var rq = new RunActionRqDto
        {
            ActionId = "warn", ServerSideType = typeof(SimpleForm).FullName,
            ComponentState = new() { ["name"] = JsonSerializer.SerializeToElement("Ann") },
        };
        var json = Render(Handler().Handle(rq));
        Assert.Contains("\"theme\":\"WARNING\"", json);
        Assert.Contains("Heads up", json);
    }

    [Fact]
    public void Action_returns_route_navigates()
    {
        // the form's required name is filled: a [Button] is checked against the form's constraints
        var rq = new RunActionRqDto
        {
            ActionId = "goHome", ServerSideType = typeof(SimpleForm).FullName,
            ComponentState = new() { ["name"] = JsonSerializer.SerializeToElement("Ann") },
        };
        var inc = Handler().Handle(rq);
        Assert.Contains(inc.Commands, c => c.Type == "NavigateTo" && (string?)c.Data == "/things");
    }

    // ── Optimistic locking ([Version], mirrors the Java OptimisticLockSyncTest) ──

    private static RunActionRqDto ArticleSave(long version, string name, bool forceOverwrite = false) => new()
    {
        ActionId = "save",
        Route = "articles/a1/edit",
        ServerSideType = typeof(Articles).FullName,
        ComponentState = new()
        {
            ["name"] = JsonSerializer.SerializeToElement(name),
            ["version"] = JsonSerializer.SerializeToElement(version),
        },
        Parameters = forceOverwrite
            ? new() { ["_forceOverwrite"] = JsonSerializer.SerializeToElement(true) }
            : new(),
    };

    [Fact]
    public void Save_with_the_current_version_bumps_it_and_persists()
    {
        Articles.Store.Clear();
        Articles.Store["a1"] = new Article { Id = "a1", Name = "Draft", Version = 1 };

        var inc = Handler().Handle(ArticleSave(version: 1, name: "Final"));

        Assert.DoesNotContain("Modified by another user", Render(inc));
        Assert.Equal("Final", Articles.Store["a1"].Name);
        Assert.Equal(2, Articles.Store["a1"].Version);
    }

    [Fact]
    public void An_int_version_is_bumped_and_stays_an_int()
    {
        CountedArticles.Store.Clear();
        CountedArticles.Store["a1"] = new CountedArticle { Id = "a1", Name = "Draft", Version = 1 };

        Handler().Handle(new RunActionRqDto
        {
            ActionId = "save",
            Route = "counted-articles/a1/edit",
            ServerSideType = typeof(CountedArticles).FullName,
            ComponentState = new()
            {
                ["name"] = JsonSerializer.SerializeToElement("Final"),
                ["version"] = JsonSerializer.SerializeToElement(1),
            },
            Parameters = new(),
        });

        Assert.Equal("Final", CountedArticles.Store["a1"].Name);
        Assert.Equal(2, CountedArticles.Store["a1"].Version);
    }

    [Fact]
    public void Stale_save_answers_the_conflict_dialog_and_persists_nothing()
    {
        Articles.Store.Clear();
        // someone else saved in between: the stored entity moved to version 2
        Articles.Store["a1"] = new Article { Id = "a1", Name = "Their title", Version = 2 };

        var inc = Handler().Handle(ArticleSave(version: 1, name: "My title"));

        var frag = Assert.Single(inc.Fragments);
        Assert.Equal("Add", frag.Action);
        var json = Render(inc);
        Assert.Contains("Modified by another user", json);
        // Reload discards my changes; Overwrite re-sends the save with _forceOverwrite; both carry
        // the marker that makes their answer close the dialog.
        Assert.Contains("\"label\":\"Reload\",\"actionId\":\"cancel-edit\"", json);
        Assert.Contains("\"label\":\"Overwrite\",\"actionId\":\"save\"", json);
        Assert.Contains("\"parameters\":{\"_conflictDialog\":true,\"_forceOverwrite\":true}", json);
        Assert.Equal("Their title", Articles.Store["a1"].Name);
        Assert.Equal(2, Articles.Store["a1"].Version);
    }

    [Fact]
    public void Force_overwrite_adopts_the_stored_version_and_bumps_it_forward()
    {
        Articles.Store.Clear();
        Articles.Store["a1"] = new Article { Id = "a1", Name = "Their title", Version = 2 };

        var inc = Handler().Handle(ArticleSave(version: 1, name: "My title", forceOverwrite: true));

        Assert.DoesNotContain("Modified by another user", Render(inc));
        Assert.Equal("My title", Articles.Store["a1"].Name);
        // adopted the stored 2, bumped to 3 — the stale 1 never resurrects
        Assert.Equal(3, Articles.Store["a1"].Version);
    }

    [Fact]
    public void Stale_update_row_answers_the_conflict_dialog_carrying_the_edited_row()
    {
        Articles.Store.Clear();
        Articles.Store["a1"] = new Article { Id = "a1", Name = "Their title", Version = 2 };

        var inc = Handler().Handle(new RunActionRqDto
        {
            ActionId = "update-row",
            ServerSideType = typeof(Articles).FullName,
            Parameters = new()
            {
                ["_editedRow"] = JsonSerializer.SerializeToElement(
                    new { id = "a1", name = "My title", version = 1 }),
            },
        });

        var json = Render(inc);
        Assert.Contains("Modified by another user", json);
        // Reload re-runs the search; Overwrite re-sends update-row with the SAME edited row.
        Assert.Contains("\"label\":\"Reload\",\"actionId\":\"search\"", json);
        Assert.Contains("\"label\":\"Overwrite\",\"actionId\":\"update-row\"", json);
        Assert.Contains("\"_editedRow\":{\"id\":\"a1\",\"name\":\"My title\",\"version\":1}", json);
        Assert.Equal("Their title", Articles.Store["a1"].Name);
        Assert.Equal(2, Articles.Store["a1"].Version);
    }

    [Fact]
    public void The_version_rides_in_the_editor_state_but_is_never_an_input()
    {
        Articles.Store.Clear();
        Articles.Store["a1"] = new Article { Id = "a1", Name = "Draft", Version = 1 };
        foreach (var route in new[] { "articles/a1/edit", "articles/new" })
        {
            var json = Render(Handler().Handle(new RunActionRqDto { Route = route, ServerSideType = typeof(Articles).FullName }));
            Assert.Contains("\"fieldId\":\"name\"", json);
            Assert.DoesNotContain("\"fieldId\":\"version\"", json);
        }
        var edit = Render(Handler().Handle(new RunActionRqDto { Route = "articles/a1/edit", ServerSideType = typeof(Articles).FullName }));
        Assert.Contains("\"version\":1", edit);
    }

    [Fact]
    public void A_conflict_dialog_button_closes_the_dialog_with_its_answer()
    {
        Articles.Store.Clear();
        Articles.Store["a1"] = new Article { Id = "a1", Name = "Their title", Version = 2 };
        var overwrite = ArticleSave(version: 1, name: "My title", forceOverwrite: true) with
        {
            Parameters = new()
            {
                ["_forceOverwrite"] = JsonSerializer.SerializeToElement(true),
                ["_conflictDialog"] = JsonSerializer.SerializeToElement(true),
            },
        };
        var inc = Handler().Handle(overwrite);
        Assert.Equal("CloseModal", inc.Commands[0].Type);
        Assert.Equal("My title", Articles.Store["a1"].Name);

        var reload = Handler().Handle(new RunActionRqDto
        {
            ActionId = "cancel-edit",
            Route = "articles/a1/edit",
            ServerSideType = typeof(Articles).FullName,
            Parameters = new() { ["_conflictDialog"] = JsonSerializer.SerializeToElement(true) },
        });
        Assert.Equal("CloseModal", reload.Commands[0].Type);
    }

    private static RunActionRqDto DrawerRun(string actionId, string name, long version, params (string Key, bool Value)[] parameters) => new()
    {
        ActionId = actionId,
        Route = "articles-drawer/a1/edit",
        ServerSideType = typeof(ArticlesInDrawer).FullName,
        ComponentState = new()
        {
            ["id"] = JsonSerializer.SerializeToElement("a1"),
            ["name"] = JsonSerializer.SerializeToElement(name),
            ["version"] = JsonSerializer.SerializeToElement(version),
        },
        Parameters = parameters.ToDictionary(p => p.Key, p => (object?)JsonSerializer.SerializeToElement(p.Value)),
    };

    [Fact]
    public void In_the_drawer_overwrite_closes_the_dialog_and_the_drawer_without_adding_a_row()
    {
        Articles.Store.Clear();
        Articles.Store["a1"] = new Article { Id = "a1", Name = "Their title", Version = 2 };
        var inc = Handler().Handle(DrawerRun("save", "My title", 1, ("_forceOverwrite", true), ("_conflictDialog", true)));
        Assert.Equal(2, inc.Commands.Count(c => c.Type == "CloseModal"));
        Assert.Single(Articles.Store);
        Assert.Equal("My title", Articles.Store["a1"].Name);
    }

    [Fact]
    public void In_the_drawer_reload_refreshes_it_with_their_version()
    {
        Articles.Store.Clear();
        Articles.Store["a1"] = new Article { Id = "a1", Name = "Their title", Version = 2 };
        var inc = Handler().Handle(DrawerRun("cancel-edit", "My title", 1, ("_conflictDialog", true)));
        Assert.Equal(1, inc.Commands.Count(c => c.Type == "CloseModal"));
        var json = Render(inc);
        Assert.Contains("Drawer", json);
        Assert.Contains("Their title", json);
        Assert.DoesNotContain("My title", json);
    }

    [Fact]
    public void Entities_without_a_version_property_save_as_before()
    {
        StockCrud.Store.Clear();
        StockCrud.Store["s1"] = new StockItem { Id = "s1", Name = "Bolts", Units = 12, Active = true, Status = StockStatus.Ok };

        var inc = Handler().Handle(new RunActionRqDto
        {
            ActionId = "save",
            Route = "stock/s1/edit",
            ServerSideType = typeof(StockCrud).FullName,
            ComponentState = new() { ["name"] = JsonSerializer.SerializeToElement("Bolts XL") },
        });

        Assert.DoesNotContain("Modified by another user", Render(inc));
        Assert.Equal("Bolts XL", StockCrud.Store["s1"].Name);
    }

    // ── Notification inbox (INotificationsSupplier, mirrors the Java NotificationsSyncTest) ──

    private static void SeedInbox()
    {
        InboxApp.Inbox.Clear();
        InboxApp.Inbox.Add(new AppNotification("n1", "Factura aprobada", "F-2026-001", "/invoices/1", true, "hace 2 min"));
        InboxApp.Inbox.Add(new AppNotification("n2", "Nuevo comentario", null, "/tasks/7", true, "hace 1 h"));
        InboxApp.Inbox.Add(new AppNotification("n3", "Backup completado", null, null, false, "ayer"));
    }

    private static IReadOnlyList<AppNotificationDto> NotificationsFrom(UIIncrementDto inc)
    {
        var frag = Assert.Single(inc.Fragments);
        Assert.Null(frag.Component);
        var data = Assert.IsType<Dictionary<string, object?>>(frag.Data);
        return Assert.IsAssignableFrom<IReadOnlyList<AppNotificationDto>>(data["_notifications"]);
    }

    [Fact]
    public void App_advertises_the_inbox_only_when_the_supplier_is_implemented()
    {
        var withInbox = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(InboxApp).FullName }));
        Assert.Contains("\"notificationsEnabled\":true", withInbox);

        var without = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(NoInboxApp).FullName }));
        Assert.Contains("\"notificationsEnabled\":false", without);
    }

    [Fact]
    public void Notifications_list_answers_the_suppliers_entries_as_a_data_only_fragment()
    {
        SeedInbox();

        var inc = Handler().Handle(new RunActionRqDto
        {
            ServerSideType = typeof(InboxApp).FullName,
            ActionId = "_notifications-list",
            InitiatorComponentId = "comp-1",
        });

        Assert.Equal("comp-1", Assert.Single(inc.Fragments).TargetComponentId);
        var notifications = NotificationsFrom(inc);
        Assert.Equal(3, notifications.Count);
        Assert.Equal("Factura aprobada", notifications[0].Title);
        Assert.Equal(2, notifications.Count(n => n.Unread));
        // the entries serialize camelCase on the wire
        Assert.Contains(
            "{\"id\":\"n1\",\"title\":\"Factura aprobada\",\"text\":\"F-2026-001\","
            + "\"route\":\"/invoices/1\",\"unread\":true,\"when\":\"hace 2 min\","
            + "\"category\":null,\"variant\":null,\"resolved\":false,\"actions\":[],\"hasDetail\":false}",
            Render(inc));
    }

    [Fact]
    public void Notifications_read_marks_the_given_ids_and_answers_the_refreshed_list()
    {
        SeedInbox();

        var inc = Handler().Handle(new RunActionRqDto
        {
            ServerSideType = typeof(InboxApp).FullName,
            ActionId = "_notifications-read",
            Parameters = new() { ["ids"] = JsonSerializer.SerializeToElement(new[] { "n1" }) },
        });

        var notifications = NotificationsFrom(inc);
        Assert.Equal(1, notifications.Count(n => n.Unread));
        Assert.False(notifications.First(n => n.Id == "n1").Unread);
    }

    [Fact]
    public void Notifications_read_all_marks_every_unread_entry()
    {
        SeedInbox();

        var inc = Handler().Handle(new RunActionRqDto
        {
            ServerSideType = typeof(InboxApp).FullName,
            ActionId = "_notifications-read",
            Parameters = new() { ["ids"] = JsonSerializer.SerializeToElement("all") },
        });

        Assert.Equal(0, NotificationsFrom(inc).Count(n => n.Unread));
    }

    // ── Undoable toasts (Message.Undoable, mirrors the Java UndoableMessageSyncTest) ──

    private static UIIncrementDto RunArchive(string actionId, Dictionary<string, object?>? parameters = null) =>
        Handler().Handle(new RunActionRqDto
        {
            Route = "/archive-demo",
            ConsumedRoute = "/archive-demo",
            ServerSideType = typeof(ArchivePage).FullName,
            ActionId = actionId,
            InitiatorComponentId = "c1",
            Parameters = parameters ?? new(),
        });

    [Fact]
    public void Undoable_toast_carries_the_undo_action_and_parameters_on_the_wire()
    {
        ArchivePage.Archived.Clear();

        var inc = RunArchive("archive");

        Assert.Equal(["doc-7"], ArchivePage.Archived);
        var message = Assert.Single(inc.Messages);
        Assert.Equal("Documento archivado", message.Text);
        Assert.Null(message.UndoLabel); // the client says "Undo" in the app's language
        Assert.Equal("restore", message.UndoActionId);
        Assert.Equal("doc-7", message.UndoParameters!["docId"]);
        Assert.Equal(10000, message.Duration);
        // the undo fields serialize camelCase on the wire
        var json = Render(inc);
        Assert.DoesNotContain("Deshacer", json);
        Assert.Contains("\"undoActionId\":\"restore\"", json);
        Assert.Contains("\"undoParameters\":{\"docId\":\"doc-7\"}", json);
        Assert.Contains("\"variant\":\"contrast\"", json);
    }

    [Fact]
    public void Dispatching_the_undo_action_reverses_the_effect()
    {
        ArchivePage.Archived.Clear();
        RunArchive("archive");

        var inc = RunArchive("restore", new Dictionary<string, object?>
        {
            ["docId"] = JsonSerializer.SerializeToElement("doc-7"),
        });

        Assert.Empty(ArchivePage.Archived);
        Assert.Contains(inc.Messages, m => m.Text == "Documento restaurado");
    }

    [Fact]
    public void Plain_messages_carry_no_undo_fields()
    {
        ArchivePage.Archived.Clear();
        RunArchive("archive");

        var inc = RunArchive("restore", new Dictionary<string, object?>
        {
            ["docId"] = JsonSerializer.SerializeToElement("doc-7"),
        });

        var message = Assert.Single(inc.Messages);
        Assert.Null(message.UndoActionId);
        Assert.Null(message.UndoLabel);
    }

    // ── Global entity search (IGlobalSearchSupplier, mirrors the Java GlobalSearchSyncTest) ──

    private static IReadOnlyList<GlobalSearchResult> GlobalSearch(string text)
    {
        var inc = Handler().Handle(new RunActionRqDto
        {
            ServerSideType = typeof(SearchableApp).FullName,
            ActionId = "_globalsearch",
            InitiatorComponentId = "_ux",
            Parameters = new() { ["searchText"] = JsonSerializer.SerializeToElement(text) },
        });
        var frag = Assert.Single(inc.Fragments);
        Assert.Null(frag.Component);
        var data = Assert.IsType<Dictionary<string, object?>>(frag.Data);
        return Assert.IsAssignableFrom<IReadOnlyList<GlobalSearchResult>>(data["_globalsearch"]);
    }

    [Fact]
    public void App_advertises_global_search_only_when_the_supplier_is_implemented()
    {
        var withSearch = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(SearchableApp).FullName }));
        Assert.Contains("\"globalSearchEnabled\":true", withSearch);

        var without = Render(Handler().Handle(new RunActionRqDto { ServerSideType = typeof(InboxApp).FullName }));
        Assert.Contains("\"globalSearchEnabled\":false", without);
    }

    [Fact]
    public void Global_search_answers_matching_entities_with_route_and_category()
    {
        var hits = GlobalSearch("acme");

        Assert.Equal(2, hits.Count);
        Assert.Equal("Acme S.L.", hits[0].Label);
        Assert.Equal("/customers/1", hits[0].Route);
        Assert.Equal("Clientes", hits[0].Category);
        // the hits serialize camelCase on the wire
        var inc = Handler().Handle(new RunActionRqDto
        {
            ServerSideType = typeof(SearchableApp).FullName,
            ActionId = "_globalsearch",
            Parameters = new() { ["searchText"] = JsonSerializer.SerializeToElement("acme") },
        });
        Assert.Contains(
            "{\"label\":\"Acme S.L.\",\"description\":\"CIF B123\",\"route\":\"/customers/1\",\"category\":\"Clientes\"}",
            Render(inc));
    }

    [Fact]
    public void An_empty_search_text_is_forwarded_as_is()
    {
        Assert.Equal(3, GlobalSearch("").Count);
    }
}

/// <summary>Writes a YAML page into a folder of its own: in the process's specs/ui, tests running beside it
/// read it half written.</summary>
public class SyncHandlerSpecsFileTests
{
    private readonly string _dir = Directory.CreateTempSubdirectory("mateu-bound-").FullName;

    private SyncHandler Handler() => new(new MateuRegistry(typeof(SimpleForm).Assembly), specsDir: _dir);

    private static string Render(UIIncrementDto inc) => JsonSerializer.Serialize(inc, SyncHandlerTests.JsonOptions);

    [Fact]
    public void Yaml_page_binds_its_layout_to_the_declared_modelView()
    {
        var file = Path.Combine(_dir, "yaml-bound-demo.yaml");
        File.WriteAllText(file, """
            viewModel: Mateu.Tests.YamlBoundView
            layout:
              type: VerticalLayout
              content:
                - type: FormField
                  id: name
                  label: Name
                - type: Button
                  label: Greet
                  actionId: greet
            """);
        try
        {
            // First load: no view class resolves the route → the YAML page binds to its modelView.
            var json = Render(Handler().Handle(
                new RunActionRqDto { Route = "yaml-bound-demo", ConsumedRoute = "yaml-bound-demo" }));
            Assert.Contains("\"serverSideType\":\"Mateu.Tests.YamlBoundView\"", json);
            Assert.Contains("\"fieldId\":\"name\"", json);   // the YAML layout's field
            Assert.Contains("\"actionId\":\"greet\"", json); // the YAML button routes to the modelView method
            Assert.Contains("\"seed\"", json);               // the modelView's state seeded into initialData

            // Action round-trip: the button dispatches greet on the modelView (resolved by serverSideType,
            // which carries no [UI] route — resolved by full name against the scanned assemblies).
            var acted = Handler().Handle(new RunActionRqDto
            {
                Route = "yaml-bound-demo",
                ActionId = "greet",
                ServerSideType = "Mateu.Tests.YamlBoundView",
                ComponentState = new() { ["name"] = JsonSerializer.SerializeToElement("Ann") },
            });
            Assert.Equal("Hello Ann!", Assert.Single(acted.Messages).Text);
        }
        finally { Directory.Delete(_dir, recursive: true); }
    }
}
