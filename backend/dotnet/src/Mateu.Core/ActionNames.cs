using System.Collections;
using System.Collections.Concurrent;
using System.Reflection;
using Mateu.Dtos;

namespace Mateu.Core;

/// <summary>A component's action id may be written as the method's own name (<c>PickLine</c>, or
/// <c>nameof(PickLine)</c>): the wire has it in camelCase (<c>pickLine</c>), which is what the browser sends back.
/// Only for methods the camelCase id already reaches: nothing else becomes callable.</summary>
internal static class ActionNames
{
    private static readonly ConcurrentDictionary<Type, Dictionary<string, string>> Aliases = new();

    /// <summary>Own name to wire id, for the methods of a class the two differ for.</summary>
    private static Dictionary<string, string> Of(Type type) => Aliases.GetOrAdd(type, t => t
        .GetMethods(BindingFlags.Public | BindingFlags.Instance)
        .Where(m => !m.IsSpecialName && m.Name.Length > 0 && char.IsUpper(m.Name[0])
                    && ActionGuard.HandlesTreeAction(t, Naming.CamelCase(m.Name)))
        .Select(m => m.Name).Distinct()
        .ToDictionary(name => name, Naming.CamelCase, StringComparer.Ordinal));

    /// <summary><paramref name="actionId"/> as the wire has it; of <c>action-on-view-OpenFigure</c> only the last
    /// part is a name.</summary>
    internal static string Named(Type type, string actionId)
    {
        var at = actionId.LastIndexOf('-') + 1;
        return Of(type).TryGetValue(actionId[at..], out var wire) ? actionId[..at] + wire : actionId;
    }

    /// <summary>Renames the action ids of an answer. <paramref name="view"/>: the class of the request's view; a
    /// server side component inside the answer says its own.</summary>
    internal static UIIncrementDto In(UIIncrementDto answer, Type? view, Func<string, Type?> typeNamed)
    {
        foreach (var fragment in answer.Fragments ?? [])
            Walk(fragment?.Component, view, typeNamed, 0);
        return answer;
    }

    private static void Walk(object? node, Type? type, Func<string, Type?> typeNamed, int depth)
    {
        if (node is null or string || depth > 64) return;
        if (node is IEnumerable items)
        {
            // a dictionary is data (a row, a state), never a component
            if (node is IDictionary) return;
            foreach (var item in items) Walk(item, type, typeNamed, depth + 1);
            return;
        }
        var shape = node.GetType();
        if (shape.Assembly != typeof(UIIncrementDto).Assembly) return;
        if (node is ServerSideComponentDto server) type = typeNamed(server.ServerSideType);
        foreach (var property in shape.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if (property.GetIndexParameters().Length > 0) continue;
            var value = property.GetValue(node);
            var isActionId = property.Name.EndsWith("ActionId", StringComparison.Ordinal)
                             || node is ActionDto && property.Name == nameof(ActionDto.Id);
            if (!isActionId) Walk(value, type, typeNamed, depth + 1);
            else if (type is not null && value is string id && Named(type, id) is var wire && wire != id)
                property.SetValue(node, wire);
        }
    }
}
