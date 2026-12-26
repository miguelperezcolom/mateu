using Microsoft.Extensions.Logging;
using Mateu.Dtos;
using YamlDotNet.Serialization;
using Access = Mateu.Uidl.Access;

namespace Mateu.Core;

/// <summary>A matched route: the entry that answered, and the path parameters read off the URL.</summary>
internal sealed record RouteMatch(RouteEntry Entry, IReadOnlyDictionary<string, object?> PathParams)
{
    /// <summary>The route's parameters for a request, in the order every Mateu server and client
    /// uses: <c>fixed &gt; client state &gt; path &gt; query &gt; defaults</c>. A null in the client
    /// state is no value at all — the path, the query and the defaults still fill it.</summary>
    public Dictionary<string, object?> Params(IReadOnlyDictionary<string, object?>? incoming,
        IReadOnlyDictionary<string, string>? query = null)
    {
        var resolved = new Dictionary<string, object?>();
        if (incoming is not null)
            foreach (var kv in incoming) resolved[kv.Key] = kv.Value;
        foreach (var kv in PathParams)
            if (resolved.GetValueOrDefault(kv.Key) is null) resolved[kv.Key] = kv.Value;
        if (query is not null)
            foreach (var kv in query)
                if (resolved.GetValueOrDefault(kv.Key) is null) resolved[kv.Key] = kv.Value;
        return Entry.ResolveParams(resolved);
    }
}

/// <summary>A mount's route table.</summary>
internal sealed record RouteTable(IReadOnlyList<RouteEntry> Routes)
{
    public static readonly RouteTable Empty = new(new List<RouteEntry>());

    /// <summary>The segments of each route, in order: they are the same for every path that is looked up.</summary>
    private readonly Lazy<(RouteEntry Entry, string[] Segments)[]> _patterns =
        new(() => [.. Routes.Select(entry => (entry, SegmentsOf(RouteRegistry.Normalize(entry.Route))))]);

    private static string[] SegmentsOf(string normalized) => normalized.Length == 0 ? [] : normalized.Split('/');

    /// <summary>Authored entries replace derived ones outright rather than being combined field by
    /// field: a half-overridden route would be far harder to reason about than a replaced one.</summary>
    public RouteTable MergedOver(RouteTable derived)
    {
        var byRoute = new Dictionary<string, RouteEntry>();
        foreach (var entry in derived.Routes) byRoute[entry.Route] = entry;
        foreach (var entry in Routes) byRoute[entry.Route] = entry;
        return new RouteTable(byRoute.Values.ToList());
    }

    /// <summary>The entry answering a concrete path. Static routes are tried before parameterised
    /// ones, so <c>orders/new</c> is never swallowed by <c>orders/:id</c>; among parameterised
    /// matches the most specific wins, so matching does not depend on declaration order.</summary>
    public RouteMatch? Match(string? path)
    {
        // a query string or fragment is not part of the path: left on, orders/pending?x=1 was
        // swallowed by orders/:id (Java's RouteTable.match strips it too)
        var bare = path;
        var query = bare?.IndexOf('?') ?? -1;
        if (query >= 0) bare = bare![..query];
        var fragment = bare?.IndexOf('#') ?? -1;
        if (fragment >= 0) bare = bare![..fragment];
        var targetSegments = SegmentsOf(RouteRegistry.Normalize(bare));
        static bool IsParam(string segment) => segment.StartsWith(':') && segment.Length > 1;
        RouteMatch? best = null;
        foreach (var (entry, patternSegments) in _patterns.Value)
        {
            if (patternSegments.Length != targetSegments.Length) continue;
            var matched = true;
            for (var i = 0; matched && i < patternSegments.Length; i++)
                matched = IsParam(patternSegments[i]) || patternSegments[i] == targetSegments[i];
            if (!matched) continue;
            var pathParams = new Dictionary<string, object?>();
            for (var i = 0; i < patternSegments.Length; i++)
                if (IsParam(patternSegments[i])) pathParams[patternSegments[i][1..]] = targetSegments[i];
            if (best is null || entry.PathParams().Count < best.Entry.PathParams().Count)
                best = new RouteMatch(entry, pathParams);
        }
        return best;
    }
}

/// <summary>
/// Reads a mount's <c>routes.yaml</c> from the specs directory, next to the definitions it routes to.
///
/// <para>Why a registry and not just attributes: an attribute says "this class lives at this path",
/// the one-to-one case. An entry binds a definition, a view model and parameters independently, so
/// the same screen can answer several routes with different parameters pinned, and a route can exist
/// with no server class behind it at all.</para>
/// </summary>
internal sealed class RouteRegistry : ISpecsCache
{
    private static readonly IReadOnlyDictionary<string, object?> NoParams =
        new Dictionary<string, object?>();

