using System.Collections.Concurrent;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;
using YamlDotNet.Serialization;

namespace Mateu.Core;

/// <summary>A dataset's source seen without its record type: the calls of an
/// <see cref="ISyncSource{T}"/> made through the interface (default methods included).</summary>
internal sealed class ErasedSyncSource
{
    private readonly Type _interface;

    public object Instance { get; }
    public Type RecordType { get; }

    private ErasedSyncSource(object instance, Type iface)
    {
        Instance = instance;
        _interface = iface;
        RecordType = iface.GetGenericArguments()[0];
    }

    /// <summary>The source <paramref name="instance"/> is, or null when it is no ISyncSource.</summary>
    public static ErasedSyncSource? Of(object? instance)
    {
        if (instance is null) return null;
        var iface = SyncSourceInterface(instance.GetType());
        return iface is null ? null : new ErasedSyncSource(instance, iface);
    }

    public static Type? SyncSourceInterface(Type type) =>
        type.GetInterfaces().FirstOrDefault(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(ISyncSource<>));

    public (IReadOnlyList<object?> Upserts, IReadOnlyList<string> DeletedKeys, string? NextCursor, bool More, bool Reset)? Pull(
        string? cursor, int limit)
    {
        var page = Invoke("Pull", cursor, limit);
        if (page is null) return null;
        var type = page.GetType();
        object? Get(string name) => type.GetProperty(name)!.GetValue(page);
        return (((System.Collections.IEnumerable?)Get("Upserts"))?.Cast<object?>().ToList() ?? [],
            (IReadOnlyList<string>?)Get("DeletedKeys") ?? [], (string?)Get("NextCursor"),
            (bool)Get("More")!, (bool)Get("ResetRequired")!);
    }

    public PushOutcome? Push(string key, ChangeOp op, object? record, IReadOnlyDictionary<string, object?> changed,
        object? baseVersion, DateTimeOffset? madeAt, string? changeId)
    {
        var change = Activator.CreateInstance(typeof(RecordChange<>).MakeGenericType(RecordType),
            key, op, record, changed, baseVersion, madeAt, changeId);
        return (PushOutcome?)Invoke("Push", change);
    }

    public long? Estimate() => (long?)Invoke("Estimate");

    private object? Invoke(string method, params object?[] args)
    {
        try
        {
            return _interface.GetMethod(method)!.Invoke(Instance, args);
        }
        catch (TargetInvocationException e) when (e.InnerException is not null)
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(e.InnerException).Throw();
            throw;
        }
    }
}

/// <summary>One offline dataset, with what Mateu derives from its record type.</summary>
internal sealed record OfflineDatasetEntry(
    OfflineDatasetDefinition Definition, ErasedSyncSource Source, string KeyField, string? VersionField,
    bool CanCreateOffline, string Schema, string Origin, Type? BoundCrud)
{
    public string Name => Definition.Name;
    public Type RecordType => Source.RecordType;
    public bool Pulls => Definition.Direction != SyncDirection.Up;
    public bool Pushes => Definition.Direction != SyncDirection.Down;

    /// <summary>Whether the caller may hold it: a class-level [EyesOnly] on the source admits them.</summary>
    public bool MayBeHeld() => ActionGuard.Authorized(Source.Instance.GetType().Find<EyesOnlyAttribute>());
}

/// <summary>An offline-capable route: the dataset it works on and its screen's class (null if unknown).</summary>
internal sealed record OfflineScreen(string Route, string Dataset, Type? Screen);

/// <summary>One app's resolved offline manifest.</summary>
internal sealed record ResolvedOffline(IReadOnlyList<OfflineDatasetEntry> Datasets, IReadOnlyList<OfflineScreen> Routes)
{
    public static readonly ResolvedOffline None = new([], []);

    public OfflineDatasetEntry? Dataset(string? name) => Datasets.FirstOrDefault(d => d.Name == name);

    public OfflineScreen? Route(string? route)
    {
        var wanted = OfflineCatalog.Normalise(route);
        return Routes.FirstOrDefault(r => OfflineCatalog.Normalise(r.Route) == wanted);
    }
}

