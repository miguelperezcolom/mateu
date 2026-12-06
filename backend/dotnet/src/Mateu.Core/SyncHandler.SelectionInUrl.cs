using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// The selection of a page that selects in place (CollectionDetail's item, GeneralOverview's record)
// kept in the page's URL as a query parameter — /hotels?item=h2 — so a reload, a shared link or
// Back/forward land on the same selection (mirrors Java's orchestrators.SelectionInUrl): selecting
// pushes the URL (PushStateToHistory), a route LOAD reads it back.
internal sealed partial class SyncHandler
{
    /// <summary>The route of the request being handled as it arrived, query included.</summary>
    private static readonly AsyncLocal<string?> RequestRouteWithQuery = new();

    private static string? RouteWithQuery(RunActionRqDto rq) => RequestRouteWithQuery.Value ?? rq.Route;

    private static bool IsRouteLoad(RunActionRqDto rq) =>
        string.IsNullOrWhiteSpace(rq.ActionId) || rq.ActionId == "__load__";

    /// <summary>On a route load, the selection the page's URL names: the request's own query, else
    /// the query the route carries. Applied over whatever the state says.</summary>
    private void ApplySelectionFromUrl(object instance, RunActionRqDto rq)
    {
        if (!IsRouteLoad(rq)) return;
        if (instance is ICollectionDetail collectionDetail
            && FromUrl(rq, ICollectionDetail.UrlParameter) is { } item)
            collectionDetail.Select(item);
        if (instance is IGeneralOverview overview
            && FromUrl(rq, IGeneralOverview.UrlParameter) is { } record)
            overview.Record = record;
    }

    private string? FromUrl(RunActionRqDto rq, string name)
    {
        try
        {
            if (RequestQuery?.Invoke() is { } query && query.TryGetValue(name, out var value)
                && !string.IsNullOrWhiteSpace(value))
                return value;
        }
        catch (InvalidOperationException)
        {
            // no request query here: the route's is read below
        }
        var route = RouteWithQuery(rq) ?? "";
        var at = route.IndexOf('?');
        if (at < 0) return null;
        foreach (var pair in route[(at + 1)..].Split('&'))
        {
            var eq = pair.IndexOf('=');
            if (Decode(eq < 0 ? pair : pair[..eq]) != name) continue;
            var found = eq < 0 ? "" : Decode(pair[(eq + 1)..]);
            return string.IsNullOrWhiteSpace(found) ? null : found;
        }
        return null;
    }

    /// <summary>The page's URL with <paramref name="name"/> set to <paramref name="value"/>, every
    /// other query parameter kept as it was.</summary>
    internal static string UrlWith(string? route, string name, string value)
    {
        route ??= "";
        var at = route.IndexOf('?');
        var path = at < 0 ? route : route[..at];
        var kept = new List<string>();
        if (at >= 0)
            foreach (var pair in route[(at + 1)..].Split('&'))
            {
                if (pair.Length == 0) continue;
                var eq = pair.IndexOf('=');
                if (Decode(eq < 0 ? pair : pair[..eq]) != name) kept.Add(pair);
            }
        kept.Add(Uri.EscapeDataString(name) + "=" + Uri.EscapeDataString(value));
        return path + "?" + string.Join("&", kept);
    }

    /// <summary>The answer with the selection written into the page's URL — the PushStateToHistory
    /// first, as Java's request-level updateUrl puts it.</summary>
    private static UIIncrementDto WithSelectionInUrl(UIIncrementDto answer, RunActionRqDto rq, string name, string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return answer;
        var push = new UICommandDto(Target(rq), "PushStateToHistory", UrlWith(RouteWithQuery(rq), name, value));
        return answer with { Commands = [push, .. answer.Commands] };
    }

    private static string Decode(string text)
    {
        try { return Uri.UnescapeDataString(text.Replace('+', ' ')); }
        catch (UriFormatException) { return text; }
    }
}