    public const string FileName = "routes.yaml";

    private static readonly IDeserializer Yaml = new DeserializerBuilder().Build();
    private readonly string _dir;
    private readonly RouteTable _supplied;
    private RouteTable? _authored;

    public RouteRegistry(string? dir = null, IReadOnlyList<RouteEntry>? supplied = null)
    {
        _dir = dir ?? Environment.GetEnvironmentVariable("MATEU_SPECS_DIR")
                   ?? Path.Combine("specs", "ui");
        // Code-authored routes join the authored side UNDER the YAML (routes.yaml wins on collision).
        _supplied = new RouteTable(Flatten(supplied ?? []));
        DevSpecs.Register(this);
        YamlAccess.NoteClosingLocks(_dir);
        YamlAccess.NoteIgnoredPages(_dir);
    }

    /// <summary>Dev mode: a spec changed — the authored table is read again on next use.</summary>
    public void InvalidateSpecs() => _authored = null;

    /// <summary>The authored half: routes.yaml merged OVER the code-supplied routes, so YAML wins the
    /// last-mile override and the code supplier still wins over the attribute-derived views.</summary>
    public RouteTable Authored() => _authored ??= ApplyHomes(Load()).MergedOver(_supplied);

    /// <summary>Mount homes already warned about (file#home), so a bad home is logged once per process.</summary>
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, bool> WarnedHomes = new();

    /// <summary>
    /// Applies each <c>type: UI</c> mount's <c>home:</c> — a route of the mount (relative to it) that
    /// is its home page. When the mount authors no root route (its base path), the root becomes an
    /// alias of the home entry (same definition, view model and parameters), so the mount root
    /// renders the home page. An authored root always wins: explicit beats derived. A home naming no
    /// route (or carrying <c>:params</c>, which a root cannot fill) is warned about once and ignored.
    /// (Mirrors Java's RouteRegistry.applyHomes and Python's _apply_homes.)
    /// </summary>
    private RouteTable ApplyHomes(RouteTable table)
    {
        var entries = table.Routes.ToList();
        var applied = new HashSet<string>();
        foreach (var mount in ScanMounts())
        {
            if (mount.Home is not { Length: > 0 } homeRoute || applied.Contains(mount.BasePath)) continue;
            var absolute = Prefix(mount.BasePath, homeRoute);
            var home = entries.FirstOrDefault(e => Normalize(e.Route) == absolute);
            if (home is null || homeRoute.Contains(':'))
            {
                if (WarnedHomes.TryAdd(mount.File + "#" + homeRoute, true))
                    MateuLogging.For("Mateu.Routes").LogWarning(
                        "Mount {File} declares home '{Home}', which {Reason}; ignoring it",
                        mount.File, homeRoute,
                        home is null
                            ? "is not a route of the mount"
                            : "has path parameters the mount root cannot fill");
                continue;
            }
            applied.Add(mount.BasePath);
            if (entries.Any(e => Normalize(e.Route) == mount.BasePath)) continue;
            entries.Add(home with { Route = mount.BasePath, Parent = null, Children = null });
        }
        return new RouteTable(entries);
    }

    /// <summary>Flattens code-authored entries (and their nested <c>Children</c>) into flat ABSOLUTE
    /// entries, the object-tree twin of <see cref="FlattenNode"/> for the YAML path: a child's route
    /// is composed relative to its parent and carries the parent's absolute route as <c>Parent</c>.
    /// A supplier authors absolute routes (it is not tied to a mount), so no base path is applied.</summary>
    public static List<RouteEntry> Flatten(IEnumerable<RouteEntry> entries)
    {
        var flat = new List<RouteEntry>();
        foreach (var entry in entries)
            if (entry is not null)
                FlattenEntry(entry, null, "", flat);
        return flat;
    }

    private static void FlattenEntry(RouteEntry node, string? parent, string prefix, List<RouteEntry> flat)
    {
        var relative = Normalize(node.Route);
        var full = prefix.Length == 0 ? relative
            : relative.Length == 0 ? prefix
            : prefix + "/" + relative;
        // an entry already flattened (MateuRegistry flattens the suppliers, the registry again) keeps
        // the parent it carries: flattening twice must not cut the chain
        flat.Add(node with { Route = full, Parent = parent ?? node.Parent, Children = null });
        if (node.Children is not null)
            foreach (var child in node.Children)
                FlattenEntry(child, full, full, flat);
    }

