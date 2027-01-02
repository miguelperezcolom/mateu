namespace Mateu.Uidl;

// ── Fluent components (C# analogue of io.mateu.uidl.data + io.mateu.uidl.fluent) ──
// A view builds a tree of these (directly, or via an archetype like Dashboard) and Mateu maps it
// to the same wire JSON the Java backend emits.

/// <summary>Marker for a fluent UI component (the C# analogue of io.mateu.uidl.fluent.Component).</summary>
public interface IComponent
{
    string? Id { get; }
    string? Style { get; }
    string? CssClasses { get; }
}

/// <summary>A view that supplies its own component tree instead of a reflected form
/// (the C# analogue of io.mateu.uidl.interfaces.ComponentTreeSupplier).</summary>
public interface IComponentTreeSupplier
{
    IComponent Component();

    /// <summary>The container style wrapped around the supplied tree. Mirrors Java's
    /// ComponentTreeSupplier.style() default ("max-width:900px;margin: auto;") — the envelope
    /// carries it on the ServerSideComponent, NOT a Page wrapper. Override to null for an
    /// unconstrained tree (the archetypes that compose their own full-width layout do).</summary>
    string? Style => "max-width:900px;margin: auto;";
}

/// <summary>Implemented by a CRUD's record class to supply the CONTENT of its read-only detail page
/// (<c>/{id}</c>) instead of the read-only form drawn from its properties — for instance an
/// <see cref="ItemOverview"/> built from the record (<c>new StudentOverview(this).Component()</c>).
/// Only the content changes: the page title and toolbar (Back to list, Edit) stay the CRUD's, and the
/// edit and create forms of the same class keep their forms. <c>null</c> keeps the default form.
/// (The C# analogue of io.mateu.uidl.interfaces.DetailContentSupplier — parameterless, the port
/// idiom, like <see cref="IComponentTreeSupplier.Component"/>.) Experimental (since 3.0).</summary>
public interface IDetailContentSupplier
{
    IComponent? DetailContent();
}

/// <summary>Base for fluent components: id + style + css classes.</summary>
public abstract record ComponentBase : IComponent
{
    public string? Id { get; init; }
    public string? Style { get; init; }
    public string? CssClasses { get; init; }
}

/// <summary>A live form field composed directly into a fluent tree (the analogue of Java's
/// fluent FormField, e.g. a search box or a select inside an archetype): the renderer binds it
/// to componentState under <see cref="FieldId"/>, so its value rides every action request and
/// lands on a same-named property of the view. With <see cref="Options"/> it renders as a
/// select.</summary>
public sealed record FormField : ComponentBase
{
    public required string FieldId { get; init; }
    public string DataType { get; init; } = "string";
    public string? Label { get; init; }
    public string Stereotype { get; init; } = "regular";
    public bool Required { get; init; }
    public bool ReadOnly { get; init; }
    public object? InitialValue { get; init; }
    public IReadOnlyList<Option> Options { get; init; } = [];
    /// <summary>Hint shown inside the empty control.</summary>
    public string? Placeholder { get; init; }
    /// <summary>Help text shown with the control (its accessible description).</summary>
    public string? Description { get; init; }
    /// <summary>The control takes the focus when rendered.</summary>
    public bool Autofocus { get; init; }
    /// <summary>Slider bounds (0 and 100 by default).</summary>
    public int SliderMin { get; init; }
    public int SliderMax { get; init; } = 100;
    /// <summary>The increment of a number / slider control; 0 = the control's own.</summary>
    public double Step { get; init; }
    /// <summary>The columns a radio/checkbox option group lays its options in (Java's
    /// FormField.optionsColumns; 1 by default — a YAML field leaves it unset, 0, unless declared).</summary>
    public int OptionsColumns { get; init; } = 1;
    /// <summary>Where a select's options come from: a REST source (a catalogue <c>ref</c> or an
    /// inline endpoint) the renderer fetches — through the server (<c>__restfetch__</c>, by the
    /// field's id) when the source is proxied (Java's FormField.optionsSource).</summary>
    public RestDataSource? OptionsSource { get; init; }

    /// <summary>Drawn as a read-only property row (label left, value right). (Mirrors
    /// io.mateu.uidl.data.FormField.propertyRow.)</summary>
    public bool PropertyRow { get; init; }

    /// <summary>The HTML autocomplete token naming the input's purpose (WCAG 1.3.5): "email",
    /// "given-name", "tel"… (Mirrors io.mateu.uidl.data.FormField.autocomplete.)</summary>
    public string? Autocomplete { get; init; }

    /// <summary>The columns of the form grid the field spans; 0 = one.</summary>
    public int Colspan { get; init; }
    /// <summary>A number field shows its +/- buttons.</summary>
    public bool StepButtonsVisible { get; init; }
    /// <summary>Attributes of the control (a multilingual field's <c>languages</c>…).</summary>
    public IReadOnlyDictionary<string, string>? Attributes { get; init; }
    /// <summary>A link drawn with the field.</summary>
    public FieldLink? Link { get; init; }
    /// <summary>Buttons drawn with the field, each running its action.</summary>
    public IReadOnlyList<FieldButton>? FieldActions { get; init; }
    /// <summary>The columns of a grid field.</summary>
    public IReadOnlyList<GridColumn>? Columns { get; init; }
    /// <summary>A status field's tones: value → success | warning | danger | info | neutral, what its
    /// badge is painted in (Java's FormField.tones). Experimental.</summary>
    public IReadOnlyDictionary<string, string>? Tones { get; init; }
}

/// <summary>A link drawn with a <see cref="FormField"/> (Java's NavLink).</summary>
public sealed record FieldLink(string Href)
{
    public string? Icon { get; init; }
    public string? Title { get; init; }
    public string? Target { get; init; }
}

/// <summary>A button drawn with a <see cref="FormField"/> (Java's FieldAction).</summary>
public sealed record FieldButton(string ActionId, string Label)
{
    public string? Icon { get; init; }
}

// ── Dashboards ─────────────────────────────────────────────────────────────────

public enum MetricTrend { Up, Down, Neutral }

/// <summary>A KPI tile: a title, a prominent value, an optional trend indicator and an optional
/// drill-in action. Use inside a <see cref="Scoreboard"/> or a <see cref="DashboardLayout"/>.</summary>
public sealed record MetricCard : ComponentBase
{
    public string? Title { get; init; }
    public string? Value { get; init; }
    public string? Unit { get; init; }
    public MetricTrend? Trend { get; init; }
    public string? TrendLabel { get; init; }
    public string? Icon { get; init; }
    public string? Description { get; init; }
    /// <summary>Makes the tile clickable — the renderer dispatches this action (a method name).</summary>
    public string? ActionId { get; init; }
    /// <summary>The period the value covers ("Last 7 days", "This month"), shown under the value.
    /// Experimental (since 3.0), like Java's <c>MetricCard.timeframe</c>.</summary>
    public string? Timeframe { get; init; }
    /// <summary>For a metric that is good when it falls (overdue invoices, incidents): the trend keeps
    /// its arrow and swaps its color. Experimental (since 3.3), like Java's
    /// <c>MetricCard.lowerIsBetter</c>.</summary>
    public bool LowerIsBetter { get; init; }
}

/// <summary>A horizontal band of <see cref="MetricCard"/>s summarising essential status
/// information, typically placed at the top of a dashboard.</summary>
public sealed record Scoreboard : ComponentBase
{
    public IReadOnlyList<MetricCard> Metrics { get; init; } = [];
}

/// <summary>A titled tile inside a <see cref="DashboardLayout"/>. Wraps any component and can span
/// several grid columns/rows.</summary>
public sealed record DashboardPanel : ComponentBase
{
    public string? Title { get; init; }
    public string? Subtitle { get; init; }
    public IComponent? Content { get; init; }
    public int ColSpan { get; init; } = 1;
    public int RowSpan { get; init; } = 1;
}

/// <summary>A responsive grid of dashboard tiles. Columns 0 (default) lets the renderer pick a
/// responsive column count.
/// <para><see cref="ResponsiveGrid"/> is the general-purpose grid with explicit tracks and
/// per-tile spans.</para></summary>
public sealed record DashboardLayout : ComponentBase
{
    public int Columns { get; init; }
    public IReadOnlyList<IComponent> Items { get; init; } = [];
}

// ── Responsive grid (coherence-plan #9) ──────────────────────────────────────
/// <summary>A track (column) of a <see cref="ResponsiveGrid"/> — its size IS the #8 sizing intent:
/// hug=auto, fill=1fr, fixed=len. Mirrors io.mateu.uidl.data.GridTrack.</summary>
public sealed record GridTrack(SizeMode Size, string? Length = null)
{
    public static GridTrack Hug() => new(SizeMode.Hug);
    public static GridTrack Fill() => new(SizeMode.Fill);
    public static GridTrack Fixed(string length) => new(SizeMode.Fixed, length);

    /// <summary>This track as a CSS grid track size — auto | 1fr | the fixed length.</summary>
    public string ToCss() => Size switch
    {
        SizeMode.Hug => "auto",
        SizeMode.Fill => "1fr",
        SizeMode.Fixed => Length ?? "auto",
        _ => "auto",
    };
}

/// <summary>One responsive grid — THE general layout foundation (coherence-plan #9). Children are
/// placed on a CSS grid whose column tracks are sized with the #8 vocabulary. Mirrors
/// io.mateu.uidl.data.ResponsiveGrid.</summary>
public sealed record ResponsiveGrid : ComponentBase
{
    public IReadOnlyList<GridTrack> Columns { get; init; } = [];
    public string? Gap { get; init; }
    public IReadOnlyList<IComponent> Content { get; init; } = [];
    /// <summary>Optional per-child column span, aligned with Content: a child with span N occupies N
    /// tracks (a full-width band uses a large span).</summary>
    public IReadOnlyList<int>? ColSpans { get; init; }
    /// <summary>Responsive breakpoint: a CSS length below which the grid collapses to one column.
    /// Null = never collapse.</summary>
    public string? StackBelow { get; init; }
    /// <summary>Named-slot template (coherence-plan #7): a CSS grid-template-areas string. When set,
    /// children are <see cref="Slotted"/> wrappers placed by area name — a Screen = Template + slots.</summary>
    public string? GridTemplateAreas { get; init; }
    /// <summary>Named areas pinned with position:sticky while the rest of the grid scrolls (coherence
    /// -plan #7): a child whose slot is listed here gets a sticky wrapper. Null/empty = none.</summary>
    public IReadOnlyList<string>? StickyAreas { get; init; }
    /// <summary>The viewer may rearrange the tiles by dragging them. The order is the viewer's own,
    /// kept by the renderer per screen, keyed by each child's id (its index when it has none); the
    /// server's order stays the default. False = fixed order.</summary>
    public bool Reorderable { get; init; }

    /// <summary>The CSS grid-template-columns resolved from the tracks (e.g. "auto 1fr 15rem").</summary>
    public string? GridTemplateColumns() =>
        Columns.Count == 0 ? null : string.Join(" ", Columns.Select(t => t.ToCss()));

    /// <summary>A Screen = Template + slots (coherence-plan #7): a grid whose layout is
    /// <paramref name="areas"/> and whose children are placed by slot name.</summary>
    public static ResponsiveGrid Template(string? id, string areas, IReadOnlyList<IComponent> slotted) =>
        new() { Id = id, GridTemplateAreas = areas, Content = slotted };
}

/// <summary>Wraps a component and places it in a named grid area of a <see cref="ResponsiveGrid"/>
/// template. Mirrors io.mateu.uidl.data.Slotted.</summary>
public sealed record Slotted(string Slot, IComponent SlotContent) : ComponentBase;

// ── Foldout ────────────────────────────────────────────────────────────────────

/// <summary>One lateral panel of a <see cref="FoldoutLayout"/>. Closed panels render as a narrow
/// strip with the rotated title; clicking folds them out. Open controls the initial state.</summary>
public sealed record FoldoutPanel : ComponentBase
{
    public string? Title { get; init; }
    public string? Subtitle { get; init; }
    public string? Icon { get; init; }
    public bool Open { get; init; } = true;

    /// <summary>True = the author did not decide: the renderer opens the panel while it fits the row
    /// (declaration order, after the panels declared open) and folds it otherwise; Open is then
    /// ignored. Null (default) = Open decides. (Mirrors io.mateu.uidl.data.FoldoutPanel.autoOpen.)
    /// Experimental (since 3.0).</summary>
    public bool? AutoOpen { get; init; }

    /// <summary>Optional CSS length for the expanded panel (e.g. "40rem"); null = renderer default.</summary>
    public string? Width { get; init; }

    public IComponent? Content { get; init; }

    /// <summary>What the panel shows while FOLDED (the Redwood foldout-panel summary slot): a compact
    /// digest drawn in the collapsed strip under the rotated title. Travels as the child slotted
    /// "summary-N". Null = title only.</summary>
    public IComponent? Summary { get; init; }
}

/// <summary>Redwood-style foldout: a fixed overview panel on the left plus lateral fold-out panels
/// with categories of associated information.</summary>
public sealed record FoldoutLayout : ComponentBase
{
    public IComponent? Overview { get; init; }
    public IReadOnlyList<FoldoutPanel> Panels { get; init; } = [];
    /// <summary>Big heading of the optional header band above the columns (RDS "overview title").</summary>
    public string? HeaderTitle { get; init; }
    /// <summary>Label/Value chips shown under the header title.</summary>
    public IReadOnlyList<string> Badges { get; init; } = [];
    /// <summary>Overview orientation: "vertical" (left) or "horizontal" (top).</summary>
    public string Orientation { get; init; } = "vertical";
    /// <summary>Navigation Header (prev/next + go-to-parent); null hides the bar.</summary>
    public FoldoutNavigation? Navigation { get; init; }
    /// <summary>ActionId dispatched by the overview's Edit affordance; null = no Edit button.</summary>
    public string? OverviewEditActionId { get; init; }
}

