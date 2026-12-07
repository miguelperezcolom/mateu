using System.Reflection;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>An app's DEFAULT colour scheme (<c>[App(DefaultColorScheme)]</c>, YAML
/// <c>defaultColorScheme:</c>) on the wire and on the served page (Java's
/// io.mateu.core.infra.ColorSchemes). The page carries it as
/// <c>&lt;meta name="mateu-color-scheme" content="dark"&gt;</c> right after <c>&lt;head&gt;</c>,
/// ahead of the renderer's early theme script, which paints that scheme before the first frame
/// unless the user stored a choice of their own. <see cref="ColorScheme.System"/> writes nothing.</summary>
internal static class ColorSchemes
{
    /// <summary>The name of the meta tag that carries the app's default scheme.</summary>
    public const string Meta = "mateu-color-scheme";


    /// <summary>"light" / "dark", or null for System / undeclared.</summary>
    public static string? WireValue(ColorScheme? scheme) => scheme switch
    {
        ColorScheme.Light => "light",
        ColorScheme.Dark => "dark",
        _ => null,
    };

    /// <summary>A YAML <c>defaultColorScheme:</c> value ("light" / "dark", any case) on the wire;
    /// "system", blank or anything else → null.</summary>
    public static string? FromText(string? text) => text?.Trim().ToLowerInvariant() switch
    {
        "light" => "light",
        "dark" => "dark",
        _ => null,
    };

    /// <summary>The scheme the app mounted at a path declares: its [App(DefaultColorScheme)], else
    /// (no app class) its YAML app shell's <c>defaultColorScheme:</c>; null = the device's.</summary>
    public static string? Of(Type? appType, IDictionary<object, object>? shell = null)
    {
        if (appType is not null) return WireValue(appType.GetCustomAttribute<AppAttribute>()?.DefaultColorScheme);
        return shell is not null && shell.TryGetValue("defaultColorScheme", out var raw) ? FromText(raw?.ToString()) : null;
    }

    /// <summary><paramref name="html"/> with the <c>mateu-color-scheme</c> meta right after
    /// <c>&lt;head&gt;</c> (before any script); unchanged for a null scheme, a page without
    /// <c>&lt;head&gt;</c>, or one that already has it.</summary>
    public static string Head(string html, string? scheme)
    {
        if (html is null || scheme is null || html.Contains("name=\"" + Meta + "\"", StringComparison.Ordinal)) return html!;
        if (scheme is not ("light" or "dark")) return html;
        var end = HeadOpenEnd(html);
        if (end < 0) return html;
        return html[..end] + "<meta name=\"" + Meta + "\" content=\"" + scheme + "\">" + html[end..];
    }

    /// <summary>The index just past the first <c>&lt;head&gt;</c> / <c>&lt;head …&gt;</c> open tag,
    /// or -1 — a plain scan (a backtracking regex over page input was flagged as a ReDoS risk).</summary>
    internal static int HeadOpenEnd(string html)
    {
        for (var at = html.IndexOf("<head", StringComparison.Ordinal); at >= 0;
             at = html.IndexOf("<head", at + 5, StringComparison.Ordinal))
        {
            if (at + 5 >= html.Length) return -1;
            var next = html[at + 5];
            if (next == '>') return at + 6;
            if (char.IsWhiteSpace(next))
            {
                var close = html.IndexOf('>', at + 5);
                return close < 0 ? -1 : close + 1;
            }
        }
        return -1;
    }
}