    public RouteMatch? Match(string? path) => Authored().Match(path);

    /// <summary>The authored entry whose <c>access:</c> refuses <paramref name="path"/> to a caller
    /// for whom <paramref name="granted"/> says no, or null when it is reachable. The deepest entry
    /// answering the path or a prefix of it (a crud's <c>/new</c> is still that crud's route) and
    /// all its <c>Parent</c> ancestors must be granted; the root entry only guards the root path.
    /// (Mirrors Java's RouteRegistry.refusingEntry.)</summary>
    public RouteEntry? RefusingEntry(string? path, Func<Access?, bool> granted)
    {
        var table = Authored();
        if (!table.Routes.Any(r => r.RestrictsAccess())) return null;
        var p = path ?? "";
        var q = p.IndexOf('?');
        if (q >= 0) p = p[..q];
        var normalized = Normalize(p);
        var segments = normalized.Length == 0 ? [] : normalized.Split('/');
        for (var n = segments.Length; n >= (segments.Length == 0 ? 0 : 1); n--)
        {
            var prefix = string.Join('/', segments.Take(n));
            if (table.Match(prefix) is not { } match) continue;
            var entry = match.Entry;
            for (var guard = 0; entry is not null && guard < 32; guard++)
            {
                if (!entry.IsGranted(granted)) return entry;
                entry = entry.HasParent()
                    ? table.Routes.FirstOrDefault(r => Normalize(r.Route) == Normalize(entry.Parent))
                    : null;
            }
            return null; // the deepest answering entry decides
        }
        return null;
    }

    /// <summary>Whether <paramref name="route"/> (its path, before any query) has a <c>.</c> or
    /// <c>..</c> segment — percent-encoded too — or a backslash: a spelling that names another file
    /// than the route says (GA round 2, J1). No real route has one. (Mirrors Java's
    /// YamlUidlLoader.hasUnsafeSegments.)</summary>
    public static bool HasUnsafeSegments(string? route)
    {
        if (string.IsNullOrEmpty(route)) return false;
        var q = route.IndexOf('?');
        var path = q >= 0 ? route[..q] : route;
        var decoded = path.Replace("%2e", ".", StringComparison.OrdinalIgnoreCase)
            .Replace("%2f", "/", StringComparison.OrdinalIgnoreCase)
            .Replace("%5c", "\\", StringComparison.OrdinalIgnoreCase);
        if (decoded.Contains('\\') || decoded.Contains('\0')) return true;
        return decoded.Split('/').Any(segment => segment is "." or "..");
    }

    /// <summary>The authored entry whose <c>access:</c> refuses <paramref name="path"/> when the path
    /// is served BY CONVENTION (<c>&lt;path&gt;.yaml</c>, no authored entry answers it) and that file
    /// is an authored entry's definition — its <c>layout:</c>, or the convention file of its own
    /// route. Compared without regard to case (a case-insensitive file system serves
    /// <c>Admin.yaml</c> for <c>admin.yaml</c>). A route's access holds for its definition, whatever
    /// spelling reaches it (GA round 2, J1; mirrors Java's YamlUidlLoader.refusingByDefinition).</summary>
    public RouteEntry? RefusingByDefinition(string? path, Func<Access?, bool> granted)
    {
        var table = Authored();
        if (!table.Routes.Any(r => r.RestrictsAccess())) return null;
        var normalized = Normalize(path);
        if (normalized.Length == 0) return null;
        // an authored entry that NAMES its layout is served from that file, not by convention: its
        // own access: (checked by the caller) is the one that holds. An entry WITHOUT a layout
        // (pages/:name + viewModel:) is still served by convention from <path>.yaml — which may be
        // the layout of a restricted route, so it does not stand down (GA round 2, J1 residual on
        // rc.1; Java's refusingByDefinition)
        if (!string.IsNullOrWhiteSpace(table.Match(normalized)?.Entry.Definition)) return null;
        var served = CanonicalFile(normalized + ".yaml");
        foreach (var entry in table.Routes)
        {
            var file = DefinitionFileOf(entry);
            if (file is null || CanonicalFile(file) != served) continue;
            if (!entry.IsGranted(granted)) return entry;
            if (entry.HasParent() && RefusingEntry(entry.Parent, granted) is { } parent) return parent;
        }
        return null;
    }

    private static string? DefinitionFileOf(RouteEntry entry)
    {
        if (!string.IsNullOrWhiteSpace(entry.Definition)) return entry.Definition.Trim();
        var route = Normalize(entry.Route);
        return route.Length == 0 || route.Contains(':') ? null : route + ".yaml";
    }

