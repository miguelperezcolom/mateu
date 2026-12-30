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
// field, so without it Create would not know which record its rows belong to and Cancel would lose the
// page's scope (Java's RoutedPage + CrudNavigationAdjuster, Python's island_lists).
internal sealed partial class SyncHandler
{
    /// <summary>Where inside the crud the page is: "" (the listing), /new, /{id}, /{id}/edit.</summary>
    private const string InnerRouteKey = "_islandRoute";

    /// <summary>What the host page fixes of the crud, in the state of the crud's own pages.</summary>
    private const string PageScopeKey = "_pageScope";

    /// <summary>The properties an orchestrator declares itself (never the framework's), by wire name:
    /// the ones the page it is embedded in may fix.</summary>
    internal static IEnumerable<PropertyInfo> OwnProperties(Type type) =>
        type.GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Concat(OwnBaseProperties(type))
            .Where(p => p.CanWrite && p.GetIndexParameters().Length == 0);

    /// <summary>A sealer of its own when the host gives none (tests, a bare handler): the
    /// MATEU_UPLOADS_SECRET, else one per process, and the caller of the request.</summary>
    private FileUploads DefaultSeals => _defaultSeals ??= new FileUploads([], null,
        () => FileUploads.CallerHash(identity?.Invoke()?.Name ?? Principal?.Invoke(), identity?.Invoke()));

    private FileUploads? _defaultSeals;

    /// <summary>What the page it is embedded in fixes of an orchestrator (its booking: whose rows it
    /// lists): the page's seal (<see cref="ScopeSeals"/>; a request it does not cover is refused before
    /// the orchestrator is used). One none of whose properties is any page's context is seeded from
    /// the request state when <paramref name="hydrate"/>, as before.</summary>
    private static void ApplyScope(object orchestrator, RunActionRqDto rq, bool hydrate)
    {
        var type = orchestrator.GetType();
        var fixedScope = ScopeSeals.FixedScope(type, OwnProperties(type), rq, IslandFlags(rq).Embedded);
        if (fixedScope is not null) SetScope(orchestrator, fixedScope, clear: false);
        PageScope.OfList(type, fixedScope);
        // the properties that are no page's context: the address names them, else (hydrate) the request state
        var address = PageScope.Current?.Address;
        foreach (var p in OwnProperties(type))
        {
            var name = Naming.CamelCase(p.Name);
            if (fixedScope?.ContainsKey(name) == true || !p.CanRead) continue;
            var addressed = address?.GetValueOrDefault(name);
            // a number the address names is not given yet while it is zero
            if (p.GetValue(orchestrator) is { } has && (addressed is null || !PageScope.DeclaresNothing(has))) continue;
            if ((addressed ?? (hydrate ? GetState(rq.ComponentState, name) : null)) is { } raw)
                SetSimple(p, orchestrator, raw);
        }
    }

