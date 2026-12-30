using System.Collections;
using System.Reflection;
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

/// <summary>The glue between a [Searchable] field and the <see cref="ISelector{TRow}"/> it opens (Java's
/// SearchableSelection): what the selector answers when a row is picked or, for a multi-valued field (a list,
/// set or array of ids), when rows are added.
///
/// <para>The modal carries, in the selector's component state, whether the field is multi-valued, the ids it
/// held when it opened and their labels. On a pick the selector answers the merged value — current ids first,
/// the new ones appended, duplicates dropped — so the renderer just sets it.</para></summary>
internal static class SearchableSelection
{
    public const string Field = "_searchableField";
    public const string Multi = "_searchableMulti";
    public const string Values = "_searchableValues";
    public const string Labels = "_searchableLabels";
    public const string AddSelected = "action-on-row-select-selected";

    public static bool IsMultiValued(Type type) => type != typeof(string) && typeof(IEnumerable).IsAssignableFrom(type);

    public static bool IsMultiValued(PropertyInfo p) =>
        p.Find<SearchableAttribute>() is not null && IsMultiValued(p.PropertyType);

    /// <summary>{id → label} in the order of the ids, from the first supplier that knows one; else the id.</summary>
    public static Dictionary<string, string> LabelsOf(string fieldId, IEnumerable<object> ids, params object?[] suppliers)
    {
        var labels = new Dictionary<string, string>();
        foreach (var id in ids)
            labels[Text(id)] = suppliers.OfType<ILookupLabelSupplier>()
                .Select(s => Said(s, fieldId, id is JsonElement ? Text(id) : id)).FirstOrDefault(l => l is not null) ?? Text(id);
        return labels;
    }

    /// <summary>The supplier's label; none when it fails: an id nobody can name (a deleted record) shows as itself.</summary>
    private static string? Said(ILookupLabelSupplier supplier, string fieldId, object id)
    {
        try { return supplier.Label(fieldId, id); }
        catch (Exception e)
        {
            MateuLogging.For("Mateu.Searchable").LogDebug("No label for an id of field {Field} ({Error})", fieldId, e.GetType().Name);
            return null;
        }
    }

    private static string Text(object? value) => value switch
    {
        JsonElement { ValueKind: JsonValueKind.String } e => e.GetString()!,
        IFormattable f => f.ToString(null, System.Globalization.CultureInfo.InvariantCulture),
        _ => value?.ToString() ?? "",
    };

    private static UICommandDto Event(string target, string name, object? detail = null) =>
        new(target, "DispatchEvent", new CustomEventDto(name, detail));

    private static UICommandDto DataChanged(string target, string key, object? value) =>
        Event(target, "data-changed", new Dictionary<string, object?> { ["key"] = key, ["value"] = value });

    /// <summary>Sets the field's value and its label(s), and closes the modal. A single-valued field takes the
    /// first pick.</summary>
    public static IReadOnlyList<UICommandDto> Commands(string target, IEnumerable<SelectedItem?> items, IDictionary<string, object?> state)
    {
        object? Get(string key) => state.TryGetValue(key, out var v) ? v : null;
        var picked = items.OfType<SelectedItem>().ToList();
        var fieldId = new[] { Field, "_fieldId", "fieldId" }.Select(k => Text(Get(k))).FirstOrDefault(v => v.Length > 0);
        var close = Event(target, "close-modal-requested");
        if (fieldId is null) return [close]; // nothing to write the pick to

        if (Text(Get(Multi)).Equals("true", StringComparison.OrdinalIgnoreCase))
        {
            var values = new List<object>();
            var seen = new HashSet<string>();
            var held = Get(Values) is JsonElement { ValueKind: JsonValueKind.Array } h
                ? h.EnumerateArray().Where(e => e.ValueKind != JsonValueKind.Null).Select(e => (object)e) : [];
            foreach (var value in held.Concat(picked.Select(i => (object?)i.Id).OfType<object>()))
                if (seen.Add(Text(value))) values.Add(value);

            var known = Get(Labels) is JsonElement { ValueKind: JsonValueKind.Object } l
                ? l.EnumerateObject().ToDictionary(x => x.Name, x => Text(x.Value))
                : [];
            foreach (var item in picked.Where(i => (object?)i.Id is not null))
                known[Text(item.Id)] = item.Label ?? Text(item.Id);
            var ordered = values.ToDictionary(Text, v => known.GetValueOrDefault(Text(v)) ?? Text(v));
            return
            [
                Event(target, "value-changed", new Dictionary<string, object?> { ["fieldId"] = fieldId, ["value"] = values }),
                DataChanged(target, fieldId + "-labels", ordered),
                DataChanged(target, fieldId + "-label", string.Join(", ", ordered.Values)),
                close,
            ];
        }

        if (picked.Count == 0) return [];
        return
        [
            Event(target, "value-changed", new Dictionary<string, object?> { ["fieldId"] = fieldId, ["value"] = picked[0].Id }),
            DataChanged(target, fieldId + "-label", picked[0].Label),
            close,
        ];
    }
}