    private static string CanonicalFile(string file)
    {
        var parts = new List<string>();
        foreach (var segment in file.Replace('\\', '/').Split('/'))
        {
            if (segment.Length == 0 || segment == ".") continue;
            if (segment == "..") { if (parts.Count > 0) parts.RemoveAt(parts.Count - 1); }
            else parts.Add(segment);
        }
        return string.Join('/', parts).ToLowerInvariant();
    }

    /// <summary>The authored entry answering <paramref name="path"/> preceded by its <c>Parent</c>
    /// ancestors, outermost first; empty when the table does not know the path. Past a CHILD route
    /// the path is that child's own business (a crud's record, its <c>/new</c>): the leaf is then the
    /// longest prefix the table answers, but only when that entry has a parent. (Mirrors Java's
    /// RouteRegistry.chain.)</summary>
    public IReadOnlyList<RouteEntry> Chain(string? path)
    {
        var table = Authored();
        var p = path ?? "";
        var q = p.IndexOf('?');
        if (q >= 0) p = p[..q];
        var normalized = Normalize(p);
        var leaf = table.Match(normalized)?.Entry;
        if (leaf is null)
        {
            var segments = normalized.Length == 0 ? [] : normalized.Split('/');
            for (var n = segments.Length - 1; n > 0 && leaf is null; n--)
            {
                if (table.Match(string.Join('/', segments.Take(n))) is not { } match) continue;
                if (!match.Entry.HasParent()) return [];
                leaf = match.Entry;
            }
            if (leaf is null) return [];
        }
        var chain = new List<RouteEntry> { leaf };
        var seen = new HashSet<string> { Normalize(leaf.Route) };
        for (var entry = leaf; entry.HasParent();)
        {
            var parent = table.Routes.FirstOrDefault(r => Normalize(r.Route) == Normalize(entry.Parent));
            if (parent is null || !seen.Add(Normalize(parent.Route))) break;
            chain.Insert(0, parent);
            entry = parent;
        }
        return chain;
    }

    /// <summary>Whether a caller may reach <paramref name="path"/> (see <see cref="RefusingEntry"/>).</summary>
    public bool IsReachable(string? path, Func<Access?, bool> granted) => RefusingEntry(path, granted) is null;

    /// <summary>An app a deployment contributes: a mount root, with the class that backs it (null for
    /// a purely-DSL app) and the definition it renders (null for a class-based app). (Mirrors Java's
    /// RouteRegistry.AppRef and Python's AppRef.)</summary>
    public sealed record AppRef(string Route, string? ClassName, string? Definition)
    {
        public bool IsDsl() => string.IsNullOrWhiteSpace(ClassName);
    }

    /// <summary>
    /// Every app of the deployment, from TWO producers merged into ONE table — the same "authored
    /// wins" rule the routes and sources use:
    /// <list type="bullet">
    /// <item><b>derived</b>: the reflection-discovered <c>[Ui]</c> classes (each an app at its path),
    /// supplied by the caller (there is no compile-time index here as in Java);</item>
    /// <item><b>authored</b>: the <c>type: UI</c> mounts discovered in the specs directory — which
    /// need NO class, so a deployment can ship a purely-DSL app and announce it here like any
    /// other.</item>
    /// </list>
    /// A mount at the same base path as a class replaces it (authored wins). This is the enumeration a
    /// federated shell (or a bundle/tool) reads to announce apps uniformly, with or without a class
    /// behind them.
    /// </summary>
    public IReadOnlyList<AppRef> Apps(IEnumerable<AppRef>? derived = null)
    {
        var byRoute = new Dictionary<string, AppRef>();
        if (derived is not null)
            foreach (var d in derived)
                byRoute[Normalize(d.Route)] = d with { Route = Normalize(d.Route) };
        foreach (var mount in ScanMounts())
            byRoute[mount.BasePath] = new AppRef(mount.BasePath, null, DefinitionOf(mount));
        return byRoute.Values.ToList();
    }

    /// <summary>The <c>home:</c> of the <c>type: UI</c> mount whose base path is <paramref name="route"/>
    /// (a shell bound to that root lands there unless it declares its own <c>homeRoute:</c>); null
    /// when the route is no mount root or the mount names no home.</summary>
    public string? MountHomeOf(string? route)
    {
        var normalized = Normalize(route);
        return ScanMounts().FirstOrDefault(m => m.BasePath == normalized)?.Home;
    }

