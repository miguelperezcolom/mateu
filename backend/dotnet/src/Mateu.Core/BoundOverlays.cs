using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>A dialog or drawer BOUND to the host's state (<c>Dialog { Bind = "roomRates" }</c>,
/// design/backoffice-components.md A2): it edits a copy of a sub-tree of the host's state; its Apply
/// writes the copy back into the host (left dirty until the host's own Save) and its Cancel drops it.
/// Both are the renderer's: it claims the reserved ids <see cref="Apply"/> / <see cref="Cancel"/> on
/// the overlay and never sends them. (Mirrors Java's BoundOverlays.)</summary>
internal static class BoundOverlays
{
    /// <summary>The overlay's Apply: its state written into the host's under its path.</summary>
    internal const string Apply = "bound-apply";

    /// <summary>The overlay's Cancel: closed, nothing written.</summary>
    internal const string Cancel = "bound-cancel";

    /// <summary>The dash path (<c>prices-</c>) of the nested form whose action is running, else
    /// null: a bind is relative to the level whose action opened the overlay.</summary>
    internal static readonly AsyncLocal<string?> NestedPath = new();

    /// <summary>The request's translator of Mateu's own texts (set per request by the handler).</summary>
    internal static readonly AsyncLocal<Func<string, string>?> Translator = new();

    /// <summary>The host state key prefix the overlay edits: the bind relative to the running level,
    /// dots read as the state's dashes. Null when the overlay is not bound.</summary>
    internal static string? PathOf(string? bind)
    {
        if (string.IsNullOrWhiteSpace(bind)) return null;
        var relative = bind.Trim().Replace('.', '-').TrimStart('-');
        return (NestedPath.Value ?? "") + relative;
    }

    /// <summary>The overlay's footer: what the developer put there, then Cancel / Apply.</summary>
    internal static ComponentDto Footer(ComponentDto? declared)
    {
        string T(string s) => Translator.Value?.Invoke(s) ?? s;
        var children = new List<ComponentDto>();
        if (declared is not null) children.Add(declared);
        children.Add(ComponentMapper.Map(new Button(T("Cancel"), Cancel)));
        children.Add(ComponentMapper.Map(new Button(T("Apply"), Apply) { ButtonStyle = "primary" }));
        return ComponentMapper.Map(new HorizontalLayout
        {
            Spacing = true,
            Style = "width: 100%; justify-content: flex-end;",
        }) is ClientSideComponentDto row
            ? row with { Children = children }
            : throw new InvalidOperationException("a HorizontalLayout maps to a client-side component");
    }
}
