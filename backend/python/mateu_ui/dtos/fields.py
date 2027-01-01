"""Form fields, options sources, nav links and the crud listing (Java's FormFieldDto / RestDataSourceDto / CrudlDto)."""

from __future__ import annotations

from typing import (
    Any,
    Literal,
    TYPE_CHECKING,
)

from pydantic import Field, field_serializer, model_serializer

from pydantic.alias_generators import to_camel

from .base import Wire

if TYPE_CHECKING:
    from .components import Component
    from .records import (
        Button,
        GridColumn,
        Option,
        ToneRule,
    )


class FormFieldMetadata(Wire):
    type: Literal["FormField"] = "FormField"
    field_id: str
    data_type: str
    label: str
    stereotype: str = "regular"
    tree_leaves_only: bool = False
    #: A combobox whose options are suggestions (``AllowCustomValue()``).
    allow_custom_value: bool = False
    #: A list field whose rows are all there are / stay (``NotCreatable()`` / ``NotDeletable()``).
    rows_not_creatable: bool = False
    rows_not_deletable: bool = False
    required: bool = False
    read_only: bool = False
    colspan: int = 1
    #: Number of columns the option list lays out in (Java's FormFieldDto.optionsColumns, always 1
    #: here); emitted so the normalised wire matches the reference.
    options_columns: int = 1
    #: Slider stereotype upper bound (Java's FormFieldDto.sliderMax, default 100).
    slider_max: int = 100
    #: Whether an integer field shows the +/- step buttons (Java's FormFieldDto.stepButtonsVisible).
    step_buttons_visible: bool = False
    #: Slider stereotype lower bound (Java's FormFieldDto.sliderMin, ``SliderMin()``; default 0).
    slider_min: int = 0
    #: The field's help text (``Help()``; Java's FormFieldDto.description from ``@Help``): shown
    #: with the control and read as its accessible description.
    description: str | None = None
    #: Hint shown inside the empty control (a fluent FormField's ``placeholder``, as in Java).
    placeholder: str | None = None
    #: The HTML autocomplete token naming the input's purpose (WCAG 1.3.5; Java's
    #: FormFieldDto.autocomplete): the declared one, else "email" for an editable email field.
    autocomplete: str | None = None
    #: The control takes the focus when rendered (Java's FormFieldDto.autofocus).
    autofocus: bool = False
    #: The increment of a number / slider control; 0 = the control's own (FormFieldDto.step).
    step: float = 0
    #: A per-field initial value. Reflected forms do NOT set this (their values ride in the
    #: component initialData / fragment state, Java parity); only a fluent FormField may carry one.
    initial_value: Any | None = None
    options: list["Option"] = Field(default_factory=list)
    multiline: bool = False
    #: Property-list sections (Section(property_list=True)): render as a read-only row with the
    #: label aligned left and the plain-text value aligned right, divider between rows.
    property_row: bool = False
    #: Navigation link rendered as an icon at the right side of this field; None = no link.
    link: "NavLinkRecord | None" = None
    #: Where a lookup (remote combo) field searches its options: the renderer fires ``action``
    #: with {searchText, page, size} and expects a page of options back. None on other fields.
    remote_coordinates: "RemoteCoordinates | None" = None
    #: Options fetched CLIENT-SIDE from an arbitrary (non-Mateu) REST endpoint (``RestOptions()``):
    #: the renderer calls the URL directly and maps the JSON into the select's options. None on
    #: fields without an external source.
    options_source: "RestDataSource | None" = None
    #: Grid (list-of-rows) fields: one GridColumn per row-type field. None on non-grid fields.
    columns: "list[GridColumn | Any] | None" = None
    #: Grid fields: the row-identity path ("_rowNumber" — rows are identified by position).
    item_id_path: str | None = None
    #: Grid fields: action dispatched when the user selects (clicks) a row, carrying the row as
    #: the _clickedRow parameter (OnRowSelected()).
    on_item_selection_action_id: str | None = None
    #: Grid fields: keyboard base combo for selecting a row by position.
    row_selection_shortcut: str | None = None
    #: Generic field attributes (mirrors ``FormFieldDto.attributes``, a list of key/value
    #: pairs) — e.g. the ``FileUpload`` accept filter travels as {"key": "accept", "value": ".csv"}.
    attributes: list["PairRecord"] = Field(default_factory=list)
    #: The field's own CSS (a grid field defaults to "min-width: 10rem; width: 100%;").
    style: str | None = None
    #: Grid fields: cells edit in place (InlineEditing()).
    inline_editing: bool = False
    #: Grid fields: where the row editor opens (right|left|top|bottom|modal…; mirrors
    #: FormFieldDto.formPosition), its CSS/theme and its column count.
    form_position: str | None = None
    form_style: str | None = None
    form_theme: str | None = None
    form_columns: int = 0
    #: Grid fields: the min height the grid keeps while the row editor is shown.
    min_height_when_detail_visible: str | None = None
    #: Grid fields: the row field shown as an expandable detail, and whether a button opens it.
    detail_path: str | None = None
    use_button_for_detail: bool = False
    #: The field's CSS classes (mirrors FormFieldDto.cssClasses).
    css_classes: str | None = None
    #: A listing filter the smart search bar shows first (MainFilter(); FormFieldDto.mainFilter).
    main_filter: bool = False
    #: A quick filter that turns into a chip once a search applied it
    #: (MainFilter(folds_to_chip=True); FormFieldDto.foldsToChip). Experimental.
    folds_to_chip: bool = False
    #: The field's own buttons (``FieldAction()``; Java's FormFieldDto.fieldActions), drawn with
    #: it; None when it has none. Experimental.
    field_actions: "list[FieldActionRecord] | None" = None
    #: A dense header's cell (``Section(dense=True)``; Java's FormFieldDto.propertyCell):
    #: read-only, the label above the plain-text value. Experimental.
    property_cell: bool = False
    #: A grid field's BULK BAR (``@button(for_grid=...)``; Java's FormFieldDto.bulkActions): the
    #: actions on its selected rows, drawn above the grid while rows are selected; None when it
    #: has none. Experimental.
    bulk_actions: "list[Button] | None" = None
    #: A STATUS field's tones: value → success | warning | danger | info | neutral, what its badge
    #: is painted in (a read-only ``Status()`` field; Java's FormFieldDto.tones); None when it
    #: declares none. Experimental.
    tones: "dict[str, str] | None" = None

    @model_serializer(mode="wrap")
    def _omit_unset_flags(self, handler):
        """The opt-in flags are on the wire only when set (Java's NON_DEFAULT)."""
        data = handler(self)
        for name in ("allow_custom_value", "rows_not_creatable", "rows_not_deletable"):
            if not getattr(self, name):
                data.pop(name, None)
                data.pop(to_camel(name), None)
        return data