    /// <summary>The base path of the <c>type: UI</c> mount <paramref name="route"/> belongs to (the
    /// longest base path it sits under), or null when no descriptor claims it (Python's
    /// <c>yaml_app_shell.mount_of</c>).</summary>
    public string? MountOf(string? route)
    {
        var path = Normalize(route);
        return ScanMounts()
            .Where(m => m.BasePath.Length == 0 || path == m.BasePath || path.StartsWith(m.BasePath + "/", StringComparison.Ordinal))
            .OrderByDescending(m => m.BasePath.Length)
            .Select(m => m.BasePath)
            .FirstOrDefault();
    }

    /// <summary>MOUNT-RELATIVE CONTENT LOAD: the absolute route a content load names relative to the
    /// base path of the <c>type: UI</c> mount it consumed, or null when <paramref name="route"/>
    /// resolves as it is.
    /// <para>The shell of a mount at <c>basePath: gallery</c> aims its content slot at
    /// <c>homeRoute: /badge</c> with <c>homeConsumedRoute: /gallery</c> (a deep link, the mount's
    /// <c>home:</c>), so the renderer loads route <c>/badge</c> with consumedRoute <c>/gallery</c>; the
    /// mount's pages are registered under the base path (<c>gallery/badge</c>), so the consumed route
    /// is put back in front — what the shell told the renderer, and what Java resolves (it serves the
    /// YAML UI at its own base url, routes relative). Only when <paramref name="route"/> matches no
    /// entry and the prefixed one does. Mirrors Python's <c>mount_relative_route</c> and TypeScript's
    /// <c>RouteRegistry.mountRelativeRoute</c>.</para></summary>
    public string? MountRelativeRoute(string? route, string? consumedRoute)
    {
        var consumed = Normalize(consumedRoute);
        var relative = Normalize(route);
        if (consumed.Length == 0 || relative.Length == 0) return null;
        if (relative == consumed || relative.StartsWith(consumed + "/", StringComparison.Ordinal)) return null;
        if (Match(relative) is not null) return null;
        if (Match(consumed + "/" + relative) is null) return null;
        if (!ScanMounts().Any(m => m.BasePath == consumed)) return null;
        return "/" + consumed + "/" + (route ?? "").Trim('/');
    }

    /// <summary>A DSL mount discovered by content: a base path and the route files that make it up.</summary>
    private sealed record MountDescriptor(
        string BasePath, IReadOnlyList<string> RouteFiles, string? Home = null, string? File = null,
        IReadOnlyList<Access>? Gates = null);

    /// <summary>Scans the specs directory for <c>type: UI</c> files (by content, not by filename), so
    /// several DSL apps can coexist. (Mirrors Java's MountRegistry.mounts.)</summary>
    private IReadOnlyList<MountDescriptor> ScanMounts()
    {
        var mounts = new List<MountDescriptor>();
        if (!Directory.Exists(_dir)) return mounts;
        foreach (var file in Directory.EnumerateFiles(_dir, "*.*", SearchOption.AllDirectories)
                     .Where(f => f.EndsWith(".yaml") || f.EndsWith(".yml")))
        {
            try
            {
                if (Yaml.Read<object?>(File.ReadAllText(file)) is not IDictionary<object, object> root)
                    continue;
                if (Str(root, "type") != "UI") continue;
                var basePath = Normalize(Str(root, "basePath") ?? Str(root, "base_path"));
                var routeFiles = new List<string>();
                if (root.TryGetValue("routes", out var routes))
                {
                    if (routes is IEnumerable<object> list)
                        routeFiles.AddRange(list.Select(n => n?.ToString()).Where(s => s is not null)!);
                    else if (routes is string one)
                        routeFiles.Add(one);
                }
                var home = Normalize(Str(root, "home"));
                mounts.Add(new MountDescriptor(basePath, routeFiles, home.Length == 0 ? null : home, file, YamlAccess.GatesOf(root)));
            }
            catch (Exception e)
            {
                // a broken descriptor must not take app enumeration down — skip it, but say so.
                MateuLogging.For("Mateu.Routes").LogWarning(e, "Mount descriptor {File} skipped: {Error}", file, e.Message);
            }
        }
        return mounts;
    }

