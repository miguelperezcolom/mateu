namespace Mateu.Uidl;

/// <summary>One saved view of a listing: the user's name for it, the conditions of its smart
/// search bar by state key (<c>searchText</c>, <c>&lt;field&gt;</c>, <c>&lt;field&gt;_from</c>/<c>_to</c>…)
/// and whether the listing opens with it. (C# analogue of Java's
/// io.mateu.uidl.data.SavedListingView.) EXPERIMENTAL.</summary>
public sealed record SavedListingView(string Name, IReadOnlyDictionary<string, object?> Values, bool Preferred);

/// <summary>Where the users' saved listing views are kept when they live on the server (the
/// default for a signed-in user; <c>MateuOptions.SavedViewsStorage = "browser"</c> keeps them in the
/// browser). Out of the box an in-memory store is used — per process, bounded, LOST ON RESTART:
/// register a service implementing this interface to keep them. Mateu checks every request (the
/// owner is the signed-in caller, names and values are bounded) before calling the store. (C#
/// analogue of Java's io.mateu.uidl.interfaces.SavedViewStore.) EXPERIMENTAL.</summary>
public interface ISavedViewStore
{
    /// <summary>The owner's views of that listing, in the order they were first saved.</summary>
    IReadOnlyList<SavedListingView> List(string owner, string scope);

    /// <summary>Saves the view, replacing the owner's view of that listing with the same name.</summary>
    void Save(string owner, string scope, SavedListingView view);

    /// <summary>Deletes the owner's view of that listing with that name (nothing if none).</summary>
    void Delete(string owner, string scope, string name);

    /// <summary>Makes that view the one the listing opens with, and no other — none when null.</summary>
    void SetPreferred(string owner, string scope, string? name);
}
