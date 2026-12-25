using System.Reflection;

namespace Mateu.Core;

/// <summary>
/// Resolves <b>semantic / composed</b> attributes: an attribute A is considered present on a
/// member either directly, or transitively through another attribute whose own class is decorated
/// with A. This lets a developer define a single semantic attribute that bundles framework
/// configuration, e.g.
/// <code>
/// [AttributeUsage(AttributeTargets.Property)]
/// [Money, Label("Importe total")]
/// public sealed class ImporteTotalAttribute : Attribute;
/// </code>
/// and then annotate a property with just [ImporteTotal]; the framework treats it as if it
/// carried the underlying [Money] and [Label]. The C# analogue of Java's MetaAnnotations —
/// minimal like it: first match wins, no attribute overriding.
/// </summary>
internal static class Meta
{
    /// <summary>The A attribute present on <paramref name="element"/> directly or via a composed
    /// attribute (depth-first, cycle-safe; first match wins, also for repeatable attributes).</summary>
    public static TA? Find<TA>(this MemberInfo element) where TA : Attribute =>
        element.GetCustomAttributes<TA>().FirstOrDefault()
        ?? FindOnComposed<TA>(element.GetCustomAttributes(), []);

    /// <summary>Every A attribute on <paramref name="element"/> — for repeatable attributes
    /// (AllowMultiple): the direct ones in declaration order, else the first composed match.</summary>
    public static IReadOnlyList<TA> FindAll<TA>(this MemberInfo element) where TA : Attribute
    {
        var direct = element.GetCustomAttributes<TA>().ToList();
        if (direct.Count > 0) return direct;
        return FindOnComposed<TA>(element.GetCustomAttributes(), []) is { } composed ? [composed] : [];
    }

    /// <summary>A class of .NET's own. One of the application may have no namespace, or one like <c>SystemsApp</c>.</summary>
    internal static bool IsOfTheRuntime(Type type) =>
        type.Namespace is "System" || type.Namespace?.StartsWith("System.", StringComparison.Ordinal) == true;

    private static TA? FindOnComposed<TA>(IEnumerable<Attribute> attributes, HashSet<Type> visited)
        where TA : Attribute
    {
        foreach (var attribute in attributes)
        {
            var type = attribute.GetType();
            // Skip system attributes ([AttributeUsage], …) and break cycles.
            if (IsOfTheRuntime(type) || !visited.Add(type)) continue;
            if (type.GetCustomAttribute<TA>() is { } direct) return direct;
            if (FindOnComposed<TA>(type.GetCustomAttributes(), visited) is { } nested) return nested;
        }
        return null;
    }
}
