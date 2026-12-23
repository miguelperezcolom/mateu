using System.Reflection;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Discovers [App] and [UI] view types in the given assemblies and resolves them by route or type name.</summary>
internal sealed class MateuRegistry
{
    private readonly Dictionary<string, Type> _byRoute = new();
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

    private readonly List<IFieldOverrideStore> _fieldOverrideStores = [];
    private readonly List<IFieldRuleScopes> _fieldRuleScopes = [];

    /// <summary>The <see cref="IFieldOverrideStore"/> implementers of the scanned assemblies (field
    /// rules by scope; Java's FieldOverrideStore beans). Mateu's own empty
    /// <see cref="InMemoryFieldOverrideStore"/> is not one: an app registers an instance, or a
    /// subclass seeding its rules.</summary>
    public IReadOnlyList<IFieldOverrideStore> FieldOverrideStores => _fieldOverrideStores;

    /// <summary>The <see cref="IFieldRuleScopes"/> implementers of the scanned assemblies.</summary>
    public IReadOnlyList<IFieldRuleScopes> FieldRuleScopes => _fieldRuleScopes;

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
                AppType = type;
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
            if (typeof(IFieldOverrideStore).IsAssignableFrom(type) && type != typeof(InMemoryFieldOverrideStore)
                && type is { IsAbstract: false, IsInterface: false, ContainsGenericParameters: false }
                && type.GetConstructor(Type.EmptyTypes) is not null)
            {
                try { _fieldOverrideStores.Add((IFieldOverrideStore)Activator.CreateInstance(type)!); }
                catch
                {
                    // a broken store has no say
                }
            }
            if (typeof(IFieldRuleScopes).IsAssignableFrom(type)
                && type is { IsAbstract: false, IsInterface: false, ContainsGenericParameters: false }
                && type.GetConstructor(Type.EmptyTypes) is not null)
            {
                try { _fieldRuleScopes.Add((IFieldRuleScopes)Activator.CreateInstance(type)!); }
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
            _byRoute[Normalize(route)] = type;
            _byName[type.FullName!] = type;
        }
        SuppliedRoutes = supplied;
        // the [ContentSlot] keys are contracts with the content service: a malformed or repeated one
        // fails HERE, when the views are registered (the port's analogue of Java's compile error)
        ContentSlots = MicroFrontends.ContentSlotDescriptors.Of(asms);
    }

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
        if (_byRoute.TryGetValue(norm, out var r)) return r;
        if (UnderMount(norm) is { } relative && _byRoute.TryGetValue(relative, out var rel)) return rel;
        return norm == "" ? AppType : null;
    }

    /// <summary><paramref name="norm"/> without the mount of a registered app it starts with; null
    /// when it starts with none, or names a registered route as it is (that one wins).</summary>
    public string? UnderMount(string norm)
    {
        if (_byRoute.ContainsKey(norm)) return null;
        foreach (var mount in _mounts)
            if (norm.StartsWith(mount + "/", StringComparison.Ordinal)) return norm[(mount.Length + 1)..];
        return null;
    }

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
            if (_byRoute.TryGetValue(prefix, out var t)) return (t, prefix);
        }
        return null;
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
