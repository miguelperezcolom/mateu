using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Range = System.ComponentModel.DataAnnotations.RangeAttribute;
using Required = System.ComponentModel.DataAnnotations.RequiredAttribute;
using StringLength = System.ComponentModel.DataAnnotations.StringLengthAttribute;
using MinLength = System.ComponentModel.DataAnnotations.MinLengthAttribute;
using MaxLength = System.ComponentModel.DataAnnotations.MaxLengthAttribute;
using RegularExpression = System.ComponentModel.DataAnnotations.RegularExpressionAttribute;

namespace Mateu.Tests.Wire;

// ── Fixtures. Mirror the Java and Python ones with the same semantics. ────────────────────────

// The inferred column count: seven visible fields lay out in two columns (≤ 6: one).
[UI("conformance/form-columns"), Title("Form columns")]
public class FormColumnsForm
{
    public string? FirstName { get; set; } = "Ada";
    public string? LastName { get; set; } = "Lovelace";
    public string? Email { get; set; } = "ada@example.com";
    public string? Phone { get; set; } = "555-0100";
    public string? City { get; set; } = "London";
    public string? Country { get; set; } = "UK";
    public string? Notes { get; set; } = "Analyst";
}

// A class-level [AutoSave]: every change runs the named action after the debounce.
[UI("conformance/auto-save"), Title("Settings"), AutoSave(DebounceMillis = 500, Action = "persist")]
public class AutoSaveForm
{
    public string? Nickname { get; set; } = "ada";
    public bool Newsletter { get; set; }

    [Action] public Message Persist() => new("Saved");
}

[UI("conformance/simple-form"), Title("Simple form"), Subtitle("Every basic field kind")]
public class SimpleForm
{
    [Section("Identity")]
    public string? Name { get; set; } = "Ada";

    public int Age { get; set; } = 36;
    public bool Active { get; set; } = true;
    public DateOnly BirthDate { get; set; } = new(1815, 12, 10);
    public ConformanceColour Colour { get; set; } = ConformanceColour.green;
}

// Lowercase members on purpose: the Java corpus enum constants are red/green/blue, so the option
// values and the seeded initialData value ("green") match Java's enum constant names.
public enum ConformanceColour { red, green, blue }

[UI("conformance/page-header"), Title("Requisition 4471"), Subtitle("Pending approval"), Overline("Requisitions")]
public class PageHeader
{
    // [Kpi] on a property hoists it into the header KPI band (out of the form body) — the .NET
    // analogue of Java's field-level @KPI. The value still rides in initialData/state.
    [Kpi("Amount")]
    public string? Amount { get; set; } = "1,240 €";

    [Timestamp("Last updated")]
    public string UpdatedAt { get; set; } = "2026-07-20 12:00";

    public string? Notes { get; set; } = "";
}

[UI("conformance/tabs"), Title("Tabs")]
public class Tabs
{
    [Tab("General")]
    public string? Name { get; set; } = "Ada";

    [Tab("General")]
    public string? Email { get; set; } = "ada@example.com";

    [Tab("Details")]
    public string? Role { get; set; } = "Analyst";

    [Tab("Details")]
    public string? City { get; set; } = "London";
}

// Zoned layout: sections distributed into side-by-side columns with flex-basis widths.
// (.NET declares zones as repeatable [Zone] attributes rather than Java's @Zones container —
// declaration syntax only, same semantics on the wire.)
[UI("conformance/zones"), Title("Zoned form")]
[Zone("left", "64%"), Zone("right", "36%")]
public class ZonedForm
{
    [Section("Main", Zone = "left")]
    public string? Name { get; set; } = "Ada";

    [Section("Side", Zone = "right")]
    public string? Notes { get; set; } = "Quiet";
}

// Zoned layout with full-width bands: a section with no zone is a band stacked in declaration
// order; the run of zoned sections between the bands collapses into one row of columns.
[UI("conformance/zones-band"), Title("Zoned form with bands")]
[Zone("left", "62%"), Zone("right")]
public class ZonedBandForm
{
    [Section("Contact")]
    public string? Name { get; set; } = "Ada";

    [Section("Account", Zone = "left")]
    public string? Account { get; set; } = "ACC-1";

    [Section("Customer", Zone = "right")]
    public string? Customer { get; set; } = "Lovelace";

    [Section("Notes")]
    public string? Notes { get; set; } = "Quiet";
}

[UI("conformance/money-field"), Title("Money field")]
public class MoneyField
{
    [Money]
    public decimal Price { get; set; } = 1250.5m;

    [PlainText, Money]
    public decimal Total { get; set; } = 99.5m;
}

[UI("conformance/banner"), Title("Banner page")]
public class BannerPage
{
    public string? Name { get; set; } = "Ada";

    [Banner(BannerTheme.Info, "Heads up")]
    public string Info() => "Something to note";
}

[UI("conformance/fab"), Title("Fab page")]
public class FabPage
{
    public string? Name { get; set; } = "Ada";

    [Fab("vaadin:plus", "Add")]
    public Message Add() => new("Added");
}

/// <summary>Section decorations: property-list rows, a separator above a field, a sized text.</summary>
[UI("conformance/separator-text"), Title("Guest file")]
public class SeparatorText
{
    [Section("Documento", PropertyList = true)]
    public string? Documento { get; set; } = "12345678X";

    public string? Nombre { get; set; } = "María";

    [Section("Contacto")]
    public string? Telefono { get; set; } = "+34 600 000 000";

    [SeparatorBefore]
    public string? Email { get; set; } = "maria@example.com";

    [Text(Size = "xl")]
    public string? Titular { get; set; } = "Bienvenida";
}

[UI("conformance/client-rules"), Title("Client rules")]
public class ClientRules
{
    // Declared before the [Hidden] property on purpose: Java emits all disabled rules before the
    // hidden ones, the ports emit per field in declaration order — this order makes them agree.
    [Disabled] public string? Code { get; set; } = "X-1";

    public bool Special { get; set; }

    [Hidden("!state.special")] public string? Nickname { get; set; } = "";
}

[UI("conformance/static-view"), Title("About"), StaticView]
public class StaticAbout
{
    public string? Heading { get; set; } = "This page never changes";
}

// Small-enum inference: under [AutoLayout] an enum with <= 4 constants renders as radio buttons
// (stereotype "radio"), not a dropdown — with its options on the wire.
[UI("conformance/small-enum-radio"), Title("Small enum radio"), AutoLayout]
public class SmallEnumRadio
{
    public ConformanceSize Size { get; set; } = ConformanceSize.MEDIUM;
}

public enum ConformanceSize { SMALL, MEDIUM, LARGE }

[UI("conformance/dashboard"), Title("Ops dashboard")]
public class DashboardPage : Dashboard
{
    public MetricCard Revenue { get; } = new()
    {
        Title = "Revenue", Value = "1.2", Unit = "M€", Trend = MetricTrend.Up, TrendLabel = "+8%",
    };

    public MetricCard Occupancy { get; } = new() { Title = "Occupancy", Value = "87%" };

    /// <summary>Better when it falls: the trend swaps its color.</summary>
    public MetricCard Overdue { get; } = new() { Title = "Overdue", Value = "12", Trend = MetricTrend.Down, LowerIsBetter = true };

    [Panel(Title = "Notes", Subtitle = "Today")]
    public Text Notes { get; } = new("All systems nominal");
}

/// <summary>The CollectionDetail archetype over a FLAT dataset (Java's HotelCollection): the one
/// listing in its list layout, the rows in the fragment's data.</summary>
[UI("conformance/collection-detail"), Title("Hotels")]
public class HotelCollection : CollectionDetail<HotelCollection.Hotel>
{
    public record Hotel(string Id, string Name, string City, int Rooms);

    private static readonly List<Hotel> Hotels =
    [
        new("h1", "Mirador Palace", "Palma", 350),
        new("h2", "Mirador Plaza", "Madrid", 500),
        new("h3", "Mirador Playa", "Cancún", 420),
    ];

    protected override IEnumerable<Hotel> Rows(string? search) => Hotels;
    protected override string? IdOf(Hotel row) => row.Id;
    protected override string TitleOf(Hotel row) => row.Name;
    protected override string? CaptionOf(Hotel row) => row.City;
    protected override IReadOnlyList<Chip> BadgesOf(Hotel row) => [new Chip { Label = $"{row.Rooms} rooms", Color = "normal" }];
    protected override IComponent Detail(Hotel row) => new Text(row.Name);
}

/// <summary>The CollectionDetail archetype over a HIERARCHY (Java's CatalogueTree): the tree
/// layout, group nodes not viewable, a nested caption adding the caption column.</summary>
[UI("conformance/collection-detail-tree"), Title("Catalogue")]
public class CatalogueTree : CollectionDetail<CatalogueTree.Node>
{
    public record Node(string Id, string Name, string? Note = null, IReadOnlyList<Node>? Children = null)
    {
        public IReadOnlyList<Node> Kids => Children ?? [];
    }

    private static readonly List<Node> Catalogue =
    [
        new("rooms", "Rooms", null,
        [
            new("double", "Double room"),
            new("suites", "Suites", null, [new("junior", "Junior suite"), new("royal", "Royal suite", "Sea view")]),
        ]),
        new("spa", "Spa", null, [new("massage", "Massage")]),
    ];

    protected override IEnumerable<Node> Rows(string? search) => Catalogue;
    protected override IEnumerable<Node> ChildrenOf(Node row) => row.Kids;
    protected override bool Selectable(Node row) => row.Kids.Count == 0;
    protected override string? IdOf(Node row) => row.Id;
    protected override string TitleOf(Node row) => row.Name;
    protected override string? CaptionOf(Node row) => row.Note;
    protected override IComponent Detail(Node row) => new Text(row.Name);
}

/// <summary>An app whose shell and its whole menu are composed IN CODE via IAppSupplier —
/// mirrors the Java AppInCode fixture. The [App] title doubles as the window title (the .NET
/// analogue of Java's @Title on the AppSupplier class).</summary>
[UI("conformance/app-in-code"), App("App in code")]
public class AppInCode : IAppSupplier
{
    public AppShell GetApp() => new("App in code", new List<MenuItemDto>
    {
        new("A", "/a", ""),
        new("G", "/g", "") { Submenus = new List<MenuItemDto> { new("X", "/g/x", "") } },
    })
    {
        HomeRoute = "/a",
        Variant = AppVariant.HamburgerMenu,
    };
}

/// <summary>A code shell carrying every member a code shell can express (app-in-code-full) —
/// mirrors the Java AppInCodeFull fixture.</summary>
[UI("conformance/app-in-code-full"), App("Full app in code")]
public class AppInCodeFull : IAppSupplier
{
    public AppShell GetApp() => new("Full app in code", new List<MenuItemDto>
    {
        new("A", "/a", ""),
        new("B", "/b", ""),
    })
    {
        Subtitle = "Every member",
        HomeRoute = "/a",
        HomeBaseUrl = "https://orders.example.com",
        HomeServerSideType = "com.example.OrdersHome",
        HomeUriPrefix = "/orders",
        HomeConsumedRoute = "/orders",
        Variant = AppVariant.MenuOnLeft,
        Layout = "SPLIT",
        Favicon = "/favicon.png",
        Logo = "/logo.png",
        DrawerClosed = true,
        Style = "background: white",
        CssClasses = "branded",
        AccentColor = "#00796b",
        ThemeToggle = true,
        CommandCenter = true,
        AccessKeys = true,
        MobileQr = true,
        LiveUpdates = true,
        IdleTimeoutMinutes = 15,
        IdleWarningSeconds = 30,
        IdleSignOutUrl = "/bye",
        Shortcuts = [new AppShortcut("f9", Route: "/a", Label: "Go to A")],
        HeaderValues = [new HeaderValue("businessDate", "Business date", "2026-12-06")],
        ContextSelectors = [new AppContextSelector("hotel", "Hotel", [new Option("h1", "Hotel One"), new Option("h2", "Hotel Two")])],
        HeaderActions = [new AppHeaderAction("refresh", "Refresh", "vaadin:refresh")],
        Ai = new AppAiChat("/ai/sse", FollowLabel: "Follow", FollowingLabel: "Following"),
        Widgets = [new Text("Hello widget")],
    };
}

/// <summary>Header widgets as [Widget] properties + the shell's presentation on the class
/// (app-widgets). A [MenuItem] named Home stands in for Java's `@Menu String home` leaf.</summary>
[UI("conformance/app-widgets"), App("Widgets app"), Logo("/logo.png"), FavIcon("/favicon.png"), DrawerClosed,
 Style("background: white"), CssClasses("branded")]
public class WidgetsApp
{
    [MenuItem("Home")]
    public void Home() { }

    [Widget] public Text Greeting { get; } = new("Hello widget");
}

/// <summary>Header widgets computed per request (app-widget-supplier).</summary>
[UI("conformance/app-widget-supplier"), App("Supplied widgets app")]
public class WidgetSupplierApp : IWidgetSupplier
{
    [MenuItem("Home")]
    public void Home() { }

    public IReadOnlyList<IComponent> Widgets() => [new Text("First widget"), new Text("Second widget")];
}

/// <summary>A page that names the browser tab's icon (page-favicon).</summary>
[UI("conformance/page-favicon"), Title("Page with its own icon"), FavIcon("/page-icon.png")]
public class PageFavicon
{
    public string Name { get; set; } = "Ada";
}

