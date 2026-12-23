using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>
/// Routed tabs — a record master whose registry <c>Children</c> are its tabs, and in-page tabs that
/// are URLs (Java's <c>RouteChains</c> + <c>RouteRegistry.chain/childrenOf/defaultChildOf</c>,
/// <c>AppMenuBuilder.childRouteTabs</c>, <c>FormLayoutBuilder.routedTabKey</c> and
/// <c>FeatureFlagGate</c>; Python's <c>routed_tabs</c>).
/// <para>A child route (<c>customers/:customerId/orders</c>) is the content of its parent's slot:
/// the parent — an app with no menu of its own, typically <c>[App(Variant = AppVariant.Tabs)]</c> —
/// offers its children as its tabs, opens its default one (<c>DefaultChild</c>, else the first
/// visible) when reached on its own, and a tab's own page does not repeat the tab's label as its
/// title (<see cref="DedupeTitle"/>). A child's <c>Show</c> names a feature flag
/// (<see cref="IFeatureFlags"/>): a tab whose flag is off leaves the bar, but its route keeps
/// answering. Every helper answers "nothing" rather than throwing.</para>
/// </summary>
internal static class RoutedTabs
{
    private sealed record Context(string? Route, IReadOnlyList<IFeatureFlags> Flags, RouteRegistry? Routes,
        MateuRegistry? Registry);

    private static readonly AsyncLocal<Context?> Current = new();

    /// <summary>Remembers the request's route, the deployment's flags and its tables for the
    /// mapping; dispose the result to forget them.</summary>
    public static IDisposable Begin(string? route, IReadOnlyList<IFeatureFlags> flags, RouteRegistry routes,
        MateuRegistry registry)
    {
        var previous = Current.Value;
        Current.Value = new Context(route, flags, routes, registry);
        return new Restore(previous);
    }

    private sealed class Restore(Context? previous) : IDisposable
    {
        public void Dispose() => Current.Value = previous;
    }

    /// <summary>The route table and the type registry of the request being handled.</summary>
    internal static (RouteRegistry? Routes, MateuRegistry? Registry) Tables => (Current.Value?.Routes, Current.Value?.Registry);

    /// <summary>The request route of the request being handled.</summary>
    public static string? RequestRoute => Current.Value?.Route;

    private static string Normalize(string? path) => RouteRegistry.Normalize((path ?? "").Split('?')[0]);

    /// <summary>A flag no <see cref="IFeatureFlags"/> knows is ON (Java's FeatureFlagGate.isOn).</summary>
    public static bool IsOn(string flag)
    {
        foreach (var supplier in Current.Value?.Flags ?? [])
        {
            bool? answer;
            try { answer = supplier.IsEnabled(flag); }
            catch (Exception) { continue; } // a broken supplier has no say
            if (answer is { } on) return on;
        }
        return true;
    }

    /// <summary>A <c>Show</c> condition — a flag name, optionally negated with <c>!</c>; blank = shown.</summary>
    public static bool Shows(string? condition)
    {
        if (string.IsNullOrWhiteSpace(condition)) return true;
        var trimmed = condition.Trim();
        var negated = trimmed.StartsWith('!');
        var flag = negated ? trimmed[1..].Trim() : trimmed;
        return negated != IsOn(flag);
    }

    /// <summary>A child route as seen from a concrete parent path: <c>Relative</c> with a leading
    /// slash (<c>/orders</c>), <c>Path</c> the child's concrete absolute path.</summary>
    public sealed record ChildRoute(RouteEntry Entry, string Relative, string Path);

    /// <summary>The authored children of the route answering <paramref name="concretePath"/>.</summary>
    public static List<ChildRoute> ChildrenOf(RouteRegistry? routes, string? concretePath)
    {
        if (routes is null || concretePath is null) return [];
        try
        {
            var normalized = Normalize(concretePath);
            if (routes.Match(normalized) is not { } match) return [];
            var parentRoute = Normalize(match.Entry.Route);
            var children = new List<ChildRoute>();
            foreach (var entry in routes.Authored().Routes)
            {
                if (!entry.HasParent() || Normalize(entry.Parent) != parentRoute) continue;
                var childRoute = Normalize(entry.Route);
                var suffix = childRoute[Math.Min(parentRoute.Length, childRoute.Length)..];
                if (!suffix.StartsWith('/')) suffix = "/" + suffix;
                children.Add(new ChildRoute(entry, suffix, "/" + normalized + suffix));
            }
            return children;
        }
        catch (Exception)
        {
            return [];
        }
    }

