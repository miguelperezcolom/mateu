namespace Mateu.Core;

/// <summary>
/// Tabs that are URLs (<c>[Tab(Key)]</c>), at any depth: the keys are a SUFFIX of the record level,
/// outermost first — <c>/hotels/42/conditions/prices</c> opens <c>conditions</c> in the outer strip
/// and <c>prices</c> in the strip that tab holds. A strip knows its own keys and the keys of the tabs
/// holding it (its ancestors). Java's <c>TabPaths</c>; the rule is pinned by
/// <c>conformance/client/tab-paths.json</c>, which every renderer runs too.
/// </summary>
internal static class TabPaths
{
    /// <summary>The keys of the tabs holding the form being mapped, outermost first. AsyncLocal
    /// because the mapper is shared across requests; set and restored by <see cref="Within{T}"/>.</summary>
    private static readonly AsyncLocal<IReadOnlyList<string>?> EnclosingLocal = new();

    /// <summary>The keys of the tabs holding the form being mapped (outermost first).</summary>
    public static IReadOnlyList<string> Enclosing => EnclosingLocal.Value ?? [];

    /// <summary>The index of the strip's tab the path names — the key ending the LAST occurrence of
    /// <paramref name="ancestors"/> + key among the path's segments — or -1.</summary>
    public static int SelectedIndex(string? path, IReadOnlyList<string?> ancestors, IReadOnlyList<string?> keys)
    {
        var segments = SegmentsOf(path);
        var outer = ancestors.Where(k => !string.IsNullOrEmpty(k)).Select(k => k!).ToList();
        for (var i = segments.Count - 1; i >= 0; i--)
        {
            var index = IndexOf(keys, segments[i]);
            if (index >= 0 && PrecededBy(segments, i, outer)) return index;
        }
        return -1;
    }

    /// <summary>Runs <paramref name="body"/> with <paramref name="key"/> added to the enclosing tab
    /// keys (a blank key adds none).</summary>
    public static T Within<T>(string? key, Func<T> body)
    {
        if (string.IsNullOrWhiteSpace(key)) return body();
        var previous = EnclosingLocal.Value;
        EnclosingLocal.Value = [.. Enclosing, key];
        try { return body(); }
        finally { EnclosingLocal.Value = previous; }
    }

    private static int IndexOf(IReadOnlyList<string?> keys, string segment)
    {
        for (var i = 0; i < keys.Count; i++)
            if (!string.IsNullOrEmpty(keys[i]) && keys[i] == segment) return i;
        return -1;
    }

    private static bool PrecededBy(List<string> segments, int at, List<string> ancestors)
    {
        if (at - ancestors.Count < 0) return false;
        for (var i = 0; i < ancestors.Count; i++)
            if (segments[at - ancestors.Count + i] != ancestors[i]) return false;
        return true;
    }

    private static List<string> SegmentsOf(string? path)
    {
        if (path is null) return [];
        var clean = path.Split('?')[0].Split('#')[0];
        return clean.Split('/').Where(s => s.Length > 0).ToList();
    }
}