/// <summary>The RESOLVED offline manifests of the application (the C# mirror of Java's
/// OfflineManifests + OfflineDatasets + OfflineRoutes). Per app, three producers merged by name
/// (datasets) and route (screens), the later winning: the derived half ([OfflineDataset] sources
/// and <see cref="IOfflineDatasetSupplier"/>s, the [Offline] screens the app's menu reaches), the
/// app class's <see cref="IOfflineManifestSupplier"/>, then <c>specs/ui/offline.yaml</c> / any
/// <c>type: Offline</c> file whose <c>mount</c> is the app's or blank. With an authored manifest
/// only its datasets and the derived ones its screens name travel. The startup checks (a key that
/// cannot be made offline, a lookup no dataset covers) warn once.</summary>
internal sealed class OfflineCatalog : ISpecsCache
{
    private static readonly ConditionalWeakTable<MateuRegistry, OfflineCatalog> ByRegistry = new();
    private static readonly IDeserializer Yaml = new DeserializerBuilder().Build();

    private readonly MateuRegistry _registry;
    private readonly string _specs;
    private readonly ConcurrentDictionary<string, ResolvedOffline> _resolved = new();
    private readonly HashSet<string> _warned = [];
    private readonly ConcurrentDictionary<string, IReadOnlyList<Type>> _lists = new();
    private HashSet<Type>? _inMenus;
    private List<OfflineDatasetEntry>? _derived;

    private OfflineCatalog(MateuRegistry registry, string? specsDir)
    {
        _registry = registry;
        _specs = specsDir ?? Environment.GetEnvironmentVariable("MATEU_SPECS_DIR") ?? Path.Combine("specs", "ui");
        DevSpecs.Register(this);
    }

    /// <summary>The catalogue of <paramref name="registry"/> (made on first use).</summary>
    public static OfflineCatalog For(MateuRegistry registry, string? specsDir = null) =>
        ByRegistry.GetValue(registry, r => new OfflineCatalog(r, specsDir));

    /// <summary>The catalogue of <paramref name="registry"/> if a handler made one, else null.</summary>
    public static OfflineCatalog? Existing(MateuRegistry? registry) =>
        registry is not null && ByRegistry.TryGetValue(registry, out var catalog) ? catalog : null;

    public void InvalidateSpecs()
    {
        _resolved.Clear();
        _lists.Clear();
    }

    /// <summary>The resolved manifest of the app <paramref name="appType"/> (may be null).</summary>
    public ResolvedOffline Of(Type? appType) =>
        _resolved.GetOrAdd(appType?.FullName ?? "", _ => Resolve(appType));

    /// <summary>Whether the app has a dataset the caller may hold (<c>AppDto.offline</c>).</summary>
    public bool AnyHeld(Type? appType)
    {
        try { return Of(appType).Datasets.Any(d => d.MayBeHeld()); }
        catch (Exception e)
        {
            Warn("resolve", $"The offline manifest of {appType?.Name} could not be resolved: {e.Message}");
            return false;
        }
    }

    /// <summary>The app's mount: its [App].Route or [UI] route, as <c>/x</c>.</summary>
    public static string MountOf(Type? appType)
    {
        if (appType is null) return "/";
        var app = appType.GetCustomAttribute<AppAttribute>();
        var route = app is not null && !string.IsNullOrWhiteSpace(app.Route) ? app.Route
            : appType.GetCustomAttribute<UIAttribute>()?.Route;
        return Normalise(route);
    }

    /// <summary><c>/x/y</c> form: a leading slash, no trailing one; <c>/</c> for the root.</summary>
    public static string Normalise(string? route)
    {
        var trimmed = (route ?? "").Trim().TrimEnd('/');
        if (trimmed.Length == 0) return "/";
        return trimmed.StartsWith('/') ? trimmed : "/" + trimmed;
    }

    // ------------------------------------------------------------------ resolution

