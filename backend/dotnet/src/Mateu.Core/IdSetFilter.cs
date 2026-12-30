using System.Reflection;
using System.Text.Json;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>The reserved id-set filter (<c>?ids=A,B</c>), on every listing without the app declaring it
/// (Java's IdSetFilter). It travels in the listing's state under <c>ids</c>, as comma-joined text or a
/// list.</summary>
internal static class IdSetFilter
{
    public const string Key = "ids";

    /// <summary>The ids asked for: trimmed, blanks and duplicates dropped, order kept.</summary>
    public static IReadOnlyList<string> Of(IReadOnlyDictionary<string, object?>? state)
    {
        var raw = state is null ? null : state.GetValueOrDefault(Key);
        IEnumerable<object?> items = raw switch
        {
            null => [],
            JsonElement { ValueKind: JsonValueKind.Array } array => array.EnumerateArray().Select(e => (object?)e.ToString()).ToList(),
            JsonElement { ValueKind: JsonValueKind.Null or JsonValueKind.Undefined } => [],
            string text => text.Split(','),
            JsonElement element => element.ToString().Split(','),
            System.Collections.IEnumerable many => many.Cast<object?>(),
            _ => raw.ToString()!.Split(','),
        };
        return items.Select(i => i?.ToString()?.Trim() ?? "").Where(i => i.Length > 0).Distinct().ToList();
    }

    /// <summary>Only the rows whose id is one of <paramref name="ids"/>. A row whose id cannot be read is
    /// kept: dropping it because we could not tell what it is would be a wrong answer.</summary>
    public static List<T> Narrow<T>(List<T> rows, IReadOnlyList<string> ids) where T : notnull
    {
        if (ids.Count == 0 || rows.Count == 0) return rows;
        var wanted = ids.ToHashSet();
        return rows.Where(row => IdOf(row) is not { } id || wanted.Contains(id)).ToList();
    }

    /// <summary>The [Id] property, else Id, else the first one.</summary>
    private static string? IdOf(object row) =>
        (EntityIds.PropertyOf(row.GetType())
         ?? row.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance).FirstOrDefault())
        ?.GetValue(row)?.ToString();
}