// Bean-validation constraints: [Required] sets the wire's required flag. .NET reads no numeric
// range ([Range] compiles but the mapper ignores it) and the wire has no ValidationDto, so the
// component-level validations Java derives from the constraints are a documented port gap.
// NOTE: the usings are ALIASES on purpose — a plain `using System.ComponentModel.DataAnnotations;`
// would make the existing [Timestamp(...)] fixture ambiguous (that namespace has its own
// TimestampAttribute → CS0104).
[UI("conformance/validation"), Title("Validated form")]
public class ValidatedForm
{
    [Required] public string? Name { get; set; } = "Ada";

    [Required] public string? Email { get; set; } = "ada@example.com";

    [Range(18, 99)] public int Age { get; set; } = 36;
}

// Text constraints: the standard length/pattern attributes emit Java's @Size/@Pattern validations
// ([StringLength] = @Size(min, max), [MinLength] = @Size(min), [MaxLength] = @Size(max),
// [RegularExpression] = @Pattern), and a [Hidden("expr")] field's constraint is relaxed while hidden.
[UI("conformance/validation-text"), Title("Validated text")]
public class ValidatedTextForm
{
    [Required, StringLength(8, MinimumLength = 3), RegularExpression("^[A-Z]+$")]
    public string? Code { get; set; } = "ABC";

    [MinLength(2)] public string? Nickname { get; set; } = "";

    [MaxLength(140)] public string? Bio { get; set; } = "";

    [StringLength(10, ErrorMessage = "Too long")] public string? Tag { get; set; } = "";

    [RegularExpression("^[0-9]{5}$", ErrorMessage = "Five digits"), Hidden("state['code'] === ''")]
    public string? Zip { get; set; } = "";
}

// Constraints on fields the user cannot type into: Java (the reference) still sends them for a
// [ReadOnly] and a [PlainText] field next to an editable one.
[UI("conformance/validation-locked"), Title("Locked fields")]
public class LockedFieldsForm
{
    [Required] public string? Name { get; set; } = "Ada";

    [Required, ReadOnly] public string? Code { get; set; } = "A-1";

    [MinLength(3), PlainText] public string? Caption { get; set; } = "Hello";
}

// A field locked by permission ([ReadOnlyUnless], anonymous caller) still sends its constraints.
[UI("conformance/validation-unless"), Title("Locked by permission")]
public class LockedByPermissionForm
{
    [Required] public string? Name { get; set; } = "Ada";

    [Required, ReadOnlyUnless(Roles = ["manager"])] public string? Notes { get; set; } = "n/a";
}

// A class-level [ReadOnly] view still sends its constraints (Java's ValidationMapper).
[UI("conformance/validation-read-only-view"), Title("Read-only view"), ReadOnly]
public class ReadOnlyValidatedView
{
    [Required] public string? Name { get; set; } = "Ada";

    [MinLength(3)] public string? Code { get; set; } = "ABC";
}

// The stereotype vocabulary: slider/stars on ints, password/textarea on strings.
[UI("conformance/stereotypes"), Title("Stereotypes")]
public class Stereotypes
{
    [Stereotype("slider")]
    public int Volume { get; set; } = 50;

    [Stereotype("stars")]
    public int Rating { get; set; } = 4;

    [Password]
    public string? Secret { get; set; } = "hunter2";

    [Stereotype("textarea")]
    public string? Notes { get; set; } = "Some longer text";
}

/// <summary>[Multiline] on an editable string: the multiline flag AND the textarea stereotype.</summary>
[UI("conformance/multiline-field"), Title("Multiline field")]
public class MultilineFieldForm
{
    public string? Name { get; set; } = "Ada";

    [Multiline]
    public string? Notes { get; set; } = "line 1\nline 2";
}

/// <summary>A remote reference field: [Lookup] renders a combobox whose options come from the
/// field's search-&lt;fieldId&gt; action (stereotype combobox + remoteCoordinates on the wire); the
/// pre-set value's display label rides in the fragment data as &lt;fieldId&gt;-label, resolved
/// through the view's own ILookupLabelSupplier.</summary>
[UI("conformance/lookup"), Title("Lookup")]
public class LookupForm : ILookupLabelSupplier
{
    [Lookup] public string Supplier { get; set; } = "a2";

    public string? Label(string fieldName, object id) => "a2".Equals(id) ? "Acme" : null;
}

/// <summary>A [TreeSelect] field: stereotype treeSelect, the leavesOnly flag as treeLeavesOnly,
/// and a hierarchical option set — the options carry their CHILDREN on the wire.</summary>
[UI("conformance/tree-select"), Title("Tree select")]
public class TreeSelectForm : IOptionsSupplier
{
    [TreeSelect(leavesOnly: true)]
    public string? Zone { get; set; } = "";

    public IReadOnlyList<Option> Options(string fieldName) =>
        fieldName == "zone"
            ? [
                new Option("es", "Spain", [new Option("mca", "Mallorca"), new Option("men", "Menorca")]),
                new Option("pt", "Portugal"),
            ]
            : [];
}

// The fluent Notice: a compact themed inline banner, composed as a component tree — the one
// shape all three servers share (the declarative @Notice String-field marker is Java-only).
[UI("conformance/notice"), Title("Notice")]
public class NoticePage : IComponentTreeSupplier
{
    public IComponent Component() => new Notice("2 complaints pending")
    {
        Theme = "warning", ActionLabel = "Review", ActionId = "review", Slim = true,
    };

    // No container styling: the ports' tree suppliers declare none. The Java default
    // ("max-width:900px;margin: auto;") is an envelope member this case is not about.
    public string? Style => null;
}

/// <summary>A [BulletedList] collection property renders as a plain read-only bulleted list
/// (stereotype bulletedList).</summary>
[UI("conformance/bulleted-list"), Title("Bulleted list")]
public class BulletedListPage
{
    [BulletedList]
    public List<string> Preferences { get; set; } = ["Extra pillow", "High floor", "Sea view"];
}

/// <summary>An [AppContext] enum property on the app class becomes a header context selector
/// (contextSelectors): fieldName from the camelCased property, label from the attribute, options
/// from the enum constants (value = constant name, label = humanized). Mirrors the Java
/// ContextApp fixture — enum members are lowercase on purpose so the option values match Java's
/// enum constants ("palma", not "Palma"). A [MenuItem] member named Home stands in for Java's
/// `@Menu String home` leaf: it CLASSIFIES the class as a (declarative) app, so homeRoute resolves
/// to "_no_home_route" and the leaf's path derives from the member name → "/home".</summary>
[UI("conformance/app-context"), App("Context app")]
public class ContextApp
{
    [AppContext("Hotel")]
    public ConformanceHotel Hotel { get; set; } = ConformanceHotel.palma;

    [MenuItem("Home")]
    public void Home() { }
}

public enum ConformanceHotel { palma, madrid }

/// <summary>App header actions: the app class implements IAppActionsSupplier and its actions
/// travel on the app metadata as contextActions — a plain button (actionId + label + icon) and a
/// dropdown (null actionId, children) whose children are the only dispatching leaves.</summary>
[UI("conformance/app-header-actions"), App("Header actions")]
public class HeaderActionsApp : IAppActionsSupplier
{
    // Mirrors Java's `@Menu String home` leaf: a void return carries no [UI] route, so the entry's
    // path derives from the member name → "/home" (label "Home"), and the @Menu member classifies
    // the class as a declarative app (homeRoute "_no_home_route").
    [MenuItem("Home")]
    public void Home() { }

    public IReadOnlyList<AppHeaderAction> AppActions() =>
    [
        new("sync", "Sync now", "vaadin:refresh"),
        AppHeaderAction.Menu("Export", "vaadin:download",
            [new("exportPdf", "As PDF"), new("exportExcel", "As Excel")]),
    ];

    public Message Sync() => new("Synced");
}

/// <summary>[Toc] forces the sticky sections index: the page carries toc=true.</summary>
[UI("conformance/toc"), Title("Long document"), Toc]
public class TocPage
{
    [Section("Overview")]
    public string? Summary { get; set; } = "All good";

    [Section("Details")]
    public string? Detail { get; set; } = "Everything";

    [Section("Contact")]
    public string? Phone { get; set; } = "+34 600 000 000";

    [Section("History")]
    public string? History { get; set; } = "Created 2026";

    [Section("Notes")]
    public string? Notes { get; set; } = "None";
}

public class ConformanceGuestRow
{
    public string Name { get; set; } = "";
    public int Age { get; set; }
}

/// <summary>A list of nested rows becomes a grid: columns from the row type, [OnRowSelected]
/// the click.</summary>
[UI("conformance/grid-field"), Title("Guest grid")]
public class GridField
{
    [OnRowSelected("onSel")]
    public List<ConformanceGuestRow> Guests { get; set; } =
        [new() { Name = "Alice", Age = 34 }, new() { Name = "Bob", Age = 29 }];

    public void OnSel(ConformanceGuestRow row) { }
}

/// <summary>The action panel drawn IN a record page: an inline link cloud (mirrors Java's
/// WireConformanceTest.LinkCloudPage).</summary>
[UI("conformance/action-panel-inline"), Title("Customer")]
public class LinkCloudPage : IComponentTreeSupplier
{
    public IComponent Component() => new ActionPanel
    {
        Id = "related",
        Label = "Related",
        Shortcut = "ctrl+i",
        Inline = true,
        Columns = 4,
        HideUnpopulatedToggle = true,
        Categories =
        [
            new ActionPanelCategory("Activity")
            {
                Actions = [new ActionPanelItem("Notes", "notes") { Count = 3 }, new ActionPanelItem("Changes", "changes")],
            },
            new ActionPanelCategory("Billing")
            {
                Actions =
                [
                    new ActionPanelItem("Payments", "payments") { Populated = true },
                    new ActionPanelItem("Refunds", "open")
                    {
                        Parameters = new Dictionary<string, object?> { ["what"] = "refunds" },
                        Disabled = true,
                    },
                ],
            },
        ],
    };
}

/// <summary>The StatusList front-office component: labelled status rows — a chip row and an action row.</summary>
[UI("conformance/status-list"), Title("Status list")]
public class StatusListPage : IComponentTreeSupplier
{
    public IComponent Component() => new StatusList
    {
        Id = "statusList",
        Items =
        [
            new StatusItem
            {
                Id = "ses", Icon = "✓", Title = "Traveller report",
                Description = "Sent automatically on check-in",
                Status = "Automatic", StatusColor = "success",
            },
            new StatusItem
            {
                Id = "key", Icon = "🔑", Title = "Encode key card",
                Description = "Digital key add-on",
                ActionLabel = "Encode", ActionId = "encodeKey",
            },
        ],
    };
}

// [Compact]: high-density mode — the page component carries the compact style marker.
[UI("conformance/compact"), Title("Compact page"), Compact]
public class CompactPage
{
    public string? Name { get; set; } = "Ada";

    public string? Email { get; set; } = "ada@example.com";
}

// The access attributes as an ANONYMOUS caller sees them: the [EyesOnly] field is not on the wire,
// the [ReadOnlyUnless] one is read-only, the [DisabledUnless] button disabled.
[UI("conformance/access-annotations"), Title("Access annotations")]
public class AccessAnnotations
{
    public string? Name { get; set; } = "Ada";

    [EyesOnly(Roles = ["hr"])] public string? Salary { get; set; } = "100k";

    [ReadOnlyUnless(Roles = ["manager"])] public string? Notes { get; set; } = "n/a";

    [Button, DisabledUnless(Roles = ["manager"])] public void Approve() { }
}

// ── Listings and CRUDs ─────────────────────────────────────────────────────────────────────────

public enum ProductStatus { Available, OutOfStock, Discontinued }

// The starters' Product: an id, a text, a number and an enum.
[ConfirmOnNavigationIfDirty]
public class Product
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public double Price { get; set; }
    public ProductStatus Status { get; set; }

    // like the starters': the record names itself, so its record pages are titled after it
    public override string ToString() => string.IsNullOrWhiteSpace(Name) ? "New product" : Name;
}

// The plain CRUD the starters ship: listing with search + derived filters, New/Delete, the id
// column a link to the record.
[UI("conformance/crud"), Title("Products")]
public class ProductsCrud : Crud<Product>
{
    private static readonly List<Product> Store =
    [
        new() { Id = "P-001", Name = "Espresso machine", Price = 249.0, Status = ProductStatus.Available },
        new() { Id = "P-002", Name = "Coffee grinder", Price = 89.5, Status = ProductStatus.Available },
        new() { Id = "P-003", Name = "Milk frother", Price = 39.9, Status = ProductStatus.OutOfStock },
    ];

    public override IEnumerable<Product> Fetch(string? search) => Store;
    public override Product? Get(string id) => Store.FirstOrDefault(p => p.Id == id);
    public override void Save(Product product) { }
    public override void Delete(string id) { }
}

// An editable view: the record read-only with Edit, the editor with Cancel + Save.
public class Profile
{
    [Required] public string? Name { get; set; } = "Ada";
    public string? City { get; set; } = "London";
}

[UI("conformance/editable-view"), Title("Profile")]
public class ProfileView : AutoEditableView<Profile>
{
    public override Profile Load() => new();
    public override void Persist(Profile entity) { }
}

