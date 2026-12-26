namespace Mateu.Core;

/// <summary>The user-switchable layouts of a listing (<c>GridLayouts()</c>), as the wire carries
/// them: <c>gridLayout</c> is the default the listing opens with, <c>gridLayouts</c> the choices the
/// view switcher offers. Only table, list, cards and masterDetail are ways of LOOKING at the same
/// rows; auto is not a layout and tree is a shape of the data, so neither is offered, and a tree
/// listing offers no switcher at all. A declared gridLayout the list leaves out is offered first
/// (it is the default). Fewer than two choices = no switcher. (Java's core GridLayouts.)</summary>
internal static class GridLayouts
{
    private static readonly string[] Switchable = ["table", "list", "cards", "masterDetail"];

    private static bool IsSwitchable(string? layout) => layout is not null && Switchable.Contains(layout);

    /// <summary>The choices the switcher offers, in order; null when there is nothing to switch
    /// between.</summary>
    public static IReadOnlyList<string>? Offered(string? declared, IEnumerable<string>? layouts)
    {
        var listed = layouts?.ToList();
        if (declared == "tree" || listed is null || listed.Count == 0) return null;
        var offered = new List<string>();
        // a declared default the list leaves out is still a choice: the first one
        if (IsSwitchable(declared) && !listed.Contains(declared!)) offered.Add(declared!);
        foreach (var layout in listed)
            if (IsSwitchable(layout) && !offered.Contains(layout)) offered.Add(layout);
        return offered.Count < 2 ? null : offered;
    }

    /// <summary>The layout the listing opens with: the declared one, else the first offered
    /// one, else auto.</summary>
    public static string DefaultOf(string? declared, IEnumerable<string>? layouts)
    {
        if (declared is not null && declared != "auto") return declared;
        return Offered(declared, layouts) is { } offered ? offered[0] : "auto";
    }
}
