using System.Diagnostics.CodeAnalysis;
using System.Text.RegularExpressions;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;
using YamlDotNet.Core;

namespace Mateu.Core;

/// <summary>The definition files that cannot be read. One may have been closing something — a route, a
/// field, an action — so what depends on it is refused until it is fixed, and the rest of the application
/// works. The log says the file and the line; the user, only that the page is not available (in
/// development mode, the file and the line too).</summary>
internal sealed partial class UnreadableFiles : ISpecsCache
{
    private readonly string _dir;
    private readonly RouteRegistry _routes;
    private readonly PartialRegistry _partials;

    public UnreadableFiles(string dir, RouteRegistry routes, PartialRegistry partials)
    {
        (_dir, _routes, _partials) = (dir, routes, partials);
        DevSpecs.Register(this);
    }

    /// <summary>What kind of file it is ("" for a page, null when nothing says) and what is wrong with it.</summary>
    private sealed record Found(string? Kind, string Problem);

    private static readonly Dictionary<string, string> Named = new()
    {
        ["routes"] = "Routes", ["actions"] = "Actions", ["components"] = "Components", ["sources"] = "Sources",
        ["offline"] = "Offline", ["types"] = "Types",
    };

    private volatile IReadOnlyDictionary<string, Found>? _found;

    /// <summary>Dev mode: a spec changed — the files are read again on next use.</summary>
    public void InvalidateSpecs()
    {
        _found = null;
        _fine.Clear();
    }

    /// <summary>The routes known to use nothing that cannot be known.</summary>
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, bool> _fine = new();

    [DoesNotReturn]
    public static void Refuse(string problem)
    {
        MateuLogging.For("Mateu.Yaml").LogError(
            "Refused request: a definition cannot be read: {Problem}. What depends on it is not served until it is fixed", problem);
        const string said = "This page is not available.";
        throw new UserFacingException("Not available", DevSpecs.Enabled ? $"{said} Development mode: {problem}" : said);
    }