// [FoldoutDetail]: the read view drawn as an overview + foldout panels; empty fields and the
// sections they leave empty are left out.
[FoldoutDetail(Overview = ["Booking", "Amounts"], Folded = ["Tracking"])]
public class FoldoutBooking
{
    [Section("Booking")] public string? Locator { get; set; } = "QN29HB";
    public string? Hotel { get; set; } = "MRU01";
    public string? Partner { get; set; } = "";
    [Section("Holder")] public string? Holder { get; set; } = "Giulia Keller";
    public string? Phone { get; set; }
    [Section("Payments")] public string? Payment { get; set; } = " ";
    [Section("Amounts")] public string? Total { get; set; } = "306.00 EUR";
    [Section("Stay")] public string? Arrival { get; set; } = "2026-12-01";
    public string? Departure { get; set; } = "2026-12-05";
    public string? Room { get; set; } = "101";
    public string? Board { get; set; } = "BB";
    public string? Rate { get; set; } = "FLEX";
    [Section("Tracking", PanelWidth = PanelWidth.Wide)] public string? Version { get; set; } = "2";
}

[UI("conformance/foldout-detail"), Title("Booking")]
public class FoldoutDetailView : AutoEditableView<FoldoutBooking>
{
    public override FoldoutBooking Load() => new();
    public override void Persist(FoldoutBooking entity) { }
}

// The Products crud with a [ViewToolbarButton] on its record view.
[UI("conformance/view-toolbar-button"), Title("Products")]
public class ViewToolbarProductsCrud : Crud<Product>
{
    private static readonly List<Product> Store =
    [
        new() { Id = "P-001", Name = "Espresso machine", Price = 249.0, Status = ProductStatus.Available },
        new() { Id = "P-002", Name = "Coffee grinder", Price = 89.5, Status = ProductStatus.Available },
        new() { Id = "P-003", Name = "Milk frother", Price = 39.9, Status = ProductStatus.OutOfStock },
    ];

    public override IEnumerable<Product> Fetch(string? search) => Store;
    public override Product? Get(string id) => Store.FirstOrDefault(p => p.Id == id);
    public override void Save(Product product) { }
    public override void Delete(string id) { }

    [ViewToolbarButton(ConfirmationRequired = true)]
    public Message Discontinue(Product product) => new($"Discontinued {product.Name}");
}

public class Book
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public int Pages { get; set; }
}

public class BookFilters
{
    public string? Title { get; set; }
    public bool Classic { get; set; }
}

public static class Books
{
    public static List<Book> All() =>
    [
        new() { Id = "b1", Title = "El Quijote", Pages = 863 },
        new() { Id = "b2", Title = "Rayuela", Pages = 600 },
    ];
}

// The Products crud with two BULK listing buttons: one dressed by [Toolbar] and confirmed with
// the [ActionOptions] texts, one needing no selection — declared in the reverse of their Order
// (Java's @ListToolbarButton + @Toolbar + @Action).
[UI("conformance/bulk-actions"), Title("Products")]
public class BulkProductsCrud : Crud<Product>
{
    private static readonly List<Product> Store =
    [
        new() { Id = "P-001", Name = "Espresso machine", Price = 249.0, Status = ProductStatus.Available },
        new() { Id = "P-002", Name = "Coffee grinder", Price = 89.5, Status = ProductStatus.Available },
        new() { Id = "P-003", Name = "Milk frother", Price = 39.9, Status = ProductStatus.OutOfStock },
    ];

    public override IEnumerable<Product> Fetch(string? search) => Store;
    public override Product? Get(string id) => Store.FirstOrDefault(p => p.Id == id);
    public override void Save(Product product) { }
    public override void Delete(string id) { }

    [ListToolbarButton(confirmationRequired: true)]
    [Toolbar(ButtonStyle = "secondary", ButtonColor = "error", ButtonSize = "small", Order = 10)]
    [ActionOptions(ConfirmationTitle = "Discontinue products",
        ConfirmationMessage = "The selected products leave the catalogue.",
        ConfirmationText = "Discontinue them", ConfirmationDenialText = "Keep them")]
    [Label("Discontinue")]
    public Message Discontinue(List<Product> selection) => new($"{selection.Count} discontinued");

    [ListToolbarButton(rowsSelectedRequired: false)]
    [Toolbar(Order = 1)]
    [Label("Refresh prices")]
    public Message RefreshPrices() => new("Prices refreshed");
}

// A read-only listing (no interaction capability) with the dressed and confirmed bulk button.
[UI("conformance/bulk-actions-listing"), Title("Books")]
public class BulkBooks : IListing<Book>
{
    public ListingData<Book> Search(SearchRequest request) => ListingData.From(Books.All());

    [ListToolbarButton(confirmationRequired: true)]
    [Toolbar(ButtonStyle = "secondary", ButtonColor = "error", ButtonSize = "small", Order = 10)]
    [ActionOptions(ConfirmationTitle = "Withdraw books",
        ConfirmationMessage = "The selected books leave the shelves.",
        ConfirmationText = "Withdraw them", ConfirmationDenialText = "Keep them")]
    [Label("Withdraw")]
    public Message Withdraw(List<Book> selection) => new($"{selection.Count} withdrawn");
}

// A read-only listing that declares a search box and a filters type — nothing else.
[UI("conformance/listing-filters"), Title("Books"), PageSize(50)]
public class FilteredBooks : IListing<Book>, Mateu.Uidl.ISearchable, IFilterable<BookFilters>
{
    public ListingData<Book> Search(SearchRequest request) => ListingData.From(Books.All());
}

// A listing that is navigable: the id column becomes the link to the record.
[UI("conformance/listing-navigable"), Title("Books")]
public class NavigableBooks : IListing<Book>, INavigable<Book, string>
{
    public ListingData<Book> Search(SearchRequest request) => ListingData.From(Books.All());
    public Book View(string id) => Books.All()[0];
}

// What a listing says over its rows is said when it is navigable too: subtitle and banner.
[UI("conformance/listing-navigable-header"), Title("Books")]
public class NavigableBooksWithHeader : NavigableBooks, ISubtitleSupplier, IBannerSupplier
{
    public string Subtitle() => "Two on loan";

    public IReadOnlyList<PageBanner> Banners() => [new PageBanner(BannerTheme.Info, "Stocktaking", "On Friday")];
}

// A sale: grouped by region, totals over amount and a count over invoice.
public class Sale
{
    public string Id { get; set; } = "";
    [GroupBy] public string Region { get; set; } = "";
    [Aggregate(AggregateFunction.Sum)] public double Amount { get; set; }
    [Aggregate(AggregateFunction.Count)] public string? Invoice { get; set; }
}

// A CRUD whose columns carry aggregates and whose rows group by a column.
[UI("conformance/crud-grouped"), Title("Sales")]
public class SalesCrud : Crud<Sale>
{
    public override IEnumerable<Sale> Fetch(string? search) =>
    [
        new() { Id = "1", Region = "North", Amount = 100.0, Invoice = "F-1" },
        new() { Id = "2", Region = "South", Amount = 50.0, Invoice = "F-2" },
        new() { Id = "3", Region = "North", Amount = 25.0, Invoice = "F-3" },
    ];
    public override Sale? Get(string id) => null;
    public override void Save(Sale sale) { }
    public override void Delete(string id) { }
}

public enum Tone { calm, loud }

// One column per basic type: what each becomes on a listing.
public class Measurement
{
    public string Label { get; set; } = "";
    public int Count { get; set; }
    public double Amount { get; set; }
    public bool Active { get; set; }
    public DateOnly? Day { get; set; }
    public DateTime? At { get; set; }
    public Tone Tone { get; set; }
}

// A bare listing whose row carries every basic type: the column mapping, pinned.
[UI("conformance/listing-columns"), Title("Measurements")]
public class MeasurementsListing : IListing<Measurement>
{
    public ListingData<Measurement> Search(SearchRequest request) => ListingData.From(new List<Measurement>());
}

/// <summary>The canonical header's previous/next record links (PageMetadataDto.PeerNav).</summary>
[UI("conformance/peer-nav"), Title("Record 2")]
public class PeerNavPage : IPeerNavigationSupplier
{
    public string? Name { get; set; } = "Two";

    public PeerNav? Peers() => new("Record 1", "/records/1", "Record 3", "/records/3");
}

/// <summary>The content slot of an app that declares only menu items (request.json: the
/// "_no_home_route" sentinel loaded against the app type).</summary>
[UI("conformance/app-no-home"), App("No home app")]
public class NoHomeApp
{
    [MenuItem("Orders")]
    public void Orders() { }
}

/// <summary>A card menu authored in code: a group shown as CARDS, each entry a card with its
/// description, its own entries the card's actions — mirrors the Java CardMenuApp fixture.</summary>
[UI("conformance/card-menu"), App("Card menu")]
public class CardMenuApp : IAppSupplier
{
    public AppShell GetApp() => new("Card menu", new List<MenuItemDto>
    {
        new("Bookings", "/b", "")
        {
            Display = "cards",
            Submenus = new List<MenuItemDto>
            {
                new("Reservations", "/b/r", "") { Description = "Search and modify reservations" },
            },
        },
        new("Plain", "/plain", ""),
    })
    {
        HomeRoute = "/plain",
        Variant = AppVariant.HamburgerMenu,
    };
}

/// <summary>The app-level shell extras as flags: command center, notification bell, global search.</summary>
[UI("conformance/app-extras"), App("Extras app", CommandCenter = true)]
public class ExtrasApp : INotificationsSupplier, IGlobalSearchSupplier
{
    [MenuItem("Home")]
    public void Home() { }

    public IReadOnlyList<AppNotification> Notifications() => [];

    public void MarkNotificationsRead(IReadOnlyList<string> ids) { }

    public IReadOnlyList<GlobalSearchResult> GlobalSearch(string searchText) => [];
}

/// <summary>The welcome banner: a centered HeroSection whose title falls back to the page title.</summary>
[UI("conformance/welcome-banner"), Title("Onboarding"), WelcomeBanner(Subtitle = "Three steps and you are done")]
public class WelcomeBannerPage
{
    public string? Name { get; set; } = "";
}

// The sign-up wizard whose completion is refused with an error Message: it stays on its step.
// .NET's completion (OnNext) answers nothing, so the refusal is BeforeStepNavigate's — the hook
// every completion passes through, whose answer becomes the response.
[UI("conformance/wizard-completion-error"), Title("Sign up")]
public class RefusedSignUpWizard : SignUpWizard
{
    public override object? BeforeStepNavigate(int from, int to) =>
        to == 3 ? Message.Error("No seats left on that plan.") : null;
}

// A listing with capabilities that has a figure and a button of its own.
[UI("conformance/listing-own-actions"), Title("Books")]
public class OwnActionBooks : NavigableBooks
{
    [Kpi("On loan")] public int OnLoan { get; set; } = 2;

    [Toolbar] public Message Stocktake() => Message.Success("Counted");
}

// A completion that says two things: done all the same.
[UI("conformance/wizard-completed"), Title("Sign up")]
public class CompletedSignUpWizard : SignUpWizard
{
    public override object? Completion() =>
        new object[] { Message.Success("Welcome"), Message.Warning("Confirm your email") };
}

// What a step declares (Java's RulesWizard): rules, a veto, a button of its own and one of the page.
[UI("conformance/wizard-rules"), Title("Rules")]
public class RulesWizard : Wizard
{
    [Step(1)] public string? Kind { get; set; }
    [Step(1), Required, Hidden("state.kind != 'x'")] public string? Reason { get; set; }
    [Step(1), Disabled("state.kind == 'x'")] public string? Code { get; set; }
    [Step(1)] public Button Check { get; set; } = new("Check it", "checkIt");
    [Step(2)] public string? City { get; set; }
    [Step(3)] public string? Reference { get; set; }

    public override string? CompletionActionLabel => "Join";
    public override string CompletionActionId => "join";
    public override Message Complete() => new("done");
    public override string? StepTitle(int step) => step switch { 1 => "First", 2 => "Where", _ => "Thanks" };
    public override object? BeforeStepNavigate(int from, int to) => Kind == "stay" ? this : null;

    public Message CheckIt() => Message.Success($"Checked {Kind}");

    [Toolbar("Help")]
    public Message Help() => Message.Success("Help is on the way");
}

// A plain listing whose bulk method has no [Label]: Java labels it with the bare method name.
[UI("conformance/bulk-actions-unlabeled"), Title("Books")]
public class UnlabeledBulkBooks : IListing<Book>
{
    public ListingData<Book> Search(SearchRequest request) => ListingData.From(Books.All());

    [ListToolbarButton]
    public Message MarkRead(List<Book> selection) => new($"{selection.Count} marked");
}

// A three-step wizard: two data steps and the read-only result screen; the case pins step 1.
[UI("conformance/wizard"), Title("Sign up")]
public class SignUpWizard : Wizard
{
    [Step(1), Required] public string? Email { get; set; }
    [Step(2)] public int Seats { get; set; } = 1;
    [Step(3)] public string? Reference { get; set; }

    public override string? CompletionActionLabel => "Sign up";
    // Java's completion is the @WizardCompletionAction method signUp
    public override string CompletionActionId => "signUp";
    public override Message Complete() => new("done");