/// <summary>Navigation Header of a <see cref="FoldoutLayout"/>: controls to move to the
/// previous/next object of the same type or go to the parent. Each *ActionId names a method on the
/// Foldout subclass; a null/blank id hides that control.</summary>
public sealed record FoldoutNavigation
{
    public string? Title { get; init; }
    public string? ParentLabel { get; init; }
    public string? ParentActionId { get; init; }
    public string? PreviousActionId { get; init; }
    public string? NextActionId { get; init; }
}

// ── Hero, empty state, skeleton, Gantt ─────────────────────────────────────────

/// <summary>A prominent page hero: a large title and subtitle, optionally over a background image,
/// with slotted content below (search box, call-to-action buttons…).</summary>
public sealed record HeroSection : ComponentBase
{
    public string? Title { get; init; }
    public string? Subtitle { get; init; }
    public string? Image { get; init; }
    public string? Height { get; init; }
    public bool Centered { get; init; }
    /// <summary>The band's tone: Auto (default look) or a dark tinted band with light ink.</summary>
    public HeroTone Tone { get; init; } = HeroTone.Auto;
    /// <summary>A short line ABOVE the title introducing it (the Redwood welcome page's overline:
    /// "Good morning", "Sales"…). Null/blank for none. (Java's HeroSection.overline.)
    /// Experimental (since 3.0).</summary>
    public string? Overline { get; init; }
    public IReadOnlyList<IComponent> Content { get; init; } = [];
}

/// <summary>A friendly placeholder for "there is nothing here yet": an icon, a title, a description
/// and an optional call-to-action button.</summary>
public sealed record EmptyState : ComponentBase
{
    public string? Icon { get; init; }
    public string? Title { get; init; }
    public string? Description { get; init; }
    public string? ActionId { get; init; }
    public string? ActionLabel { get; init; }
}

public enum SkeletonVariant { Text, Card, Grid, Form }

/// <summary>A shimmering placeholder shown while real content loads. Count repeats the shape
/// (lines, rows or fields).</summary>
public sealed record Skeleton : ComponentBase
{
    public SkeletonVariant Variant { get; init; } = SkeletonVariant.Text;
    public int Count { get; init; } = 3;
}

/// <summary>One bar of a <see cref="Gantt"/>: a task with a date span, optional progress and color.</summary>
public sealed record GanttTask
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public DateOnly? Start { get; init; }
    public DateOnly? End { get; init; }
    /// <summary>Completion percentage, 0–100.</summary>
    public double Progress { get; init; }
    public string? Color { get; init; }
}

/// <summary>A Gantt/timeline chart: one row per <see cref="GanttTask"/>, bars spanning the task's
/// dates on a shared time axis. Read-only by design.</summary>
public sealed record Gantt : ComponentBase
{
    public IReadOnlyList<GanttTask> Tasks { get; init; } = [];
    /// <summary>When set, clicking a bar dispatches this action carrying the clicked task id as the
    /// _clickedTaskId parameter (the interactive Gantt-page selection). Null = read-only.</summary>
    public string? OnTaskSelectionActionId { get; init; }
}

/// <summary>One row of a <see cref="PlanningBoard"/>: a bookable/assignable resource (room,
/// vehicle, employee). Group is an optional swimlane caption (e.g. floor or room type) —
/// consecutive resources sharing the same group render under one caption.</summary>
public sealed record PlanningResource
{
    public string? Id { get; init; }
    public string? Label { get; init; }
    public string? Group { get; init; }
    /// <summary>Values of the board's attribute columns, in order (e.g. "SUP", "Clean").</summary>
    public IReadOnlyList<string> Attributes { get; init; } = [];
    /// <summary>Icon shown before the label (icon name, e.g. "vaadin:star"); null for none.</summary>
    public string? Icon { get; init; }
}

/// <summary>One block of a <see cref="PlanningBoard"/>: a booking/assignment spanning Start to End
/// (inclusive) on the resource identified by ResourceId, with an optional color and status caption
/// (shown in the tooltip).</summary>
public sealed record PlanningBlock
{
    public string? Id { get; init; }
    public string? ResourceId { get; init; }
    public DateOnly? Start { get; init; }
    public DateOnly? End { get; init; }
    public string? Label { get; init; }
    public string? Color { get; init; }
    public string? Status { get; init; }
    /// <summary>Icon shown before the label (e.g. "vaadin:star" for a VIP); null for none.</summary>
    public string? Icon { get; init; }
    /// <summary>What hovering the block shows (lines separated by \n); null = label + dates.</summary>
    public string? Summary { get; init; }
    /// <summary>The time it starts, in a board by hours (<see cref="PlanningBoard.SlotMinutes"/>).</summary>
    public TimeOnly? StartTime { get; init; }
    /// <summary>The time it ends; without <see cref="End"/> it ends the day it starts.</summary>
    public TimeOnly? EndTime { get; init; }
}

/// <summary>A planning board / tape chart: one row per <see cref="PlanningResource"/>, one column
/// per day between From and To, and colored <see cref="PlanningBlock"/>s spanning their date
/// ranges on their resource's row — the rooms × days grid every hotel/rental/staffing back-office
/// needs. When SelectActionId is set, clicking a block runs that action with the block's id in
/// parameters._blockId; when MoveActionId is set, blocks can be dragged to another row/day —
/// dropping runs the action with _blockId, _resourceId, _start and _end.
/// <para>With <see cref="SlotMinutes"/> the columns are pieces of the hours of a day (From,
/// <see cref="DayStart"/> to <see cref="DayEnd"/>): the blocks say their StartTime and EndTime, and
/// the actions are told local dates and times (2027-01-04T08:30).</para></summary>
public sealed record PlanningBoard : ComponentBase
{
    public IReadOnlyList<PlanningResource> Resources { get; init; } = [];
    public IReadOnlyList<PlanningBlock> Blocks { get; init; } = [];
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public string? MoveActionId { get; init; }
    public string? SelectActionId { get; init; }
    /// <summary>Headers of the attribute columns shown next to each resource's label (e.g. "Type",
    /// "Status"); each resource carries its values in <see cref="PlanningResource.Attributes"/>.</summary>
    public IReadOnlyList<string> AttributeColumns { get; init; } = [];
    /// <summary>Action run when a block's start/end edge is dragged: _blockId, _resourceId, _start,
    /// _end (ISO dates, end inclusive). Null = not resizable.</summary>
    public string? ResizeActionId { get; init; }
    /// <summary>Action run on double click on a block: _blockId.</summary>
    public string? OpenActionId { get; init; }
    /// <summary>Action run when the user drags across EMPTY cells of a resource: _resourceId,
    /// _start, _end (end inclusive). Null = no range selection.</summary>
    public string? RangeSelectActionId { get; init; }
    /// <summary>The minutes of a column. With it the board goes by hours instead of by days.</summary>
    public int SlotMinutes { get; init; }
    /// <summary>The first hour shown of each day; the whole day when null.</summary>
    public TimeOnly? DayStart { get; init; }
    /// <summary>The last hour shown of each day.</summary>
    public TimeOnly? DayEnd { get; init; }
}

/// <summary>One card on a <see cref="KanbanColumn"/>. A card with an ActionId is clickable.</summary>
public sealed record KanbanCard
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public string? Description { get; init; }
    public string? Badge { get; init; }
    public string? Color { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>One column of a <see cref="Kanban"/> board: a title, an accent color and its cards.</summary>
public sealed record KanbanColumn
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public string? Color { get; init; }
    public IReadOnlyList<KanbanCard> Cards { get; init; } = [];
    /// <summary>How many cards it should hold (its work-in-progress limit): the header says <c>3/5</c>. The board
    /// tells; refusing the move that goes past it is the action's.</summary>
    public int? Limit { get; init; }
}

/// <summary>A kanban board: columns of cards. Cards may carry an ActionId to be clickable. With a
/// MoveActionId its cards move (drag, or a "Move to…" menu): the action runs with the card's row plus
/// parameters._cardId, _fromColumnId, _toColumnId and _toIndex. With a RowsSource it is LIVE: one card
/// per item, in the column whose Id equals the item's ColumnField (default "status"), drawn from the
/// Card template (${row.x}), coloured by CardColors, opening CardRoute — in the source's order, or sorted by
/// OrderField when set (a move then also sends the card's new order value as _toOrder, written over the
/// item's own field too). (Mirrors io.mateu.uidl.data.Kanban.)</summary>
public sealed record Kanban : ComponentBase
{
    public IReadOnlyList<KanbanColumn> Columns { get; init; } = [];
    /// <summary>The action a card move dispatches. Experimental (since 3.0).</summary>
    public string? MoveActionId { get; init; }
    /// <summary>The REST source the cards are fetched from. Experimental (since 3.0).</summary>
    public RestDataSource? RowsSource { get; init; }
    /// <summary>The item field naming a card's column. Experimental (since 3.0).</summary>
    public string? ColumnField { get; init; }
    /// <summary>The card template. Experimental (since 3.0).</summary>
    public KanbanCard? Card { get; init; }
    /// <summary>Card colours by value. Experimental (since 3.0).</summary>
    public IReadOnlyDictionary<string, string>? CardColors { get; init; }
    /// <summary>The route a card opens. Experimental (since 3.0).</summary>
    public string? CardRoute { get; init; }
    /// <summary>The item field that orders a column's cards; a move sends its new value.
    /// Experimental (since 3.0).</summary>
    public string? OrderField { get; init; }
}

/// <summary>One entry on a <see cref="Timeline"/>. Timestamp is a free-form label; an ActionId
/// makes the entry clickable.</summary>
public sealed record TimelineItem
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public string? Description { get; init; }
    public string? Timestamp { get; init; }
    public string? Icon { get; init; }
    public string? Color { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>A read-only vertical timeline / activity feed: a chronological list of entries.</summary>
public sealed record Timeline : ComponentBase
{
    public IReadOnlyList<TimelineItem> Items { get; init; } = [];
}

/// <summary>One step of a <see cref="ProgressSteps"/>. Status: done|current|upcoming.</summary>
public sealed record Step
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public string? Description { get; init; }
    public string? Status { get; init; }
}

/// <summary>A read-only progress indicator: numbered steps joined by a connector — a horizontal
/// row by default, a stacked column when Vertical (the wizard RAIL mode).</summary>
public sealed record ProgressSteps : ComponentBase
{
    public IReadOnlyList<Step> Steps { get; init; } = [];
    public bool Vertical { get; init; }
    /// <summary>The title of the screen after the last step (a wizard's result step), which is
    /// no step: a renderer that shows the finished process as one more screen names it with this
    /// instead of inventing one. Null when there is no such screen. Experimental (since 3.0).</summary>
    public string? ResultTitle { get; init; }
}

/// <summary>A compact KPI stat: value + unit, a delta with a trend (up|down|flat) and an inline
/// sparkline drawn from Spark. An ActionId makes the tile clickable.</summary>
public sealed record Stat : ComponentBase
{
    public string? Label { get; init; }
    public string? Value { get; init; }
    public string? Unit { get; init; }
    public string? Delta { get; init; }
    public string? Trend { get; init; }
    public IReadOnlyList<double> Spark { get; init; } = [];
    public string? ActionId { get; init; }
    /// <summary>For a metric that is good when it falls (overdue invoices, incidents): the trend keeps
    /// its arrow and swaps its color. Experimental (since 3.3), like Java's
    /// <c>Stat.lowerIsBetter</c>.</summary>
    public bool LowerIsBetter { get; init; }
}

