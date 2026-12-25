using System.Collections;
using System.Globalization;
using System.Text.Json;
using Mateu.Dtos;

namespace Mateu.Uidl;

// Wave 2 of the matrix grid (date matrices): selection, editors, batch edits, tone rules, legend,
// row filter, attribute columns, add column — and the server helpers that read what the browser
// sends back. Mirrors Java's io.mateu.uidl.data.Matrix*. Experimental (since 3.0).

/// <summary>How cells of a <see cref="MatrixGrid"/> are selected: None; Cell (one cell, Ctrl/⌘ adds
/// more); Range (a rectangle — drag or Shift); RowRange (reading order, wrapping across rows: a date
/// range on a month × day strip). Experimental (since 3.0).</summary>
public enum MatrixSelectionMode
{
    None,
    Cell,
    Range,
    RowRange,
}

/// <summary>When an edited cell of a <see cref="MatrixGrid"/> reaches the server: Immediate (each
/// commit runs the grid's EditActionId — the default) or Batch (edits stay in the page's state as
/// <c>&lt;gridId&gt;_edits</c>, mark the page as changed and travel with its Save; read them with
/// <see cref="MatrixEdits.From(Mateu.Dtos.RunActionRqDto?, string)"/>). Experimental (since 3.0).</summary>
public enum MatrixEditMode
{
    Immediate,
    Batch,
}

/// <summary>How the cells of a <see cref="MatrixRow"/> or <see cref="MatrixColumn"/> are edited:
/// Type <c>integer</c> (whole numbers), <c>number</c> (decimals with a dot) or <c>text</c>; Min/Max
/// bound a number (inclusive), Step is the keyboard step. A value the editor refuses is never
/// recorded — typed or pasted. Experimental (since 3.0).</summary>
public sealed record MatrixEditor(string? Type)
{
    public double? Min { get; init; }
    public double? Max { get; init; }
    public double? Step { get; init; }

    public static MatrixEditor Integer() => new("integer");

    public static MatrixEditor Integer(int? min, int? max) => new("integer") { Min = min, Max = max, Step = 1 };

    public static MatrixEditor Number() => new("number");

    public static MatrixEditor Text() => new("text");
}

/// <summary>A layer of a <see cref="MatrixGrid"/>: one of several values every cell can hold
/// (allotment, sold, available, rate), read from the cell's Values by Id. The user picks which layers
/// are shown, in the browser: one shows in the cells, several expand each row into one sub-row per
/// layer. Editable lets an editable row's cells be edited in this layer, typed by Editor (over the
/// row's); Hidden starts it unticked. Experimental (since 3.4).</summary>
public sealed record MatrixLayer(string Id, string? Label = null)
{
    public bool Editable { get; init; }
    public bool Hidden { get; init; }
    public MatrixEditor? Editor { get; init; }
}

/// <summary>The paging of a <see cref="MatrixGrid"/>'s date window: its WindowActionId runs when the
/// user clicks « or », with <c>_direction</c> (<c>previous</c> / <c>next</c>) and the grid's
/// WindowStart as <c>_windowStart</c>. The action answers with the page for the new window.
/// Experimental (since 3.4).</summary>
public static class MatrixWindow
{
    /// <summary>The parameter that says which way the user paged.</summary>
    public const string DirectionParameter = "_direction";

    /// <summary>The parameter carrying the grid's WindowStart.</summary>
    public const string StartParameter = "_windowStart";

    /// <summary>-1 for « (previous), +1 for » (next), 0 when the request is not a window action.</summary>
    public static int Step(RunActionRqDto? rq) => Parameter(rq, DirectionParameter) switch
    {
        "previous" => -1,
        "next" => 1,
        _ => 0,
    };

    /// <summary>The window start the grid was drawn with; null when it had none.</summary>
    public static string? Start(RunActionRqDto? rq) => Parameter(rq, StartParameter);

    private static string? Parameter(RunActionRqDto? rq, string name) =>
        rq?.Parameters is { } parameters && MatrixValues.Get(parameters, name) is { } value ? MatrixValues.Text(value) : null;
}

/// <summary>Whether a <see cref="MatrixLegendItem"/> explains a cell's fill or its mark (ring).
/// Experimental (since 3.0).</summary>
public enum MatrixLegendKind
{
    Fill,
    Mark,
}

/// <summary>An entry of a <see cref="MatrixGrid"/>'s legend: what a tone means as a cell's fill or
/// as its mark (the ring). Experimental (since 3.0).</summary>
public sealed record MatrixLegendItem(string Label, string? Tone, MatrixLegendKind Kind = MatrixLegendKind.Fill)
{
    public static MatrixLegendItem Fill(string label, string? tone) => new(label, tone, MatrixLegendKind.Fill);

    public static MatrixLegendItem Mark(string label, string? tone) => new(label, tone, MatrixLegendKind.Mark);
}