    private ResolvedOffline Resolve(Type? appType)
    {
        var datasets = new List<OfflineDatasetEntry>(Derived());
        var routes = new List<OfflineScreen>();
        void PutRoute(OfflineScreen screen)
        {
            var at = routes.FindIndex(r => Normalise(r.Route) == Normalise(screen.Route));
            if (at >= 0) routes[at] = screen;
            else routes.Add(screen);
        }
        foreach (var screen in DerivedRoutes(appType)) PutRoute(screen);

        var manifests = new List<(string Origin, OfflineManifest Manifest)>();
        if (Supplied(appType) is { } supplied) manifests.Add((appType!.FullName + ".Offline()", supplied));
        var mount = MountOf(appType);
        foreach (var (file, manifest) in AuthoredFiles())
            if (string.IsNullOrWhiteSpace(manifest.Mount) || Normalise(manifest.Mount) == mount)
                manifests.Add((file, manifest));

        var authored = new HashSet<string>();
        foreach (var (origin, manifest) in manifests)
        {
            foreach (var dataset in manifest.Datasets)
                if (DefinitionOf(dataset, origin) is { } made)
                {
                    Put(datasets, made.Definition, origin, made.Crud);
                    authored.Add(dataset.Name);
                }
            foreach (var screen in manifest.Screens)
            {
                if (string.IsNullOrWhiteSpace(screen.Route) || string.IsNullOrWhiteSpace(screen.Dataset)) continue;
                var previous = routes.FirstOrDefault(r => Normalise(r.Route) == Normalise(screen.Route));
                PutRoute(new OfflineScreen(Normalise(screen.Route), screen.Dataset, previous?.Screen));
            }
        }
        var named = routes.Select(r => r.Dataset).ToHashSet();
        var kept = datasets
            .Where(d => manifests.Count == 0 || authored.Contains(d.Name) || named.Contains(d.Name))
            .ToList();
        var screens = new List<OfflineScreen>();
        foreach (var route in routes)
        {
            if (kept.Any(d => d.Name == route.Dataset)) screens.Add(route);
            else Warn("screen:" + route.Route,
                $"Offline screen {route.Route} names the dataset {route.Dataset}, which no producer declares: it is left out");
        }
        var resolved = new ResolvedOffline(kept, screens);
        CheckCoverage(resolved);
        return resolved;
    }

    /// <summary>The lists the offline screens of a dataset show, in any of the apps. Which app is asked for the
    /// dataset says nothing of them. <paramref name="at"/>: the page at an address, for a screen that only a
    /// manifest names.</summary>
    public IReadOnlyList<Type> ListsOf(string dataset, Func<string, Type?> at) => _lists.GetOrAdd(dataset, _ =>
    {
        var types = _registry.ScannedTypes;
        var tied = types.Where(t => t.Find<OfflineAttribute>()?.Dataset == dataset).ToHashSet();
        foreach (var app in types.Where(t => t.GetCustomAttribute<AppAttribute>() is not null))
            foreach (var screen in Of(app).Routes.Where(r => r.Dataset == dataset))
                if ((screen.Screen ?? OpenedAt(app, screen.Route) ?? at(MountOf(app).TrimEnd('/') + screen.Route)) is { } type) tied.Add(type);
        return tied.Where(t => CrudElement(t) is not null && Instantiable(t)).ToList();
    });

    private static IEnumerable<MethodInfo> MenuOf(Type app) =>
        app.GetMethods(BindingFlags.Public | BindingFlags.Instance).Where(m => m.Find<MenuItemAttribute>() is not null);

    private static Type? OpenedAt(Type app, string route) =>
        MenuOf(app).FirstOrDefault(m => "/" + Naming.CamelCase(m.Name) == route)?.ReturnType;

    /// <summary>Whether the menu of an app shows a list.</summary>
    public bool InAMenu(Type list) => (_inMenus ??= _registry.ScannedTypes.SelectMany(MenuOf).Select(m => m.ReturnType).ToHashSet()).Contains(list);

