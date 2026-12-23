using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>What a page fixes for a list it embeds is SEALED by the server, never taken from the
/// browser.
///
/// A [Subresource] list is given its parent as context ({ bookingId: 7 }): the list's store reads it
/// to know whose rows it lists, and whose a new row is. The list is a separate island and the browser
/// sends that context back with each of its requests, so a request could name another parent. Now the
/// page seals the context when it draws the list (<c>_seal</c>, in the island's route and its initial
/// data: an HMAC with the upload tickets' secret over the list's type, where the page embeds it, the
/// values and the caller, valid for a working day), and every request of the list is checked against
/// it before the list is built:
/// <list type="bullet">
/// <item>a valid seal: the context properties take the sealed values, whatever the request says;</item>
/// <item>a missing, tampered, expired or foreign seal on a request of the island: refused (403), and
/// the list's store is never called;</item>
/// <item>the list on a page of its own (its menu route): its context properties are NOT taken from the
/// request; a list with no route of its own is reachable only through a sealed island.</item>
/// </list>
/// Which properties are context ("context names"): for a [Subresource], the list's own properties it
/// could fill — named like a property of the host page, like a path parameter of the route table, or
/// bound by its Context; for a list a page HOLDS in a property, every simple property of its own, for
/// the page may seed any. They are read from the declarations AND from what the pages of this process
/// sealed: a page the declarations do not lead to is known from the moment it is drawn. With a seal,
/// what it carries is enforced whatever is known.
///
/// What the route itself names (a crud under customers/:customerId/orders) is the URL: the application
/// checks it like any URL.</summary>
internal static class ScopeSeals
{
    /// <summary>The route marker (and state key) the seal travels under.</summary>
    public const string SealMarker = "_seal";

    /// <summary>The origin of a PAGE's own seal (<see cref="PageScope"/>): it opens no list.</summary>
    public const string PageOrigin = "_page:";

    private const string SubresourcePrefix = "_subresource/";

    private static readonly AsyncLocal<FileUploads?> CurrentSealer = new();
    private static readonly FileUploads Fallback = new([]);
    private static readonly ConcurrentDictionary<(MateuRegistry?, Type), IReadOnlySet<string>> NamesCache = new();

    /// <summary>The context names the pages this process drew showed, whatever the declarations say.</summary>
    private static readonly ConcurrentDictionary<Type, ConcurrentDictionary<string, bool>> Drawn = new();

    /// <summary>The sealer of the request being handled (AsyncLocal: the handler is a singleton).</summary>
    public static void SetCurrent(FileUploads? sealer) => CurrentSealer.Value = sealer;

    internal static FileUploads Sealer => CurrentSealer.Value ?? Fallback;

    /// <summary>Where a page embeds a list: <c>BookingPage.guests</c> (its _subresource route's names).</summary>
    public static string OriginOf(Type host, string propertyName) => host.Name + "." + Naming.CamelCase(propertyName);

    /// <summary><paramref name="subresource"/>: the page gives the list its context; else the page
    /// holds it, and may have seeded any of its properties.</summary>
    public static string? Issue(Type island, string origin, IReadOnlyDictionary<string, object?> scope, bool subresource, object host,
        IEnumerable<string>? hidden = null)
    {
        var drawn = Drawn.GetOrAdd(island, _ => new ConcurrentDictionary<string, bool>());
        foreach (var name in subresource ? SimpleOwnNames(island).Where(scope.ContainsKey) : Seedable(island))
            drawn[name] = true;
        // whatever filled a page that did not come through PageScope may have been the request: no seal, and
        // the list answers 403
        if (!PageScope.Vouched(host)) return null;
        // a list: an editable view saved with its host is saved with a new one too
        if (!typeof(IEditableView).IsAssignableFrom(island)
            && PageScope.NoParent(host, island, scope) is { } why)
            scope = new Dictionary<string, object?>(scope) { [UnbornMark] = why };
        return Sealer.IssueSeal(island.FullName!, origin, scope, Sealer.Caller(), unreadable: [.. ReadableValues.Unreadable(island), .. hidden ?? []]);
    }

