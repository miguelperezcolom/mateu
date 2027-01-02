namespace Mateu.Uidl;

// ── Field rendering modes ──────────────────────────────────────────────────────
/// <summary>Groups the following fields under a tab (instead of a section).</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class TabAttribute(string name) : Attribute
{
    public string Name { get; } = name;

    /// <summary>When true this tab is the one selected when its strip first renders (instead of the
    /// default first tab). If several tabs in the same strip set it, the first one wins.</summary>
    public bool Open { get; init; }

    /// <summary>The tab's URL key: the page's route followed by it opens this tab
    /// (<c>/vcn/7/gateways</c> opens Gateways); it travels as the tab's <c>routeKey</c>.
    /// (Mirrors Java's @Tab(key).)</summary>
    public string? Key { get; init; }

    /// <summary>A feature flag (optionally negated with <c>!</c>): the tab is offered only while it is
    /// on (an <see cref="IFeatureFlags"/> answers it). (Mirrors Java's @Tab(show).)</summary>
    public string? Show { get; init; }

    /// <summary>The key combination that selects this tab, e.g. "alt+1" (same syntax as an
    /// action's shortcut); it travels as the tab's <c>shortcut</c>. (Mirrors Java's
    /// @Tab(shortcut).)</summary>
    public string? Shortcut { get; init; }

    /// <summary>When the tab is built: with the page (<see cref="TabLoad.Eager"/>, the default) or
    /// the first time it is opened (<see cref="TabLoad.OnOpen"/>) — its nested forms then travel as
    /// islands loaded when shown, and the tab carries <c>lazy</c> on the wire. (Mirrors Java's
    /// @Tab(load).)</summary>
    public TabLoad Load { get; init; } = TabLoad.Eager;
}

/// <summary>When a <see cref="TabAttribute"/>'s content is built.</summary>
public enum TabLoad
{
    /// <summary>With the page (the default).</summary>
    Eager,

    /// <summary>The first time the tab is opened.</summary>
    OnOpen,
}

/// <summary>When a <see cref="SubresourceAttribute"/> listing is fetched.</summary>
public enum SubresourceLoad
{
    /// <summary>When its tab is opened (the default).</summary>
    OnOpen,

    /// <summary>With the page; the tab shows the listing's row count.</summary>
    Eager,
}

/// <summary>A property whose type is a listing or crud rendered as one of the record's
/// SUB-RESOURCES: an embedded listing with its own title, help line, filters, paging and actions,
/// inside one of the page's tabs — several stacked in the same tab when they name it. The listing
/// gets the parent as CONTEXT, not as filters the user can remove: the route's path parameters,
/// the host's simple properties its listing also has, and the explicit <see cref="Context"/>
/// bindings. (Mirrors Java's @Subresource and Python's Subresource().)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class SubresourceAttribute : Attribute
{
    /// <summary>The tab it sits in: matched against the page's [Tab]s by key or label; a new tab
    /// (labelled with it, its key kebab-cased) when none matches. Empty: a tab of its own, named
    /// after the property.</summary>
    public string Tab { get; init; } = "";

    /// <summary>Its position among the sub-resources of the same tab (ascending).</summary>
    public int Order { get; init; }

    /// <summary>A one-line help text drawn under its title.</summary>
    public string Help { get; init; } = "";

    /// <summary>When it is fetched: OnOpen (default) or Eager.</summary>
    public SubresourceLoad Load { get; init; } = SubresourceLoad.OnOpen;

    /// <summary>A feature flag that must be on for it to show (<c>"flag"</c> or <c>"!flag"</c>).</summary>
    public string? Show { get; init; }

    /// <summary>Whether the embedded listing draws its own title (dropped anyway when it only
    /// repeats the tab's label or the page's title).</summary>
    public bool ShowTitle { get; init; } = true;

    /// <summary>Explicit context bindings, <c>"listingField=hostField"</c> (or just <c>"field"</c>).</summary>
    public string[] Context { get; init; } = [];
}

