using System.Reflection;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Discovers [App] and [UI] view types in the given assemblies and resolves them by route or type name.</summary>
internal sealed class MateuRegistry
{
    private readonly Dictionary<string, Type> _byRoute = new();
    // The route each class declares or inherits: the one that answers it (_byRoute) is one of them.
    private readonly Dictionary<string, string> _routeOf = new();
    // The mounts of the registered apps: a route that arrives WITH its mount (a notification /
    // global-search hit, a deep link: "/shell/probe") resolves like the mount-relative one, as on
    // Java, where the mount is stripped.
    private readonly List<string> _mounts = new();
    private readonly Dictionary<string, Type> _byName = new();
    private readonly Assembly[] _assemblies;
    private readonly List<IComponentAdapter> _adapters = [];

    public Type? AppType { get; }

    private readonly List<IFeatureFlags> _featureFlags = [];

    /// <summary>The <see cref="IFeatureFlags"/> implementers of the scanned assemblies: they answer the
    /// <c>Show</c> of a routed tab and of an in-page [Tab] (Java's FeatureFlags beans).</summary>
    public IReadOnlyList<IFeatureFlags> FeatureFlags => _featureFlags;

    /// <summary>The routes contributed IN CODE by <see cref="IRouteEntrySupplier"/> implementers found
    /// in the scanned assemblies, already flattened to absolute entries. Fed to the RouteRegistry as
    /// the code-authored half (routes.yaml wins over them).</summary>
    public IReadOnlyList<RouteEntry> SuppliedRoutes { get; }

    /// <summary>Every registered view/app class (the ones a route or a serverSideType resolves to) —
    /// where [RestSource] declarations are collected from.</summary>
    public IReadOnlyCollection<Type> RegisteredTypes => _byName.Values.Distinct().ToList();

    /// <summary>Every type of the scanned assemblies — where catalogue suppliers and
    /// [BusinessComponent] members are discovered.</summary>
    public IReadOnlyList<Type> ScannedTypes => _assemblies.SelectMany(SafeTypes).ToList();

    private static IEnumerable<Type> SafeTypes(Assembly assembly)
    {
        try { return assembly.GetTypes(); }
        catch (ReflectionTypeLoadException e) { return e.Types.OfType<Type>(); }
    }

    public MateuRegistry(params Assembly[] assemblies)
    {
        var asms = assemblies.Length > 0 ? assemblies : [Assembly.GetEntryAssembly()!];
        _assemblies = asms;
        var supplied = new List<RouteEntry>();
        foreach (var asm in asms)
        foreach (var type in asm.GetTypes())
        {
            var app = type.GetCustomAttribute<AppAttribute>();
            if (app is not null)
            {
                if (AppType is null || Rank<AppAttribute>(type) >= Rank<AppAttribute>(AppType)) AppType = type;
                _byName[type.FullName!] = type;
            }
            if (typeof(IFeatureFlags).IsAssignableFrom(type)
                && type is { IsAbstract: false, IsInterface: false, ContainsGenericParameters: false }
                && type.GetConstructor(Type.EmptyTypes) is not null)
            {
                try { _featureFlags.Add((IFeatureFlags)Activator.CreateInstance(type)!); }
                catch
                {
                    // a broken supplier has no say
                }
            }
            if (typeof(IRouteEntrySupplier).IsAssignableFrom(type)
                && type is { IsAbstract: false, IsInterface: false }
                && type.GetConstructor(Type.EmptyTypes) is not null)
            {
                try
                {
                    var entries = ((IRouteEntrySupplier)Activator.CreateInstance(type)!).Routes();
                    if (entries is not null) supplied.AddRange(RouteRegistry.Flatten(entries));
                }
                catch
                {
                    // a broken supplier must not take route discovery down — skip it.
                }
            }
            if (typeof(IComponentAdapter).IsAssignableFrom(type)
                && type is { IsAbstract: false, IsInterface: false, ContainsGenericParameters: false }
                && type.GetConstructor(Type.EmptyTypes) is not null)
            {
                try { RegisterAdapter((IComponentAdapter)Activator.CreateInstance(type)!); }
                catch
                {
                    // a broken adapter must not take discovery down — skip it.
                }
            }
            var ui = type.GetCustomAttribute<UIAttribute>();
            // The route a class declares (coherence-plan #5): [UI].Route OR [App(Route = "/x")] (the
            // single "declare an app" attribute). [App].Route wins when both are set; a value-less
            // [App] carries no route.
            var route = app is not null && !string.IsNullOrWhiteSpace(app.Route) ? app.Route : ui?.Route;
            if (route is null) continue;
            if (app is not null && Normalize(route) is { Length: > 0 } mount && !_mounts.Contains(mount))
                _mounts.Add(mount);
            var at = Normalize(route);
            _routeOf[type.FullName!] = at;
            // [UI] is inherited: a subclass does not take the route of the class that declares it
            if (!_byRoute.TryGetValue(at, out var there) || Rank<UIAttribute>(type) >= Rank<UIAttribute>(there)) _byRoute[at] = type;
            _byName[type.FullName!] = type;
        }
        SuppliedRoutes = supplied;
        // the [ContentSlot] keys are contracts with the content service: a malformed or repeated one
        // fails HERE, when the views are registered (the port's analogue of Java's compile error)
        ContentSlots = MicroFrontends.ContentSlotDescriptors.Of(asms);
    }

