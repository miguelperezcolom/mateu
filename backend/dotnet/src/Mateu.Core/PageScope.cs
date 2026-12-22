using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>What a page says a list it embeds is about comes from the page's address and from the
/// server, never from the request.
///
/// <see cref="ScopeSeals"/> binds a list to the page that drew it. The page itself is drawn from a
/// request too: its address (<c>/bookings/7</c>) and the state the browser holds, which used to win over
/// the address — so a request for <c>/bookings/7</c> naming another booking in its state drew the page,
/// and sealed its lists, for that other booking, while whoever checked the address had seen 7. For the
/// properties of a page that say what a list it embeds is about (<see cref="Feeding"/>), and only for
/// those, a value is taken from the first of:
/// <list type="bullet">
/// <item>the page's own seal (<c>_pageSeal</c>, in the state the server answered): what the server itself
/// set, for this caller; over the address only when the page was drawn at this address;</item>
/// <item>the address: the path parameters of the route (its query string, for a property the user cannot
/// edit);</item>
/// <item>a property the user can edit: the request — it is what the user typed;</item>
/// <item>a property the user cannot edit ([ReadOnly], [Hidden]): what the page itself says. When it says
/// nothing and the request claims a value, the request is refused: a list with no parent may list
/// all.</item>
/// </list></summary>
internal sealed class PageScope
{
    /// <summary>The state key a page's seal travels under.</summary>
    public const string PageSeal = "_pageSeal";

    private static readonly ConcurrentDictionary<Type, IReadOnlyDictionary<string, bool>> Cache = new();

    private readonly Type _type;
    private readonly List<string[]> _claims = [];

    /// <summary>The state the page may be bound from.</summary>
    public Dictionary<string, object?> State { get; }

    /// <summary>The wire names of <paramref name="type"/>'s properties that say what a list it embeds is
    /// about → whether the user cannot edit them. Empty for a page that embeds none.</summary>
    public static IReadOnlyDictionary<string, bool> Feeding(Type type) => Cache.GetOrAdd(type, t =>
    {
        PropertyInfo[] properties;
        try { properties = t.GetProperties(BindingFlags.Public | BindingFlags.Instance); }
        catch (Exception) { return new Dictionary<string, bool>(); }
        var named = new HashSet<string>();
        foreach (var p in properties.Where(IsList))
        {
            named.UnionWith(ScopeSeals.SimpleOwnNames(p.PropertyType));
            foreach (var binding in p.GetCustomAttribute<SubresourceAttribute>(true)?.Context ?? [])
                named.Add(binding.Split('=', 2)[^1].Trim());
        }
        var readOnly = t.GetCustomAttribute<ReadOnlyAttribute>() is not null;
        return properties.Where(p => !IsList(p) && named.Contains(Naming.CamelCase(p.Name)))
            .GroupBy(p => Naming.CamelCase(p.Name))
            .ToDictionary(g => g.Key, g => readOnly || g.First().Find<ReadOnlyAttribute>() is not null
                                                    || g.First().Find<HiddenAttribute>() is { Value: "" });
    });

    private static bool IsList(PropertyInfo p) =>
        p.GetCustomAttribute<SubresourceAttribute>(true) is not null || ReflectionMapper.IsOrchestratorType(p.PropertyType);

    /// <summary><paramref name="type"/> and the sections it nests that embed a list, each with where it is
    /// and its state.</summary>
    private static IEnumerable<(Type Type, string[] Path, IReadOnlyDictionary<string, object?> State)> Levels(
        Type type, IReadOnlyDictionary<string, object?> state, string[] path, Type[] within)
    {
        if (Feeding(type).Count > 0) yield return (type, path, state);
        foreach (var p in ReflectionMapper.EditableProperties(type))
        {
            if (p.PropertyType == type || within.Contains(p.PropertyType) || IsList(p)
                || !ReflectionMapper.IsNestedFormPropertyType(p)) continue;
            var key = Naming.CamelCase(p.Name);
            foreach (var level in Levels(p.PropertyType, NestedState(state, key), [.. path, key], [.. within, type]))
                yield return level;
        }
    }

    private static Dictionary<string, object?> NestedState(IReadOnlyDictionary<string, object?> state, string key)
    {
        var nested = SyncHandler.AsStateMap(state.GetValueOrDefault(key)) ?? [];
        foreach (var (k, v) in state)
            if (k.StartsWith(key + "-", StringComparison.Ordinal)) nested[k[(key.Length + 1)..]] = v;
        return nested;
    }

    private static string? Text(object? value) => value switch
    {
        null or JsonElement { ValueKind: JsonValueKind.Null or JsonValueKind.Undefined } => null,
        IFormattable f => f.ToString(null, System.Globalization.CultureInfo.InvariantCulture),
        _ => value.ToString(),
    };

    private static bool Says(object? value) => Text(value) is { Length: > 0 } and not "0";