/// <summary>Answers whether a feature flag is on — the hook behind the data-driven <c>Show</c> of a
/// routed tab (a <see cref="Mateu.Core.RouteEntry"/> child) and of an in-page <see cref="TabAttribute"/>.
/// Implemented by any parameterless class in the scanned assemblies. With none, or none that knows
/// the flag, the flag is ON: declaring a condition never hides a tab in an app that does not answer
/// it. (Mirrors Java's FeatureFlags and Python's FeatureFlags.)</summary>
public interface IFeatureFlags
{
    /// <summary>Whether <paramref name="flag"/> is on, or null when this supplier does not know it
    /// (the next one is asked).</summary>
    bool? IsEnabled(string flag);
}

/// <summary>Sets a field stereotype explicitly (textarea, password, money, plainText, …).</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class StereotypeAttribute(string value) : Attribute
{
    public string Value { get; } = value;
}

/// <summary>Renders the field as a multi-line text area.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class MultilineAttribute : Attribute;

/// <summary>Renders the field as a password input.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class PasswordAttribute : Attribute;

/// <summary>Renders a numeric field as a formatted currency amount.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class MoneyAttribute : Attribute;

/// <summary>Renders the field (or every field of the class) as read-only plain text.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class PlainTextAttribute : Attribute;

/// <summary>Renders an enum field as radio buttons instead of the default dropdown, regardless of
/// how many constants the enum has. (C# analogue of Java's @UseRadioButtons.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class UseRadioButtonsAttribute : Attribute;

/// <summary>A remote, search-as-you-type reference field: renders a combo box whose options come
/// from the server page by page — the view (or crud) answers the field's
/// <c>search-&lt;fieldId&gt;</c> action from its <see cref="IOptionsSupplier"/>, filtered by the
/// typed text. Use it when the option set is too large to embed in the form.
/// (C# analogue of Java's @Lookup.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class LookupAttribute : Attribute;

/// <summary>Fills a field's select options from an arbitrary (non-Mateu) REST endpoint, fetched
/// CLIENT-SIDE: the renderer calls <see cref="Url"/> directly (no Mateu server mediating),
/// navigates <see cref="ItemsPath"/> to the array in the JSON response and maps each item via
/// <see cref="ValuePath"/>/<see cref="LabelPath"/>. The field renders as a select. Url/Headers/Body
/// support <c>${state.x}</c> interpolation. (C# analogue of Java's @RestOptions.)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class RestOptionsAttribute(string url) : Attribute
{
    public string Url { get; } = url;

    /// <summary>The name of a REST source catalogue entry to take the endpoint from (sources.yaml /
    /// [RestSource] / IRestSourceCatalogSupplier); blank = inline (<see cref="Url"/>). Paths declared
    /// here still win over the entry's. Use the parameterless form: <c>[RestOptions(Source = "countries")]</c>.</summary>
    public string Source { get; init; } = "";

    /// <summary>By reference: the endpoint comes from the catalogue entry named by <see cref="Source"/>.</summary>
    public RestOptionsAttribute() : this("") { }
    public string Method { get; init; } = "GET";

    /// <summary>Request headers as "Name: Value" strings (values interpolated).</summary>
    public string[] Headers { get; init; } = [];
    public string Body { get; init; } = "";

    /// <summary>A dot path to the array inside the response; blank means the root IS the array.</summary>
    public string ItemsPath { get; init; } = "";
    public string ValuePath { get; init; } = "value";
    public string LabelPath { get; init; } = "label";

    /// <summary>Fetch through the Mateu SERVER (proxy mode): no CORS, and ${secret.X} auth is
    /// injected server-side from a secrets provider. Default false (client-direct).</summary>
    public bool Proxy { get; init; }
}

