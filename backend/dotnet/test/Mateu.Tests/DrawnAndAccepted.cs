using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Tests;

/// <summary>Every page any test draws, against <see cref="EditableNow"/>: a property that goes out with no input is
/// locked, and one that goes out with an input is not. So the next way to draw one without it is caught by whoever
/// draws it first.</summary>
internal static class DrawnAndAccepted
{
    [ModuleInitializer]
    internal static void Watch() => SyncHandler.Answered = Look;

    private static readonly JsonSerializerOptions Wire = new(JsonSerializerDefaults.Web);

    private static void Look(MateuRegistry registry, UIIncrementDto answer)
    {
        if (PageScope.Current is not { } current) return;
        var fields = new List<(string Type, JsonObject Field)>();
        Drawn(JsonSerializer.SerializeToNode(answer, Wire), "", fields);
        var wrong = new SortedSet<string>();
        foreach (var (name, field) in fields)
        {
            if (registry.TypeByName(name) is not { } type || EditableNow.ByCode(type)) continue;
            var key = (string)field["fieldId"]!;
            if (!current.Locks(type).TryGetValue(key, out var locked)) continue;
            // a step the user went past is drawn as a summary: they can go back and type
            if (!locked && typeof(Wizard).IsAssignableFrom(type)) continue;
            var given = current.Given.ContainsKey(key);
            var shown = Is(field, "readOnly") || Is(field, "propertyRow") || Is(field, "propertyCell")
                || EditableNow.Shown.Contains((string?)field["stereotype"]);
            if (shown == (locked || given)) continue;
            // the object there may be of a class of its own, that a file locks: the binder asks that one
            if (shown && Declared(type, key) is { DeclaringType: { } holder } inner && key.Contains('-')
                && holder.Assembly.GetTypes().Any(t => t.IsSubclassOf(holder) && t.GetProperty(inner.Name) is { } own && !ActionGuard.MayWrite(own))) continue;
            // one disabled or hidden goes out as an input, with a rule that shuts it; what a page gives its list, or
            // the caller may not see, is not theirs whatever is drawn
            if (!shown && (given || EditableNow.Unseen(type).Contains(key) || current.LockedElsewhere.Contains(key.Split('-')[0])
                || Declared(type, key) is { } p && (p.Find<DisabledAttribute>() is not null || p.Find<DisabledUnlessAttribute>() is not null || p.Find<HiddenAttribute>() is not null))) continue;
            wrong.Add($"{name}.{key} is {(shown ? "not " : "")}locked");
        }
        if (wrong.Count > 0) throw new InvalidOperationException("what is drawn and what is accepted differ (EditableNow): " + string.Join(", ", wrong));
    }

    private static bool Is(JsonObject field, string flag) => field[flag] is JsonValue value && value.TryGetValue<bool>(out var on) && on;

    private static PropertyInfo? Declared(Type type, string key)
    {
        PropertyInfo? found = null;
        foreach (var step in key.Split('-'))
        {
            found = type.GetProperties().FirstOrDefault(p => char.ToLowerInvariant(p.Name[0]) + p.Name[1..] == step);
            if (found is null) return null;
            type = found.PropertyType;
        }
        return found;
    }

    private static void Drawn(JsonNode? node, string type, List<(string, JsonObject)> fields)
    {
        switch (node)
        {
            case JsonArray items:
                foreach (var item in items) Drawn(item, type, fields);
                break;
            case JsonObject at:
                if ((string?)(at["type"] as JsonValue)?.ToString() == "ServerSide" && at["serverSideType"] is JsonValue named) type = named.ToString();
                if ((at["type"] as JsonValue)?.ToString() == "FormField" && at["fieldId"] is JsonValue) fields.Add((type, at));
                foreach (var (_, value) in at) Drawn(value, type, fields);
                break;
        }
    }
}
