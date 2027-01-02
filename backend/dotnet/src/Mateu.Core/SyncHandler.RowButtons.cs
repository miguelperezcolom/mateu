using System.Collections;
using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>The buttons of the rows of a list in a form (Java's FormGridRowActions).</summary>
internal static class RowButtons
{
    internal const string Prefix = "action-on-row-";

    internal static bool Is(PropertyInfo p) => p.PropertyType == typeof(ColumnAction) || p.PropertyType == typeof(ColumnActionGroup);

    private static IEnumerable<PropertyInfo> ListsWithButtons(Type form) =>
        ReflectionMapper.EditableProperties(form).Where(p => ReflectionMapper.GridRowType(p) is { } row
            && ReflectionMapper.EditableProperties(row).Any(Is));

    internal static bool AnyIn(Type form) => ListsWithButtons(form).Any();

    /// <summary>Whether a row of a list the caller sees offers the method.</summary>
    internal static bool Offered(object form, string method) =>
        ListsWithButtons(form.GetType())
            .Where(p => ReadableValues.MayRead(p) && p.GetValue(form) is IEnumerable)
            .SelectMany(p => ((IEnumerable)p.GetValue(form)!).Cast<object?>())
            .OfType<object>()
            .SelectMany(row => ReflectionMapper.EditableProperties(row.GetType()).Where(c => Is(c) && ReadableValues.MayRead(c)).Select(c => c.GetValue(row)))
            .SelectMany(value => value switch
            {
                ColumnAction one => [one],
                ColumnActionGroup group => group.Actions,
                _ => (IEnumerable<ColumnAction>)[],
            })
            .SelectMany(a => a.Children.Prepend(a))
            .Any(a => !a.Disabled && a.MethodNameInCrud == method);
}

internal sealed partial class SyncHandler
{
    /// <summary><c>action-on-row-{method}</c> on a form: the form's method, with the clicked row — a declared action,
    /// or one a row of the server's list offers; never a forged name.</summary>
    private UIIncrementDto RunFormRowAction(Type type, object instance, RunActionRqDto rq, IComponent? layoutOverride)
    {
        var name = rq.ActionId![RowButtons.Prefix.Length..];
        var method = ActionGuard.ResolveAction(type, instance, name, layoutOverride)
                     ?? (RowButtons.Offered(instance, name) ? ActionGuard.RowMethod(type, name) : null);
        if (method is null || instance is IVisibilitySupplier visibility && visibility.IsHidden(method.Name))
            throw ActionGuard.NoSuchAction(rq.ActionId!);
        ActionGuard.EnsureMayInvoke(type, method, rq.ActionId!, instance, rq);
        var result = method.Invoke(instance, BuildArguments(method, rq));
        return result is null ? Render(type, instance, rq, layoutOverride) : ActionResult(result, rq);
    }
}