/// <summary>Fills a listing's ROWS from an arbitrary (non-Mateu) REST endpoint, fetched
/// CLIENT-SIDE: the renderer calls <see cref="Url"/> directly, navigates <see cref="ItemsPath"/>
/// to the array in the JSON response and maps each item into a row by reading each COLUMN by its
/// field name. Put it on a class implementing <c>IListing&lt;TRow&gt;</c>; its columns come from the
/// TRow type as usual and its Fetch is never called. Url/Headers/Body support <c>${state.x}</c>
/// interpolation. (C# analogue of Java's @RestListing.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class RestListingAttribute(string url) : Attribute
{
    public string Url { get; } = url;

    /// <summary>The name of a REST source catalogue entry to take the endpoint from (sources.yaml /
    /// [RestSource] / IRestSourceCatalogSupplier); blank = inline (<see cref="Url"/>). Paths declared
    /// here still win over the entry's. Use the parameterless form: <c>[RestListing(Source = "countries")]</c>.</summary>
    public string Source { get; init; } = "";

    /// <summary>By reference: the endpoint comes from the catalogue entry named by <see cref="Source"/>.</summary>
    public RestListingAttribute() : this("") { }
    public string Method { get; init; } = "GET";

    /// <summary>Request headers as "Name: Value" strings (values interpolated).</summary>
    public string[] Headers { get; init; } = [];
    public string Body { get; init; } = "";

    /// <summary>A dot path to the array inside the response; blank means the root IS the array.</summary>
    public string ItemsPath { get; init; } = "";

    /// <summary>Fetch through the Mateu SERVER (proxy mode): no CORS, and ${secret.X} auth is
    /// injected server-side from a secrets provider. Default false (client-direct).</summary>
    public bool Proxy { get; init; }
}

/// <summary>A reference field picked through a full selector DIALOG instead of a combo: clicking
/// the field fires <c>codesearch-&lt;fieldId&gt;</c>, which opens the given selector — a Listing
/// implementing ISelector — in a modal; selecting a row writes its (id, label) back into the
/// field and closes the dialog. (C# analogue of Java's @Searchable.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class SearchableAttribute(Type selector) : Attribute
{
    /// <summary>The Listing + ISelector view that backs the dialog.</summary>
    public Type Selector { get; } = selector;
}

/// <summary>Hides the field while the client-side expression is truthy, re-evaluated on every
/// state change without a server round-trip — e.g. <c>[Hidden("!state.special")]</c> shows the
/// field only when Special is set. Without an expression (<c>[Hidden]</c> or <c>[Hidden("")]</c>)
/// the field is always hidden but still travels in the state. (C# analogue of Java's @Hidden.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class HiddenAttribute(string value = "") : Attribute
{
    /// <summary>Client-side expression over <c>state</c>; truthy → the field hides. Blank = always.</summary>
    public string Value { get; } = value;
}

/// <summary>On a listing row's property: hovering the property's CELL shows the text of another
/// property of the same row — e.g. <c>[Tooltip("rateBreakdown")] decimal Rate</c> shows the
/// per-night breakdown on the rate cell. Line breaks in that text are kept. (C# analogue of Java's
/// @Tooltip; the column's wire tooltipPath.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class TooltipAttribute(string value) : Attribute
{
    /// <summary>The row property (camelCase wire name) whose text is shown.</summary>
    public string Value { get; } = value;
}

/// <summary>Renders the field disabled (visible but not editable): always, or — given a <c>value</c> —
/// while that client-side expression over <c>state</c> holds. (C# analogue of Java's @Disabled.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class DisabledAttribute : Attribute
{
    /// <summary>Always disabled.</summary>
    public DisabledAttribute() { }

    /// <summary>Disabled while <paramref name="value"/> holds.</summary>
    public DisabledAttribute(string value) => Value = value;

    /// <summary>Client-side expression over <c>state</c>; truthy → the field is disabled. Blank = always.</summary>
    public string Value { get; } = "";
}

/// <summary>On a property of a grid's ROW type: the row's detail — what opens under the row, behind
/// a button, instead of a column of its own. The grid carries the property's camelCase name as its
/// <c>detailPath</c> and sets <c>useButtonForDetail</c>. (C# analogue of Java's @Details on a row
/// field.)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class DetailsAttribute : Attribute;

/// <summary>On a grid (list-of-rows) property: customises its row editor — where it opens
/// (<c>right</c> | <c>left</c> | <c>top</c> | <c>bottom</c> | <c>modal</c> | <c>modalLeft</c> |
/// <c>modalRight</c>), its column count (0 = the row type's own), its CSS and theme, and the min
/// height the grid keeps while the editor shows. (C# analogue of Java's @DetailFormCustomisation +
/// @MasterDetail; Python's DetailForm.)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class DetailFormAttribute : Attribute
{
    public string Position { get; set; } = "right";
    public int Columns { get; set; }
    public string Style { get; set; } = "";
    public string Theme { get; set; } = "";
    public string MinHeightWhenDetailVisible { get; set; } = "16rem";
}

