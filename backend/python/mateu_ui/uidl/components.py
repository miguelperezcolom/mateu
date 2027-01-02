"""Fluent UIDL components — the Python mirror of the ``io.mateu.uidl.data`` records.

Build them directly (e.g. from a ``ComponentTreeSupplier.component()``) or let the declarative
archetypes (``Dashboard``, ``Foldout``, ``ItemOverview``, ``Welcome``) compose them from your
component-holding fields. The reflection mapper serializes them to the exact same wire JSON the
Java backend emits.
"""

from __future__ import annotations


from dataclasses import dataclass, field, replace as _replace
from datetime import date, time
from datetime import date as _date
from typing import Any, TYPE_CHECKING
from enum import Enum


if TYPE_CHECKING:
    from .suppliers import PeerNav


class Component:
    """Marker base for every fluent component."""


class MetricTrend(Enum):
    up = "up"
    down = "down"
    neutral = "neutral"


class SkeletonVariant(Enum):
    text = "text"
    card = "card"
    grid = "grid"
    form = "form"


@dataclass(frozen=True)
class Text(Component):
    """A simple text block. ``size``: "xl" | "l" | "m" | "s" | "xs" — m (or None) applies
    nothing, the rest enlarge/reduce the font. ``no_margins`` drops the container's block
    margins, independent of ``size``. ``container`` is the element it renders as (div, p, h1…h6,
    span…; None = div)."""

    text: str = ""
    size: str | None = None
    no_margins: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    container: str | None = None
    #: Inline emphasis variants (b, i, u, s, sub, sup, mark, code…; Java's TextVariant names).
    variants: tuple[str, ...] = ()
    #: Extra HTML attributes of the element.
    attributes: dict | None = None


@dataclass(frozen=True)
class Separator(Component):
    """A horizontal divider line (``<hr>``) separating contents inside a section, form or
    layout. Declaratively, mark a field with ``SeparatorBefore()`` to paint one above it."""

    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Card(Component):
    """A card (Java's ``io.mateu.uidl.data.Card``): every slot is a component, or a plain string for a ``Text`` of it — a ``Text`` title,
    an ``Image`` as media, buttons in the footer… ``variants`` as Java's ``CardVariant`` names
    (``outlined``, ``elevated``, ``horizontal``, …); None keeps the renderer's default."""

    content: Component | str | None = None
    title: Component | str | None = None
    subtitle: Component | str | None = None
    media: Component | str | None = None
    header_prefix: Component | str | None = None
    header: Component | str | None = None
    header_suffix: Component | str | None = None
    footer: Component | str | None = None
    variants: list[str] | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class CodeNote:
    """Something about some lines of a :class:`Code`, drawn under the last one of them: ``content`` is any
    component (a discussion, a form with its buttons), whose fields and actions are the page's. ``end_line``
    0 is ``line`` itself; ``side`` (``before`` or ``after``, in a difference) says whose numbers they are.
    Without ``content`` the lines are only marked. (Mirrors ``io.mateu.uidl.data.CodeNote``.)"""

    line: int = 0
    end_line: int = 0
    side: str | None = None
    content: Component | None = None


@dataclass(frozen=True)
class Code(Component):
    """A piece of code as it is written: monospaced, with its spaces, in colour, with a Copy button. A ``${…}``
    in it is code, never a template. With ``before`` it shows what changed from that text to ``code``.

    ``language`` (none: what the extension of ``file_name`` says), ``first_line`` is the number of the first line
    (0 reads as 1), ``wrap_lines`` goes on below instead of scrolling, and with a ``line_action_id`` each line's
    number runs that action with ``_line`` and ``_end_line``, the same line; with Shift, the range from the last
    line picked (and, in a difference, ``_side``). ``side_by_side`` puts the two texts of a difference in two
    columns when there is room. ``notes`` are drawn under their lines. Experimental.
    (Mirrors ``io.mateu.uidl.data.Code``.)
    """

    code: str | None = ""
    language: str | None = None
    file_name: str | None = None
    before: str | None = None
    line_numbers: bool = False
    first_line: int = 0
    wrap_lines: bool = False
    line_action_id: str | None = None
    side_by_side: bool = False
    notes: tuple[CodeNote, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "notes", tuple(self.notes or ()))


@dataclass(frozen=True)
class Markdown(Component):
    """Formatted text written in Markdown."""

    markdown: str = ""
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Image(Component):
    """An image, by url or data URI. ``alt`` is its text alternative — what a screen reader reads
    (``""`` declares it decorative)."""

    src: str = ""
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    alt: str | None = None


@dataclass(frozen=True)
class Badge(Component):
    """A small status chip (``color``: normal | success | error | warning | contrast)."""

    text: str = ""
    icon_on_left: str | None = None
    icon_on_right: str | None = None
    color: str | None = None
    primary: bool = False
    small: bool = False
    pill: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Avatar(Component):
    """A person's picture, or their initials."""

    name: str | None = None
    abbreviation: str | None = None
    image: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class AvatarGroup(Component):
    """Overlapping avatars; beyond ``max_items_visible`` (0 = all) the rest show as +N."""

    avatars: tuple[Avatar, ...] = ()
    max_items_visible: int = 0
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class ChartDataset:
    label: str | None = None
    data: tuple[float, ...] = ()


@dataclass(frozen=True)
class ChartData:
    labels: tuple[str, ...] = ()
    datasets: tuple[ChartDataset, ...] = ()


@dataclass(frozen=True)
class Chart(Component):
    """A chart (``chart_type``: bar | line | pie | doughnut | radar | polarArea | scatter | bubble)."""

    chart_type: str = "bar"
    chart_data: ChartData | None = None
    chart_options: dict | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: Runs when a point, a bar or a slice is pressed, told ``_label``, ``_dataset``, ``_index`` and ``_value``.
    action_id: str | None = None


@dataclass(frozen=True)
class Bpmn(Component):
    """A BPMN 2.0 diagram from its XML (read-only)."""

    xml: str = ""
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class ProgressBar(Component):
    """A progress bar: ``value`` between ``min`` and ``max`` (or the state at ``value_key``)."""

    value: float = 0
    min: float = 0
    max: float = 1
    indeterminate: bool = False
    value_key: str | None = None
    text: str | None = None
    theme: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Anchor(Component):
    """A hyperlink. ``target`` "_blank" opens in a new tab (the renderer adds rel=noopener).
    The Python analogue of Java's ``Anchor``."""

    text: str = ""
    url: str = ""
    target: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Button(Component):
    """A fluent button; ``action_id`` runs the matching action method. ``parameters`` are extra
    entries merged into the dispatched action request (e.g. the optimistic-lock conflict
    dialog's ``_forceOverwrite``).

    A button carrying ``buttons`` is a GROUP (Java's ``ButtonGroup``): with no action of its own a
    dropdown labelled ``label`` opening them; with its own ``action_id`` a SPLIT button — it runs
    its action from the button and an adjacent ▾ opens the rest. Build them with
    :meth:`Button.group` and :meth:`Button.split`."""

    label: str = ""
    action_id: str = ""
    disabled: bool = False
    button_style: str | None = None
    parameters: dict | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: A route this button NAVIGATES to on the client instead of running an action — the button
    #: form of a menu link (Java: a Button whose actionable is a RouteLink; YAML
    #: ``actionable: {type: RouteLink, route: products}``). Relative to the mount; may carry
    #: ``${state.x}`` templates the browser interpolates. None = the button runs ``action_id``.
    route: str | None = None
    #: The button colour (normal | success | error | contrast); None = the renderer's default.
    color: str | None = None
    #: The buttons behind this one's ▾ (a dropdown group or a split button); empty = a plain button.
    #: A member that has ``buttons`` of its own is a SUBMENU (groups nest to any depth).
    buttons: tuple = ()
    #: The heading of the section this button belongs to inside its menu (consecutive siblings
    #: with the same section form one section).
    section: str | None = None
    #: A client expression (scope ``state``, ``data``, ``appState``, ``appData``, ``selection``,
    #: ``selectionCount``): falsy → the button is disabled. Re-checked by the server before its
    #: action runs.
    enabled_when: str | None = None
    #: A client expression: falsy → the button is not drawn.
    visible_when: str | None = None
    #: The ``${…}`` text shown (tooltip and accessible description) while the button is disabled.
    disabled_reason: str | None = None
    #: A ``${…}`` question asked (OK/Cancel) before the action is dispatched.
    confirm: str | None = None
    #: Draws a separator before the button inside its menu.
    separator_before: bool = False
    #: An icon drawn before / after the label (e.g. "vaadin:cog").
    icon_on_left: str | None = None
    icon_on_right: str | None = None

    @staticmethod
    def group(
        label: str,
        *buttons: "Button | ActionSection | Any",
        section: str | None = None,
        enabled_when: str | None = None,
        visible_when: str | None = None,
        disabled_reason: str | None = None,
    ) -> "Button":
        """A dropdown: one trigger labelled ``label`` opening ``buttons`` (Java's ``ButtonGroup.of``).
        A member may be another group (a submenu), an :class:`ActionSection` (its items under a
        heading) or a ``MenuSeparator`` (a separator before the next member)."""
        return Button(
            label=label, action_id="", buttons=_action_items(buttons), section=section,
            enabled_when=enabled_when, visible_when=visible_when, disabled_reason=disabled_reason,
        )

    @staticmethod
    def split(primary: "Button", *more: "Button | ActionSection | Any") -> "Button":
        """A split button: ``primary`` runs from the button, the ▾ opens ``more`` (Java's
        ``ButtonGroup.split``) — sections, separators and submenus as in :meth:`group`."""
        return _replace(primary, buttons=_action_items(more))


@dataclass(frozen=True)
class ActionSection:
    """A named section of a menu (Java's ``ActionSection``): inside :meth:`Button.group` /
    :meth:`Button.split` its ``items`` are flattened into the menu, each carrying
    ``section = label`` — the renderer draws the heading."""

    label: str = ""
    items: tuple = ()

    def __init__(self, label: str = "", *items, **kw):
        object.__setattr__(self, "label", label)
        if "items" in kw:
            items = tuple(kw.pop("items")) + tuple(items)
        if kw:
            raise TypeError(f"ActionSection got unexpected arguments: {', '.join(kw)}")
        object.__setattr__(self, "items", tuple(items))


def _action_items(items) -> tuple:
    """The members of a group as the wire carries them (Java's ``ButtonGroup.items``): an
    :class:`ActionSection` flattened into its items carrying its label as ``section``, a
    ``MenuSeparator`` turned into ``separator_before`` on the next item. A leading or trailing
    separator is dropped."""
    from .more_components import MenuSeparator

    out: list = []
    pending = False

    def add(item, section: str | None) -> None:
        nonlocal pending
        if isinstance(item, MenuSeparator):
            pending = True
            return
        if isinstance(item, ActionSection):
            for inner in item.items:
                add(inner, item.label)
            return
        if not isinstance(item, Button):
            raise TypeError(f"not an action item: {item!r}")
        changes: dict = {}
        if section is not None:
            changes["section"] = section
        if pending and out:
            changes["separator_before"] = True
        pending = False
        out.append(_replace(item, **changes) if changes else item)

    for item in items:
        add(item, None)
    return tuple(out)


@dataclass(frozen=True)
class ListingColumn:
    """A column of a :class:`ListingComponent` (YAML ``type: GridColumn``): the row field it
    shows, how it reads and whether its header sorts (Java's data.GridColumn as a listing column)."""

    id: str = ""
    label: str = ""
    #: string | integer | number | boolean | date | money | status…; None = string.
    data_type: str | None = None
    stereotype: str | None = None
    sortable: bool = False
    #: The column holding the row's identity (what a row route / selection keys on).
    identifier: bool = False
    #: A fixed CSS width; None = size to content.
    width: str | None = None
    align: str | None = None
    #: A status column's badge tone per value (success | warning | danger | info | neutral).
    tones: dict[str, str] | None = None
    #: Which columns go first when the listing must drop some (1 = most important); None = unranked.
    priority: int | None = None
    #: The action a click on the cell runs with the row (e.g. ``view``: the row opens); None = a
    #: plain cell.
    action_id: str | None = None
    #: The icon each VALUE is drawn as: value → ``{icon, tone, label}`` (3.0.23, EXPERIMENTAL;
    #: Java's ``GridColumn.icons``).
    icons: dict | None = None
    #: Cell tones by rule: ``(expression, tone)`` pairs, in order (Java's ``GridColumn.toneWhen``).
    tone_when: tuple = ()
    #: The column stays put while the grid scrolls sideways.
    frozen: bool = False
    #: What each raw value reads as (``IN_HOUSE`` → "In house"; Java's ``GridColumn.valueLabels``).
    value_labels: dict[str, str] | None = None