    // Java names a step after its field (account / plan / done)
    public override string? StepTitle(int step) => step switch
    {
        1 => "Account",
        2 => "Plan",
        3 => "Done",
        _ => null,
    };
}

// The sign-up wizard laid out as an accordion (Java's @WizardLayout(ACCORDION)); the case pins
// step 2: Account collapsed and read-only, Plan open, Done disabled.
[UI("conformance/wizard-accordion"), Title("Sign up"), WizardLayout("accordion")]
public class AccordionSignUpWizard : SignUpWizard;

// The sign-up wizard laid out accumulative (Java's @WizardLayout(ACCUMULATIVE)); the case pins
// step 2: the "Previous answers" recap of the account step above the plan step.
[UI("conformance/wizard-accumulative"), Title("Sign up"), WizardLayout("accumulative")]
public class AccumulativeSignUpWizard : SignUpWizard;

// Options from a REST endpoint: one field declares the request inline, the other names a
// catalogue source by ref.
[UI("conformance/rest-source"), Title("Shipping")]
public class RestSourceForm
{
    [RestOptions("https://api.example.com/countries?q=${state.country}",
        ItemsPath = "items", ValuePath = "code", LabelPath = "name")]
    public string? Country { get; set; }

    [RestOptions(Source = "currencies")]
    public string? Currency { get; set; }
}

// ── Ports 3 ──────────────────────────────────────────────────────────────────────────────────

[UI("conformance/focus-command"), Title("Till")]
public class FocusTill
{
    public string Product { get; set; } = "Coffee";
    public int Amount { get; set; } = 1;

    [Action]
    public object AddLine() => new List<object>
    {
        new Message("Line added", MessageVariant.Success) { Duration = 3000, Position = null },
        UICommandDto.Focus("amount"),
    };
}

[UI("conformance/allow-custom-value"), Title("Mail")]
public class Mail
{
    [Stereotype("combobox"), AllowCustomValue] public string Subject { get; set; } = "Hello";
    [Stereotype("combobox")] public string Closed { get; set; } = "Hello";
}

public class Lodger
{
    public string Name { get; set; } = "";
}

[UI("conformance/fixed-rows-field"), Title("Stay")]
public class FixedRows
{
    [NotCreatable, NotDeletable] public List<Lodger> Guests { get; set; } = [new() { Name = "Ann" }];
    public List<Lodger> Visitors { get; set; } = [new() { Name = "Bob" }];
}

public class OverdueStay : IBannerSupplier
{
    public string Id { get; set; } = "1";
    public string Guest { get; set; } = "Ann";

    public IReadOnlyList<PageBanner> Banners() => [new PageBanner(BannerTheme.Warning, "Overdue", "Since May")];

    [Button] public Message Pay() => new($"paid {Guest}");
    [Toolbar] public Message Send() => new($"sent {Guest}");

    public override string ToString() => $"Stay {Id}";
}

[UI("conformance/record-page-banner-buttons"), Title("Stays")]
public class OverdueStays : IListing<Book>, INavigable<OverdueStay, string>
{
    public ListingData<Book> Search(SearchRequest request) => ListingData.From(Books.All());
    public OverdueStay View(string id) => new();
}

[UI("conformance/split-listing"), Title("Books"), SplitCrud]
public class SplitBooks : NavigableBooks;

// ── Second requests: what an ACTION answers, not what a first load draws ──────────────────────

/// <summary>Two messages (a success toast with an explicit duration, an error — sticky, duration
/// 0) and a navigation command.</summary>
[UI("conformance/action-effects"), Title("Action effects")]
public class ActionEffectsPage
{
    public string? Name { get; set; } = "Ada";

    [Action]
    public object Confirm() => new List<object>
    {
        new Message("Saved", MessageVariant.Success, "Done") { Duration = 4000 },
        new Message("Could not notify the warehouse", MessageVariant.Error, "Warehouse") { Duration = 4000 },
        "/conformance/simple-form",
    };
}

/// <summary>The [ActionOptions] knobs (action-extras): a streamed background action, a
/// confirmation with its texts, a link, a client script, a custom event and a busy label.</summary>
[UI("conformance/action-extras"), Title("Action extras")]
public class ActionExtrasPage
{
    public string? Name { get; set; } = "Ada";

    // ONE action carrying every knob (Java's @Action order is the JVM's, unspecified)
    [Action, ActionOptions(Sse = true, Background = true, ConfirmationRequired = true,
        ConfirmationTitle = "Delete?", ConfirmationMessage = "It cannot be undone",
        ConfirmationText = "Delete", ConfirmationDenialText = "Keep", Href = "https://mateu.io",
        Js = "console.log('hi')", CustomEventName = "order-picked", BusyLabel = "Working…")]
    public Message Act() => new("Done");
}

/// <summary>An app shell's presentation knobs (app-branding). A [MenuItem] named Home stands in for
/// Java's `@Menu String home` leaf.</summary>
[UI("conformance/app-branding"), App("Branded app", Layout = "SPLIT", AccentColor = "#00796b",
    AskLabel = "Ask Mateu", AskIcon = "vaadin:question", DefaultColorScheme = ColorScheme.Dark)]
public class BrandedApp
{
    [MenuItem("Home")]
    public void Home() { }
}

/// <summary>A record master's way back up (app-back-link): one "← Records" link to the screen above
/// the app instead of the breadcrumb trail. A [MenuItem] named Overview stands in for Java's
/// `@Menu String overview` leaf.</summary>
[UI("conformance/app-back-link"), App("Record", BackLink = BackLink.Parent), Title("Record")]
public class BackLinkApp
{
    [MenuItem("Overview")]
    public void Overview() { }
}

/// <summary>A page that turns the automatic breadcrumb trail off (page-no-breadcrumbs).</summary>
[UI("conformance/page-no-breadcrumbs"), Title("Welcome"), NoBreadcrumbs]
public class PageNoBreadcrumbs
{
    public string? Name { get; set; }
}

/// <summary>A page that declares its own breadcrumb trail (page-breadcrumbs).</summary>
[UI("conformance/page-breadcrumbs"), Title("Order 7"), Breadcrumb("Home", "/"), Breadcrumb("Orders", "/orders")]
public class PageBreadcrumbs
{
    public string? Name { get; set; }
}

/// <summary>A record master offering "← Parent", bound in code to conformance/bl-chain/:customerId
/// with a child `orders` route (page-back-link-chain): the pages under it carry no trail.</summary>
[App("Back link chain master", BackLink = BackLink.Parent)]
public class BackLinkChainMaster
{
    public string? CustomerId { get; set; }
}

/// <summary>The master's `orders` tab (page-back-link-chain): its page says noBreadcrumbs.</summary>
public class BackLinkChainTab
{
    public string? Note { get; set; } = "orders";
}

// ── Routed tabs: a record master whose registry children are its tabs (routed-tabs-*) ─────────

/// <summary>A record master with no menu of its own: its registry children are its tabs.</summary>
[App("Customer", Variant = AppVariant.Tabs)]
public class RtCustomerMaster
{
    public string? CustomerId { get; set; }
}

/// <summary>Labelled by its title, which its page does not repeat.</summary>
[Title("Orders")]
public class RtOrdersTab
{
    public string? CustomerId { get; set; }
    public string? Note { get; set; } = "orders";
}

/// <summary>No title: labelled by its route segment.</summary>
public class RtNotesTab
{
    public string? CustomerId { get; set; }
    public string? Text { get; set; } = "notes";
}

/// <summary>A master naming its default tab (DefaultChild = "notes").</summary>
[App("Supplier", Variant = AppVariant.Tabs)]
public class RtSupplierMaster
{
    public string? SupplierId { get; set; }
}

/// <summary>In-page tabs that are URLs ([Tab(Key)]); a tab whose flag is off (Show) is not offered.</summary>
[Title("Network")]
public class RtVcnPage
{
    public string? Id { get; set; }
    [Tab("Subnets", Key = "subnets")] public string? SubnetsNote { get; set; } = "subnets";
    [Tab("Gateways", Key = "gateways")] public string? GatewaysNote { get; set; } = "gateways";
    [Tab("Simulator", Key = "simulator", Show = "simulator")] public string? SimulatorNote { get; set; } = "simulator";
}

/// <summary>A master whose tab is a CRUD of the customer's orders (routed-tabs-crud-*).</summary>
[App("Account", Variant = AppVariant.Tabs)]
public class RtAccountMaster
{
    public string? CustomerId { get; set; }
}

public class RtOrder
{
    public string Id { get; set; } = "";
    public string? CustomerId { get; set; }
    public string? Status { get; set; }

    public override string ToString() => string.IsNullOrEmpty(Id) ? "New order" : $"Order {Id}";
}

/// <summary>The orders of ONE customer, the one the route names.</summary>
[Title("Orders")]
public class RtAccountOrders : Crud<RtOrder>
{
    private static readonly List<RtOrder> Store =
    [
        new() { Id = "7-1", CustomerId = "7", Status = "OPEN" },
        new() { Id = "7-2", CustomerId = "7", Status = "SHIPPED" },
        new() { Id = "8-1", CustomerId = "8", Status = "OPEN" },
    ];

    public string? CustomerId { get; set; }

    public override IEnumerable<RtOrder> Fetch(string? search) =>
        Store.Where(o => CustomerId is null || o.CustomerId == CustomerId);
    public override RtOrder? Get(string id) => Store.FirstOrDefault(o => o.Id == id);
    public override void Save(RtOrder order) { }
    public override void Delete(string id) { }
}

// ── [Subresource]: a record's sub-listings stacked in its tabs (subresource-*) ─────────────────

public class RtNetItem
{
    public string Id { get; set; } = "";
    public string? VcnId { get; set; }

    public override string ToString() => string.IsNullOrEmpty(Id) ? "New item" : Id;
}

/// <summary>The listings of one VCN: the one its VcnId names.</summary>
public abstract class RtItemsOfVcn : Crud<RtNetItem>
{
    public string? VcnId { get; set; }

    protected abstract IReadOnlyList<RtNetItem> Items();

    public override IEnumerable<RtNetItem> Fetch(string? search) => Items().Where(i => i.VcnId == VcnId);
    public override RtNetItem? Get(string id) => Items().FirstOrDefault(i => i.Id == id);
    public override void Save(RtNetItem item) { }
    public override void Delete(string id) { }
}

[Title("Internet gateways")]
public class RtInternetGateways : RtItemsOfVcn
{
    protected override IReadOnlyList<RtNetItem> Items() => [new() { Id = "ig1", VcnId = "7" }];
}

[Title("NAT gateways")]
public class RtNatGateways : RtItemsOfVcn
{
    protected override IReadOnlyList<RtNetItem> Items() =>
        [new() { Id = "nat1", VcnId = "7" }, new() { Id = "nat2", VcnId = "8" }];
}

[Title("Subnets")]
public class RtSubnets : RtItemsOfVcn
{
    protected override IReadOnlyList<RtNetItem> Items() =>
    [
        new() { Id = "s1", VcnId = "7" }, new() { Id = "s2", VcnId = "7" },
        new() { Id = "s3", VcnId = "7" }, new() { Id = "s4", VcnId = "8" },
    ];
}

/// <summary>Details, then Gateways (two listings stacked in their order) and Subnets (eager).</summary>
[Title("VCN")]
public class RtVcnDetail
{
    [ReadOnly] public string? Id { get; set; }
    [Tab("Details", Key = "details")] public string? Cidr { get; set; } = "10.0.0.0/16";
    [Subresource(Tab = "gateways", Order = 2, Context = ["vcnId=id"])] public RtNatGateways? Nat { get; set; }
    [Subresource(Tab = "gateways", Order = 1, Help = "Gateways to the internet", Context = ["vcnId=id"])]
    public RtInternetGateways? Internet { get; set; }
    [Subresource(Tab = "subnets", Load = SubresourceLoad.Eager, Context = ["vcnId=id"])] public RtSubnets? Subnets { get; set; }
}

/// <summary>Nothing editable but a sub-resource: still a form, rendering its island.</summary>
[Title("Only subnets")]
public class RtOnlySubnets
{
    [ReadOnly] public string? Id { get; set; }
    [Subresource] public RtSubnets? Subnets { get; set; }
}

/// <summary>An [Inline] orchestrator with no route of its own fails where the cause is.</summary>
[Title("Trap")]
public class RtInlineTrap
{
    public string? Name { get; set; }
    [Inline] public RtNatGateways? Nat { get; set; }
}

/// <summary>Deep nesting (nested-tab-keys, nested-form-action-deep): a record whose tab holds
/// sub-tabs whose level has its own action bar and a grid. /conformance/nested/hotel/42/conditions/prices
/// opens Conditions AND Prices; the level's action runs on it with its own grid's selection.</summary>
[Title("Hotel")]
public class NtHotel
{
    public string? Id { get; set; }
    [Tab("General", Key = "general")] public string? Name { get; set; } = "Hotel 42";
    [Tab("Conditions", Key = "conditions")] public NtConditions Conditions { get; set; } = new();
}

public class NtConditions
{
    [Tab("Prices", Key = "prices")] public NtPrices Prices { get; set; } = new();
    [Tab("Offers", Key = "offers")] public string? Offers { get; set; } = "none";
}

public class NtPrices
{
    public string? Season { get; set; } = "High";
    public List<NtRate> Rates { get; set; } = [new() { Code = "BAR", Price = 120 }];