/// <summary>On an action method's list parameter (<c>List&lt;Row&gt;</c>): receives the rows
/// selected in the grid property named <see cref="Grid"/> (its camelCase name) of the form the
/// method belongs to. On a nested form's method the grid is read at that level first
/// (<c>&lt;path&gt;-&lt;grid&gt;_selected_items</c>, e.g. <c>conditions-prices-rates_selected_items</c>),
/// then by its bare name. (C# analogue of Java's <c>HttpRequest.getSelectedRows(grid, type)</c>.) Experimental (since 3.0).</summary>
[AttributeUsage(AttributeTargets.Parameter)]
public sealed class SelectedRowsAttribute(string grid) : Attribute
{
    /// <summary>The grid property's camelCase name (e.g. <c>rates</c>).</summary>
    public string Grid { get; } = grid;
}

/// <summary>On a grid (list-of-rows) property: runs the named method when the user selects
/// (clicks) a row — the clicked row is injected into a method parameter typed as the row class.
/// Works on read-only grids, so it is the way to build master/detail. Optional Shortcut (e.g.
/// "ctrl+shift") lets the base combo plus a digit select the row by position.
/// (C# analogue of Java's @OnRowSelected.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class OnRowSelectedAttribute(string value) : Attribute
{
    /// <summary>The method to run (its camelCase name becomes the action id).</summary>
    public string Value { get; } = value;

    /// <summary>Keyboard base combo for selecting a row by position (combo+1 → first row…).</summary>
    public string Shortcut { get; set; } = "";
}

/// <summary>A client-side rule (the uidl mirror of io.mateu.uidl.data.Rule): while Filter is
/// truthy the renderer applies Action — most commonly SetDataValue of a field attribute (hidden,
/// disabled, required…) to the value of Expression, both evaluated against the live state.</summary>
public sealed record Rule(
    string Filter,
    string Action,
    string? FieldName,
    string? FieldAttribute,
    object? Value,
    string? Expression,
    string Result = "Continue",
    string? ActionId = null)
{
    /// <summary>Hide <paramref name="fieldName"/> while <paramref name="expression"/> is truthy.</summary>
    public static Rule Hide(string fieldName, string expression) =>
        new("true", "SetDataValue", fieldName, "hidden", null, expression);

    /// <summary>Disable <paramref name="fieldName"/> while <paramref name="expression"/> is truthy.</summary>
    public static Rule Disable(string fieldName, string expression = "true") =>
        new("true", "SetDataValue", fieldName, "disabled", null, expression);
}

/// <summary>Programmatic client-side rules for a view (the C# analogue of Java's RuleSupplier);
/// they complement the [Hidden]/[Disabled] attribute-derived rules.</summary>
public interface IRuleSupplier
{
    IReadOnlyList<Rule> Rules();
}

/// <summary>Renders a navigation icon at the right side of the field that takes the user to the
/// given URL or route. Href and Title travel verbatim and support <c>${...}</c> state expressions
/// interpolated client-side, so the link follows the value as the user edits the form. For a
/// programmatic alternative implement <see cref="ILinkSupplier"/> on the view class (it takes
/// precedence over this attribute). (C# analogue of Java's @LinkTo.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class LinkToAttribute(string href) : Attribute
{
    /// <summary>Destination URL or route. Supports <c>${...}</c> state interpolation.</summary>
    public string Href { get; } = href;

    /// <summary>Icon to render; the renderer picks a sensible default when empty.</summary>
    public string Icon { get; set; } = "";

    /// <summary>Tooltip for the icon. Supports <c>${...}</c> state interpolation.</summary>
    public string Title { get; set; } = "";

    /// <summary>Link target, e.g. <c>_blank</c> to open in a new tab.</summary>
    public string Target { get; set; } = "";
}

// ── Page-level features ────────────────────────────────────────────────────────
/// <summary>A KPI card in the page header. Put on a method returning the value, or on a property
/// whose value becomes the KPI text (the property is then hoisted out of the form body — Java's
/// field-level @KPI parity).</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class | AttributeTargets.Property, AllowMultiple = true)]
public sealed class KpiAttribute(string title) : Attribute
{
    public string Title { get; } = title;
}

/// <summary>A floating action button. Put on a method (the action).</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
public sealed class FabAttribute(string icon, string? label = null, int order = 0) : Attribute
{
    public string Icon { get; } = icon;
    public string? Label { get; } = label;
    public int Order { get; } = order;

