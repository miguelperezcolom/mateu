using System.Reflection;
using System.Text;

namespace Mateu.Uidl;

// ── Declarative page archetypes (C# analogues of the Java core orchestrators) ─────
// Declare public component-holding properties on a subclass and Mateu composes the page for you.
// [Panel] carries title/subtitle/colSpan/rowSpan/icon/open, exactly like Java's @Panel.

/// <summary>Declarative dashboard landing page. Consecutive <see cref="MetricCard"/> properties are
/// grouped into a <see cref="Scoreboard"/> band; [Panel] component properties become titled
/// <see cref="DashboardPanel"/> tiles; other component properties land on the grid as-is.
/// Override <see cref="Columns"/> to fix the column count (0 = responsive auto-fit).</summary>
public abstract class Dashboard : IComponentTreeSupplier
{
    /// <summary>Number of grid columns; 0 (default) means responsive auto-fit.</summary>
    protected virtual int Columns => 0;

    /// <summary>Whether the viewer may drag the tiles into their own order. The order is kept per
    /// viewer by the renderer; the property order stays the default. Default: false.</summary>
    protected virtual bool Reorderable => false;

    public IComponent Component() => ArchetypeComposers.ComposeDashboard(this, Columns, Reorderable);

    /// <summary>The dashboard composes its own full-width grid, so it drops the tree-supplier's
    /// centered envelope. (Java parity: Dashboard.style() returns null.)</summary>
    public string? Style => null;
}

/// <summary>Declarative Redwood-style foldout page: the first component property without [Panel] is
/// the always-visible overview (left); [Panel] component properties become lateral fold-out panels
/// (Open controls the initial state).</summary>
public abstract class Foldout : IComponentTreeSupplier, IPageWidthSupplier
{
    /// <summary>Foldouts are full-bleed canvases: edge-to-edge by default — annotate the concrete
    /// view with [PageWidth] to change it. (Java parity: Foldout.pageWidth.)</summary>
    public virtual PageWidthStyle? PageWidth() => PageWidthStyle.EdgeToEdge;

    /// <summary>Big heading of the header band above the columns (RDS "overview title"). Defaults to
    /// the class [Title]; override to compute it. Return null/blank to hide the header band.</summary>
    protected virtual string? HeaderTitle =>
        GetType().GetCustomAttribute<TitleAttribute>()?.Value is { Length: > 0 } t ? t : null;

    /// <summary>Label/Value chips shown under the header title. Empty by default.</summary>
    protected virtual IReadOnlyList<string> HeaderBadges => [];

    /// <summary>Overview orientation: "vertical" (overview on the left, default) or "horizontal"
    /// (overview across the top, panels in a row below).</summary>
    protected virtual string Orientation => "vertical";

    /// <summary>Navigation Header (prev/next + go-to-parent). Null (default) hides the bar; each
    /// non-blank *ActionId names a method Mateu runs when the control is clicked.</summary>
    protected virtual FoldoutNavigation? NavigationHeader => null;

    /// <summary>ActionId run by the overview's Edit affordance (RDS edit flow). Null (default) hides
    /// the Edit button; the method typically returns a Dialog (vertical) or navigates (horizontal).</summary>
    protected virtual string? OverviewEditActionId => null;

    /// <summary>What a fold-out panel shows while FOLDED (the Redwood foldout-panel summary slot) —
    /// a compact digest drawn in the collapsed strip under the rotated title ("3 open", "€1,240
    /// due"). Receives the panel's property name; null (default) = title only. (Java's
    /// Foldout.panelSummary.)</summary>
    protected virtual IComponent? PanelSummary(string panelPropertyName) => null;

    public IComponent Component()
    {
        IComponent? overview = null;
        var panels = new List<FoldoutPanel>();
        foreach (var p in Archetypes.ComponentProperties(GetType()))
        {
            if (p.GetValue(this) is not IComponent component) continue;
            if (p.GetCustomAttribute<PanelAttribute>() is not { } panel)
            {
                overview ??= component;
                continue;
            }
            panels.Add(new FoldoutPanel
            {
                Id = Archetypes.CamelCase(p.Name),
                Title = Archetypes.TitleOf(panel, p),
                Subtitle = panel.Subtitle is "" ? null : panel.Subtitle,
                Icon = panel.Icon is "" ? null : panel.Icon,
                Open = panel.Open,
                Content = component,
                Summary = PanelSummary(p.Name),
            });
        }
        return new FoldoutLayout
        {
            Id = Archetypes.IdOf(this), Overview = overview, Panels = panels,
            HeaderTitle = HeaderTitle, Badges = HeaderBadges, Orientation = Orientation,
            Navigation = NavigationHeader, OverviewEditActionId = OverviewEditActionId,
        };
    }
}

/// <summary>Welcome page: a centered hero (title, subtitle, optional background image) with
/// call-to-action <see cref="Button"/> properties inside it, plus a grid of highlight tiles below
/// ([Panel] component properties). Override the Hero* members for the hero chrome; the hero's
/// title and subtitle default to the page's [Title] and [Subtitle].</summary>
public abstract class Welcome : IComponentTreeSupplier
{
    /// <summary>The hero's title: the page's declared [Title] unless overridden.</summary>
    protected virtual string? HeroTitle => GetType().GetCustomAttribute<TitleAttribute>(true)?.Value;
    /// <summary>The hero's subtitle: the page's declared [Subtitle] unless overridden.</summary>
    protected virtual string? HeroSubtitle => GetType().GetCustomAttribute<SubtitleAttribute>(true)?.Value;
    /// <summary>Optional background image URL for the hero.</summary>
    protected virtual string? HeroImage => null;
    /// <summary>The hero band's tone: Auto (default look) or a dark tinted band with light ink
    /// (the Redwood welcome-page backgroundColor). (Java's Welcome.heroTone.)</summary>
    protected virtual HeroTone HeroTone => HeroTone.Auto;
    /// <summary>A short line above the hero title introducing it (the Redwood welcome page's
    /// overline). Null (the default) for none. (Java's Welcome.heroOverline.) Experimental (since 3.0).</summary>
    protected virtual string? HeroOverline => null;

    public IComponent Component() =>
        ArchetypeComposers.ComposeWelcome(this, HeroTitle, HeroSubtitle, HeroImage, HeroTone, HeroOverline);
}

/// <summary>Item overview page: the first component property without [Panel] is the key-info panel
/// (left, sticky); [Panel] component properties become tabs on the right. Override
/// <see cref="PanelWidth"/> to change the key-info panel width.</summary>
public abstract class ItemOverview : IComponentTreeSupplier
{
    /// <summary>CSS width of the left key-info panel.</summary>
    protected virtual string PanelWidth => "22rem";

