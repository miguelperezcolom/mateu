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

    /// <summary>Whether the id may be one of the record's own buttons (which one it is, the record says): of its
    /// toolbar or foot, of a row of a list it holds, of a row selected in one, or of the components it is made of.</summary>
    private static bool IsRecordAction(CapabilityProfile profile, string? actionId)
    {
        if (actionId is null or "" or "view" or "edit" or "cancel-view" or "search" or "new" or "delete" or "save" or "create")
            return false;
        var detail = profile.DetailType;
        if (RecordMethod(detail, actionId, profile.CanEdit) is not null) return true;
        if (actionId.StartsWith(ReflectionMapper.ActionOnViewPrefix, StringComparison.Ordinal))
            return typeof(IToolbarSupplier).IsAssignableFrom(detail);
        if (actionId.StartsWith(RowButtons.Prefix, StringComparison.Ordinal)) return RowButtons.AnyIn(detail);
        return ReflectionMapper.FieldActions(detail).Any(a => a.Id == actionId)
               && ActionGuard.HandlesTreeAction(detail, actionId)
               || ((typeof(IComponentTreeSupplier).IsAssignableFrom(detail)
                    || detail.GetMethods().Any(m => m.Find<ActionAttribute>() != null && Naming.CamelCase(m.Name) == actionId))
                   && ActionGuard.HandlesTreeAction(detail, actionId));
    }

    private UIIncrementDto RunRecordAction(CapabilityProfile profile, object listing, string id, string route, RunActionRqDto rq)
    {
        var detail = CapabilityView(profile, listing, id);
        var type = detail.GetType();
        var aid = rq.ActionId!;
        var onRow = aid.StartsWith(RowButtons.Prefix, StringComparison.Ordinal);
        var method = onRow
            ? ActionGuard.ResolveAction(type, detail, aid[RowButtons.Prefix.Length..], null)
              ?? (RowButtons.Offered(detail, aid[RowButtons.Prefix.Length..])
                  ? ActionGuard.RowMethod(type, aid[RowButtons.Prefix.Length..]) : null)
            : RecordMethod(type, aid, profile.CanEdit)
              ?? (aid.StartsWith(ReflectionMapper.ActionOnViewPrefix, StringComparison.Ordinal)
                  ? ReflectionMapper.SuppliedRecordMethod(detail, aid[ReflectionMapper.ActionOnViewPrefix.Length..])
                  : ActionGuard.ResolveAction(type, detail, aid, null));
        if (method is null || !_mapper.RecordMethodShown(detail, method)) throw ActionGuard.NoSuchAction(aid);
        ActionGuard.EnsureMayInvoke(type, method, rq.ActionId!, detail, rq);
        var result = Awaited(method.Invoke(detail, BuildArguments(method, rq)));
        // a button of the record's content or a row selected that only says something leaves the page as it is
        var ofThePage = !onRow && !aid.StartsWith(ReflectionMapper.ActionOnViewPrefix, StringComparison.Ordinal)
                        && RecordMethod(type, aid, profile.CanEdit) is null;
        var items = result is IEnumerable<object> many ? many.ToList() : result is null ? [] : new List<object> { result };
        var shown = items.FirstOrDefault(i => i.GetType() == type);
        // the record (refreshed) and what it has to say: its page again, with what it answered
        if (items.All(i => i is Message || ReferenceEquals(i, shown)) && !(ofThePage && shown is null && items.Count > 0))
        {
            // a row's button that answered nothing changed the record in place
            var page = CapabilityEntity(profile, profile.DetailType,
                shown ?? (onRow && items.Count == 0 ? detail : CapabilityView(profile, listing, id)), "view", route, rq);
            var said = items.OfType<Message>().ToList();
            return said.Count == 0 ? page : page with { Messages = [.. page.Messages, .. MapResult(said, rq).Messages] };
        }
        return ActionResult(result, rq);
    }
}
