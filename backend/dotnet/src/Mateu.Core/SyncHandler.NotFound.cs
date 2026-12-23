using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>A record a crud or a listing does not have (a stale link, a mistyped id). Opening it answers the
/// not-found page (Java's NotFoundPage), never a blank form: that looked like a record, and the lists it embeds
/// asked their store with no parent. An action answers this message.</summary>
internal sealed class RecordNotFound(string recordId)
    : UserFacingException("This record no longer exists. Reload the list to see the current records.")
{
    public string RecordId { get; } = recordId;
}

internal sealed partial class SyncHandler
{
    /// <summary><paramref name="draw"/>, or the not-found page when it opens a record that does not exist.</summary>
    private UIIncrementDto OrNotFound(Func<UIIncrementDto> draw, string baseRoute, RunActionRqDto rq)
    {
        try
        {
            return draw();
        }
        catch (RecordNotFound missing) when (rq.ActionId is null or "" or "__load__")
        {
            var title = $"{_mapper.Translate("Not found")}: {missing.RecordId}";
            return FragmentResponse(title, ComponentMapper.Map(new NotFound
            {
                Id = "not-found",
                Title = title,
                Message = _mapper.Translate("It may have been deleted, or the link is wrong."),
                BackRoute = "/" + baseRoute.Trim('/'),
                BackLabel = _mapper.Translate("Go back"),
            }), rq);
        }
    }
}