    public IComponent Component()
    {
        IComponent? keyInfo = null;
        var tabs = new List<TabPanel>();
        foreach (var p in Archetypes.ComponentProperties(GetType()))
        {
            if (p.GetValue(this) is not IComponent component) continue;
            if (p.GetCustomAttribute<PanelAttribute>() is not { } panel)
            {
                keyInfo ??= component;
                continue;
            }
            tabs.Add(new TabPanel(Archetypes.TitleOf(panel, p), component));
        }
        var tabLayout = new TabLayout { Id = "item-tabs", Tabs = tabs };
        if (keyInfo is null) return tabLayout;
        // The screen IS a template + slots (coherence-plan #7) on the one responsive grid (#9): a
        // "keyinfo tabs" template whose fixed-width key-info column is pinned (a sticky slot) beside
        // the free-space tabbed column — replacing the bespoke sticky HorizontalLayout.
        return new ResponsiveGrid
        {
            Id = Archetypes.IdOf(this),
            Columns = [GridTrack.Fixed(PanelWidth), GridTrack.Fill()],
            StackBelow = "48rem",
            GridTemplateAreas = "\"keyinfo tabs\"",
            StickyAreas = ["keyinfo"],
            Content =
            [
                new Slotted("keyinfo", new Card { Id = "key-info", Content = keyInfo }),
                new Slotted("tabs", tabLayout),
            ],
        };
    }
}

/// <summary>The Dashboard and Welcome compositions, extracted so they work over ANY instance
/// declaring the same property conventions — used by the archetype base classes (subclassing)
/// and by page-level inference ([AutoPage]) to render a plain class as the archetype. The C#
/// analogue of Java's DashboardComposer/WelcomeComposer.</summary>
public static class ArchetypeComposers
{
    public static IComponent ComposeDashboard(object host, int columns, bool reorderable = false)
    {
        var items = new List<IComponent>();
        var pendingMetrics = new List<MetricCard>();
        foreach (var p in Archetypes.ComponentProperties(host.GetType()))
        {
            var value = p.GetValue(host);
            if (value is MetricCard metricCard)
            {
                pendingMetrics.Add(metricCard);
                continue;
            }
            Archetypes.FlushMetrics(pendingMetrics, items);
            if (value is not IComponent component) continue;
            items.Add(p.GetCustomAttribute<PanelAttribute>() is { } panel
                ? Archetypes.Tile(panel, p, component)
                : component);
        }
        Archetypes.FlushMetrics(pendingMetrics, items);
        // Consolidated onto the one responsive grid (coherence-plan #9): N columns → N fill tracks;
        // 0 → auto-fit. Tiles and the scoreboard band carry their own grid-column span, so the grid
        // needs no per-child spans; align-items:stretch keeps the tiles equal-height.
        var tracks = columns > 0
            ? Enumerable.Range(0, columns).Select(_ => GridTrack.Fill()).ToList()
            : new List<GridTrack>();
        return new ResponsiveGrid
        {
            Id = Archetypes.IdOf(host),
            Columns = tracks,
            Content = items,
            Reorderable = reorderable,
            Style = "align-items: stretch;",
        };
    }

    public static IComponent ComposeWelcome(
        object host, string? heroTitle, string? heroSubtitle, string? heroImage,
        HeroTone heroTone = HeroTone.Auto) =>
        ComposeWelcome(host, heroTitle, heroSubtitle, heroImage, heroTone, null);

    /// <summary>The welcome composition with a hero overline (the line above the title).
    /// Experimental (since 3.0).</summary>
    public static IComponent ComposeWelcome(
        object host, string? heroTitle, string? heroSubtitle, string? heroImage,
        HeroTone heroTone, string? heroOverline)
    {
        var ctas = new List<IComponent>();
        var tiles = new List<IComponent>();
        foreach (var p in Archetypes.ComponentProperties(host.GetType()))
        {
            var value = p.GetValue(host);
            if (value is Button button)
            {
                ctas.Add(button);
                continue;
            }
            if (value is not IComponent component) continue;
            tiles.Add(p.GetCustomAttribute<PanelAttribute>() is { } panel
                ? Archetypes.Tile(panel, p, component)
                : component);
        }
        var content = new List<IComponent>
        {
            new HeroSection
            {
                Id = "hero", Title = heroTitle, Subtitle = heroSubtitle, Image = heroImage,
                Centered = true, Tone = heroTone, Overline = heroOverline, Content = ctas,
            },
        };
        // The highlight tiles land on the one responsive grid (coherence-plan #9), auto-fitting — the
        // same consolidation the Dashboard archetype uses, retiring the bespoke DashboardLayout.
        if (tiles.Count > 0)
            content.Add(new ResponsiveGrid { Id = "highlights", Content = tiles, Style = "align-items: stretch;" });
        return new VerticalLayout { Id = Archetypes.IdOf(host), Spacing = true, Content = content };
    }
}

internal static class Archetypes
{
    /// <summary>The declared public readable properties of the concrete archetype class, in
    /// declaration order (the C# analogue of Java's getDeclaredFields()).</summary>
    internal static IEnumerable<PropertyInfo> ComponentProperties(Type type) =>
        type.GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(p => p.CanRead && p.GetIndexParameters().Length == 0 && MayRead(p))
            .OrderBy(p => p.MetadataToken);

    /// <summary>Whether the current caller may read a property: drawn as a tile, it is still a field.
    /// The core, which knows the caller, answers; without it a gated property is not drawn.</summary>
    internal static Func<PropertyInfo, bool> MayRead { get; set; } =
        p => !p.IsDefined(typeof(EyesOnlyAttribute), true);

    /// <summary>Whether the property is the caller's to see and to change, answered the same way.</summary>
    internal static Func<PropertyInfo, bool> MayWrite { get; set; } =
        p => !p.IsDefined(typeof(IdentityGatedAttribute), true);

    internal static void FlushMetrics(List<MetricCard> pendingMetrics, List<IComponent> items)
    {
        if (pendingMetrics.Count == 0) return;
        items.Add(new Scoreboard { Metrics = pendingMetrics.ToList() });
        pendingMetrics.Clear();
    }

    internal static DashboardPanel Tile(PanelAttribute panel, PropertyInfo p, IComponent component) =>
        new()
        {
            Id = CamelCase(p.Name),
            Title = TitleOf(panel, p),
            Subtitle = panel.Subtitle is "" ? null : panel.Subtitle,
            ColSpan = panel.ColSpan,
            RowSpan = panel.RowSpan,
            Content = component,
        };

    internal static string TitleOf(PanelAttribute panel, PropertyInfo p) =>
        panel.Title is not "" ? panel.Title
            : p.GetCustomAttribute<LabelAttribute>()?.Value ?? Humanize(p.Name);

    internal static string IdOf(object instance) => CamelCase(instance.GetType().Name);

    internal static string CamelCase(string s) =>
        string.IsNullOrEmpty(s) ? s : char.ToLowerInvariant(s[0]) + s[1..];

    /// <summary>"FirstName" → "First name".</summary>
    internal static string Humanize(string s)
    {
        if (string.IsNullOrEmpty(s)) return s;
        var sb = new StringBuilder();
        for (var i = 0; i < s.Length; i++)
        {
            var c = s[i];
            if (i > 0 && char.IsUpper(c) && !char.IsUpper(s[i - 1])) sb.Append(' ');
            sb.Append(i == 0 ? char.ToUpperInvariant(c) : char.ToLowerInvariant(c));
        }
        return sb.ToString();
    }
}

/// <summary>A tree-supplier view whose state changes should re-render it in place: the framework
/// emits an AutoSave trigger firing <see cref="RefreshActionId"/> (debounced) whenever a field
/// value changes, and seeds the view's scalar properties into the component's initialData so they
/// round-trip through componentState.</summary>
public interface IRefreshOnChange
{
    string RefreshActionId { get; }
    int RefreshDebounceMillis { get; }
}

