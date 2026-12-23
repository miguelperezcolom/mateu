namespace Mateu.Uidl;

// Back-office wave 1 (3.0.23): app-wide density, icons and tones on listing cells and rows,
// parent-span grouping and the always-visible summary band. C# analogues of Java's Density,
// @IconFor, @ToneWhen, GroupDisplay, @Summary / SummaryPosition and ListingSummaryBand.

/// <summary>How dense an app's screens are drawn ([App(Density)], AppShell.Density). Compact
/// condenses every screen — forms, listings and the shell's chrome — like [Compact] does for one
/// page; the font size stays the same. (C# analogue of Java's Density.)</summary>
public enum Density
{
    /// <summary>The design system's ordinary spacing (the default).</summary>
    Default,
    /// <summary>Condensed controls and spacing on every screen of the app.</summary>
    Compact,
    /// <summary>Denser than <see cref="Compact"/> (experimental, 3.4), for staff who work all day on one
    /// screen: labels above short fields, smaller text, rows of about 24px. Redwood draws it; the other
    /// renderers, a narrow window and a touch screen draw it as <see cref="Compact"/>.</summary>
    Dense,
}

/// <summary>How a [GroupBy] listing shows its groups. (C# analogue of Java's GroupDisplay.)</summary>
public enum GroupDisplay
{
    /// <summary>A heading row per group (value, count and subtotals) above its rows — the default.</summary>
    Header,
    /// <summary>One row per child item, the parent's columns shown once (blank on the rows that
    /// repeat the group), a stronger rule between groups. No heading rows.</summary>
    Span,
}

/// <summary>Where a listing's summary band ([Summary]) is drawn. (C# analogue of Java's SummaryPosition.)</summary>
public enum SummaryPosition
{
    /// <summary>Between the filter bar and the rows (the default): always visible.</summary>
    Top,
    /// <summary>Under the rows.</summary>
    Bottom,
}

/// <summary>Draws a listing cell as an ICON chosen by the cell's VALUE: repeat it once per value.
/// The cell keeps its value; the label is the icon's accessible name and tooltip. A value with no
/// entry is drawn as text. Carried on the wire as GridColumn.icons. (C# analogue of Java's
/// @IconFor.)</summary>
[AttributeUsage(AttributeTargets.Property, AllowMultiple = true)]
public sealed class IconForAttribute(string value, string icon) : Attribute
{
    /// <summary>The cell value (an enum's constant name, true/false, the text).</summary>
    public string Value { get; } = value;
    /// <summary>The icon, a Mateu icon name (vaadin:bed).</summary>
    public string Icon { get; } = icon;
    /// <summary>Its tone: success, warning, danger, info or neutral; blank = the text colour.</summary>
    public string Tone { get; set; } = "";
    /// <summary>Its accessible name and tooltip; blank = the value, humanized.</summary>
    public string Label { get; set; } = "";
}

/// <summary>Tones a listing CELL (on a row property) or a whole ROW (on the row class) when an
/// expression over the row holds — <c>[ToneWhen("row.amount &lt; 0", "danger")]</c>. Evaluated in
/// the browser with the row as <c>row</c>; the first rule that holds wins. Carried on the wire as
/// GridColumn.toneWhen / Crud.rowToneWhen. (C# analogue of Java's @ToneWhen.)</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class, AllowMultiple = true)]
public sealed class ToneWhenAttribute(string expr, string tone) : Attribute
{
    /// <summary>The condition, e.g. <c>row.amount &lt; 0 &amp;&amp; row.status == 'OPEN'</c>.</summary>
    public string Expr { get; } = expr;
    /// <summary>The tone it gives: success, warning, danger, info or neutral.</summary>
    public string Tone { get; } = tone;
}

/// <summary>An always-visible SUMMARY BAND above a listing: one line per distinct value of
/// <see cref="By"/> (e.g. totals per currency), each with the value of every [Aggregate] column
/// over the WHOLE filtered result set — recomputed with every search. A custom listing may return
/// its own lines (<see cref="ListingData{TRow}.Summary"/>), else they are computed from the rows it
/// returned. (C# analogue of Java's @Summary.)</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class SummaryAttribute(string by = "") : Attribute
{
    /// <summary>The row property (camelCase field id) each line stands for; blank = one line.</summary>
    public string By { get; } = by;
    /// <summary>Where the band is drawn.</summary>
    public SummaryPosition Position { get; set; } = SummaryPosition.Top;
}

/// <summary>A listing's summary band: one line per key. (C# mirror of Java's ListingSummaryBand.)</summary>
public sealed record ListingSummaryBand(IReadOnlyList<SummaryLine> Lines);

/// <summary>One line of a summary band: its label (null = a single totals line) and its values.
/// (C# mirror of Java's SummaryLine.)</summary>
public sealed record SummaryLine(string? Label, IReadOnlyList<SummaryValue> Values);

/// <summary>One value of a summary line: the column label, the value, its data type (money |
/// integer | number) and an optional tone. (C# mirror of Java's SummaryValue.)</summary>
public sealed record SummaryValue(string Label, object? Value, string DataType, string? Tone = null);

/// <summary>A tone rule of a fluent listing or column: the tone a cell or row takes when the
/// expression over the row holds. (C# mirror of Java's ToneRule.)</summary>
public sealed record ToneRule(string Expression, string Tone);

/// <summary>The icon a fluent column's value is drawn as. (C# mirror of Java's IconSpec.)</summary>
public sealed record IconSpec(string Icon, string? Tone = null, string? Label = null);

/// <summary>A bar drawn in a listing cell, on a scale from 0 to <c>Scale</c>: a block from
/// <c>Start</c> to <c>Start + Length</c>, in a tone — one row's span on a shared time axis (a trace's
/// waterfall), a share of a total, a progress. A row property typed <c>Bar</c> is a <c>bar</c>
/// column. <c>Scale</c> 0 or less = 100; <c>Tone</c> success | warning | danger | info | neutral
/// (null = the accent colour); <c>Label</c> = the text alternative. (C# analogue of Java's Bar.)</summary>
public sealed record Bar(double Start, double Length, double Scale, string? Tone = null, string? Label = null)
{
    /// <summary>A progress or a share: a block from 0 to <paramref name="percent"/>, on a scale of 100.</summary>
    public static Bar Percent(double percent) => new(0, percent, 100);
}

