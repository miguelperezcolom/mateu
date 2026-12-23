using System.Text.Json.Serialization;

namespace Mateu.Dtos;

public record CrudMetadataDto(
    string? Title,
    IReadOnlyList<GridColumnDto> Columns,
    IReadOnlyList<ButtonDto> Toolbar) : ComponentMetadataDto
{
    /// <summary>The table's presentation (mirrors io.mateu.dtos.CrudlDto.rowStripes, columnBorders,
    /// wrapCellContent, allRowsVisible, noBorder, noRowBorder, columnReorderingAllowed,
    /// infiniteScrolling, lazyLoading, multipleRowSelectionEnabled, onRowSelectionChangedActionId,
    /// gridStyle, contentHeight); omitted at their defaults.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool RowStripes { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool ColumnBorders { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool WrapCellContent { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool AllRowsVisible { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool NoBorder { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool NoRowBorder { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool ColumnReorderingAllowed { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool InfiniteScrolling { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool LazyLoading { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] public bool MultipleRowSelectionEnabled { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public string? OnRowSelectionChangedActionId { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public string? GridStyle { get; init; }
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] public string? ContentHeight { get; init; }

    /// <summary>The fluent listing's grid options (mirror CrudlDto.size, initialPage,
    /// useButtonForDetail, lazyColumnRendering, vaadinGridCellBackground, vaadinGridCellPadding,
    /// header, footer); omitted at their defaults.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] public int Size { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] public int InitialPage { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] public bool UseButtonForDetail { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] public bool LazyColumnRendering { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? VaadinGridCellBackground { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? VaadinGridCellPadding { get; init; }
    /// <summary>Components shown above / below the rows.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public IReadOnlyList<ComponentDto>? Header { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public IReadOnlyList<ComponentDto>? Footer { get; init; }

    public string? Subtitle { get; init; }
    public bool Searchable { get; init; } = true;
    public bool CanEdit { get; init; }
    public string? DetailPath { get; init; }
    public string CrudlType { get; init; } = "table";

    /// <summary>Dense rows ([Compact] on the crud/listing): Vaadin's compact grid theme, Redwood's
    /// display="grid". Omitted when false (mirrors CrudlDto.compact).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Compact { get; init; }

    /// <summary>The renderer's grid layout: auto (renderer decides) | table | list | cards |
    /// masterDetail | tree (hierarchical rows carrying a self-referential children list —
    /// never auto-selected).</summary>
    public string GridLayout { get; init; } = "auto";

    /// <summary>The layouts the USER may switch the results between (table | list | cards |
    /// masterDetail), <see cref="GridLayout"/> being the default; null — and omitted — = no view
    /// switcher (mirrors CrudlDto.gridLayouts).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<string>? GridLayouts { get; init; }

    /// <summary>Rows per page. LOAD-BEARING: the renderer does not default it — without it the
    /// Vaadin grid painted every row EMPTY (the right count, no cells) and no pager. Java's
    /// CrudlDto always sends it (10 unless the listing says otherwise).</summary>
    public int PageSize { get; init; } = 10;

    /// <summary>The search runs on Enter (and debounced while typing) — Java's default.</summary>
    public bool SearchOnEnter { get; init; } = true;

    /// <summary>The search box takes the focus on opening — Java's default.</summary>
    public bool AutoFocusOnSearchText { get; init; } = true;

    /// <summary>How the filters lay out: auto (the smart search bar) — Java's default.</summary>
    public string FiltersLayout { get; init; } = "auto";

    /// <summary>The smart search bar's filters, one FormField per filterable entity property
    /// (enums as multi-selects, temporals as date ranges, [RangeFilter] numerics as min–max).</summary>
    public IReadOnlyList<ComponentMetadataDto> Filters { get; init; } = [];

    /// <summary>The [GroupBy] column of the row class (camelCase field id): the listing groups
    /// its rows by it — implicit primary sort + a group subtotal row whenever the value changes.
    /// Null when the row class declares no [GroupBy] column (mirrors CrudlDto.groupBy).</summary>
    public string? GroupBy { get; init; }

    /// <summary>The [GroupAction] buttons rendered on every group header row; a click dispatches
    /// action-on-row-&lt;actionId&gt; with the group value as _groupValue (mirrors
    /// CrudlDto.groupActions).</summary>
    public IReadOnlyList<ButtonDto> GroupActions { get; init; } = [];

    /// <summary>Row selection checkboxes on the listing (a deletable/bulk-capable listing needs
    /// them; a bare listing shows none — mirrors CrudlDto.rowsSelectionEnabled).</summary>
    public bool RowsSelectionEnabled { get; init; }

    /// <summary>The toolbar actions that need a selection are drawn in a BULK BAR shown above the
    /// rows while some are selected (mirrors CrudlDto.bulkBar). Omitted when false.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool BulkBar { get; init; }

    /// <summary>What an empty result shows (mirrors CrudlDto.emptyStateMessage); omitted when null.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? EmptyStateMessage { get; init; }

    /// <summary>Rows fetched CLIENT-SIDE from an arbitrary (non-Mateu) REST endpoint
    /// ([RestListing]); the renderer maps each JSON item into a row keyed by column id instead of
    /// dispatching the server search. Null on server-backed listings (mirrors CrudlDto.rowsSource).</summary>
    public RestDataSourceDto? RowsSource { get; init; }

    /// <summary>The way IN to a record from a listing with no view model behind it: a route template
    /// (<c>people/${row.id}</c>) the renderer interpolates against the clicked row and navigates to —
    /// the whole row opens it. Omitted when null. (Java's CrudlDto.rowRoute.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? RowRoute { get; init; }

    /// <summary>Rows can be dragged onto a DropZone accepting this type ([DragRows]); null = not
    /// draggable (mirrors CrudlDto.dragType).</summary>
    public string? DragType { get; init; }

    /// <summary>The [RowStatus] property of the row class (camelCase field id): its value
    /// (success | warning | danger | info | neutral) tones the whole row. Null = no row tones
    /// (mirrors CrudlDto.rowStatusField).</summary>
    public string? RowStatusField { get; init; }

    /// <summary>[ToneWhen] on the row class: the row tone rules, in order (mirrors
    /// CrudlDto.rowToneWhen, 3.0.23). Omitted when none.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<ToneRuleDto>? RowToneWhen { get; init; }

    /// <summary>"span" for a [GroupBy(Display = Span)] listing; omitted = group heading rows
    /// (mirrors CrudlDto.groupDisplay, 3.0.23).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? GroupDisplay { get; init; }

    /// <summary>With span grouping: the parent's columns, drawn once per group (mirrors
    /// CrudlDto.groupColumns, 3.0.23).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<string>? GroupColumns { get; init; }

    /// <summary>"bottom" when the summary band is drawn under the rows; omitted = above them
    /// (mirrors CrudlDto.summaryPosition, 3.0.23).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? SummaryPosition { get; init; }

    /// <summary>Shown in place of the results until the first search has run (the Redwood
    /// smart-filter-search dashboard slot); null — and omitted — when none (mirrors
    /// CrudlDto.preSearch).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<ComponentDto>? PreSearch { get; init; }
}