@dataclass(frozen=True)
class ListingComponent(Component):
    """A listing authored as DATA (Java's fluent ``Listing``, YAML ``type: Listing``): its rows
    come from a REST source the renderer fetches CLIENT-SIDE (``rows_source``, a
    :class:`~mateu_ui.uidl.rest_sources.RestDataSource` by catalogue ``ref`` or inline), shown in the
    declared ``columns``, with the smart search bar's ``filters``. No view model behind it — the
    yaml starter's products page. (Not the class-based :class:`~mateu_ui.uidl.listing.Listing`, which
    the server searches.)"""

    title: str | None = None
    subtitle: str | None = None
    #: Show the free-text search box (Java's fluent default: off).
    searchable: bool = False
    #: Rows per page; 0 = the renderer's 10.
    page_size: int = 0
    columns: tuple[ListingColumn, ...] = ()
    filters: tuple[FormField, ...] = ()
    rows_source: Any = None
    #: auto | table | list | cards | masterDetail | tree; None = auto.
    grid_layout: str | None = None
    compact: bool = False
    empty_state_message: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: The route a row opens (``people/${row.id}``, relative to the mount): rows become
    #: clickable records — Java's ``Listing.rowRoute``.
    row_route: str | None = None
    #: Grid presentation (Java's fluent Listing): zebra rows, column lines, wrapping cells, no
    #: outer / row borders, every row shown, reorderable headers, the grid's own CSS.
    row_stripes: bool = False
    column_borders: bool = False
    wrap_cell_content: bool = False
    no_border: bool = False
    no_row_border: bool = False
    all_rows_visible: bool = False
    column_reordering_allowed: bool = False
    grid_style: str | None = None
    #: The rest of Java's fluent Listing (3.0 GA parity). ``listing_type``: table | card; None =
    #: table. ``toolbar``: buttons above the rows. ``size``: the grid's height in rows (0 = the
    #: renderer's own). ``initial_page``: the page shown first (0-based).
    listing_type: str | None = None
    toolbar: tuple[Button, ...] = ()
    size: int = 0
    initial_page: int = 0
    #: Components above / below the rows, and what shows in place of the results until the first
    #: search has run (the Redwood smart-filter-search dashboard slot).
    header: tuple[Component, ...] = ()
    footer: tuple[Component, ...] = ()
    pre_search: tuple[Component, ...] = ()
    #: The row field that opens under the row instead of being a column, and whether a button
    #: opens it.
    detail_path: str | None = None
    use_button_for_detail: bool = False
    #: Columns render only when scrolled into view.
    lazy_column_rendering: bool = False
    #: The grid cells' background and padding (CSS values).
    vaadin_grid_cell_background: str | None = None
    vaadin_grid_cell_padding: str | None = None
    #: Rows load as the user scrolls / page by page on demand.
    infinite_scrolling: bool = False
    lazy_loading: bool = False
    #: Several rows selectable; ``on_row_selection_changed_action_id`` runs on every change.
    multiple_row_selection_enabled: bool = False
    on_row_selection_changed_action_id: str | None = None
    #: A fixed height for the listing's content (CSS).
    content_height: str | None = None
    #: The search runs on Enter (and debounced while typing) and the search box takes the focus
    #: on opening — both on by default, as in Java.
    search_on_enter: bool = True
    auto_focus_on_search_text: bool = True
    #: How the filters lay out; None = auto (the smart search bar).
    filters_layout: str | None = None
    #: The row field the rows are grouped by, and the buttons on every group header row.
    group_by: str | None = None
    group_actions: tuple[Button, ...] = ()
    #: The row field whose value (success | warning | danger | info | neutral) tones the row.
    row_status_field: str | None = None
    #: Rows can be dragged onto a DropZone accepting this type; None = not draggable.
    drag_type: str | None = None
    #: Row selection checkboxes.
    rows_selection_enabled: bool = False
    #: Row tones by rule: ``(expression, tone)`` pairs, the first that holds wins (3.0.23,
    #: EXPERIMENTAL; Java's ``Listing.rowToneWhen``).
    row_tone_when: tuple = ()
    #: How the ``group_by`` groups show: "span" or None = heading rows; with "span" the parent's
    #: columns (empty = the group column alone). Java's ``Listing.groupDisplay/groupColumns``.
    group_display: str | None = None
    group_columns: tuple = ()
    #: Where the summary band is drawn: "bottom" or None = top (Java's ``Listing.summaryPosition``).
    summary_position: str | None = None
    #: The layouts the user may switch the results between (table | list | cards | masterDetail),
    #: ``grid_layout`` being the default; empty = no view switcher (Java's fluent
    #: ``Listing.gridLayouts``).
    grid_layouts: tuple[str, ...] = ()

    def __post_init__(self):
        for name in ("columns", "filters", "toolbar", "header", "footer", "pre_search", "group_actions",
                     "row_tone_when", "group_columns", "grid_layouts"):
            object.__setattr__(self, name, tuple(getattr(self, name)))


@dataclass(frozen=True)
class MetricCard(Component):
    """A KPI tile: title, prominent value, optional trend and drill-in action.

    Use inside a :class:`Scoreboard` or a :class:`DashboardLayout`."""

    title: str | None = None
    value: str | None = None
    unit: str | None = None
    trend: MetricTrend | None = None
    trend_label: str | None = None
    icon: str | None = None
    description: str | None = None
    action_id: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    # The period the value covers ("Last 7 days"), shown under the value. Experimental
    # (3.0-alpha.412), like Java's MetricCard.timeframe.
    timeframe: str | None = None
    # For a metric that is good when it falls (overdue invoices, incidents): the trend keeps its
    # arrow and swaps its color. Experimental (3.3), like Java's MetricCard.lowerIsBetter.
    lower_is_better: bool = False


@dataclass(frozen=True)
class Scoreboard(Component):
    """A horizontal band of :class:`MetricCard` s, typically at the top of a dashboard."""

    metrics: tuple[MetricCard, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "metrics", tuple(self.metrics))


@dataclass(frozen=True)
class DashboardPanel(Component):
    """A titled tile inside a :class:`DashboardLayout`; wraps any component and can span
    several grid columns/rows."""

    title: str | None = None
    subtitle: str | None = None
    content: Component | None = None
    col_span: int = 1
    row_span: int = 1
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class DashboardLayout(Component):
    """A responsive grid of dashboard tiles. ``columns=0`` lets the renderer auto-fit.

    :class:`ResponsiveGrid` is the general-purpose grid with explicit tracks and per-tile spans.
    """

    items: tuple[Component, ...] = ()
    columns: int = 0
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class GridTrack:
    """A track (column) of a :class:`ResponsiveGrid` — its size IS the #8 sizing intent (hug=auto,
    fill=1fr, fixed=len). ``css`` is the resolved CSS grid track size. Mirrors
    io.mateu.uidl.data.GridTrack."""

    css: str

    @staticmethod
    def hug() -> "GridTrack":
        return GridTrack("auto")

    @staticmethod
    def fill() -> "GridTrack":
        return GridTrack("1fr")

    @staticmethod
    def fixed(length: str) -> "GridTrack":
        return GridTrack(length)


@dataclass(frozen=True)
class ResponsiveGrid(Component):
    """One responsive grid — THE general layout foundation (coherence-plan #9). Children are placed
    on a CSS grid whose column tracks are sized with the #8 vocabulary. Mirrors
    io.mateu.uidl.data.ResponsiveGrid."""

    columns: tuple[GridTrack, ...] = ()
    gap: str | None = None
    content: tuple[Component, ...] = ()
    #: Optional per-child column span, aligned with ``content``: a child with span N occupies N
    #: tracks (a full-width band uses a large span).
    col_spans: tuple[int, ...] = ()
    #: Responsive breakpoint: a CSS length below which the grid collapses to one column.
    stack_below: str | None = None
    #: Named-slot template (coherence-plan #7): a CSS grid-template-areas string. When set, children
    #: are :class:`Slotted` wrappers placed by area name — a Screen = Template + slots.
    grid_template_areas: str | None = None
    #: Named areas pinned with position:sticky while the rest of the grid scrolls (coherence-plan
    #: #7): a child whose slot is listed here gets a sticky wrapper. Empty = none.
    sticky_areas: tuple[str, ...] = ()
    #: The viewer may rearrange the tiles by dragging them. The order is the viewer's own, kept by
    #: the renderer per screen, keyed by each child's id (its index when it has none); the server's
    #: order stays the default. False = fixed order.
    reorderable: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def grid_template_columns(self) -> str | None:
        """The CSS grid-template-columns resolved from the tracks (e.g. "auto 1fr 15rem")."""
        return " ".join(t.css for t in self.columns) if self.columns else None

    @staticmethod
    def template(id: str | None, areas: str, slotted: "tuple[Slotted, ...] | list[Slotted]") -> "ResponsiveGrid":
        """A Screen = Template + slots (coherence-plan #7): a grid whose layout is ``areas`` and whose
        children are placed by slot name. Mirrors io.mateu.uidl.data.ResponsiveGrid.template."""
        return ResponsiveGrid(id=id, grid_template_areas=areas, content=tuple(slotted))


@dataclass(frozen=True)
class Slotted(Component):
    """Wraps a component and places it in a named grid area of a :class:`ResponsiveGrid` template.
    Mirrors io.mateu.uidl.data.Slotted."""

    slot: str = ""
    content: Component | None = None


@dataclass(frozen=True)
class Tab(Component):
    """One tab of a :class:`TabLayout`: its ``label`` and the ``content`` it shows; ``active`` makes
    it the tab selected on first render, ``shortcut`` (e.g. "alt+1") selects it from the keyboard.
    The Python analogue of ``io.mateu.uidl.data.Tab``."""

    label: str = ""
    content: Component | None = None
    active: bool = False
    shortcut: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: The tab's panel is drawn only once the tab is shown (Java's Tab.lazy).
    lazy: bool = False
    #: A count or short text drawn on the tab.
    badge: str | None = None
    #: info, success, warning or danger (the last two draw a warning sign).
    tone: str | None = None


@dataclass(frozen=True)
class TabLayout(Component):
    """Tabs — one :class:`Tab` per group, one shown at a time. ``group_relationship``
    (alternative | sequential | simultaneous) says how the groups relate; ``adaptable`` lets a
    renderer degrade the tabs (e.g. to an accordion on a narrow screen). The Python analogue of
    ``io.mateu.uidl.data.TabLayout``."""

    tabs: tuple[Tab, ...] = ()
    group_relationship: str | None = None
    adaptable: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: horizontal | vertical
    orientation: str | None = None
    #: The tab bar's look (Java's TabLayoutVariant name).
    variant: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "tabs", tuple(self.tabs or ()))


@dataclass(frozen=True)
class FoldoutPanel(Component):
    """One lateral panel of a :class:`FoldoutLayout`; ``open`` controls the initial state."""

    title: str | None = None
    subtitle: str | None = None
    icon: str | None = None
    open: bool = True
    #: Optional CSS length for the expanded panel (e.g. "40rem"); None = renderer default.
    width: str | None = None
    content: Component | None = None
    #: What the panel shows while FOLDED (the Redwood foldout-panel ``summary`` slot): a compact
    #: digest drawn in the collapsed strip under the rotated title. None = title only.
    summary: Component | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: True = the author left ``open`` undecided: the renderer opens the panel while it fits the row
    #: (declaration order, after the panels declared open) and folds it otherwise; ``open`` is then
    #: ignored. None (default) = ``open`` decides (mirrors io.mateu.uidl.data.FoldoutPanel.autoOpen).
    auto_open: bool | None = None


@dataclass(frozen=True)
class FoldoutNavigation:
    """Navigation Header of a :class:`FoldoutLayout`: controls to move to the previous/next object of
    the same type or go to the parent. Each *_action_id names a method on the Foldout subclass; a
    None/blank id hides that control."""

    title: str | None = None
    parent_label: str | None = None
    parent_action_id: str | None = None
    previous_action_id: str | None = None
    next_action_id: str | None = None


@dataclass(frozen=True)
class FoldoutLayout(Component):
    """Redwood-style foldout: a fixed overview panel plus lateral fold-out panels."""

    overview: Component | None = None
    panels: tuple[FoldoutPanel, ...] = ()
    #: Big heading of the optional header band above the columns (RDS "overview title").
    header_title: str | None = None
    #: Label/Value chips under the header title.
    badges: tuple[str, ...] = ()
    #: Overview orientation: "vertical" (left) or "horizontal" (top).
    orientation: str = "vertical"
    #: Navigation Header (prev/next + go-to-parent); None hides the bar.
    navigation: FoldoutNavigation | None = None
    #: ActionId dispatched by the overview's Edit affordance; None = no Edit button.
    overview_edit_action_id: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "panels", tuple(self.panels))
        object.__setattr__(self, "badges", tuple(self.badges))


