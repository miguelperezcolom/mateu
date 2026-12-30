using System.Reflection;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>A page overriding a crud's sub-screen through an AUTHORED route (Java's CrudSubRouteNavigation).
///
/// <para>The authored entry answering <c>base/:id</c>, <c>base/:id/edit</c> or <c>base/new</c>, with
/// <c>base</c> a crud or a capability listing, shows its view model instead of the crud's screen. Over a crud
/// that page also gets the crud's navigation: "Back to list" and "Edit" on the record page, "Cancel" on the
/// editor and the creation page, with the crud's action ids and routes. A method of the page with that name
/// wins, and [NoCrudNavigation] turns the buttons off.</para></summary>
internal sealed record CrudSubPage(Type ViewType)
{
    /// <summary>The list whose screen the page is, its route, and the record of it (null: a new one).</summary>
    public required Type Owner { get; init; }
    public required string BaseRoute { get; init; }
    public string? RecordId { get; init; }
    public bool Edits { get; init; }

    /// <summary>(label, action id) for the page's toolbar and for its button bar.</summary>
    public IReadOnlyList<(string Label, string ActionId)> Toolbar { get; init; } = [];
    public IReadOnlyList<(string Label, string ActionId)> Buttons { get; init; } = [];
    public IReadOnlyDictionary<string, string> Targets { get; init; } = new Dictionary<string, string>();

    /// <summary>Whether the page declares a method with that action id: then its button and behaviour win.</summary>
    public static bool Owns(Type viewType, string actionId) =>
        viewType.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
            .Any(m => Naming.CamelCase(m.Name) == actionId);

    /// <summary>The crud sub-screen override answering this request, or null.</summary>
    public static CrudSubPage? Of(MateuRegistry registry, RouteRegistry routes, string? route, string? actionId, string? serverSideType)
    {
        var bare = (route ?? "").Split('?')[0];
        if (routes.Match(bare)?.Entry is not { ViewModel: { Length: > 0 } viewModel } entry) return null;
        var pattern = entry.Route.Split('/', StringSplitOptions.RemoveEmptyEntries);
        var path = bare.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (pattern.Length < 2 || pattern.Length != path.Length) return null;
        string kind;
        int baseLength;
        string? id = null;
        if (pattern[^1] == "new") (kind, baseLength) = ("new", pattern.Length - 1);
        else if (pattern[^1] == "edit" && pattern.Length >= 3 && pattern[^2].StartsWith(':'))
            (kind, baseLength, id) = ("edit", pattern.Length - 2, path[^2]);
        else if (pattern[^1].StartsWith(':') && path[^1] != "new")
            (kind, baseLength, id) = ("view", pattern.Length - 1, path[^1]);
        else return null;

        var listRoute = string.Join('/', path.Take(baseLength));
        if (registry.Resolve(null, listRoute) is not { } owner) return null;
        var crud = ReflectionMapper.CrudElementType(owner) is not null;
        if (!crud && CapabilityProfile.Of(owner) is null && ReflectionMapper.ListingTypes(owner) is null) return null;
        if (registry.TypeByName(viewModel) is not { } viewType
            || ReflectionMapper.CrudElementType(viewType) is not null || ReflectionMapper.ListingTypes(viewType) is not null
            || CapabilityProfile.Of(viewType) is not null)
            return null;
        // the page's own requests, or a load the crud would have answered with its screen
        if (!string.IsNullOrEmpty(actionId) && !string.IsNullOrEmpty(serverSideType) && registry.TypeByName(serverSideType) != viewType)
            return null;

        // an island of the page loads itself on the page's route: it is no load of the page
        if (registry.TypeByName(serverSideType) is { } ours && ours != viewType && ours != owner && ours.GetCustomAttribute<AppAttribute>() is null)
            return null;

        listRoute = "/" + listRoute;
        var page = new CrudSubPage(viewType) { Owner = owner, BaseRoute = listRoute, RecordId = id, Edits = kind == "edit" };
        if (!crud || viewType.Find<NoCrudNavigationAttribute>() is not null) return page;
        if (kind == "new")
            return page with { Buttons = [("Cancel", "cancel-new")], Targets = new Dictionary<string, string> { ["cancel-new"] = listRoute } };
        if (kind == "edit")
            return page with { Buttons = [("Cancel", "cancel-edit")], Targets = new Dictionary<string, string> { ["cancel-edit"] = $"{listRoute}/{id}" } };
        var toolbar = new List<(string, string)> { ("Back to list", "cancel-view") };
        var targets = new Dictionary<string, string> { ["cancel-view"] = listRoute };
        if (Editable(owner))
        {
            toolbar.Add(("Edit", "edit"));
            targets["edit"] = $"{listRoute}/{id}/edit";
        }
        return page with { Toolbar = toolbar, Targets = targets };
    }

    private static bool Editable(Type crud)
    {
        if (crud.Find<ReadOnlyAttribute>() is not null) return false;
        try
        {
            return crud.GetProperty("CanEdit")?.GetValue(Activator.CreateInstance(crud)) is not false;
        }
        catch (Exception)
        {
            return false; // a gate that fails to run offers nothing
        }
    }
}