/// <summary>A column of a listing or grid field. On the wire it is a ClientSide component (Java's
/// List&lt;ComponentDto&gt; columns), so it carries the discriminator and the column id.</summary>
public record GridColumnDto(GridColumnMetaDto Metadata)
{
    [JsonPropertyOrder(-1)] public string Type { get; init; } = "ClientSide";

    public string? Id => Metadata.Id;

    /// <summary>The column component's own style — a reflected column's [Style], also on its
    /// metadata (Java's GridColumn style). Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Style { get; init; }
}

public record GridColumnMetaDto(string Id, string Label)
{
    public string Type { get; init; } = "GridColumn";

    /// <summary>The column's value type (string|integer|number|boolean|date|money) — drives the
    /// renderer's cell formatting. Null on legacy crud columns.</summary>
    public string? DataType { get; init; }

    public string? Stereotype { get; init; }

    /// <summary>Rich "primary" column (coherence-plan #6): the row field for the secondary caption
    /// line, and the one for the leading avatar/icon. Set only when Stereotype == "primary".</summary>
    public string? CaptionPath { get; init; }

    public string? LeadingPath { get; init; }

    /// <summary>Inline editing (class-level [InlineEditing] on the crud): the cell renders an
    /// in-place editor and each commit dispatches the crud's update-row action.</summary>
    public bool Editable { get; init; }

    /// <summary>Editor widget when Editable: select|boolean|integer|number|date|datetime|text.</summary>
    public string? EditorType { get; init; }

    /// <summary>Options of a select editor (enum constants); null otherwise.</summary>
    public IReadOnlyList<OptionDto>? EditorOptions { get; init; }

    /// <summary>The [Aggregate] function of the column — sum|avg|min|max|count — computed over
    /// the WHOLE filtered result set and shown in the listing's totals footer (and per group).
    /// Null on non-aggregated columns (mirrors GridColumnDto.aggregate).</summary>
    public string? Aggregate { get; init; }