@dataclass(frozen=True)
class HeroSection(Component):
    """A prominent page hero: big title/subtitle, optional background image, slotted content."""

    title: str | None = None
    subtitle: str | None = None
    image: str | None = None
    height: str | None = None
    centered: bool = False
    #: The band's tone (a ``HeroTone`` or its name): None/auto = the default look, any other hue
    #: paints a dark tinted band with light ink.
    tone: Any = None
    content: tuple[Component, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: A short line ABOVE the title introducing it (the Redwood welcome page's overline: "Good
    #: morning", "Sales"…). None/blank for none.
    overline: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "content", tuple(self.content))


@dataclass(frozen=True)
class EmptyState(Component):
    """A friendly "nothing here yet" placeholder with an optional call-to-action."""

    icon: str | None = None
    title: str | None = None
    description: str | None = None
    action_id: str | None = None
    action_label: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Skeleton(Component):
    """A shimmering loading placeholder; ``count`` repeats the shape."""

    variant: SkeletonVariant = SkeletonVariant.text
    count: int = 0
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class GanttTask:
    """One bar of a :class:`Gantt`: a task with a date span, optional progress and color."""

    id: str | None = None
    title: str | None = None
    start: date | None = None
    end: date | None = None
    progress: float = 0
    color: str | None = None


@dataclass(frozen=True)
class Gantt(Component):
    """A Gantt/timeline chart: one row per :class:`GanttTask`. Read-only by design."""

    tasks: tuple[GanttTask, ...] = ()
    #: When set, clicking a bar dispatches this action with the clicked task id as
    #: ``_clickedTaskId`` (the interactive Gantt-page selection). None = read-only.
    on_task_selection_action_id: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "tasks", tuple(self.tasks))


@dataclass(frozen=True)
class PlanningResource:
    """One row of a :class:`PlanningBoard`: a bookable/assignable resource (room, vehicle,
    employee). ``group`` is an optional swimlane caption — consecutive resources sharing the
    same group render under one caption."""

    id: str | None = None
    label: str | None = None
    group: str | None = None
    #: Values of the board's attribute columns, in order (e.g. "SUP", "Clean").
    attributes: tuple[str, ...] = ()
    #: Icon shown before the label (icon name, e.g. "vaadin:star"); None for none.
    icon: str | None = None


@dataclass(frozen=True)
class PlanningBlock:
    """One block of a :class:`PlanningBoard`: a booking/assignment spanning ``start`` to ``end``
    (inclusive) on the resource identified by ``resource_id``, with an optional color and status
    caption (shown in the tooltip)."""

    id: str | None = None
    resource_id: str | None = None
    start: date | None = None
    end: date | None = None
    label: str | None = None
    color: str | None = None
    status: str | None = None
    #: Icon shown before the label (e.g. "vaadin:star" for a VIP); None for none.
    icon: str | None = None
    #: What hovering the block shows (lines separated by \n); None = label + dates.
    summary: str | None = None
    #: The time it starts and ends, in a board by hours (``PlanningBoard.slot_minutes``); without
    #: ``end`` it ends the day it starts.
    start_time: time | None = None
    end_time: time | None = None


@dataclass(frozen=True)
class PlanningBoard(Component):
    """A planning board / tape chart: one row per :class:`PlanningResource`, one column per day
    between ``from_`` and ``to``, and colored :class:`PlanningBlock` s spanning their date ranges
    on their resource's row — the rooms × days grid every hotel/rental/staffing back-office
    needs. ``select_action_id`` runs on block click (``parameters._blockId``);
    ``move_action_id`` runs on drag-drop (``_blockId``, ``_resourceId``, ``_start``, ``_end``);
    ``resize_action_id`` on edge drag, ``open_action_id`` on double click and
    ``range_select_action_id`` on a drag across empty cells (the OPERA Room Diary extras).

    With ``slot_minutes`` the columns are pieces of the hours of a day (``from_``, ``day_start`` to
    ``day_end``): the blocks say their ``start_time`` and ``end_time``, and the actions are told
    local dates and times (``2027-01-04T08:30``)."""

    resources: tuple[PlanningResource, ...] = ()
    blocks: tuple[PlanningBlock, ...] = ()
    from_: date | None = None
    to: date | None = None
    move_action_id: str | None = None
    select_action_id: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: Headers of the attribute columns shown next to each resource's label (e.g. "Type",
    #: "Status"); each resource carries its values in ``PlanningResource.attributes``.
    attribute_columns: tuple[str, ...] = ()
    #: Run when a block's start/end edge is dragged: ``_blockId``, ``_resourceId``, ``_start``,
    #: ``_end`` (ISO dates, end inclusive). None = not resizable.
    resize_action_id: str | None = None
    #: Run on double click on a block: ``_blockId``.
    open_action_id: str | None = None
    #: Run when the user drags across EMPTY cells of a resource: ``_resourceId``, ``_start``,
    #: ``_end`` (end inclusive). None = no range selection.
    range_select_action_id: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "resources", tuple(self.resources))
        object.__setattr__(self, "blocks", tuple(self.blocks))
        object.__setattr__(self, "attribute_columns", tuple(self.attribute_columns or ()))
    #: The minutes of a column. With it the board goes by hours instead of by days.
    slot_minutes: int = 0
    #: The first and the last hour shown of each day; the whole day when None.
    day_start: time | None = None
    day_end: time | None = None


@dataclass(frozen=True)
class KanbanCard:
    """One card on a :class:`KanbanColumn`. An ``action_id`` makes the card clickable."""

    id: str | None = None
    title: str | None = None
    description: str | None = None
    badge: str | None = None
    color: str | None = None
    action_id: str | None = None


@dataclass(frozen=True)
class KanbanColumn:
    """One column of a :class:`Kanban` board: a title, an accent color and its cards."""

    id: str | None = None
    title: str | None = None
    color: str | None = None
    cards: tuple[KanbanCard, ...] = ()
    #: How many cards it should hold (its work-in-progress limit): the header says ``3/5``. The board
    #: tells; refusing the move that goes past it is the action's.
    limit: int | None = None

    def __post_init__(self):
        object.__setattr__(self, "cards", tuple(self.cards))


@dataclass(frozen=True)
class Kanban(Component):
    """A kanban board: columns of cards. Cards may carry an ``action_id``.

    With a ``move_action_id`` its cards move (drag, or a "Move to…" menu): the action runs with the
    card's row plus ``_cardId``, ``_fromColumnId``, ``_toColumnId`` and ``_toIndex``. With a
    ``rows_source`` the board is LIVE: one card per item, in the column whose id equals the item's
    ``column_field`` (default ``status``), drawn from the ``card`` template (``${row.x}``), coloured
    by ``card_colors`` and opening ``card_route`` — in the source's order, or sorted by
    ``order_field`` when set (a move then also sends the card's new order value as ``_toOrder``,
    written over the item's own field too). (Mirrors ``io.mateu.uidl.data.Kanban``.)
    """

    columns: tuple[KanbanColumn, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    move_action_id: str | None = None
    rows_source: object | None = None
    column_field: str | None = None
    card: KanbanCard | None = None
    card_colors: dict | None = None
    card_route: str | None = None
    order_field: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "columns", tuple(self.columns))


@dataclass(frozen=True)
class TimelineItem:
    """One entry on a :class:`Timeline`. ``timestamp`` is a free-form label; ``action_id`` makes
    the entry clickable."""

    id: str | None = None
    title: str | None = None
    description: str | None = None
    timestamp: str | None = None
    icon: str | None = None
    color: str | None = None
    action_id: str | None = None


