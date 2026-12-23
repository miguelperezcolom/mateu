using System.Reflection;
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// A list embedded in a page (a [Subresource] or any orchestrator property: a list in a tab) moves
// INSIDE its tab: New, open, Edit, Cancel, Back and Save draw the next page of the crud where the
// list was, and the host page, its address and its window title stay as they are.
//
// A crud on a page of its own answers those buttons with a navigation to its /new, /{id},
// /{id}/edit. Embedded, that navigation took the browser out of the record. Here it is followed on
// the server and its page answered in place, as an embedded EditableView does with its editor.
//
// What the page needs for the NEXT request travels in its state: that it is embedded, where inside
// the crud it is, and what the host fixes (its scope: { bookingId: 7 }) — the forms have no such
// field, so without it Create would not know whose rows it adds to and Cancel would go back to
// everybody's (Java's RoutedPage + CrudNavigationAdjuster, Python's island_lists).
internal sealed partial class SyncHandler
{
    /// <summary>Where inside the crud the page is: "" (the listing), /new, /{id}, /{id}/edit.</summary>
    private const string InnerRouteKey = "_islandRoute";

    /// <summary>What the host page fixes of the crud, in the state of the crud's own pages.</summary>
    private const string PageScopeKey = "_pageScope";

    /// <summary>The properties an orchestrator declares itself (never the framework's), by wire name:
    /// the ones the page it is embedded in may fix.</summary>
    private static IEnumerable<PropertyInfo> OwnProperties(Type type) =>
        type.GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Concat(OwnBaseProperties(type))
            .Where(p => p.CanWrite && p.GetIndexParameters().Length == 0);

    /// <summary>No value of its own: null, blank text, a value type at its default, or an empty JSON value.</summary>
    private static bool IsUnset(object? value) => value switch
    {
        null => true,
        string s => string.IsNullOrWhiteSpace(s),
        JsonElement { ValueKind: JsonValueKind.Null or JsonValueKind.Undefined } => true,
        JsonElement { ValueKind: JsonValueKind.String } e => string.IsNullOrWhiteSpace(e.GetString()),
        JsonElement => false,
        _ => value.GetType().IsValueType && value.Equals(Activator.CreateInstance(value.GetType())),
    };

    /// <summary>Whether the server marked the list as having no parent when it drew it.</summary>
    private static bool HasNoParentMark(RunActionRqDto rq) =>
        GetState(rq.ComponentState, ReflectionMapper.NoParentMarker) switch
        {
            null => false,
            bool b => b,
            JsonElement { ValueKind: JsonValueKind.False or JsonValueKind.Null or JsonValueKind.Undefined } => false,
            _ => true,
        };

    /// <summary>What a list whose page gave it an empty parent answers instead of asking its store
    /// (<see cref="ReflectionMapper.NoParentMarker"/>): no rows to a search, a note to any other
    /// action; null to go on as usual (its own drawing, <c>""</c>, too).</summary>
    private static UIIncrementDto? WithoutParent(RunActionRqDto rq)
    {
        var mark = GetState(rq.ComponentState, ReflectionMapper.NoParentMarker);
        if (!HasNoParentMark(rq) || string.IsNullOrEmpty(rq.ActionId)) return null;
        if (rq.ActionId == "search")
            return UIIncrementDto.Of(fragments: [new UIFragmentDto(Target(rq), null, null, new Dictionary<string, object?>
            {
                ["crud"] = new Dictionary<string, object?>
                {
                    ["page"] = new { content = Array.Empty<object>(), pageSize = ToInt(GetState(rq.ComponentState, "size"), 10), pageNumber = 0, totalElements = 0L },
                },
            }, "Replace", null)]);
        var text = StateString(mark) == "new" ? "Save the record first" : "There is no record to work on here.";
        return UIIncrementDto.Of(messages: [new MessageDto("info", "middle", "", text, 5000)]);
    }

    /// <summary>The orchestrator's own properties still empty, given what the page fixes (its
    /// booking): whose rows it lists.</summary>
    private static void HydrateScope(object orchestrator, RunActionRqDto rq)
    {
        foreach (var p in OwnProperties(orchestrator.GetType()))
            // an empty default ("", 0) is no value of its own: what the page gives fills it
            if (IsUnset(p.GetValue(orchestrator)) && GetState(rq.ComponentState, Naming.CamelCase(p.Name)) is { } raw && !IsUnset(raw))
                SetSimple(p, orchestrator, raw);
    }

    /// <summary>The own properties the host gave a value: carried by the page, else (the island's
    /// first load) the ones its initial data brings. What the page carries wins over a form field of
    /// the same name.</summary>
    private static Dictionary<string, object?> ScopeOf(Type type, RunActionRqDto rq)
    {
        switch (GetState(rq.ComponentState, PageScopeKey))
        {
            case JsonElement { ValueKind: JsonValueKind.Object } carried:
                return carried.EnumerateObject().ToDictionary(e => e.Name, e => (object?)e.Value.Clone());
            case IDictionary<string, object?> carried:
                return new Dictionary<string, object?>(carried);
        }
        var scope = new Dictionary<string, object?>();
        foreach (var name in OwnProperties(type).Select(p => Naming.CamelCase(p.Name)))
            if (GetState(rq.ComponentState, name) is { } value and not JsonElement { ValueKind: JsonValueKind.Null })
                scope[name] = value;
        return scope;
    }