class FieldActionRecord(Wire):
    """A button of a form field (mirrors ``io.mateu.dtos.FieldActionDto``; "Record" suffix to
    avoid clashing with ``mateu_ui.uidl.FieldAction``): the action it dispatches
    (``fieldaction-<field>-<method>``), its label and optional icon."""

    action_id: str
    label: str
    icon: str | None = None


class PairRecord(Wire):
    """A generic key/value pair (mirrors ``io.mateu.dtos.PairDto``)."""

    key: str
    value: Any | None = None


class RemoteCoordinates(Wire):
    """Coordinates of a remote data source (mirrors ``io.mateu.dtos.RemoteCoordinatesDto``);
    only ``action`` is set for same-backend lookups."""

    action: str
    base_url: str | None = None
    route: str | None = None
    params: dict[str, Any] | None = None


class RestDataSource(Wire):
    """Descriptor for consuming an arbitrary (non-Mateu) REST endpoint CLIENT-SIDE (mirrors
    ``io.mateu.dtos.RestDataSourceDto``): the renderer fetches ``url`` directly, navigates
    ``items_path`` to the response array and maps each item via ``value_path``/``label_path``.
    ``url``/``headers``/``body`` support ``${state.x}`` interpolation.

    A descriptor points at an endpoint in one of two ways, and they are alternatives: **by
    reference** — ``ref`` names an entry of ``sources.yaml`` (the ``data: countries`` shorthand),
    so the URL is declared once and re-pointable — or **inline** with ``url`` + mapping paths."""

    #: The name of a catalogue entry (sources.yaml) to take the endpoint from; blank means this
    #: descriptor is inline (mirrors RestDataSourceDto.ref). The paths declared HERE still win.
    ref: str | None = None
    url: str | None = None
    method: str | None = None
    headers: dict[str, str] | None = None
    body: str | None = None
    items_path: str | None = None
    value_path: str | None = None
    label_path: str | None = None
    #: fetch through the Mateu server (no CORS, ${secret.X} injected server-side); default False
    proxy: bool = False
    #: SAMPLE data: the response the endpoint would return, answered instead of calling it — only
    #: in sample mode, and only then on the wire (mirrors RestDataSourceDto.sample).
    sample: Any | None = None

    @field_serializer("headers", "body")
    def _kept_on_the_server_when_proxied(self, value):
        # a proxied source is called BY THE SERVER from its own table: its request headers and body
        # template (where an API key gets written) never travel to the browser (mirrors Java's
        # RestDataSource.forTheClient)
        return None if self.proxy else value