@dataclass(frozen=True)
class Timeline(Component):
    """A read-only vertical timeline / activity feed: a chronological list of entries."""

    items: tuple[TimelineItem, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class ProgressStep:
    """One step of a :class:`ProgressSteps`. ``status`` is done|current|upcoming. (Java/.NET call
    it ``Step``; Python's top-level ``mateu_ui.uidl.Step`` is the wizard-step marker.)"""

    id: str | None = None
    title: str | None = None
    description: str | None = None
    status: str | None = None


@dataclass(frozen=True)
class VerticalLayout(Component):
    """Lays its children out vertically (the analogue of .NET's fluent VerticalLayout).
    ``horizontal_alignment`` = START/CENTER/END/STRETCH (None: the renderer's default)."""

    content: tuple = ()
    spacing: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    full_width: bool = False
    horizontal_alignment: str | None = None
    padding: bool = False
    margin: bool = False
    #: xs | s | m | l | xl
    spacing_variant: str | None = None
    #: START/CENTER/END/BETWEEN/AROUND/EVENLY
    justification: str | None = None
    wrap: bool = False
    #: The flex-grow of each child, in order.
    flex_grows: tuple[int, ...] = ()


@dataclass(frozen=True)
class FormLayout(Component):
    """A responsive form grid (Java's fluent ``FormLayout``): its ``content`` flows into up to
    ``max_columns`` columns (0 = no cap: 100 on the wire, like Java), with labels on top or, with
    ``labels_aside``, to the left of each field."""

    content: tuple = ()
    max_columns: int = 0
    auto_responsive: bool = False
    labels_aside: bool = False
    column_width: str | None = None
    expand_columns: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    expand_fields: bool = False
    responsive_steps: object | None = None
    item_label_width: str | None = None
    column_spacing: str | None = None
    item_row_spacing: str | None = None
    item_label_spacing: str | None = None


@dataclass(frozen=True)
class HorizontalLayout(Component):
    """Lays its children out horizontally (the analogue of .NET's fluent HorizontalLayout);
    ``wrap`` lets the items flow onto the next line."""

    content: tuple = ()
    spacing: bool = True
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    wrap: bool = False
    full_width: bool = False
    padding: bool = False
    margin: bool = False
    #: xs | s | m | l | xl
    spacing_variant: str | None = None
    #: START/CENTER/END/STRETCH/BASELINE
    vertical_alignment: str | None = None
    #: START/CENTER/END/BETWEEN/AROUND/EVENLY
    justification: str | None = None
    #: The flex-grow of each child, in order.
    flex_grows: tuple[int, ...] = ()


@dataclass(frozen=True)
class FormField(Component):
    """A live form field composed directly into a fluent tree (the analogue of Java's fluent
    FormField, e.g. a search box or a select inside an archetype): the renderer binds it to
    componentState under ``field_id``, so its value rides every action request and lands on a
    same-named attribute of the view. With ``options`` it renders as a select."""

    field_id: str = ""
    data_type: str = "string"
    label: str | None = None
    stereotype: str = "regular"
    required: bool = False
    read_only: bool = False
    initial_value: object | None = None
    options: tuple = ()
    #: Hint shown inside the empty control.
    placeholder: str | None = None
    #: Help text shown with the control (its accessible description).
    description: str | None = None
    #: The control takes the focus when rendered.
    autofocus: bool = False
    #: Slider bounds (0 and 100 by default).
    slider_min: int = 0
    slider_max: int = 100
    #: The increment of a number / slider control; 0 = the control's own.
    step: float = 0
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: How many columns a radio/checkbox option group spreads over (0 = the renderer's own).
    options_columns: int = 1
    #: Where a select's options come from: a REST source (a catalogue ``ref`` or an inline
    #: endpoint) the renderer fetches — through the server (``__restfetch__``, by the field's id)
    #: when the source is proxied (Java's FormField.optionsSource).
    options_source: object | None = None
    #: Renders as a read-only property row: label left, value right, a divider under it (Java's
    #: FormField.propertyRow).
    property_row: bool = False
    #: The HTML autocomplete token naming the input's purpose (WCAG 1.3.5): "email",
    #: "given-name", "tel"… (Java's FormField.autocomplete).
    autocomplete: str | None = None
    #: How many columns of its form grid the field spans (0 = one).
    colspan: int = 0
    #: Show the +/- buttons of a number control.
    step_buttons_visible: bool = False
    #: Extra attributes the renderer reads (key → value).
    attributes: dict | None = None
    #: A link drawn with the field: a :class:`FieldLink`.
    link: "FieldLink | None" = None
    #: The field's own buttons: :class:`FieldButton` items.
    field_actions: tuple = ()
    #: A grid field's columns (``GridColumn`` components).
    columns: tuple = ()
    #: A status field's tones: value → success | warning | danger | info | neutral, what its badge
    #: is painted in (Java's FormField.tones). Experimental.
    tones: dict | None = None


@dataclass(frozen=True)
class FieldLink:
    """A link drawn with a :class:`FormField` (Java's ``NavLink``)."""

    href: str | None = None
    icon: str | None = None
    title: str | None = None
    target: str | None = None


@dataclass(frozen=True)
class FieldButton:
    """One of a :class:`FormField`'s own buttons (Java's ``FormFieldAction``)."""

    action_id: str = ""
    label: str | None = None
    icon: str | None = None


@dataclass(frozen=True)
class OptionItem:
    """A rich option of a :class:`FormField` (Java's ``Option``): beside value and label, a
    description, an image or icon, and sub-options (a tree select). A plain ``(value, label)``
    pair is the short form."""

    value: object = None
    label: str = ""
    description: str | None = None
    image: str | None = None
    image_style: str | None = None
    icon: str | None = None
    children: tuple = ()


@dataclass(frozen=True)
class ProgressSteps(Component):
    """A read-only progress indicator: numbered steps joined by a connector — a horizontal row
    by default, a stacked column when ``vertical`` (the wizard RAIL mode)."""

    steps: tuple[ProgressStep, ...] = ()
    vertical: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: the title of the screen after the last step (a wizard's result step), which is no step
    result_title: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "steps", tuple(self.steps))


@dataclass(frozen=True)
class Stat(Component):
    """A compact KPI stat: value + unit, a delta with a trend (up|down|flat) and an inline
    sparkline drawn from ``spark``. An ``action_id`` makes the tile clickable."""

    label: str | None = None
    value: str | None = None
    unit: str | None = None
    delta: str | None = None
    trend: str | None = None
    spark: tuple[float, ...] = ()
    action_id: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    # For a metric that is good when it falls (overdue invoices, incidents): the trend keeps its
    # arrow and swaps its color. Experimental (3.3), like Java's Stat.lowerIsBetter.
    lower_is_better: bool = False

    def __post_init__(self):
        object.__setattr__(self, "spark", tuple(self.spark))


@dataclass(frozen=True)
class CalendarEvent:
    """One event on a :class:`Calendar`: a title on a ``date`` — through ``end_date`` (inclusive)
    when it spans several days —, optionally between ``start_time`` and ``end_time`` ("HH:mm",
    shown in the week, day and list views), with an optional color and an ``action_id`` that
    makes the chip clickable."""

    id: str | None = None
    title: str | None = None
    date: _date | None = None
    color: str | None = None
    action_id: str | None = None
    end_date: _date | None = None
    start_time: str | None = None
    end_time: str | None = None


class CalendarView(Enum):
    """How a :class:`Calendar` shows its period: the ``month`` grid, the ``week`` (Monday to
    Sunday around the anchor date), a single ``day``, or a ``list`` — the agenda of the month,
    grouped by date. The Python analogue of ``io.mateu.uidl.data.CalendarView``.

    Since 3.4 (experimental): the ``year`` — twelve mini-months, a click on a day or a month
    drilling into it —, and two rolling windows: ``rolling``, the ``rolling_days`` days STARTING at
    the anchor date ("the next 30 days"), and ``past``, the ``past_days`` days ENDING at it ("the
    past 14 days")."""

    month = "month"
    week = "week"
    day = "day"
    list = "list"
    year = "year"
    rolling = "rolling"
    past = "past"


@dataclass(frozen=True)
class CalendarDay:
    """What a :class:`Calendar` shows IN a date's cell, besides its events: a short ``label``
    (e.g. the availability of a hotel's Property Calendar) and a ``tone`` (info, success,
    warning, danger, neutral) that tints the cell."""

    date: _date | None = None
    label: str | None = None
    tone: str | None = None


@dataclass(frozen=True)
class Calendar(Component):
    """A calendar with events. ``month`` is the ANCHOR date: any day of the month to show in the
    month and list views, the day of the day view, a day of the week in the week view. ``view``
    picks how the period is shown (default month) and ``views``, when it lists more than one,
    lets the user switch between them in place. ``days`` put a label and a tone in each date's
    cell, and ``day_action_id`` makes the cells clickable (the action receives ``_date``).
    ``rolling_days`` and ``past_days`` size the ``rolling`` and ``past`` windows (absent: 30 days
    each); ``view_action_id``, when set, makes a drill-down (a day or a month of the year view, a
    day's "+N more") dispatch that action with ``_view`` and ``_date`` instead of switching in place
    — what :class:`CalendarPage` does. The three are experimental (since 3.4)."""

    month: date | None = None
    events: tuple[CalendarEvent, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    view: CalendarView | None = None
    views: tuple[CalendarView, ...] = ()
    days: tuple[CalendarDay, ...] = ()
    day_action_id: str | None = None
    rolling_days: int | None = None
    past_days: int | None = None
    view_action_id: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "events", tuple(self.events))
        object.__setattr__(self, "views", tuple(self.views))
        object.__setattr__(self, "days", tuple(self.days))


@dataclass(frozen=True)
class PricingPlan:
    """One plan of a :class:`PricingTable`: name, price + period, features and a CTA. ``featured``
    marks the recommended plan."""

    id: str | None = None
    name: str | None = None
    price: str | None = None
    period: str | None = None
    featured: bool = False
    features: tuple[str, ...] = ()
    cta_label: str | None = None
    action_id: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "features", tuple(self.features))


@dataclass(frozen=True)
class PricingTable(Component):
    """A pricing / plan-comparison table: plan cards side by side, one optionally featured."""

    plans: tuple[PricingPlan, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "plans", tuple(self.plans))


@dataclass(frozen=True)
class OrgNode:
    """One node of an :class:`OrgChart`: a title, subtitle, avatar and its children."""

    id: str | None = None
    title: str | None = None
    subtitle: str | None = None
    avatar: str | None = None
    color: str | None = None
    action_id: str | None = None
    children: tuple["OrgNode", ...] = ()

    def __post_init__(self):
        object.__setattr__(self, "children", tuple(self.children))


class OrgChartDisplay(Enum):
    """How an :class:`OrgChart` is presented: ``tree`` — the whole hierarchy at once, top-down;
    ``focus`` — one node in focus (the chart's ``focus``, else the root) with its chain of
    ancestors above it and its children below, picking one moves the focus there. EXPERIMENTAL
    (3.0-beta.38); the Python analogue of ``io.mateu.uidl.data.OrgChartDisplay``."""

    tree = "tree"
    focus = "focus"


@dataclass(frozen=True)
class OrgChart(Component):
    """A read-only hierarchy chart: a root node whose children fan out below it.

    ``display`` picks the presentation (:class:`OrgChartDisplay`; ``tree`` when None) and
    ``focus`` is the id of the node a ``focus`` chart opens on (the root when None or unknown).
    Both are EXPERIMENTAL (3.0-beta.38), like Java's ``OrgChart.display`` / ``focus``."""

    root: OrgNode | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    display: OrgChartDisplay | None = None
    focus: str | None = None


@dataclass(frozen=True)
class HeatCell:
    """One cell of a :class:`Heatmap`: a ``date`` and its ``value`` (drives color intensity)."""

    date: _date | None = None
    value: float = 0
    label: str | None = None


@dataclass(frozen=True)
class Heatmap(Component):
    """A read-only calendar heatmap (GitHub-contributions style): one square per day."""

    cells: tuple[HeatCell, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "cells", tuple(self.cells))


@dataclass(frozen=True)
class FunnelStage:
    """One stage of a :class:`Funnel`: a label, value and optional bar color."""

    label: str | None = None
    value: float = 0
    color: str | None = None


@dataclass(frozen=True)
class Funnel(Component):
    """A read-only conversion funnel: stacked bars, each narrower than the last."""

    stages: tuple[FunnelStage, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "stages", tuple(self.stages))


@dataclass(frozen=True)
class TrendChart(Component):
    """A read-only lightweight line/area chart: a single series drawn as an SVG line."""

    title: str | None = None
    values: tuple[float, ...] = ()
    labels: tuple[str, ...] = ()
    color: str | None = None
    area: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "values", tuple(self.values))
        object.__setattr__(self, "labels", tuple(self.labels))


@dataclass(frozen=True)
class Feature:
    """One cell of a :class:`FeatureGrid`: an icon, title, description and optional action."""

    icon: str | None = None
    title: str | None = None
    description: str | None = None
    action_id: str | None = None


@dataclass(frozen=True)
class FeatureGrid(Component):
    """A responsive grid of feature cards. ``columns`` fixes the count (0 = auto-fit)."""

    features: tuple[Feature, ...] = ()
    columns: int = 0
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "features", tuple(self.features))


@dataclass(frozen=True)
class Testimonial:
    """One card of a :class:`Testimonials` block: a quote, an author and a 0–5 rating."""

    quote: str | None = None
    author: str | None = None
    role: str | None = None
    avatar: str | None = None
    rating: int = 0