    /// <summary>The button emphasis: primary (the default) | secondary | tertiary | none. (Mirrors
    /// Java's @Fab(buttonStyle).)</summary>
    public string ButtonStyle { get; init; } = "primary";
}

/// <summary>Binds a keyboard shortcut to a [Button]/action method, e.g. "ctrl+s".</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
public sealed class ShortcutAttribute(string keys) : Attribute
{
    public string Keys { get; } = keys;
}

/// <summary>Warns before leaving the view with unsaved changes.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class ConfirmOnNavigationIfDirtyAttribute : Attribute;

/// <summary>Sticky right-hand index (table of contents) on long docs-style pages: lists every
/// section title, click scroll-jumps, the active entry highlights on scroll. Tri-state like
/// Java's @Toc: absent → the renderer decides (auto), [Toc] → force on, [Toc(false)] → suppress.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class TocAttribute(bool value = true) : Attribute
{
    public bool Value { get; } = value;
}

/// <summary>High-density rendering (condensed spacing) for information-dense screens.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class CompactAttribute : Attribute;

/// <summary>Marks a view whose FULL response — structure and data — never varies per request, user
/// or time. The client caches the whole response for the session and skips the server round-trip
/// on return visits (the last step of the client structure cache). A developer promise, like
/// <c>[ActionOptions(Idempotent=…)]</c>; do NOT use it where content depends on data, the user,
/// permissions, time or live-state interpolation. Mirrors io.mateu's <c>@StaticView</c>.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class StaticViewAttribute : Attribute;

/// <summary>How a page's content column is sized within the viewport (the first parameter of the
/// Oracle Redwood page templates; the names follow them). Selected with [PageWidth] or the
/// <see cref="IPageWidthSupplier"/> hook; when neither is present the renderer infers the width
/// from the page content (full-bleed canvases like gantt/planning boards → edge-to-edge, dense
/// inline-editing datagrids → full width, anything else → fixed). Fixed caps the column (1392px
/// in Redwood) and centers it; FullWidth keeps side margins (24px, growing to 96px on wide
/// screens) but is never capped; EdgeToEdge
/// touches the viewport edges. (C# analogue of Java's PageWidthStyle.)</summary>
public enum PageWidthStyle
{
    Fixed,
    FullWidth,
    EdgeToEdge,
    /// <summary>No opinion: the app's default ([App(PageWidth = …)]) applies, else the renderer
    /// infers the width. The default of [App(PageWidth)]; on a page the same as declaring nothing.
    /// (Java's PageWidthStyle.AUTO, since 3.0.22.)</summary>
    Auto,
}

/// <summary>Explicitly sets how the page's content column is sized within the viewport (the first
/// parameter of the Oracle Redwood page templates). When absent, the <see cref="IPageWidthSupplier"/>
/// hook applies, and otherwise the renderer infers the width from the page content (defaulting to
/// fixed). Inherited by subclasses. (C# analogue of Java's @PageWidth.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class PageWidthAttribute(PageWidthStyle value) : Attribute
{
    /// <summary>The page width to paint.</summary>
    public PageWidthStyle Value { get; } = value;
}

/// <summary>Programmatic counterpart of [PageWidth] — lets an archetype declare its default page
/// width (<see cref="Foldout"/> is edge-to-edge). The [PageWidth] attribute on the concrete view
/// class wins over this hook. (C# analogue of Java's PageWidthSupplier.)</summary>
public interface IPageWidthSupplier
{
    PageWidthStyle? PageWidth();
}

/// <summary>Lateral navigation across peer objects — the previous/next arrows in the page header
/// (the Oracle Redwood "next/previous object" element). A null route on a side disables that arrow.
/// (C# analogue of Java's PeerNav.)</summary>
public record PeerNav(string? PrevLabel, string? PrevRoute, string? NextLabel, string? NextRoute);

/// <summary>Implemented by a page to supply the previous/next peer-object arrows in the header.
/// Return null to show no arrows. (C# analogue of Java's PeerNavigationSupplier.)</summary>
public interface IPeerNavigationSupplier
{
    PeerNav? Peers();
}