    [Toolbar]
    public Message ApplyRate([SelectedRows("rates")] List<NtRate> selected)
    {
        var picked = selected.Select(r => r.Code).ToList();
        return new Message($"Applied [{string.Join(", ", picked)}] in {Season}");
    }
}

public class NtRate
{
    public string? Code { get; set; }
    public int Price { get; set; }
}

/// <summary>Record editing across levels (lazy-tab, bound-dialog): a record whose Prices level edits
/// its room rates in a dialog BOUND to the host's state, and whose Allotment tab is built on open
/// (its level travels as a lazy island). Names as Java's (they reach the wire).</summary>
[Title("Hotel")]
public class W1Hotel
{
    public string? Id { get; set; }
    [Tab("Prices", Key = "prices")] public W1Prices Prices { get; set; } = new();
    [Tab("Allotment", Key = "allotment", Load = TabLoad.OnOpen)] public W1Allotment Allotment { get; set; } = new();
}

public class W1Prices
{
    public string? Season { get; set; } = "High";
    public W1RoomRates RoomRates { get; set; } = new();

    [Toolbar]
    public Dialog EditRates() => new()
    {
        // Java's builder leaves the header's close button off
        HeaderTitle = "Edit rates", Bind = "roomRates", Content = new EmbeddedView(RoomRates), CloseButtonOnHeader = false,
    };
}

public class W1RoomRates
{
    public int DoubleRoom { get; set; } = 120;
    public int SingleRoom { get; set; } = 90;
}

public class W1Allotment
{
    public int Released { get; set; }
}

/// <summary>record-edit-in-place: the plain CRUD whose record page is its editor.</summary>
[UI("conformance/crud-in-place"), Title("Products"), RecordPage(EditInPlace = true)]
public class InPlaceProductsCrud : ProductsCrud;

/// <summary>The routed-tabs chains, authored in code (Java's RoutedTabsRoutes).</summary>
public class RoutedTabsRoutes : IRouteEntrySupplier
{
    private static readonly Dictionary<string, object?> None = new();

    public IReadOnlyList<RouteEntry> Routes() =>
    [
        new("conformance/rt/customers/:customerId", null, typeof(RtCustomerMaster).FullName, None, None,
            Children:
            [
                RouteEntry.Of("orders", typeof(RtOrdersTab).FullName!),
                RouteEntry.Of("notes", typeof(RtNotesTab).FullName!),
                RouteEntry.Of("audit", typeof(RtNotesTab).FullName!) with { Show = "audit" },
            ]),
        new RouteEntry("conformance/rt/suppliers/:supplierId", null, typeof(RtSupplierMaster).FullName, None, None,
            Children:
            [
                RouteEntry.Of("orders", typeof(RtOrdersTab).FullName!),
                RouteEntry.Of("notes", typeof(RtNotesTab).FullName!),
            ]) { DefaultChild = "notes" },
        RouteEntry.Of("conformance/rt/vcn/:id", typeof(RtVcnPage).FullName!),
        new("conformance/rt/accounts/:customerId", null, typeof(RtAccountMaster).FullName, None, None,
            Children: [RouteEntry.Of("orders", typeof(RtAccountOrders).FullName!)]),
        RouteEntry.Of("conformance/rt/net/:id", typeof(RtVcnDetail).FullName!),
        RouteEntry.Of("conformance/rt/only/:id", typeof(RtOnlySubnets).FullName!),
        RouteEntry.Of("conformance/rt/trap", typeof(RtInlineTrap).FullName!),
        RouteEntry.Of("conformance/nested/hotel/:id", typeof(NtHotel).FullName!),
        RouteEntry.Of("conformance/w1/hotel/:id", typeof(W1Hotel).FullName!),
    ];
}

/// <summary>The deployment's flags: audit and simulator are off, the rest unknown (on).</summary>
public class ConformanceFlags : IFeatureFlags
{
    public bool? IsEnabled(string flag) => flag is "audit" or "simulator" ? false : null;
}

/// <summary>The routes.yaml-equivalent chain of page-back-link-chain, authored in code (Java's
/// ConformanceRoutes).</summary>
public class ConformanceRoutes : IRouteEntrySupplier
{
    public IReadOnlyList<RouteEntry> Routes() =>
    [
        new("conformance/bl-chain/:customerId", null, typeof(BackLinkChainMaster).FullName,
            new Dictionary<string, object?>(), new Dictionary<string, object?>(),
            Children: [
                RouteEntry.Of("orders", typeof(BackLinkChainTab).FullName!),
                RouteEntry.Of("delivery", typeof(BackLinkChainDeliveryTab).FullName!),
            ]),
        new("conformance/bl-shell/:customerId", null, typeof(BackLinkShellMaster).FullName,
            new Dictionary<string, object?>(), new Dictionary<string, object?>(),
            Children: [RouteEntry.Of("orders", typeof(BackLinkChainTab).FullName!)]),
    ];
}

/// <summary>The master's `delivery` tab (page-back-link-chain-nested): a plain nested object drawn
/// as a sub-form in a card — its page, in the card's metadata, says noBreadcrumbs too.</summary>
public class BackLinkChainDeliveryTab
{
    public string? Note { get; set; } = "delivery";
    public DeliveryInfo Shipping { get; set; } = new();
}

/// <summary>A master whose "← Parent" link its CODE shell declares, with no [App(BackLink)]
/// (page-back-link-code-shell): the pages under it keep their trail, as Java's.</summary>
public class BackLinkShellMaster : IAppSupplier
{
    public string? CustomerId { get; set; }

    public AppShell GetApp() => new("Back link shell master", new List<MenuItemDto>()) { BackLink = BackLink.Parent };
}

/// <summary>The screen above the back-link app (app-back-link): its title labels the link.</summary>
[UI("conformance"), Title("Records")]
public class BackLinkParent
{
    public string? Name { get; set; }
}

/// <summary>Section options (section-options): the first section pinned, the second forced to one
/// column with a style on its content.</summary>
[UI("conformance/section-options"), Title("Section options")]
public class SectionOptionsForm
{
    [Section("Guests", Sticky = true)] public string? Lead { get; set; }
    public string? Second { get; set; }
    public string? Third { get; set; }
    public string? Fourth { get; set; }
    [Section("Notes", Columns = 1, Style = "gap: 0;")] public string? First { get; set; }
    public string? Other { get; set; }
    public string? More { get; set; }
    public string? Last { get; set; }
}

public class Employee
{
    public string Id { get; set; } = "";
    [MainFilter] public string Name { get; set; } = "";
    [HiddenInList] public string? Notes { get; set; }
    [HiddenInView] public string? SalaryBand { get; set; }
    [HiddenInEditor] public string? CreatedBy { get; set; }
    [HiddenInCreate] public string? Code { get; set; }

    public override string ToString() => string.IsNullOrWhiteSpace(Name) ? "New employee" : Name;
}

/// <summary>A crud whose entity hides fields per surface and names its main filter (crud-hidden-in,
/// -edit, -new).</summary>
[UI("conformance/crud-hidden-in"), Title("Employees")]
public class EmployeesCrud : Crud<Employee>
{
    private static readonly List<Employee> Store =
    [
        new() { Id = "E-1", Name = "Ada", Notes = "Likes tea", SalaryBand = "B2", CreatedBy = "admin", Code = "ADA" },
        new() { Id = "E-2", Name = "Grace", Notes = "Navy", SalaryBand = "B3", CreatedBy = "admin", Code = "GRC" },
    ];

    public override IEnumerable<Employee> Fetch(string? search) => Store;
    public override Employee? Get(string id) => Store.FirstOrDefault(e => e.Id == id);
    public override void Save(Employee employee) { }
    public override void Delete(string id) { }
}

public class Seat
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [HiddenInCreate, Range(100, 999)] public int? Code { get; set; }
    [HiddenInEditor, Range(1, 9)] public int? Quota { get; set; }

    public override string ToString() => string.IsNullOrWhiteSpace(Name) ? "New seat" : Name;
}

/// <summary>A crud whose hidden-in fields carry constraints: a form that does not render a field
/// sends no validation for it (crud-hidden-constraints-edit, -new).</summary>
[UI("conformance/crud-hidden-constraints"), Title("Seats")]
public class SeatsCrud : Crud<Seat>
{
    private static readonly List<Seat> Store = [new() { Id = "S-1", Name = "Front", Code = 101, Quota = 2 }];

    public override IEnumerable<Seat> Fetch(string? search) => Store;
    public override Seat? Get(string id) => Store.FirstOrDefault(e => e.Id == id);
    public override void Save(Seat seat) { }
    public override void Delete(string id) { }
}

/// <summary>A hero search page over a declarative listing with its own filters type
/// (hero-search-filters).</summary>
[UI("conformance/hero-search-filters"), Title("Books")]
public class HeroBooks : HeroSearch<BookFilters, Book>
{
    public override string? HeroTitle() => "Find a book";
    public override string? HeroSubtitle() => "Search the catalogue";
    public override ListingData<Book> Search(SearchRequest request) =>
        ListingData.From(Books.All());
}

/// <summary>An action that opens a dialog placed, draggable and resizable (dialog-placement).</summary>
[UI("conformance/dialog-placement"), Title("Dialog placement")]
public class DialogPlacementPage
{
    public string? Name { get; set; } = "Ada";

    [Action]
    public object OpenNotes() => new Dialog
    {
        HeaderTitle = "Notes",
        Content = new Text("Free text"),
        Top = "4rem",
        Left = "2rem",
        Draggable = true,
        Resizable = true,
        Width = "30rem",
        Height = "20rem",
        Modeless = true,
        CloseButtonOnHeader = true,
    };
}

/// <summary>An action that opens a drawer: an ADD fragment carrying the Drawer and its content.</summary>
[UI("conformance/drawer"), Title("Drawer")]
public class DrawerPage
{
    public string? Name { get; set; } = "Ada";

    [Action]
    public object OpenDetails() => new Drawer
    {
        HeaderTitle = "Details",
        Subtitle = "Read only",
        Content = new Text("Nothing to edit here"),
        Position = DrawerPosition.End,
    };
}

/// <summary>An action answered with an ActionPanel (a record's "Actions…"): an ADD fragment carrying
/// the panel with Overlay set.</summary>
[UI("conformance/action-panel-overlay"), Title("Order")]
public class ActionPanelOverlayPage
{
    public string? Code { get; set; } = "O-1001";

    [Action]
    public object Actions() => new ActionPanel
    {
        Label = "Order O-1001",
        HideUnpopulatedToggle = true,
        Categories =
        [
            new ActionPanelCategory("View")
            {
                Actions = [new ActionPanelItem("Notes", "notes") { Count = 3 }, new ActionPanelItem("Payments", "payments")],
            },
            new ActionPanelCategory("Go to") { Actions = [new ActionPanelItem("Customer", "customer")] },
        ],
    };
}

/// <summary>A save the server refuses: a validationRequired button, the required field empty.</summary>
[UI("conformance/rejected-save"), Title("Rejected save")]
public class RejectedSaveForm
{
    [Required] public string? Name { get; set; }

    [Button] public object Save() => new Message("Saved");
}

/// <summary>An action that fails unexpectedly: the error boundary's generic answer.</summary>
[UI("conformance/error-boundary"), Title("Error boundary")]
public class FailingActionPage
{
    public string? Name { get; set; } = "Ada";

    [Action]
    public object Explode() => throw new InvalidOperationException("database is down at db-01");
}

// A multilingual field ([Multilingual]): its languages (the main one first), how it is drawn and a
// required MAIN language; no translator registered, so no translate action.
[UI("conformance/multilingual-field"), Title("Multilingual field")]
public class MultilingualFieldForm
{
    [Multilingual(Languages = ["es", "en", "de"], Multiline = true)]
    [System.ComponentModel.DataAnnotations.Required]
    public Dictionary<string, string> Description { get; set; } = new() { ["es"] = "Mesa" };

    [Multilingual(Languages = ["en", "fr"], Translatable = false, AutoTranslate = true)]
    public Dictionary<string, string> Slogan { get; set; } = new();
}

// A field's own actions ([FieldAction]): two buttons on one field (the second's label is its
// method's name humanized), the view advertising both; the first answers what it was told.
[UI("conformance/field-actions"), Title("Field actions")]
public class FieldActionsForm
{
    [FieldAction(nameof(Review), Label = "Review", Icon = "vaadin:eye")]
    [FieldAction(nameof(CleanUp))]
    public string Description { get; set; } = "Draft";

    public string Note { get; set; } = "";

    public object Review(FieldActionEvent e) =>
        new Message($"{e.FieldId} | {e.Value} | {e.Language} | {e.Origin.Trigger}", MessageVariant.Success, "Review")
        {
            Duration = 4000,
        };

    public void CleanUp() => Description = "";
}

// Button groups (a split button and a dropdown), fluent, in a page toolbar and in content.
[UI("conformance/button-groups")]
public class ButtonGroupsPage : IComponentTreeSupplier
{
    public IComponent Component() => new Form
    {
        Title = "Button groups",
        Toolbar =
        [
            Button.Split(new Button("Publish", "publish") { ButtonStyle = "primary" }, new Button("Schedule", "schedule")),
            Button.Group("More", new Button("Print", "print"), new Button("Duplicate", "duplicate")),
        ],
        Content =
        [
            Button.Split(new Button("Save", "save"), new Button("Save as draft", "saveDraft")),
            Button.Group("Export", new Button("CSV", "exportCsv"), new Button("PDF", "exportPdf")),
        ],
    };