@dataclass(frozen=True)
class Testimonials(Component):
    """A responsive grid of testimonial / quote cards."""

    items: tuple[Testimonial, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class FaqItem:
    """One question/answer of a :class:`Faq`; ``open`` makes it start expanded."""

    question: str | None = None
    answer: str | None = None
    open: bool = False


@dataclass(frozen=True)
class Faq(Component):
    """A read-only FAQ list: collapsible question/answer rows."""

    items: tuple[FaqItem, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class CalloutCard(Component):
    """A highlighted call-to-action block. ``theme`` is info|success|warning|danger."""

    title: str | None = None
    description: str | None = None
    icon: str | None = None
    cta_label: str | None = None
    action_id: str | None = None
    theme: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Comment:
    """One entry of a :class:`CommentThread`; ``replies`` nest recursively."""

    id: str | None = None
    author: str | None = None
    avatar: str | None = None
    text: str | None = None
    timestamp: str | None = None
    replies: tuple["Comment", ...] = ()

    def __post_init__(self):
        object.__setattr__(self, "replies", tuple(self.replies))


@dataclass(frozen=True)
class CommentThread(Component):
    """A read-only discussion thread with nested replies."""

    comments: tuple[Comment, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "comments", tuple(self.comments))


@dataclass(frozen=True)
class FileItem:
    """One entry of a :class:`FileList`: name, size, type (icon), url and/or action."""

    name: str | None = None
    size: str | None = None
    type: str | None = None
    url: str | None = None
    action_id: str | None = None


@dataclass(frozen=True)
class FileList(Component):
    """A read-only list of attached files with type icons."""

    files: tuple[FileItem, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "files", tuple(self.files))


@dataclass(frozen=True)
class ChecklistItem:
    """One item of a :class:`Checklist`; ``done``, plus an optional toggle action."""

    id: str | None = None
    label: str | None = None
    done: bool = False
    action_id: str | None = None


@dataclass(frozen=True)
class Checklist(Component):
    """A checklist with a progress bar."""

    title: str | None = None
    items: tuple[ChecklistItem, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class ComparisonCard(Component):
    """A two-value comparison: a left and right label+value with a delta chip between them,
    colored by ``trend`` (up|down|flat)."""

    title: str | None = None
    left_label: str | None = None
    left_value: str | None = None
    right_label: str | None = None
    right_value: str | None = None
    delta: str | None = None
    trend: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: Good when it falls (cost, errors): the delta keeps its arrow and swaps its colour (Java's
    #: ComparisonCard.lowerIsBetter, since 3.4). Experimental.
    lower_is_better: bool = False


@dataclass(frozen=True)
class ChipItem:
    """A small colored chip (badge palette: normal|success|warning|error|contrast)."""

    label: str | None = None
    color: str | None = None


@dataclass(frozen=True)
class Fact:
    """A label-over-value pair of an :class:`EntityHeader`.

    With an ``action_id`` the renderers draw a compact icon-only button right after the value
    (e.g. a pencil next to "EMPRESA" that opens a drawer to change it); the click dispatches the
    action with ``parameters`` exactly like a :class:`Button`. ``icon`` defaults to a pencil and
    ``action_label`` (the button's accessible name/tooltip) to the fact's label."""

    label: str | None = None
    value: str | None = None
    action_id: str | None = None
    icon: str | None = None
    action_label: str | None = None
    parameters: dict[str, Any] | None = field(default=None, hash=False)


@dataclass(frozen=True)
class EntityHeader(Component):
    """Persistent context banner: identity + key facts + one highlighted metric of the entity
    a flow operates on (the guest card of a check-in wizard). Display-only except for a fact's
    optional action (:attr:`Fact.action_id`)."""

    title: str | None = None
    badges: tuple[ChipItem, ...] = ()
    subtitle: str | None = None
    facts: tuple[Fact, ...] = ()
    metric_label: str | None = None
    metric_value: str | None = None
    metric_caption: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "badges", tuple(self.badges))
        object.__setattr__(self, "facts", tuple(self.facts))


@dataclass(frozen=True)
class Meter(Component):
    """Consumption vs limit (balance vs preauthorization): a labeled value with a progress
    track colored by the optional warn/danger thresholds."""

    label: str | None = None
    value: float | None = None
    max: float | None = None
    unit: str | None = None
    caption: str | None = None
    warn_at: float | None = None
    danger_at: float | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class TaskProgress(Component):
    """Subtask completion banner: ``done``/``total`` pills plus an optional CTA dispatching
    ``action_id``."""

    label: str | None = None
    total: int = 0
    done: int = 0
    action_label: str | None = None
    action_id: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class StatusItem:
    """One row of a :class:`StatusList`: icon (or ``avatar`` — short text like a person's
    initials rendered in a circular avatar, taking precedence over the icon), text, status chip
    and/or action."""

    id: str | None = None
    icon: str | None = None
    avatar: str | None = None
    title: str | None = None
    description: str | None = None
    status: str | None = None
    status_color: str | None = None
    action_label: str | None = None
    action_id: str | None = None


@dataclass(frozen=True)
class StatusList(Component):
    """Rows with an icon, text, status chip and/or action (incidents, side-effects checklist).
    ``compact`` tightens the row padding for dense screens; ``frameless`` keeps the row dividers
    but drops the outer border (the host provides the framing)."""

    items: tuple[StatusItem, ...] = ()
    compact: bool = False
    frameless: bool = False
    #: Makes every row clickable: clicking one dispatches this action with ``{"_item": id}``.
    row_action_id: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class DropZone(Component):
    """A place to DROP dragged listing rows (a listing decorated ``@drag_rows(type)``): a titled
    area wrapping any ``content``. When rows of the ``accept``ed type are dropped on it, it runs
    ``action_id`` with its ``parameters`` plus ``_draggedIds`` (the dragged rows' ids) and
    ``_dragType`` (mirrors Java's DropZone)."""

    accept: str | None = None
    action_id: str | None = None
    parameters: dict[str, object] | None = None
    title: str | None = None
    subtitle: str | None = None
    content: tuple[Component, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "content", tuple(self.content))


@dataclass(frozen=True)
class Notice(Component):
    """A compact inline banner: a theme-tinted strip with a severity icon and one line of text
    (e.g. "2 quejas pendientes"), plus an optional right-aligned action. ``theme``: "info" |
    "success" | "warning" | "danger" (default info)."""

    text: str = ""
    theme: str | None = None
    icon: str | None = None
    #: Suppresses the severity icon entirely.
    no_icon: bool = False
    action_label: str | None = None
    action_id: str | None = None
    #: Right-aligned state text rendered where the action button goes.
    status: str | None = None
    #: Tight variant: no block margins and reduced padding.
    slim: bool = False
    #: Spans the full form width (all columns).
    full_width: bool = False
    #: Content renders on the SAME line as the text instead of below it.
    inline_content: bool = False
    #: Arbitrary components rendered inside the tinted strip, below the text (slotted children).
    content: tuple[Component, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "content", tuple(self.content))


@dataclass(frozen=True)
class ComponentRef(Component):
    """A reference to a named BUSINESS component of the app's catalogue (Java's ``ComponentRef``):
    a reusable bound composition declared once (``@business_component``, a
    ``ComponentCatalogSupplier`` or ``specs/ui/components.yaml``) and referenced by name wherever a
    component goes. The server substitutes the composition while rendering, so the reference never
    reaches the wire; an unknown name renders a visible placeholder, never an error."""

    ref: str = ""


@dataclass(frozen=True)
class CustomComponent(Component):
    """A genuinely NEW component type the platform does not ship (coherence-plan #14): the
    per-renderer escape hatch. Unlike a business component (composition of known pieces that ports
    for free), a custom component is a new RENDERING — each renderer registers against ``name`` and
    degrades to ``<mateu-unsupported>`` when it has none. The model only DECLARES it (a type name, a
    ``props`` bag the renderer reads, and slotted ``content``); the wire carries exactly that as
    data, so backend parity is cheap even though rendering is per-renderer."""

    name: str = ""
    #: The properties the renderer reads.
    props: dict[str, object] = field(default_factory=dict)
    #: Slotted children (ordinary components).
    content: tuple[Component, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "content", tuple(self.content))


@dataclass(frozen=True)
class BulletedList(Component):
    """A plain bulleted list (``<ul>``) of text items — the lightweight counterpart of
    :class:`StatusList` for read-only enumerations (preferences, highlights, notes)."""

    items: tuple[str, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class ActionPanelItem:
    """An action of an :class:`ActionPanel`. ``populated`` marks an action with data behind it
    (listed first and emphasised); a ``count`` greater than zero implies it and is shown next to the
    label ("Traces (3)")."""

    label: str | None = None
    action_id: str | None = None
    parameters: dict[str, object] | None = None
    count: int | None = None
    populated: bool = False
    disabled: bool = False


@dataclass(frozen=True)
class ActionPanelCategory:
    """A column of an :class:`ActionPanel`: a title and its actions."""

    title: str | None = None
    actions: tuple[ActionPanelItem, ...] = ()

    def __post_init__(self):
        object.__setattr__(self, "actions", tuple(self.actions))


@dataclass(frozen=True)
class ActionPanel(Component):
    """A categorised ACTION PANEL: a trigger button opening a layer with the record's actions
    grouped in columns, one per category — the "I want to…" menu of back-office suites. Each column
    shows up to ``max_per_category`` actions (0 = 10) and a "Show more"; ``hide_unpopulated_toggle``
    offers to hide the actions without data. ``shortcut`` (e.g. ``"ctrl+i"``) opens it from the
    keyboard; each action dispatches its ``action_id`` with its ``parameters``.

    ``inline=True`` draws the same panel IN the page as a link cloud for a record page: one block
    per category in up to ``columns`` columns (0 = 3, fewer on narrow screens), populated links
    first and in bold, empty ones dimmed; ``label`` is then an optional heading and ``shortcut`` is
    ignored."""

    label: str | None = None
    shortcut: str | None = None
    categories: tuple[ActionPanelCategory, ...] = ()
    max_per_category: int = 0
    hide_unpopulated_toggle: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    inline: bool = False
    columns: int = 0

    def __post_init__(self):
        object.__setattr__(self, "categories", tuple(self.categories))


@dataclass(frozen=True)
class MergeRecord:
    """A column of a :class:`RecordMerge`: one of the records compared. ``label`` names it in the
    header and in the picks' accessible names ("Use value from {label} for Email"); ``caption`` is a
    quieter second line."""

    id: str | None = None
    label: str | None = None
    caption: str | None = None


@dataclass(frozen=True)
class MergeField:
    """A row of a :class:`RecordMerge`: one field and its value in each record (records' order).
    ``chosen`` = the record whose value starts picked (None = the first with a value); ``editable``
    also offers a free-text value."""

    field_id: str
    label: str | None = None
    values: tuple[object, ...] = ()
    chosen: str | None = None
    editable: bool = False

    def __post_init__(self):
        object.__setattr__(self, "values", tuple(self.values))

    @staticmethod
    def of(field_id: str, label: str | None, *values: object) -> "MergeField":
        """A row, nothing pre-picked: ``MergeField.of("email", "Email", a, b)``."""
        return MergeField(field_id=field_id, label=label, values=tuple(values))


@dataclass(frozen=True)
class RecordMerge(Component):
    """COMPARE AND MERGE: two (or more) records side by side, one column per record and one row per
    field; differing rows are highlighted and each row is a pick ("use the value from A"), plus a
    free value where the field is editable. The merge button runs ``merge_action_id`` with
    ``_merged`` (field id → value) and ``_choices`` (field id → record id, or "custom") next to
    ``parameters``. Mirrors Java's ``RecordMerge``."""

    title: str | None = None
    records: tuple[MergeRecord, ...] = ()
    fields: tuple[MergeField, ...] = ()
    merge_action_id: str | None = None
    merge_label: str | None = None
    parameters: dict[str, object] | None = None
    differences_only: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "records", tuple(self.records))
        object.__setattr__(self, "fields", tuple(self.fields))


class MatrixSelectionMode(Enum):
    """How the cells of a :class:`MatrixGrid` are selected (@Experimental). ``none`` (the default)
    = no selection; ``cell`` = one cell; ``range`` = a rectangle; ``rowRange`` = reading order across
    rows (a date range on a month × day strip)."""

    none = "none"
    cell = "cell"
    range = "range"
    rowRange = "rowRange"


class MatrixEditMode(Enum):
    """How the edits of a :class:`MatrixGrid` travel (@Experimental). ``immediate`` (the default)
    runs ``edit_action_id`` per cell; ``batch`` keeps them in the host state ``<id>_edits``, posted
    with the host's Save."""

    immediate = "immediate"
    batch = "batch"


class MatrixLegendKind(Enum):
    """How a legend entry is drawn: a ``fill`` swatch or a ``mark`` ring (@Experimental)."""

    fill = "fill"
    mark = "mark"


@dataclass(frozen=True)
class MatrixEditor:
    """How a cell of a :class:`MatrixGrid` is edited (@Experimental): ``type`` integer, number or
    text (default text), with optional ``min``/``max``/``step``. A column's editor wins over its
    row's."""

    type: str | None = None
    min: float | None = None
    max: float | None = None
    step: float | None = None

    @staticmethod
    def integer(min: int | None = None, max: int | None = None) -> "MatrixEditor":
        if min is None and max is None:
            return MatrixEditor("integer")
        return MatrixEditor(
            "integer",
            None if min is None else float(min),
            None if max is None else float(max),
            1.0,
        )

    @staticmethod
    def number(min: float | None = None, max: float | None = None, step: float | None = None) -> "MatrixEditor":
        return MatrixEditor(
            "number", *(None if v is None else float(v) for v in (min, max, step))
        )

    @staticmethod
    def text() -> "MatrixEditor":
        return MatrixEditor("text")


@dataclass(frozen=True)
class MatrixToneRule:
    """A client-evaluated rule: when ``when`` holds for a cell (``value``, ``row``, ``column``) it
    takes ``tone``; the first match wins over the cell's own tone (@Experimental)."""

    when: str | None = None
    tone: str | None = None


@dataclass(frozen=True)
class MatrixLegendItem:
    """One entry of a :class:`MatrixGrid`'s legend: a swatch (fill) or a ring (mark) + its label
    (@Experimental)."""

    label: str | None = None
    tone: str | None = None
    kind: MatrixLegendKind | str | None = MatrixLegendKind.fill

    @staticmethod
    def fill(label: str, tone: str) -> "MatrixLegendItem":
        return MatrixLegendItem(label, tone, MatrixLegendKind.fill)

    @staticmethod
    def mark(label: str, tone: str) -> "MatrixLegendItem":
        return MatrixLegendItem(label, tone, MatrixLegendKind.mark)


@dataclass(frozen=True)
class ConfirmationTexts:
    """The texts of a confirmation question: a title, the message, and what the two buttons say.
    What is left None takes the client's default."""

    title: str | None = None
    message: str | None = None
    confirmation_text: str | None = None
    denial_text: str | None = None


@dataclass(frozen=True)
class MatrixSelectionAction:
    """An action of the bar shown while cells of a :class:`MatrixGrid` are selected; it runs with
    ``parameters["_selection"]`` (read it with :meth:`MatrixSelection.from_request`) (@Experimental).

    ``parameters`` travel with it (read them with :meth:`MatrixSelection.parameter`), so one method
    serves several entries; actions with the same ``group`` are one menu named by it; a
    ``confirmation`` asks first (``{count}`` in its message is the number of cells selected)."""

    action_id: str | None = None
    label: str | None = None
    icon: str | None = None
    parameters: dict[str, Any] | None = None
    group: str | None = None
    confirmation: ConfirmationTexts | None = None


@dataclass(frozen=True)
class MatrixLayer:
    """A layer of a :class:`MatrixGrid`: one of several values every cell can hold (allotment,
    sold, available, rate), read from the cell's ``values`` by ``id``. The user picks which layers
    are shown, in the browser: one shows in the cells, several expand each row into one sub-row per
    layer. ``editable`` lets an editable row's cells be edited in this layer, typed by ``editor``
    (over the row's); ``hidden`` starts it unticked (@Experimental, since 3.4)."""

    id: str | None = None
    label: str | None = None
    editable: bool = False
    hidden: bool = False
    editor: MatrixEditor | None = None


@dataclass(frozen=True)
class MatrixColumn:
    """A column of a :class:`MatrixGrid`. Consecutive columns sharing a ``group`` (e.g. the month)
    get a spanning header above theirs; ``tone`` (info, success, warning, danger, neutral) tints the
    whole column — weekends, a special event. ``past`` greys it (never edited); ``editor`` says how
    its cells are edited (wins over the row's)."""

    id: str | None = None
    label: str | None = None
    group: str | None = None
    tone: str | None = None
    past: bool = False
    editor: MatrixEditor | None = None


@dataclass(frozen=True)
class MatrixCell:
    """A cell of a :class:`MatrixGrid`: its displayed ``value``, an optional ``tone`` and whether it
    is a ``link`` that runs the grid's ``cell_action_id``. ``mark`` is a second state drawn as a
    ring, ``icon`` a glyph beside the value, ``tooltip`` shown on hover and read with the cell;
    ``disabled`` = the cell does not exist (31 Feb), ``past`` = greyed, never edited.

    ``values`` (since 3.4) holds the cell's value in each of the grid's :class:`MatrixLayer` s, by
    layer id; ``value`` stays the FIRST layer's when ``values`` does not name it."""

    value: str | None = None
    tone: str | None = None
    link: bool = False
    mark: str | None = None
    icon: str | None = None
    tooltip: str | None = None
    disabled: bool = False
    past: bool = False
    values: dict[str, str] | None = None

    @staticmethod
    def of_layers(values) -> "MatrixCell":
        """A cell with one value per layer (``{layer_id: value}``); numbers and other objects are
        written as text, ``None`` values left out."""
        out = {str(k): str(v) for k, v in (values or {}).items() if k is not None and v is not None}
        return MatrixCell("", values=out)

    @staticmethod
    def of(value) -> "MatrixCell":
        return MatrixCell("" if value is None else str(value))

    @staticmethod
    def none() -> "MatrixCell":
        """A cell that does not exist in the grid's shape (a day a month does not have)."""
        return MatrixCell("", disabled=True)


@dataclass(frozen=True)
class MatrixRow:
    """A row of a :class:`MatrixGrid`: one cell per column, in column order. ``editable`` lets its
    cells be edited in place; ``emphasis`` marks a total or key row. ``children`` are nested
    sub-rows (``collapsed`` = they start folded), ``editor`` how its cells are edited and
    ``attributes`` the values of the grid's ``attribute_columns``."""

    id: str | None = None
    label: str | None = None
    cells: tuple[MatrixCell, ...] = ()
    editable: bool = False
    emphasis: bool = False
    children: tuple["MatrixRow", ...] = ()
    collapsed: bool = False
    editor: MatrixEditor | None = None
    attributes: dict[str, str] | None = None

    def __post_init__(self):
        object.__setattr__(self, "cells", tuple(self.cells))
        object.__setattr__(self, "children", tuple(self.children or ()))


@dataclass(frozen=True)
class MatrixSection:
    """A collapsible group of rows of a :class:`MatrixGrid`; ``collapsed`` is its initial state. A
    blank ``id`` gets ``section<index>`` on the wire. ``header`` is free text on its header line."""

    id: str | None = None
    title: str | None = None
    collapsed: bool = False
    rows: tuple[MatrixRow, ...] = ()
    header: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "rows", tuple(self.rows))


_MONTH_NAMES = (
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)


def _month_name(year: int, month: int, locale: str | None) -> str:
    """The month's full name in ``locale`` (Babel when installed), English otherwise."""
    name = _MONTH_NAMES[month - 1]
    if locale and not str(locale).lower().startswith("en"):
        try:  # optional: Babel knows every locale's month names
            from babel.dates import format_date  # type: ignore

            name = format_date(_date(year, month, 1), "LLLL", locale=str(locale).replace("-", "_"))
        except Exception:  # noqa: BLE001 - no Babel / unknown locale: English
            name = _MONTH_NAMES[month - 1]
    return name[:1].upper() + name[1:]


def _days_in_month(year: int, month: int) -> int:
    import calendar

    return calendar.monthrange(year, month)[1]


def _year_month(value) -> tuple[int, int]:
    if isinstance(value, _date):
        return value.year, value.month
    if isinstance(value, str):
        y, m = value.split("-")[:2]
        return int(y), int(m)
    y, m = value
    return int(y), int(m)


@dataclass(frozen=True)
class MatrixGrid(Component):
    """A MATRIX of values by column — typically metrics or types (rows) by dates (columns), the
    shape of an availability or forecast grid. A ``link`` cell dispatches ``cell_action_id`` on
    click; a cell of an ``editable`` row commits through ``edit_action_id``. Both receive
    ``{"_rowId", "_columnId", "_value"}`` as action parameters.

    Wave 2 (@Experimental): ``selection`` + ``selection_actions``/``selection_action_id`` (they run
    with ``_selection``), ``edit_mode`` batch (edits in the host state ``<id>_edits``),
    ``tone_rules``, ``legend``, ``row_filter``, ``attribute_columns`` and an add-column header
    cell (``add_column_action_id``/``add_column_label``).

    Since 3.4 (@Experimental): ``layers`` give every cell several values (its ``values``); the
    user picks the layers shown, without a round trip, and an edit says which layer changed
    (``_layer``, or ``<id>_edits_<layer id>`` in batch mode — :meth:`MatrixEdits.from_request`).
    ``window_action_id`` draws « / » to page the date window: the action runs with ``_direction``
    and ``_windowStart`` (``window_start``) — read them with :class:`MatrixWindow` — and answers
    with the page for the new window; ``window_label`` is shown between the arrows."""

    row_header_label: str | None = None
    columns: tuple[MatrixColumn, ...] = ()
    sections: tuple[MatrixSection, ...] = ()
    cell_action_id: str | None = None
    edit_action_id: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    selection: MatrixSelectionMode | str | None = None
    selection_actions: tuple[MatrixSelectionAction, ...] = ()
    selection_action_id: str | None = None
    edit_mode: MatrixEditMode | str | None = None
    tone_rules: tuple[MatrixToneRule, ...] = ()
    legend: tuple[MatrixLegendItem, ...] = ()
    row_filter: bool = False
    attribute_columns: tuple[MatrixColumn, ...] = ()
    add_column_action_id: str | None = None
    add_column_label: str | None = None
    layers: tuple[MatrixLayer, ...] = ()
    window_action_id: str | None = None
    window_start: str | None = None
    window_label: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "layers", tuple(self.layers or ()))
        object.__setattr__(self, "columns", tuple(self.columns))
        object.__setattr__(self, "sections", tuple(self.sections))
        object.__setattr__(self, "selection_actions", tuple(self.selection_actions or ()))
        object.__setattr__(self, "tone_rules", tuple(self.tone_rules or ()))
        object.__setattr__(self, "legend", tuple(self.legend or ()))
        object.__setattr__(self, "attribute_columns", tuple(self.attribute_columns or ()))

    @staticmethod
    def day_column_id(day_of_month: int) -> str:
        """Column id of a day of the month in a :meth:`month_day_strip`: ``d1`` … ``d31``."""
        return f"d{day_of_month}"

    @staticmethod
    def month_row_id(year: int, month: int) -> str:
        """Row id of a month in a :meth:`month_day_strip`: ``2026-05``."""
        return f"{year:04d}-{month:02d}"

    @staticmethod
    def month_day_strip(id, from_, to, cell_of, locale: str | None = None) -> "MatrixGrid":
        """A month × day strip: one row per month from ``from_`` to ``to`` (both included; a
        ``date``, a ``"yyyy-MM"`` string or a ``(year, month)`` pair), 31 day columns (``d1``…
        ``d31``); the days a month does not have are disabled cells. Each real day's cell comes
        from ``cell_of(date)``. Selection is ``rowRange`` (a date range across months) — set the
        other attributes with ``dataclasses.replace``. Month names are English unless ``locale``
        names another language and Babel is installed."""
        columns = tuple(MatrixColumn(MatrixGrid.day_column_id(d), str(d)) for d in range(1, 32))
        rows = []
        y, m = _year_month(from_)
        ty, tm = _year_month(to)
        while (y, m) <= (ty, tm):
            length = _days_in_month(y, m)
            cells = []
            for d in range(1, 32):
                if d > length:
                    cells.append(MatrixCell.none())
                else:
                    cell = cell_of(_date(y, m, d))
                    cells.append(MatrixCell.of("") if cell is None else cell)
            rows.append(MatrixRow(
                MatrixGrid.month_row_id(y, m), f"{_month_name(y, m, locale)} {y}", tuple(cells)
            ))
            m += 1
            if m > 12:
                y, m = y + 1, 1
        return MatrixGrid(
            id=id,
            columns=columns,
            sections=(MatrixSection("months", None, False, tuple(rows)),),
            selection=MatrixSelectionMode.rowRange,
        )


def _request_parts(request) -> tuple[dict, dict]:
    """``(parameters, component_state)`` of an action request (``ActionRequest``/``RunActionRq``),
    empty when there is none."""
    if request is None:
        return {}, {}
    parameters = getattr(request, "parameters", None)
    state = getattr(request, "component_state", None)
    return (parameters if isinstance(parameters, dict) else {}), (state if isinstance(state, dict) else {})


class MatrixSelection:
    """Reads the selected cells of a :class:`MatrixGrid` from an action's request (@Experimental):
    the ``_selection`` parameter a selection action carries, else the host state
    ``<grid id>_selection`` (``[{rowId, columnIds: [...]}]``)."""

    @dataclass(frozen=True)
    class Cell:
        """One selected cell."""

        row_id: str
        column_id: str

    @staticmethod
    def state_key(grid_id: str) -> str:
        """The state key the selection of grid ``grid_id`` travels under."""
        return f"{grid_id}_selection"

    @staticmethod
    def from_request(request, grid_id: str) -> list["MatrixSelection.Cell"]:
        parameters, state = _request_parts(request)
        raw = parameters.get("_selection")
        if raw is None and isinstance(parameters.get("initiatorState"), dict):
            raw = parameters["initiatorState"].get(MatrixSelection.state_key(grid_id))
        if raw is None:
            raw = state.get(MatrixSelection.state_key(grid_id))
        return MatrixSelection.cells_of(raw)

    @staticmethod
    def parameter(request, name: str) -> str | None:
        """A parameter the selection action declared (:attr:`MatrixSelectionAction.parameters`), as
        text; None when the request does not carry it."""
        parameters, _ = _request_parts(request)
        value = parameters.get(name)
        return None if value is None else str(value)

    @staticmethod
    def cells_of(raw) -> list["MatrixSelection.Cell"]:
        """Reads a selection value (``[{rowId, columnIds: [...]}]``) into cells."""
        out: list[MatrixSelection.Cell] = []
        if isinstance(raw, (list, tuple)):
            for entry in raw:
                if (
                    isinstance(entry, dict)
                    and entry.get("rowId") is not None
                    and isinstance(entry.get("columnIds"), (list, tuple))
                ):
                    for column in entry["columnIds"]:
                        if column is not None:
                            out.append(MatrixSelection.Cell(str(entry["rowId"]), str(column)))
        return out

    @staticmethod
    def dates(request, grid_id: str) -> list[_date]:
        """The selected days of a :meth:`MatrixGrid.month_day_strip`: rows ``yyyy-MM`` by columns
        ``dN``. Cells that are not a day of a month are left out."""
        out: list[_date] = []
        for cell in MatrixSelection.from_request(request, grid_id):
            try:
                y, m = _year_month(cell.row_id)
                if not cell.column_id.startswith("d") or not 1 <= m <= 12:
                    continue
                day = int(cell.column_id[1:])
                if 1 <= day <= _days_in_month(y, m):
                    out.append(_date(y, m, day))
            except (ValueError, TypeError):
                continue  # not a strip cell
        return out


class MatrixEdits:
    """Reads the batch edits of a :class:`MatrixGrid` from an action's request (@Experimental): the
    host state ``<grid id>_edits`` (``{rowId: {columnId: value}}``)."""

    @dataclass(frozen=True)
    class Edit:
        """One edited cell."""

        row_id: str
        column_id: str
        value: str

    @staticmethod
    def state_key(grid_id: str, layer_id: str | None = None) -> str:
        """The state key the edits of grid ``grid_id`` travel under; with ``layer_id`` (a layered
        grid) ``<grid id>_edits_<layer id>``."""
        if layer_id is None or not str(layer_id).strip():
            return f"{grid_id}_edits"
        return f"{grid_id}_edits_{layer_id}"

    @staticmethod
    def from_request(request, grid_id: str, layer_id: str | None = None) -> list["MatrixEdits.Edit"]:
        """The batch edits of the grid, or of one of its layers when ``layer_id`` is given."""
        key = MatrixEdits.state_key(grid_id, layer_id)
        parameters, state = _request_parts(request)
        raw = state.get(key)
        if raw is None and isinstance(parameters.get("initiatorState"), dict):
            raw = parameters["initiatorState"].get(key)
        return MatrixEdits.edits_of(raw)

    @staticmethod
    def accepted(request_or_grid_id, grid_id: str, stored=None):
        """Says the edits are stored, so the page stops sending them: return it with the save's answer.
        ``accepted(request, "stock")`` takes every edit the request carried (all layers and windows);
        ``accepted("stock", "rate", stored)`` (grid, layer or None, edits) names the ones stored."""
        from mateu_ui.dtos import UICommand

        edits: dict = {}
        if stored is None:
            parameters, state = _request_parts(request_or_grid_id)
            plain = MatrixEdits.state_key(grid_id)
            initiator = parameters.get("initiatorState")
            for source in (state, initiator if isinstance(initiator, dict) else {}):
                for key, raw in source.items():
                    if (key == plain or key.startswith(plain + "_")) and key not in edits:
                        MatrixEdits._put(edits, key, MatrixEdits.edits_of(raw))
        else:
            MatrixEdits._put(edits, MatrixEdits.state_key(request_or_grid_id, grid_id), stored)
        return UICommand(target_component_id="ux_main", type="MatrixEditsAccepted", data={"edits": edits})

    @staticmethod
    def _put(edits: dict, key: str, stored) -> None:
        rows: dict = {}
        for edit in stored:
            rows.setdefault(edit.row_id, {})[edit.column_id] = edit.value
        if rows:
            edits[key] = rows

    @staticmethod
    def edits_of(raw) -> list["MatrixEdits.Edit"]:
        """Reads an edits value (``{rowId: {columnId: value}}``) into edits."""
        out: list[MatrixEdits.Edit] = []
        if isinstance(raw, dict):
            for row_id, columns in raw.items():
                if row_id is not None and isinstance(columns, dict):
                    for column_id, value in columns.items():
                        if column_id is not None:
                            out.append(MatrixEdits.Edit(
                                str(row_id), str(column_id), "" if value is None else str(value)
                            ))
        return out


class MatrixWindow:
    """The paging of a :class:`MatrixGrid`'s date window (@Experimental, since 3.4): its
    ``window_action_id`` runs when the user clicks « or », with ``_direction`` (``previous`` /
    ``next``) and the grid's ``window_start`` as ``_windowStart``. The action answers with the page
    for the new window."""

    #: the parameter that says which way the user paged
    DIRECTION = "_direction"
    #: the parameter carrying the grid's ``window_start``
    START = "_windowStart"

    @staticmethod
    def step(request) -> int:
        """-1 for « (previous), +1 for » (next), 0 when the request is not a window action."""
        parameters, _ = _request_parts(request)
        direction = parameters.get(MatrixWindow.DIRECTION)
        return -1 if direction == "previous" else 1 if direction == "next" else 0

    @staticmethod
    def start(request) -> str | None:
        """The window start the grid was drawn with; ``None`` when it had none."""
        parameters, _ = _request_parts(request)
        value = parameters.get(MatrixWindow.START)
        return None if value is None else str(value)


@dataclass(frozen=True)
class MapMarker:
    """One point on a :class:`Map` (mirrors Java's ``MapMarker``): a pin at ``latitude`` /
    ``longitude`` with an optional ``label``, ``description`` and ``color``."""

    id: str | None = None
    latitude: float = 0.0
    longitude: float = 0.0
    label: str | None = None
    description: str | None = None
    color: str | None = None


@dataclass(frozen=True)
class Map(Component):
    """A street map (mirrors Java's ``io.mateu.uidl.data.Map``): ``position`` is the centre as
    ``"lat, lon"`` (free string), ``zoom`` the zoom level as a string. When ``marker_action_id``
    is set, clicking a marker runs that action with ``{"_markerId": <marker id>}``. ``tile_url``
    (a Leaflet-style template) and ``attribution`` pick the tile provider; ``None`` keeps
    OpenStreetMap. A missing ``id`` travels as ``"map"``."""

    position: str | None = None
    zoom: str | None = None
    markers: tuple[MapMarker, ...] = ()
    marker_action_id: str | None = None
    tile_url: str | None = None
    attribution: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "markers", tuple(self.markers or ()))