/// <summary>A bulk action over the selected cells of a <see cref="MatrixGrid"/>, shown (with the
/// selection's size) while something is selected. It runs ActionId with <c>_selection</c> as a
/// parameter — read it with <see cref="MatrixSelection.From"/>. <see cref="Parameters"/> travel
/// with it (read them with <see cref="MatrixSelection.Parameter"/>), so one method serves several
/// entries; actions with the same <see cref="Group"/> are one menu named by it; a
/// <see cref="Confirmation"/> asks first (<c>{count}</c> in its message is the number of cells
/// selected). Experimental (since 3.0).</summary>
public sealed record MatrixSelectionAction(string ActionId, string Label)
{
    public string? Icon { get; init; }
    public IReadOnlyDictionary<string, object?>? Parameters { get; init; }
    public string? Group { get; init; }
    public ConfirmationTexts? Confirmation { get; init; }
}

/// <summary>The texts of a confirmation question: a title, the message, and what the two buttons
/// say. What is left null takes the client's default.</summary>
public sealed record ConfirmationTexts(string? Title = null, string? Message = null, string? ConfirmationText = null, string? DenialText = null);

/// <summary>A tone a <see cref="MatrixGrid"/> cell takes when an expression holds, evaluated in the
/// browser as the user types (<c>value</c> — a number when it reads as one —, <c>row</c>,
/// <c>column</c> in scope): <c>new MatrixToneRule("value &lt; 0", "danger")</c>. The first matching
/// rule wins over the cell's own tone. Experimental (since 3.0).</summary>
public sealed record MatrixToneRule(string When, string? Tone);

/// <summary>The cells selected in a <see cref="MatrixGrid"/>, as the request carries them: the
/// <c>_selection</c> parameter of a selection action, else the page's <c>&lt;gridId&gt;_selection</c>
/// state. Each entry is a <see cref="Cell"/> (row id, column id), rows in display order, columns in
/// column order. Experimental (since 3.0).</summary>
public static class MatrixSelection
{
    /// <summary>One selected cell.</summary>
    public sealed record Cell(string RowId, string ColumnId);

    /// <summary>The state key the selection of grid <paramref name="gridId"/> travels under.</summary>
    public static string StateKey(string gridId) => gridId + "_selection";

    public static IReadOnlyList<Cell> From(RunActionRqDto? rq, string gridId)
    {
        if (rq is null) return [];
        object? raw = null;
        if (rq.Parameters is { } parameters)
        {
            raw = MatrixValues.Get(parameters, "_selection");
            if (raw is null && MatrixValues.Plain(MatrixValues.Get(parameters, "initiatorState")) is IDictionary<string, object?> initiator)
                raw = MatrixValues.Get(initiator, StateKey(gridId));
        }
        if (raw is null && rq.ComponentState is { } state) raw = MatrixValues.Get(state, StateKey(gridId));
        return CellsOf(raw);
    }

    /// <summary>A parameter the selection action declared (<see cref="MatrixSelectionAction.Parameters"/>),
    /// as text; null when the request does not carry it.</summary>
    public static string? Parameter(RunActionRqDto? rq, string name) =>
        rq?.Parameters is { } parameters && MatrixValues.Get(parameters, name) is { } value
            ? Convert.ToString(value, CultureInfo.InvariantCulture)
            : null;

    /// <summary>Reads a selection value (<c>[{rowId, columnIds: [...]}]</c>) into cells.</summary>
    public static IReadOnlyList<Cell> CellsOf(object? raw)
    {
        var cells = new List<Cell>();
        if (MatrixValues.Plain(raw) is not List<object?> entries) return cells;
        foreach (var entry in entries)
        {
            if (entry is IDictionary<string, object?> map
                && map.TryGetValue("rowId", out var rowId) && rowId is not null
                && map.TryGetValue("columnIds", out var columns) && columns is List<object?> columnIds)
            {
                foreach (var column in columnIds)
                    if (column is not null)
                        cells.Add(new Cell(MatrixValues.Text(rowId), MatrixValues.Text(column)));
            }
        }
        return cells;
    }

    /// <summary>The selected days of a <see cref="MatrixGrid.MonthDayStrip"/>: rows <c>yyyy-MM</c> by
    /// columns <c>dN</c>. Cells that are not a day of a month are left out.</summary>
    public static IReadOnlyList<DateOnly> Dates(RunActionRqDto? rq, string gridId)
    {
        var days = new List<DateOnly>();
        foreach (var cell in From(rq, gridId))
        {
            if (!DateOnly.TryParseExact(cell.RowId + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture,
                    DateTimeStyles.None, out var month)) continue;
            if (!cell.ColumnId.StartsWith('d')) continue;
            if (!int.TryParse(cell.ColumnId.AsSpan(1), NumberStyles.None, CultureInfo.InvariantCulture, out var day)) continue;
            if (day >= 1 && day <= DateTime.DaysInMonth(month.Year, month.Month))
                days.Add(new DateOnly(month.Year, month.Month, day));
        }
        return days;
    }
}

