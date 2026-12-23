using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// A field's own actions ([FieldAction]; Java's RunMethodActionRunner field-action branch).
internal sealed partial class SyncHandler
{
    /// <summary>Runs <c>fieldaction-&lt;field&gt;-&lt;method&gt;</c> on <paramref name="instance"/>
    /// and answers what the method returned. The id is wire input: it reaches only a method a
    /// property of <paramref name="type"/> DECLARES with [FieldAction] — the declaration is what
    /// advertises it —, on a field the caller sees ([EyesOnly]); the method's own access attributes
    /// apply as for any action. Anything else is refused (403). <paramref name="wireId"/> is the id
    /// as sent (prefixed inside a nested form), for the refusals.</summary>
    private static object? InvokeFieldAction(Type type, object instance, string fieldActionId, string wireId,
        RunActionRqDto rq)
    {
        if (FieldActionIds.Resolve(type, fieldActionId) is not var (property, declared))
            throw ActionGuard.NoSuchAction(wireId);
        if (!ActionGuard.Authorized(property.Find<EyesOnlyAttribute>()))
            ActionGuard.Deny($"action '{wireId}' on {type.FullName} denied by [EyesOnly] on its field");
        var method = FieldActionMethod(type, declared.Method) ?? throw ActionGuard.NoSuchAction(wireId);
        ActionGuard.EnsureMayInvoke(type, method, wireId, instance, rq);
        return method.Invoke(instance, BuildArguments(method, rq));
    }

    /// <summary>The method a [FieldAction] names (by its name or its camelCase spelling): a public
    /// instance method, or a non-public one taking the <see cref="FieldActionEvent"/> (Java: "it must
    /// be public, or take the event"); never one of <see cref="object"/>'s nor a generic
    /// definition.</summary>
    private static MethodInfo? FieldActionMethod(Type type, string name)
    {
        var wanted = Naming.CamelCase(name);
        return type.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
            .Where(m => !m.IsSpecialName && !m.IsGenericMethodDefinition
                        && m.DeclaringType != typeof(object)
                        && m.GetBaseDefinition().DeclaringType != typeof(object)
                        && Naming.CamelCase(m.Name) == wanted
                        && (m.IsPublic || m.GetParameters().Any(p => p.ParameterType == typeof(FieldActionEvent))))
            .OrderByDescending(m => m.IsPublic)
            .FirstOrDefault();
    }
}