    /// <summary>The derived half: [OfflineDataset] sources, then the suppliers' definitions.</summary>
    private List<OfflineDatasetEntry> Derived()
    {
        if (_derived is not null) return _derived;
        var out_ = new List<OfflineDatasetEntry>();
        foreach (var type in _registry.ScannedTypes.Where(Instantiable))
        {
            var attribute = type.GetCustomAttribute<OfflineDatasetAttribute>();
            if (attribute is null || ErasedSyncSource.SyncSourceInterface(type) is null) continue;
            if (Create(type) is { } source)
                Put(out_, OfflineDatasetDefinition.Of(attribute, source), "[OfflineDataset] on " + type.FullName, null);
        }
        foreach (var type in _registry.ScannedTypes.Where(t => typeof(IOfflineDatasetSupplier).IsAssignableFrom(t) && Instantiable(t)))
        {
            if (Create(type) is not IOfflineDatasetSupplier supplier) continue;
            IReadOnlyList<OfflineDatasetDefinition>? definitions;
            try { definitions = supplier.Datasets(); }
            catch (Exception e)
            {
                Warn("supplier:" + type.FullName, $"{type.FullName}.Datasets() failed: {e.Message}");
                continue;
            }
            foreach (var definition in definitions ?? []) Put(out_, definition, type.FullName + ".Datasets()", null);
        }
        return _derived = out_;
    }

    private static bool Instantiable(Type t) =>
        t is { IsAbstract: false, IsInterface: false, ContainsGenericParameters: false } && t.GetConstructor(Type.EmptyTypes) is not null;

    private object? Create(Type type)
    {
        try { return Activator.CreateInstance(type); }
        catch (Exception e)
        {
            Warn("create:" + type.FullName, $"Offline: {type.FullName} could not be created: {e.InnerException?.Message ?? e.Message}");
            return null;
        }
    }

    /// <summary>Adds <paramref name="definition"/> to <paramref name="into"/>, replacing its name.</summary>
    private void Put(List<OfflineDatasetEntry> into, OfflineDatasetDefinition? definition, string origin, Type? boundCrud)
    {
        if (definition is null || string.IsNullOrWhiteSpace(definition.Name)) return;
        if (ErasedSyncSource.Of(definition.Source) is not { } source)
        {
            Warn("source:" + definition.Name, $"Offline dataset {definition.Name} ({origin}): its source is no ISyncSource: ignored");
            return;
        }
        var type = source.RecordType;
        var keyField = KeyFieldOf(type, definition.Key);
        var keyProperty = PropertyNamed(type, keyField);
        var keyType = keyProperty is null ? null : Nullable.GetUnderlyingType(keyProperty.PropertyType) ?? keyProperty.PropertyType;
        var canCreate = definition.Direction != SyncDirection.Down && (keyType == typeof(string) || keyType == typeof(Guid));
        if (definition.Direction != SyncDirection.Down && !canCreate)
            Warn("key:" + definition.Name,
                $"Offline dataset {definition.Name} ({origin}) cannot create records offline: its key is not a UUID (a string or Guid property)");
        var entry = new OfflineDatasetEntry(definition, source, keyField, VersionFieldOf(type), canCreate, SchemaOf(type), origin, boundCrud);
        var at = into.FindIndex(d => d.Name == definition.Name);
        if (at >= 0) into[at] = entry;
        else into.Add(entry);
    }

    /// <summary>The key field: the declared one, else the [Id] property, else <c>id</c>.</summary>
    internal static string KeyFieldOf(Type type, string? declared)
    {
        if (!string.IsNullOrWhiteSpace(declared)) return declared;
        return EntityIds.PropertyOf(type) is { } id ? Naming.CamelCase(id.Name) : "id";
    }

    internal static PropertyInfo? PropertyNamed(Type type, string camel) =>
        type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(p => p.GetIndexParameters().Length == 0 && Naming.CamelCase(p.Name) == camel);

    internal static string? VersionFieldOf(Type type) =>
        type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(p => p.Find<VersionAttribute>() is not null) is { } v ? Naming.CamelCase(v.Name) : null;

