using System.Text.Json;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Saved listing views kept on the server (mirrors Java's
/// io.mateu.core.infra.savedviews.SavedViews): the checks every request passes before the store is
/// called — the browser decides nothing. EXPERIMENTAL.</summary>
public static class SavedViews
{
    public const string ActionPrefix = "_saved-views-";
    public const int MaxViewsPerListing = 50;
    public const int MaxNameLength = 100;
    public const int MaxScopeLength = 512;
    public const int MaxValues = 100;
    public const int MaxKeyLength = 200;
    public const int MaxTextLength = 2000;
    public const int MaxListSize = 200;

    /// <summary>The process-wide default store (the app's ISavedViewStore service replaces it).</summary>
    public static readonly InMemorySavedViewStore DefaultStore = new();

    private static UserFacingException CannotSave() => new("That view cannot be saved.");

    internal static string ScopeOf(object? raw) =>
        Plain(raw) is string scope && !string.IsNullOrWhiteSpace(scope) && scope.Length <= MaxScopeLength
            ? scope
            : throw new UserFacingException("Which listing?");

    internal static string NameOf(object? raw)
    {
        var name = (Plain(raw) as string ?? "").Trim();
        if (name.Length == 0) throw new UserFacingException("Give the view a name.");
        if (name.Length > MaxNameLength || name.Any(char.IsControl)) throw new UserFacingException("That name is too long.");
        return name;
    }

    internal static Dictionary<string, object?> ValuesOf(object? raw)
    {
        if (Plain(raw) is not Dictionary<string, object?> map || map.Count > MaxValues) throw CannotSave();
        var values = new Dictionary<string, object?>();
        foreach (var (key, value) in map)
        {
            if (string.IsNullOrWhiteSpace(key) || key.Length > MaxKeyLength) throw CannotSave();
            var kept = ScalarOrList(value, nested: false);
            if (kept is not null) values[key] = kept;
        }
        if (values.Count == 0) throw new UserFacingException("Apply some filters first.");
        return values;
    }

    private static object? ScalarOrList(object? value, bool nested)
    {
        switch (value)
        {
            case null: return null;
            case string text:
                if (text.Length > MaxTextLength) throw CannotSave();
                return text.Length == 0 ? null : text;
            case bool or long or double: return value;
            case List<object?> list:
                if (nested || list.Count > MaxListSize) throw CannotSave();
                var items = list.Select(i => ScalarOrList(i, nested: true)).Where(i => i is not null).ToList();
                return items.Count == 0 ? null : items;
            default: throw CannotSave();
        }
    }

    /// <summary>The views as the browser reads them: <c>[{name, values, isDefault}]</c>.</summary>
    internal static List<Dictionary<string, object?>> ToWire(IEnumerable<SavedListingView> views) =>
        views.Where(v => v is not null).Select(v => new Dictionary<string, object?>
        {
            ["name"] = v.Name,
            ["values"] = v.Values,
            ["isDefault"] = v.Preferred,
        }).ToList();

    /// <summary>A request value as plain CLR values: strings, longs/doubles, bools, lists, maps.</summary>
    internal static object? Plain(object? raw) => raw switch
    {
        JsonElement el => PlainOf(el),
        IDictionary<string, object?> map => map.ToDictionary(kv => kv.Key, kv => Plain(kv.Value)),
        string s => s,
        int i => (long)i,
        System.Collections.IEnumerable list => list.Cast<object?>().Select(Plain).ToList(),
        _ => raw,
    };

    private static object? PlainOf(JsonElement el) => el.ValueKind switch
    {
        JsonValueKind.String => el.GetString(),
        JsonValueKind.Number => el.TryGetInt64(out var l) ? (object)l : el.GetDouble(),
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        JsonValueKind.Array => el.EnumerateArray().Select(PlainOf).ToList(),
        JsonValueKind.Object => el.EnumerateObject().ToDictionary(p => p.Name, p => PlainOf(p.Value)),
        _ => null,
    };
}

/// <summary>Mateu's default <see cref="ISavedViewStore"/>: in memory, per process, LOST ON RESTART,
/// bounded — 10 000 owners, 500 views per owner (a save beyond a bound is refused, nothing is
/// evicted). (Mirrors Java's InMemorySavedViewStore.) EXPERIMENTAL.</summary>
public sealed class InMemorySavedViewStore : ISavedViewStore
{
    internal const int MaxOwners = 10_000;
    internal const int MaxViewsPerOwner = 500;

    private readonly Dictionary<string, Dictionary<string, List<SavedListingView>>> views = new();

    public IReadOnlyList<SavedListingView> List(string owner, string scope)
    {
        lock (views)
            return views.TryGetValue(owner, out var byScope) && byScope.TryGetValue(scope, out var list)
                ? list.ToList()
                : [];
    }

    public void Save(string owner, string scope, SavedListingView view)
    {
        lock (views)
        {
            if (!views.TryGetValue(owner, out var byScope))
            {
                if (views.Count >= MaxOwners) throw new UserFacingException("Saved views are full on this server. Try again later.");
                views[owner] = byScope = new();
            }
            if (!byScope.TryGetValue(scope, out var list)) byScope[scope] = list = new();
            var at = list.FindIndex(v => v.Name == view.Name);
            if (at < 0 && byScope.Values.Sum(l => l.Count) >= MaxViewsPerOwner)
                throw new UserFacingException("You have too many saved views. Delete some first.");
            if (view.Preferred)
                for (var i = 0; i < list.Count; i++) list[i] = list[i] with { Preferred = false };
            if (at < 0) list.Add(view); else list[at] = view;
        }
    }

    public void Delete(string owner, string scope, string name)
    {
        lock (views)
        {
            if (!views.TryGetValue(owner, out var byScope) || !byScope.TryGetValue(scope, out var list)) return;
            list.RemoveAll(v => v.Name == name);
            if (list.Count == 0) byScope.Remove(scope);
            if (byScope.Count == 0) views.Remove(owner);
        }
    }

    public void SetPreferred(string owner, string scope, string? name)
    {
        lock (views)
        {
            if (!views.TryGetValue(owner, out var byScope) || !byScope.TryGetValue(scope, out var list)) return;
            for (var i = 0; i < list.Count; i++) list[i] = list[i] with { Preferred = list[i].Name == name };
        }
    }
}
