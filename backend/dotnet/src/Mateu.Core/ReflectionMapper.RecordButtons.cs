using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

internal sealed partial class ReflectionMapper
{
    internal static IEnumerable<MethodInfo> RecordMethods(Type detail, bool toolbar) =>
        detail.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).InDeclarationOrder()
            .Where(m => !m.IsSpecialName && (toolbar
                ? m.Find<ToolbarAttribute>() != null
                : m.Find<ToolbarAttribute>() == null && m.Find<ButtonAttribute>() != null && ForGridOf(m) is null));

    internal bool RecordMethodShown(object detail, MethodInfo m) =>
        ForCurrentAudience(m) && Authorized(m.Find<EyesOnlyAttribute>())
        && !(detail is IVisibilitySupplier visibility && visibility.IsHidden(m.Name));

    /// <summary>The detail's own buttons: its toolbar, its footer and the actions of both.</summary>
    private (List<ButtonDto> Toolbar, List<ButtonDto> Buttons, List<ActionDto> Actions) RecordButtons(object detail, bool canEdit)
    {
        var onToolbar = RecordMethods(detail.GetType(), true).Where(m => RecordMethodShown(detail, m))
            .OrderBy(m => m.Find<ToolbarAttribute>()!.Order).ToList();
        var below = RecordMethods(detail.GetType(), false).Where(m => RecordMethodShown(detail, m)).ToList();
        var disabled = detail as IDisabledSupplier;
        ButtonDto Off(ButtonDto button, MethodInfo m) =>
            disabled?.IsDisabled(m.Name) == true ? button with { Disabled = true } : button;
        var toolbar = onToolbar.Select(m => Off(MapToolbarButton(m), m) with { ActionId = ActionOnViewPrefix + Naming.CamelCase(m.Name) }).ToList();
        // with no edit form this page is the only one a button has: it runs on the record
        string Id(MethodInfo m) => (canEdit ? "" : ActionOnViewPrefix) + Naming.CamelCase(m.Name);
        var buttons = below.Select(m => Off(MapButton(m), m) with { ActionId = Id(m) }).ToList();
        var actions = onToolbar.Select(m => ActionOnViewPrefix + Naming.CamelCase(m.Name))
            .Concat(below.Select(Id))
            .Select(id => new ActionDto(id, ValidationRequired: false)).ToList();
        if (detail is IToolbarSupplier supplier)
        {
            // what the record supplies wins over its [Toolbar] methods; a button naming a method of it runs it
            toolbar = (supplier.Toolbar() ?? []).Select(ComponentMapper.FormButton)
                .Select(b => SuppliedRecordMethod(detail, b.ActionId) is not null
                    ? b with { ActionId = ActionOnViewPrefix + b.ActionId } : b)
                .ToList();
            actions = toolbar.Select(b => new ActionDto(b.ActionId, ValidationRequired: false))
                .Concat(below.Select(m => new ActionDto(Id(m), ValidationRequired: false))).ToList();
        }
        return (toolbar, buttons, actions);
    }

    internal static MethodInfo? SuppliedRecordMethod(object detail, string actionId) =>
        detail is IToolbarSupplier supplier && (supplier.Toolbar() ?? []).Any(b => ComponentMapper.FormButton(b).ActionId == actionId)
            ? ActionGuard.ResolveAction(detail.GetType(), detail, actionId, null)
              ?? (ActionGuard.HandlesTreeAction(detail.GetType(), actionId) ? ActionGuard.RowMethod(detail.GetType(), actionId) : null)
            : null;
}