    /// <summary><see cref="ChildrenOf"/> without the ones whose <c>Show</c> flag is off, or whose
    /// <c>access:</c> the caller does not satisfy.</summary>
    public static List<ChildRoute> VisibleChildrenOf(RouteRegistry? routes, string? concretePath) =>
        ChildrenOf(routes, concretePath)
            // a `display: page` child is a level of its own, never one of the master's tabs
            .Where(c => !c.Entry.DeclaresPageDisplay() && Shows(c.Entry.Show) && (c.Entry.Access is not { } access || ActionGuard.Authorized(access)))
            .ToList();

    /// <summary>The default child of the route answering <paramref name="concretePath"/> among the
    /// visible ones: the one its <c>DefaultChild</c> names when that one shows, else the first.</summary>
    public static string? DefaultChildPath(RouteRegistry? routes, string? concretePath)
    {
        var children = VisibleChildrenOf(routes, concretePath);
        if (children.Count == 0) return null;
        var named = routes?.Match(Normalize(concretePath))?.Entry.DefaultChild;
        if (!string.IsNullOrWhiteSpace(named))
        {
            var wanted = "/" + Normalize(named);
            if (children.FirstOrDefault(c => c.Relative == wanted) is { } child) return child.Path;
        }
        return children[0].Path;
    }

    /// <summary>The chain answering <paramref name="path"/> (outermost first), each entry with its
    /// CONCRETE path (Java's RouteRegistry.chain).</summary>
    public static List<(RouteEntry Entry, string Path)> ChainLinks(RouteRegistry? routes, string? path)
    {
        if (routes is null || path is null) return [];
        try
        {
            var segments = Normalize(path) is { Length: > 0 } n ? n.Split('/') : [];
            return routes.Chain(path)
                .Select(e =>
                {
                    var depth = Normalize(e.Route) is { Length: > 0 } r ? r.Split('/').Length : 0;
                    return (e, "/" + string.Join('/', segments.Take(depth)));
                })
                .ToList();
        }
        catch (Exception)
        {
            return [];
        }
    }

    private static string? StaticTitleOf(MateuRegistry? registry, string? viewModel)
    {
        if (string.IsNullOrWhiteSpace(viewModel) || registry is null) return null;
        try
        {
            var title = registry.TypeByName(viewModel)?.GetCustomAttributes(typeof(TitleAttribute), false)
                .OfType<TitleAttribute>().FirstOrDefault()?.Value;
            return string.IsNullOrWhiteSpace(title) ? null : title;
        }
        catch (Exception)
        {
            return null;
        }
    }

    /// <summary>The label of a child route offered as a tab: its view model's [Title], else its
    /// segment humanized.</summary>
    public static string TabLabel(MateuRegistry? registry, RouteEntry entry, string relative)
    {
        if (StaticTitleOf(registry, entry.ViewModel) is { } title) return title;
        var trimmed = relative.Trim('/');
        var last = trimmed.Contains('/') ? trimmed[(trimmed.LastIndexOf('/') + 1)..] : trimmed;
        return Naming.HumanizeConstant(last.Replace('-', ' '));
    }

    /// <summary><paramref name="title"/> unless the request is a routed tab's own page and the title
    /// equals that tab's label or the enclosing master's title — then null: the label is drawn once,
    /// by the tab (Java's RouteChains.dedupeTitle).</summary>
    public static string? DedupeTitle(string? title)
    {
        var context = Current.Value;
        if (string.IsNullOrWhiteSpace(title) || context?.Route is not { } route) return title;
        try
        {
            var chain = ChainLinks(context.Routes, route);
            if (chain.Count < 2) return title;
            var (leaf, leafPath) = chain[^1];
            if (leaf.DeclaresPageDisplay()) return title; // a page of its own: no tab draws its label
            if ("/" + Normalize(route) != leafPath) return title; // a record inside the tab
            var (parent, parentPath) = chain[^2];
            var relative = leafPath[Math.Min(parentPath.Length, leafPath.Length)..];
            if (string.Equals(title.Trim(), TabLabel(context.Registry, leaf, relative).Trim(),
                    StringComparison.OrdinalIgnoreCase)) return null;
            if (StaticTitleOf(context.Registry, parent.ViewModel) is { } parentTitle
                && string.Equals(title.Trim(), parentTitle.Trim(), StringComparison.OrdinalIgnoreCase)) return null;
            return title;
        }
        catch (Exception)
        {
            return title;
        }
    }

    /// <summary>Where the type named <paramref name="wanted"/> is mounted inside
    /// <paramref name="route"/>: the SHORTEST prefix the authored table answers with that very view
    /// model (Java's ActionInstanceCreator.mountOf); null when none does.</summary>
    public static string? MountOf(RouteRegistry? routes, string? route, string? wanted)
    {
        if (routes is null || route is null || string.IsNullOrWhiteSpace(wanted)) return null;
        var segments = Normalize(route).Split('/', StringSplitOptions.RemoveEmptyEntries);
        for (var n = 1; n <= segments.Length; n++)
        {
            var prefix = string.Join('/', segments.Take(n));
            RouteMatch? match;
            try { match = routes.Match(prefix); }
            catch (Exception) { match = null; }
            if (match is not null && match.Entry.ViewModel == wanted) return "/" + prefix;
        }
        return null;
    }