    /// <summary><paramref name="record"/>, about to be saved, under the parent the list
    /// <paramref name="type"/> is of: what its page sealed, or its route says
    /// (<c>cust/:bookingId/orders</c>), whatever the record's form does.</summary>
    private static void UnderParent(Type type, object record, RunActionRqDto rq, bool stored)
    {
        var own = OwnProperties(type).Select(p => Naming.CamelCase(p.Name)).ToHashSet();
        var parent = (PageScope.Current?.Address ?? new Dictionary<string, object?>()).Where(e => own.Contains(e.Key))
            .ToDictionary(e => e.Key, e => e.Value);
        foreach (var (p, v) in RoutedTabs.ScopeValuesFor(type)) parent[Naming.CamelCase(p.Name)] = v;
        foreach (var (name, value) in ScopeSeals.Sealed(ScopeSeals.FixedScope(type, OwnProperties(type), rq, IslandFlags(rq).Embedded)))
            parent[name] = value;
        // the parent's id (cust/:id/orders) is never the record's own
        if (EntityIds.PropertyOf(record.GetType()) is { } itsId) parent.Remove(Naming.CamelCase(itsId.Name));
        foreach (var p in record.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance))
            if (p.CanWrite && parent.TryGetValue(Naming.CamelCase(p.Name), out var value) && value is not null
                // the parent of one that has it already is not to be changed by opening it under another; a zero or an
                // empty text is one too, but in a record that is new
                && (ActionGuard.MayWrite(p) || p.GetValue(record) is not { } has || (!stored && PageScope.DeclaresNothing(has)))) SetSimple(p, record, value);
    }

    /// <summary>The context properties set to what the seal fixed; an unsealed one is cleared when
    /// <paramref name="clear"/> (the request bound it), else left as the route set it.</summary>
    private static void SetScope(object orchestrator, Dictionary<string, object?> fixedScope, bool clear)
    {
        foreach (var p in OwnProperties(orchestrator.GetType()))
        {
            if (!fixedScope.TryGetValue(Naming.CamelCase(p.Name), out var value)) continue;
            if (value is null or JsonElement { ValueKind: JsonValueKind.Null })
            {
                if (clear && p.CanWrite && (!p.PropertyType.IsValueType || Nullable.GetUnderlyingType(p.PropertyType) is not null))
                    p.SetValue(orchestrator, null);
                continue;
            }
            SetSimple(p, orchestrator, value);
        }
    }

    /// <summary>The own properties the host gave a value: carried by the page, else (the island's
    /// first load) the ones its initial data brings. What the page carries wins over a form field of
    /// the same name.</summary>
    private static Dictionary<string, object?> ScopeOf(Type type, RunActionRqDto rq)
    {
        if (ScopeSeals.FixedScope(type, OwnProperties(type), rq, IslandFlags(rq).Embedded) is { } fixedScope)
            return ScopeSeals.Sealed(fixedScope);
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
        if (OfNoParent(type, baseRoute, rq) is { } nothing) return nothing;
        if (!IslandFlags(rq).Embedded) return inner(rq);
        var root = baseRoute.TrimEnd('/');
        var scope = ScopeOf(type, rq);
        var seal = ScopeSeals.TokenOf(rq);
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
                      + (scope.Count > 0 ? "&" + ReflectionMapper.ScopeMarker + "=" + string.Join(",", scope.Keys) : "")
                      + (seal is not null ? "&" + ScopeSeals.SealMarker + "=" + Uri.EscapeDataString(seal) : "");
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
        var shown = ScopeSeals.Readable(type, scope);
        if (shown.Count > 0) carried[PageScopeKey] = shown;
        if (seal is not null) carried[ScopeSeals.SealMarker] = seal;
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
        return KeptInside(type, answer, carried, shown);
    }

    /// <summary>The answer of a list with no parent (its seal says so, whatever else the request carries: a
    /// record still being created, a page that gives it an empty one): no rows, and nothing to do in it. Its
    /// store is not asked. Null for any other list, and for the list's own drawing.</summary>
    private UIIncrementDto? OfNoParent(Type type, string baseRoute, RunActionRqDto rq)
    {
        var route = MateuRegistry.Normalize((rq.Route ?? "").Split('?')[0]);
        // a list with no route of its own answers on _subresource/<page>/<property>
        var home = route.StartsWith("_subresource/", StringComparison.Ordinal)
            ? string.Join('/', route.Split('/').Take(3))
            : MateuRegistry.Normalize(baseRoute);
        var inside = route != home && route.StartsWith(home.Length > 0 ? home + "/" : "", StringComparison.Ordinal);
        if ((string.IsNullOrEmpty(rq.ActionId) && !inside) || ScopeSeals.NoParent(type, rq) is not { } why) return null;
        if (rq.ActionId != "search")
            return MapResult(new Message(_mapper.Translate(why == PageScope.NotStored ? "Save the record first" : "There is no record to work on here."), MessageVariant.Info), rq);
        var page = new Dictionary<string, object?>
        {
            ["content"] = Array.Empty<object>(), ["pageSize"] = PageableOf(rq).Size, ["pageNumber"] = 0, ["totalElements"] = 0,
        };
        return UIIncrementDto.Of(fragments: [new UIFragmentDto(Target(rq), null, null,
            new Dictionary<string, object?> { ["crud"] = new Dictionary<string, object?> { ["page"] = page } }, "Replace", null)]);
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
