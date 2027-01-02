using System.Reflection;
using System.Text.Json;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Where the rows of an editable grid field are edited: in the row itself or in a form of
/// their own. The ONE place that decides it, for the mapping, the "+" action and the save (Java's
/// RowEditing, the same rule).
///
/// What the app declares wins: [InlineEditing] is the row, [DetailForm] the form. With no declaration
/// the row is edited in place when it is small — at most <see cref="MaxColumns"/> fields to fill in,
/// each a plain text, number, yes/no, date or choice — and everything the row holds is in its cells:
/// a field the grid does not show, one whose editing depends on the caller or on the other values, or
/// a row with buttons or suppliers of its own needs the form.</summary>
internal static class RowEditing
{
    /// <summary>How many fields a row edited in place may have. More than five inputs side by side
    /// leave each one narrower than what is typed in it on a form's usual width (about 60rem).</summary>
    internal const int MaxColumns = 5;

    /// <summary>The field attribute the cells' constraints travel in: {fieldId, condition, message}
    /// entries whose conditions read the ROW as <c>state</c>.</summary>
    internal const string ValidationsAttribute = "rowValidations";

    /// <summary>The values a row added by "+" came with, kept in the row itself; only those rows have it.</summary>
    private const string InitialValues = "_initial";

    internal static bool InPlace(PropertyInfo p)
    {
        if (ReflectionMapper.GridRowType(p) is not { } rowType) return false;
        if (p.Find<InlineEditingAttribute>() is not null) return true;
        // a click on the row already does something else
        if (p.Find<DetailFormAttribute>() is not null || p.Find<OnRowSelectedAttribute>() is not null) return false;
        return IsSmall(rowType);
    }

    internal static bool IsSmall(Type rowType)
    {
        if (rowType.IsAbstract || rowType.Namespace is "System" || HasBehaviour(rowType)
            || rowType.Find<ReadOnlyAttribute>() is not null || rowType.Find<PlainTextAttribute>() is not null)
            return false;
        var toFillIn = 0;
        foreach (var p in ReflectionMapper.EditableProperties(rowType))
        {
            var hidden = p.Find<HiddenAttribute>();
            if (hidden is not null && string.IsNullOrEmpty(hidden.Value) || RowButtons.Is(p)) continue;
            if (hidden is not null || NeedsForm(p)) return false;
            if (p.Find<ReadOnlyAttribute>() is not null) continue;
            if (!IsPlainInput(p)) return false;
            toFillIn++;
        }
        return toFillIn is > 0 and <= MaxColumns;
    }

    private static bool NeedsForm(PropertyInfo p) =>
        p.Find<HiddenInListAttribute>() is not null
        || p.Find<HiddenInCreateAttribute>() is not null
        || p.Find<HiddenInEditorAttribute>() is not null
        || p.Find<DetailsAttribute>() is not null
        || p.Find<EditableOnlyWhenCreatingAttribute>() is not null
        || p.Find<GeneratedValueAttribute>() is not null
        || p.Find<DisabledAttribute>() is { Value.Length: 0 }
        || p.Find<DisabledUnlessAttribute>() is not null
        || p.Find<ReadOnlyUnlessAttribute>() is not null
        || p.Find<EyesOnlyAttribute>() is not null;

    /// <summary>A field a cell edits as well as a form would: no widget of its own (a text area, a lookup…).</summary>
    private static bool IsPlainInput(PropertyInfo p)
    {
        var type = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
        var stereotype = ReflectionMapper.EffectiveStereotype(p);
        if (type.IsEnum) return stereotype is "select" or "radio" or "combobox" or "regular";
        return stereotype is "regular" or "money"
               && (type == typeof(string) || type == typeof(bool) || type == typeof(DateOnly)
                   || ReflectionMapper.IsNumeric(type));
    }

    private static bool HasBehaviour(Type rowType) =>
        rowType.GetInterfaces().Any(i => i.Namespace == typeof(InlineEditingAttribute).Namespace)
        || rowType.GetMethods(BindingFlags.Public | BindingFlags.Instance)
            .Any(m => m.Find<ButtonAttribute>() is not null || m.Find<ToolbarAttribute>() is not null);

    /// <summary><paramref name="state"/> without the rows the user added to a grid of
    /// <paramref name="viewType"/> edited in place and left as they came: "+" is not a promise to
    /// fill a row in. Rows that were already there are never touched, however empty.</summary>
    internal static IDictionary<string, object?> WithoutBlankRows(Type viewType, IDictionary<string, object?> state)
    {
        if (!state.Values.Any(HasBlankRow)) return state;
        var kept = new Dictionary<string, object?>(state);
        foreach (var p in ReflectionMapper.EditableProperties(viewType))
        {
            var key = Naming.CamelCase(p.Name);
            if (state.TryGetValue(key, out var raw) && HasBlankRow(raw) && InPlace(p))
                kept[key] = JsonSerializer.SerializeToElement(
                    ((JsonElement)raw!).EnumerateArray().Where(r => !IsBlankRow(r)));
        }
        return kept;
    }

    private static bool HasBlankRow(object? value) =>
        value is JsonElement { ValueKind: JsonValueKind.Array } rows && rows.EnumerateArray().Any(IsBlankRow);

    /// <summary>A fresh row as the one "+" appends: with an id of its own and the defaults its type
    /// gave it (<c>_initial</c>), which mark it as added and tell one nobody filled in.</summary>
    internal static Dictionary<string, object?> NewRow(Dictionary<string, object?> row)
    {
        var fresh = JsonSerializer.SerializeToElement(row);
        return new Dictionary<string, object?>(row)
        {
            ["_rowNumber"] = Guid.NewGuid().ToString(),
            [InitialValues] = fresh.EnumerateObject()
                .Where(v => !v.Name.StartsWith('_') && !IsBlank(v.Value))
                .ToDictionary(v => v.Name, v => (object?)v.Value),
        };
    }

    /// <summary>Whether <paramref name="row"/> is one the user added in which nothing was filled in:
    /// every value blank, zero, false or the one the row came with.</summary>
    internal static bool IsBlankRow(JsonElement row) =>
        row.ValueKind == JsonValueKind.Object
        && row.TryGetProperty(InitialValues, out var initial) && initial.ValueKind == JsonValueKind.Object
        && row.EnumerateObject().Where(v => !v.Name.StartsWith('_'))
            .All(v => IsBlank(v.Value)
                      || (initial.TryGetProperty(v.Name, out var came) && came.ToString() == v.Value.ToString()));

    private static bool IsBlank(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.Null or JsonValueKind.Undefined or JsonValueKind.False => true,
        JsonValueKind.String => string.IsNullOrWhiteSpace(value.GetString()),
        JsonValueKind.Number => value.TryGetDouble(out var n) && n == 0,
        JsonValueKind.Array => value.GetArrayLength() == 0,
        JsonValueKind.Object => !value.EnumerateObject().Any(),
        _ => false,
    };
}
