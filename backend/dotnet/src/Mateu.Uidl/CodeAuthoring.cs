using Mateu.Dtos;
using Access = Mateu.Uidl.Access;

// The code-authoring types live in the Mateu.Uidl ASSEMBLY (since 3.0-alpha.412), so a UI module
// that only references Mateu.Uidl can author routes and app shells in code. Their full names keep
// the Mateu.Core NAMESPACE on purpose: Mateu.Core type-forwards them here, so code (and binaries)
// written against the old location keep compiling and loading — a second, same-named type in the
// Mateu.Uidl namespace would make every file importing both namespaces ambiguous (CS0104).
namespace Mateu.Core;

/// <summary>
/// One entry of a mount's route registry: what a URL resolves to. (Mirrors Java's
/// <c>io.mateu.uidl.data.RouteEntry</c> and Python's <c>RouteEntry</c>.)
/// </summary>
/// <param name="Route">Path RELATIVE to the mount, with <c>:name</c> segments for path parameters.
/// "" is the mount's root view.</param>
/// <param name="Definition">The layout file. Null when the view model supplies its own tree.</param>
/// <param name="ViewModel">The server class. <b>Optional on purpose</b>: a statically deployed route
/// has no server behind it, so a definition with no view model is a valid, complete route.</param>
/// <param name="FixedParams">Pinned — NOT overridable by the request. Re-applied on the server
/// rather than trusted from the client, or "fixed" would be a suggestion and flipping one via the
/// query string would be a capability escalation.</param>
/// <param name="DefaultParams">Seeded — the request may override them.</param>
/// <param name="Parent">The ABSOLUTE route of the screen whose slot this route fills, or null for a
/// top-level route. A sub-route with a parent does not replace the page: the parent renders its
/// shell and this route's screen is nested into the parent's slot. Set when the authored
/// <c>children</c> tree is flattened. (Mirrors Java's RouteEntry.parent.)</param>
/// <param name="Children">Sub-routes nested under this one, authored RELATIVE to it. Each child
/// fills this screen's slot. This is the AUTHORING shape; the registry flattens it into absolute
/// entries carrying <c>Parent</c>, so a table entry read at runtime has an empty Children.</param>
/// <param name="State">Literal values that seed the route's component/route state on entry (the
/// componentState scope). They enter at the client-state/defaults precedence level, so a pinned
/// parameter still wins. (Mirrors Java's RouteEntry.state.)</param>
/// <param name="AppState">Literal values that seed the app state on entry (the app-scoped store
/// that [AppContext] also feeds, persisted across navigation). (Mirrors RouteEntry.appState.)</param>
/// <param name="Data">The route's component/route data, a reference to a named data source; there
/// is no literal data channel, data is always sourced. Resolved when the route loads.</param>
/// <param name="AppData">The route's app data, a reference to a named data source resolved once at
/// app scope (shared across routes).</param>
/// <param name="Access">Who may reach this route (<c>access:</c> in routes.yaml): a caller who does
/// not satisfy it gets 403 for the route and every route nested under it — the same as a
/// class-level [EyesOnly] view. Null = anybody. (Mirrors Java's RouteEntry.access.)</param>
public sealed record RouteEntry(
    string Route,
    string? Definition,
    string? ViewModel,
    IReadOnlyDictionary<string, object?> FixedParams,
    IReadOnlyDictionary<string, object?> DefaultParams,
    string? Parent = null,
    IReadOnlyList<RouteEntry>? Children = null,
    IReadOnlyDictionary<string, object?>? State = null,
    IReadOnlyDictionary<string, object?>? AppState = null,
    RestDataSourceDto? Data = null,
    RestDataSourceDto? AppData = null,
    Access? Access = null)
{
    /// <summary>Whether this route declares an identity restriction (<c>access:</c>): a caller who
    /// does not satisfy it is refused this route and every route nested under it (403).</summary>
    public bool RestrictsAccess() => Access is { } a && a.Restricts() || Also.Any(g => g.Restricts());

    /// <summary>What the caller must hold besides <see cref="Access"/>: the other access keys of the entry, of
    /// the file of routes it is in and of the UI that lists that file.</summary>
    internal IReadOnlyList<Access> Also { get; init; } = [];

    /// <summary>Whether the caller holds everything this route asks for (its ancestors not included).</summary>
    internal bool IsGranted(Func<Access?, bool> granted) => (Access is null || granted(Access)) && Also.All(granted);

    public static RouteEntry Of(string route, string? viewModel) =>
        new(route, null, viewModel, EmptyParams, EmptyParams);

    internal static readonly IReadOnlyDictionary<string, object?> EmptyParams =
        new Dictionary<string, object?>();

    /// <summary>Whether this route fills the slot of a parent screen rather than replacing the page.</summary>
    public bool HasParent() => !string.IsNullOrWhiteSpace(Parent);

    /// <summary>The child that opens when this route is reached on its own (its route relative to
    /// this one); null = the first visible child. (Mirrors Java's RouteEntry.defaultChild.)</summary>
    public string? DefaultChild { get; init; }

    /// <summary>A feature flag (optionally negated with <c>!</c>): as a child route, the tab is
    /// offered only while it is on (an <see cref="Mateu.Uidl.IFeatureFlags"/> answers it); its route
    /// keeps answering. (Mirrors Java's RouteEntry.show.)</summary>
    public string? Show { get; init; }

    /// <summary>How a CHILD route is shown: <c>page</c> — its own page, a level the user drills into,
    /// with every ancestor's path parameters still available (the <c>route</c> scope) — or <c>slot</c>
    /// — the content of its parent screen's slot (a record master's tab). Null = the default: slot
    /// when an ancestor is an app with a slot, page otherwise. A page child is never offered as a tab.
    /// (Mirrors Java's RouteEntry.display.) EXPERIMENTAL.</summary>
    public string? Display { get; init; }

    /// <summary><c>display: page</c>.</summary>
    public const string DisplayPage = "page";

    /// <summary><c>display: slot</c>.</summary>
    public const string DisplaySlot = "slot";

    /// <summary>Whether this route declares <c>display: page</c>.</summary>
    public bool DeclaresPageDisplay() =>
        string.Equals(Display?.Trim(), DisplayPage, StringComparison.OrdinalIgnoreCase);

    /// <summary>How this level names itself in the trail (the breadcrumb of the levels navigated):
    /// literal text, or a template over the <c>route</c> scope (<c>Order ${route.orderId}</c>) the
    /// server fills. A template reading anything else is left to the client (the title the user saw,
    /// else the id). Null = the layout's title, else the view model's [Title], else (a collection)
    /// its segment. (Mirrors Java's RouteEntry.title.) EXPERIMENTAL.</summary>
    public string? Title { get; init; }

    /// <summary>What this level is: <c>collection</c> or <c>record</c>. Null = inferred (a route whose
    /// last segment is a <c>:param</c> is a record, any other a collection; a view model's [Level]
    /// also declares it). (Mirrors Java's RouteEntry.kind.) EXPERIMENTAL.</summary>
    public string? Kind { get; init; }

    /// <summary><c>kind: collection</c>.</summary>
    public const string KindCollection = "collection";

    /// <summary><c>kind: record</c>.</summary>
    public const string KindRecord = "record";

    /// <summary>The declared <c>Kind</c>, else <c>record</c> when the last segment is a path
    /// parameter, else <c>collection</c>. (Java's RouteEntry.levelKindOrInferred.)</summary>
    public string LevelKindOrInferred()
    {
        if (!string.IsNullOrWhiteSpace(Kind)) return Kind.Trim().ToLowerInvariant();
        var segments = Route.Split('/');
        var last = segments.Length == 0 ? "" : segments[^1];
        return last.StartsWith(':') ? KindRecord : KindCollection;
    }

    public IReadOnlyList<string> PathParams() =>
        Route.Split('/')
            .Where(s => s.StartsWith(':') && s.Length > 1)
            .Select(s => s[1..])
            .ToList();

    /// <summary>Whatever the request brought, then <c>State</c> and the defaults filling only what is
    /// still missing (a null counts as missing), then the fixed ones — which win over everything,
    /// which is the whole point of declaring them fixed.</summary>
    public Dictionary<string, object?> ResolveParams(IReadOnlyDictionary<string, object?>? fromRequest)
    {
        var resolved = new Dictionary<string, object?>();
        if (fromRequest is not null)
            foreach (var kv in fromRequest) resolved[kv.Key] = kv.Value;
        // `State` seeds at the defaults level (literal component state the route brings).
        foreach (var seeds in new[] { State, DefaultParams })
        {
            if (seeds is null) continue;
            foreach (var kv in seeds)
                if (resolved.GetValueOrDefault(kv.Key) is null) resolved[kv.Key] = kv.Value;
        }
        foreach (var kv in FixedParams) resolved[kv.Key] = kv.Value;
        return resolved;
    }
}