/// <summary>The non-generic face of <see cref="CollectionDetail{TRow}"/>: lets the sync handler
/// run the archetype's built-in actions without knowing the row type (the analogue of Java
/// dispatching the archetype's @Action search / view / selectCollectionItem by reflection).</summary>
public interface ICollectionDetail
{
    /// <summary>The id the collection listing travels under (<c>data["collection"]</c>).</summary>
    const string CollectionId = "collection";

    /// <summary>The state key the selection rides under (Java's <c>_selectedId</c>): the renderers
    /// mark the open row of the listing from it.</summary>
    const string SelectedIdKey = "_selectedId";

    /// <summary>The query parameter of the page's URL that carries the selection
    /// (<c>/hotels?item=h2</c>, Java's <c>CollectionDetail.URL_PARAMETER</c>): opening a row
    /// writes it (a history entry per selection), loading the page reads it.</summary>
    const string UrlParameter = "item";

    /// <summary>The built-in actions the page advertises, in order: the listing's <c>search</c>
    /// and row-open <c>view</c>, and the older <c>selectCollectionItem</c> / <c>filterCollection</c>.</summary>
    static readonly IReadOnlyList<string> ActionIds = ["search", "view", "selectCollectionItem", "filterCollection"];

    /// <summary>Selects the row with that id (its detail renders on the next render).</summary>
    void Select(string? id);

    /// <summary>The collection's rows as the listing reads them — the envelope a listing's
    /// <c>search</c> answers: <c>{page: {searchSignature, pageSize, pageNumber, totalElements,
    /// content}}</c>.</summary>
    object CollectionPage();
}

/// <summary>Collection-detail page (the Redwood "Collection Detail" template, the C# analogue of
/// Java's CollectionDetail archetype): navigation through a dataset — which may or may not have a
/// hierarchy — on the left, and the selected item's detail on the right, re-rendered in place on
/// every selection without leaving the page. Implement <see cref="Rows"/>, <see cref="IdOf"/>,
/// <see cref="TitleOf"/> and <see cref="Detail"/>.
/// <para>The collection is drawn by the one listing every renderer has (wire <c>Crud</c>, id
/// <c>collection</c>): its <c>list</c> layout for a flat dataset, its <c>tree</c> layout as soon as
/// <see cref="ChildrenOf"/> gives any row children. Opening a row is the listing's <c>view</c>;
/// <see cref="Selectable"/> keeps a group node from opening.</para></summary>
public abstract class CollectionDetail<TRow> : ICollectionDetail, IRefreshOnChange
{
    /// <summary>The search box value (bound from componentState).</summary>
    [Label("Search")]
    public string? Search { get; set; }

    /// <summary>The selected row's id (bound from componentState; set by the row click). State,
    /// never a field of the form (Java's <c>@Hidden _selectedId</c>).</summary>
    public string? SelectedId { get; set; }

    /// <summary>The list and the detail, side by side: the page's one component field (Java's
    /// <c>_collectionDetail</c> Callable). Never state.</summary>
    [Colspan(2), Label("")]
    public IComponent? CollectionDetailPane { get => Build(); set { } }

    public string RefreshActionId => "filterCollection";
    public int RefreshDebounceMillis => 400;

    /// <summary>The list and the detail side by side. Kept for compatibility: the page is now a
    /// reflected form drawing <see cref="CollectionDetailPane"/>.</summary>
    [Obsolete("CollectionDetail is drawn as a form now: use CollectionDetailPane.", DiagnosticId = "MATEU004")]
    public IComponent Component() => Build();

    /// <summary>The (already filtered) rows to list, in display order — for a tree, the top-level
    /// rows.</summary>
    protected abstract IEnumerable<TRow> Rows(string? search);

    /// <summary>Stable id of a row (used to track the selection).</summary>
    protected abstract string? IdOf(TRow row);

    /// <summary>Main line of the row.</summary>
    protected abstract string TitleOf(TRow row);

    /// <summary>The detail pane for the selected row.</summary>
    protected abstract IComponent Detail(TRow row);

    /// <summary>Secondary line of the row. Null for none.</summary>
    protected virtual string? CaptionOf(TRow row) => null;

    /// <summary>Badges of the row.</summary>
    protected virtual IReadOnlyList<Chip> BadgesOf(TRow row) => [];

    /// <summary>Label over the list. Default: a results counter.</summary>
    protected virtual string ListLabel(int count) => count == 1 ? "1 item" : $"{count} items";

    /// <summary>CSS flex-basis of the list column.</summary>
    protected virtual string ListWidth => "24rem";

    /// <summary>The rows under a row — the next level of a hierarchical dataset. Empty (the
    /// default) for a flat one. As soon as any row has children the collection is drawn as a tree
    /// (the listing's <c>tree</c> layout): <see cref="Rows"/> then returns the top-level rows, and
    /// the search keeps every row that <see cref="Matches"/> plus the ancestors of each match.</summary>
    protected virtual IEnumerable<TRow> ChildrenOf(TRow row) => [];

    /// <summary>Whether a row can be selected to show its detail. True by default; a tree whose
    /// inner nodes are only groups answers false for them.</summary>
    protected virtual bool Selectable(TRow row) => true;