    /// <summary>The entry a request for <paramref name="wanted"/> at <paramref name="route"/> answers to: the
    /// one the whole route names, when it is that view's (<c>path</c> and <c>path/:id</c> may be the same one),
    /// else where it is mounted.</summary>
    public static RouteMatch? EntryOf(RouteRegistry? routes, string? route, string? wanted) =>
        routes?.Match(route) is { } whole && whole.Entry.ViewModel == wanted ? whole : routes?.Match(MountOf(routes, route, wanted) ?? route);

    /// <summary>The path parameters of the request route's chain, outermost first (<c>customerId</c>
    /// under <c>/customers/7/orders/new</c>).</summary>
    public static Dictionary<string, object?> ChainParams()
    {
        var context = Current.Value;
        var values = new Dictionary<string, object?>();
        foreach (var (_, path) in ChainLinks(context?.Routes, context?.Route))
            if (context!.Routes!.Match(path) is { } match)
                foreach (var (k, v) in match.PathParams) values[k] = v;
        return values;
    }

    /// <summary>The names a listing's filters cannot change because the route fixes them: the path
    /// parameters of the request route's chain and a sub-resource island's <c>_scope</c> (Java's
    /// CrudlMapper.routeScope).</summary>
    public static HashSet<string> RouteScope()
    {
        var context = Current.Value;
        var names = ChainLinks(context?.Routes, context?.Route).Count > 1
            ? ChainParams().Keys.ToHashSet()
            : [];
        var route = context?.Route ?? "";
        var marker = ReflectionMapper.ScopeMarker + "=";
        var at = route.IndexOf(marker, StringComparison.Ordinal);
        if (at >= 0)
            foreach (var name in route[(at + marker.Length)..].Split('&', '?')[0].Split(','))
                if (!string.IsNullOrWhiteSpace(name)) names.Add(name.Trim());
        return names;
    }

    /// <summary>Whether the request is a sub-resource island whose listing draws no title of its own.</summary>
    public static bool HidesListingTitle() =>
        Current.Value?.Route?.Contains(ReflectionMapper.HideTitleMarker, StringComparison.Ordinal) == true;

    /// <summary>The chain's path parameters <paramref name="type"/> has a property for — what a new
    /// child record created under a master starts with (Java's RouteChains.scopeValuesFor).</summary>
    public static Dictionary<System.Reflection.PropertyInfo, object?> ScopeValuesFor(Type type)
    {
        var context = Current.Value;
        var values = new Dictionary<System.Reflection.PropertyInfo, object?>();
        if (ChainLinks(context?.Routes, context?.Route).Count < 2) return values;
        var parameters = ChainParams();
        foreach (var p in type.GetProperties(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance))
            if (p.CanWrite && p.GetIndexParameters().Length == 0
                && parameters.TryGetValue(Naming.CamelCase(p.Name), out var value))
                values[p] = value;
        return values;
    }

    /// <summary>The ancestor of <paramref name="route"/> that has to render it: the outermost link of
    /// its chain beyond <paramref name="consumed"/> when that link is an ANCESTOR (not the route
    /// itself) backed by an [App] class (Java's RouteChains.pendingAppAncestor).</summary>
    public static Type? PendingAppAncestor(RouteRegistry routes, MateuRegistry registry, string? route, string? consumed)
    {
        var chain = ChainLinks(routes, route);
        if (chain.Count < 2) return null;
        var done = consumed is null or "_empty" ? "" : Normalize(consumed);
        var pending = chain.FirstOrDefault(l =>
            Normalize(l.Path).Length > done.Length && (done.Length == 0 || Normalize(l.Path).StartsWith(done, StringComparison.Ordinal)));
        // a level declared `display: page` is its own page: no ancestor ABOVE it renders it in a slot
        var pageLevel = DeepestPageLevel(chain);
        if (pending.Entry is not null && pageLevel > 0 && chain.IndexOf(pending) < pageLevel) pending = chain[pageLevel];
        if (pending.Entry is null || pending == chain[^1] || string.IsNullOrWhiteSpace(pending.Entry.ViewModel)) return null;
        var type = registry.TypeByName(pending.Entry.ViewModel);
        return type?.GetCustomAttributes(typeof(AppAttribute), false).Length > 0 ? type : null;
    }

