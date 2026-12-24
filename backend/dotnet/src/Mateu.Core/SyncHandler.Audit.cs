using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>The history dialog's listing: searchable, filterable by <see cref="AuditFilters"/>,
/// over what the audited view's <see cref="IAuditable.History"/> answers (Java's
/// AuditHistoryListing).</summary>
internal sealed class AuditHistory : IListing<AuditEntry>, ISearchable, IFilterable<AuditFilters>
{
    public IAuditable? Audited { get; set; }

    /// <summary>The fields the caller may not see: the entries about them are not theirs either.</summary>
    internal AuditedFields.KeptFields Kept { get; init; } = new();

    public ListingData<AuditEntry> Search(SearchRequest request) =>
        Audited is not { } audited
            ? ListingData<AuditEntry>.From([])
            : AuditedFields.Visible(
                page => audited.History(request.SearchText, request.Filters<AuditFilters>() ?? new AuditFilters(), page),
                Kept, request.Pageable, audited.GetType());
}

// An IAuditable view's History: the dialog listing its audit trail and that dialog's own search
// (Java's AuditActionRunner + AuditHistoryListing).
internal sealed partial class SyncHandler
{
    private static readonly CapabilityProfile AuditHistoryProfile = CapabilityProfile.Of(typeof(AuditHistory))!;

    /// <summary>The IAuditable view the request names (by type, else by route) when the audit
    /// trail answers it: <c>history</c>, and the history dialog's own <c>search</c> (its island
    /// carries the marker). Checked before the view's own handlers: a crud would refuse
    /// <c>history</c> and answer the dialog's search with its own rows.</summary>
    private Type? AuditedType(RunActionRqDto rq)
    {
        if (rq.ActionId is not (IAuditable.HistoryAction or "search")) return null;
        if (rq.ActionId == "search"
            && !(rq.ComponentState.TryGetValue(IAuditable.IslandMarker, out var marker) && IsTrue(marker)))
            return null;
        var type = registry.Resolve(rq.ServerSideType, rq.Route)
                   ?? (rq.Route is { Length: > 0 } && registry.ResolveByPrefix(rq.Route) is { } owner ? owner.Type : null);
        return type is not null && typeof(IAuditable).IsAssignableFrom(type) ? type : null;
    }

    private UIIncrementDto HandleAudit(Type audited, RunActionRqDto rq)
    {
        ActionGuard.EnsureViewVisible(audited);
        var listing = new AuditHistory 
        {
            Audited = (IAuditable)Activator.CreateInstance(audited)!,
            Kept = AuditedFields.KeptFields.From(AuditedFields.RecordTypes(audited), HiddenForRequest.Value, _i18n.InEveryLanguage),
        };
        if (rq.ActionId != IAuditable.HistoryAction)
            // the dialog's listing searching: the history's rows
            return CapabilitySearch(AuditHistoryProfile, listing, rq);
        var mapped = _mapper.MapCapabilityListing(AuditHistoryProfile, rq.ConsumedRoute ?? rq.Route ?? "");
        // the listing itself, without the page frame around it (Java's island holds the listing)
        var page = (ClientSideComponentDto)mapped.Children[0];
        var crud = page.Children[^1];
        var island = new ServerSideComponentDto(
            Guid.NewGuid().ToString(),
            // the AUDITED view's type: the client sends it back with every action of the dialog,
            // and the listing is rebuilt over the audited view each time
            audited.FullName!,
            rq.ConsumedRoute ?? "",
            [crud],
            new Dictionary<string, object?> { [IAuditable.IslandMarker] = true },
            mapped.Actions, mapped.Triggers, "width: 100%;", null, null);
        var dialog = new ClientSideComponentDto(
            new DialogMetadataDto(null, "History", island)
            {
                Width = "80vw",
                Height = "70vh",
                Resizable = true,
                // Java's Dialog builder: no close button in the header (the dialog closes on Esc)
                CloseButtonOnHeader = false,
            }, Guid.NewGuid().ToString(), [], null, null, null);
        return UIIncrementDto.Of(fragments: [new UIFragmentDto(Target(rq), dialog, null, null, "Add", null)]);
    }
}