    /// <summary>Who answers the route of a <typeparamref name="T"/>: the class that declares it, before the ones that
    /// inherit it; one nobody can make, last.</summary>
    private static int Rank<T>(Type type) where T : Attribute =>
        type.IsAbstract || type.ContainsGenericParameters ? 0 : type.IsDefined(typeof(T), false) || type.IsDefined(typeof(AppAttribute), false) ? 2 : 1;

    /// <summary>The application's content slots ([ContentSlot] properties), keys checked.</summary>
    internal IReadOnlyList<MicroFrontends.ContentSlotDescriptors.Slot> ContentSlots { get; }

    /// <summary>Registers a component adapter (one per adapted type; a later registration for the
    /// same type replaces the earlier). The adapted type becomes resolvable by name, so an island of
    /// it — which names its model type as serverSideType — routes back here.</summary>
    public void RegisterAdapter(IComponentAdapter adapter)
    {
        lock (_adapters)
        {
            _adapters.RemoveAll(a => a.Type == adapter.Type);
            _adapters.Add(adapter);
            _byName[adapter.Type.FullName!] = adapter.Type;
        }
    }

    /// <summary>The adapter rendering <paramref name="type"/> (exact or a base type), or null.</summary>
    public IComponentAdapter? AdapterFor(Type? type)
    {
        if (type is null) return null;
        lock (_adapters)
            return _adapters.FirstOrDefault(a => a.Type == type)
                   ?? _adapters.FirstOrDefault(a => a.Type.IsAssignableFrom(type));
    }

    /// <summary>Resolves the type for a request: by serverSideType, else by route, else the app shell at root.</summary>
    public Type? Resolve(string? serverSideType, string? route)
    {
        if (!string.IsNullOrEmpty(serverSideType) && _byName.TryGetValue(serverSideType, out var t))
            return t;
        var norm = Normalize(route);
        var found = At(norm);
        if (UnderMount(norm) is { } relative) found = At(relative) ?? found;
        return found ?? (norm == "" ? AppType : null);
    }

    /// <summary>The routes the class declares or inherits, also as an app's mount serves them.</summary>
    internal IReadOnlyList<string> RoutesOf(string fullName)
    {
        string[] own = _routeOf.TryGetValue(fullName, out var route) ? [route] : [];
        return [.. own, .. _mounts.SelectMany(mount => own.Where(r => r != "").Select(r => mount + "/" + r))];
    }

    /// <summary><paramref name="norm"/> without the mount of a registered app it starts with; null
    /// when it starts with none, or names a registered route as it is (that one wins; one with parameters
    /// does not over a page the mount serves by its name).</summary>
    public string? UnderMount(string norm)
    {
        if (_byRoute.ContainsKey(norm)) return null;
        foreach (var mount in _mounts)
            if (norm.StartsWith(mount + "/", StringComparison.Ordinal))
            {
                var relative = norm[(mount.Length + 1)..];
                return PatternAt(norm) is not null && !NamesARoute(relative) ? null : relative;
            }
        return null;
    }

    /// <summary>Whether <paramref name="path"/>, or a page above it, is a declared route with no parameters.</summary>
    private bool NamesARoute(string path)
    {
        for (var at = path; ; at = at[..at.LastIndexOf('/')])
        {
            if (_byRoute.ContainsKey(at)) return true;
            if (!at.Contains('/')) return false;
        }
    }

    /// <summary>The route <paramref name="type"/> declares as <paramref name="route"/> spells it: the parameters of
    /// <c>cust/:parent/orders</c> are those of the page asked for (<c>cust/42/orders/o1/edit</c>).</summary>
    internal string BaseOf(Type type, string? route)
    {
        var declared = (type.GetCustomAttribute<UIAttribute>()?.Route ?? "").Trim('/');
        if (!declared.Contains(':')) return "/" + declared;
        var pattern = declared.Split('/');
        var norm = Normalize(route);
        foreach (var path in _mounts.Where(m => norm.StartsWith(m + "/", StringComparison.Ordinal)).Select(m => norm[(m.Length + 1)..]).Prepend(norm))
        {
            var here = path.Split('/').Take(pattern.Length).ToArray();
            if (here.Length == pattern.Length && Fits(pattern, here)) return "/" + string.Join('/', here);
        }
        return "/" + declared;
    }