@dataclass(frozen=True)
class QueueItem:
    """One card of a :class:`TaskQueue` group."""

    id: str | None = None
    title: str | None = None
    caption: str | None = None
    badges: tuple[ChipItem, ...] = ()
    selected: bool = False
    #: An optional button on the card, dispatching ``action_id`` with ``{"_item": id}``.
    action_label: str | None = None
    action_id: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "badges", tuple(self.badges))


@dataclass(frozen=True)
class QueueGroup:
    """A labeled group of :class:`QueueItem` cards."""

    label: str | None = None
    items: tuple[QueueItem, ...] = ()

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class TaskQueue(Component):
    """Grouped work queue rail (arrivals/departures): clicking a card dispatches the
    component-level ``action_id`` with the item id."""

    action_id: str | None = None
    groups: tuple[QueueGroup, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "groups", tuple(self.groups))


@dataclass(frozen=True)
class ResourceItem:
    """One cell of a :class:`ResourceGrid` (a room, a table, a slot…)."""

    id: str | None = None
    title: str | None = None
    subtitle: str | None = None
    status_label: str | None = None
    status_color: str | None = None
    note: str | None = None
    note_color: str | None = None
    disabled: bool = False
    recommended: bool = False
    selected: bool = False


@dataclass(frozen=True)
class ResourceGrid(Component):
    """Availability/selection grid (room picker): clicking an enabled item dispatches
    ``action_id`` with the item id."""

    action_id: str | None = None
    columns: int = 0
    recommended_label: str | None = None
    items: tuple[ResourceItem, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class OfferCard(Component):
    """Current vs upgrade offer card: optional image, feature chips and a priced CTA
    (hidden when ``current``). For toggle offers set ``added`` from the server state:
    the CTA turns success green and shows ``added_label``; clicking dispatches the same
    ``action_id`` again so the action can toggle it back."""

    tag: str | None = None
    title: str | None = None
    subtitle: str | None = None
    image: str | None = None
    features: tuple[str, ...] = ()
    price_label: str | None = None
    action_label: str | None = None
    action_id: str | None = None
    current: bool = False
    current_label: str | None = None
    added: bool = False
    added_label: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "features", tuple(self.features))