    /// <summary>Whether a row of a tree matches the search text — every word of it is in the row's
    /// title or caption, case-insensitive. A flat collection is filtered by <see cref="Rows"/> alone.</summary>
    protected virtual bool Matches(TRow row, string? searchText)
    {
        if (string.IsNullOrWhiteSpace(searchText)) return true;
        var text = (TitleOf(row) + " " + (CaptionOf(row) ?? "")).ToLowerInvariant();
        return searchText.ToLowerInvariant().Trim()
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)
            .All(text.Contains);
    }

    /// <summary>The header of the title column (blank: the list needs none).</summary>
    protected virtual string TitleLabel => "";

    /// <summary>What the right pane shows before any selection.</summary>
    protected virtual IComponent EmptyDetail() => new EmptyState
    {
        Icon = "vaadin:list-select", Title = "Select an item",
        Description = "Pick an item from the list to see its detail.",
        Style = "flex: 1; margin-top: 3rem;",
    };

    // the rows of the request being served, computed once (the tree and its data both need them)
    private List<Dictionary<string, object?>>? _rendered;
    private bool _tree;
    private TRow? _selected;
    private bool _found;

    void ICollectionDetail.Select(string? id)
    {
        SelectedId = id;
        _rendered = null;
    }

    object ICollectionDetail.CollectionPage()
    {
        var rows = Rendered();
        return new Dictionary<string, object?>
        {
            ["page"] = new Dictionary<string, object?>
            {
                ["searchSignature"] = "",
                ["pageSize"] = Math.Max(rows.Count, 1),
                ["pageNumber"] = 0,
                ["totalElements"] = rows.Count,
                ["content"] = rows,
            },
        };
    }

    /// <summary>Walks the dataset once: the matching rows (a tree keeps the ancestors of every
    /// match) as the listing rows — <c>id</c>, <c>title</c>, <c>caption</c>, <c>badges</c>,
    /// <c>viewable</c> and, for a tree, <c>children</c>.</summary>
    private List<Dictionary<string, object?>> Rendered()
    {
        if (_rendered is not null) return _rendered;
        _found = false;
        _selected = default;
        var roots = Rows(Search).ToList();
        _tree = roots.Any(r => ChildrenOf(r).Any());
        var rendered = new List<Dictionary<string, object?>>();
        foreach (var row in roots)
            if ((_tree ? TreeRow(row) : ListRow(row, false)) is { } mapped) rendered.Add(mapped);
        return _rendered = rendered;
    }

    private Dictionary<string, object?> ListRow(TRow row, bool withChildren)
    {
        var id = IdOf(row);
        if (id is not null && id == SelectedId) { _selected = row; _found = true; }
        var map = new Dictionary<string, object?> { ["id"] = id, ["title"] = TitleOf(row) };
        if (CaptionOf(row) is { } caption) map["caption"] = caption;
        var badges = BadgesOf(row);
        if (badges is { Count: > 0 })
            map["badges"] = string.Join(" · ", badges.Select(b => b.Label).Where(l => l is not null));
        if (!Selectable(row)) map["viewable"] = false;
        if (withChildren) map["children"] = new List<Dictionary<string, object?>>();
        return map;
    }

    /// <summary>A node when it matches the search or any of its descendants does; null otherwise.</summary>
    private Dictionary<string, object?>? TreeRow(TRow row)
    {
        var children = new List<Dictionary<string, object?>>();
        foreach (var child in ChildrenOf(row))
            if (TreeRow(child) is { } mapped) children.Add(mapped);
        if (children.Count == 0 && !Matches(row, Search)) return null;
        var map = ListRow(row, true);
        ((List<Dictionary<string, object?>>)map["children"]!).AddRange(children);
        return map;
    }

    private static int Count(IEnumerable<Dictionary<string, object?>> rows) =>
        rows.Sum(r => 1 + (r.TryGetValue("children", out var c) && c is List<Dictionary<string, object?>> l ? Count(l) : 0));

    private static bool Has(IEnumerable<Dictionary<string, object?>> rows, string key) =>
        rows.Any(r => r.ContainsKey(key)
                      || (r.TryGetValue("children", out var c) && c is List<Dictionary<string, object?>> l && Has(l, key)));

    private IComponent Build()
    {
        var rows = Rendered();
        // the first column is the row's title — the tree's expandable column — and OPENS the row: a
        // click (or Enter) on a node runs "view" with the row, which selects it here
        var columns = new List<ListingColumn>
        {
            new("title", TitleLabel) { DataType = "string", Priority = 1, ActionId = "view" },
        };
        if (Has(rows, "caption")) columns.Add(new("caption", "") { DataType = "string", Priority = 2 });
        if (Has(rows, "badges")) columns.Add(new("badges", "") { DataType = "status", Priority = 2 });
        var list = new ListingComponent
        {
            Id = ICollectionDetail.CollectionId,
            // the counter is the listing's subtitle: the page already names what is listed
            Subtitle = ListLabel(Count(rows)),
            Searchable = false,
            // the column scrolls with the page, not inside the grid
            AllRowsVisible = true,
            GridLayout = _tree ? "tree" : "list",
            Columns = columns,
            Style = "display: block; width: 100%;",
        };
        var detail = _found ? Detail(_selected!) : EmptyDetail();
        // The screen IS a template + slots (coherence-plan #7) on the one responsive grid (#9): a
        // "list detail" template whose fixed-width list column and free-space detail column are the
        // #8 sizing vocabulary, stacking to one column on a narrow container. Layout (the areas)
        // separated from content (the slots).
        return new ResponsiveGrid
        {
            Id = "collection-detail",
            Columns = [GridTrack.Fixed(ListWidth), GridTrack.Fill()],
            StackBelow = "48rem",
            GridTemplateAreas = "\"list detail\"",
            Content = [new Slotted("list", list), new Slotted("detail", detail)],
        };
    }
}

/// <summary>The non-generic face of <see cref="TodoList{TRow}"/>: lets the sync handler run a
/// row click without knowing the row type (the analogue of Java dispatching the archetype's
/// @Action openTodoItem by reflection).</summary>
public interface ITodoList
{
    /// <summary>Finds the row behind a clicked item id and returns its ActionOn result; null
    /// means "unknown row / nothing to do" (the handler then re-renders the list, like Java
    /// returning `this`).</summary>
    object? OpenTodoItem(string? id);
}

/// <summary>To-do list page (the Redwood "To-do list" template, the C# analogue of Java's
/// TodoList archetype): the user's pending work as a <see cref="TaskQueue"/> of grouped,
/// clickable cards — buckets such as <i>Today / This week / Later</i> or per status, each
/// labelled with its counter — where clicking an item <b>acts on it</b> (typically navigating
/// to the task) instead of selecting it for a side detail pane. Implement <see cref="Rows"/>,
/// <see cref="IdOf"/>, <see cref="TitleOf"/>, <see cref="GroupOf"/> and <see cref="ActionOn"/>.</summary>
public abstract class TodoList<TRow> : IComponentTreeSupplier, ITodoList
{
    /// <summary>The last clicked row's id (bound from componentState; set by the row click).</summary>
    public string? SelectedId { get; set; }

    /// <summary>The pending rows to list, in display order within each bucket.</summary>
    protected abstract IEnumerable<TRow> Rows();

    /// <summary>Stable id of a row (used to find it back on click).</summary>
    protected abstract string? IdOf(TRow row);

    /// <summary>Main line of the row's card.</summary>
    protected abstract string TitleOf(TRow row);

    /// <summary>Bucket key of a row (e.g. "Today"); buckets render in first-appearance order
    /// unless <see cref="GroupOrder"/> says otherwise.</summary>
    protected abstract string GroupOf(TRow row);

    /// <summary>What clicking the row's card does — typically a route string to navigate to the
    /// task, or any other Mateu action result (a Message, a Drawer/Dialog, ...).</summary>
    protected abstract object? ActionOn(TRow row);

    /// <summary>Secondary line of the row's card. Null for none.</summary>
    protected virtual string? CaptionOf(TRow row) => null;

    /// <summary>Badges of the row's card (due date, priority, ...).</summary>
    protected virtual IReadOnlyList<Chip> BadgesOf(TRow row) => [];

    /// <summary>Label of a bucket. Default: "name (count)".</summary>
    protected virtual string GroupLabel(string group, int count) => $"{group} ({count})";

    /// <summary>Explicit bucket order (buckets not listed go last, in first-appearance order).
    /// Default: first appearance.</summary>
    protected virtual IReadOnlyList<string> GroupOrder() => [];

    /// <summary>What the page shows when there is nothing pending.</summary>
    protected virtual IComponent EmptyState() => new EmptyState
    {
        Icon = "🎉", Title = "All caught up!",
        Description = "There is nothing pending on your plate.",
    };

    public object? OpenTodoItem(string? id)
    {
        SelectedId = id;
        foreach (var row in Rows())
            if (IdOf(row) == id)
                return ActionOn(row);
        return null;
    }