    /// <summary>The definition bound to a DSL mount's ROOT route: load its route files (relative
    /// entries prefixed with the mount base path), match the base path, read the definition. That
    /// root entry is where a DSL app's shell lives — a route with a definition and no class.</summary>
    private string? DefinitionOf(MountDescriptor mount)
    {
        foreach (var routeFile in mount.RouteFiles)
        {
            var path = Path.Combine(_dir, routeFile);
            if (!File.Exists(path)) continue;
            try
            {
                if (Yaml.Read<object?>(File.ReadAllText(path)) is not { } root) continue;
                var nodes = root switch
                {
                    IDictionary<object, object> map when map.TryGetValue("routes", out var r) => r as IEnumerable<object>,
                    IEnumerable<object> list => list,
                    _ => null,
                };
                if (nodes is null) continue;
                var entries = new List<RouteEntry>();
                foreach (var node in nodes)
                    if (node is IDictionary<object, object> entry)
                        FlattenNode(entry, parentRoute: null, prefix: "", basePath: mount.BasePath, entries);
                var definition = new RouteTable(entries).Match(mount.BasePath)?.Entry.Definition;
                if (!string.IsNullOrWhiteSpace(definition)) return definition;
            }
            catch (Exception e)
            {
                // a broken route file is skipped — try the next one, but say so.
                MateuLogging.For("Mateu.Routes").LogWarning(e, "Route file {File} skipped: {Error}", path, e.Message);
            }
        }
        return null;
    }

    /// <summary>
    /// Every authored route file, merged (a later file wins a route collision, as in Java): the
    /// files each <c>type: UI</c> mount lists (relative to the mount's base path), then
    /// <c>routes.yaml</c> and any other <c>type: Routes</c> file no mount lists (relative to their
    /// own <c>basePath</c> header). Only routes.yaml used to be read, so a mount splitting its routes
    /// over several files (what New › Mateu › Routes File creates) lost all but that one.
    /// (Mirrors Python's RouteRegistry._load.)
    /// </summary>
    private RouteTable Load()
    {
        if (!Directory.Exists(_dir)) return RouteTable.Empty;
        var byRoute = new Dictionary<string, RouteEntry>();
        var listed = new HashSet<string>();
        foreach (var mount in ScanMounts())
            foreach (var routeFile in mount.RouteFiles)
            {
                var path = Path.GetFullPath(Path.Combine(_dir, routeFile));
                listed.Add(path);
                foreach (var e in EntriesOf(path, mount.BasePath, mount.Gates)) byRoute[e.Route] = e;
            }
        foreach (var file in Directory.EnumerateFiles(_dir, "*.*", SearchOption.AllDirectories)
                     .Where(f => f.EndsWith(".yaml") || f.EndsWith(".yml"))
                     .OrderBy(f => f, StringComparer.Ordinal))
        {
            var full = Path.GetFullPath(file);
            if (listed.Contains(full)) continue;
            if (Path.GetFileName(file) != FileName && !DeclaresRoutes(file)) continue;
            foreach (var e in EntriesOf(full, null)) byRoute[e.Route] = e;
        }
        return new RouteTable(byRoute.Values.ToList());
    }

    private static bool DeclaresRoutes(string file)
    {
        try
        {
            return Yaml.Read<object?>(File.ReadAllText(file)) is IDictionary<object, object> map
                   && Str(map, "type") == "Routes";
        }
        catch (Exception)
        {
            return false; // not a route file then
        }
    }

    private static List<RouteEntry> EntriesOf(string path, string? mountBase, IReadOnlyList<Access>? ofUi = null)
    {
        if (!File.Exists(path)) return [];
        try
        {
            var root = Yaml.Read<object?>(File.ReadAllText(path));
            // Both shapes are accepted: a bare list of entries, or a `routes:` envelope.
            var nodes = root switch
            {
                IDictionary<object, object> map when map.TryGetValue("routes", out var r) => r as IEnumerable<object>,
                IEnumerable<object> list => list,
                _ => null,
            };
            if (nodes is null) return [];
            // A standalone `type: Routes` file may tag itself with a `basePath` header (group/prefix),
            // so a class-declared mount authors its inner routes with no separate descriptor; a file a
            // mount lists is relative to that mount unless its own header says otherwise. Routes are
            // still relative here; the base path is applied when flattening.
            var declared = root is IDictionary<object, object> rootMap
                ? Str(rootMap, "basePath") ?? Str(rootMap, "base_path")
                : null;
            var basePath = declared is { Length: > 0 } ? Normalize(declared) : mountBase ?? "";
            var entries = new List<RouteEntry>();
            foreach (var node in nodes)
            {
                if (node is not IDictionary<object, object> entry) continue;
                FlattenNode(entry, parentRoute: null, prefix: "", basePath: basePath, entries);
            }
            // what the file asks for, and the UI that lists it, holds for all its routes
            IReadOnlyList<Access> gates = [.. ofUi ?? [], .. YamlAccess.GatesOf(root)];
            return gates.Count == 0 ? entries : entries.Select(e => e with { Also = [.. e.Also, .. gates] }).ToList();
        }
        catch (Exception e)
        {
            // A broken route file must not take the app down: the attribute-declared routes still
            // work — but losing them SILENTLY is how a typo becomes a day of "why is my route 404".
            MateuLogging.For("Mateu.Routes").LogWarning(e, "{Path} ignored, its routes are not served: {Error}", path, e.Message);
            return [];
        }
    }

