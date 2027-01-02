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

    /// <summary>Whether the id may be one of the record's own buttons (which one it is, the record says).</summary>
    private static bool IsRecordAction(CapabilityProfile profile, string? actionId) =>
        RecordMethod(profile.DetailType, actionId, profile.CanEdit) is not null
        || (actionId?.StartsWith(ReflectionMapper.ActionOnViewPrefix, StringComparison.Ordinal) == true
            && typeof(IToolbarSupplier).IsAssignableFrom(profile.DetailType));

    private UIIncrementDto RunRecordAction(CapabilityProfile profile, object listing, string id, string route, RunActionRqDto rq)
    {
        var detail = CapabilityView(profile, listing, id);
        var type = detail.GetType();
        var method = RecordMethod(type, rq.ActionId, profile.CanEdit)
                     ?? (rq.ActionId!.StartsWith(ReflectionMapper.ActionOnViewPrefix, StringComparison.Ordinal)
                         ? ReflectionMapper.SuppliedRecordMethod(detail, rq.ActionId[ReflectionMapper.ActionOnViewPrefix.Length..])
                         : null);
        if (method is null || !_mapper.RecordMethodShown(detail, method)) throw ActionGuard.NoSuchAction(rq.ActionId!);
        ActionGuard.EnsureMayInvoke(type, method, rq.ActionId!, detail, rq);
        var result = method.Invoke(detail, BuildArguments(method, rq));
        var items = result is IEnumerable<object> many ? many.ToList() : result is null ? [] : new List<object> { result };
        var shown = items.FirstOrDefault(i => i.GetType() == type);
        // the record (refreshed) and what it has to say: its page again, with what it answered
        if (items.All(i => i is Message || ReferenceEquals(i, shown)))
        {
            var page = CapabilityEntity(profile, profile.DetailType,
                shown ?? CapabilityView(profile, listing, id), "view", route, rq);
            var said = items.OfType<Message>().ToList();
            return said.Count == 0 ? page : page with { Messages = [.. page.Messages, .. MapResult(said, rq).Messages] };
        }
        return ActionResult(result, rq);
    }
}