@dataclass(frozen=True)
class AddOn:
    """One priced extra of an :class:`AddOnPicker`."""

    id: str | None = None
    icon: str | None = None
    title: str | None = None
    description: str | None = None
    price: float | None = None
    unit: str | None = None
    included_label: str | None = None
    added: bool = False


@dataclass(frozen=True)
class AddOnPicker(Component):
    """Priced extras with a running total; toggling an item dispatches ``action_id``."""

    total_label: str | None = None
    currency: str | None = None
    action_id: str | None = None
    items: tuple[AddOn, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class LedgerLine:
    """One line of a :class:`Ledger`; ``included`` lines show ``included_label`` instead of
    an amount."""

    concept: str | None = None
    amount: float | None = None
    included: bool = False
    included_label: str | None = None


@dataclass(frozen=True)
class Ledger(Component):
    """Folio breakdown with total. ``total`` absent → the client computes the sum of the
    non-included amounts. No actions."""

    currency: str | None = None
    total_label: str | None = None
    lines: tuple[LedgerLine, ...] = ()
    total: float | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "lines", tuple(self.lines))


@dataclass(frozen=True)
class PaymentMethod:
    """One selectable method of a :class:`PaymentPicker`."""

    id: str | None = None
    label: str | None = None


@dataclass(frozen=True)
class PaymentPicker(Component):
    """Payment method segmented buttons + optional context chip + confirm CTA dispatching
    ``action_id`` with the selected method."""

    action_id: str | None = None
    #: Dispatched with ``{"_method": id}`` every time the user picks a method.
    method_action_id: str | None = None
    methods: tuple[PaymentMethod, ...] = ()
    selected: str | None = None
    context_label: str | None = None
    context_value: str | None = None
    confirm_label: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "methods", tuple(self.methods))


@dataclass(frozen=True)
class ProcessItem:
    """One monitored process of a :class:`ProcessMonitor`; ``status``: ok|warning|error."""

    id: str | None = None
    name: str | None = None
    systems: tuple[str, ...] = ()
    ok: int = 0
    warnings: int = 0
    errors: int = 0
    status: str | None = None
    action_label: str | None = None
    action_id: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "systems", tuple(self.systems))


@dataclass(frozen=True)
class ProcessMonitor(Component):
    """Monitored automation processes with health counters and an optional fix action."""

    items: tuple[ProcessItem, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "items", tuple(self.items))