/// <summary>Marks the property whose value is shown as the page's "last updated" timestamp in the
/// header (the Oracle Redwood timestamp header element). The value is rendered as text; a null
/// value hides it, and the property is excluded from the form body. (C# analogue of Java's
/// @Timestamp.)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class TimestampAttribute(string label = "") : Attribute
{
    /// <summary>Optional label shown before the value (e.g. "Last updated").</summary>
    public string Label { get; } = label;
}

/// <summary>Marks a component-valued property as the contextual ASIDE of the page: it is pulled out
/// of the form body and placed beside the rest of the form in a ContentLayout — the form becomes the
/// main region, the [Aside] property the aside region. The minimal way to compose the Redwood
/// content-page grammar from a plain form. (C# analogue of Java's @Aside.)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class AsideAttribute : Attribute
{
    /// <summary>Which side the aside sits on: "start" or "end".</summary>
    public string Position { get; init; } = "end";

    /// <summary>CSS width of the aside column; null/blank = renderer default.</summary>
    public string? Width { get; init; }

    /// <summary>Whether the aside is pinned while the main region scrolls.</summary>
    public bool Sticky { get; init; } = true;
}

/// <summary>The coarse type of a page, in the vocabulary of the Oracle Redwood page templates.
/// Selected with [PageTemplate]; when absent, Mateu infers it from the ModelView's shape (see
/// ReflectionMapper.PageTypeOf — archetypes declare theirs, a Listing is a collection page, a
/// dashboard shows through its metric cards, a plain reflected form is a form page). The type
/// anchors the page's anatomy defaults (e.g. its default width) and gives the wire a shared
/// vocabulary for conformance and docs. (C# analogue of Java's PageType.)</summary>
public enum PageType
{
    /// <summary>Landing/entry pages — the Welcome and Hero Search templates.</summary>
    Landing,

    /// <summary>Collection pages — listings, search pages, CRUDs, to-do lists, calendars,
    /// collection detail.</summary>
    Collection,

    /// <summary>Record/overview pages — general/item overview, foldout, waterfall, master-detail.</summary>
    Detail,

    /// <summary>Form pages — the Create &amp; Edit family (simple and advanced).</summary>
    Form,

    /// <summary>Guided process pages — wizards and import wizards.</summary>
    Process,

    /// <summary>Dashboard pages — KPI scoreboards and chart tiles.</summary>
    Dashboard,
}

/// <summary>Explicitly sets the page's coarse template type (the Oracle Redwood page-template
/// families). When absent, Mateu infers the type from the ModelView's shape; archetypes declare
/// theirs through the type mapping in ReflectionMapper.PageTypeOf. Inherited by subclasses.
/// (C# analogue of Java's @PageTemplate.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class PageTemplateAttribute(PageType value) : Attribute
{
    /// <summary>The page type to declare.</summary>
    public PageType Value { get; } = value;
}

/// <summary>Puts a welcome banner at the top of the page (the Redwood "Welcome Banner" element):
/// a branded hero band with a big title, a subtitle and an optional background image, rendered as
/// a centered HeroSection as the page's first content. In the Redwood anatomy the accent color
/// strip only shows on pages WITHOUT a welcome banner, so renderers suppress it on any page that
/// carries one (this attribute, or a HeroSection anywhere in the content — the Welcome and
/// HeroSearch archetypes included). Inherited by subclasses. (C# analogue of Java's
/// @WelcomeBanner.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class WelcomeBannerAttribute : Attribute
{
    /// <summary>A short line above the title introducing it ("Good morning", "Sales"…). Empty for
    /// none. (Java's @WelcomeBanner.overline.) Experimental (since 3.0).</summary>
    public string Overline { get; set; } = "";

    /// <summary>Big banner title. Empty → the view's [Title].</summary>
    public string Title { get; set; } = "";

    /// <summary>Secondary line under the title. Empty for none.</summary>
    public string Subtitle { get; set; } = "";

    /// <summary>Optional background image URL for the banner (rendered with a dark overlay).</summary>
    public string Image { get; set; } = "";

    /// <summary>The banner's tone: Auto (default look) or a dark tinted band.</summary>
    public HeroTone Tone { get; set; } = HeroTone.Auto;
}

/// <summary>Renders the whole view read-only (a display page, not an editable form). On a
/// property of an [InlineEditing] crud entity it keeps that column display-only.
/// (C# analogue of Java's @ReadOnly.)</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Property)]
public sealed class ReadOnlyAttribute : Attribute;