    /// <summary>What a page that HOLDS <paramref name="type"/> makes context of it: any property it can
    /// seed. Not for an editable view: on a page of its own its properties are that page's context, which
    /// its state carries; inside a page the seal says them all the same.</summary>
    private static IEnumerable<string> Seedable(Type type) =>
        typeof(IEditableView).IsAssignableFrom(type) ? [] : SimpleOwnNames(type);

    /// <summary>Whether <paramref name="type"/> is an island whose own properties say what it is about:
    /// a crud, a listing, an editable view. Not a master-detail (its properties are what it shows) nor
    /// a view that edits ITSELF (its properties are what the user types).</summary>
    public static bool IsScoped(Type type)
    {
        if (!ReflectionMapper.IsOrchestratorType(type) || typeof(IMasterDetailView).IsAssignableFrom(type)) return false;
        for (var c = type.BaseType; c is not null && typeof(IEditableView).IsAssignableFrom(c); c = c.BaseType)
            if (c.IsGenericType && c.GetGenericArguments().Any(model => model != typeof(object) && model.IsAssignableFrom(type)))
                return false;
        return true;
    }

    private static readonly ConcurrentDictionary<Type, IReadOnlySet<string>> SimpleOwn = new();

    /// <summary>The wire names of the own properties a page can seed.</summary>
    internal static IReadOnlySet<string> SimpleOwnNames(Type type) => SimpleOwn.GetOrAdd(type, t =>
        !IsScoped(t) ? new HashSet<string>() : SyncHandler.OwnProperties(t).Where(p =>
        {
            var value = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
            return value == typeof(string) || value.IsPrimitive || value == typeof(decimal) || value.IsEnum;
        }).Select(p => Naming.CamelCase(p.Name)).ToHashSet());

    /// <summary>What an island's page fixes: the state it starts with, but its own markers.</summary>
    public static Dictionary<string, object?> ScopeOfInitial(IReadOnlyDictionary<string, object?> initial) =>
        initial.Where(e => !e.Key.StartsWith('_') && e.Value is not null).ToDictionary(e => e.Key, e => e.Value);

    /// <summary>The wire names of <paramref name="type"/>'s properties a page that embeds it could fix.</summary>
    public static IReadOnlySet<string> ContextNames(Type type, IEnumerable<PropertyInfo> own)
    {
        var declared = DeclaredNames(type, own);
        return Drawn.TryGetValue(type, out var drawn) ? declared.Concat(drawn.Keys).ToHashSet() : declared;
    }

    private static IReadOnlySet<string> DeclaredNames(Type type, IEnumerable<PropertyInfo> own)
    {
        var (routes, registry) = RoutedTabs.Tables;
        return NamesCache.GetOrAdd((registry, type), _ =>
        {
            var ownNames = own.Select(p => Naming.CamelCase(p.Name)).ToHashSet();
            var parameters = new HashSet<string>();
            foreach (var entry in routes?.Authored().Routes ?? [])
                foreach (var segment in entry.Route.Split('/'))
                    if (segment.StartsWith(':')) parameters.Add(segment[1..]);
            var names = new HashSet<string>();
            foreach (var host in Hosts(registry, routes))
            {
                PropertyInfo[] props;
                try { props = host.GetProperties(BindingFlags.Public | BindingFlags.Instance); }
                catch (Exception) { continue; }
                foreach (var p in props)
                {
                    if (!p.PropertyType.IsAssignableFrom(type)) continue;
                    if (p.GetCustomAttribute<SubresourceAttribute>(true) is not { } marker)
                    {
                        // a page that HOLDS the list seeds its properties: any of them
                        if (p.PropertyType.Assembly != typeof(SubresourceAttribute).Assembly && IsScoped(p.PropertyType))
                            names.UnionWith(Seedable(type));
                        continue;
                    }
                    var candidates = new HashSet<string>(parameters);
                    foreach (var hp in props) if (hp != p) candidates.Add(Naming.CamelCase(hp.Name));
                    foreach (var binding in marker.Context ?? []) candidates.Add(binding.Split('=', 2)[0].Trim());
                    names.UnionWith(ownNames.Intersect(candidates));
                }
            }
            return names;
        });
    }