    /// <summary>A hash of the record type's property names and types: a copy of another shape resets.</summary>
    internal static string SchemaOf(Type type)
    {
        var fields = type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.GetIndexParameters().Length == 0)
            .Select(p => Naming.CamelCase(p.Name) + ":" + p.PropertyType.Name)
            .OrderBy(s => s, StringComparer.Ordinal);
        return Sha256(string.Join(",", fields));
    }

    internal static string Sha256(string text) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));

    /// <summary>The entity type of a <see cref="Crud{T}"/> subclass, else null.</summary>
    internal static Type? CrudElement(Type type)
    {
        for (var t = type; t is not null; t = t.BaseType)
            if (t.IsGenericType && t.GetGenericTypeDefinition() == typeof(Crud<>)) return t.GetGenericArguments()[0];
        return null;
    }

    private OfflineManifest? Supplied(Type? appType)
    {
        if (appType is null || !typeof(IOfflineManifestSupplier).IsAssignableFrom(appType)) return null;
        try { return ((IOfflineManifestSupplier)Activator.CreateInstance(appType)!).Offline(); }
        catch (Exception e)
        {
            Warn("supplied:" + appType.FullName, $"{appType.FullName}.Offline() failed: {e.InnerException?.Message ?? e.Message}");
            return null;
        }
    }

    /// <summary>A manifest entry as a definition, its <c>source</c> resolved to an ISyncSource (a
    /// derived source of that class, an ISyncSource class, or a Crud class).</summary>
    private (OfflineDatasetDefinition Definition, Type? Crud)? DefinitionOf(OfflineManifest.Dataset dataset, string origin)
    {
        if (string.IsNullOrWhiteSpace(dataset.Name))
        {
            Warn(origin + ":noname", $"An offline dataset in {origin} has no name: ignored");
            return null;
        }
        object? source = null;
        Type? crud = null;
        var name = dataset.Source?.Trim();
        var type = string.IsNullOrEmpty(name) ? null : _registry.ScannedTypes.FirstOrDefault(t =>
            t.FullName == name || Naming.CamelCase(t.Name) == name || t.Name == name);
        if (type is not null)
        {
            source = Derived().FirstOrDefault(d => d.Source.Instance.GetType() == type)?.Source.Instance;
            if (source is null && ErasedSyncSource.SyncSourceInterface(type) is not null && Instantiable(type)) source = Create(type);
            else if (source is null && CrudElement(type) is { } element && Instantiable(type) && Create(type) is { } instance)
            {
                source = Activator.CreateInstance(typeof(CrudSyncSource<>).MakeGenericType(element), instance);
                crud = type;
            }
        }
        if (source is null)
        {
            Warn(origin + ":" + dataset.Name,
                $"Offline dataset {dataset.Name} ({origin}): its source {name} is no ISyncSource class nor a Crud class: ignored");
            return null;
        }
        var covers = new List<Type>();
        foreach (var cover in dataset.Covers)
        {
            var covered = _registry.ScannedTypes.FirstOrDefault(t => t.FullName == cover || t.Name == cover);
            if (covered is not null) covers.Add(covered);
            else Warn(origin + ":" + cover, $"Offline dataset {dataset.Name} ({origin}) covers {cover}, which is no type");
        }
        return (new OfflineDatasetDefinition(dataset.Name, dataset.Direction, source)
        {
            Key = dataset.Key,
            Conflicts = dataset.Conflicts,
            KeepFor = dataset.KeepFor,
            RefuseStale = dataset.RefuseStale,
            KeepAfterPush = dataset.KeepAfterPush,
            WipeOnSignOut = dataset.WipeOnSignOut,
            MaxRecords = dataset.MaxRecords > 0 ? dataset.MaxRecords : 10000,
            FileFields = dataset.FileFields,
            Preload = dataset.Preload,
            Covers = covers,
        }, crud);
    }

    // ------------------------------------------------------------------ derived screens

    /// <summary>The [Offline] screens the app reaches: its [MenuItem] methods returning one (the
    /// entry's route: the target's [UI] route, else <c>/&lt;method&gt;</c>), the app class itself
    /// at <c>/</c>, and [UI] classes of their own under the app's mount.</summary>
    private List<OfflineScreen> DerivedRoutes(Type? appType)
    {
        var found = new List<OfflineScreen>();
        void Add(OfflineScreen s)
        {
            if (!found.Any(f => f.Route == s.Route)) found.Add(s);
        }
        if (appType is not null)
        {
            if (appType.Find<OfflineAttribute>() is { } own) Add(new OfflineScreen("/", own.Dataset, appType));
            foreach (var m in appType.GetMethods(BindingFlags.Public | BindingFlags.Instance)
                         .Where(m => m.Find<MenuItemAttribute>() is not null))
            {
                if (m.ReturnType.Find<OfflineAttribute>() is not { } offline) continue;
                var ui = m.ReturnType.GetCustomAttribute<UIAttribute>()?.Route.Trim('/');
                var route = string.IsNullOrEmpty(ui) ? "/" + Naming.CamelCase(m.Name) : "/" + ui;
                Add(new OfflineScreen(route, offline.Dataset, m.ReturnType));
            }
        }
        var mount = MountOf(appType);
        foreach (var type in _registry.RegisteredTypes)
        {
            if (type == appType || type.Find<OfflineAttribute>() is not { } offline) continue;
            var route = Normalise(type.GetCustomAttribute<UIAttribute>()?.Route);
            if (mount == "/") Add(new OfflineScreen(route, offline.Dataset, type));
            else if (route.StartsWith(mount + "/", StringComparison.Ordinal))
                Add(new OfflineScreen(route[mount.Length..], offline.Dataset, type));
        }
        return found;
    }

    // ------------------------------------------------------------------ coverage

    private void CheckCoverage(ResolvedOffline resolved)
    {
        foreach (var route in resolved.Routes)
        {
            var dataset = resolved.Dataset(route.Dataset);
            if (dataset is null) continue;
            foreach (var (field, covering) in Lookups(dataset.RecordType, resolved))
                if (covering is null)
                    Warn("lookup:" + route.Route + ":" + field,
                        $"Offline screen {route.Route}: the lookup {field} is answered by no offline dataset, so it is empty"
                        + " without connection. Declare its data as a DOWN dataset that covers it.");
        }
    }

    /// <summary>Each lookup field of <paramref name="type"/> ([Lookup], [RestOptions(Source = X)])
    /// → the pulled dataset answering it, or null.</summary>
    internal static List<(string Field, string? Dataset)> Lookups(Type type, ResolvedOffline resolved)
    {
        var out_ = new List<(string, string?)>();
        foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            var lookup = p.Find<LookupAttribute>();
            var rest = p.Find<RestOptionsAttribute>();
            var source = rest?.Source is { Length: > 0 } s ? s : null;
            if (lookup is null && source is null) continue;
            string? covering = null;
            foreach (var dataset in resolved.Datasets.Where(d => d.Pulls))
            {
                var covers = dataset.Definition.Covers;
                if ((source is not null && dataset.Name == source)
                    || (lookup is not null && (covers.Contains(p.PropertyType) || covers.Contains(type)
                                               || dataset.RecordType == p.PropertyType)))
                {
                    covering = dataset.Name;
                    break;
                }
            }
            out_.Add((Naming.CamelCase(p.Name), covering));
        }
        return out_;
    }

    // ------------------------------------------------------------------ YAML

    /// <summary>The <c>type: Offline</c> files under the specs directory (offline.yaml first).</summary>
    private List<(string File, OfflineManifest Manifest)> AuthoredFiles()
    {
        var out_ = new List<(string, OfflineManifest)>();
        if (!Directory.Exists(_specs)) return out_;
        var conventional = Path.GetFullPath(Path.Combine(_specs, OfflineManifest.FileName));
        var files = Directory.EnumerateFiles(_specs, "*.*", SearchOption.AllDirectories)
            .Where(p => p.EndsWith(".yaml", StringComparison.OrdinalIgnoreCase) || p.EndsWith(".yml", StringComparison.OrdinalIgnoreCase))
            .OrderBy(p => Path.GetFullPath(p) == conventional ? 0 : 1).ThenBy(p => p, StringComparer.Ordinal);
        foreach (var file in files)
        {
            object? root;
            try { root = Yaml.Read<object?>(File.ReadAllText(file)); }
            catch (Exception e)
            {
                if (Path.GetFullPath(file) == conventional) Warn("yaml:" + file, $"Failed to read {file}: {e.Message}");
                continue;
            }
            if (root is not IDictionary<object, object> map) continue;
            var declared = Text(map, "type");
            if (declared != OfflineManifest.Type && !(declared is null && Path.GetFullPath(file) == conventional)) continue;
            out_.Add((Path.GetRelativePath(_specs, file), ManifestOf(map)));
        }
        return out_;
    }

    /// <summary>The manifest a parsed <c>type: Offline</c> document describes.</summary>
    internal static OfflineManifest ManifestOf(IDictionary<object, object> root)
    {
        var builder = OfflineManifest.Create().Mount(Text(root, "mount") ?? "");
        foreach (var node in Maps(root, "datasets"))
            builder.Add(new OfflineManifest.Dataset(Text(node, "name") ?? "",
                EnumOf<SyncDirection>(Text(node, "direction")) ?? SyncDirection.Down, Text(node, "source") ?? "")
            {
                Key = Text(node, "key") ?? "",
                Conflicts = EnumOf<ConflictPolicy>(Text(node, "conflicts")) ?? ConflictPolicy.Ask,
                KeepFor = Text(node, "keepFor") ?? "",
                RefuseStale = Bool(node, "refuseStale"),
                KeepAfterPush = Bool(node, "keepAfterPush"),
                WipeOnSignOut = Bool(node, "wipeOnSignOut"),
                MaxRecords = int.TryParse(Text(node, "maxRecords"), out var max) && max > 0 ? max : 10000,
                FileFields = Strings(node, "fileFields"),
                Preload = EnumOf<Preload>(Text(node, "preload")) ?? Preload.Always,
                Covers = Strings(node, "covers"),
            });
        foreach (var node in Maps(root, "screens"))
            builder.Screen(Text(node, "route") ?? "", Text(node, "dataset") ?? "");
        return builder.Build();
    }

    private static IEnumerable<IDictionary<object, object>> Maps(IDictionary<object, object> node, string key) =>
        node.TryGetValue(key, out var value) && value is IEnumerable<object> list
            ? list.OfType<IDictionary<object, object>>() : [];

    private static List<string> Strings(IDictionary<object, object> node, string key) =>
        !node.TryGetValue(key, out var value) || value is null ? []
        : value is string one ? [one]
        : value is IEnumerable<object> list ? list.Select(v => v?.ToString() ?? "").ToList() : [];

    private static string? Text(IDictionary<object, object> node, string key) =>
        node.TryGetValue(key, out var value) ? value?.ToString() : null;

    private static bool Bool(IDictionary<object, object> node, string key) =>
        string.Equals(Text(node, key), "true", StringComparison.OrdinalIgnoreCase);

    /// <summary>An enum constant by its wire spelling (<c>wifiOnly</c>) or the Java one
    /// (<c>WIFI_ONLY</c>): letters compared without case, underscores or dashes.</summary>
    internal static TE? EnumOf<TE>(string? value) where TE : struct, Enum
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var wanted = value.Replace("_", "").Replace("-", "").ToLowerInvariant();
        foreach (var constant in Enum.GetValues<TE>())
            if (constant.ToString().ToLowerInvariant() == wanted) return constant;
        return null;
    }

    /// <summary>The wire spelling of a constant: lower camel case (<c>WifiOnly</c> → <c>wifiOnly</c>).</summary>
    internal static string Wire(Enum constant) => Naming.CamelCase(constant.ToString());

    private void Warn(string key, string message)
    {
        lock (_warned)
            if (!_warned.Add(key)) return;
        MateuLogging.For("Mateu.Offline").LogWarning("{Message}", message);
    }

    /// <summary>The one-time warnings given so far (tests).</summary>
    internal IReadOnlyCollection<string> Warned
    {
        get { lock (_warned) return _warned.ToList(); }
    }
}