    /// <summary>Flattens one authored node and its nested <c>children</c> into flat entries. A
    /// child's route is composed RELATIVE to its parent (<c>orders</c> under <c>use-cases/rra</c>
    /// becomes <c>use-cases/rra/orders</c>) and carries the parent's route as <c>Parent</c>, so the
    /// sub-route renders into the parent screen's slot instead of replacing the page. The base path
    /// is prefixed onto every absolute route. (Mirrors Java's RouteRegistry.flattenNode + prefix.)</summary>
    private static void FlattenNode(
        IDictionary<object, object> node,
        string? parentRoute,
        string prefix,
        string basePath,
        List<RouteEntry> entries)
    {
        var relative = Normalize(Str(node, "route"));
        var full = prefix.Length == 0 ? relative
            : relative.Length == 0 ? prefix
            : prefix + "/" + relative;
        entries.Add(new RouteEntry(
            Prefix(basePath, full),
            // `layout:` names the layout file. The wire field stays Definition.
            Str(node, "layout"),
            Str(node, "viewModel") ?? Str(node, "view_model"),
            Params(node, "fixedParams", "fixed_params"),
            Params(node, "defaultParams", "default_params"),
            parentRoute is null ? null : Prefix(basePath, parentRoute),
            null,
            Seeds(Params(node, "state", "state")),
            Seeds(Params(node, "appState", "app_state")),
            DataSourceOf(node, "data"),
            DataSourceOf(node, "appData", "app_data"),
            YamlAccess.AccessOf(node.TryGetValue("access", out var access) ? access : null))
        {
            Also = YamlAccess.GatesOf(node.Where(e => e.Key is not YamlAccess.AccessKey).ToDictionary(e => e.Key, e => e.Value)),
            DefaultChild = Str(node, "defaultChild") ?? Str(node, "default_child"),
            Show = Str(node, "show"),
            Display = DisplayOf(node),
            Title = Str(node, "title"),
            Kind = KindOf(node),
        });
        if (node.TryGetValue("children", out var raw) && raw is IEnumerable<object> children)
            foreach (var child in children)
                if (child is IDictionary<object, object> childNode)
                    FlattenNode(childNode, full, full, basePath, entries);
    }

    /// <summary>The authored <c>kind:</c> of a route node — collection or record; any other value
    /// warns and counts as not declared (the kind is inferred). (Java's RouteRegistry.kindOf.)</summary>
    private static string? KindOf(IDictionary<object, object> node)
    {
        if (Str(node, "kind") is not { } raw) return null;
        var value = raw.Trim().ToLowerInvariant();
        if (value is RouteEntry.KindCollection or RouteEntry.KindRecord) return value;
        MateuLogging.For("Mateu.Routes").LogWarning(
            "Route '{Route}' declares kind '{Kind}': expected 'collection' or 'record'; inferring it",
            Str(node, "route") ?? "", value);
        return null;
    }

    /// <summary>The authored <c>display:</c> of a route node — page or slot; any other value warns
    /// and counts as not declared (the default applies). (Java's RouteRegistry.displayOf.)</summary>
    private static string? DisplayOf(IDictionary<object, object> node)
    {
        if (Str(node, "display") is not { } raw) return null;
        var value = raw.Trim().ToLowerInvariant();
        if (value is RouteEntry.DisplayPage or RouteEntry.DisplaySlot) return value;
        MateuLogging.For("Mateu.Routes").LogWarning(
            "Route '{Route}' declares display '{Display}': expected 'page' or 'slot'; using the default",
            Str(node, "route") ?? "", value);
        return null;
    }

    /// <summary>Prefix a relative route with the mount base path:
    /// <c>(back-office, orders) → back-office/orders</c>.</summary>
    private static string Prefix(string basePath, string route)
    {
        if (string.IsNullOrEmpty(basePath)) return route;
        return string.IsNullOrEmpty(route) ? basePath : basePath + "/" + route;
    }