    private static IEnumerable<Type> Hosts(MateuRegistry? registry, RouteRegistry? routes)
    {
        if (registry is null) return [];
        var hosts = new HashSet<Type>(registry.ScannedTypes);
        foreach (var entry in routes?.Authored().Routes ?? [])
            if (entry.ViewModel is { } vm && registry.TypeByName(vm) is { } t) hosts.Add(t);
        // and what they lead to, wherever it is declared: what their properties nest, the records and
        // forms of their cruds (a library of models is no assembly the application registers)
        var pending = new Stack<Type>(hosts);
        while (pending.Count > 0)
            foreach (var next in LeadsTo(pending.Pop()))
                if (hosts.Add(next)) pending.Push(next);
        return hosts;
    }

    private static IEnumerable<Type> LeadsTo(Type type)
    {
        PropertyInfo[] properties;
        try { properties = type.GetProperties(BindingFlags.Public | BindingFlags.Instance); }
        catch (Exception) { yield break; }
        var named = properties.Select(p => p.PropertyType).ToList();
        for (var c = type.BaseType; c is not null; c = c.BaseType) named.Add(c);
        named.AddRange(type.GetInterfaces());
        foreach (var t in named)
        {
            if (t.HasElementType && t.GetElementType() is { } element && IsModel(element)) yield return element;
            foreach (var argument in t.GetGenericArguments())
                if (IsModel(argument)) yield return argument;
            if (IsModel(t)) yield return t;
        }
    }

    private static bool IsModel(Type t) =>
        t is { IsClass: true, IsGenericParameter: false } && t.Assembly != typeof(SubresourceAttribute).Assembly
        && t.Namespace is not "System" && t.Namespace?.StartsWith("System.", StringComparison.Ordinal) != true
        && t.Namespace?.StartsWith("Microsoft.", StringComparison.Ordinal) != true;

    private static string? QueryValue(string? route, string key)
    {
        var q = route?.IndexOf('?') ?? -1;
        if (route is null || q < 0) return null;
        foreach (var pair in route[(q + 1)..].Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var parts = pair.Split('=', 2);
            if (parts[0] == key && parts.Length == 2 && parts[1].Length > 0) return Uri.UnescapeDataString(parts[1]);
        }
        return null;
    }

    /// <summary>The seal a request carries, or null.</summary>
    public static string? TokenOf(RunActionRqDto rq) => TokensOf(rq).FirstOrDefault();

    /// <summary>The seals a request carries: its state's (its route's, folded), its route's, its host's
    /// route's.</summary>
    private static List<string> TokensOf(RunActionRqDto rq)
    {
        var state = rq.ComponentState.TryGetValue(SealMarker, out var v) ? v switch
        {
            string s => s,
            JsonElement { ValueKind: JsonValueKind.String } el => el.GetString(),
            _ => null,
        } : null;
        return new[] { state, QueryValue(rq.Route, SealMarker), QueryValue(RoutedTabs.RequestRoute, SealMarker) }
            .Where(t => !string.IsNullOrEmpty(t)).Select(t => t!).ToList();
    }

    /// <summary>What a seal says of a list with no parent, and why (<see cref="PageScope.NoParent"/>).</summary>
    private const string UnbornMark = "_unborn";

    /// <summary>Why the list has no parent, when the page that embeds it sealed that it has none.</summary>
    public static string? NoParent(Type type, RunActionRqDto rq) =>
        TokensOf(rq).Select(t => Sealer.OpenSeal(t, Sealer.Caller()))
            .FirstOrDefault(s => s is not null && s.IslandType == type.FullName && !s.Origin.StartsWith(PageOrigin, StringComparison.Ordinal))
            is { } seal && PageScope.Canonical(seal.Scope.GetValueOrDefault(UnbornMark)) is { Length: > 0 } why ? why : null;

    private static string? SubresourceOrigin(RunActionRqDto rq)
    {
        foreach (var route in new[] { rq.Route, RoutedTabs.RequestRoute })
        {
            var path = MateuRegistry.Normalize((route ?? "").Split('?')[0]);
            if (!path.StartsWith(SubresourcePrefix, StringComparison.Ordinal)) continue;
            var parts = path.Split('/');
            if (parts.Length >= 3) return parts[1] + "." + parts[2];
        }
        return null;
    }