class RestSourceEntryRecord(Wire):
    """One named entry of the REST source catalogue on the wire (mirrors
    ``io.mateu.dtos.RestSourceEntryDto``); ``provenance`` is the EFFECTIVE one (never "auto")."""

    name: str
    source: RestDataSource
    fields: dict[str, str] = Field(default_factory=dict)
    total_path: str | None = None
    provenance: str | None = None
    description: str | None = None
    #: The entry's sample response (inline ``sample:`` or a ``sampleFile:`` read at load) — on the
    #: wire only in sample mode (mirrors RestSourceEntryDto.sample).
    sample: Any | None = None


class NavLinkRecord(Wire):
    """Navigation link on a form field (mirrors ``io.mateu.dtos.NavLinkDto``; "Record" suffix to
    avoid clashing with ``mateu_ui.uidl.NavLink``, like ``GanttTaskRecord``). ``href``/``title``
    travel as raw ``${...}`` templates — the renderer interpolates them against the live state."""

    href: str
    icon: str | None = None
    title: str | None = None
    target: str | None = None


class CrudMetadata(Wire):
    type: Literal["Crud"] = "Crud"
    title: str | None = None
    columns: list["GridColumn"] = Field(default_factory=list)
    toolbar: list["Button"] = Field(default_factory=list)
    subtitle: str | None = None
    searchable: bool = True
    can_edit: bool = False
    detail_path: str | None = None
    crudl_type: str = "table"
    #: The renderer's grid layout: auto (renderer decides) | table | list | cards | masterDetail
    #: | tree (hierarchical rows carrying a self-referential children list — never auto-selected).
    grid_layout: str = "auto"
    #: The layouts the USER may switch the results between (table | list | cards | masterDetail),
    #: grid_layout being the default; None (omitted) = no view switcher (CrudlDto.gridLayouts).
    grid_layouts: list[str] | None = None
    #: Rows per page. LOAD-BEARING: the renderer does not default it — without it the Vaadin grid
    #: painted every row EMPTY (the right count, no cells) and no pager. Java's CrudlDto always
    #: sends it (10 unless the listing says otherwise).
    page_size: int = 10
    #: The search runs on Enter (and debounced while typing) — Java's default.
    search_on_enter: bool = True
    #: The search box takes the focus on opening — Java's default.
    auto_focus_on_search_text: bool = True
    #: How the filters lay out: auto (the smart search bar) — Java's default.
    filters_layout: str = "auto"
    #: Dense rows (@compact on the crud/listing): Vaadin's compact grid theme, Redwood's
    #: display="grid" (mirrors CrudlDto.compact).
    compact: bool = False
    # the smart search bar's filters, one FormField per filterable entity field (enums as
    # multi-selects, temporals as date ranges, RangeFilter numerics as min-max)
    filters: list["FormFieldMetadata"] = Field(default_factory=list)
    #: The GroupBy() column of the row class (camelCase field id): the listing groups its rows
    #: by it — implicit primary sort + a group subtotal row whenever the value changes. None
    #: when the row class declares no GroupBy() column (mirrors CrudlDto.groupBy).
    group_by: str | None = None
    #: How the groups show: "span" (GroupBy(display=SPAN)) or None = heading rows (mirrors
    #: CrudlDto.groupDisplay, since 3.0.23).
    group_display: str | None = None
    #: The parent's columns of a span grouping (always set with "span"; the group column alone
    #: when none are declared) — mirrors CrudlDto.groupColumns.
    group_columns: list[str] | None = None
    #: The row tone rules (@tone_when on the row class); None when none (CrudlDto.rowToneWhen).
    row_tone_when: list["ToneRule"] | None = None
    #: Where the summary band is drawn: "bottom" or None = top (CrudlDto.summaryPosition).
    summary_position: str | None = None
    #: @group_action buttons rendered on every group header row; each dispatches
    #: action-on-row-<actionId> with the group value in _groupValue (mirrors CrudlDto.groupActions).
    group_actions: list["Button"] = Field(default_factory=list)
    #: Row selection checkboxes on (a Deletable listing / a full crud); mirrors
    #: CrudlDto.rowsSelectionEnabled.
    rows_selection_enabled: bool = False
    #: The toolbar actions needing a selection are drawn in a bulk bar shown while rows are
    #: selected (``Listing.bulk_bar()``; mirrors CrudlDto.bulkBar). Experimental.
    bulk_bar: bool = False
    #: What an empty result shows (mirrors CrudlDto.emptyStateMessage).
    empty_state_message: str | None = None
    #: Rows fetched CLIENT-SIDE from an arbitrary (non-Mateu) REST endpoint (@rest_listing): the
    #: renderer maps each JSON item into a row keyed by column id instead of dispatching the server
    #: search. None on server-backed listings (mirrors CrudlDto.rowsSource).
    rows_source: "RestDataSource | None" = None
    #: Rows can be dragged onto a DropZone accepting this type (@drag_rows); None = not draggable
    #: (mirrors CrudlDto.dragType).
    drag_type: str | None = None
    #: The RowStatus() field of the row class (camelCase field id): its value (success | warning
    #: | danger | info | neutral) tones the whole row. None = no row tones (mirrors
    #: CrudlDto.rowStatusField).
    row_status_field: str | None = None
    #: Shown in place of the results until the first search has run (the Redwood
    #: smart-filter-search ``dashboard`` slot); None = none (mirrors CrudlDto.preSearch).
    pre_search: "list[Component] | None" = None
    #: Grid presentation (mirror CrudlDto's members of the same names): zebra rows, vertical
    #: column lines, cells that wrap instead of truncating, no outer / row borders, every row
    #: shown (no inner scroll), headers the user can drag to reorder.
    row_stripes: bool = False
    column_borders: bool = False
    wrap_cell_content: bool = False
    no_border: bool = False
    no_row_border: bool = False
    all_rows_visible: bool = False
    column_reordering_allowed: bool = False
    #: The grid's own CSS (mirrors CrudlDto.gridStyle).
    grid_style: str | None = None
    #: The route a row opens, with ``${row.x}`` templates (``people/${row.id}``) — a listing
    #: without a view model's way into a record (mirrors CrudlDto.rowRoute).
    row_route: str | None = None
    #: The fluent listing's grid options (mirror CrudlDto's members of the same names): the grid's
    #: height in rows and its first page, the components above / below the rows, a button opening
    #: the row detail, lazy column rendering, the cells' background and padding, infinite scrolling,
    #: lazy loading, several rows selectable with an action on every change, a fixed content height.
    size: int = 0
    initial_page: int = 0
    header: "list[Component] | None" = None
    footer: "list[Component] | None" = None
    use_button_for_detail: bool = False
    lazy_column_rendering: bool = False
    vaadin_grid_cell_background: str | None = None
    vaadin_grid_cell_padding: str | None = None
    infinite_scrolling: bool = False
    lazy_loading: bool = False
    multiple_row_selection_enabled: bool = False
    on_row_selection_changed_action_id: str | None = None
    content_height: str | None = None


class ComponentEntryRecord(Wire):
    """One business component on the wire (mirrors ``io.mateu.dtos.ComponentEntryDto``): its name
    and its RESOLVED composition, so a reference resolves with no backend."""

    name: str
    component: "Component | None" = None
