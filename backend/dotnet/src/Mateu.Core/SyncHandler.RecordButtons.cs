using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>The [Toolbar] / [Button] methods of the detail a navigable listing shows (Java's RecordToolbar).</summary>
internal sealed partial class SyncHandler
{
    /// <summary>The method of the detail behind an action of its record page: a [Toolbar] one comes as
    /// <c>action-on-view-{name}</c>, a [Button] one by its name. Null: none of the declared ones.</summary>
    private static MethodInfo? RecordMethod(Type detail, string? actionId, bool canEdit)
    {
        if (actionId is null or "edit" or "cancel-view") return null;
        var onToolbar = actionId.StartsWith(ReflectionMapper.ActionOnViewPrefix, StringComparison.Ordinal);
        var name = onToolbar ? actionId[ReflectionMapper.ActionOnViewPrefix.Length..] : actionId;
        MethodInfo? Named(bool toolbar) =>
            ReflectionMapper.RecordMethods(detail, toolbar).FirstOrDefault(m => Naming.CamelCase(m.Name) == name);
        // a [Button] of a record with no edit form is pressed on this page, under the same prefix
        return Named(onToolbar) ?? (onToolbar && !canEdit ? Named(false) : null);
    }

    private UIIncrementDto RunRecordAction(CapabilityProfile profile, object listing, string id, string route, RunActionRqDto rq)
    {
        var detail = CapabilityView(profile, listing, id);
        var type = detail.GetType();
        var method = RecordMethod(type, rq.ActionId, profile.CanEdit);
        if (method is null || !_mapper.RecordMethodShown(detail, method)) throw ActionGuard.NoSuchAction(rq.ActionId!);
        ActionGuard.EnsureMayInvoke(type, method, rq.ActionId!, detail, rq);
        var result = method.Invoke(detail, BuildArguments(method, rq));
        return result is null
            ? CapabilityEntity(profile, profile.DetailType, CapabilityView(profile, listing, id), "view", route, rq)
            : ActionResult(result, rq);
    }
}