    /// <summary><paramref name="inner"/> for a list: as it is on a page of its own; embedded, with the
    /// request put where its page says it is and the answer kept inside the island.
    /// <paramref name="recordTypes"/>: what its forms edit.</summary>
    private UIIncrementDto InsideIsland(Type type, string baseRoute, RunActionRqDto rq,
        Func<RunActionRqDto, UIIncrementDto> inner, params Type?[] recordTypes)
    {
        if (!IslandFlags(rq).Embedded) return inner(rq);
        var root = baseRoute.TrimEnd('/');
        var scope = ScopeOf(type, rq);
        var hidesTitle = RoutedTabs.HidesListingTitle()
                         || IsTrue(GetState(rq.ComponentState, ReflectionMapper.HideTitleMarker));
        var state = new Dictionary<string, object?>(rq.ComponentState);
        foreach (var (k, v) in scope) state[k] = v;
        var route = "/" + MateuRegistry.Normalize(rq.Route);
        var where = route.StartsWith(root + "/", StringComparison.Ordinal) ? route[root.Length..] : "";
        if (where.Length == 0 && !string.IsNullOrEmpty(rq.ActionId))
            where = StateString(GetState(state, InnerRouteKey)) ?? "";
        var cameFrom = where;
        // the island's markers, whichever way the client named it: its own route, or its host's
        var markers = "?" + ReflectionMapper.EmbeddedMarker + "=1"
                      + (hidesTitle ? "&" + ReflectionMapper.HideTitleMarker + "=1" : "")
                      + (scope.Count > 0 ? "&" + ReflectionMapper.ScopeMarker + "=" + string.Join(",", scope.Keys) : "");
        // the mapping reads the listing's title and its fixed filters from the request's route
        using var routed = RoutedTabs.RequestRoute?.Contains(ReflectionMapper.EmbeddedMarker, StringComparison.Ordinal) == true
            ? null
            : RoutedTabs.Begin(root + where + markers, registry.FeatureFlags, _routes, registry);

        var answer = inner(rq with { Route = root + where, ComponentState = state });
        var going = answer.Commands.FirstOrDefault(c => c.Type == "NavigateTo");
        if (going?.Data is string target
            && (target.TrimEnd('/') == root || target.StartsWith(root + "/", StringComparison.Ordinal)))
        {
            // one of the crud's own pages: drawn here, with what the navigation had to say
            where = target[root.Length..].TrimEnd('/');
            var page = inner(rq with
            {
                Route = root + where,
                ActionId = "",
                Parameters = new Dictionary<string, object?>(),
                ComponentState = new Dictionary<string, object?>(scope),
                KnownStructureHash = null,
            });
            answer = page with
            {
                Commands = [.. answer.Commands.Where(c => !ReferenceEquals(c, going)), .. page.Commands],
                Messages = [.. answer.Messages, .. page.Messages],
            };
        }

        var carried = new Dictionary<string, object?> { [ReflectionMapper.EmbeddedMarker] = true };
        if (hidesTitle) carried[ReflectionMapper.HideTitleMarker] = true;
        if (scope.Count > 0) carried[PageScopeKey] = scope;
        // what the server said when it drew the list holds for its later requests
        if (HasNoParentMark(rq)) carried[ReflectionMapper.NoParentMarker] = GetState(rq.ComponentState, ReflectionMapper.NoParentMarker);
        // back on the list: the client keeps one state for the tab, and the record's values left in
        // it would be read as the list's filters
        if (cameFrom.Length > 0 && where.Length == 0)
        {
            var record = recordTypes.OfType<Type>()
                .SelectMany(t => t.GetProperties(BindingFlags.Public | BindingFlags.Instance))
                .Select(p => Naming.CamelCase(p.Name)).ToHashSet();
            foreach (var key in state.Keys.Where(k => record.Contains(k.Split('-', 2)[0]) && !scope.ContainsKey(k)))
                carried[key] = null;
        }
        carried[InnerRouteKey] = where;
        return KeptInside(type, answer, carried, scope);
    }

    /// <summary>The crud's own page with what the next request needs, and without the commands that
    /// would tell the whole window what only happened in one of its tabs.</summary>
    private static UIIncrementDto KeptInside(Type type, UIIncrementDto answer,
        Dictionary<string, object?> carried, Dictionary<string, object?> scope) =>
        answer with
        {
            Commands = [.. answer.Commands.Where(c => c.Type is not ("SetWindowTitle" or "PushStateToHistory"))],
            Fragments =
            [
                .. answer.Fragments.Select(fragment =>
                {
                    if (fragment.Component is not ServerSideComponentDto page || page.ServerSideType != type.FullName)
                        return fragment;
                    // the list's own state names its scope as the crud's fields; a form's fields are
                    // its record's
                    var initial = page.InitialData as IReadOnlyDictionary<string, object?>;
                    var seeds = initial is { Count: > 0 } ? initial : scope;
                    return fragment with
                    {
                        Component = page with { InitialData = Over(seeds, carried) },
                        State = Over(Over(seeds, fragment.State as IReadOnlyDictionary<string, object?>), carried),
                    };
                }),
            ],
        };

    private static Dictionary<string, object?> Over(IReadOnlyDictionary<string, object?> under,
        IReadOnlyDictionary<string, object?>? over)
    {
        var merged = new Dictionary<string, object?>(under);
        foreach (var (k, v) in over ?? new Dictionary<string, object?>()) merged[k] = v;
        return merged;
    }
}