    public IComponent Component()
    {
        var buckets = new List<(string Key, List<QueueItem> Items)>();
        foreach (var row in Rows())
        {
            var id = IdOf(row);
            var key = GroupOf(row);
            var index = buckets.FindIndex(b => b.Key == key);
            if (index < 0)
            {
                buckets.Add((key, []));
                index = buckets.Count - 1;
            }
            buckets[index].Items.Add(new QueueItem
            {
                Id = id, Title = TitleOf(row), Caption = CaptionOf(row),
                Badges = BadgesOf(row), Selected = id is not null && id == SelectedId,
            });
        }
        if (buckets.Count == 0) return EmptyState();
        var order = GroupOrder();
        // OrderBy is stable: buckets not listed keep their first-appearance order, last.
        var ordered = order.Count == 0 ? buckets : buckets.OrderBy(b => Rank(b.Key)).ToList();
        return new TaskQueue
        {
            ActionId = "openTodoItem",
            Groups = ordered.Select(b => new QueueGroup
            {
                Label = GroupLabel(b.Key, b.Items.Count), Items = b.Items,
            }).ToList(),
        };

        int Rank(string key)
        {
            for (var i = 0; i < order.Count; i++)
                if (order[i] == key) return i;
            return order.Count;
        }
    }
}

/// <summary>The non-generic face of <see cref="GeneralOverview{TRow}"/>: lets the sync handler
/// read and write the selected record without knowing the row type.</summary>
public interface IGeneralOverview
{
    /// <summary>The query parameter of the page's URL that carries the selected record
    /// (<c>/requisitions?record=r2</c>, Java's <c>GeneralOverview.URL_PARAMETER</c>): switching
    /// writes it, loading the page reads it; without it the first option is shown.</summary>
    const string UrlParameter = "record";

    /// <summary>The switcher value (empty selects the first option).</summary>
    string? Record { get; set; }

    /// <summary>The switcher's records (Java's GeneralOverview.switcherOptions).</summary>
    IReadOnlyList<Option> RecordOptions();

    /// <summary>Set by the sync handler when the page is a level of a trail (navigation in depth
    /// §7): its records go to the trail's level — the breadcrumb's switcher — and the page does not
    /// draw its own switcher field.</summary>
    bool SwitcherInTrail { get; set; }
}

/// <summary>Record overview page (the Redwood "General Overview" template, the C# analogue of
/// Java's GeneralOverview archetype): a record context switcher at the top jumps between records
/// without leaving the page; the selected record renders below — typically an EntityHeader over
/// property cards. Implement <see cref="SwitcherOptions"/>, <see cref="Load"/> and
/// <see cref="Overview"/>. The selected record is in the page's URL (<c>?record=&lt;id&gt;</c>).</summary>
public abstract class GeneralOverview<TRow> : IComponentTreeSupplier, IRefreshOnChange, IGeneralOverview
{
    /// <summary>The switcher value (bound from componentState); empty selects the first option.</summary>
    public string? Record { get; set; }

    /// <inheritdoc/>
    public IReadOnlyList<Option> RecordOptions() => SwitcherOptions();

    /// <inheritdoc/>
    public bool SwitcherInTrail { get; set; }

    public string RefreshActionId => "switchRecord";
    public int RefreshDebounceMillis => 0;

    /// <summary>The context switcher's entries (value = record id, label = what the user reads).</summary>
    protected abstract IReadOnlyList<Option> SwitcherOptions();

    /// <summary>Loads the record behind a switcher value. Null hides the overview.</summary>
    protected abstract TRow? Load(string id);

    /// <summary>The record's overview — typically an EntityHeader with the title/badges/facts strip
    /// over property cards.</summary>
    protected abstract IComponent Overview(TRow row);

    /// <summary>The contextual info panel (the Redwood general-overview info slot): secondary,
    /// read-only context about the record drawn beside the overview on wide pages and stacked with
    /// it on narrow ones (above it when <see cref="GeneralOverviewDisplay.PromoteInfoSlot"/> is On).
    /// Null (default) = no info panel. (Java's GeneralOverview.info.)</summary>
    protected virtual IComponent? Info(TRow row) => null;

    /// <summary>The info panel's width on wide pages (a CSS length).</summary>
    protected virtual string InfoWidth => "20rem";

    /// <summary>This page's built-in affordances (see <see cref="GeneralOverviewDisplay"/>).</summary>
    protected virtual GeneralOverviewDisplay Display => GeneralOverviewDisplay.Defaults;

    /// <summary>The record switcher's label ("Order", "Employee"…); empty (the default) = no label.
    /// EXPERIMENTAL. (Java's GeneralOverview.recordLabel.)</summary>
    protected virtual string RecordLabel => "";

    /// <summary>What to show when no record is selected/found.</summary>
    protected virtual IComponent EmptyOverview() => new EmptyState
    {
        Icon = "🗂", Title = "Select a record", Description = "Pick a record in the switcher above.",
    };

    public IComponent Component()
    {
        var options = SwitcherOptions();
        if (string.IsNullOrEmpty(Record) && options.Count > 0) Record = options[0].Value;
        var row = string.IsNullOrEmpty(Record) ? default : Load(Record!);
        return new VerticalLayout
        {
            Id = Archetypes.IdOf(this), Spacing = true,
            Content = SwitcherInTrail
                ? [row is null ? EmptyOverview() : WithInfo(row)]
                :
                [
                    new FormField { FieldId = "record", Label = RecordLabel ?? "", Options = options },
                    row is null ? EmptyOverview() : WithInfo(row),
                ],
        };
    }

    /// <summary>main + info on the one responsive grid: side by side on wide pages, stacked below
    /// 48rem; the stacked order is the child order, which promoteInfoSlot flips (info first = on
    /// top). Without an info panel the overview travels alone.</summary>
    private IComponent WithInfo(TRow row)
    {
        var main = Overview(row);
        var display = Display;
        var info = display.Info.Shown() ? Info(row) : null;
        if (info is null) return main;
        IReadOnlyList<IComponent> slots = display.PromoteInfoSlot.Enabled()
            ? [new Slotted("info", info), new Slotted("main", main)]
            : [new Slotted("main", main), new Slotted("info", info)];
        return new ResponsiveGrid
        {
            Id = "general-overview",
            Columns = [GridTrack.Fill(), GridTrack.Fixed(InfoWidth)],
            StackBelow = "48rem",
            GridTemplateAreas = "\"main info\"",
            Content = slots,
        };
    }
}

/// <summary>The non-generic face of <see cref="CalendarPage"/>: lets the sync handler run the
/// archetype's built-in actions (period navigation, view switch, event/day click, create) without
/// reflection (the analogue of Java dispatching the archetype's @Action methods by name).</summary>
public interface ICalendarPage
{
    /// <summary>Finds the event behind a clicked event id and returns its ActionOn result; null
    /// means "unknown event / nothing to do" (the handler then re-renders the page, like Java
    /// returning `this`).</summary>
    object? OpenCalendarEvent(string? id);

    /// <summary>Runs ActionOnDay for a clicked date cell (ISO date); null means "nothing to do".</summary>
    object? OpenCalendarDay(string? date);

    /// <summary>Moves the displayed period one step back (a month, a week or a day, by the view).</summary>
    void PreviousMonth();

    /// <summary>Moves the displayed period one step forward (a month, a week or a day, by the view).</summary>
    void NextMonth();

    /// <summary>Moves the displayed period back to today.</summary>
    void GoToday();

