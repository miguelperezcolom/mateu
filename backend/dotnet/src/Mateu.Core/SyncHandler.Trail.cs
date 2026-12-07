using System.Reflection;
using System.Text.RegularExpressions;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// The TRAIL (navigation in depth, phase 2): one {route, label, kind} entry per level of the request
// route's chain, carried in each view fragment's data under `_trail` next to the route scope.
// Mirrors Java's RouteTrail, byte for byte on the wire.
internal sealed partial class SyncHandler
{
    /// <summary>The reserved data key the trail travels under (Java's RouteTrail.KEY).</summary>
    internal const string TrailKey = "_trail";

    private static readonly Regex RoutePlaceholder =
        new(@"\$\{\s*route\.([A-Za-z_$][A-Za-z0-9_$]*)\s*}", RegexOptions.Compiled);

    /// <summary>The trail of <paramref name="route"/>: chain of two levels or more, answered exactly by
    /// its leaf, not under an [App(BackLink = Parent)] ancestor; the mount root is no level. Empty
    /// otherwise (Java's RouteTrail.of).</summary>
    internal List<Dictionary<string, object?>> TrailOf(string? route)
    {
        if (route is null) return [];
        var chain = RoutedTabs.ChainLinks(_routes, route);
        if (chain.Count < 2) return [];
        var requested = "/" + RouteRegistry.Normalize(route.Split('?', '#')[0]);
        if (requested != chain[^1].Path) return [];
        if (InsideBackLinkApp(route)) return [];
        var trail = new List<Dictionary<string, object?>>();
        var parameters = new Dictionary<string, object?>();
        foreach (var (entry, path) in chain)
        {
            if (_routes.Match(path) is { } match)
                foreach (var (k, v) in match.PathParams) parameters[k] = v;
            if (RouteRegistry.Normalize(entry.Route).Length == 0) continue; // the mount root is the app
            var kind = LevelKindOf(entry);
            var label = TrailLabel(TrailTitleOf(entry), parameters);
            if (label is null && kind == RouteEntry.KindCollection) label = SegmentLabel(entry.Route);
            var item = new Dictionary<string, object?> { ["route"] = path };
            if (label is not null) item["label"] = label;
            item["kind"] = kind;
            trail.Add(item);
        }
        if (trail.Count < 2) return [];
        if (TrailSiblings.Value is { } siblings)
        {
            var last = trail[^1];
            var path = (string)last["route"]!;
            var list = new List<Dictionary<string, object?>>();
            foreach (var option in siblings.Options)
            {
                if (option?.Value is null) continue;
                list.Add(new Dictionary<string, object?>
                {
                    ["route"] = path + "?" + Uri.EscapeDataString(siblings.Parameter) + "=" + Uri.EscapeDataString(option.Value),
                    ["label"] = option.Label ?? option.Value,
                });
            }
            if (list.Count > 0) last["siblings"] = list;
        }
        return trail;
    }

    /// <summary>The route's declared kind, else its view model's [Level], else inferred.</summary>
    private string LevelKindOf(RouteEntry entry)
    {
        if (!string.IsNullOrWhiteSpace(entry.Kind)) return entry.LevelKindOrInferred();
        try
        {
            if (!string.IsNullOrWhiteSpace(entry.ViewModel)
                && registry.TypeByName(entry.ViewModel)?.GetCustomAttribute<LevelAttribute>() is { } level)
                return level.Value == LevelKind.Record ? RouteEntry.KindRecord : RouteEntry.KindCollection;
        }
        catch (Exception)
        {
            // not a class we can read: inferred
        }
        return entry.LevelKindOrInferred();
    }

    /// <summary>The route's title, else its layout's title, else its view model's static [Title].</summary>
    private string? TrailTitleOf(RouteEntry entry)
    {
        if (!string.IsNullOrWhiteSpace(entry.Title)) return entry.Title;
        if (_yaml.DefinitionTitleOf(entry.Definition) is { } definitionTitle) return definitionTitle;
        try
        {
            var type = string.IsNullOrWhiteSpace(entry.ViewModel) ? null : registry.TypeByName(entry.ViewModel);
            // the port idiom: an app's title is its [App("…")] (Java's @Title on the app class)
            var title = type?.GetCustomAttributes(typeof(TitleAttribute), false)
                .OfType<TitleAttribute>().FirstOrDefault()?.Value
                ?? type?.GetCustomAttribute<AppAttribute>()?.Title;
            return string.IsNullOrWhiteSpace(title) ? null : title;
        }
        catch (Exception)
        {
            return null;
        }
    }

    /// <summary><paramref name="template"/> with its <c>${route.x}</c> filled; null when there is none,
    /// a placeholder reads another scope or a value is missing (Java's RouteTrail.labelOf).</summary>
    internal static string? TrailLabel(string? template, IReadOnlyDictionary<string, object?> parameters)
    {
        if (string.IsNullOrWhiteSpace(template)) return null;
        var missing = false;
        var filled = RoutePlaceholder.Replace(template, m =>
        {
            if (!parameters.TryGetValue(m.Groups[1].Value, out var value) || value is null)
            {
                missing = true;
                return "";
            }
            return Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture) ?? "";
        });
        if (missing) return null;
        var label = filled.Trim();
        return label.Length == 0 || label.Contains("${", StringComparison.Ordinal) ? null : label;
    }

    /// <summary>A collection named by its last segment: <c>sales-orders</c> → Sales orders (Java's
    /// RouteTrail.segmentLabel).</summary>
    internal static string? SegmentLabel(string route)
    {
        var trimmed = RouteRegistry.Normalize(route);
        var last = trimmed.Contains('/') ? trimmed[(trimmed.LastIndexOf('/') + 1)..] : trimmed;
        if (last.Length == 0 || last.StartsWith(':')) return null;
        return Naming.HumanizeConstant(last.Replace('-', ' ').Replace('_', ' '));
    }
}