    private static bool Fits(string[] pattern, string[] segments) =>
        pattern.Zip(segments).All(z => z.First.StartsWith(':') ? z.Second.Length > 0 : z.First == z.Second);

    /// <summary>The type registered under <paramref name="fullName"/> ([UI], [App] or an adapted
    /// type) — by name only, never falling back to the root app the way <see cref="Resolve"/> does.</summary>
    internal Type? Registered(string? fullName) =>
        !string.IsNullOrEmpty(fullName) && _byName.TryGetValue(fullName, out var t) ? t : null;

    /// <summary>Resolves any type by full name across the scanned assemblies — used to instantiate a
    /// YAML page's declared <c>viewModel:</c> logic class, which need not carry [UI]/[App].</summary>
    public Type? TypeByName(string? fullName)
    {
        if (string.IsNullOrEmpty(fullName)) return null;
        if (_byName.TryGetValue(fullName, out var known)) return known;
        return _assemblies.Select(a => a.GetType(fullName)).FirstOrDefault(t => t is not null);
    }

    /// <summary>Finds the registered view whose route is the longest prefix of <paramref name="route"/>
    /// (so CRUD sub-routes like "reservations/7/edit" resolve to the "reservations" view).</summary>
    public (Type Type, string BaseRoute)? ResolveByPrefix(string? route)
    {
        var norm = Normalize(route);
        if (UnderMount(norm) is { } relative && ResolveByPrefix(relative) is { } underMount) return underMount;
        var parts = norm.Length == 0 ? [] : norm.Split('/');
        for (var n = parts.Length; n >= 1; n--)
        {
            var prefix = string.Join('/', parts.Take(n));
            if (At(prefix) is { } t)
                return (n < parts.Length && !_byRoute.ContainsKey(prefix) ? ScreenOfAList(parts) : null) ?? (t, prefix);
        }
        return null;
    }

    /// <summary>The view declaring <paramref name="path"/>: literally, else by a [UI] route with
    /// <c>:parameters</c> (Java's <c>@UI("/things/:id")</c>).</summary>
    private Type? At(string path) =>
        _byRoute.TryGetValue(path, out var literal) ? literal : PatternAt(path) is { } found ? _byRoute[found] : null;

    /// <summary>The declared route with parameters that <paramref name="path"/> is a concrete form of:
    /// the one with the fewest parameters. A parameter is never empty (the root is no <c>/:id</c>), nor the
    /// <c>new</c> of the list above it.</summary>
    private string? PatternAt(string path)
    {
        if (path.Length == 0) return null;
        var segments = path.Split('/');
        var found = _byRoute.Keys.Where(k => k.Contains(':'))
            .Select(k => (Route: k, Pattern: k.Split('/')))
            .Where(c => c.Pattern.Length == segments.Length && Fits(c.Pattern, segments)).ToList();
        if (found.Count > 0 && ScreenOfAList(segments) is not null) found.RemoveAll(c => c.Pattern[^1].StartsWith(':'));
        return found
            .OrderBy(c => c.Pattern.Count(x => x.StartsWith(':'))).ThenBy(c => c.Route, StringComparer.Ordinal)
            .Select(c => c.Route)
            .FirstOrDefault();
    }

    /// <summary>The crud or listing whose own <c>/new</c> or <c>/{id}/edit</c> the path is, with its route.</summary>
    private (Type Type, string BaseRoute)? ScreenOfAList(string[] segments)
    {
        var above = string.Join('/', segments.Take(segments.Length - (segments[^1] switch { "new" => 1, "edit" => 2, _ => segments.Length })));
        return above.Length > 0 && At(above) is { } owner
               && (ReflectionMapper.CrudElementType(owner) is not null || ReflectionMapper.ListingTypes(owner) is not null || CapabilityProfile.Of(owner) is not null)
            ? (owner, above)
            : null;
    }

    /// <summary>The values of the parameters of the [UI] route that answers <paramref name="route"/>
    /// (itself, or a page below it, such as a crud's record); empty when a literal route does.</summary>
    internal IReadOnlyDictionary<string, object?> PathParams(string? route)
    {
        var values = new Dictionary<string, object?>();
        if (ResolveByPrefix(route) is not { } found || _byRoute.ContainsKey(found.BaseRoute)
            || PatternAt(found.BaseRoute) is not { } pattern) return values;
        foreach (var (name, value) in pattern.Split('/').Zip(found.BaseRoute.Split('/')))
            if (name.StartsWith(':')) values[name[1..]] = value;
        return values;
    }

    public static string Normalize(string? route)
    {
        var r = route ?? "";
        // an embedded island's route carries markers in a query string (?_embeddedMediator=1…)
        var query = r.IndexOf('?');
        if (query >= 0) r = r[..query];
        r = r.Trim('/');
        return r is "" or "_empty" or "_no_route" or "_no_home_route" ? "" : r;
    }
}
