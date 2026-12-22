using System.Reflection;

namespace Mateu.Core;

/// <summary>Methods in the order the source declares them — a base class's first, as Java's
/// AllMethodsProvider lists them. <c>Type.GetMethods</c> promises no order (its cache may change it
/// within a run), so buttons without an explicit <c>Order</c> are put in this one.</summary>
internal static class DeclarationOrder
{
    public static IEnumerable<MethodInfo> InDeclarationOrder(this IEnumerable<MethodInfo> methods) =>
        methods.OrderBy(m => Depth(m.DeclaringType)).ThenBy(m => m.MetadataToken);

    private static int Depth(Type? type)
    {
        var depth = 0;
        for (var b = type?.BaseType; b is not null; b = b.BaseType) depth++;
        return depth;
    }
}