    /// <summary>The index of the deepest level of <paramref name="chain"/> (below its root) declared
    /// <c>display: page</c>, or 0 when none is (Java's RouteChains.deepestPageLevel).</summary>
    internal static int DeepestPageLevel(List<(RouteEntry Entry, string Path)> chain)
    {
        for (var i = chain.Count - 1; i > 0; i--)
            if (chain[i].Entry.DeclaresPageDisplay()) return i;
        return 0;
    }

    /// <summary>The path parameters of every level of <paramref name="route"/>'s chain — the
    /// <c>route</c> scope (<c>${route.customerId}</c>): outermost first, a deeper level's value
    /// winning a repeated name. Empty when the route has no authored chain (Java's
    /// RouteChains.routeParamsOf).</summary>
    public static Dictionary<string, object?> RouteParamsOf(RouteRegistry? routes, string? route)
    {
        var values = new Dictionary<string, object?>();
        if (routes is null) return values;
        foreach (var (_, path) in ChainLinks(routes, route))
            if (routes.Match(path) is { } match)
                foreach (var (k, v) in match.PathParams) values[k] = v;
        return values;
    }

    /// <summary>The <c>route</c> scope of the request being handled.</summary>
    public static Dictionary<string, object?> RequestRouteParams() =>
        RouteParamsOf(Current.Value?.Routes, Current.Value?.Route);

    /// <summary>A listing's <c>rowRoute</c> as the clients should read it (Java's
    /// RouteChains.relativeRowRoute): a BARE template (<c>orders/${row.id}</c>) whose reading UNDER
    /// the request route is a declared route goes out as <c>./orders/${row.id}</c>; one starting with
    /// <c>/</c> or <c>.</c>, a whole URL, a template starting with a placeholder and a bare one with
    /// no such level come back unchanged (from the mount root, the meaning it always had).</summary>
    public static string? RelativeRowRoute(string? template)
    {
        var context = Current.Value;
        if (string.IsNullOrWhiteSpace(template) || context?.Routes is null) return template;
        var t = template.Trim();
        if (t.StartsWith('/') || t.StartsWith('.') || t.StartsWith("${", StringComparison.Ordinal)
            || System.Text.RegularExpressions.Regex.IsMatch(t, "^[a-zA-Z][a-zA-Z0-9+.-]*:")) return template;
        try
        {
            var current = Normalize(context.Route);
            if (current.Length == 0 || current == "_empty") return template;
            var sample = System.Text.RegularExpressions.Regex.Replace(t.Split('?', '#')[0], @"\$\{[^}]*}", "x");
            var candidate = current + "/" + sample.Trim('/');
            return context.Routes.Match(Normalize(candidate)) is not null ? "./" + t : template;
        }
        catch (Exception)
        {
            return template;
        }
    }

    /// <summary>The route the authored table binds a type to (one with no path parameters), or null.</summary>
    public static string? AuthoredRouteOf(string? typeName)
    {
        var routes = Current.Value?.Routes;
        if (routes is null || typeName is null) return null;
        var entry = routes.Authored().Routes.FirstOrDefault(e => e.ViewModel == typeName && !e.Route.Contains(':'));
        return entry is null ? null : "/" + Normalize(entry.Route);
    }

    /// <summary>The crud a sub-resource island addresses: <c>/_subresource/&lt;Host&gt;/&lt;property&gt;</c>
    /// names a scanned host class with a [Subresource] property of that name whose type is the
    /// request's server-side type — nothing else is resolved by type here.</summary>
    public static (Type Type, string BaseRoute)? IslandCrud(MateuRegistry registry, string? route, string? serverSideType)
    {
        var parts = (route ?? "").Split('?')[0].Trim('/').Split('/');
        if (parts.Length != 3 || parts[0] != "_subresource" || string.IsNullOrEmpty(serverSideType)) return null;
        foreach (var host in registry.ScannedTypes.Where(t => t.Name == parts[1]))
        foreach (var p in host.GetProperties(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance))
            if (Naming.CamelCase(p.Name) == parts[2]
                && p.GetCustomAttributes(typeof(SubresourceAttribute), true).Length > 0
                && p.PropertyType.FullName == serverSideType)
                return (p.PropertyType, "/" + string.Join('/', parts));
        return null;
    }

    /// <summary>The tab key the request route names, or null: <c>/vcn/7/gateways</c> opens Gateways;
    /// in a strip held by the tab <c>conditions</c>, <c>/hotels/42/conditions/prices</c> opens Prices
    /// (<see cref="TabPaths"/>).</summary>
    public static string? RoutedTabKey(IEnumerable<string?> keys)
    {
        var route = RequestRoute;
        if (string.IsNullOrWhiteSpace(route)) return null;
        var list = keys.ToList();
        var index = TabPaths.SelectedIndex(route, TabPaths.Enclosing, list);
        return index < 0 ? null : list[index];
    }
}