/// <summary>The batch edits of a <see cref="MatrixGrid"/> (EditMode Batch), as the page's Save
/// carries them in <c>&lt;gridId&gt;_edits</c> (<c>rowId → columnId → value</c>): one
/// <see cref="Edit"/> per edited cell, the value as typed (already checked by the cell's
/// <see cref="MatrixEditor"/>). The server checks them again before writing — the browser is not
/// trusted. Experimental (since 3.0).</summary>
public static class MatrixEdits
{
    /// <summary>One edited cell.</summary>
    public sealed record Edit(string RowId, string ColumnId, string Value);

    /// <summary>The state key the edits of grid <paramref name="gridId"/> travel under.</summary>
    public static string StateKey(string gridId) => gridId + "_edits";

    /// <summary>The state key the edits of layer <paramref name="layerId"/> of a layered grid travel
    /// under: <c>&lt;gridId&gt;_edits_&lt;layerId&gt;</c> (<see cref="StateKey(string)"/> when blank).</summary>
    public static string StateKey(string gridId, string? layerId) =>
        string.IsNullOrWhiteSpace(layerId) ? StateKey(gridId) : StateKey(gridId) + "_" + layerId;

    public static IReadOnlyList<Edit> From(RunActionRqDto? rq, string gridId) => FromKey(rq, StateKey(gridId));

    /// <summary>The batch edits of one layer of a layered grid.</summary>
    public static IReadOnlyList<Edit> From(RunActionRqDto? rq, string gridId, string? layerId) =>
        FromKey(rq, StateKey(gridId, layerId));

    private static IReadOnlyList<Edit> FromKey(RunActionRqDto? rq, string key)
    {
        if (rq is null) return [];
        object? raw = rq.ComponentState is { } state ? MatrixValues.Get(state, key) : null;
        if (raw is null && rq.Parameters is { } parameters
            && MatrixValues.Plain(MatrixValues.Get(parameters, "initiatorState")) is IDictionary<string, object?> initiator)
            raw = MatrixValues.Get(initiator, key);
        return EditsOf(raw);
    }

    /// <summary>Reads an edits value (<c>{rowId: {columnId: value}}</c>) into edits, in the order
    /// the state carries them.</summary>
    public static IReadOnlyList<Edit> EditsOf(object? raw)
    {
        var edits = new List<Edit>();
        if (MatrixValues.Plain(raw) is not IDictionary<string, object?> rows) return edits;
        foreach (var (rowId, columns) in rows)
        {
            if (columns is not IDictionary<string, object?> cells) continue;
            foreach (var (columnId, value) in cells)
                edits.Add(new Edit(rowId, columnId, value is null ? "" : MatrixValues.Text(value)));
        }
        return edits;
    }
}

/// <summary>Reads request values whatever shape they arrived in: JSON elements (a deserialized
/// request) or plain dictionaries/lists (a request built in code).</summary>
internal static class MatrixValues
{
    internal static object? Get(IDictionary<string, object?> map, string key) =>
        map.TryGetValue(key, out var value) && Plain(value) is { } plain ? plain : null;

    /// <summary>JSON → dictionaries (insertion ordered), lists, strings, numbers, booleans; nulls
    /// stay null.</summary>
    internal static object? Plain(object? value)
    {
        switch (value)
        {
            case null:
                return null;
            case JsonElement e:
                return e.ValueKind switch
                {
                    JsonValueKind.Object => e.EnumerateObject()
                        .Aggregate(new OrderedDictionary<string, object?>(), (m, p) => { m.Add(p.Name, Plain(p.Value)); return m; }),
                    JsonValueKind.Array => e.EnumerateArray().Select(i => Plain(i)).ToList(),
                    JsonValueKind.String => e.GetString(),
                    JsonValueKind.Number => e.GetRawText(),
                    JsonValueKind.True => true,
                    JsonValueKind.False => false,
                    _ => null,
                };
            case string s:
                return s;
            case IDictionary<string, object?> map:
                return map.Aggregate(new OrderedDictionary<string, object?>(), (m, p) => { m.Add(p.Key, Plain(p.Value)); return m; });
            case IDictionary map:
            {
                var result = new OrderedDictionary<string, object?>();
                foreach (DictionaryEntry entry in map)
                    result.Add(Text(entry.Key), Plain(entry.Value));
                return result;
            }
            case IEnumerable list:
                return list.Cast<object?>().Select(Plain).ToList();
            default:
                return value;
        }
    }

    internal static string Text(object value) => value switch
    {
        string s => s,
        bool b => b ? "true" : "false",
        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
        _ => value.ToString() ?? "",
    };
}
