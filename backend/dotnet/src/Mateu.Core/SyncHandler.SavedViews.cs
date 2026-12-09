using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// Saved listing views kept on the server (mirrors Java's SavedViewsActionRunner).
internal sealed partial class SyncHandler
{
    /// <summary>Where saved listing views are kept: the app's ISavedViewStore service, else
    /// Mateu's process-wide in-memory one. EXPERIMENTAL.</summary>
    public ISavedViewStore SavedViewStore { get; init; } = SavedViews.DefaultStore;

    /// <summary>Whether a signed-in caller's views are kept on the server (<c>"server"</c>, the
    /// default) or in the browser (<c>MateuOptions.SavedViewsStorage = "browser"</c>).</summary>
    public bool SavedViewsServerStorage { get; init; } = true;

    /// <summary>The owner of the caller's saved views: the signed-in caller, or null.</summary>
    private string? SavedViewsOwner()
    {
        var principal = Principal?.Invoke();
        return string.IsNullOrWhiteSpace(principal) ? null : principal;
    }

    /// <summary>Whether this caller's views live on the server (AppDto.savedViewsOnServer).</summary>
    internal bool SavedViewsOnServer() => SavedViewsServerStorage && SavedViewsOwner() is not null;

    /// <summary>The <c>_saved-views-*</c> app-level actions: list / save / delete / default, each
    /// answering the caller's views of that listing as <c>data._savedViews</c>. The owner is ALWAYS
    /// the signed-in caller (never a parameter); anonymous or browser storage → 403.</summary>
    private UIIncrementDto SavedViewsAction(RunActionRqDto rq)
    {
        var owner = SavedViewsOwner();
        if (owner is null || !SavedViewsServerStorage)
            ActionGuard.Deny(rq.ActionId + ": views are not kept on the server for this caller");
        var store = SavedViewStore;
        var scope = SavedViews.ScopeOf(GetState(rq.Parameters, "scope"));
        switch (rq.ActionId)
        {
            case SavedViews.ActionPrefix + "list":
                break;
            case SavedViews.ActionPrefix + "save":
            {
                var name = SavedViews.NameOf(GetState(rq.Parameters, "name"));
                var values = SavedViews.ValuesOf(GetState(rq.Parameters, "values"));
                var existing = store.List(owner!, scope);
                if (existing.All(v => v.Name != name) && existing.Count >= SavedViews.MaxViewsPerListing)
                    throw new UserFacingException("This listing has too many saved views. Delete some first.");
                var preferred = SavedViews.Plain(GetState(rq.Parameters, "isDefault")) is true;
                store.Save(owner!, scope, new SavedListingView(name, values, preferred));
                break;
            }
            case SavedViews.ActionPrefix + "delete":
                store.Delete(owner!, scope, SavedViews.NameOf(GetState(rq.Parameters, "name")));
                break;
            case SavedViews.ActionPrefix + "rename":
            {
                var name = SavedViews.NameOf(GetState(rq.Parameters, "name"));
                var newName = SavedViews.NameOf(GetState(rq.Parameters, "newName"));
                var existing = store.List(owner!, scope);
                var view = existing.FirstOrDefault(v => v.Name == name)
                    ?? throw new UserFacingException("That view no longer exists.");
                if (name != newName && existing.Any(v => v.Name == newName))
                    throw new UserFacingException("A view with that name already exists.");
                if (name != newName)
                {
                    store.Save(owner!, scope, view with { Name = newName });
                    store.Delete(owner!, scope, name);
                    if (view.Preferred) store.SetPreferred(owner!, scope, newName);
                }
                break;
            }
            case SavedViews.ActionPrefix + "default":
            {
                var raw = SavedViews.Plain(GetState(rq.Parameters, "name"));
                var name = raw is null or "" ? null : SavedViews.NameOf(raw);
                if (name is not null && store.List(owner!, scope).All(v => v.Name != name))
                    throw new UserFacingException("That view no longer exists.");
                store.SetPreferred(owner!, scope, name);
                break;
            }
            default:
                ActionGuard.Deny(rq.ActionId + ": no such action");
                break;
        }
        var data = new Dictionary<string, object?> { ["_savedViews"] = SavedViews.ToWire(store.List(owner!, scope)) };
        return UIIncrementDto.Of(fragments:
            [new UIFragmentDto(rq.InitiatorComponentId ?? "", null, null, data, "Replace", null)]);
    }
}