    /// <summary>Moves the displayed period to the one holding <paramref name="date"/> (an ISO date —
    /// what a renderer's date picker dispatches as <c>goCalendarToDate</c>); an unparseable date is
    /// ignored. Default: nothing, for implementations written before it existed.
    /// Experimental (since 3.0).</summary>
    void GoToDate(string? date) { }

    /// <summary>Switches to the requested view (month|week|day|list|year|rolling|past); ignored when null.</summary>
    void SwitchView(string? view);

    /// <summary>Switches to the requested view and moves to <paramref name="date"/> (an ISO date,
    /// optional): what a calendar's drill-down dispatches (<c>_view</c> + <c>_date</c>). Default:
    /// the view only, for implementations written before it existed. Experimental (since 3.4).</summary>
    void SwitchView(string? view, string? date) => SwitchView(view);

    /// <summary>Runs the "+ Create" action; null means "nothing to do" (re-render).</summary>
    object? CreateCalendarEvent();
}

/// <summary>Calendar page (the Redwood "Calendar" template, the C# analogue of Java's CalendarPage
/// archetype): a full <see cref="Calendar"/> under the page's calendar toolbar — previous/next
/// chevrons, a <i>Today</i> button, the view switcher and an optional primary <i>+ Create</i>
/// button — where clicking an event <b>acts on it</b> (typically navigating to its detail).
/// Navigation re-runs <see cref="Events"/> for the newly displayed period (once per month it
/// touches), so events can be fetched per month from the backend. Implement <see cref="Events"/>
/// and <see cref="ActionOn"/>; <see cref="InitialMonth"/> defaults to the current month,
/// <see cref="ShowCreate"/> and <see cref="CreateAction"/> enable the create flow,
/// <see cref="Views"/> enables the week/day/list views (the chevrons then step by the view's
/// period), <see cref="Days"/> puts a label and a tone in each date's cell and
/// <see cref="DaysClickable"/> + <see cref="ActionOnDay"/> make the cells themselves act. Since 3.4
/// <see cref="Views"/> may also list Year (the chevrons step by a year; a click on a day or a month
/// drills into it) and the rolling windows Rolling and Past, sized by <see cref="RollingDays"/> and
/// <see cref="PastDays"/> (the chevrons step by the window).</summary>
public abstract class CalendarPage : IComponentTreeSupplier, ICalendarPage
{
    /// <summary>The displayed anchor date (ISO-8601; bound from componentState).</summary>
    public string? Month { get; set; }

    /// <summary>The last clicked event's id (bound from componentState; set by the event click).</summary>
    public string? EventId { get; set; }

    /// <summary>The current view (month|week|day|list; bound from componentState).</summary>
    public string? View { get; set; }

    /// <summary>The events of a month (any day of it, for the grid to place them).</summary>
    protected abstract IReadOnlyList<CalendarEvent> Events(DateOnly month);

    /// <summary>What clicking an event does — typically a route string to navigate to its detail,
    /// or any other Mateu action result (a Message, a Drawer/Dialog, ...).</summary>
    protected abstract object? ActionOn(CalendarEvent ev);

    /// <summary>The initially displayed month. Default: the current month.</summary>
    protected virtual DateOnly InitialMonth() => DateOnly.FromDateTime(DateTime.Today);

    /// <summary>Whether the primary "+ Create" button shows in the toolbar. Default: false.</summary>
    protected virtual bool ShowCreate => false;

    /// <summary>What the "+ Create" button does (required when <see cref="ShowCreate"/> is true).</summary>
    protected virtual object? CreateAction() => null;

    /// <summary>The views the user can switch between; the first one is the initial view.
    /// Default: the month view only (no switcher).</summary>
    protected virtual IReadOnlyList<CalendarView> Views() => [CalendarView.Month];

    /// <summary>A label and a tone for each date's cell, from <paramref name="from"/> to
    /// <paramref name="to"/> (inclusive).</summary>
    protected virtual IReadOnlyList<CalendarDay> Days(DateOnly from, DateOnly to) => [];

    /// <summary>Whether the date cells themselves are clickable (<see cref="ActionOnDay"/>).
    /// Default: false.</summary>
    protected virtual bool DaysClickable => false;

    /// <summary>What clicking a date's cell does — e.g. open that day's availability.</summary>
    protected virtual object? ActionOnDay(DateOnly date) => null;

    /// <summary>How many days the Rolling view shows, starting at the anchor date. Default: 30.
    /// Experimental (since 3.4).</summary>
    protected virtual int RollingDays() => 30;

    /// <summary>How many days the Past view shows, ending at the anchor date. Default: 30.
    /// Experimental (since 3.4).</summary>
    protected virtual int PastDays() => 30;

    private static int WindowOf(int days) => Math.Max(1, days);

    private DateOnly CurrentMonth() =>
        Month is not null && DateOnly.TryParse(Month, out var parsed) ? parsed : InitialMonth();

    private IReadOnlyList<CalendarView> AllowedViews()
    {
        var views = Views();
        return views.Count == 0 ? [CalendarView.Month] : views;
    }

    private CalendarView CurrentView()
    {
        var allowed = AllowedViews();
        if (View is not null)
            foreach (var view in allowed)
                if (ViewName(view) == View)
                    return view;
        return allowed[0];
    }

    /// <summary>The first and last date of the period the view shows around the anchor.</summary>
    private (DateOnly From, DateOnly To) Period(CalendarView view, DateOnly anchor)
    {
        switch (view)
        {
            case CalendarView.Day:
                return (anchor, anchor);
            case CalendarView.Week:
                var monday = anchor.AddDays(-(((int)anchor.DayOfWeek + 6) % 7));
                return (monday, monday.AddDays(6));
            case CalendarView.Year:
                return (new DateOnly(anchor.Year, 1, 1), new DateOnly(anchor.Year, 12, 31));
            case CalendarView.Rolling:
                return (anchor, anchor.AddDays(WindowOf(RollingDays()) - 1));
            case CalendarView.Past:
                return (anchor.AddDays(-(WindowOf(PastDays()) - 1)), anchor);
            default:
                var first = new DateOnly(anchor.Year, anchor.Month, 1);
                return (first, first.AddMonths(1).AddDays(-1));
        }
    }

    /// <summary>The events of the period: one <see cref="Events"/> call per month it touches,
    /// deduplicated by id (or title@date when there is none).</summary>
    private List<CalendarEvent> EventsOf(DateOnly from, DateOnly to)
    {
        var byKey = new Dictionary<string, CalendarEvent>();
        var ordered = new List<CalendarEvent>();
        for (var month = new DateOnly(from.Year, from.Month, 1); month <= to; month = month.AddMonths(1))
            foreach (var ev in Events(month))
            {
                var key = ev.Id ?? $"{ev.Title}@{(ev.Date is { } d ? Iso(d) : "null")}";
                if (byKey.TryAdd(key, ev)) ordered.Add(ev);
            }
        return ordered;
    }

    private DateOnly Step(DateOnly anchor, int direction) => CurrentView() switch
    {
        CalendarView.Week => anchor.AddDays(7 * direction),
        CalendarView.Day => anchor.AddDays(direction),
        CalendarView.Year => anchor.AddYears(direction),
        CalendarView.Rolling => anchor.AddDays(direction * WindowOf(RollingDays())),
        CalendarView.Past => anchor.AddDays(direction * WindowOf(PastDays())),
        _ => anchor.AddMonths(direction),
    };