    public string? Style => null;
}

// Hierarchical actions (design §B): nested groups, a section, a separator, enabledWhen +
// disabledReason, visibleWhen, confirm, and a split button whose secondary item carries a section.
[UI("conformance/action-tree")]
public class ActionTreePage : IComponentTreeSupplier
{
    public IComponent Component() => new Form
    {
        Title = "Orders",
        Toolbar =
        [
            Button.Group("Documents",
                new Button("Invoice", "invoice")
                {
                    EnabledWhen = "state.status == 'OPEN'", DisabledReason = "Only open orders can be invoiced",
                },
                Button.Group("Print", new Button("Labels", "printLabels"), new Button("Delivery note", "printNote")),
                new ActionSection("Export",
                    new Button("CSV", "exportCsv"),
                    new Button("PDF", "exportPdf") { Confirm = "Export ${state.code} as PDF?" }),
                Button.Separator(),
                new Button("Archive", "archive") { VisibleWhen = "appState.role === 'admin'" }),
            new Button("Delete", "delete")
            {
                EnabledWhen = "selectionCount >= 1", DisabledReason = "Select at least one row",
                Confirm = "Delete ${selectionCount} rows?",
            },
        ],
        Content =
        [
            Button.Split(new Button("Save", "save"), new ActionSection("Close", new Button("Save and close", "saveAndClose"))),
        ],
    };

    public string? Style => null;

    public Message Invoice() => new("invoice");
    public Message PrintLabels() => new("printLabels");
    public Message PrintNote() => new("printNote");
    public Message ExportCsv() => new("exportCsv");
    public Message ExportPdf() => new("exportPdf");
    public Message Archive() => new("archive");
    public Message Delete() => new("delete");
    public Message Save() => new("save");
    public Message SaveAndClose() => new("saveAndClose");
}

// The generic fluent building blocks ported from Java (M-A5), in one component tree.
[UI("conformance/generic-components"), Title("Components")]
public class GenericComponentsPage : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Content =
        [
            new Breadcrumbs("Order 42") { Items = [new Breadcrumb("Home", "/"), new Breadcrumb("Orders", "/orders")] },
            new Icon("vaadin:plus-circle"),
            new Notification("The order was saved") { Title = "Saved" },
            new Element("order-chart")
            {
                Attributes = new Dictionary<string, string> { ["id"] = "chart", ["kind"] = "bar" },
                On = new Dictionary<string, string> { ["click"] = "drill" },
                Content = "loading",
            },
            new Tooltip("Total including taxes") { Wrapped = new Text("1250 EUR") },
            new Details { Summary = new Text("More"), Content = new Text("Delivery notes"), Opened = true },
            new SplitLayout(new Text("Master"), new Text("Detail"))
            {
                Orientation = Orientation.Vertical, Variant = SplitLayoutVariant.Small,
            },
            new ConfirmDialog
            {
                Header = "Delete order?", Content = new Text("This cannot be undone"), CanCancel = true,
                ConfirmText = "Delete", ConfirmActionId = "deleteOrder", CancelActionId = "keepOrder",
            },
        ],
    };

    public string? Style => null;
}

// The calendar's year and rolling views (calendar-views, 3.4): a calendar on the Rolling view (seven
// days from a fixed anchor, a 14-day Past window, its views and the drill-down action) and a bare one
// on the Year view. Fixed dates: nothing depends on today.
[UI("conformance/calendar-views"), Title("Restrictions")]
public class CalendarViewsPage : IComponentTreeSupplier
{
    public IComponent Component() => new Form
    {
        Title = "Restrictions",
        Content =
        [
            new Calendar
            {
                Month = new DateOnly(2027, 3, 10),
                View = CalendarView.Rolling,
                Views = [CalendarView.Rolling, CalendarView.Past, CalendarView.Year, CalendarView.Month],
                Events =
                [
                    new CalendarEvent
                    {
                        Id = "min-stay", Title = "Min stay 2", Date = new DateOnly(2027, 3, 12),
                        ActionId = "openRestriction",
                    },
                ],
                Days = [new CalendarDay(new DateOnly(2027, 3, 12), "Min 2", "warning")],
                DayActionId = "openDay",
                RollingDays = 7,
                PastDays = 14,
                ViewActionId = "switchCalendarView",
            },
            new Calendar { Month = new DateOnly(2027, 1, 1), View = CalendarView.Year },
        ],
    };

    public string? Style => null;
}

// The last component types that used to be Java-only, in one component tree (more-components).
[UI("conformance/more-components"), Title("More components")]
public class MoreComponentsPage : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Content =
        [
            new BoardLayout
            {
                Id = "board",
                Rows = [new BoardLayoutRow { Content = [
                    new BoardLayoutItem { Content = new Text("Sales"), BoardCols = 2 },
                    new BoardLayoutItem { Content = new Text("Stock"), BoardCols = 1 }] }],
            },
            new CarouselLayout
            {
                Id = "carousel", Content = [new Text("Slide 1"), new Text("Slide 2")],
                Auto = true, Duration = 4000, Dots = true, Loop = true,
            },
            new Container { Content = new Text("Contained") },
            new FullWidth { Content = new Text("Wide") },
            new Scroller { Content = new Text("Scrolled"), Style = "height: 10rem" },
            new FormItem { Id = "item", Content = [new Text("Field")] },
            new FormSubSection("Address") { Content = [new Text("Street")] },
            new MasterDetailLayout(new Text("Master")) { Id = "md", Detail = new Text("Detail") },
            new ContextMenu
            {
                Menu = [new MenuOption("Orders") { Path = "/orders" }],
                Wrapped = new Text("Right click me"), ActivateOnLeftClick = true,
            },
            new DirectoryMenu
            {
                Menu = [new MenuOption("Sales") { Path = "/sales", Submenu = [new MenuOption("Orders") { Path = "/sales/orders" }] }],
            },
            new MenuBar { Options = [new MenuOption("Home") { Path = "/home" }, new MenuOption("Help") { Path = "/help" }] },
            new Grid
            {
                Id = "grid",
                Content =
                [
                    new GridColumn { Id = "name", Label = "Name" },
                    new GridGroupColumn("Occupancy")
                    {
                        Id = "occupancy",
                        Columns =
                        [
                            new GridColumn { Id = "adults", Label = "Adults", DataType = "integer" },
                            new GridColumn { Id = "children", Label = "Children", DataType = "integer" },
                        ],
                    },
                ],
                Rows = [new Dictionary<string, object> { ["name"] = "Ada", ["adults"] = 2, ["children"] = 1 }],
                Tree = true, Expanded = true, RowStripes = true,
            },
            new Chat("/chat/sse"),
            new MessageList { Id = "messages", Items = [new MessageListItem("Hello", "Ada")] },
            new MessageInput("send") { Id = "input" },
            new NotFound { Title = "Not here", Message = "That page does not exist", BackRoute = "/", BackLabel = "Home" },
            new VirtualList { Content = [new Text("Row 1"), new Text("Row 2")] },
            new CookieConsent { Message = "We use cookies", Dismiss = "OK", Position = CookieConsentPosition.Bottom },
            new FormEditor("{}"),
            new Workflow("<bpmn/>"),
        ],
    };

    public string? Style => null;
}

// Every trigger kind a view can declare (M-A5): a periodic OnLoad refresh, OnSuccess/OnError of
// another action, OnValueChange of one field, and a [SubscribeTo] on the global bus.
[UI("conformance/triggers"), Title("Triggers")]
[Trigger(TriggerType.OnLoad, "refresh", TimeoutMillis = 5000, Times = 0, Background = true)]
[Trigger(TriggerType.OnSuccess, "reload", CalledActionId = "save")]
[Trigger(TriggerType.OnError, "notifyFailure", CalledActionId = "save")]
[Trigger(TriggerType.OnValueChange, "recalculate", PropertyName = "quantity")]
[SubscribeTo("order-saved", "reload")]
public class TriggersForm
{
    public int Quantity { get; set; } = 1;

    public void Refresh() { }
    public void Reload() { }
    public void Save() { }
    public void NotifyFailure() { }
    public void Recalculate() { }
}

// Field help text and slider bounds on a reflected form (M-A5): [Help] travels as description.
[UI("conformance/field-help"), Title("Field help")]
public class FieldHelpForm
{
    [Help("We never share it")]
    public string Email { get; set; } = "";

    [SliderMin(10), SliderMax(50)]
    public int Volume { get; set; } = 20;
}

// The input hints of a fluent FormField (M-A5).
[UI("conformance/field-hints"), Title("Field hints")]
public class FieldHintsPage : IComponentTreeSupplier
{
    public IComponent Component() => new FormField
    {
        FieldId = "amount", Label = "Amount", DataType = "number", Placeholder = "0.00",
        Description = "Including taxes", Autofocus = true, Step = 0.5, SliderMin = 10, SliderMax = 50,
    };

    public string? Style => null;
}

// A page toolbar action (M-A5): [Toolbar] → the header toolbar.
[UI("conformance/page-toolbar"), Title("Page toolbar")]
public class PageToolbarForm
{
    public string Name { get; set; } = "Ada";

    [Toolbar("Publish now", ButtonStyle = "primary")]
    public void Publish() { }
}

/// <summary>A grid field whose row type has a [Details] property and whose row editor is customised
/// with [DetailForm] (grid-field-detail).</summary>
[UI("conformance/grid-field-detail"), Title("Order lines")]
public class GridFieldDetail
{
    [DetailForm(Position = "bottom", Columns = 1, Style = "padding: 1rem;", Theme = "compact",
        MinHeightWhenDetailVisible = "20rem")]
    public List<ConformanceLineRow> Lines { get; set; } = [new() { Product = "Desk", Notes = "Oak" }];
}

public class ConformanceLineRow
{
    public string Product { get; set; } = "";

    [Details]
    public string Notes { get; set; } = "";
}

/// <summary>Where a list's rows are edited when nothing is declared (grid-field-in-place).</summary>
[UI("conformance/grid-field-in-place"), Title("Invoice lines")]
public class GridFieldInPlace
{
    public List<InvoiceLineRow> Lines { get; set; } = [new()];

    public List<InvoicePartyRow> Parties { get; set; } = [new()];
}

public enum InvoiceLineKind { ROOM, MINIBAR }

public class InvoiceLineRow
{
    [Hidden] public string Id { get; set; } = "l1";
    [Required] public string Concept { get; set; } = "Double room";
    public InvoiceLineKind Kind { get; set; } = InvoiceLineKind.ROOM;
    [Range(1, double.PositiveInfinity)] public int Quantity { get; set; } = 2;
    public bool Invoiced { get; set; } = true;
    [ReadOnly] public string Total { get; set; } = "240";
}

public class InvoicePartyRow
{
    [Required] public string Name { get; set; } = "Ada";
    public string TaxId { get; set; } = "X1";
    public string Street { get; set; } = "Mayor 1";
    public string City { get; set; } = "Palma";
    public string Postcode { get; set; } = "07001";
    public string Country { get; set; } = "ES";
}

/// <summary>Every option of the fluent listing the port did not carry before 3.0 GA, on one
/// listing (fluent-crudl-options).</summary>
[UI("conformance/fluent-crudl-options"), Title("Fluent listing options")]
public class FluentCrudlOptionsPage : IComponentTreeSupplier
{
    public IComponent Component() => new ListingComponent
    {
        Id = "orders",
        Title = "Orders",
        ListingType = "card",
        Columns = [new ListingColumn("customer", "Customer") { DataType = "string" }],
        Toolbar = [new Button("Export", "export")],
        Size = 3,
        InitialPage = 2,
        Header = [new Text("Head")],
        Footer = [new Text("Foot")],
        PreSearch = [new Text("Search to start")],
        DetailPath = "notes",
        UseButtonForDetail = true,
        LazyColumnRendering = true,
        LazyLoading = true,
        InfiniteScrolling = true,
        VaadinGridCellBackground = "#fafafa",
        VaadinGridCellPadding = "4px",
        OnRowSelectionChangedActionId = "rowsChanged",
        ContentHeight = "20rem",
        SearchOnEnter = false,
        AutoFocusOnSearchText = false,
        GroupBy = "status",
        GroupActions = [new Button("Close group", "closeGroup")],
        RowStatusField = "status",
        DragType = "order",
        RowsSelectionEnabled = true,
    };

    public string? Style => null;
}

// ── Nested data objects (inline-form, inline-form-action) ─────────────────────────────────────

/// <summary>A nested data object shown [Inline]: a toolbar method (an action with a shortcut, not
/// validated) and a button method (validated).</summary>
public class SupplierInfo
{
    public string? Name { get; set; } = "Acme";
    public string? Email { get; set; } = "sales@acme.test";

    [Toolbar, Action, Shortcut("ctrl+alt+v")]
    public Message Verify() => Message.Success($"Verified {Name}");

    [Button]
    public Message Contact() => Message.Success($"Contacting {Email}");
}

/// <summary>A nested data object without [Inline]: a sub-form.</summary>
public class DeliveryInfo
{
    public string? City { get; set; } = "Palma";
    public int Days { get; set; } = 3;
}

