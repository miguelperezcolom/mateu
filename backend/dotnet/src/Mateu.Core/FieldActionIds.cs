using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>The <see cref="FieldActionAttribute"/>s of a property and the action ids they dispatch
/// (Java's FieldActionsReader): <c>fieldaction-&lt;field&gt;-&lt;method&gt;</c>, both camelCase.</summary>
internal static class FieldActionIds
{
    internal const string Prefix = "fieldaction-";

    /// <summary>The property's declarations: its own (repeatable) or a composed attribute's.</summary>
    internal static IReadOnlyList<FieldActionAttribute> Of(PropertyInfo p) => p.FindAll<FieldActionAttribute>();

    /// <summary>The id a property's action answers to, on the class declaring the property.</summary>
    internal static string IdOf(PropertyInfo p, FieldActionAttribute action) =>
        Prefix + Naming.CamelCase(p.Name) + "-" + Naming.CamelCase(action.Method);

    /// <summary>The buttons drawn with the field, or null when it has none. Inside a nested form the
    /// id runs through the holding view's nested-form rail (<c>nested-form-action-&lt;prefix&gt;…</c>).</summary>
    internal static List<FieldActionDto>? ButtonsOf(PropertyInfo p, string prefix, Func<string, string> translate)
    {
        var declared = Of(p);
        if (declared.Count == 0) return null;
        var nesting = string.IsNullOrEmpty(prefix) ? "" : ReflectionMapper.NestedFormActionPrefix + prefix;
        return declared.Select(a => new FieldActionDto(
                nesting + IdOf(p, a),
                string.IsNullOrEmpty(a.Label) ? translate(Naming.HumanizeConstant(a.Method)) : translate(a.Label))
            {
                Icon = string.IsNullOrEmpty(a.Icon) ? null : a.Icon,
            })
            .ToList();
    }

    /// <summary>The method name a <c>fieldaction-…</c> id names on <paramref name="type"/>, checking
    /// the field is one the caller sees; null when no declared field action has that id (a crafted
    /// id).</summary>
    internal static (PropertyInfo Property, FieldActionAttribute Action)? Resolve(Type type, string actionId)
    {
        foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            foreach (var a in Of(p))
                if (IdOf(p, a) == actionId) return (p, a);
        return null;
    }

    /// <summary>The event a field action's method is told, from the request's <c>_fieldId</c>,
    /// <c>_value</c>, <c>_language</c> and origin (Java's RunMethodActionRunner.fieldActionEvent).</summary>
    internal static FieldActionEvent EventOf(RunActionRqDto rq)
    {
        rq.Parameters.TryGetValue("_fieldId", out var fieldId);
        rq.Parameters.TryGetValue("_value", out var value);
        rq.Parameters.TryGetValue("_language", out var language);
        return new FieldActionEvent(AsString(fieldId), Plain(value), AsString(language),
            rq.Origin ?? new ActionOriginDto());
    }

    private static string? AsString(object? raw) => raw switch
    {
        string s => s,
        System.Text.Json.JsonElement { ValueKind: System.Text.Json.JsonValueKind.String } el => el.GetString(),
        _ => null,
    };

    /// <summary>A wire value as a plain .NET value: string, long/double, bool, null, a list or a map.</summary>
    private static object? Plain(object? raw) => raw is System.Text.Json.JsonElement el ? PlainOf(el) : raw;

    private static object? PlainOf(System.Text.Json.JsonElement el) => el.ValueKind switch
    {
        System.Text.Json.JsonValueKind.String => el.GetString(),
        System.Text.Json.JsonValueKind.Number => el.TryGetInt64(out var l) ? (object)l : el.GetDouble(),
        System.Text.Json.JsonValueKind.True => true,
        System.Text.Json.JsonValueKind.False => false,
        System.Text.Json.JsonValueKind.Array => el.EnumerateArray().Select(PlainOf).ToList(),
        System.Text.Json.JsonValueKind.Object => el.EnumerateObject().ToDictionary(x => x.Name, x => PlainOf(x.Value)),
        _ => null,
    };
}