/// <summary>
/// Implemented by a class that contributes entries to the app's route registry IN CODE, rather than
/// declaring them in <c>routes.yaml</c> — for routes that come from configuration, a database, or
/// that differ per environment. The programmatic half of the authored side of the two-producer route
/// table (the C# mirror of Java's <c>RouteEntrySupplier</c>).
///
/// <para>An attribute can only express the one-to-one case (one class, one route). A <see
/// cref="RouteEntry"/> built here expresses the FULL model the YAML can — a route binding a
/// definition, a view model and pinned parameters independently, one definition serving several
/// routes, nested-slot sub-routes, and a route with NO view model at all.</para>
///
/// <para>Discovered by reflection across the scanned assemblies (like the <c>[UI]</c> views) and
/// instantiated with a parameterless constructor. The entries join the AUTHORED half and are
/// consulted by resolution; an entry in <c>routes.yaml</c> for the same route still wins, so the
/// order is <b>routes.yaml &gt; this supplier &gt; attribute-derived</b>.</para>
/// </summary>
public interface IRouteEntrySupplier
{
    IReadOnlyList<RouteEntry> Routes();
}

/// <summary>
/// Implemented by the <c>[App]</c> class to compose its navigation menu IN CODE at request time,
/// instead of (or in addition to) the static <c>[MenuItem]</c>/<c>[RemoteMenu]</c> attributes — for
/// a menu that depends on the user, configuration, or a database. The C# mirror of Java's
/// <c>MenuSupplier</c>. Returns the menu tree as wire menu items, so both leaf kinds compose: a
/// route link (<c>Route</c> set) and a rule link (<c>Rules</c> set), plus submenus.
/// </summary>
public interface IMenuSupplier
{
    IReadOnlyList<MenuItemDto> Menu();
}