/// <summary>The town: a lookup two forms down.</summary>
public class StockAddress
{
    public string? Street { get; set; } = "Main st";
    [Lookup] public string? Town { get; set; } = "PMI";
}

/// <summary>A nested data object with a lookup and another object with one.</summary>
public class StockSupplier
{
    public string? Name { get; set; } = "Acme";
    [Lookup] public string? City { get; set; } = "PMI";
    public StockAddress Address { get; set; } = new();
}

/// <summary>Lookups in nested forms (nested-lookup): the page declares the search of each under its
/// whole id (search-supplier-address-town).</summary>
[UI("conformance/nested-lookup"), Title("Nested lookup")]
public class NestedLookupForm
{
    public string? Reference { get; set; } = "ST-1";
    public StockSupplier Supplier { get; set; } = new();
}

/// <summary>An [Inline] nested object whose properties carry client-rule attributes.</summary>
public class ContactInfo
{
    [Hidden("state.reference == 'internal'")] public string? Phone { get; set; } = "600 000 000";
    [Disabled] public string? Email { get; set; } = "buyer@acme.test";
}

/// <summary>Client rules are the view's own properties' only (Java's RuleMapper): the [Inline]
/// nested object's get none (inline-form-rules).</summary>
[UI("conformance/inline-form-rules"), Title("Inline form rules")]
public class InlineFormRules
{
    [Disabled] public string? Reference { get; set; } = "PO-1";
    [Inline] public ContactInfo Contact { get; set; } = new();
}

/// <summary>A crud entity holding a plain nested data object (crud-nested-form, -action): its record
/// form draws it as a sub-form and ADVERTISES its nested-form-action-supplier-&lt;method&gt; actions,
/// which run on the nested object hydrated from the flattened state (Java's).</summary>
public class PurchaseOrder
{
    public string Id { get; set; } = "";
    public string? Reference { get; set; }
    public SupplierInfo Supplier { get; set; } = new();

    public override string ToString() => Reference ?? "";
}

[UI("conformance/crud-nested"), Title("Purchase orders")]
public class PurchaseOrdersCrud : Crud<PurchaseOrder>
{
    private static readonly List<PurchaseOrder> Store = [new() { Id = "PO-1", Reference = "Q3 restock" }];

    public override IEnumerable<PurchaseOrder> Fetch(string? search) => Store;
    public override PurchaseOrder? Get(string id) => Store.FirstOrDefault(e => e.Id == id);
    public override void Save(PurchaseOrder order) { }
    public override void Delete(string id) { }
}

/// <summary>Nested data objects in a form: one [Inline], one as a sub-form.</summary>
[UI("conformance/inline-form"), Title("Inline form")]
public class InlineForm
{
    [Section("Order")] public string? Reference { get; set; } = "PO-1";
    [Section("Supplier"), Inline] public SupplierInfo Supplier { get; set; } = new();
    [Section("Delivery")] public DeliveryInfo Delivery { get; set; } = new();
}

// ── page-suppliers / page-title / field-suppliers: the supplier interfaces ──────────────────────

[UI("conformance/page-suppliers"), Title("Declared title"), PageTitle("Declared tab title"), Subtitle("Declared subtitle")]
public class PageSuppliersPage : IPageTitleSupplier, ITitleSupplier, ISubtitleSupplier, IBannerSupplier,
    IHeaderBadgesSupplier, IToolbarSupplier, IButtonsSupplier, IPageWidthSupplier, ICommandSupplier
{
    public string? Name { get; set; } = "Ada";

    public void Refresh() { }

    public void Save() { }

    public string? PageTitle() => "Booking 42 — Hotel";

    public string? Title() => "Booking 42";

    public string? Subtitle() => "Arrives today";

    public IReadOnlyList<PageBanner> Banners() =>
        [new PageBanner(BannerTheme.Warning, "Overbooked", "Two rooms short") { Closeable = true, TimeoutSeconds = 30 }];

    public IReadOnlyList<Badge> HeaderBadges() => [new Badge { Text = "VIP" }, new Badge { Text = " " }];

    public IReadOnlyList<Button> Toolbar() => [new Button("Refresh", "refresh") { ButtonStyle = "primary" }];

    public IReadOnlyList<Button> Buttons() => [new Button("Save", "save")];

    public PageWidthStyle? PageWidth() => PageWidthStyle.FullWidth;

    public IReadOnlyList<UICommandDto> Commands() => [UICommandDto.Announce("Booking loaded")];
}

[UI("conformance/page-title"), PageTitle("Reports — Hotel"), PageWidth(PageWidthStyle.EdgeToEdge)]
public class PageTitlePage
{
    public string? Name { get; set; } = "Ada";
}

[UI("conformance/field-suppliers"), Title("Field suppliers")]
public class FieldSuppliersForm : ILabelSupplier, IDescriptionSupplier, IStyleSupplier, IStereotypeSupplier,
    IColspanSupplier, IDisabledSupplier, IRequiredSupplier, IReadOnlySupplier, IVisibilitySupplier
{
    public string? Name { get; set; } = "Ada";
    public string? Notes { get; set; } = "Quiet room";
    public string? Code { get; set; } = "X1";
    public string? Secret { get; set; } = "s";
    public string? Email { get; set; } = "ada@example.com";
    public string? Phone { get; set; } = "555";
    public string? City { get; set; } = "Palma";

    public string? Label(string memberName) => memberName == nameof(Name) ? "Guest name" : null;

    public string? Description(string memberName) => memberName == nameof(Notes) ? "Shown to housekeeping" : null;

    public string? Style(string memberName) => memberName == nameof(Code) ? "color: red;" : null;

    public string? Stereotype(string memberName) => memberName == nameof(Notes) ? "textarea" : null;

    public int Colspan(string memberName) => memberName == nameof(City) ? 2 : 0;

    public bool IsDisabled(string memberName) => memberName == nameof(Phone);

    public bool IsRequired(string memberName) => memberName == nameof(Email);

    public bool IsReadOnly(string memberName) => memberName == nameof(Code);

    public bool IsHidden(string memberName) => memberName == nameof(Secret);
}

// ── Wave 2 (date matrices): matrix-selection(-action), matrix-editor(-save), matrix-spreadsheet.
// Mirror Java's MatrixConformanceFixtures. Dates are fixed: nothing here depends on today.

public static class MatrixFixtureCells
{
    /// <summary>A cell of the strip: past before 4 May, closed 10–14 May, on request 20 May, an
    /// event 1 June.</summary>
    public static MatrixCell StripCell(DateOnly day)
    {
        if (day < new DateOnly(2026, 5, 4)) return new MatrixCell("") { Past = true };
        // the strip declares no layers: these values must not travel
        var cell = new MatrixCell("") { Values = new Dictionary<string, string> { ["cost"] = "LEAK" } };
        var weekend = day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday;
        if (day >= new DateOnly(2026, 5, 10) && day <= new DateOnly(2026, 5, 14))
            cell = cell with { Tone = "danger", Tooltip = "Closed" };
        else if (weekend)
            cell = cell with { Tone = "neutral" };
        if (day == new DateOnly(2026, 5, 20)) cell = cell with { Mark = "warning", Tooltip = "On request" };
        if (day == new DateOnly(2026, 6, 1)) cell = cell with { Icon = "star", Tooltip = "Trade fair" };
        return cell;
    }
}

[UI("conformance/matrix-selection"), Title("Inventory")]
public class InventoryStripPage : IComponentTreeSupplier
{
    public IComponent Component() => new Form
    {
        Title = "Inventory",
        Content =
        [
            MatrixGrid.MonthDayStrip("inventory", new DateOnly(2026, 5, 1), new DateOnly(2026, 6, 1),
                MatrixFixtureCells.StripCell) with
            {
                RowHeaderLabel = "Month",
                Legend =
                [
                    MatrixLegendItem.Fill("Closed", "danger"),
                    MatrixLegendItem.Fill("Weekend", "neutral"),
                    MatrixLegendItem.Mark("On request", "warning"),
                ],
                SelectionActions =
                [
                    new MatrixSelectionAction("stopSell", "Stop sell")
                    {
                        Icon = "lock",
                        Confirmation = new ConfirmationTexts(Message: "Close sales on {count} days?", ConfirmationText: "Stop sell"),
                    },
                    new MatrixSelectionAction("openSell", "Open sell"),
                    new MatrixSelectionAction("moveToSeason", "High season")
                    {
                        Parameters = new Dictionary<string, object?> { ["season"] = "high" },
                        Group = "Season",
                    },
                    new MatrixSelectionAction("moveToSeason", "Low season")
                    {
                        Parameters = new Dictionary<string, object?> { ["season"] = "low" },
                        Group = "Season",
                    },
                ],
            },
        ],
    };

    public string? Style => null;

    [Action]
    public Message StopSell(RunActionRqDto rq)
    {
        var days = MatrixSelection.Dates(rq, "inventory");
        if (days.Count == 0) return new Message("Nothing selected");
        static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        return new Message($"Stop sell: {days.Count} days, {Iso(days[0])} to {Iso(days[^1])}");
    }

    [Action]
    public Message OpenSell(RunActionRqDto rq) =>
        new($"Open sell: {MatrixSelection.From(rq, "inventory").Count}");

    [Action]
    public Message MoveToSeason(RunActionRqDto rq) =>
        new($"Season {MatrixSelection.Parameter(rq, "season")}: {MatrixSelection.Dates(rq, "inventory").Count} days");
}

[UI("conformance/matrix-editor"), Title("Allotment")]
public class AllotmentPage : IComponentTreeSupplier
{
    private static MatrixRow SubRow(string id, string label, bool editable, MatrixEditor? editor, params MatrixCell[] cells) =>
        new(id, label) { Editable = editable, Editor = editor, Cells = cells };

    public IComponent Component() => new Form
    {
        Title = "Allotment",
        Toolbar = [new Button("Save", "save")],
        Content =
        [
            new MatrixGrid
            {
                Id = "allotment",
                RowHeaderLabel = "Room type",
                EditMode = MatrixEditMode.Batch,
                Selection = MatrixSelectionMode.Range,
                SelectionActions = [new MatrixSelectionAction("closeSales", "Close sales")],
                ToneRules = [new MatrixToneRule("value < 0", "danger"), new MatrixToneRule("value === 0", "warning")],
                Legend =
                [
                    MatrixLegendItem.Fill("Overbooked", "danger"),
                    MatrixLegendItem.Mark("Changed by the hotel", "info"),
                ],
                Columns =
                [
                    new MatrixColumn("2026-05-11", "Mon 11") { Group = "May 2026", Past = true },
                    new MatrixColumn("2026-05-12", "Tue 12") { Group = "May 2026" },
                    new MatrixColumn("2026-05-13", "Wed 13") { Group = "May 2026" },
                    new MatrixColumn("2026-05-14", "Thu 14") { Group = "May 2026" },
                ],
                Sections =
                [
                    new MatrixSection
                    {
                        Id = "rooms",
                        Title = "Rooms",
                        Header = "Contract 2026 · net rates",
                        Rows =
                        [
                            new MatrixRow("dbl", "Double room")
                            {
                                Emphasis = true,
                                Cells = [MatrixCell.Of(10), MatrixCell.Of(10), MatrixCell.Of(8), MatrixCell.Of(8)],
                                Children =
                                [
                                    SubRow("dbl-allot", "Allotment", true, MatrixEditor.Integer(0, null),
                                        MatrixCell.Of(10), MatrixCell.Of(10),
                                        new MatrixCell("8") { Mark = "info", Tooltip = "Changed by the hotel on 2 May" },
                                        MatrixCell.Of(8)),
                                    SubRow("dbl-release", "Release (days)", true, MatrixEditor.Integer(0, 30),
                                        MatrixCell.Of(7), MatrixCell.Of(7), MatrixCell.Of(7), MatrixCell.Of(3)),
                                    SubRow("dbl-free", "Free", false, null,
                                        MatrixCell.Of(2), MatrixCell.Of(0),
                                        new MatrixCell("-1") { Tone = "danger", Tooltip = "One room overbooked" },
                                        MatrixCell.Of(3)),
                                ],
                            },
                        ],
                    },
                ],
            },
        ],
    };

    public string? Style => null;

    [Action]
    public Message Save(RunActionRqDto rq)
    {
        var edits = MatrixEdits.From(rq, "allotment");
        return new Message($"Saved {edits.Count}: "
                           + string.Join(", ", edits.Select(e => $"{e.RowId}@{e.ColumnId}={e.Value}")));
    }

    [Action]
    public Message CloseSales(RunActionRqDto rq) =>
        new($"Closed {MatrixSelection.From(rq, "allotment").Count}");
}

[UI("conformance/matrix-spreadsheet"), Title("Rates")]
public class RatesSheetPage : IComponentTreeSupplier
{
    private static MatrixRow RateRow(string id, string label, string code, string board, string bar) =>
        new(id, label)
        {
            Editable = true,
            Attributes = new Dictionary<string, string?> { ["code"] = code, ["board"] = board },
            Cells = [MatrixCell.Of(bar), MatrixCell.Of("")],
        };