/// <summary>One event on a <see cref="Calendar"/>: a title on a Date — through EndDate (inclusive)
/// when it spans several days —, optionally between StartTime and EndTime ("HH:mm", shown in the
/// week, day and list views), with an optional color and an ActionId that makes the chip
/// clickable.</summary>
public sealed record CalendarEvent
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public DateOnly? Date { get; init; }
    public DateOnly? EndDate { get; init; }
    public string? StartTime { get; init; }
    public string? EndTime { get; init; }
    public string? Color { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>How a <see cref="Calendar"/> shows its period: the Month grid, the Week (Monday to
/// Sunday around the anchor date), a single Day, or a List — the agenda of the month, grouped by
/// date. Travels in lowercase (month|week|day|list|year|rolling|past), like Java's CalendarView.
/// Since 3.4 (experimental): the Year — twelve mini-months, a click on a day or a month drilling
/// into it —, and two rolling windows: Rolling, the <see cref="Calendar.RollingDays"/> days
/// STARTING at the anchor date ("the next 30 days"), and Past, the <see cref="Calendar.PastDays"/>
/// days ENDING at it ("the past 14 days").</summary>
public enum CalendarView
{
    Month,
    Week,
    Day,
    List,
    Year,
    Rolling,
    Past,
}

/// <summary>What a <see cref="Calendar"/> shows IN a date's cell, besides its events: a short
/// Label (e.g. the availability of a hotel's Property Calendar) and a Tone (info, success,
/// warning, danger, neutral) that tints the cell.</summary>
public sealed record CalendarDay(DateOnly? Date, string? Label, string? Tone = null);

/// <summary>A calendar with events. Month is the ANCHOR date: any day of the month to show in the
/// month and list views, the day of the day view, a day of the week in the week view. View picks
/// how the period is shown (default month) and Views, when it lists more than one, lets the user
/// switch between them in place. Days put a label and a tone in each date's cell, and DayActionId
/// makes the cells clickable (the action receives the date as <c>_date</c>). RollingDays and
/// PastDays size the Rolling and Past windows (absent: 30 days each); ViewActionId, when set, makes
/// a drill-down (a day or a month of the year view, a day's "+N more") dispatch that action with
/// <c>_view</c> and <c>_date</c> instead of switching in place — what <see cref="CalendarPage"/>
/// does. The three are experimental (since 3.4).</summary>
public sealed record Calendar : ComponentBase
{
    public DateOnly? Month { get; init; }
    public IReadOnlyList<CalendarEvent> Events { get; init; } = [];
    public CalendarView? View { get; init; }
    public IReadOnlyList<CalendarView> Views { get; init; } = [];
    public IReadOnlyList<CalendarDay> Days { get; init; } = [];
    public string? DayActionId { get; init; }
    /// <summary>How many days the Rolling view shows, starting at the anchor (absent: 30).</summary>
    public int? RollingDays { get; init; }
    /// <summary>How many days the Past view shows, ending at the anchor (absent: 30).</summary>
    public int? PastDays { get; init; }
    /// <summary>The action a drill-down dispatches (with <c>_view</c> and <c>_date</c>) instead of
    /// switching the view in place.</summary>
    public string? ViewActionId { get; init; }
}

/// <summary>One plan of a <see cref="PricingTable"/>: name, price + period, features and a CTA.
/// Featured marks the recommended plan.</summary>
public sealed record PricingPlan
{
    public string? Id { get; init; }
    public string? Name { get; init; }
    public string? Price { get; init; }
    public string? Period { get; init; }
    public bool Featured { get; init; }
    public IReadOnlyList<string> Features { get; init; } = [];
    public string? CtaLabel { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>A pricing / plan-comparison table: plan cards side by side, one optionally featured.</summary>
public sealed record PricingTable : ComponentBase
{
    public IReadOnlyList<PricingPlan> Plans { get; init; } = [];
}

/// <summary>One node of an <see cref="OrgChart"/>: a title, subtitle, avatar and its children.</summary>
public sealed record OrgNode
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public string? Subtitle { get; init; }
    public string? Avatar { get; init; }
    public string? Color { get; init; }
    public string? ActionId { get; init; }
    public IReadOnlyList<OrgNode> Children { get; init; } = [];
}

/// <summary>How an <see cref="OrgChart"/> is presented: Tree — the whole hierarchy at once,
/// top-down; Focus — one node in focus (the chart's <c>Focus</c>, else the root) with its chain of
/// ancestors above it and its children below, picking one moves the focus there. Travels in
/// lowercase (tree|focus), like Java's OrgChartDisplay. Experimental (since 3.0).</summary>
public enum OrgChartDisplay
{
    Tree,
    Focus,
}

/// <summary>A read-only hierarchy chart: a root node whose children fan out below it.</summary>
public sealed record OrgChart : ComponentBase
{
    public OrgNode? Root { get; init; }
    /// <summary>The presentation (<see cref="OrgChartDisplay"/>); null = tree.
    /// Experimental (since 3.0), like Java's <c>OrgChart.display</c>.</summary>
    public OrgChartDisplay? Display { get; init; }
    /// <summary>The id of the node a Focus chart opens on (the root when null or unknown).
    /// Experimental (since 3.0), like Java's <c>OrgChart.focus</c>.</summary>
    public string? Focus { get; init; }
}

/// <summary>One cell of a <see cref="Heatmap"/>: a Date and its Value (drives color intensity).</summary>
public sealed record HeatCell
{
    public DateOnly? Date { get; init; }
    public double Value { get; init; }
    public string? Label { get; init; }
}

/// <summary>A read-only calendar heatmap (GitHub-contributions style): one square per day.</summary>
public sealed record Heatmap : ComponentBase
{
    public IReadOnlyList<HeatCell> Cells { get; init; } = [];
}

/// <summary>One stage of a <see cref="Funnel"/>: a label, value and optional bar color.</summary>
public sealed record FunnelStage
{
    public string? Label { get; init; }
    public double Value { get; init; }
    public string? Color { get; init; }
}

/// <summary>A read-only conversion funnel: stacked bars, each narrower than the last.</summary>
public sealed record Funnel : ComponentBase
{
    public IReadOnlyList<FunnelStage> Stages { get; init; } = [];
}

/// <summary>A read-only lightweight line/area chart: a single series drawn as an SVG line.</summary>
public sealed record TrendChart : ComponentBase
{
    public string? Title { get; init; }
    public IReadOnlyList<double> Values { get; init; } = [];
    public IReadOnlyList<string> Labels { get; init; } = [];
    public string? Color { get; init; }
    public bool Area { get; init; }
}

/// <summary>One cell of a <see cref="FeatureGrid"/>: an icon, title, description and optional action.</summary>
public sealed record Feature
{
    public string? Icon { get; init; }
    public string? Title { get; init; }
    public string? Description { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>A responsive grid of feature cards. Columns fixes the count (0 = auto-fit).</summary>
public sealed record FeatureGrid : ComponentBase
{
    public IReadOnlyList<Feature> Features { get; init; } = [];
    public int Columns { get; init; }
}

/// <summary>One card of a <see cref="Testimonials"/> block: a quote, an author and a rating.</summary>
public sealed record Testimonial
{
    public string? Quote { get; init; }
    public string? Author { get; init; }
    public string? Role { get; init; }
    public string? Avatar { get; init; }
    public int Rating { get; init; }
}

/// <summary>A responsive grid of testimonial / quote cards.</summary>
public sealed record Testimonials : ComponentBase
{
    public IReadOnlyList<Testimonial> Items { get; init; } = [];
}

/// <summary>One question/answer of a <see cref="Faq"/>; Open makes it start expanded.</summary>
public sealed record FaqItem
{
    public string? Question { get; init; }
    public string? Answer { get; init; }
    public bool Open { get; init; }
}

/// <summary>A read-only FAQ list: collapsible question/answer rows.</summary>
public sealed record Faq : ComponentBase
{
    public IReadOnlyList<FaqItem> Items { get; init; } = [];
}

/// <summary>A highlighted call-to-action block. Theme: info|success|warning|danger.</summary>
public sealed record CalloutCard : ComponentBase
{
    public string? Title { get; init; }
    public string? Description { get; init; }
    public string? Icon { get; init; }
    public string? CtaLabel { get; init; }
    public string? ActionId { get; init; }
    public string? Theme { get; init; }
}

/// <summary>One entry of a <see cref="CommentThread"/>; Replies nest recursively.</summary>
public sealed record Comment
{
    public string? Id { get; init; }
    public string? Author { get; init; }
    public string? Avatar { get; init; }
    public string? Text { get; init; }
    public string? Timestamp { get; init; }
    public IReadOnlyList<Comment> Replies { get; init; } = [];
}

/// <summary>A read-only discussion thread with nested replies.</summary>
public sealed record CommentThread : ComponentBase
{
    public IReadOnlyList<Comment> Comments { get; init; } = [];
}

/// <summary>One entry of a <see cref="FileList"/>: name, size, type (icon), url and/or action.</summary>
public sealed record FileItem
{
    public string? Name { get; init; }
    public string? Size { get; init; }
    public string? Type { get; init; }
    public string? Url { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>A read-only list of attached files with type icons.</summary>
public sealed record FileList : ComponentBase
{
    public IReadOnlyList<FileItem> Files { get; init; } = [];
}

/// <summary>One item of a <see cref="Checklist"/>; Done, plus an optional toggle action.</summary>
public sealed record ChecklistItem
{
    public string? Id { get; init; }
    public string? Label { get; init; }
    public bool Done { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>A checklist with a progress bar.</summary>
public sealed record Checklist : ComponentBase
{
    public string? Title { get; init; }
    public IReadOnlyList<ChecklistItem> Items { get; init; } = [];
}

/// <summary>A two-value comparison: a left and right label+value with a delta chip between them,
/// colored by Trend (up|down|flat).</summary>
public sealed record ComparisonCard : ComponentBase
{
    public string? Title { get; init; }
    public string? LeftLabel { get; init; }
    public string? LeftValue { get; init; }
    public string? RightLabel { get; init; }
    public string? RightValue { get; init; }
    public string? Delta { get; init; }
    public string? Trend { get; init; }
    /// <summary>Good when it falls (cost, errors): the delta keeps its arrow and swaps its colour
    /// (Java's ComparisonCard.lowerIsBetter, since 3.4).</summary>
    public bool LowerIsBetter { get; init; }
}

// ── Front-office UX components ─────────────────────────────────────────────────

/// <summary>A small status chip: a label on a badge-palette color
/// (normal|success|warning|error|contrast).</summary>
public sealed record Chip
{
    public string? Label { get; init; }
    public string? Color { get; init; }
}

/// <summary>One label-over-value pair of an <see cref="EntityHeader"/>. With an
/// <see cref="ActionId"/> the renderers draw a compact icon-only button right after the value
/// (e.g. a pencil next to "EMPRESA" that opens a drawer to change it); the click dispatches the
/// action with <see cref="Parameters"/> exactly like a <see cref="Button"/>.</summary>
public sealed record Fact
{
    public string? Label { get; init; }
    public string? Value { get; init; }
    /// <summary>The action the fact's button dispatches; null = display-only (no button).</summary>
    public string? ActionId { get; init; }
    /// <summary>The button's icon (a <c>vaadin:*</c> token); a pencil when null.</summary>
    public string? Icon { get; init; }
    /// <summary>The button's accessible name and tooltip (e.g. "Cambiar empresa"); the fact's
    /// label when null.</summary>
    public string? ActionLabel { get; init; }
    /// <summary>Sent with the action, like a button's parameters.</summary>
    public IReadOnlyDictionary<string, object?>? Parameters { get; init; }
}

/// <summary>Persistent context banner: identity + key facts + one highlighted metric of the
/// entity a flow operates on (e.g. the guest card of a check-in wizard). Display-only except for
/// a fact's optional action (<see cref="Fact.ActionId"/>).</summary>
public sealed record EntityHeader : ComponentBase
{
    public string? Title { get; init; }
    public IReadOnlyList<Chip> Badges { get; init; } = [];
    public string? Subtitle { get; init; }
    public IReadOnlyList<Fact> Facts { get; init; } = [];
    public string? MetricLabel { get; init; }
    public string? MetricValue { get; init; }
    public string? MetricCaption { get; init; }
}

/// <summary>Consumption vs limit (e.g. balance vs preauthorization): a formatted value over a
/// progress track. Fill color: success below WarnAt, warning ≥ WarnAt, error ≥ DangerAt
/// (thresholds optional; absent → primary color). No actions.</summary>
public sealed record Meter : ComponentBase
{
    public string? Label { get; init; }
    public double Value { get; init; }
    public double Max { get; init; }
    /// <summary>Currency-like symbol appended after the formatted value with a space.</summary>
    public string? Unit { get; init; }
    /// <summary>Muted caption below; empty → the client shows the computed fill percent.</summary>
    public string? Caption { get; init; }
    public double? WarnAt { get; init; }
    public double? DangerAt { get; init; }
}

/// <summary>Subtask completion banner: label + Done/Total pills + an optional CTA dispatching
/// ActionId. When Done == Total the banner tints success and hides the button.</summary>
public sealed record TaskProgress : ComponentBase
{
    public string? Label { get; init; }
    public int Total { get; init; }
    public int Done { get; init; }
    public string? ActionLabel { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>One row of a <see cref="StatusList"/>: icon (or an Avatar — short text like a
/// person's initials rendered in a circular avatar, taking precedence over the icon) +
/// title/description, a status chip and/or a small action button (dispatches ActionId with
/// parameters { _item: Id }).</summary>
public sealed record StatusItem
{
    public string? Id { get; init; }
    public string? Icon { get; init; }
    public string? Avatar { get; init; }
    public string? Title { get; init; }
    public string? Description { get; init; }
    public string? Status { get; init; }
    public string? StatusColor { get; init; }
    public string? ActionLabel { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>Rows with an icon, text, status chip and/or action — incidents, side-effects
/// checklists. Compact tightens the row padding for dense screens; Frameless keeps the row
/// dividers but drops the outer border (the host provides the framing).</summary>
public sealed record StatusList : ComponentBase
{
    public IReadOnlyList<StatusItem> Items { get; init; } = [];
    public bool Compact { get; init; }
    public bool Frameless { get; init; }
    /// <summary>Makes every row clickable: clicking one dispatches this action with { _item: id }.</summary>
    public string? RowActionId { get; init; }
}

/// <summary>A plain bulleted list (&lt;ul&gt;) of text items — the lightweight counterpart of
/// <see cref="StatusList"/> for read-only enumerations (preferences, highlights, notes).</summary>
public sealed record BulletedList : ComponentBase
{
    public IReadOnlyList<string> Items { get; init; } = [];
}

/// <summary>An action of an <see cref="ActionPanel"/>. Populated marks an action with data behind
/// it (listed first and emphasised); a Count greater than zero implies it and is shown next to the
/// label ("Traces (3)").</summary>
public sealed record ActionPanelItem(string Label, string ActionId)
{
    public IReadOnlyDictionary<string, object?>? Parameters { get; init; }
    public int? Count { get; init; }
    public bool Populated { get; init; }
    public bool Disabled { get; init; }
}

/// <summary>A column of an <see cref="ActionPanel"/>: a title and its actions.</summary>
public sealed record ActionPanelCategory(string Title)
{
    public IReadOnlyList<ActionPanelItem> Actions { get; init; } = [];
}

/// <summary>A categorised ACTION PANEL: a trigger button opening a layer with the record's actions
/// grouped in columns, one per category — the "I want to…" menu of back-office suites. Each column
/// shows up to MaxPerCategory actions (0 = 10) and a "Show more"; HideUnpopulatedToggle offers to
/// hide the actions without data. Shortcut (e.g. "ctrl+i") opens it from the keyboard.
/// Inline draws the same panel IN the page as a link cloud for a record page: one block per
/// category in up to Columns columns (0 = 3, fewer on narrow screens), populated links first and in
/// bold, empty ones dimmed; Label is then an optional heading and Shortcut is ignored.</summary>
public sealed record ActionPanel : ComponentBase
{
    public string? Label { get; init; }
    public string? Shortcut { get; init; }
    public IReadOnlyList<ActionPanelCategory> Categories { get; init; } = [];
    public int MaxPerCategory { get; init; }
    public bool HideUnpopulatedToggle { get; init; }
    public bool Inline { get; init; }
    public int Columns { get; init; }
}

/// <summary>A column of a <see cref="MatrixGrid"/>. Consecutive columns sharing a Group (e.g. the
/// month) get a spanning header above theirs; Tone (info, success, warning, danger, neutral) tints
/// the whole column — weekends, a special event. Past greys the column and leaves its cells
/// read-only (a day already gone); Editor types its cells, over the row's editor (wave 2,
/// experimental).</summary>
public sealed record MatrixColumn(string Id, string Label)
{
    public string? Group { get; init; }
    public string? Tone { get; init; }
    /// <summary>Greyed, never edited (a day already gone). Experimental (since 3.0).</summary>
    public bool Past { get; init; }
    /// <summary>How the column's cells are edited; wins over the row's. Experimental (since 3.0).</summary>
    public MatrixEditor? Editor { get; init; }
}

/// <summary>A cell of a <see cref="MatrixGrid"/>: its displayed Value, an optional Tone (its FILL)
/// and whether it is a Link that runs the grid's CellActionId. Since wave 2 (experimental): Mark is
/// a second, independent state drawn as a ring in a tone; Icon a glyph token beside the value;
/// Tooltip a text shown on hover/focus and read with the cell; Disabled a cell that does not exist
/// (31 February) — never selected nor edited; Past a greyed cell — shown, not edited.</summary>
public sealed record MatrixCell(string? Value)
{
    public string? Tone { get; init; }
    public bool Link { get; init; }
    public string? Mark { get; init; }
    public string? Icon { get; init; }
    public string? Tooltip { get; init; }
    public bool Disabled { get; init; }
    public bool Past { get; init; }
    /// <summary>The cell's value in each of the grid's <see cref="MatrixLayer"/>s, by layer id (3.4);
    /// Value stays the FIRST layer's when Values does not name it.</summary>
    public IReadOnlyDictionary<string, string>? Values { get; init; }

    public static MatrixCell Of(object? value) => new(value is null ? "" : Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture));

    /// <summary>A cell that does not exist in the grid's shape (a day a month does not have).</summary>
    public static MatrixCell None() => new("") { Disabled = true };

    /// <summary>A cell with one value per layer (<c>layerId → value</c>); numbers and other objects are
    /// written as text (invariant culture), nulls left out.</summary>
    public static MatrixCell OfLayers(IEnumerable<KeyValuePair<string, object?>>? values)
    {
        var map = new OrderedDictionary<string, string>();
        foreach (var (key, value) in values ?? [])
            if (key is not null && value is not null)
                map[key] = Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture) ?? "";
        return new("") { Values = map };
    }
}

/// <summary>A row of a <see cref="MatrixGrid"/>: one cell per column, in column order. Editable lets
/// its cells be edited in place; Emphasis marks a total or key row. Since wave 2 (experimental):
/// Children are sub-rows drawn indented and shaded under it, starting folded when Collapsed; Editor
/// types its cells; Attributes are values shown in the grid's AttributeColumns and matched by its
/// row filter.</summary>
public sealed record MatrixRow(string Id, string Label)
{
    public IReadOnlyList<MatrixCell> Cells { get; init; } = [];
    public bool Editable { get; init; }
    public bool Emphasis { get; init; }
    public IReadOnlyList<MatrixRow> Children { get; init; } = [];
    public bool Collapsed { get; init; }
    public MatrixEditor? Editor { get; init; }
    public IReadOnlyDictionary<string, string?>? Attributes { get; init; }
}

/// <summary>A collapsible group of rows of a <see cref="MatrixGrid"/>; Collapsed is its initial
/// state. A blank Id gets "section&lt;index&gt;" on the wire. Header is a free text drawn on the
/// section's header line, beside its title (wave 2, experimental).</summary>
public sealed record MatrixSection
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public bool Collapsed { get; init; }
    public IReadOnlyList<MatrixRow> Rows { get; init; } = [];
    public string? Header { get; init; }
}

/// <summary>A MATRIX of values by column — typically metrics or types (rows) by dates (columns), the
/// shape of an availability or forecast grid. A Link cell dispatches CellActionId on click; a cell of
/// an Editable row commits through EditActionId. Both receive { _rowId, _columnId, _value } as action
/// parameters.
/// <para>Wave 2 (experimental): Selection lets the user select cells — the selection travels as
/// <c>&lt;id&gt;_selection</c> and with every SelectionActions bulk action (<see cref="MatrixSelection"/>);
/// SelectionActionId runs on every change. EditMode Batch keeps edits in the page's state until its
/// Save (<see cref="MatrixEdits"/>); ToneRules re-tone cells as the user types; Legend explains fills
/// and marks; RowFilter shows a filter box, AttributeColumns frozen columns of the rows' attributes;
/// AddColumnActionId a "+" column header labelled AddColumnLabel. <see cref="MonthDayStrip"/> builds
/// a month × day strip.</para></summary>
public sealed record MatrixGrid : ComponentBase
{
    public string? RowHeaderLabel { get; init; }
    public IReadOnlyList<MatrixColumn> Columns { get; init; } = [];
    public IReadOnlyList<MatrixSection> Sections { get; init; } = [];
    public string? CellActionId { get; init; }
    public string? EditActionId { get; init; }
    public MatrixSelectionMode Selection { get; init; } = MatrixSelectionMode.None;
    public IReadOnlyList<MatrixSelectionAction> SelectionActions { get; init; } = [];
    public string? SelectionActionId { get; init; }
    public MatrixEditMode EditMode { get; init; } = MatrixEditMode.Immediate;
    public IReadOnlyList<MatrixToneRule> ToneRules { get; init; } = [];
    public IReadOnlyList<MatrixLegendItem> Legend { get; init; } = [];
    public bool RowFilter { get; init; }
    public IReadOnlyList<MatrixColumn> AttributeColumns { get; init; } = [];
    public string? AddColumnActionId { get; init; }
    public string? AddColumnLabel { get; init; }
    /// <summary>The layers every cell holds a value in (3.4, experimental): the user picks the layers
    /// shown, in the browser; an edit says which layer changed (<c>_layer</c>, or
    /// <c>&lt;gridId&gt;_edits_&lt;layerId&gt;</c> in batch mode — <see cref="MatrixEdits.From(Mateu.Dtos.RunActionRqDto?, string, string?)"/>).</summary>
    public IReadOnlyList<MatrixLayer> Layers { get; init; } = [];
    /// <summary>Draws « / » to page the date window: the action runs with <c>_direction</c> and
    /// <c>_windowStart</c> (<see cref="WindowStart"/>) — read them with <see cref="MatrixWindow"/> —
    /// and answers with the page for the new window; WindowLabel is shown between the arrows (3.4).</summary>
    public string? WindowActionId { get; init; }
    public string? WindowStart { get; init; }
    public string? WindowLabel { get; init; }

    /// <summary>Column id of a day of the month in a <see cref="MonthDayStrip"/>: d1 … d31.</summary>
    public static string DayColumnId(int dayOfMonth) => "d" + dayOfMonth;

    /// <summary>Row id of a month in a <see cref="MonthDayStrip"/>: 2026-05.</summary>
    public static string MonthRowId(int year, int month) =>
        year.ToString("D4", System.Globalization.CultureInfo.InvariantCulture) + "-"
        + month.ToString("D2", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>A month × day strip: one row per month from <paramref name="from"/>'s month to
    /// <paramref name="to"/>'s (both included; the day of either is ignored), 31 day columns
    /// (d1…d31); the days a month does not have are disabled cells. Each real day's cell comes from
    /// <paramref name="cellOf"/>. Rows are labelled "May 2026" — in English unless a
    /// <paramref name="culture"/> is given. Selection is RowRange (a date range across months); set
    /// the other members with <c>with { … }</c>. Experimental (since 3.0).</summary>
    public static MatrixGrid MonthDayStrip(string id, DateOnly from, DateOnly to,
        Func<DateOnly, MatrixCell?> cellOf, System.Globalization.CultureInfo? culture = null)
    {
        culture ??= System.Globalization.CultureInfo.GetCultureInfo("en");
        var columns = Enumerable.Range(1, 31)
            .Select(d => new MatrixColumn(DayColumnId(d), d.ToString(System.Globalization.CultureInfo.InvariantCulture)))
            .ToList();
        var rows = new List<MatrixRow>();
        for (var m = new DateOnly(from.Year, from.Month, 1); m <= new DateOnly(to.Year, to.Month, 1); m = m.AddMonths(1))
        {
            var length = DateTime.DaysInMonth(m.Year, m.Month);
            var cells = new List<MatrixCell>();
            for (var d = 1; d <= 31; d++)
                cells.Add(d > length ? MatrixCell.None() : cellOf(new DateOnly(m.Year, m.Month, d)) ?? MatrixCell.Of(""));
            var name = culture.DateTimeFormat.GetMonthName(m.Month);
            if (name.Length > 0) name = culture.TextInfo.ToUpper(name[0]) + name[1..];
            rows.Add(new MatrixRow(MonthRowId(m.Year, m.Month),
                name + " " + m.Year.ToString(System.Globalization.CultureInfo.InvariantCulture)) { Cells = cells });
        }
        return new MatrixGrid
        {
            Id = id,
            Columns = columns,
            Sections = [new MatrixSection { Id = "months", Rows = rows }],
            Selection = MatrixSelectionMode.RowRange,
        };
    }
}

/// <summary>One point on a <see cref="Map"/> (mirrors Java's MapMarker): a pin at Latitude/Longitude
/// with an optional label (shown on hover/popup), description and color.</summary>
public sealed record MapMarker
{
    public string? Id { get; init; }
    public double Latitude { get; init; }
    public double Longitude { get; init; }
    public string? Label { get; init; }
    public string? Description { get; init; }
    public string? Color { get; init; }
}

/// <summary>A street map (mirrors Java's io.mateu.uidl.data.Map): Position is the centre as
/// "lat, lon" (free string), Zoom the zoom level as a string. When MarkerActionId is set, clicking
/// a marker runs that action with the marker's id in parameters._markerId. TileUrl (a Leaflet-style
/// template) and Attribution pick the tile provider; null keeps OpenStreetMap.</summary>
public sealed record Map : ComponentBase
{
    public string? Position { get; init; }
    public string? Zoom { get; init; }
    public IReadOnlyList<MapMarker> Markers { get; init; } = [];
    public string? MarkerActionId { get; init; }
    public string? TileUrl { get; init; }
    public string? Attribution { get; init; }
}

/// <summary>A place to DROP dragged listing rows (a listing decorated [DragRows(type)]): a titled
/// area wrapping any <see cref="Content"/>. When rows of the <see cref="Accept"/>ed type are dropped
/// on it, it runs <see cref="ActionId"/> with its <see cref="Parameters"/> plus _draggedIds (the
/// dragged rows' ids) and _dragType (mirrors Java's DropZone).</summary>
public sealed record DropZone : ComponentBase
{
    public string? Accept { get; init; }
    public string? ActionId { get; init; }
    public IReadOnlyDictionary<string, object?> Parameters { get; init; } = new Dictionary<string, object?>();
    public string? Title { get; init; }
    public string? Subtitle { get; init; }
    public IReadOnlyList<IComponent> Content { get; init; } = [];
}

/// <summary>A compact inline banner: a theme-tinted strip with a severity icon and one line of
/// text (e.g. "2 quejas pendientes"), plus an optional right-aligned action. Theme: "info" |
/// "success" | "warning" | "danger" (default info).</summary>
public sealed record Notice(string Text) : ComponentBase
{
    public string? Theme { get; init; }
    public string? Icon { get; init; }
    /// <summary>Suppresses the severity icon entirely.</summary>
    public bool NoIcon { get; init; }
    public string? ActionLabel { get; init; }
    public string? ActionId { get; init; }
    /// <summary>Right-aligned state text rendered where the action button goes.</summary>
    public string? Status { get; init; }
    /// <summary>Tight variant: no block margins and reduced padding.</summary>
    public bool Slim { get; init; }
    /// <summary>Spans the full form width (all columns).</summary>
    public bool FullWidth { get; init; }
    /// <summary>Content renders on the SAME line as the text instead of below it.</summary>
    public bool InlineContent { get; init; }
    /// <summary>Arbitrary components rendered inside the tinted strip, below the text.</summary>
    public IReadOnlyList<IComponent> Content { get; init; } = [];
}

/// <summary>
/// A genuinely NEW component type the platform does not ship (coherence-plan #14): the per-renderer
/// escape hatch. Unlike a business component (composition of known pieces that ports for free), a
/// custom component is a new RENDERING — each renderer registers against <see cref="Name"/> and
/// degrades to the &lt;mateu-unsupported&gt; placeholder when it has none. The model only DECLARES it
/// (a type name, a <see cref="Props"/> bag the renderer reads, and slotted <see cref="Content"/>);
/// the wire carries exactly that as data, so backend parity is cheap even though rendering is not.
/// </summary>
public sealed record CustomComponent(string Name) : ComponentBase
{
    /// <summary>The properties the renderer reads.</summary>
    public IReadOnlyDictionary<string, object> Props { get; init; } = new Dictionary<string, object>();
    /// <summary>Slotted children (ordinary components).</summary>
    public IReadOnlyList<IComponent> Content { get; init; } = [];
}

/// <summary>One card of a <see cref="TaskQueue"/> group. Selected renders with an accent
/// border + tinted background.</summary>
public sealed record QueueItem
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public string? Caption { get; init; }
    public IReadOnlyList<Chip> Badges { get; init; } = [];
    public bool Selected { get; init; }
    /// <summary>An optional button on the card ("Claim"), dispatching <see cref="ActionId"/> with
    /// <c>{ "_item": id }</c> (Java's QueueItem.actionLabel/actionId).</summary>
    public string? ActionLabel { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>One labeled group of a <see cref="TaskQueue"/>.</summary>
public sealed record QueueGroup
{
    public string? Label { get; init; }
    public IReadOnlyList<QueueItem> Items { get; init; } = [];
}

/// <summary>Grouped work queue (e.g. arrivals/departures rail). Clicking a card dispatches the
/// component-level ActionId with parameters { _item: id }.</summary>
public sealed record TaskQueue : ComponentBase
{
    public string? ActionId { get; init; }
    public IReadOnlyList<QueueGroup> Groups { get; init; } = [];
}

/// <summary>One cell of a <see cref="ResourceGrid"/>: title + subtitle + status chip, optional
/// colored note. Disabled → no pointer; Recommended → accent border + floating tag;
/// Selected → accent border + tint.</summary>
public sealed record ResourceItem
{
    public string? Id { get; init; }
    public string? Title { get; init; }
    public string? Subtitle { get; init; }
    public string? StatusLabel { get; init; }
    public string? StatusColor { get; init; }
    public string? Note { get; init; }
    public string? NoteColor { get; init; }
    public bool Disabled { get; init; }
    public bool Recommended { get; init; }
    public bool Selected { get; init; }
}

/// <summary>Availability/selection grid (e.g. a room picker). Columns fixes the count
/// (0 = auto-fill). Clicking an enabled item dispatches ActionId with { _item: id }.</summary>
public sealed record ResourceGrid : ComponentBase
{
    public string? ActionId { get; init; }
    public int Columns { get; init; }
    /// <summary>Text of the floating mini-tag on recommended items (default "Recommended").</summary>
    public string? RecommendedLabel { get; init; }
    public IReadOnlyList<ResourceItem> Items { get; init; } = [];
}

/// <summary>Current vs upgrade offer card: optional image header, floating Tag chip, feature
/// chips and a footer — Current shows the muted CurrentLabel (no CTA); otherwise a primary
/// button ActionLabel with PriceLabel dispatching ActionId. For toggle offers set Added from
/// the server state: the CTA turns success green and shows AddedLabel; clicking dispatches the
/// same ActionId again so the action can toggle it back.</summary>
public sealed record OfferCard : ComponentBase
{
    public string? Tag { get; init; }
    public string? Title { get; init; }
    public string? Subtitle { get; init; }
    public string? Image { get; init; }
    public IReadOnlyList<string> Features { get; init; } = [];
    public string? PriceLabel { get; init; }
    public string? ActionLabel { get; init; }
    public string? ActionId { get; init; }
    public bool Current { get; init; }
    public string? CurrentLabel { get; init; }
    public bool Added { get; init; }
    public string? AddedLabel { get; init; }
}

/// <summary>One priced extra of an <see cref="AddOnPicker"/>. When IncludedLabel is present it is
/// shown instead of the price and the toggle is hidden. Added seeds the toggle state.</summary>
public sealed record AddOn
{
    public string? Id { get; init; }
    public string? Icon { get; init; }
    public string? Title { get; init; }
    public string? Description { get; init; }
    public double? Price { get; init; }
    /// <summary>Price period/unit shown after the amount (e.g. "estancia" → "€ 343,00 / estancia").</summary>
    public string? Unit { get; init; }
    public string? IncludedLabel { get; init; }
    public bool Added { get; init; }
}

/// <summary>Priced extras with a live running total. Each toggle dispatches ActionId with
/// { _item: id, _added: bool, _total: number } when present.</summary>
public sealed record AddOnPicker : ComponentBase
{
    public string? TotalLabel { get; init; }
    public string? Currency { get; init; }
    public string? ActionId { get; init; }
    public IReadOnlyList<AddOn> Items { get; init; } = [];
}

/// <summary>One row of a <see cref="Ledger"/>. Included lines show IncludedLabel (default
/// "Included") instead of an amount; negative amounts render error-red.</summary>
public sealed record LedgerLine
{
    public string? Concept { get; init; }
    public double? Amount { get; init; }
    public bool Included { get; init; }
    public string? IncludedLabel { get; init; }
}

/// <summary>Folio breakdown with a total. Total null → the client computes the sum of the
/// non-included amounts. No actions.</summary>
public sealed record Ledger : ComponentBase
{
    public string? Currency { get; init; }
    public string? TotalLabel { get; init; }
    public IReadOnlyList<LedgerLine> Lines { get; init; } = [];
    public double? Total { get; init; }
}

/// <summary>One selectable method of a <see cref="PaymentPicker"/>.</summary>
public sealed record PaymentMethod
{
    public string? Id { get; init; }
    public string? Label { get; init; }
}

/// <summary>Payment method + context + confirm CTA: segmented method buttons (client-side state
/// seeded from Selected), an optional context chip, and a primary ConfirmLabel button
/// dispatching ActionId with { _method: selectedId }.</summary>
public sealed record PaymentPicker : ComponentBase
{
    public string? ActionId { get; init; }
    /// <summary>Dispatched with { _method: id } every time the user picks a method.</summary>
    public string? MethodActionId { get; init; }
    public IReadOnlyList<PaymentMethod> Methods { get; init; } = [];
    public string? Selected { get; init; }
    public string? ContextLabel { get; init; }
    public string? ContextValue { get; init; }
    public string? ConfirmLabel { get; init; }
}

/// <summary>One monitored process of a <see cref="ProcessMonitor"/>. Status (ok|warning|error)
/// drives the colored dot; ActionLabel/ActionId show a small fix button (no parameters).</summary>
public sealed record ProcessItem
{
    public string? Id { get; init; }
    public string? Name { get; init; }
    public IReadOnlyList<string> Systems { get; init; } = [];
    public int Ok { get; init; }
    public int Warnings { get; init; }
    public int Errors { get; init; }
    public string? Status { get; init; }
    public string? ActionLabel { get; init; }
    public string? ActionId { get; init; }
}

/// <summary>Monitored automation processes with health counters and an optional fix action.</summary>
public sealed record ProcessMonitor : ComponentBase
{
    public IReadOnlyList<ProcessItem> Items { get; init; } = [];
}

// ── Generic building blocks (used by archetypes and free composition) ──────────

/// <summary>A plain text block. Size: "xl" | "l" | "m" | "s" | "xs" — m (or null) applies
/// nothing, the rest enlarge/reduce the font. NoMargins drops the container's block margins,
/// independent of Size.</summary>
public sealed record Text(string Content) : ComponentBase
{
    public string? Size { get; init; }
    public bool NoMargins { get; init; }
    /// <summary>The HTML container element (div, p, h1…h6, span); null → div.</summary>
    public string? Container { get; init; }
    /// <summary>Style variants of the text (Java's Text.variants).</summary>
    public IReadOnlyList<string>? Variants { get; init; }
    /// <summary>HTML attributes set on the text's element (Java's Text.attributes).</summary>
    public IReadOnlyDictionary<string, string>? Attributes { get; init; }
}

/// <summary>A horizontal divider line (&lt;hr&gt;) separating contents inside a section, form or
/// layout. Declaratively, mark a property with [SeparatorBefore] to paint one above it.</summary>
public sealed record Separator : ComponentBase;

/// <summary>A piece of code as it is written: monospaced, with its spaces, in colour, with a Copy button; a
/// <c>${…}</c> in it is code. With <see cref="Before"/> it shows what changed from that text to <see cref="CodeText"/>.
/// With a <see cref="LineActionId"/> each line's number runs that action with <c>_line</c> and <c>_endLine</c>, the
/// same line; with Shift, the range from the last line picked (and, in a difference, <c>_side</c>). (Mirrors io.mateu.uidl.data.Code; the text is <c>code</c> in YAML.) Experimental.</summary>
public sealed record Code : ComponentBase
{
    // a C# member cannot share its record's name: the `code` key is CodeText
    public string CodeText { get; init; } = "";
    /// <summary>What it is written in; none: what the extension of FileName says.</summary>
    public string? Language { get; init; }
    public string? FileName { get; init; }
    /// <summary>The text <see cref="CodeText"/> replaces: the difference is shown.</summary>
    public string? Before { get; init; }
    public bool LineNumbers { get; init; }
    /// <summary>The number of the first line (0 reads as 1).</summary>
    public int FirstLine { get; init; }
    public bool WrapLines { get; init; }
    public string? LineActionId { get; init; }
    /// <summary>The two texts of a difference in two columns, when the component is wide enough for them.</summary>
    public bool SideBySide { get; init; }
    /// <summary>What is drawn under some lines.</summary>
    public IReadOnlyList<CodeNote> Notes { get; init; } = [];
}

/// <summary>Something about some lines of a <see cref="Code"/>, drawn under the last one of them:
/// <see cref="Content"/> is any component (a discussion, a form with its buttons), whose fields and actions are the
/// page's; without it the lines are only marked. (Mirrors io.mateu.uidl.data.CodeNote.)</summary>
public sealed record CodeNote
{
    public int Line { get; init; }
    /// <summary>The last line, 0: <see cref="Line"/> itself.</summary>
    public int EndLine { get; init; }
    /// <summary>In a difference, whose numbers they are: "before" or "after".</summary>
    public string? Side { get; init; }
    public IComponent? Content { get; init; }
}

/// <summary>Formatted text written in Markdown.</summary>
public sealed record Markdown : ComponentBase
{
    public string MarkdownText { get; init; } = "";
}

/// <summary>An image, by url or data URI.</summary>
public sealed record Image : ComponentBase
{
    public string Src { get; init; } = "";

    /// <summary>The text alternative a screen reader reads; <c>""</c> declares the image
    /// decorative. Null = none declared. Experimental (since 3.0).</summary>
    public string? Alt { get; init; }
}

/// <summary>A small status chip (Color: normal | success | error | warning | contrast).</summary>
public sealed record Badge : ComponentBase
{
    public string Text { get; init; } = "";
    public string? IconOnLeft { get; init; }
    public string? IconOnRight { get; init; }
    public string? Color { get; init; }
    public bool Primary { get; init; }
    public bool Small { get; init; }
    public bool Pill { get; init; }
}

/// <summary>A person's picture, or their initials.</summary>
public sealed record Avatar : ComponentBase
{
    public string? Name { get; init; }
    public string? Abbreviation { get; init; }
    public string? Image { get; init; }
}

/// <summary>Overlapping avatars; beyond MaxItemsVisible (0 = all) the rest show as +N.</summary>
public sealed record AvatarGroup : ComponentBase
{
    public IReadOnlyList<Avatar> Avatars { get; init; } = [];
    public int MaxItemsVisible { get; init; }
}

public sealed record ChartDataset
{
    public string? Label { get; init; }
    public IReadOnlyList<double> Data { get; init; } = [];
}

public sealed record ChartData
{
    public IReadOnlyList<string> Labels { get; init; } = [];
    public IReadOnlyList<ChartDataset> Datasets { get; init; } = [];
}

/// <summary>A chart (ChartType: bar | line | pie | doughnut | radar | polarArea | scatter | bubble).</summary>
public sealed record Chart : ComponentBase
{
    public string ChartType { get; init; } = "bar";
    public ChartData? ChartData { get; init; }
    public IReadOnlyDictionary<string, object?>? ChartOptions { get; init; }

    /// <summary>Runs when a point, a bar or a slice is pressed, told <c>_label</c>, <c>_dataset</c>,
    /// <c>_index</c> and <c>_value</c>.</summary>
    public string? ActionId { get; init; }
}

/// <summary>A BPMN 2.0 diagram from its XML (read-only).</summary>
public sealed record Bpmn : ComponentBase
{
    public string Xml { get; init; } = "";
}

/// <summary>A progress bar: Value between Min and Max (or the state at ValueKey).</summary>
public sealed record ProgressBar : ComponentBase
{
    public double Value { get; init; }
    public double Min { get; init; }
    public double Max { get; init; } = 1;
    public bool Indeterminate { get; init; }
    public string? ValueKey { get; init; }
    public string? Text { get; init; }
    public string? Theme { get; init; }
}

/// <summary>A hyperlink. Target "_blank" opens in a new tab (the renderer adds rel=noopener).
/// (C# analogue of io.mateu.uidl.data.Anchor.)</summary>
public sealed record Anchor(string Text, string Url) : ComponentBase
{
    public string? Target { get; init; }
}

/// <summary>A button dispatching an action (a method name on the view). A button carrying
/// <see cref="Buttons"/> is a GROUP (Java's ButtonGroup): with no action of its own a dropdown
/// labelled <see cref="Label"/> opening them; with its own <see cref="ActionId"/> a SPLIT button —
/// it runs its action from the button and an adjacent ▾ opens the rest. Build them with
/// <c>Group</c> and <c>Split</c>.</summary>
public sealed record Button(string Label, string ActionId) : ComponentBase, IActionItem
{
    public bool Primary { get; init; }

    /// <summary>The buttons behind this one's ▾ (a dropdown group or a split button); empty = a
    /// plain button.</summary>
    public IReadOnlyList<Button> Buttons { get; init; } = [];

    /// <summary>A dropdown: one trigger labelled <paramref name="label"/> opening
    /// <paramref name="buttons"/> (Java's <c>ButtonGroup.of</c>).</summary>
    public static Button Group(string label, params Button[] buttons) => new(label, "") { Buttons = buttons };

    /// <summary>A split button: <paramref name="primary"/> runs from the button, the ▾ opens
    /// <paramref name="more"/> (Java's <c>ButtonGroup.split</c>).</summary>
    public static Button Split(Button primary, params Button[] more) => primary with { Buttons = more };

    /// <summary>A dropdown whose <paramref name="items"/> may nest groups (submenus), name
    /// sections (<see cref="ActionSection"/>) and draw separators (<see cref="Separator"/>) — the
    /// items are flattened into <see cref="Buttons"/> (Java's <c>ButtonGroup.items</c>).</summary>
    public static Button Group(string label, params IActionItem[] items) =>
        new(label, "") { Buttons = ActionItems.Flatten(items) };

    /// <summary>A split button whose ▾ items may nest groups, name sections and draw separators.</summary>
    public static Button Split(Button primary, params IActionItem[] items) =>
        primary with { Buttons = ActionItems.Flatten(items) };

    /// <summary>A separator between two items of a menu: the next item gets
    /// <see cref="SeparatorBefore"/> (Java's <c>MenuSeparator</c>).</summary>
    public static MenuSeparator Separator() => MenuSeparator.Instance;

    /// <summary>Draws a separator before this item inside its menu.</summary>
    public bool SeparatorBefore { get; init; }

    /// <summary>The heading of the section this item belongs to inside its menu: consecutive
    /// siblings with the same non-blank section form one (set by <see cref="ActionSection"/>).</summary>
    public string? Section { get; init; }

    /// <summary>An expression (scope <c>state</c>, <c>data</c>, <c>appState</c>, <c>appData</c>,
    /// <c>selection</c>, <c>selectionCount</c>); falsy → the item is disabled. The server evaluates it
    /// again before the action runs and refuses it when false.</summary>
    public string? EnabledWhen { get; init; }

    /// <summary>An expression; falsy → the item is not drawn.</summary>
    public string? VisibleWhen { get; init; }

    /// <summary>The <c>${…}</c> text shown while the item is disabled (tooltip and accessible
    /// description); also the server's refusal when <see cref="EnabledWhen"/> is false.</summary>
    public string? DisabledReason { get; init; }

    /// <summary>The <c>${…}</c> question the client asks (OK/Cancel) before dispatching.</summary>
    public string? Confirm { get; init; }

    /// <summary>Rendered disabled (e.g. a YAML <c>disabledUnless:</c> the caller does not satisfy, a
    /// button naming a declared action the caller may not run, or a Toggle.Disabled affordance).</summary>
    public bool Disabled { get; init; }

    /// <summary>Explicit button style ("primary" | "secondary" | "tertiary"…); null keeps
    /// <see cref="Primary"/>'s choice.</summary>
    public string? ButtonStyle { get; init; }

    /// <summary>The icon drawn before / after the label (e.g. <c>vaadin:cog</c>).</summary>
    public string? IconOnLeft { get; init; }
    public string? IconOnRight { get; init; }

    /// <summary>The button's colour (normal | success | error | contrast); null = normal.</summary>
    public string? Color { get; init; }

    /// <summary>Extra parameters merged into the dispatched action request (e.g. the conflict
    /// dialog's <c>_forceOverwrite</c>).</summary>
    public IReadOnlyDictionary<string, object?>? Parameters { get; init; }

    /// <summary>A route this button NAVIGATES to on the client instead of running an action — the
    /// button form of a menu link (Java: a Button whose actionable is a RouteLink; YAML
    /// <c>actionable: {type: RouteLink, route: products}</c>). Relative to the mount; may carry
    /// <c>${state.x}</c> templates the browser interpolates. Null = the button runs <see cref="ActionId"/>.</summary>
    public string? Route { get; init; }
}

/// <summary>An item of a button group: a <see cref="Button"/> (a nested group is a Button with
/// Buttons), an <see cref="ActionSection"/> or a <see cref="MenuSeparator"/>.</summary>
public interface IActionItem;

/// <summary>A named section inside a menu: its items get <see cref="Button.Section"/> =
/// <see cref="Label"/> (Java's <c>ActionSection</c>).</summary>
public sealed record ActionSection(string Label, IReadOnlyList<IActionItem> Items) : IActionItem
{
    public ActionSection(string label, params IActionItem[] items) : this(label, (IReadOnlyList<IActionItem>)items) { }
}

/// <summary>A separator inside a menu: the item after it draws a separator before itself (Java's
/// <c>MenuSeparator</c>). Build it with <see cref="Button.Separator"/>.</summary>
public sealed record MenuSeparator : IActionItem
{
    public static readonly MenuSeparator Instance = new();
}

/// <summary>Flattens action items into the buttons of a group.</summary>
public static class ActionItems
{
    /// <summary>Sections into their items (carrying the section's label), separators into the
    /// <see cref="Button.SeparatorBefore"/> of the next item; a trailing separator is dropped.</summary>
    public static IReadOnlyList<Button> Flatten(IEnumerable<IActionItem> items)
    {
        var output = new List<Button>();
        var separator = false;
        Add(items, null);
        return output;

        void Add(IEnumerable<IActionItem> list, string? section)
        {
            foreach (var item in list)
            {
                switch (item)
                {
                    case MenuSeparator:
                        separator = true;
                        break;
                    case ActionSection s:
                        Add(s.Items, s.Label);
                        break;
                    case Button b:
                        var button = b;
                        if (section is not null) button = button with { Section = section };
                        if (separator) button = button with { SeparatorBefore = true };
                        separator = false;
                        output.Add(button);
                        break;
                }
            }
        }
    }
}

/// <summary>A column of a <see cref="ListingComponent"/> (YAML <c>type: GridColumn</c>): the row
/// field it shows, how it reads and whether its header sorts (mirrors Java's data.GridColumn as a
/// listing column).</summary>
public sealed record ListingColumn(string Id, string Label)
{
    /// <summary>string | integer | number | boolean | date | money | status…; null = string.</summary>
    public string? DataType { get; init; }
    public string? Stereotype { get; init; }
    public bool Sortable { get; init; }
    /// <summary>The column holding the row's identity (what a row route / selection keys on).</summary>
    public bool Identifier { get; init; }
    /// <summary>A fixed CSS width; null = size to content.</summary>
    public string? Width { get; init; }
    public string? Align { get; init; }
    /// <summary>A status column's badge tone per value (success | warning | danger | info | neutral).</summary>
    public IReadOnlyDictionary<string, string>? Tones { get; init; }
    /// <summary>The icon each value is drawn as (Java's GridColumn.icons, 3.0.23).</summary>
    public IReadOnlyDictionary<string, IconSpec>? Icons { get; init; }
    /// <summary>Cell tone rules, in order (Java's GridColumn.toneWhen, 3.0.23).</summary>
    public IReadOnlyList<ToneRule>? ToneWhen { get; init; }
    /// <summary>Which columns go first when the listing must drop some (1 = most important); null
    /// = unranked.</summary>
    public int? Priority { get; init; }
    /// <summary>The action a click on the cell runs with the row (e.g. <c>view</c>: the row
    /// opens); null = a plain cell.</summary>
    public string? ActionId { get; init; }
    /// <summary>The column stays in view while the rows scroll sideways.</summary>
    public bool Frozen { get; init; }
    /// <summary>The text each value is shown as.</summary>
    public IReadOnlyDictionary<string, string>? ValueLabels { get; init; }
}

/// <summary>A listing authored as DATA (Java's fluent <c>Listing</c>, YAML <c>type: Listing</c>):
/// its rows come from a REST source the renderer fetches CLIENT-SIDE (<see cref="RowsSource"/>, by
/// catalogue <c>ref</c> or inline), shown in the declared <see cref="Columns"/>, with the smart
/// search bar's <see cref="Filters"/>. No view model behind it — the yaml starter's products page.
/// (Not the class-based <c>Listing&lt;TFilters, TRow&gt;</c>, which the server searches.)</summary>
public sealed record ListingComponent : ComponentBase
{
    public string? Title { get; init; }
    public string? Subtitle { get; init; }
    /// <summary>Show the free-text search box (Java's fluent default: off).</summary>
    public bool Searchable { get; init; }
    /// <summary>Rows per page; 0 = the renderer's 10.</summary>
    public int PageSize { get; init; }
    public IReadOnlyList<ListingColumn> Columns { get; init; } = [];
    public IReadOnlyList<FormField> Filters { get; init; } = [];
    public RestDataSource? RowsSource { get; init; }
    /// <summary>auto | table | list | cards | masterDetail | tree; null = auto.</summary>
    public string? GridLayout { get; init; }
    /// <summary>The layouts the user may switch the results between (table | list | cards |
    /// masterDetail), <see cref="GridLayout"/> being the default; empty = no view switcher.
    /// (Java's fluent Listing.gridLayouts.)</summary>
    public IReadOnlyList<string> GridLayouts { get; init; } = [];
    public bool Compact { get; init; }
    public string? EmptyStateMessage { get; init; }
    /// <summary>The route a row opens (<c>people/${row.id}</c>, interpolated against the clicked row
    /// by the renderer): an addressable record page for a listing with no view model. Null = rows do
    /// not navigate. (Java's fluent Listing.rowRoute.)</summary>
    public string? RowRoute { get; init; }

    // The table's presentation (Java's fluent Crudl): striped rows, column borders, wrapped cells,
    // all rows at once (no inner scroll), borders off, draggable column order, infinite scrolling /
    // lazy loading, several rows selectable (OnRowSelectionChangedActionId runs on every change), an
    // extra CSS for the grid and a fixed content height.
    public bool RowStripes { get; init; }
    public bool ColumnBorders { get; init; }
    public bool WrapCellContent { get; init; }
    public bool AllRowsVisible { get; init; }
    public bool NoBorder { get; init; }
    public bool NoRowBorder { get; init; }
    public bool ColumnReorderingAllowed { get; init; }
    public bool InfiniteScrolling { get; init; }
    public bool LazyLoading { get; init; }
    public bool MultipleRowSelectionEnabled { get; init; }
    public string? OnRowSelectionChangedActionId { get; init; }
    public string? GridStyle { get; init; }
    public string? ContentHeight { get; init; }

    // The rest of Java's fluent Listing (3.0 GA parity).
    /// <summary>table | card; null = table (Java's ListingType → the wire's crudlType).</summary>
    public string? ListingType { get; init; }
    /// <summary>Buttons above the rows (Java's Listing.toolbar).</summary>
    public IReadOnlyList<Button> Toolbar { get; init; } = [];
    /// <summary>The grid's height in rows; 0 = the renderer's own.</summary>
    public int Size { get; init; }
    /// <summary>The page shown first (0-based).</summary>
    public int InitialPage { get; init; }
    /// <summary>Components shown above / below the rows.</summary>
    public IReadOnlyList<IComponent> Header { get; init; } = [];
    public IReadOnlyList<IComponent> Footer { get; init; } = [];
    /// <summary>Shown in place of the results until the first search has run (the Redwood
    /// smart-filter-search dashboard slot); empty = none.</summary>
    public IReadOnlyList<IComponent> PreSearch { get; init; } = [];
    /// <summary>The row field that opens under the row instead of being a column, and whether a
    /// button opens it.</summary>
    public string? DetailPath { get; init; }
    public bool UseButtonForDetail { get; init; }
    /// <summary>Columns render only when scrolled into view.</summary>
    public bool LazyColumnRendering { get; init; }
    /// <summary>The grid cells' background and padding (CSS values).</summary>
    public string? VaadinGridCellBackground { get; init; }
    public string? VaadinGridCellPadding { get; init; }
    /// <summary>The search runs on Enter (and debounced while typing); default on.</summary>
    public bool SearchOnEnter { get; init; } = true;
    /// <summary>The search box takes the focus on opening; default on.</summary>
    public bool AutoFocusOnSearchText { get; init; } = true;
    /// <summary>How the filters lay out; null = auto (the smart search bar).</summary>
    public string? FiltersLayout { get; init; }
    /// <summary>The row field the rows are grouped by; null = no grouping.</summary>
    public string? GroupBy { get; init; }
    /// <summary>Buttons on every group header row.</summary>
    public IReadOnlyList<Button> GroupActions { get; init; } = [];
    /// <summary>The row field whose value (success | warning | danger | info | neutral) tones the row.</summary>
    public string? RowStatusField { get; init; }
    /// <summary>Rows can be dragged onto a DropZone accepting this type; null = not draggable.</summary>
    public string? DragType { get; init; }
    /// <summary>Row selection checkboxes.</summary>
    public bool RowsSelectionEnabled { get; init; }
    /// <summary>The toolbar actions that need a selection are drawn in a bulk bar shown while rows
    /// are selected (Java's fluent Listing.bulkBar). Experimental.</summary>
    public bool BulkBar { get; init; }

    /// <summary>Row tone rules (Java's Listing.rowToneWhen, 3.0.23).</summary>
    public IReadOnlyList<ToneRule>? RowToneWhen { get; init; }
    /// <summary>How the groups are shown; null = heading rows (Java's Listing.groupDisplay, 3.0.23).</summary>
    public GroupDisplay? GroupDisplay { get; init; }
    /// <summary>With span grouping: the parent's columns; null = the group column alone (3.0.23).</summary>
    public IReadOnlyList<string>? GroupColumns { get; init; }
    /// <summary>Where the summary band is drawn; null = above the rows (3.0.23).</summary>
    public SummaryPosition? SummaryPosition { get; init; }
}

/// <summary>An outlined card wrapping a component.</summary>
public sealed record Card : ComponentBase
{
    public string? Title { get; init; }
    public IComponent? Content { get; init; }
    /// <summary>A component drawn as the title (Java's Card.title, a component); wins over
    /// <see cref="Title"/>, which travels as a Text.</summary>
    public IComponent? TitleContent { get; init; }
    public IComponent? Subtitle { get; init; }
    public IComponent? Media { get; init; }
    public IComponent? Header { get; init; }
    public IComponent? HeaderPrefix { get; init; }
    public IComponent? HeaderSuffix { get; init; }
    public IComponent? Footer { get; init; }
    /// <summary>outlined | elevated | stretchMedia | coverMedia | horizontal…; null = outlined.</summary>
    public IReadOnlyList<string>? Variants { get; init; }
}

/// <summary>Lays its children out horizontally.</summary>
public sealed record HorizontalLayout : ComponentBase
{
    public bool Spacing { get; init; } = true;
    public IReadOnlyList<IComponent> Content { get; init; } = [];
    public bool Padding { get; init; }
    public bool Margin { get; init; }
    /// <summary>xs | s | m | l | xl.</summary>
    public string? SpacingVariant { get; init; }
    /// <summary>START | CENTER | END | BETWEEN | AROUND | EVENLY.</summary>
    public string? Justification { get; init; }
    /// <summary>START | CENTER | END | STRETCH | BASELINE.</summary>
    public string? VerticalAlignment { get; init; }
    public bool Wrap { get; init; }
    public bool FullWidth { get; init; }
    /// <summary>Each child's flex-grow, in order (added to the child's style, as Java's mapper does).</summary>
    public IReadOnlyList<int>? FlexGrows { get; init; }
}

/// <summary>Lays its children out vertically.</summary>
public sealed record VerticalLayout : ComponentBase
{
    public bool Spacing { get; init; }
    public IReadOnlyList<IComponent> Content { get; init; } = [];
    public bool Padding { get; init; }
    public bool Margin { get; init; }
    /// <summary>xs | s | m | l | xl.</summary>
    public string? SpacingVariant { get; init; }
    /// <summary>START | CENTER | END | BETWEEN | AROUND | EVENLY.</summary>
    public string? Justification { get; init; }
    /// <summary>START | CENTER | END | STRETCH | BASELINE.</summary>
    public string? HorizontalAlignment { get; init; }
    public bool Wrap { get; init; }
    public bool FullWidth { get; init; }
    /// <summary>Each child's flex-grow, in order (added to the child's style, as Java's mapper does).</summary>
    public IReadOnlyList<int>? FlexGrows { get; init; }
}

/// <summary>A responsive form grid of its content (fields, texts…), up to <see cref="MaxColumns"/>
/// columns (0 = as many as fit). The YAML <c>type: FormLayout</c>. (C# analogue of
/// io.mateu.uidl.data.FormLayout.)</summary>
public sealed record FormLayout : ComponentBase
{
    public int MaxColumns { get; init; }
    public IReadOnlyList<IComponent> Content { get; init; } = [];
    public bool AutoResponsive { get; init; }
    public bool LabelsAside { get; init; }
    public string? ColumnWidth { get; init; }
    public bool ExpandColumns { get; init; }
    public bool ExpandFields { get; init; }
    public string? ItemLabelWidth { get; init; }
    public string? ColumnSpacing { get; init; }
    public string? ItemRowSpacing { get; init; }
    public string? ItemLabelSpacing { get; init; }
}

/// <summary>One tab of a <see cref="TabLayout"/>.</summary>
public sealed record TabPanel(string Label, IComponent Content)
{
    /// <summary>A count shown on the tab.</summary>
    public string? Badge { get; init; }
    /// <summary>info, success, warning or danger; the last two draw a warning sign.</summary>
    public string? Tone { get; init; }
    /// <summary>The tab's panel is drawn when first opened.</summary>
    public bool Lazy { get; init; }
    /// <summary>The keyboard shortcut that opens the tab (e.g. <c>alt+1</c>).</summary>
    public string? Shortcut { get; init; }
    /// <summary>When true this tab is the one selected when the strip first renders (instead of the
    /// default first tab). If several tabs set it, the first one wins.</summary>
    public bool Active { get; init; }
}

/// <summary>Semantic relationship between the groups a disclosure layout (tabs, accordion, wizard…)
/// presents, carried next to the concrete widget so renderers can adapt the presentation without
/// losing the intent. (C# analogue of io.mateu.dtos.GroupRelationshipDto.)</summary>
public enum GroupRelationship { Alternative, Sequential, Simultaneous }

/// <summary>A tab strip; the first tab is active by default.</summary>
public sealed record TabLayout : ComponentBase
{
    public IReadOnlyList<TabPanel> Tabs { get; init; } = [];

    /// <summary>The semantic relationship between the tabbed groups; null = unspecified.</summary>
    public GroupRelationship? GroupRelationship { get; init; }

    /// <summary>Whether renderers may swap the concrete widget (e.g. degrade tabs to an accordion
    /// on narrow viewports) as long as the disclosure semantics are preserved.</summary>
    public bool Adaptable { get; init; }

    /// <summary>horizontal | vertical; null = the renderer's.</summary>
    public string? Orientation { get; init; }
    /// <summary>The tab strip's look (minimal, equalWidth, bordered…); null = the default.</summary>
    public string? Variant { get; init; }
}

/// <summary>Collapsible panels, one open at a time unless the variant says otherwise. (C# analogue
/// of io.mateu.uidl.data.AccordionLayout.)</summary>
public sealed record AccordionLayout : ComponentBase
{
    public IReadOnlyList<AccordionPanel> Panels { get; init; } = [];
    /// <summary>filled | reverse | small…; null = the default.</summary>
    public string? Variant { get; init; }
}

/// <summary>One panel of an <see cref="AccordionLayout"/>: a label over its content.</summary>
public sealed record AccordionPanel : ComponentBase
{
    public string Label { get; init; } = "";
    public bool Active { get; init; }
    public bool Disabled { get; init; }
    public IComponent? Content { get; init; }
}

/// <summary>A titled section of a form, laying out its content. (C# analogue of
/// io.mateu.uidl.data.FormSection.)</summary>
public sealed record FormSection : ComponentBase
{
    public string? Title { get; init; }
    public IReadOnlyList<IComponent> Content { get; init; } = [];
}

/// <summary>A plain container: a text <see cref="Content"/> and/or <see cref="Children"/>. (C#
/// analogue of io.mateu.uidl.data.Div.)</summary>
public sealed record Div : ComponentBase
{
    public string? Content { get; init; }
    public IReadOnlyList<IComponent> Children { get; init; } = [];
}

// ── Federation ─────────────────────────────────────────────────────────────────

/// <summary>A remote Mateu UI embedded as an island inside this page: the renderer mounts the
/// remote backend's view at BaseUrl/Route and it runs its own sync loop — compose UIs owned by
/// other services without proxying them. (C# analogue of io.mateu.uidl.data.MicroFrontend.)</summary>
public sealed record MicroFrontend(string BaseUrl, string Route = "") : ComponentBase
{
    /// <summary>Extra app state seeded into the island's requests.</summary>
    public object? AppState { get; init; }

    /// <summary>The remote view's type name (its serverSideType); null = resolved by the route.
    /// Experimental (since 3.0).</summary>
    public string? ServerSideType { get; init; }

    /// <summary>The route the remote view has already consumed; null = none, the island loads its
    /// route as content (what the renderer sends: ""). Experimental. (Mirrors
    /// io.mateu.uidl.data.MicroFrontend.consumedRoute and Python's consumed_route.)</summary>
    public string? ConsumedRoute { get; init; }

    /// <summary>The action the island's first request runs; null = the route load.
    /// Experimental (since 3.0).</summary>
    public string? ActionId { get; init; }

    /// <summary>Where the island is resolved: <see cref="Mateu.Uidl.Resolve.Client"/> (the default,
    /// the renderer asks the remote) or <see cref="Mateu.Uidl.Resolve.Server"/> (the host asks it
    /// while building the response and embeds the answer, degrading to Client when the remote is
    /// slow or failing). The base url must be under a registered remote. EXPERIMENTAL.</summary>
    public Resolve Resolve { get; init; } = Resolve.Client;

    /// <summary>The time budget of a server resolution, in ms (null = the remote's, else the
    /// default). EXPERIMENTAL.</summary>
    public int? TimeoutMs { get; init; }

    /// <summary>Set, the micro frontend is EMBEDDED: a block of this page, not a page of its own —
    /// its answers never name the window (title, favicon, history) and its header is drawn per the
    /// chrome (<see cref="EmbeddedChrome.None"/> no page header, <see cref="EmbeddedChrome.Compact"/>
    /// actions only, <see cref="EmbeddedChrome.Page"/> no breadcrumb). Null (the default) = a
    /// top-level page, unchanged. EXPERIMENTAL. (Mirrors io.mateu.uidl.data.MicroFrontend.chrome.)</summary>
    public EmbeddedChrome? Chrome { get; init; }
}

/// <summary>How an EMBEDDED <see cref="MicroFrontend"/> draws its page chrome (travels upper case:
/// <c>NONE</c> | <c>COMPACT</c> | <c>PAGE</c>). EXPERIMENTAL. (C# analogue of
/// io.mateu.uidl.data.EmbeddedChrome.)</summary>
public enum EmbeddedChrome
{
    /// <summary>No page header at all.</summary>
    None,
    /// <summary>The header's actions only.</summary>
    Compact,
    /// <summary>The page header without its breadcrumb.</summary>
    Page,
}

// ── Popover ────────────────────────────────────────────────────────────────────

/// <summary>What opens a <see cref="Popover"/>: a click on the wrapped component (the default), or
/// hover — pointing at it, or focusing it from the keyboard — for read-only details.
/// (C# analogue of io.mateu.uidl.data.PopoverTrigger.)</summary>
public enum PopoverTrigger { Click, Hover }

/// <summary>A popover: the <see cref="Wrapped"/> component, and the <see cref="Content"/> shown in
/// a small floating panel next to it — on click by default, or on hover/focus with
/// <c>Trigger = PopoverTrigger.Hover</c> (a rate breakdown, a reservation summary). The wire
/// component id is <see cref="ComponentBase.Id"/> when set. (C# analogue of io.mateu.uidl.data.Popover.)</summary>
public sealed record Popover : ComponentBase
{
    public IComponent? Content { get; init; }
    public IComponent? Wrapped { get; init; }
    public PopoverTrigger Trigger { get; init; } = PopoverTrigger.Click;
}

// ── Overlays ───────────────────────────────────────────────────────────────────

public enum DrawerPosition { Start, End, Bottom }

/// <summary>A panel sliding in from a viewport edge, returned from any action to open its Content
/// on top of the current page — the side-panel counterpart of <see cref="Dialog"/>. Close it from
/// a later action with <c>UICommandDto.CloseModal(...)</c>; ✕/Esc/backdrop dismiss without a
/// result. (C# analogue of io.mateu.uidl.data.Drawer.)</summary>
/// <summary>Standard drawer widths, following the Oracle Redwood sizes (s=464/m=648/l=968/xl=90%).
/// An explicit Width overrides the size. (C# analogue of io.mateu.uidl.data.DrawerSize.)</summary>
public enum DrawerSize { S, M, L, Xl }

public sealed record Drawer : ComponentBase
{
    /// <summary>Binds the overlay to a sub-tree of the host's state (<c>"roomRates"</c>, dots for
    /// deeper paths): it edits a copy, its Apply writes it back into the host (left unsaved until
    /// the host's own Save) and its Cancel drops it — both handled by the renderer. (Mirrors Java's
    /// Dialog/Drawer.bind.)</summary>
    public string? Bind { get; init; }
    public string? HeaderTitle { get; init; }
    public string? Subtitle { get; init; }
    public IComponent? Header { get; init; }
    public IComponent? Content { get; init; }
    public IComponent? Footer { get; init; }
    public DrawerPosition Position { get; init; } = DrawerPosition.End;
    public string? Width { get; init; }
    /// <summary>Standard size (S/M/L/Xl); Width overrides it. The General Drawer size ladder.</summary>
    public DrawerSize? Size { get; init; }
    /// <summary>When true, the header shows a maximize button bumping the drawer a size up.</summary>
    public bool Maximizable { get; init; }
    /// <summary>Bottom drawer only: a handle collapses the drawer to its header strip and expands
    /// it back (the Redwood expand/collapse bottom-drawer behavior).</summary>
    public bool Collapsible { get; init; }
    /// <summary>Previous/next peer-object arrows in the drawer header (the Redwood General Drawer
    /// lateral navigation).</summary>
    public PeerNav? PeerNav { get; init; }
    public bool NoPadding { get; init; }
    /// <summary>No backdrop — the page behind stays interactive.</summary>
    public bool Modeless { get; init; }
    /// <summary>Push (layout) mode: the drawer docks to its edge and pushes the page content aside
    /// instead of overlaying it (implies non-modal).</summary>
    public bool Layout { get; init; }
}

/// <summary>A modal window, returned from any action to open its Content on top of the current
/// page. (C# analogue of io.mateu.uidl.data.Dialog.)</summary>
public sealed record Dialog : ComponentBase
{
    /// <summary>Binds the overlay to a sub-tree of the host's state (<c>"roomRates"</c>, dots for
    /// deeper paths): it edits a copy, its Apply writes it back into the host (left unsaved until
    /// the host's own Save) and its Cancel drops it — both handled by the renderer. (Mirrors Java's
    /// Dialog/Drawer.bind.)</summary>
    public string? Bind { get; init; }
    public string? HeaderTitle { get; init; }
    public IComponent? Header { get; init; }
    public IComponent? Content { get; init; }
    public IComponent? Footer { get; init; }
    public string? Width { get; init; }
    public string? Height { get; init; }
    public bool NoPadding { get; init; }
    public bool Modeless { get; init; }
    public bool CloseButtonOnHeader { get; init; } = true;

    /// <summary>The user can drag the dialog by its header. (Mirrors io.mateu.uidl.data.Dialog.draggable.)</summary>
    public bool Draggable { get; init; }

    /// <summary>The user can resize the dialog. (Mirrors io.mateu.uidl.data.Dialog.resizable.)</summary>
    public bool Resizable { get; init; }

    /// <summary>Where the dialog opens, from the top of the viewport (a CSS length); null = centred.</summary>
    public string? Top { get; init; }

    /// <summary>Where the dialog opens, from the left of the viewport (a CSS length); null = centred.</summary>
    public string? Left { get; init; }
}

/// <summary>Embeds a routed view (a [UI]/[Route] model view — e.g. a <see cref="Wizard"/>) as an
/// INDEPENDENT server-side component: it renders inside the host tree but routes its OWN actions
/// back to itself (its step navigation, saves, etc.) instead of bubbling to the host. This is what
/// makes a wizard-in-a-drawer work (the Redwood "Guided Process Drawer"): return a <see cref="Drawer"/>
/// whose Content is <c>new EmbeddedView(wizard)</c> and the wizard advances step by step inside the
/// drawer. (C# analogue of io.mateu.uidl.data.EmbeddedView.)</summary>
public sealed record EmbeddedView(object View) : ComponentBase;

/// <summary>A view model drawn as part of the component around it: its actions bubble to the host. A model that
/// is a component is drawn as it is; in a dialog or a drawer it is a component of its own, as an
/// <see cref="EmbeddedView"/>. (C# analogue of io.mateu.uidl.data.ModelViewComponent.)</summary>
public sealed record ModelViewComponent(object ModelView) : ComponentBase;

// ── [Panel] — archetype tile marker ────────────────────────────────────────────

/// <summary>Marks a component property of an archetype (Dashboard, Foldout, Welcome, ItemOverview)
/// as a titled panel/tile/tab. (C# analogue of io.mateu.uidl.annotations.Panel.)</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class PanelAttribute : Attribute
{
    public string Title { get; set; } = "";
    public string Subtitle { get; set; } = "";
    public int ColSpan { get; set; } = 1;
    public int RowSpan { get; set; } = 1;
    /// <summary>Icon shown on the panel strip (foldout pages).</summary>
    public string Icon { get; set; } = "";
    /// <summary>Whether the panel starts folded out (foldout pages).</summary>
    public bool Open { get; set; } = true;
}

// ── Flow steps (coherence-plan #3, Phase 2) ──────────────────────────────────
// The flow-step model: an action is a confirmable sequence of steps, and every v0 verb lowers 1:1
// to an existing UICommand, so a flow built from these runs on the CURRENT wire with no renderer
// change (mirrors io.mateu.uidl.fluent.Step in Java). The lowering to a wire command lives in the
// handler (Mateu.Core sees Mateu.Dtos; this project does not), so the verbs are pure data here.
public abstract record FlowStep
{
    /// <summary>A condition in the rules' expression language, read when the step's turn comes (Mateu
    /// 3.5): false skips the step; a missing value it reads unguarded skips it with a warning. A flow
    /// with any condition, or a <see cref="RunAction"/> with branches, runs in the browser as one
    /// waiting flow; without them it travels as plain commands, as before.</summary>
    public string? When { get; init; }

    /// <summary>Whether this step makes its flow one that waits: a condition, or (on a RunAction)
    /// branches. Mirrors Java's Step.waits().</summary>
    public virtual bool Waits() => !string.IsNullOrWhiteSpace(When);
}

/// <summary>Navigate to a route.</summary>
public sealed record Navigate(string Route) : FlowStep;

/// <summary>Emit a named event on the app event bus (refinement R1), optionally with a payload.</summary>
public sealed record Emit(string Event, object? Payload = null) : FlowStep;

/// <summary>Close the top overlay, optionally emitting a named result event as it closes.</summary>
public sealed record CloseOverlay(string? Event = null) : FlowStep;

/// <summary>Run a server action by id (the "call the server" verb — needs a backend). With
/// <see cref="OnSuccess"/> or <see cref="OnError"/> (Mateu 3.5) the flow waits for the action to end
/// and goes on with one of them: ok runs OnSuccess, a failure OnError, a cancellation neither.</summary>
public sealed record RunAction(string ActionId) : FlowStep
{
    /// <summary>The steps run once the action ended well (null: none, and no waiting for it).</summary>
    public IReadOnlyList<FlowStep>? OnSuccess { get; init; }

    /// <summary>The steps run once the action failed (null: none; the usual message still shows).</summary>
    public IReadOnlyList<FlowStep>? OnError { get; init; }

    /// <inheritdoc />
    public override bool Waits() => OnSuccess is not null || OnError is not null || base.Waits();
}

/// <summary>Mark the current view clean (e.g. after a save) — suppresses the unsaved-changes guard.</summary>
public sealed record MarkClean : FlowStep;

/// <summary>Mark the current view dirty — arms the unsaved-changes navigation guard.</summary>
public sealed record MarkDirty : FlowStep;

/// <summary>Tell assistive technology what just happened (the Redwood announcement slot): the text
/// is read through the page's polite live region, or the assertive one when
/// <paramref name="Assertive"/> (interrupts — errors only). Nothing is drawn. Lowers to the
/// <c>Announce</c> command (Java's UICommand.announce / announceAssertive).</summary>
public sealed record Announce(string Text, bool Assertive = false) : FlowStep;

// ── Sizing intent (coherence-plan #8) ────────────────────────────────────────
/// <summary>How a component is sized within the space its parent gives it (coherence-plan #8).
/// hug = size to content, fill = grow and scroll internally, fixed = a concrete size.</summary>
public enum SizeMode { Hug, Fill, Fixed }

/// <summary>Explicit sizing intent — the override for the inferred default (a listing infers fill).
/// On a view / IComponentTreeSupplier it sizes the whole surface (e.g. a full-canvas screen that
/// fills the viewport and scrolls internally). Mirrors io.mateu.uidl.annotations.Size.</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Property)]
public sealed class SizeAttribute : Attribute
{
    public SizeAttribute(SizeMode value) => Value = value;
    public SizeMode Value { get; }
    /// <summary>The concrete length when Value is Fixed (e.g. "15rem").</summary>
    public string Length { get; set; } = "";
}

/// <summary>A reference to a named business component of the catalogue (components.yaml /
/// [BusinessComponent] / IComponentCatalogSupplier): drop it anywhere a component goes and the server
/// substitutes the entry's composition before rendering; an unknown name renders as a placeholder
/// text, never an error. (Mirrors io.mateu.uidl.data.ComponentRef.)</summary>
public sealed record ComponentRef(string Ref) : ComponentBase
{
    /// <summary>Under an access key that keeps the caller from changing it: what it stands for is drawn read-only.</summary>
    internal bool ReadOnly { get; init; }
}

/// <summary>A floating action button declared as DATA — what a YAML page's <c>fabs:</c> entry
/// becomes (the [Fab] attribute is its code twin on reflected pages). Sorted by
/// <see cref="Order"/>; <see cref="ButtonStyle"/> null = primary. (Mirrors
/// io.mateu.uidl.data.PageFab.)</summary>
public sealed record PageFab
{
    public string? Icon { get; init; }
    public string? Label { get; init; }
    public string ActionId { get; init; } = "";
    public int Order { get; init; }
    public string? ButtonStyle { get; init; }
}

/// <summary>A page whose header is declared as data — the fluent twin of a YAML <c>type: Form</c>
/// node: title/subtitle plus the page-header elements a reflected page gets from its annotations
/// (overline, title placeholder, timestamp, badges, KPIs, peer navigation, record switcher, banners,
/// FABs). Every header value may hold <c>${state.x}</c>/<c>${data.x}</c>; the renderer interpolates
/// it. Maps to the "Form" wire metadata. (Mirrors io.mateu.uidl.fluent.Form.)</summary>
public sealed record Form : ComponentBase
{
    public string? Title { get; init; }
    public string? Subtitle { get; init; }
    public bool NoHeader { get; init; }
    public IReadOnlyList<IComponent> Content { get; init; } = [];
    public IReadOnlyList<Button> Toolbar { get; init; } = [];
    public IReadOnlyList<Button> Buttons { get; init; } = [];
    public string? Overline { get; init; }
    public string? TitlePlaceholder { get; init; }
    public string? Timestamp { get; init; }
    public IReadOnlyList<Chip> Badges { get; init; } = [];
    public IReadOnlyList<Fact> Kpis { get; init; } = [];
    public PeerNav? PeerNav { get; init; }
    public RecordSwitcher? RecordSwitcher { get; init; }
    public IReadOnlyList<PageBanner> Banners { get; init; } = [];
    public IReadOnlyList<PageFab> Fabs { get; init; } = [];

    /// <summary>The design-system page template this page FILLS (YAML <c>template:</c>); null = a
    /// free page, its content as written. See <see cref="IFormTemplate"/>. Experimental (since 3.0).</summary>
    public IFormTemplate? Template { get; init; }

    /// <summary>Components between the title and the content / after the content.</summary>
    public IReadOnlyList<IComponent> Header { get; init; } = [];
    public IReadOnlyList<IComponent> Footer { get; init; } = [];
    /// <summary>A picture (an <see cref="Avatar"/>…) drawn beside the title, 4rem square.</summary>
    public IComponent? Avatar { get; init; }
}

// ── Generic building blocks ported from Java (M-A5) ─────────────────────────────

/// <summary>An arbitrary HTML element or web component: its tag <see cref="Name"/>, its
/// <see cref="Attributes"/>, DOM event → action id bindings in <see cref="On"/> and its text
/// <see cref="Content"/> (rendered as HTML when <see cref="Html"/>). The wire id is the
/// <c>id</c> attribute when present, else a stable hash of the definition, so two elements on one
/// page never share a container. (C# analogue of io.mateu.uidl.data.Element.)</summary>
public sealed record Element(string Name) : ComponentBase
{
    public IReadOnlyDictionary<string, string> Attributes { get; init; } = new Dictionary<string, string>();
    public IReadOnlyDictionary<string, string> On { get; init; } = new Dictionary<string, string>();
    public string? Content { get; init; }
    public bool Html { get; init; }
}

/// <summary>A hover/focus tooltip <see cref="Text"/> over a <see cref="Wrapped"/> component.
/// (C# analogue of io.mateu.uidl.data.Tooltip; the [Tooltip] attribute is the listing-cell
/// tooltip, a different thing.)</summary>
public sealed record Tooltip(string Text) : ComponentBase
{
    public IComponent? Wrapped { get; init; }
}

/// <summary>A confirmation dialog: <see cref="Header"/> over optional <see cref="Content"/>, a
/// confirm button (<see cref="ConfirmText"/>, default "OK") running <see cref="ConfirmActionId"/>
/// and, when enabled, reject/cancel buttons running their own actions. Shown while
/// <see cref="OpenedCondition"/> (a client expression, default "true") holds. (C# analogue of
/// io.mateu.uidl.data.ConfirmDialog.)</summary>
public sealed record ConfirmDialog : ComponentBase
{
    public string? Header { get; init; }
    public IComponent? Content { get; init; }
    public bool CanCancel { get; init; }
    public bool CanReject { get; init; }
    public string? RejectText { get; init; }
    public string? ConfirmText { get; init; }
    public string? OpenedCondition { get; init; }
    public string? ConfirmActionId { get; init; }
    public string? RejectActionId { get; init; }
    public string? CancelActionId { get; init; }
}

/// <summary>A disclosure: the <see cref="Summary"/> always visible, the <see cref="Content"/>
/// shown when expanded (initially when <see cref="Opened"/>). (C# analogue of
/// io.mateu.uidl.data.Details.)</summary>
public sealed record Details : ComponentBase
{
    public IComponent? Summary { get; init; }
    public IComponent? Content { get; init; }
    public bool Opened { get; init; }
}

public enum Orientation { Horizontal, Vertical }

public enum SplitLayoutVariant { Small, Minimal }

/// <summary>Two panes with a draggable splitter: <see cref="Master"/> and <see cref="Detail"/>
/// (travel as the component's two children). (C# analogue of io.mateu.uidl.data.SplitLayout.)
/// <para><see cref="MasterWidth"/> is the width the master starts with ("18rem"). <see cref="MasterLabel"/>
/// says what the master is ("Conversations"): with it, where there is no room for both, the master folds
/// behind a button with that name and opens over the page.</para></summary>
public sealed record SplitLayout(IComponent Master, IComponent Detail) : ComponentBase
{
    public Orientation? Orientation { get; init; }
    public SplitLayoutVariant? Variant { get; init; }
    public bool FullWidth { get; init; }
    public string? MasterWidth { get; init; }
    public string? MasterLabel { get; init; }
}

/// <summary>One link of a <see cref="Breadcrumbs"/> trail.</summary>
public sealed record Breadcrumb(string Text, string Link);

/// <summary>A breadcrumb trail: the links, then the current item as plain text. (C# analogue of
/// io.mateu.uidl.data.Breadcrumbs.)</summary>
public sealed record Breadcrumbs(string CurrentItemText) : ComponentBase
{
    public IReadOnlyList<Breadcrumb> Items { get; init; } = [];
}

/// <summary>An icon by name (e.g. "vaadin:plus"). (C# analogue of io.mateu.uidl.data.Icon.)</summary>
public sealed record Icon(string Name) : ComponentBase;

/// <summary>An inline notification: a <see cref="Title"/> and a <see cref="Text"/>. (C# analogue
/// of io.mateu.uidl.data.Notification — a component in the tree, not a toast; a toast is a
/// MessageDto.)</summary>
public sealed record Notification(string Text) : ComponentBase
{
    public string? Title { get; init; }
}