/// <summary>Makes every data column an in-place editor ([ReadOnly] properties stay
/// display-only). On a Crud class each committed cell persists its row immediately through the
/// crud's update-row action; on a grid (list-of-rows) PROPERTY the committed cells accumulate in
/// the form state and travel with the next save. (C# analogue of Java's @InlineEditing, which
/// targets both.)</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Property)]
public sealed class InlineEditingAttribute : Attribute;

/// <summary>Optimistic-locking version property of a crud entity (an int or long). The framework
/// bumps it on every successful save; when a save arrives carrying a version OLDER than the
/// stored one (someone else saved in between), the save is rejected and the user gets a conflict
/// dialog — reload to see the other user's changes, or overwrite them explicitly (the dialog's
/// button re-sends the save with <c>_forceOverwrite</c>). Works on the crud editor save and on
/// inline row editing; no-op for entities without a [Version] property.
/// (C# analogue of Java's @Version.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class VersionAttribute : Attribute;

/// <summary>The rows of the decorated listing (an IListing / Crud / Listing) can be DRAGGED onto a
/// <see cref="DropZone"/> accepting <see cref="Type"/> — the selected rows, or the one under the
/// pointer. The drop runs the zone's action with _draggedIds and _dragType. (C# analogue of Java's
/// @DragRows.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class DragRowsAttribute(string type) : Attribute
{
    public string Type { get; } = type;
}

/// <summary>Adds a toolbar button to the crud LISTING that runs the decorated method as a BULK
/// action over the rows selected in the grid. The frontend keeps the selection in the
/// crud_selected_items component state key and blocks the dispatch while RowsSelectedRequired
/// and nothing is selected; on the server a List&lt;T&gt; parameter receives the selected rows
/// rebuilt as typed entities. A null/void result re-runs the search so the listing reflects the
/// changes. (C# analogue of Java's @ListToolbarButton.)</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
public sealed class ListToolbarButtonAttribute(
    bool confirmationRequired = false, bool rowsSelectedRequired = true) : Attribute
{
    public bool ConfirmationRequired { get; } = confirmationRequired;
    public bool RowsSelectedRequired { get; } = rowsSelectedRequired;
    /// <summary>The heading of the section this button belongs to inside its group's menu.</summary>
    public string? Section { get; init; }
    /// <summary>An expression (scope state, data, appState, appData, selection, selectionCount);
    /// falsy → disabled. Re-checked by the server before the method runs.</summary>
    public string? EnabledWhen { get; init; }
    /// <summary>An expression; falsy → the button is not drawn.</summary>
    public string? VisibleWhen { get; init; }
    /// <summary>The <c>${…}</c> text shown while the button is disabled; also the server's refusal.</summary>
    public string? DisabledReason { get; init; }
    /// <summary>The <c>${…}</c> question the client asks (OK/Cancel) before dispatching.</summary>
    public string? Confirm { get; init; }
    /// <summary>How many selected rows the button needs; compiled by the server into
    /// <see cref="EnabledWhen"/> (and, for <see cref="Uidl.Selection.Many"/>, rowsSelectedRequired).</summary>
    public Selection Selection { get; init; }
}

/// <summary>Lets Mateu infer the UX patterns of a form from the amount and structure of the
/// declared information, so the developer only declares the data and Mateu decides how to present
/// it. Inference only fills the gaps the developer left open — every explicit layout attribute
/// ([Section], [Tab], [Stereotype], [UseRadioButtons]…) always wins. The rules are deterministic
/// and based on the declared structure (never on runtime data), so the same class always renders
/// the same way. [AutoLayout(false)] opts a class out when inference is enabled globally via the
/// "Mateu.LayoutInference.Enabled" AppContext switch. (C# analogue of Java's @AutoLayout.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class AutoLayoutAttribute(bool value = true) : Attribute
{
    public bool Value { get; } = value;
}

/// <summary>Page-level sibling of [AutoLayout]: lets Mateu infer the page ARCHETYPE from the
/// declared information — a plain class with MetricCard properties composes the Dashboard
/// archetype; a class with only Button properties and panel components composes the Welcome
/// landing. Explicit always wins (archetype subclasses are never rewritten); [AutoPage(false)]
/// opts out while the global "Mateu.PageInference.Enabled" switch is on (the default). (C# analogue of Java's @AutoPage.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class AutoPageAttribute(bool value = true) : Attribute
{
    public bool Value { get; } = value;
}