    private static bool HasOwnRoute(Type type)
    {
        if (type.GetCustomAttribute<UIAttribute>() is not null) return true;
        var (routes, _) = RoutedTabs.Tables;
        return routes?.Authored().Routes.Any(e => e.ViewModel == type.FullName) == true;
    }

    /// <summary>The values <paramref name="type"/>'s context properties take for this request (wire
    /// name → value, null = left unset), or null when nothing of it is context. Throws
    /// <see cref="MateuForbiddenException"/> when the request may not reach the list as it asks to.</summary>
    public static Dictionary<string, object?>? FixedScope(Type type, IEnumerable<PropertyInfo> own,
        RunActionRqDto rq, bool embedded)
    {
        var names = ContextNames(type, own);
        var simple = SimpleOwnNames(type);
        var tokens = TokensOf(rq);
        var origin = SubresourceOrigin(rq);
        embedded = embedded || origin is not null
                            || RoutedTabs.RequestRoute?.Contains(ReflectionMapper.EmbeddedMarker, StringComparison.Ordinal) == true;
        if (names.Count == 0 && !(simple.Count > 0 && (embedded || tokens.Count > 0))) return null;
        foreach (var token in tokens)
        {
            var seal = Sealer.OpenSeal(token, Sealer.Caller());
            if (seal is null || seal.IslandType != type.FullName || (origin is not null && seal.Origin != origin)
                || seal.Origin.StartsWith(PageOrigin, StringComparison.Ordinal)) continue;
            // it has no parent: whoever answers must have answered before asking the store
            if (!string.IsNullOrEmpty(rq.ActionId) && PageScope.Canonical(seal.Scope.GetValueOrDefault(UnbornMark)).Length > 0)
                throw new MateuForbiddenException($"Forbidden: {type.FullName}: it has no parent");
            // the page took these from something the caller may not read: nothing that is drawn says them
            if (seal.Scope.GetValueOrDefault(FileUploads.HiddenMark) is string[] hidden) ReadableValues.Hide(type, hidden);
            // whatever is known of the pages that embed it: what the seal says is fixed, is
            return names.Union(simple.Where(seal.Scope.ContainsKey)).ToDictionary(n => n, n => seal.Scope.GetValueOrDefault(n));
        }
        if (names.Count == 0 && !embedded) return null; // nothing any page fixes: another view's seal says nothing
        if (embedded || !HasOwnRoute(type))
            throw new MateuForbiddenException($"Forbidden: {type.FullName} "
                + (tokens.Count > 0 ? "with a seal that is not its own" : "without the seal of its page"));
        // on a page of its own: what the route itself names (customers/:customerId/orders), else nothing
        var given = new Dictionary<string, object?>(PageScope.Current?.Address ?? new Dictionary<string, object?>());
        foreach (var (n, v) in RoutedTabs.ChainParams()) given[n] = v;
        return names.ToDictionary(n => n, n => given.GetValueOrDefault(n));
    }

    /// <summary><paramref name="state"/> as the list may be hydrated from it: its context properties take
    /// what <paramref name="fixedScope"/> says, never what the request does.</summary>
    public static Dictionary<string, object?> TrustedState(
        IReadOnlyDictionary<string, object?> state, Dictionary<string, object?>? fixedScope)
    {
        var trusted = state.Where(e => fixedScope?.ContainsKey(e.Key) != true).ToDictionary(e => e.Key, e => e.Value);
        foreach (var (name, value) in Sealed(fixedScope)) trusted[name] = value;
        return trusted;
    }

    /// <summary>The values a seal fixed, without the unset ones.</summary>
    public static Dictionary<string, object?> Sealed(Dictionary<string, object?>? fixedScope) =>
        (fixedScope ?? []).Where(e => e.Value is not null and not JsonElement { ValueKind: JsonValueKind.Null })
            .ToDictionary(e => e.Key, e => e.Value);

    /// <summary><paramref name="scope"/> as the list's own pages may carry it: without what their reader may not
    /// see, which stays in the seal (a property of the list, or one its page took from one of its own).</summary>
    public static Dictionary<string, object?> Readable(Type type, Dictionary<string, object?> scope)
    {
        var hidden = ReadableValues.Unreadable(type).ToHashSet();
        return scope.Where(e => !hidden.Contains(e.Key)).ToDictionary(e => e.Key, e => e.Value);
    }
}