    /// <summary>Parses a <c>data</c>/<c>appData</c> node into a RestDataSourceDto. A bare string is
    /// the <c>data: countries</c> shorthand (a reference by name); an object may also carry inline
    /// endpoint fields. (Mirrors Java's RouteRegistry.dataSourceOf.)</summary>
    private static RestDataSourceDto? DataSourceOf(IDictionary<object, object> node, string key, string? altKey = null)
    {
        if (!node.TryGetValue(key, out var raw) && altKey is not null) node.TryGetValue(altKey, out raw);
        switch (raw)
        {
            case null:
                return null;
            case string s:
                return string.IsNullOrWhiteSpace(s) ? null : RestDataSourceDto.FromRef(s.Trim());
            case IDictionary<object, object> map:
                var refName = Str(map, "ref");
                return new RestDataSourceDto(Str(map, "url") ?? "")
                {
                    Ref = string.IsNullOrWhiteSpace(refName) ? null : refName,
                    Method = Str(map, "method"),
                    Body = Str(map, "body"),
                    ItemsPath = Str(map, "itemsPath") ?? Str(map, "items_path"),
                    ValuePath = Str(map, "valuePath") ?? Str(map, "value_path"),
                    LabelPath = Str(map, "labelPath") ?? Str(map, "label_path"),
                    Proxy = map.TryGetValue("proxy", out var p) && p is not null
                            && bool.TryParse(p.ToString(), out var b) && b,
                };
            default:
                return null;
        }
    }

    private static string? Str(IDictionary<object, object> node, string key) =>
        node.TryGetValue(key, out var v) && v is not null ? v.ToString() : null;

    private static IReadOnlyDictionary<string, object?> Params(
        IDictionary<object, object> node, string key, string altKey)
    {
        if (!node.TryGetValue(key, out var raw)) node.TryGetValue(altKey, out raw);
        if (raw is not IDictionary<object, object> map) return NoParams;
        var values = new Dictionary<string, object?>();
        foreach (var kv in map)
        {
            var name = kv.Key?.ToString();
            if (name is not null) values[name] = kv.Value;
        }
        return values;
    }

    /// <summary>A route's literal <c>state</c>/<c>appState</c> seeds, their scalars TYPED as YAML's
    /// core schema reads them — <c>height: 172</c> is the number 172, <c>active: true</c> a
    /// boolean — as Java's SnakeYAML and Python's loader do (the untyped deserializer hands every
    /// scalar over as text, and the seed travelled as "172"). Nested maps and lists are typed too.</summary>
    private static IReadOnlyDictionary<string, object?> Seeds(IReadOnlyDictionary<string, object?> raw) =>
        raw.Count == 0 ? raw : raw.ToDictionary(kv => kv.Key, kv => TypedScalar(kv.Value));

    internal static object? TypedScalar(object? value)
    {
        switch (value)
        {
            case string s:
                if (s is "true" or "True" or "TRUE") return true;
                if (s is "false" or "False" or "FALSE") return false;
                if (s is "~" or "null" or "Null" or "NULL") return null;
                if (System.Text.RegularExpressions.Regex.IsMatch(s, "^[-+]?[0-9]+$")
                    && long.TryParse(s, out var l))
                    return l is >= int.MinValue and <= int.MaxValue ? (int)l : l;
                if (System.Text.RegularExpressions.Regex.IsMatch(s, @"^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$")
                    && double.TryParse(s, System.Globalization.NumberStyles.Float,
                        System.Globalization.CultureInfo.InvariantCulture, out var d))
                    return d;
                return s;
            case IDictionary<object, object> map:
                return map.ToDictionary(kv => kv.Key.ToString()!, kv => TypedScalar(kv.Value));
            case IEnumerable<object> list:
                return list.Select(TypedScalar).ToList();
            default:
                return value;
        }
    }

    /// <summary>Routes are relative to the mount, so a leading or trailing slash carries no meaning.</summary>
    /// <summary>An address in its final form, as everything that reads it takes it: what comes after
    /// <c>?</c> is not touched, and no two slashes go together before it.</summary>
    internal static string? Final(string? address)
    {
        if (address is null) return null;
        var end = address.IndexOf('?');
        if (end < 0) end = address.Length;
        if (address.IndexOf("//", 0, end, StringComparison.Ordinal) < 0) return address;
        var path = new System.Text.StringBuilder(address.Length);
        for (var i = 0; i < end; i++)
            if (address[i] != '/' || i == 0 || address[i - 1] != '/') path.Append(address[i]);
        return path.Append(address, end, address.Length - end).ToString();
    }

    internal static string Normalize(string? route)
    {
        var r = route ?? "";
        var q = r.IndexOf('?');
        if (q >= 0) r = r[..q];
        r = r.Trim('/');
        return r is "_empty" or "_no_route" or "_no_home_route" ? "" : r;
    }
}
