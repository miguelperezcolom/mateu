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
/// Which properties are context ("context names") is read from the declarations: the list's own
/// properties a [Subresource] of it could fill — named like a property of the host page, like a path
/// parameter of the route table, or bound by its Context. What the route itself names (a crud under
/// customers/:customerId/orders) is the URL: the application checks it like any URL.</summary>
internal static class ScopeSeals
{
    /// <summary>The route marker (and state key) the seal travels under.</summary>
    public const string SealMarker = "_seal";

    private const string SubresourcePrefix = "_subresource/";

    private static readonly AsyncLocal<FileUploads?> CurrentSealer = new();
    private static readonly FileUploads Fallback = new([]);
    private static readonly ConcurrentDictionary<(MateuRegistry?, Type), IReadOnlySet<string>> NamesCache = new();

    /// <summary>The sealer of the request being handled (AsyncLocal: the handler is a singleton).</summary>
    public static void SetCurrent(FileUploads? sealer) => CurrentSealer.Value = sealer;

    private static FileUploads Sealer => CurrentSealer.Value ?? Fallback;

    /// <summary>Where a page embeds a list: <c>BookingPage.guests</c> (its _subresource route's names).</summary>
    public static string OriginOf(Type host, string propertyName) => host.Name + "." + Naming.CamelCase(propertyName);

    public static string Issue(Type island, string origin, IReadOnlyDictionary<string, object?> scope) =>
        Sealer.IssueSeal(island.FullName!, origin, scope, Sealer.Caller());

    /// <summary>What an island's page fixes: the state it starts with, but its own markers.</summary>
    public static Dictionary<string, object?> ScopeOfInitial(IReadOnlyDictionary<string, object?> initial) =>
        initial.Where(e => !e.Key.StartsWith('_') && e.Value is not null).ToDictionary(e => e.Key, e => e.Value);

    /// <summary>The wire names of <paramref name="type"/>'s properties a [Subresource] of it could fill.</summary>
    public static IReadOnlySet<string> ContextNames(Type type, IEnumerable<PropertyInfo> own)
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
                    if (p.GetCustomAttribute<SubresourceAttribute>(true) is not { } marker
                        || !p.PropertyType.IsAssignableFrom(type)) continue;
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
        return hosts;
    }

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

    /// <summary>The seal a request carries: in its state (its route's, folded), or its host's route.</summary>
    public static string? TokenOf(RunActionRqDto rq) =>
        QueryValue(rq.Route, SealMarker)
        ?? (rq.ComponentState.TryGetValue(SealMarker, out var v) ? v switch
        {
            string s when s.Length > 0 => s,
            JsonElement { ValueKind: JsonValueKind.String } el => el.GetString(),
            _ => null,
        } : null)
        ?? QueryValue(RoutedTabs.RequestRoute, SealMarker);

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
        if (names.Count == 0) return null;
        var origin = SubresourceOrigin(rq);
        if (TokenOf(rq) is { } token)
        {
            var seal = Sealer.OpenSeal(token, Sealer.Caller());
            if (seal is null || seal.IslandType != type.FullName || (origin is not null && seal.Origin != origin))
                throw new MateuForbiddenException($"Forbidden: {type.FullName} with a seal that is not its own");
            return names.ToDictionary(n => n, n => seal.Scope.GetValueOrDefault(n));
        }
        if (embedded || origin is not null
                     || RoutedTabs.RequestRoute?.Contains(ReflectionMapper.EmbeddedMarker, StringComparison.Ordinal) == true
                     || !HasOwnRoute(type))
            throw new MateuForbiddenException($"Forbidden: {type.FullName} without the seal of its page");
        return names.ToDictionary(n => n, _ => (object?)null);
    }

    /// <summary>The values a seal fixed, without the unset ones.</summary>
    public static Dictionary<string, object?> Sealed(Dictionary<string, object?>? fixedScope) =>
        (fixedScope ?? []).Where(e => e.Value is not null and not JsonElement { ValueKind: JsonValueKind.Null })
            .ToDictionary(e => e.Key, e => e.Value);
}