    public object? OpenCalendarEvent(string? id)
    {
        EventId = id;
        var (from, to) = Period(CurrentView(), CurrentMonth());
        foreach (var ev in EventsOf(from, to))
            if (ev.Id == id)
                return ActionOn(ev);
        return null;
    }

    public object? OpenCalendarDay(string? date) =>
        date is not null && DateOnly.TryParse(date, out var parsed) ? ActionOnDay(parsed) : null;

    public void PreviousMonth() => Month = Iso(Step(CurrentMonth(), -1));

    public void NextMonth() => Month = Iso(Step(CurrentMonth(), 1));

    public void GoToday() => Month = Iso(DateOnly.FromDateTime(DateTime.Today));

    /// <summary>Moves the displayed period to the one holding <paramref name="date"/> (an ISO date);
    /// an unparseable date is ignored. Experimental (since 3.0).</summary>
    public void GoToDate(string? date)
    {
        if (date is not null && DateOnly.TryParse(date, System.Globalization.CultureInfo.InvariantCulture, out var parsed))
            Month = Iso(parsed);
    }

    public void SwitchView(string? view) => SwitchView(view, null);

    /// <summary>Switches to <paramref name="view"/> when it is one of <see cref="Views"/> — a
    /// requested <c>day</c> the page lacks shows the month instead (a drill-down from the year view),
    /// any other unknown view is ignored — and moves to <paramref name="date"/> (an ISO date) when it
    /// parses. Experimental (since 3.4).</summary>
    public void SwitchView(string? view, string? date)
    {
        if (view is not null)
        {
            var allowed = AllowedViews().Select(ViewName).ToList();
            var name = view;
            if (!allowed.Contains(name) && name == "day") name = "month";
            if (allowed.Contains(name)) View = name;
        }
        if (date is not null && DateOnly.TryParse(date, System.Globalization.CultureInfo.InvariantCulture, out var parsed))
            Month = Iso(parsed);
    }

    public object? CreateCalendarEvent() => CreateAction();

    public IComponent Component()
    {
        var anchor = CurrentMonth();
        var view = CurrentView();
        var (from, to) = Period(view, anchor);
        // Every event chip dispatches the same uniform actionId; the clicked event travels in the
        // action's parameters (_clickedEvent) and the archetype finds it back by id (Java parity).
        var events = EventsOf(from, to)
            .Select(ev => ev with { ActionId = "openCalendarEvent" })
            .ToList();
        var buttons = new List<IComponent>
        {
            new Button("‹", "previousCalendarMonth"),
            new Button("Today", "goCalendarToday"),
            new Button("›", "nextCalendarMonth"),
        };
        var views = Views();
        if (views.Count > 1)
            foreach (var option in views)
                buttons.Add(new Button(ViewLabel(option), "switchCalendarView")
                {
                    Primary = option == view,
                    Parameters = new Dictionary<string, object?> { ["_view"] = ViewName(option) },
                });
        if (ShowCreate) buttons.Add(new Button("+ Create", "createCalendarEvent") { Primary = true });
        return new VerticalLayout
        {
            Id = Archetypes.IdOf(this), Spacing = true,
            Content =
            [
                new HorizontalLayout
                {
                    Spacing = true, Wrap = true, Style = "align-items: center;", Content = buttons,
                },
                new Calendar
                {
                    Month = anchor, Events = events, View = view,
                    Days = Days(from, to),
                    DayActionId = DaysClickable ? "openCalendarDay" : null,
                    RollingDays = WindowOf(RollingDays()),
                    PastDays = WindowOf(PastDays()),
                    ViewActionId = views.Count > 1 ? "switchCalendarView" : null,
                },
            ],
        };
    }

    private static string ViewName(CalendarView view) => view.ToString().ToLowerInvariant();

    private string ViewLabel(CalendarView view) => view switch
    {
        CalendarView.Week => "Week",
        CalendarView.Day => "Day",
        CalendarView.List => "List",
        CalendarView.Year => "Year",
        CalendarView.Rolling => $"Next {WindowOf(RollingDays())} days",
        CalendarView.Past => $"Past {WindowOf(PastDays())} days",
        _ => "Month",
    };

    private static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd");
}

/// <summary>Implemented by a Gantt page so the SyncHandler can route a bar click to the archetype.</summary>
public interface IGanttPage
{
    /// <summary>The task bars of the canvas (used to resolve a clicked task id).</summary>
    IReadOnlyList<GanttTask> GanttTasks();

    /// <summary>Resolves the clicked task id and returns its detail overlay (a Drawer), or null.</summary>
    object? SelectGanttTask(string? taskId);
}

/// <summary>Gantt page (the Oracle Redwood "Gantt page" template): a full-bleed scheduling canvas
/// laid out edge-to-edge — a <see cref="Gantt"/> tape chart of <see cref="Tasks"/> — with an
/// optional <see cref="Detail"/> panel docked below it and a heading from [Title]. Clicking a bar
/// opens the task in a side <see cref="Drawer"/>. (Java parity: GanttPage.)</summary>
public abstract class GanttPage : IComponentTreeSupplier, IPageWidthSupplier, IGanttPage
{
    public virtual PageWidthStyle? PageWidth() => PageWidthStyle.EdgeToEdge;

    /// <summary>The bars of the scheduling canvas — one GanttTask per row.</summary>
    protected abstract IReadOnlyList<GanttTask> Tasks();

    /// <summary>Optional detail panel docked below the canvas (the Redwood bottom panel); null = none.</summary>
    protected virtual IComponent? Detail() => null;

    /// <summary>An optional PERSISTENT bottom drawer of supporting data (typically tables) — the
    /// Redwood Gantt page uses a docked bottom drawer AND a side task drawer at the same time. When
    /// non-null it is composed as a collapsible, modeless bottom <see cref="Drawer"/> that stays
    /// docked while the side task drawer opens over the canvas on a bar click, so both are usable at
    /// once. null (default) means no bottom drawer.</summary>
    protected virtual IComponent? BottomPanel() => null;

    /// <summary>Header title of the persistent BottomPanel bottom drawer.</summary>
    protected virtual string BottomPanelTitle() => "Details";

    /// <summary>The page heading above the canvas; defaults to the class [Title], null/blank hides it.</summary>
    protected virtual string? Heading =>
        GetType().GetCustomAttribute<TitleAttribute>()?.Value is { Length: > 0 } t ? t : null;

    public IComponent Component()
    {
        var content = new List<IComponent>();
        if (Heading is { Length: > 0 } h)
            content.Add(new Text(h) { Id = "gantt-page-title", Size = "xl", NoMargins = true, Style = "font-weight: 600;" });
        content.Add(new Gantt { Id = "gantt", Tasks = Tasks(), OnTaskSelectionActionId = "selectGanttTask" });
        if (Detail() is { } d) content.Add(new Card { Id = "gantt-detail", Content = d });
        if (BottomPanel() is { } bottom)
            // A persistent, collapsible, modeless bottom drawer docked to the viewport bottom — it
            // stays put while the side task drawer opens over the canvas, so both are used at once.
            content.Add(new Drawer
            {
                Id = "gantt-bottom-drawer",
                HeaderTitle = BottomPanelTitle(),
                Position = DrawerPosition.Bottom,
                Collapsible = true,
                Modeless = true,
                Content = bottom,
            });
        return new VerticalLayout { Id = "gantt-page", Spacing = true, Content = content };
    }