    public PageScope(Type type, IReadOnlyDictionary<string, object?> state, IReadOnlyDictionary<string, object?> address,
        string? route, IReadOnlyDictionary<string, string>? query = null)
    {
        _type = type;
        State = state.ToDictionary(e => e.Key, e => e.Value);
        var levels = Levels(type, state, [], []).ToList();
        if (levels.Count == 0) return;
        var sealer = ScopeSeals.Sealer;
        var seal = Text(state.GetValueOrDefault(PageSeal)) is { } token ? sealer.OpenSeal(token, sealer.Caller()) : null;
        if (seal is not null && (seal.IslandType != type.FullName
                                 || !seal.Origin.StartsWith(ScopeSeals.PageOrigin, StringComparison.Ordinal))) seal = null;
        var here = seal?.Origin == ScopeSeals.PageOrigin + PathOf(route);
        foreach (var level in levels)
            foreach (var (name, locked) in Feeding(level.Type))
            {
                var key = string.Join("-", level.Path.Append(name));
                var addressed = level.Path.Length == 0 && address.ContainsKey(name);
                if (seal is not null && seal.Scope.TryGetValue(key, out var own) && (here || !addressed)) Put(level.Path, name, own);
                else if (addressed) Put(level.Path, name, address[name]);
                else if (locked && level.Path.Length == 0 && query?.GetValueOrDefault(name) is { Length: > 0 } asked) Put(level.Path, name, asked);
                else if (locked)
                {
                    if (Says(level.State.GetValueOrDefault(name))) _claims.Add([.. level.Path, name]);
                    Put(level.Path, name, null);
                }
            }
    }

    private static string PathOf(string? route) => MateuRegistry.Normalize((route ?? "").Split('?')[0]);

    private void Put(string[] path, string name, object? value)
    {
        IDictionary<string, object?> level = State;
        for (var i = 0; i < path.Length; i++)
        {
            level.Remove(string.Join("-", path[i..].Append(name)));
            var nested = SyncHandler.AsStateMap(level.TryGetValue(path[i], out var held) ? held : null);
            if (nested is null && value is null) return;
            level[path[i]] = nested ??= [];
            level = nested;
        }
        level.Remove(name);
        if (value is not null) level[name] = value;
    }

    /// <summary>Refuses the request when it claims a value the page itself does not say.</summary>
    public void Check(object instance)
    {
        foreach (var claim in _claims)
        {
            object? value = instance;
            foreach (var step in claim)
                value = value?.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance)
                    .FirstOrDefault(p => Naming.CamelCase(p.Name) == step && p.CanRead)?.GetValue(value);
            if (!Says(value))
                throw new MateuForbiddenException(
                    $"Forbidden: {_type.FullName}: the request says '{string.Join("-", claim)}', which only the page can");
        }
    }

    /// <summary>A page with the seal of its own values, from the state it is answered with: those its
    /// address does not say.</summary>
    public static ComponentDto Sealed(ComponentDto component, RunActionRqDto rq)
    {
        if (component is not ServerSideComponentDto { InitialData: IReadOnlyDictionary<string, object?> { Count: > 0 } initial } page)
            return component;
        var (routes, registry) = RoutedTabs.Tables;
        if (registry?.TypeByName(page.ServerSideType) is not { } type) return component;
        var scope = new Dictionary<string, object?>();
        var address = Address(routes, rq);
        foreach (var level in Levels(type, initial, [], []))
            foreach (var (name, locked) in Feeding(level.Type))
            {
                var value = level.State.GetValueOrDefault(name);
                if (!Says(value)) continue;
                if (level.Path.Length == 0 && address.TryGetValue(name, out var named) ? Text(named) == Text(value) : !locked) continue;
                scope[string.Join("-", level.Path.Append(name))] = value;
            }
        if (scope.Count == 0) return component;
        var sealer = ScopeSeals.Sealer;
        var seal = sealer.IssueSeal(type.FullName!, ScopeSeals.PageOrigin + PathOf(rq.Route), scope, sealer.Caller());
        return page with { InitialData = new Dictionary<string, object?>(initial) { [PageSeal] = seal } };
    }

    /// <summary>The path parameters of the request's route, where the type it names is mounted.</summary>
    public static IReadOnlyDictionary<string, object?> Address(RouteRegistry? routes, RunActionRqDto rq)
    {
        var address = new Dictionary<string, object?>();
        if (routes?.Match(RoutedTabs.MountOf(routes, rq.Route, rq.ServerSideType) ?? rq.Route) is not { } match) return address;
        foreach (var (k, v) in match.PathParams) address[k] = v;
        foreach (var (k, v) in match.Entry.FixedParams) address[k] = v;
        return address;
    }

    /// <summary><paramref name="record"/> with what the STORED one says its lists are about, whatever the
    /// page's state said.</summary>
    public static void KeepStored(object record, IReadOnlyDictionary<string, object?> stored)
    {
        foreach (var p in record.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance))
            if (p.CanWrite && stored.TryGetValue(Naming.CamelCase(p.Name), out var value)) p.SetValue(record, value);
    }

    /// <summary>What <paramref name="record"/> says its lists are about, before a page's state is bound over it.</summary>
    public static Dictionary<string, object?> Said(object record) =>
        record.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.CanRead && Feeding(record.GetType()).ContainsKey(Naming.CamelCase(p.Name)))
            .ToDictionary(p => Naming.CamelCase(p.Name), p => p.GetValue(record));
}