    /// <summary>The view class a definition names, also when the rest of it cannot be read.</summary>
    public static string? ViewModelIn(string file)
    {
        try { return ViewModelLine().Match(File.ReadAllText(file)) is { Success: true } m ? m.Groups[1].Value : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>"file, line 3: what is wrong", for what reading or building <paramref name="name"/> threw.</summary>
    public static string Describe(string name, Exception e) => e switch
    {
        YamlException yaml when yaml.Start.Line > 0 => $"{name}, line {yaml.Start.Line}: {yaml.InnerException?.Message ?? yaml.Message}",
        UnauthorizedAccessException => $"{name}: the process may not read it",
        _ => $"{name}: {e.Message}",
    };

    private IReadOnlyDictionary<string, Found> Files()
    {
        if (_found is { } known) return known;
        var found = new Dictionary<string, Found>(StringComparer.Ordinal);
        var listed = new HashSet<string>(StringComparer.Ordinal);
        if (Directory.Exists(_dir))
            foreach (var file in Directory.EnumerateFiles(_dir, "*.*", SearchOption.AllDirectories)
                         .Where(f => f.EndsWith(".yaml", StringComparison.Ordinal) || f.EndsWith(".yml", StringComparison.Ordinal))
                         .Order(StringComparer.Ordinal))
            {
                string? text = null;
                try
                {
                    text = File.ReadAllText(file);
                    if (YamlComponentBuilder.Read(text) is IDictionary<object, object> root
                        && root.TryGetValue("type", out var type) && type is "UI" && root.TryGetValue("routes", out var named))
                        foreach (var one in named as IEnumerable<object> ?? [named])
                            if (one is not null) listed.Add(NameOf(Path.Combine(_dir, one.ToString()!)));
                }
                catch (Exception e)
                {
                    var kind = Named.GetValueOrDefault(Path.GetFileNameWithoutExtension(file))
                               ?? (text is null ? null : RoutesKey().IsMatch(text) ? "Routes"
                                   : TypeKey().Match(text) is { Success: true } m ? m.Groups[1].Value
                                   : PageKey().IsMatch(text) ? "" : null);
                    found[NameOf(file)] = new Found(kind, Describe(NameOf(file), e));
                }
            }
        foreach (var name in found.Keys.Where(listed.Contains).ToList()) found[name] = found[name] with { Kind = "Routes" };
        return _found = found;
    }

    private string NameOf(string file) => Path.GetRelativePath(_dir, file).Replace('\\', '/');

    public string? OfKind(params string[] kinds) => Files().Values.FirstOrDefault(f => kinds.Contains(f.Kind))?.Problem;

    /// <summary>Why the routes cannot be known: a file that declares them cannot be read, so nobody can say
    /// which it closed. One nothing is known of may be such a file, unless a route or a partial names it.</summary>
    public string? Routes()
    {
        if (OfKind("Routes", "UI") is { } problem) return problem;
        if (Files().Values.All(f => f.Kind is not null)) return null;
        var pages = _routes.Authored().Routes.Select(e => (e.Definition ?? "").Trim().TrimStart('/')).ToHashSet();
        return Files().FirstOrDefault(f => f.Value.Kind is null && !pages.Contains(f.Key)
                                           && !f.Key.StartsWith("partials/", StringComparison.Ordinal)).Value?.Problem;
    }

    /// <summary>Why what <paramref name="route"/> draws, or who may see it, cannot be known: its layout is
    /// named and missing, or cannot be read, or uses something that cannot be.</summary>
    public string? OfRoute(string? route)
    {
        var key = MateuRegistry.Normalize(route);
        if (_fine.ContainsKey(key)) return null;
        var problem = ProblemOf(route);
        if (problem is null && _fine.Count < YamlSpecLoader.MaxCachedRoutes) _fine[key] = true;
        return problem;
    }

    private string? ProblemOf(string? route)
    {
        if (RouteRegistry.HasUnsafeSegments(route)) return null;
        var entry = _routes.Match(route)?.Entry;
        var declared = (entry?.Definition ?? "").Trim();
        var name = declared.Length > 0 ? declared.TrimStart('/') : MateuRegistry.Normalize(route) + ".yaml";
        var file = Path.Combine(_dir, name);
        if (!File.Exists(file))
            return declared.Length > 0 ? $"{name}: it does not exist, and the route '{entry!.Route}' names it" : null;
        if (Files().TryGetValue(NameOf(file), out var own)) return own.Problem;
        var tree = YamlComponentBuilder.Deserialize(File.ReadAllText(file));
        if (OfKind("Actions") is { } actions && ActionRegistry.CatalogueIdsNamedBy(_partials.Compose(tree)).Count > 0) return actions;
        return In(tree, []) ?? (entry is { Data: not null } or { AppData: not null } ? OfKind("Sources") : null);
    }

    private string? In(object? node, IReadOnlyList<string> chain)
    {
        if (chain.Count > 20) return null;
        if (node is IDictionary<object, object> map)
        {
            var type = map.TryGetValue("type", out var t) ? t as string : null;
            var reference = map.TryGetValue("ref", out var r) ? r as string : null;
            string? why = null;
            if (type == "Partial" && !string.IsNullOrEmpty(reference))
            {
                var key = _partials.Key(reference);
                var file = Path.Combine(_dir, key);
                if (!File.Exists(file) && _partials.Resolve(reference).Count == 0 && _partials.FromClass(reference) is null)
                    return $"{PartialRegistry.CandidatePaths(reference)[0].Replace('\\', '/')}: it does not exist, and a definition names it";
                if (!chain.Contains(key) && File.Exists(file))
                    why = Files().TryGetValue(NameOf(file), out var own)
                        ? own.Problem
                        : In(YamlComponentBuilder.Deserialize(File.ReadAllText(file)), [.. chain, key]);
            }
            else if (type == "ComponentRef") why = OfKind("Components", "Sources", "Actions"); // it may draw any of them
            else if (type is null && !string.IsNullOrEmpty(reference)) why = OfKind("Sources");
            if (why is null && map.Any(e => e.Value is string && SourceKey().IsMatch(e.Key.ToString() ?? ""))) why = OfKind("Sources");
            return why ?? map.Values.Select(v => In(v, chain)).FirstOrDefault(w => w is not null);
        }
        return node is IEnumerable<object> list
            ? list.Select(v => In(v, chain)).FirstOrDefault(w => w is not null)
            : null;
    }

    /// <summary>However it is written; to take a page for a file of routes only refuses more.</summary>
    [GeneratedRegex(@"\broutes[""']?\s*:|\btype[""']?\s*:\s*(!\S*\s+)?[""']?(Routes|UI)\b")]
    private static partial Regex RoutesKey();

    [GeneratedRegex(@"\btype[""']?\s*:\s*(?:!\S*\s+)?[""']?(Actions|Sources|Components)\b")]
    private static partial Regex TypeKey();

    /// <summary>What says it is something else: a page, or another kind of file.</summary>
    [GeneratedRegex(@"\b(?:layout[""']?\s*:|type[""']?\s*:\s*(?:!\S*\s+)?[""']?[A-Z])")]
    private static partial Regex PageKey();

    [GeneratedRegex(@"\bviewModel[""']?\s*:\s*(?:!\S*\s+)?[""']?([\w.$+-]+)")]
    private static partial Regex ViewModelLine();

    [GeneratedRegex("(source|markRead)$", RegexOptions.IgnoreCase)]
    private static partial Regex SourceKey();
}