    /// <summary>Action dispatched when the cell is clicked — the listing's first column carries
    /// "view" when rows are clickable (navigable/editable listings); null on plain columns
    /// (mirrors GridColumnDto.actionId).</summary>
    public string? ActionId { get; init; }

    /// <summary>The row field whose text the cell shows on hover ([Tooltip("otherField")] on the
    /// row property); null when the column declares none (mirrors GridColumnDto.tooltipPath).</summary>
    public string? TooltipPath { get; init; }

    /// <summary>The column sizes to its content (Java: true unless a fixed width is set).</summary>
    public bool AutoWidth { get; init; }

    /// <summary>The column stays in view while scrolling sideways; omitted when false.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Frozen { get; init; }

    /// <summary>The column stays in view at the END edge while scrolling sideways ([Frozen(FrozenEdge.End)]
    /// on the row property, since 3.4); omitted when false (mirrors GridColumnDto.frozenToEnd).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool FrozenToEnd { get; init; }


    /// <summary>A fixed CSS width (e.g. the "3rem" of a grid field's Edit column).</summary>
    public string? Width { get; init; }

    /// <summary>The column's flex-grow ("0" for a fixed [ColumnWidth]); omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? FlexGrow { get; init; }

    /// <summary>[Priority]: which columns go first when the listing must drop some (mirrors
    /// GridColumnDto.priority); omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public int? Priority { get; init; }

    /// <summary>[Line]: the line of a list/card row the column is drawn on (mirrors
    /// GridColumnDto.line); omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public int? Line { get; init; }

    /// <summary>[Style]: the column's own style (mirrors GridColumnDto.style); omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Style { get; init; }

    /// <summary>Cell alignment of a listing column: "end" for numbers, "center" for booleans
    /// (Java's GridColumnMapper.getAlignment); omitted otherwise.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Align { get; init; }

    /// <summary>The header sorts (Java's ListingColumnBuilder: a listing column whose values have a
    /// natural order — text, numbers, booleans, enums, dates and times — unless the listing groups
    /// its rows).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Sortable { get; init; }

    /// <summary>The column holding the row's identity (mirrors GridColumnDto.identifier). Omitted when false.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Identifier { get; init; }

    /// <summary>The user can drag the column's edge (every listing column, as in Java).</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Resizable { get; init; }

    /// <summary>The column's display-width weight (1u ≈ 76px) the renderer's layout heuristics
    /// read — Java's WeightEstimator.base over the field's type; omitted when not computed.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public double? Weight { get; init; }

    /// <summary>The static text of a button column ("Edit").</summary>
    public string? Text { get; init; }

    /// <summary>A status column's badge tone per VALUE (success | warning | danger | info | neutral),
    /// from the column's field type; omitted when it declares none. (Mirrors GridColumnDto.tones.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyDictionary<string, string>? Tones { get; init; }

    /// <summary>What each raw value of the column reads as — an enum column's labels ([Label], else
    /// the humanized name), the same as its options. Display only: rows keep the raw value. Omitted
    /// for any other column. (Mirrors GridColumnDto.valueLabels.)</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyDictionary<string, string>? ValueLabels { get; init; }

    /// <summary>[IconFor]: the icon each VALUE of the column is drawn as (mirrors
    /// GridColumnDto.icons, 3.0.23). Omitted when none.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyDictionary<string, IconSpecDto>? Icons { get; init; }

    /// <summary>[ToneWhen] on the row property: the cell tone rules, in order (mirrors
    /// GridColumnDto.toneWhen, 3.0.23). Omitted when none.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<ToneRuleDto>? ToneWhen { get; init; }

    /// <summary>A [Lookup] column: the row key with the text to draw (its label, "&lt;field&gt;-label");
    /// the id stays the value (mirrors GridColumnDto.labelPath, 3.5). Omitted when null.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? LabelPath { get; init; }
}

/// <summary>The icon a listing cell value is drawn as: the icon, its tone and its accessible
/// label (tone/label omitted when blank). (Mirrors Java's IconSpecDto.)</summary>
public record IconSpecDto(
    string Icon,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] string? Tone = null,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] string? Label = null);

/// <summary>A tone rule: the tone a cell or row takes when the expression over the row holds.
/// (Mirrors Java's ToneRuleDto.)</summary>
public record ToneRuleDto(string Expression, string Tone);

public record TriggerDto(string Type, string ActionId)
{
    /// <summary>How many times the trigger fires (Java's OnLoadTrigger.times: 1 for a listing's
    /// preload search); omitted when unbounded.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public int Times { get; init; }
}