// ── Permission-driven field states ─────────────────────────────────────────────

/// <summary>The caller's identity, as the framework adapter resolves it (e.g. from the JWT
/// Bearer token): the dimensions [EyesOnly]/[ReadOnlyUnless]/[DisabledUnless] match against.
/// (C# analogue of what Java's Authorizer reads.)</summary>
public sealed record Identity(
    IReadOnlyList<string>? Roles = null,
    IReadOnlyList<string>? Groups = null,
    IReadOnlyList<string>? Scopes = null,
    IReadOnlyList<string>? Permissions = null)
{
    /// <summary>Who the caller is (the principal's name or subject; null when unknown). Never matched
    /// by a gate: it tells callers with the same grants apart — e.g. the idempotency key scope of the
    /// offline send queue. A custom <c>MateuOptions.Identity</c> that does not read
    /// <c>HttpContext.User</c> should set it.</summary>
    public string? Name { get; init; }
}

/// <summary>Base of the three permission attributes: matching is AND across declared dimensions,
/// OR within each; nothing declared → unrestricted; no identity → unauthorized.</summary>
public abstract class IdentityGatedAttribute : Attribute
{
    public string[] Roles { get; set; } = [];
    public string[] Groups { get; set; } = [];
    public string[] Scopes { get; set; } = [];
    public string[] Permissions { get; set; } = [];
}

/// <summary>HIDES the field (form and listing columns) — or the action method: its button and its
/// action id are not sent, and invoking it is refused — unless the caller is authorized.
/// (C# analogue of Java's @EyesOnly on fields and methods.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Method | AttributeTargets.Class)]
public sealed class EyesOnlyAttribute : IdentityGatedAttribute;

/// <summary>The field (or every field of the class) is READ-ONLY unless the caller is
/// authorized. Composes with [EyesOnly] for layered access — e.g. hidden to non-staff,
/// read-only to staff, editable to managers. (C# analogue of Java's @ReadOnlyUnless.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
public sealed class ReadOnlyUnlessAttribute : IdentityGatedAttribute;

/// <summary>The field or [Button] method is DISABLED unless the caller is authorized.
/// (C# analogue of Java's @DisabledUnless.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Method | AttributeTargets.Class)]
public sealed class DisabledUnlessAttribute : IdentityGatedAttribute;

/// <summary>PERSONA PROJECTION: the field, [Button]/[Toolbar] method or [MenuItem] entry is shown
/// only when the CURRENT AUDIENCE — the app-state value under the "audience" key, i.e. the
/// [AppContext] selector named audience — is unset (no projection active → everything visible) or
/// is one of the declared values. NOT a security boundary (the data still travels to any client
/// that clears the selector) — a UX projection aid; combine with [EyesOnly] for real access
/// control. (C# analogue of Java's @Audience.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Method)]
public sealed class AudienceAttribute(params string[] audiences) : Attribute
{
    /// <summary>The audiences the element is meant for (case-sensitive, OR within the list).</summary>
    public string[] Audiences { get; } = audiences;
}

/// <summary>What a level of the navigation path is (see <see cref="LevelAttribute"/>): a collection
/// (a list or a tree of records) or one record. On the wire, in the trail, as <c>"collection"</c>
/// and <c>"record"</c>. (Mirrors Java's LevelKind.) Experimental (since 3.0).</summary>
public enum LevelKind
{
    /// <summary>A list or a tree of records.</summary>
    Collection,

    /// <summary>One record.</summary>
    Record,
}

/// <summary>What the view model of a route is as a level of the navigation path, for the trail (the
/// breadcrumb of the levels the user navigated). A route's <c>kind:</c> in routes.yaml wins over it;
/// without either, a route whose last segment is a path parameter is a record and any other a
/// collection. The level's name in the trail is its [Title] (the route's <c>title:</c> wins).
/// (C# analogue of Java's @Level.) Experimental (since 3.0).</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class LevelAttribute(LevelKind value) : Attribute
{
    /// <summary>The kind of level.</summary>
    public LevelKind Value { get; } = value;
}