    public IReadOnlyList<GanttTask> GanttTasks() => Tasks();

    public object? SelectGanttTask(string? taskId)
    {
        var task = Tasks().FirstOrDefault(t => t.Id == taskId);
        return task is null ? null : TaskDrawer(task);
    }

    /// <summary>The drawer opened when a bar is clicked — a side General Drawer with the task title
    /// and Detail. Override to customise (size, position, peer navigation…).</summary>
    protected virtual Drawer TaskDrawer(GanttTask task) =>
        new() { Id = "gantt-task-drawer", HeaderTitle = task.Title, Size = DrawerSize.M, Content = TaskDetail(task) };

    /// <summary>Content shown for a clicked task inside TaskDrawer. Defaults to dates + progress.</summary>
    protected virtual IComponent TaskDetail(GanttTask task) =>
        new Text($"{task.Start:yyyy-MM-dd} → {task.End:yyyy-MM-dd} · {Math.Round(task.Progress)}% completado");
}

/// <summary>Implemented by a Data-management page so the SyncHandler can flip its active view.</summary>
public interface IDataManagement
{
    /// <summary>The active view: "grid" (default) or "gantt".</summary>
    string View { get; set; }
}

/// <summary>Data management page (the Oracle Redwood "Data management" template): a dense,
/// full-width page that shows the same data set two ways — a data grid and a Gantt timeline — with a
/// toolbar switcher to flip between them. Supply <see cref="GridView"/> and <see cref="GanttView"/>;
/// the active view is kept in <see cref="View"/> and the page re-renders in place on switch.
/// (Java parity: DataManagement.)</summary>
public abstract class DataManagement : IComponentTreeSupplier, IPageWidthSupplier, IDataManagement
{
    /// <summary>The active view: "grid" (default) or "gantt". Bound from componentState.</summary>
    public string View { get; set; } = "grid";

    /// <summary>Whether the end panel is open; null = its <see cref="DockedPanel.Open"/> default.
    /// Bound from componentState ("endOpen").</summary>
    public bool? EndOpen { get; set; }

    /// <summary>Whether the bottom panel is open; null = its <see cref="DockedPanel.Open"/> default.
    /// Bound from componentState ("bottomOpen").</summary>
    public bool? BottomOpen { get; set; }

    public virtual PageWidthStyle? PageWidth() => PageWidthStyle.FullWidth;

    /// <summary>A panel docked at the END of the content (the Redwood data-management innerEnd
    /// slot): a details pane beside the grid/gantt, which shrinks to make room (it reflows, it does
    /// not overlay). The page adds a toggle for it to its toolbar. Null (default) = none. (Java's
    /// DataManagement.endPanel.)</summary>
    protected virtual DockedPanel? EndPanel() => null;

    /// <summary>A panel docked UNDER the content (the Redwood data-management innerBottom slot): a
    /// messages, log or totals strip, toggled from the toolbar like <see cref="EndPanel"/>. Null
    /// (default) = none. (Java's DataManagement.bottomPanel.)</summary>
    protected virtual DockedPanel? BottomPanel() => null;

    /// <summary>Flips the end panel (the toolbar's toggleEndPanel action).</summary>
    public void ToggleEndPanel() => EndOpen = !(EndPanel() is { } end && (EndOpen ?? end.Open));

    /// <summary>Flips the bottom panel (the toolbar's toggleBottomPanel action).</summary>
    public void ToggleBottomPanel() =>
        BottomOpen = !(BottomPanel() is { } bottom && (BottomOpen ?? bottom.Open));

    /// <summary>The data-grid view (typically a dense table — an embedded crud/listing or a Grid).</summary>
    protected abstract IComponent GridView();

    /// <summary>The Gantt/timeline view of the same data.</summary>
    protected abstract IComponent GanttView();

    protected virtual string GridLabel => "Grid";
    protected virtual string GanttLabel => "Gantt";

    /// <summary>Page heading above the toolbar; defaults to the class [Title], null/blank hides it.</summary>
    protected virtual string? Heading =>
        GetType().GetCustomAttribute<TitleAttribute>()?.Value is { Length: > 0 } t ? t : null;

    public IComponent Component()
    {
        var gantt = View == "gantt";
        var end = EndPanel();
        var bottom = BottomPanel();
        var endOpen = end is not null && (EndOpen ?? end.Open);
        var bottomOpen = bottom is not null && (BottomOpen ?? bottom.Open);
        var content = new List<IComponent>();
        if (Heading is { Length: > 0 } h)
            content.Add(new Text(h) { Id = "data-management-title", Size = "xl", NoMargins = true, Style = "font-weight: 600;" });
        var toolbar = new List<IComponent>
        {
            new Button(GridLabel, "switchToGrid") { Primary = !gantt },
            new Button(GanttLabel, "switchToGantt") { Primary = gantt },
        };
        if (end is not null) toolbar.Add(PanelToggle(end, "toggleEndPanel", endOpen));
        if (bottom is not null) toolbar.Add(PanelToggle(bottom, "toggleBottomPanel", bottomOpen));
        content.Add(new HorizontalLayout
        {
            Id = "data-management-toolbar", Spacing = true, Style = "align-items: center;",
            Content = toolbar,
        });
        var main = gantt ? GanttView() : GridView();
        if (endOpen)
            // the end panel REFLOWS the content: a fill track for the view + a fixed one for the
            // panel, stacking below 48rem (the panel then goes under the view)
            main = new ResponsiveGrid
            {
                Id = "data-management-body",
                Columns = [GridTrack.Fill(), GridTrack.Fixed(end!.Size ?? "22rem")],
                StackBelow = "48rem",
                Content =
                [
                    main,
                    Docked(end, "toggleEndPanel",
                        "border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1));"
                        + " padding-left: var(--lumo-space-m, 1rem);"),
                ],
            };
        content.Add(main);
        if (bottomOpen)
            content.Add(Docked(bottom!, "toggleBottomPanel",
                "border-top: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1));"
                + " padding-top: var(--lumo-space-s, .5rem); max-height: "
                + (bottom!.Size ?? "16rem") + "; overflow: auto;"));
        return new VerticalLayout { Id = "data-management", Spacing = true, Content = content };
    }

    private static Button PanelToggle(DockedPanel panel, string actionId, bool open) =>
        new(panel.Title, actionId)
        {
            Id = string.IsNullOrEmpty(panel.Id) ? actionId : panel.Id + "-toggle",
            ButtonStyle = open ? "primary" : "tertiary",
        };

    private static VerticalLayout Docked(DockedPanel panel, string closeActionId, string style)
    {
        var body = new List<IComponent>
        {
            new HorizontalLayout
            {
                Style = "align-items: center; width: 100%;",
                Content =
                [
                    new Text(panel.Title) { Size = "m", NoMargins = true, Style = "font-weight: 600; flex: 1;" },
                    new Button("✕", closeActionId) { ButtonStyle = "tertiary" },
                ],
            },
        };
        if (panel.Content is not null) body.Add(panel.Content);
        return new VerticalLayout { Id = panel.Id, CssClasses = "mateu-docked-panel", Style = style, Content = body };
    }
}