/// <summary>
/// Implemented by the <c>[App]</c> class to compose the WHOLE app shell IN CODE — its chrome and its
/// menu — instead of the <c>[App]</c>/<c>[MenuItem]</c> attributes. The C# mirror of Java's
/// <c>AppSupplier</c>. Fields left null fall back to the <c>[App]</c> attribute / the derived menu.
/// </summary>
public interface IAppSupplier
{
    AppShell GetApp();
}

/// <summary>
/// A code-composed app shell: the chrome and the menu an <see cref="IAppSupplier"/> returns. The
/// lightweight C# counterpart of Java's fluent <c>AppShell</c> — the fields the port's <c>AppDto</c>
/// carries. A null field is not authored: the mapper falls back to the <c>[App]</c> attribute (or,
/// for the variant, to the auto heuristic) and to the first menu item for the home route.
/// </summary>
public sealed record AppShell(string? Title = null, IReadOnlyList<MenuItemDto>? Menu = null)
{
    public string? Subtitle { get; init; }
    public string? Variant { get; init; }
    public string? HomeRoute { get; init; }

    /// <summary>The way back up from this app — the twin of <c>[App(BackLink)]</c>; null = the
    /// attribute decides.</summary>
    public Mateu.Uidl.BackLink? BackLink { get; init; }

    /// <summary>The page width of every page that declares none — the twin of
    /// <c>[App(PageWidth)]</c>; null (or Auto) = the attribute decides.</summary>
    public Mateu.Uidl.PageWidthStyle? PageWidth { get; init; }

    /// <summary>How dense every screen is drawn — the twin of <c>[App(Density)]</c>; null = the
    /// attribute decides. (Java's AppShell.density, since 3.0.23.)</summary>
    public Mateu.Uidl.Density? Density { get; init; }

    /// <summary>The user's "Compact view" switch — the twin of <c>[App(DensityToggle)]</c>; null =
    /// the attribute decides. (Java's AppShell.densityToggle, since 3.0.23.)</summary>
    public bool? DensityToggle { get; init; }

    // ── everything else Java's fluent AppShell carries (the code twin of a YAML type: AppShell).
    //    A null member is not authored: the [App] class (or the renderer) decides. ───────────────