@dataclass(frozen=True)
class MicroFrontend(Component):
    """A remote Mateu UI embedded as an island inside this page: the renderer mounts the remote
    backend's view at ``base_url``/``route`` and it runs its own sync loop — compose UIs owned by
    other services without proxying them. The Python analogue of
    ``io.mateu.uidl.data.MicroFrontend``."""

    base_url: str = ""
    route: str = ""
    #: Extra app state seeded into the island's requests.
    app_state: object | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: Who asks the remote for the first paint: the renderer (``Resolve.CLIENT``, the default — the
    #: wire is exactly as before) or the host while it builds the view (``Resolve.SERVER``: the
    #: base url must be under a registered remote; slow, failing or down → as CLIENT).
    #: EXPERIMENTAL.
    resolve: "Resolve | None" = None
    #: How long the host waits for it when SERVER-resolved; None = the remote's default.
    timeout_ms: int | None = None
    #: The remote view's server-side type, consumed route and load action (None = the defaults).
    server_side_type: str | None = None
    consumed_route: str | None = None
    action_id: str | None = None
    #: Set = EMBEDDED in this page, a block rather than a page of its own: it never names the
    #: window, touches the address bar or the favicon (its requests say so and its server sends
    #: none of those commands) and draws no breadcrumb; NONE also drops its page header, COMPACT
    #: keeps only the header actions, PAGE the header as is. None = a top-level micro frontend.
    #: EXPERIMENTAL; mirrors ``io.mateu.uidl.data.MicroFrontend.chrome``.
    chrome: "EmbeddedChrome | None" = None

    def resolved_by_server(self) -> bool:
        """Whether the host resolves it (``Resolve.SERVER``)."""
        return self.resolve is Resolve.SERVER


class EmbeddedChrome(Enum):
    """How much of its own page chrome an EMBEDDED :class:`MicroFrontend` keeps (any value makes it
    embedded): ``NONE`` — only the content; ``COMPACT`` — the header's actions, no title; ``PAGE`` —
    the header as is, no breadcrumb. EXPERIMENTAL; mirrors ``io.mateu.uidl.data.EmbeddedChrome``."""

    NONE = "NONE"
    COMPACT = "COMPACT"
    PAGE = "PAGE"


class Resolve(Enum):
    """Where a :class:`MicroFrontend` is resolved for its first paint: ``CLIENT`` (the renderer
    asks the remote — the default, and how it always was) or ``SERVER`` (the host asks while it
    builds the view and embeds the answer; a remote that does not answer in time degrades to
    CLIENT). The fragment still belongs to the remote: its actions go there. EXPERIMENTAL; the
    Python analogue of ``io.mateu.uidl.data.Resolve``."""

    CLIENT = "CLIENT"
    SERVER = "SERVER"


@dataclass(frozen=True)
class ContentSlot(Component):
    """A hole for managed content filled by the content service, resolved by the host while it
    builds the view and replaced by its ``fallback`` (nothing when blank) when there is none.
    ``key`` is ``application.screen.name``; ``timeout_ms`` None = the content remote's default;
    ``degrade_to_client`` lets the renderer ask when the content does not arrive in time.
    EXPERIMENTAL; the fluent twin of the ``ContentSlot`` field marker (Java's
    ``io.mateu.uidl.data.ContentSlot``)."""

    key: str = ""
    fallback: str | None = None
    timeout_ms: int | None = None
    description: str | None = None
    degrade_to_client: bool = False
    style: str | None = None
    css_classes: str | None = None


class PopoverTrigger(Enum):
    """What opens a :class:`Popover`: a ``click`` on the wrapped component (the default), or
    ``hover`` — pointing at it, or focusing it from the keyboard — for read-only details. The
    Python analogue of ``io.mateu.uidl.data.PopoverTrigger``."""

    click = "click"
    hover = "hover"


@dataclass(frozen=True)
class Popover(Component):
    """A popover: the ``wrapped`` component, and the ``content`` shown in a small floating panel
    next to it — on click by default, or on hover/focus with ``trigger=PopoverTrigger.hover`` (a
    rate breakdown, a reservation summary). The wire component id is ``id`` when set. The Python
    analogue of ``io.mateu.uidl.data.Popover``."""

    content: Component | None = None
    wrapped: Component | None = None
    trigger: PopoverTrigger = PopoverTrigger.click
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


class DrawerPosition(Enum):
    start = "start"
    end = "end"
    #: Docked at the bottom, full width — the Redwood "Bottom Drawer" template.
    bottom = "bottom"


class DrawerSize(Enum):
    """Standard drawer widths, following the Oracle Redwood sizes (s=464/m=648/l=968/xl=90%). An
    explicit ``width`` overrides the size. The Python analogue of ``io.mateu.uidl.data.DrawerSize``."""

    s = "s"
    m = "m"
    l = "l"
    xl = "xl"


@dataclass(frozen=True)
class Drawer(Component):
    """A panel sliding in from a viewport edge, returned from any action to open its ``content``
    on top of the current page — the side-panel counterpart of :class:`Dialog`. Close it from a
    later action with ``UICommand.close_modal(...)``; ✕/Esc/backdrop dismiss without a result.
    The Python analogue of ``io.mateu.uidl.data.Drawer``."""

    header_title: str | None = None
    subtitle: str | None = None
    header: Component | None = None
    content: Component | None = None
    footer: Component | None = None
    position: DrawerPosition = DrawerPosition.end
    width: str | None = None
    #: Standard size (s/m/l/xl); ``width`` overrides it. The General Drawer size ladder.
    size: DrawerSize | None = None
    #: When true, the header shows a maximize button bumping the drawer a size up.
    maximizable: bool = False
    #: Bottom drawer only: a handle collapses the drawer to its header strip and expands it back.
    collapsible: bool = False
    #: Push (layout) mode: the drawer docks to its edge and pushes the page content aside instead of
    #: overlaying it (implies non-modal). The Python analogue of ``io.mateu.uidl.data.Drawer.layout``.
    layout: bool = False
    #: Previous/next peer-object arrows in the drawer header (the Redwood General Drawer).
    peer_nav: "PeerNav | None" = None
    no_padding: bool = False
    #: No backdrop — the page behind stays interactive.
    modeless: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: BINDS the drawer to the host's state (``"roomRates"``, relative to the level whose action
    #: opened it; dots read as the state's dashes): it edits a copy, its Apply (appended to the
    #: footer) writes it back into the host — dirty until the host's own Save —, its Cancel drops
    #: it. Both are client-side (Java's Drawer.bind).
    bind: str | None = None


@dataclass
class ModelViewComponent(Component):
    """Renders a model view — any form object — INLINE as a component (in a dialog's or drawer's
    content, a panel): its fields drawn as a page of their own, its actions bubbling to the host
    that holds it (unlike :class:`EmbeddedView`, an independent island). The Python analogue of
    ``io.mateu.uidl.data.ModelViewComponent``."""

    model: object


@dataclass
class EmbeddedView(Component):
    """Embeds a routed view (a ``@ui``/``@route`` model view — e.g. a :class:`Wizard`) as an
    INDEPENDENT server-side component: it renders inside the host tree but routes its OWN actions
    back to itself (its step navigation, saves, etc.), unlike ``ModelViewComponent``, which renders
    the view inline and lets its actions bubble to the host.

    This is what makes a wizard-in-a-drawer work (the Redwood "Guided Process Drawer"): return a
    :class:`Drawer` whose ``content`` is ``EmbeddedView(wizard)`` and the wizard advances step by
    step inside the drawer. The Python analogue of ``io.mateu.uidl.data.EmbeddedView``."""

    view: object


@dataclass(frozen=True)
class Dialog(Component):
    """A modal window, returned from any action to open its ``content`` on top of the current
    page. The Python analogue of ``io.mateu.uidl.data.Dialog``."""

    header_title: str | None = None
    header: Component | None = None
    content: Component | None = None
    footer: Component | None = None
    width: str | None = None
    height: str | None = None
    no_padding: bool = False
    modeless: bool = False
    close_button_on_header: bool = True
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: The user can move it by its header / resize it from its edges (Java's Dialog.draggable /
    #: resizable).
    draggable: bool = False
    resizable: bool = False
    #: Where it opens (CSS lengths from the viewport's top / left edge); None = centred.
    top: str | None = None
    left: str | None = None
    #: BINDS the dialog to the host's state (``"roomRates"``, relative to the level whose action
    #: opened it; dots read as the state's dashes): it edits a copy, its Apply (appended to the
    #: footer) writes it back into the host — dirty until the host's own Save —, its Cancel drops
    #: it. Both are client-side (Java's Dialog.bind).
    bind: str | None = None


@dataclass(frozen=True)
class PageFab:
    """A floating action button declared as DATA — what a YAML page's ``fabs:`` entry becomes
    (``@fab`` is its code twin on reflected pages). Sorted by ``order``; ``button_style`` None =
    primary. (Mirrors io.mateu.uidl.data.PageFab.)"""

    icon: str | None = None
    label: str | None = None
    action_id: str = ""
    order: int = 0
    button_style: str | None = None


@dataclass(frozen=True)
class Form(Component):
    """A page whose header is declared as data — the fluent twin of a YAML ``type: Form`` node:
    title/subtitle plus the page-header elements a reflected page gets from its decorators
    (overline, title placeholder, timestamp, badges, KPIs, peer navigation, record switcher,
    banners, FABs). Header values may hold ``${state.x}``/``${data.x}``; the renderer interpolates
    them. Maps to the "Form" wire metadata. (Mirrors io.mateu.uidl.fluent.Form.)

    ``badges`` are :class:`ChipItem`, ``kpis`` :class:`Fact`, ``peer_nav`` a ``PeerNav``,
    ``record_switcher`` a ``RecordSwitcher``, ``banners`` ``PageBanner`` and ``fabs``
    :class:`PageFab`."""

    title: str | None = None
    subtitle: str | None = None
    no_header: bool = False
    content: tuple = ()
    toolbar: tuple = ()
    buttons: tuple = ()
    overline: str | None = None
    title_placeholder: str | None = None
    timestamp: str | None = None
    badges: tuple = ()
    kpis: tuple = ()
    peer_nav: Any = None
    record_switcher: Any = None
    banners: tuple = ()
    fabs: tuple = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    #: The page template the form fills (a ``mateu_ui.uidl.page_templates`` ``FormTemplate``):
    #: its slots are laid out around the content; None = a free page, its content as written.
    template: Any = None
    #: The page header's avatar (an ``Avatar`` component), drawn 4rem square.
    avatar: Any = None
    #: Components between the toolbar and the content / between the content and the buttons.
    header: tuple = ()
    footer: tuple = ()

    def __post_init__(self):
        for name in ("content", "toolbar", "buttons", "badges", "kpis", "banners", "fabs", "header", "footer"):
            object.__setattr__(self, name, tuple(getattr(self, name) or ()))



# ── Generic building blocks ported from Java (M-A5) ───────────────────────────


@dataclass(frozen=True)
class Element(Component):
    """An arbitrary HTML element or web component: its tag ``name``, its ``attributes``, DOM
    event -> action id bindings in ``on`` and its text ``content`` (rendered as HTML when
    ``html``). The wire id is the ``id`` attribute when present, else a stable hash of the
    definition, so two elements on one page never share a container. The Python analogue of
    ``io.mateu.uidl.data.Element``."""

    name: str = "div"
    attributes: dict[str, str] | None = None
    on: dict[str, str] | None = None
    content: str | None = None
    html: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Tooltip(Component):
    """A hover/focus tooltip ``text`` over a ``wrapped`` component. The Python analogue of
    ``io.mateu.uidl.data.Tooltip`` (the top-level ``mateu_ui.uidl.Tooltip`` is the listing-cell
    tooltip marker, a different thing)."""

    text: str = ""
    wrapped: Component | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class ConfirmDialog(Component):
    """A confirmation dialog: ``header`` over optional ``content``, a confirm button
    (``confirm_text``, default "OK") running ``confirm_action_id`` and, when enabled,
    reject/cancel buttons running their own actions; shown while ``opened_condition`` (a client
    expression, default "true") holds. The Python analogue of ``io.mateu.uidl.data.ConfirmDialog``."""

    header: str | None = None
    content: Component | None = None
    can_cancel: bool = False
    can_reject: bool = False
    reject_text: str | None = None
    confirm_text: str | None = None
    opened_condition: str | None = None
    confirm_action_id: str | None = None
    reject_action_id: str | None = None
    cancel_action_id: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Details(Component):
    """A disclosure: the ``summary`` always visible, the ``content`` shown when expanded
    (initially when ``opened``). The Python analogue of ``io.mateu.uidl.data.Details``."""

    summary: Component | None = None
    content: Component | None = None
    opened: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


class Orientation(Enum):
    horizontal = "horizontal"
    vertical = "vertical"


class SplitLayoutVariant(Enum):
    small = "small"
    minimal = "minimal"


@dataclass(frozen=True)
class SplitLayout(Component):
    """Two panes with a draggable splitter: ``master`` and ``detail`` (they travel as the
    component's two children). The Python analogue of ``io.mateu.uidl.data.SplitLayout``.

    ``master_width`` is the width the master starts with (``"18rem"``). ``master_label`` says what
    the master is ("Conversations"): with it, where there is no room for both, the master folds
    behind a button with that name and opens over the page."""

    master: Component | None = None
    detail: Component | None = None
    orientation: Orientation | None = None
    variant: SplitLayoutVariant | None = None
    full_width: bool = False
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None
    master_width: str | None = None
    master_label: str | None = None


@dataclass(frozen=True)
class AccordionPanel(Component):
    """One panel of an :class:`AccordionLayout`: a ``label`` header over its ``content``;
    ``active`` opens it on first render. The Python analogue of ``io.mateu.uidl.data.AccordionPanel``."""

    label: str = ""
    content: Component | None = None
    active: bool = False
    disabled: bool = False
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class AccordionLayout(Component):
    """Collapsible panels, one open at a time (``variant``: filled | small | reverse). The Python
    analogue of ``io.mateu.uidl.data.AccordionLayout``."""

    panels: tuple[AccordionPanel, ...] = ()
    variant: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "panels", tuple(self.panels or ()))


@dataclass(frozen=True)
class FormSection(Component):
    """A titled section of a form holding components. The Python analogue of
    ``io.mateu.uidl.data.FormSection``."""

    title: str = ""
    content: tuple[Component, ...] = ()
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "content", tuple(self.content or ()))


@dataclass(frozen=True)
class Div(Component):
    """A generic block holding a text (``content``) or ``children``. The Python analogue of
    ``io.mateu.uidl.data.Div``."""

    content: str | None = None
    children: tuple[Component, ...] = ()
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "children", tuple(self.children or ()))


@dataclass(frozen=True)
class Breadcrumb:
    """One link of a :class:`Breadcrumbs` trail."""

    text: str = ""
    link: str = ""


@dataclass(frozen=True)
class Breadcrumbs(Component):
    """A breadcrumb trail: the ``breadcrumbs`` links, then ``current_item_text`` as plain text.
    The Python analogue of ``io.mateu.uidl.data.Breadcrumbs``."""

    current_item_text: str = ""
    breadcrumbs: tuple[Breadcrumb, ...] = ()
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

    def __post_init__(self):
        object.__setattr__(self, "breadcrumbs", tuple(self.breadcrumbs))


@dataclass(frozen=True)
class Icon(Component):
    """An icon by name (e.g. ``"vaadin:plus"``). The Python analogue of
    ``io.mateu.uidl.data.Icon``."""

    icon: str = ""
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None


@dataclass(frozen=True)
class Notification(Component):
    """An inline notification: a ``title`` and a ``text`` — a component in the tree, not a toast
    (a toast is a ``Message``). The Python analogue of ``io.mateu.uidl.data.Notification``."""

    text: str = ""
    title: str | None = None
    id: str | None = None
    style: str | None = None
    css_classes: str | None = None

__all__ = [
    "Form",
    "PageFab",
    "ComponentRef",
    "Component",
    "MetricTrend",
    "SkeletonVariant",
    "DrawerPosition",
    "Drawer",
    "EmbeddedView",
    "ModelViewComponent",
    "Dialog",
    "MicroFrontend",
    "Resolve",
    "EmbeddedChrome",
    "ContentSlot",
    "Text",
    "Button",
    "ActionSection",
    "MetricCard",
    "Scoreboard",
    "DashboardPanel",
    "DashboardLayout",
    "FoldoutPanel",
    "FoldoutLayout",
    "FoldoutNavigation",
    "HeroSection",
    "EmptyState",
    "Skeleton",
    "GanttTask",
    "Gantt",
    "PlanningResource",
    "PlanningBlock",
    "PlanningBoard",
    "KanbanCard",
    "KanbanColumn",
    "Kanban",
    "TimelineItem",
    "Timeline",
    "ProgressStep",
    "ProgressSteps",
    "Stat",
    "CalendarEvent",
    "CalendarView",
    "CalendarDay",
    "Calendar",
    "PricingPlan",
    "PricingTable",
    "OrgNode",
    "OrgChartDisplay",
    "OrgChart",
    "HeatCell",
    "Heatmap",
    "FunnelStage",
    "Funnel",
    "TrendChart",
    "Feature",
    "FeatureGrid",
    "Testimonial",
    "Testimonials",
    "FaqItem",
    "Faq",
    "CalloutCard",
    "Comment",
    "CommentThread",
    "FileItem",
    "FileList",
    "ChecklistItem",
    "Checklist",
    "ComparisonCard",
    "ChipItem",
    "Fact",
    "EntityHeader",
    "Meter",
    "TaskProgress",
    "StatusItem",
    "StatusList",
    "ActionPanelItem",
    "ActionPanelCategory",
    "ActionPanel",
    "MergeRecord",
    "MergeField",
    "RecordMerge",
    "MatrixSelectionMode",
    "MatrixEditMode",
    "MatrixLegendKind",
    "MatrixEditor",
    "MatrixToneRule",
    "MatrixLegendItem",
    "MatrixSelectionAction",
    "MatrixLayer",
    "MatrixWindow",
    "ConfirmationTexts",
    "MatrixColumn",
    "MatrixCell",
    "MatrixRow",
    "MatrixSection",
    "MatrixGrid",
    "MatrixSelection",
    "MatrixEdits",
    "MapMarker",
    "Map",
    "DropZone",
    "QueueItem",
    "QueueGroup",
    "TaskQueue",
    "ResourceItem",
    "ResourceGrid",
    "OfferCard",
    "AddOn",
    "AddOnPicker",
    "LedgerLine",
    "Ledger",
    "PaymentMethod",
    "PaymentPicker",
    "ProcessItem",
    "ProcessMonitor",
    "Element",
    "Tooltip",
    "ConfirmDialog",
    "Details",
    "Orientation",
    "SplitLayoutVariant",
    "SplitLayout",
    "Breadcrumb",
    "AccordionLayout",
    "AccordionPanel",
    "Div",
    "FieldButton",
    "FieldLink",
    "FormSection",
    "OptionItem",
    "Breadcrumbs",
    "Icon",
    "Notification",
    # public and documented, but missing from __all__ until 3.0-beta.6 — so the API freeze did
    # not pin them (test_api_freeze.test_every_public_component_is_in_all now guards it)
    "Anchor",
    "Avatar",
    "AvatarGroup",
    "Badge",
    "Bpmn",
    "BulletedList",
    "Card",
    "Chart",
    "ChartData",
    "ChartDataset",
    "CustomComponent",
    "DrawerSize",
    "FormField",
    "GridTrack",
    "HorizontalLayout",
    "FormLayout",
    "Image",
    "ListingColumn",
    "ListingComponent",
    "Code",
    "CodeNote",
    "Markdown",
    "Notice",
    "Popover",
    "PopoverTrigger",
    "ProgressBar",
    "ResponsiveGrid",
    "Separator",
    "Slotted",
    "Tab",
    "TabLayout",
    "VerticalLayout",
]

# The last components that were Java-only (3.0): defined in their own module, part of this one.
from .more_components import *  # noqa: E402,F401,F403
from .more_components import __all__ as _more_components_all  # noqa: E402

__all__ += _more_components_all