    public IComponent Component() => new Form
    {
        Title = "Rates",
        Toolbar = [new Button("Save", "save")],
        Content =
        [
            new MatrixGrid
            {
                Id = "rates",
                RowHeaderLabel = "Room",
                EditMode = MatrixEditMode.Batch,
                Selection = MatrixSelectionMode.Range,
                RowFilter = true,
                AddColumnActionId = "addRatePlan",
                AddColumnLabel = "Add rate plan",
                AttributeColumns = [new MatrixColumn("code", "Code"), new MatrixColumn("board", "Board")],
                Columns =
                [
                    new MatrixColumn("bar", "BAR") { Editor = new MatrixEditor("number") { Min = 0, Step = 0.5 } },
                    new MatrixColumn("note", "Note") { Editor = MatrixEditor.Text() },
                ],
                Sections =
                [
                    new MatrixSection
                    {
                        Rows =
                        [
                            RateRow("dbl-bb", "Double", "DBL", "BB", "120.00"),
                            RateRow("dbl-hb", "Double", "DBL", "HB", "150.00"),
                            RateRow("sgl-bb", "Single", "SGL", "BB", "90.00"),
                        ],
                    },
                ],
            },
        ],
    };

    public string? Style => null;

    [Action]
    public Message Save(RunActionRqDto rq) => new($"Saved {MatrixEdits.From(rq, "rates").Count}");

    [Action]
    public Message AddRatePlan(RunActionRqDto rq) => new("Add rate plan");
}

// Layers and window paging (3.4): every cell holds four values; the user picks the layers shown.
// Allotment and Rate are editable, Available and Rate start hidden; « / » page the date window.
[UI("conformance/matrix-layers"), Title("Stock")]
public class StockLayersPage : IComponentTreeSupplier
{
    private static MatrixCell StockCell(int allotment, int sold, string rate) => MatrixCell.OfLayers(
    [
        new("allotment", allotment), new("sold", sold), new("available", allotment - sold), new("rate", rate),
        new("cost", "LEAK"), // no layer declares it: it must not travel
    ]);

    public IComponent Component() => new Form
    {
        Title = "Stock",
        Toolbar = [new Button("Save", "save")],
        Content =
        [
            new MatrixGrid
            {
                Id = "stock",
                RowHeaderLabel = "Room type",
                EditMode = MatrixEditMode.Batch,
                Layers =
                [
                    new MatrixLayer("allotment", "Allotment") { Editable = true, Editor = MatrixEditor.Integer(0, null) },
                    new MatrixLayer("sold", "Sold"),
                    new MatrixLayer("available", "Available") { Hidden = true },
                    new MatrixLayer("rate", "Rate") { Editable = true, Hidden = true, Editor = new MatrixEditor("number") { Min = 0 } },
                ],
                WindowActionId = "moveWindow",
                WindowStart = "2026-05-11",
                WindowLabel = "11–13 May 2026",
                Columns =
                [
                    new MatrixColumn("2026-05-11", "Mon 11") { Group = "May 2026" },
                    new MatrixColumn("2026-05-12", "Tue 12") { Group = "May 2026" },
                    new MatrixColumn("2026-05-13", "Wed 13") { Group = "May 2026" },
                ],
                Sections =
                [
                    new MatrixSection
                    {
                        Rows =
                        [
                            new MatrixRow("dbl", "Double room")
                            {
                                Editable = true,
                                Cells = [StockCell(10, 6, "120.00"), StockCell(10, 8, "120.00"), StockCell(8, 8, "135.00")],
                            },
                            new MatrixRow("sgl", "Single room")
                            {
                                Editable = true,
                                Cells =
                                [
                                    // the plain value is the first layer's (allotment)
                                    new MatrixCell("4")
                                    {
                                        Values = new OrderedDictionary<string, string> { ["sold"] = "2", ["available"] = "2", ["rate"] = "80.00" },
                                    },
                                    StockCell(4, 1, "80.00"),
                                    StockCell(4, 0, "80.00"),
                                ],
                            },
                        ],
                    },
                ],
            },
        ],
    };

    public string? Style => null;

    private static string Edits(IReadOnlyList<MatrixEdits.Edit> edits) =>
        string.Join(", ", edits.Select(e => $"{e.RowId}@{e.ColumnId}={e.Value}"));

    [Action]
    public Message Save(RunActionRqDto rq) =>
        new($"Saved allotment: {Edits(MatrixEdits.From(rq, "stock", "allotment"))}; rate: {Edits(MatrixEdits.From(rq, "stock", "rate"))}");

    [Action]
    public Message MoveWindow(RunActionRqDto rq) =>
        new($"Window {MatrixWindow.Step(rq)} from {MatrixWindow.Start(rq) ?? "null"}");
}

// A master–detail record (design/backoffice-components.md §4): a DENSE read-only header (four
// property cells per row, label above value) over a read-only grid of lines whose
// [Button(ForGrid)] methods form its bulk bar — plain, one asking for confirmation, and a menu
// with a ONE-row action. A bulk action is not validated and receives the grid's selected rows.
[UI("conformance/dense-header-bulk-bar"), Title("Order A-1001")]
public class DenseHeaderOrder
{
    [Section("Order", Dense = true)]
    public string Number { get; set; } = "A-1001";
    public string Customer { get; set; } = "Northwind";
    public string Status { get; set; } = "OPEN";
    public string Currency { get; set; } = "EUR";
    public string Warehouse { get; set; } = "Madrid";
    [Label("Sales rep")]
    public string SalesRep { get; set; } = "Ana";

    [Section("Lines")]
    [ReadOnly]
    public List<OrderLine> Lines { get; set; } =
    [
        new("L1", "Desk", 2),
        new("L2", "Chair", 4),
        new("L3", "Lamp", 1),
    ];

    [Button(ForGrid = "lines", Order = 1, Selection = Selection.Many)]
    public Message ConfirmLines(List<OrderLine> picked) =>
        Message.Success("Confirmed " + string.Join(", ", picked.Select(l => l.Sku)));

    [Button(ForGrid = "lines", Order = 2, Selection = Selection.Many, Confirm = "Cancel ${selectionCount} lines?")]
    public Message CancelLines(List<OrderLine> picked) => Message.Success($"Cancelled {picked.Count} lines");

    [Button(ForGrid = "lines", Group = "More", Order = 3, Selection = Selection.One)]
    public Message SplitLine(List<OrderLine> picked) => Message.Success("Split " + picked[0].Sku);

    [Button(ForGrid = "lines", Group = "More", Order = 4)]
    public Message DuplicateLines(List<OrderLine> picked) => Message.Success($"Duplicated {picked.Count} lines");

    public class OrderLine
    {
        public string Sku { get; set; } = "";
        public string Product { get; set; } = "";
        public int Quantity { get; set; }

        public OrderLine() { }

        public OrderLine(string sku, string product, int quantity)
        {
            Sku = sku;
            Product = product;
            Quantity = quantity;
        }
    }
}

// A listing that asks for a BULK BAR ([BulkBar]): its toolbar actions that need a selection are
// drawn above the rows while some are selected, not in the toolbar.
[UI("conformance/bulk-bar-listing"), Title("Books"), BulkBar]
public class BulkBarBooks : IListing<Book>
{
    public ListingData<Book> Search(SearchRequest request) => ListingData.From(Books.All());

    [ListToolbarButton(Selection = Selection.Many)]
    public Message Archive(List<Book> selection) => Message.Success($"{selection.Count} archived");
}

/// <summary>A change under review: side by side, with a discussion and a form under the lines they are of.</summary>
[UI("conformance/code-review"), Title("Code review")]
public class CodeReviewPage : IComponentTreeSupplier
{
    public string Comment { get; set; } = "Why?";

    public IComponent Component() => new Code
    {
        Id = "change",
        Before = "rooms: 120\nbar: true\n",
        CodeText = "rooms: 125\nbar: true\nspa: true\n",
        SideBySide = true,
        LineActionId = "note",
        Notes =
        [
            new CodeNote
            {
                Line = 2, EndLine = 3, Side = "after",
                Content = new CommentThread { Id = "thread", Comments = [new Comment { Author = "Ana", Text = "Since when?" }] },
            },
            new CodeNote
            {
                Line = 1, EndLine = 1, Side = "before",
                Content = new VerticalLayout
                {
                    Id = "draft",
                    Content =
                    [
                        // 0: Java's builder says no column count nor slider bound
                        new FormField { FieldId = "comment", Label = "Comment", Stereotype = "textarea", OptionsColumns = 0, SliderMax = 0 },
                        new Button("Add", "add"),
                    ],
                },
            },
            new CodeNote { Line = 1 },
        ],
    };

    [Action] public object Note() => this;
    [Action] public object Add() => this;
}

/// <summary>A conversation: whose each message is, what it holds, and the box to write the next one.</summary>
[UI("conformance/conversation"), Title("Conversation")]
public class ConversationPage
{
    public IComponent Talk { get; set; } = new MessageList
    {
        Id = "talk", EmptyText = "Ask me",
        Items =
        [
            new MessageListItem("Plan my week", "You")
            {
                Id = "q1", Mine = true, Actions = [new Button("Edit", "edit") { Id = "edit" }],
            },
            new MessageListItem("${state.answer}", "Assistant") { Content = [new Text("A chart")], Writing = true },
        ],
        Input = new MessageInput("send") { Placeholder = "Ask", Attachments = true, Busy = true, StopActionId = "stop" },
    };

    [Action] public Message Send() => new("ok");
    [Action] public Message Stop() => new("ok");
    [Action] public Message Edit() => new("ok");
}

/// <summary>A side panel beside a page: its width, and the name that folds it where there is no room.</summary>
[UI("conformance/side-panel"), Title("Side panel")]
public class SidePanelPage
{
    public IComponent Split { get; set; } = new SplitLayout(
        new Text("Trip to Rome"), new MessageInput("ask") { Id = "box", Text = "Where is it?" })
    {
        Id = "split", MasterWidth = "18rem", MasterLabel = "Conversations",
    };

    [Action] public Message Ask() => new("ok");
}

/// <summary>A chart that answers: its action is told the point that was pressed.</summary>
[UI("conformance/chart"), Title("Chart")]
public class ChartPage
{
    public IComponent ByAge { get; set; } = new Chart
    {
        ChartType = "bar",
        ChartData = new ChartData
        {
            Labels = ["Not due", "Late"],
            Datasets = [new ChartDataset { Label = "Owed", Data = [1400.0, 300.5] }],
        },
        ActionId = "open",
    };

    [Action] public Message Open() => Message.Success("ok");
}

/// <summary>A rule only the server knows: the message names the fields that are wrong.</summary>
[UI("conformance/field-errors"), Title("Field errors")]
public class FieldErrorsPage
{
    public string? Email { get; set; } = "ada@example.com";
    public string? Code { get; set; } = "X1";

    [Action]
    public Message Create() => Message.Invalid("email", "That email is already used")
        .WithFieldError("code", "Unknown code");
}

/// <summary>A planning board by hours: what is assigned to each vehicle, against the clock of a day.</summary>
[UI("conformance/planning-hours"), Title("Planning by hours")]
public class PlanningHoursPage
{
    public IComponent Board { get; set; } = new PlanningBoard
    {
        Id = "board", From = new DateOnly(2027, 1, 4), SlotMinutes = 30,
        DayStart = new TimeOnly(6, 0), DayEnd = new TimeOnly(22, 0),
        Resources = [new PlanningResource { Id = "v1", Label = "Van 1", Group = "Vans" }],
        Blocks =
        [
            new PlanningBlock
            {
                Id = "t1", ResourceId = "v1", Start = new DateOnly(2027, 1, 4),
                StartTime = new TimeOnly(8, 10), EndTime = new TimeOnly(8, 55), Label = "Transfer",
            },
        ],
        MoveActionId = "move",
    };

    [Action] public Message Move() => new("ok");
}

/// <summary>A tree that declares nothing but its title: the title is not dropped.</summary>
[UI("conformance/tree-title"), Title("Stock room")]
public class TreeTitlePage : IComponentTreeSupplier
{
    public IComponent Component() => new Text("Counted on Monday.") { Id = "note" };
}

/// <summary>Code as it is written, and the difference between two versions of it.</summary>
[UI("conformance/code"), Title("Code")]
public class CodePage
{
    public IComponent File { get; set; } = new Code
    {
        Id = "file", FileName = "src/rates.json", CodeText = "{\n  \"hotel\": \"${state.hotel} <b>\"\n}\n",
        LineNumbers = true, FirstLine = 41, LineActionId = "comment",
    };

    public IComponent Change { get; set; } = new Code
    {
        Id = "change", Language = "yaml", Before = "rooms: 120\n", CodeText = "rooms: 125\n", WrapLines = true,
    };

    [Action] public Message Comment() => new("ok");
}

/// <summary>The option an application context selector starts with.</summary>
[UI("conformance/app-context-default"), App("Context default")]
public class ContextDefaultApp
{
    [AppContext("City", DefaultValue = "madrid")]
    public ConformanceHotel City { get; set; } = ConformanceHotel.madrid;

    [MenuItem("Home")]
    public void Home() { }
}

/// <summary>A board whose column says how many cards it should hold.</summary>
[UI("conformance/kanban-column-limit"), Title("Board")]
public class LimitedBoard
{
    public IComponent Board { get; set; } = new Kanban
    {
        Id = "board",
        Columns = [new KanbanColumn { Id = "doing", Title = "Doing", Limit = 1 }, new KanbanColumn { Id = "done", Title = "Done" }],
    };
}