    /// <summary>Where the home's content is served from (another backend's base url).</summary>
    public string? HomeBaseUrl { get; init; }
    /// <summary>The server-side type the home's content load names.</summary>
    public string? HomeServerSideType { get; init; }
    /// <summary>The uri prefix of the home (a remote section's path).</summary>
    public string? HomeUriPrefix { get; init; }
    /// <summary>The consumed route of the home; null = the app's mount.</summary>
    public string? HomeConsumedRoute { get; init; }
    /// <summary>The installed app's name when the shell has no title (not on the shell's wire).</summary>
    public string? PageTitle { get; init; }
    /// <summary>"SINGLE_SLOT" | "SPLIT" — the twin of <c>[App(Layout)]</c>.</summary>
    public string? Layout { get; init; }
    /// <summary>The header's logo (a URL) — the twin of <c>[Logo]</c>.</summary>
    public string? Logo { get; init; }
    /// <summary>The browser tab's icon (a URL) — the twin of <c>[FavIcon]</c>.</summary>
    public string? Favicon { get; init; }
    /// <summary>The navigation drawer starts closed — the twin of <c>[DrawerClosed]</c>.</summary>
    public bool? DrawerClosed { get; init; }
    /// <summary>Inline CSS of the shell — the twin of <c>[App(Style)]</c>.</summary>
    public string? Style { get; init; }
    /// <summary>CSS classes of the shell — the twin of <c>[App(CssClasses)]</c>.</summary>
    public string? CssClasses { get; init; }
    /// <summary>The app's brand colour — the twin of <c>[App(AccentColor)]</c>.</summary>
    public string? AccentColor { get; init; }
    /// <summary>Components drawn in the header (slot <c>widgets</c>), before the class's.</summary>
    public IReadOnlyList<Mateu.Uidl.IComponent>? Widgets { get; init; }
    /// <summary>The shell's FLOWS: a menu RuleLink running one of them needs no round trip.</summary>
    public IReadOnlyList<Mateu.Uidl.CatalogAction>? Actions { get; init; }
    public bool? ThemeToggle { get; init; }
    public bool? CommandCenter { get; init; }
    /// <summary>No nav chrome (implies the command center).</summary>
    public bool? Chromeless { get; init; }
    public bool? AccessKeys { get; init; }
    /// <summary>"Open on mobile" — the twin of <c>[App(MobileQr)]</c>.</summary>
    public bool? MobileQr { get; init; }
    /// <summary>App-wide shortcuts / quick-launch codes, before the class's <c>[AppShortcut]</c>s.</summary>
    public IReadOnlyList<Mateu.Uidl.AppShortcut>? Shortcuts { get; init; }
    /// <summary>Live header values, before the class's <c>IHeaderValuesSupplier</c> ones.</summary>
    public IReadOnlyList<Mateu.Uidl.HeaderValue>? HeaderValues { get; init; }
    public bool? LiveUpdates { get; init; }
    public int? IdleTimeoutMinutes { get; init; }
    public int? IdleWarningSeconds { get; init; }
    public string? IdleSignOutUrl { get; init; }
    /// <summary>Header context pickers, before the class's <c>[AppContext]</c> ones.</summary>
    public IReadOnlyList<Mateu.Uidl.AppContextSelector>? ContextSelectors { get; init; }
    /// <summary>Header actions, before the class's <c>IAppActionsSupplier</c> ones.</summary>
    public IReadOnlyList<Mateu.Uidl.AppHeaderAction>? HeaderActions { get; init; }
    /// <summary>The bell over a REST source (and where reads are marked).</summary>
    public Mateu.Uidl.AppNotificationsSource? Notifications { get; init; }
    /// <summary>The palette's entity search over a REST source.</summary>
    public Mateu.Uidl.AppGlobalSearchSource? GlobalSearch { get; init; }
    /// <summary>The AI chat panel — the twin of <c>[AI]</c>.</summary>
    public Mateu.Uidl.AppAiChat? Ai { get; init; }
    /// <summary>Record presence — the twin of <c>[App(Presence)]</c>.</summary>
    public bool? Presence { get; init; }
    /// <summary>The colour scheme the app opens in — the twin of <c>[App(DefaultColorScheme)]</c>;
    /// null = the attribute decides.</summary>
    public Mateu.Uidl.ColorScheme? DefaultColorScheme { get; init; }
}
