"""CRUD listings, capability listings, filters and the entity form (Java's ListRouteResolver / PageListingBuilder / CrudFormComponentBuilder)."""

from __future__ import annotations

from ...uidl.row_actions import ColumnAction, ColumnActionGroup
from .. import action_enablement, held_values

import logging
from typing import Any

from datetime import (
    date,
    datetime,
    time,
)
from decimal import Decimal

from .. import routed_tabs, subresources
from mateu_ui.dtos import (
    Action,
    Button,
    CrudMetadata,
    FormFieldMetadata,
    GridColumn,
    GridColumnMeta,
    HeroSectionMetadata,
    Option,
    PageMetadata,
    RuleRecord,
    ServerSideComponent,
    TextMetadata,
    Trigger,
    VerticalLayoutMetadata,
)
from mateu_ui.uidl.markers import ColumnWidth, Frozen, FrozenEdge, GroupDisplay, IconFor, Line, Priority, Style, ToneWhen
from mateu_ui.dtos.records import IconSpec, ToneRule
from mateu_ui.uidl.markers import Status as StatusMarker
from mateu_ui.uidl.page_size import PageSizeSupplier, declared_page_size
from mateu_ui.uidl import (
    Auditable,
    Restorable,
    Aggregate,
    HiddenInList,
    MainFilter,
    ComponentTreeSupplier,
    Creatable,
    DateRange,
    Deletable,
    DetailContentSupplier,
    Disabled,
    DisabledSupplier,
    Editable,
    GroupBy,
    HeroSearch,
    HeroSearchListing,
    Hidden,
    Label,
    Lookup,
    Money,
    Navigable,
    NumberRange,
    PrimaryColumn,
    RangeFilter,
    RowStatus,
    RuleSupplier,
    Searchable,
    Selector,
    SmartSearchPage,
    Tooltip,
)

from ..naming import (
    camel_case,
    humanize,
)
from ..page_type_inference import page_type_of
from mateu_ui.uidl.field_types import FieldType
from mateu_ui.uidl.suppliers import SubtitleSupplier, TitleSupplier
from ..reflection import (
    class_flag,
    methods_with,
    view_fields,
)
from ..registry import type_name
from .. import action_guard, row_buttons
from mateu_ui.uidl.suppliers import ToolbarSupplier
from mateu_ui.dtos import CustomTrigger
from mateu_ui.uidl import HeaderBadge
from ..validation import client_validations
from mateu_ui.uidl.export import ExportColumn

from ..export import FORMATS, CallersColumn
from ..titles import record_title, titled_by_data
from . import grid_layouts
from ._base import MixinBase
from .crud_modes import crud_form_mode, editable_in_a_row
from ._common import (
    COMPACT_STYLE,
    _id,
    _log,
    enum_label,
    value_labels_of,
    enum_set_element_type,
    is_enum,
    listing_types,
    asks_what_it_writes,
    with_action_options,
)


#: The listing box (Java's PageListingBuilder.LISTING_BOX_STYLE): it never pushes a phone-width
#: page sideways, and it is a block so it takes the width it is given.
LISTING_BOX_STYLE = "min-width: min(30rem, 100%); display: block;"
#: The frame around a crud listing (Java: the crud mediator's content and its page).
FULL_WIDTH = "width: 100%;"
from .. import searchable_selection, uploaded_import



def without_technical_id(fields: list, rows_clickable: bool) -> list:
    """W-V-TABLE-ID: a listing whose rows open by click leaves its TECHNICAL id out of the
    columns — the row is the link now, and a generated id tells the user nothing. The id is the
    field named ``id``, whatever its type; a ``Label(...)`` on it keeps it (a business code the
    developer named), and the only column always stays. The row data keeps the id. Same rule as
    Java's ``TechnicalIdColumn`` and .NET's ``WithoutTechnicalId``."""
    if not rows_clickable or len(fields) < 2:
        return fields
    return [f for f in fields if not (f.name == "id" and not f.has(Label))]

def frozen_at_their_edges(fields: list) -> list:
    """Each ``Frozen()`` column moved to its edge (Java's ListingColumnBuilder.frozenAtTheirEdges):
    the start-frozen columns first, then the rest, then the end-frozen ones — each group in
    declaration order. A grid only freezes from its edges: a frozen column left in the middle of
    the row would overlap its neighbours."""
    def edge(f):
        marker = f.marker(Frozen)
        return None if marker is None else FrozenEdge(marker.value)
    if all(edge(f) is None for f in fields):
        return fields
    return (
        [f for f in fields if edge(f) is FrozenEdge.START]
        + [f for f in fields if edge(f) is None]
        + [f for f in fields if edge(f) is FrozenEdge.END]
    )


class CrudMapperMixin(MixinBase):
    # ── CRUD ───────────────────────────────────────────────────────────────────
    def _exportable(self, cls, instance, action_id: str) -> bool:
        """Whether a crud offers ``action_id`` (export-csv|export-excel|export-pdf): it opted in
        AND an exporter writes the format (Mateu ships no Excel / PDF engine; Java shows the button
        only when a ListingExporter bean exists)."""
        fmt = FORMATS.get(action_id)
        return fmt is not None and self._opted_into_export(cls, instance, action_id) and self.exporters.offers(fmt[1])

    @staticmethod
    def _opted_into_export(cls, instance, action_id: str) -> bool:
        """Whether the crud's ``<format>_exportable()`` hook says yes to ``action_id``."""
        fmt = FORMATS.get(action_id)
        if fmt is None:
            return False
        hook_name, _ = fmt
        hook = getattr(instance if instance is not None else cls, hook_name, None)
        if hook is None:
            return False
        try:
            wanted = bool(hook() if instance is not None else hook(cls()))
        except Exception as e:  # noqa: BLE001 - logged, not fatal
            _log.warning("A crud that cannot be built offers no %s (%s)", action_id, e)
            return False
        return wanted

    def group_action_buttons(self, cls) -> list[Button]:
        """The ``@group_action`` methods as group-header buttons (Java's PageListingBuilder)."""
        return [
            Button(label=self.T(getattr(fn, "__mateu_group_action__")), action_id=camel_case(name))
            for name, fn in methods_with(cls, "__mateu_group_action__")
        ]

    def export_action_ids(self, cls, instance=None) -> list[str]:
        """The export actions a crud offers, in Java's toolbar order (CSV, Excel, PDF)."""
        return [aid for aid in FORMATS if self._exportable(cls, instance, aid)]

    def map_crud(self, cls, element, route: str, instance=None) -> ServerSideComponent:
        title = getattr(cls, "__mateu_title__", humanize(cls.__name__))
        # HeroSearch: a centered hero header over the listing, results as cards, no auto-search.
        hero = instance if isinstance(instance, HeroSearch) else (
            cls() if isinstance(cls, type) and issubclass(cls, HeroSearch) else None
        )
        # Class-level @inline_editing: every data column is edited in place, except the ones an
        # edit never takes from the client (editable_in_a_row); each committed cell dispatches the
        # crud's update-row action (Java parity).
        inline = getattr(cls, "__mateu_inline_editing__", False)
        # can_view() False: the rows open nothing, unless the crud edits them in a drawer
        opens_records = _capable(instance or cls(), "can_view") or bool(getattr(cls, "__mateu_edit_in_drawer__", False))
        columns: list[GridColumn] = []
        # the rows open by click: the technical id is not a column (W-V-TABLE-ID); HiddenInList(): the
        # entity field has no listing column (Java's ListingColumnBuilder)
        for f in frozen_at_their_edges(without_technical_id(
            [f for f in view_fields(element) if self.visible(f) and not f.has(HiddenInList)], True
        )):
            editable = inline and editable_in_a_row(f)
            columns.append(GridColumn(id=camel_case(f.name), metadata=listing_column(column_options(self.typed_column(GridColumnMeta(
                id=camel_case(f.name),
                label=(f.marker(Label).value if f.has(Label) else humanize(f.name)),
                editable=editable,
                editor_type=self.editor_type_of(f) if editable else None,
                editor_options=(
                    [Option(value=m.name, label=self.T(enum_label(m))) for m in f.type]
                    if editable and is_enum(f.type) else None
                ),
                data_type=listing_data_type(f.type),
                aggregate=self.aggregate_of(f),
                stereotype=self.column_stereotype_of(f),
                caption_path=self.caption_path_of(f),
                leading_path=self.leading_path_of(f),
                tooltip_path=self.tooltip_path_of(f),
                value_labels=value_labels_of(f.type, self.T),
                # the first column opens the record (Java: ListRouteResolver.withViewOnFirstColumn)
                action_id="view" if not columns and opens_records else None,
            ), f), f), f.type, grouped=self.group_by_of(element) is not None)))
        # Crud.display() (CrudDisplay): New / Delete on | off | disabled — a disabled affordance
        # travels as a disabled button, an off one does not travel (Java's ListRouteResolver).
        display = self._crud_display(cls, instance)
        toolbar = []
        if display.create.shown():
            toolbar.append(Button(label="New", action_id="new", disabled=not display.create.enabled()))
        if display.delete.shown():
            toolbar.append(
                Button(label="Delete", action_id="delete", color="error",
                       disabled=not display.delete.enabled())
            )
        # Export the listing (Crud.csv/excel/pdf_exportable): the whole filtered set as a file
        # download (mirrors Java's ListRouteResolver export buttons).
        exports = self.export_action_ids(cls, instance)
        for i, aid in enumerate(exports):
            toolbar.insert(i, Button(label=FORMATS[aid][1].button_label, action_id=aid))
        # Auditable: History, ahead of the exports (Java's ListRouteResolver; Crud.history_label)
        if issubclass(cls, Auditable):
            toolbar.insert(0, Button(label=history_label(cls, instance), action_id=Auditable.HISTORY_ACTION))
        # UploadEnabled: Import, ahead of History (Java's ListRouteResolver)
        imports = uploaded_import.offered(self, cls)
        if imports:
            toolbar.insert(0, Button(label="Import", action_id=uploaded_import.OPEN_ACTION))
        # @list_toolbar_button methods: BULK list actions — listing toolbar buttons dispatching
        # action-on-row-<method> over the grid's selected rows, LEADING the toolbar (Java's
        # Crud.addButtonsToList + CrudActionsBuilder, run before the built-in buttons).
        bulk_buttons, bulk_actions = self.bulk_toolbar(cls, "action-on-row-")
        toolbar = bulk_buttons + toolbar
        crud = self.client(
            CrudMetadata(
                # a routed tab's own listing does not repeat the tab's label (Java's CrudlMapper)
                # a sub-resource island's listing draws no title: the host draws it above the island
                title=None if routed_tabs.hides_listing_title() else routed_tabs.dedupe_title(title),
                columns=columns,
                toolbar=toolbar,
                filters=self.crud_filters(element),
                crudl_type="cards" if hero is not None else "table",
                group_by=self.group_by_of(element),
                **self.caller_shape(element),
                group_actions=self.group_action_buttons(cls),
                row_status_field=self.row_status_field_of(element),
                drag_type=self.drag_type_of(cls),
                # @compact on the crud: dense rows (Java: Listing.compact)
                compact=bool(class_flag(cls, "__mateu_compact__", False)),
                # a full Crud has all the capabilities: delete needs row selection
                rows_selection_enabled=True,
                # Crud.bulk_bar(): the selection actions in a bulk bar (Java's CrudlDto.bulkBar)
                bulk_bar=_bulk_bar(instance if instance is not None else cls),
                infinite_scrolling=_asks(instance if instance is not None else cls, "infinite_scrolling"),
                # Crud.grid_layouts(): the layouts the user may switch between (Java's Crud.gridLayouts)
                grid_layout=grid_layouts.default_of(
                    grid_layouts.grid_layout_of(instance if instance is not None else cls),
                    grid_layouts.grid_layouts_of(instance if instance is not None else cls)),
                grid_layouts=grid_layouts.offered(
                    grid_layouts.grid_layout_of(instance if instance is not None else cls),
                    grid_layouts.grid_layouts_of(instance if instance is not None else cls)),
                # @page_size / PageSizeSupplier: the listing's DEFAULT page size
                page_size=declared_page_size(
                    instance if instance is not None
                    else cls() if issubclass(cls, PageSizeSupplier) else cls
                ) or 10,
            ),
            "crud",
            [],
        )
        # A listing fills the space its parent leaves and scrolls internally (coherence-plan #8).
        crud = crud.model_copy(update={"sizing": "fill", "style": LISTING_BOX_STYLE})
        # what the crud says over its rows (subtitle, banners): its title goes up with them
        subtitle, banners = None, []
        if not subresources.hides_title(routed_tabs.request_route()):
            shown = instance if instance is not None else cls()
            subtitle = self._opt_t(
                shown.subtitle() if isinstance(shown, SubtitleSupplier)
                else class_flag(cls, "__mateu_subtitle__", None)
            )
            banners = self.banners(cls, shown)
        title_on_page = bool((subtitle and subtitle.strip()) or banners)
        if title_on_page:
            crud = crud.model_copy(update={"metadata": crud.metadata.model_copy(update={"title": None})})
        page_children = []
        if hero is not None:
            page_children.append(self.client(
                HeroSectionMetadata(
                    title=hero.hero_title(), subtitle=hero.hero_subtitle(),
                    image=hero.hero_image(), centered=True,
                ),
                None, [],
            ))
        page_children.append(crud)
        # The crud's page is a bare frame: the title rides on the listing (Java's ListRouteResolver)
        # unless it declares a subtitle or banners
        page = self.client(
            PageMetadata(title=routed_tabs.dedupe_title(self.T(title)) if title_on_page else None,
                         subtitle=subtitle, banners=banners),
            None, page_children,
        )
        page = page.model_copy(update={
            # @compact: the page carries the high-density preset + --mateu-compact:1, as a view
            "style": COMPACT_STYLE if class_flag(cls, "__mateu_compact__", False) else FULL_WIDTH,
        })
        # No validation on any of them (Java's CrudActionsBuilder): searching or opening a form
        # validates nothing, and Delete asks first and needs a selection. Java lets New/View/Delete
        # bubble to its crud mediator; this port has none, so the listing answers them itself.
        actions = [
            Action(id="search", validation_required=False),
            Action(id="new", validation_required=False),
            # an undoable delete (Restorable) asks for no confirmation: its toast offers Undo
            Action(id="delete", validation_required=False,
                   confirmation_required=not issubclass(cls, Restorable),
                   rows_selected_required=True),
            Action(id="view", validation_required=False),
        ]
        if issubclass(cls, Restorable):
            actions.append(Action(id=Restorable.RESTORE_ACTION, validation_required=False))
        for aid in exports:
            actions.append(Action(id=aid, validation_required=False))
        if issubclass(cls, Auditable):
            actions.append(Action(id=Auditable.HISTORY_ACTION, validation_required=False))
        if imports:
            actions.append(Action(id=uploaded_import.OPEN_ACTION, validation_required=False))
            actions.append(Action(id=uploaded_import.ACTION, validation_required=False))
        if inline:
            actions.append(Action(id="update-row"))
        actions.extend(bulk_actions)
        # A hero-search page starts EMPTY (the user searches); plain cruds preload their rows, once.
        triggers = [] if hero is not None else [Trigger(type="OnLoad", action_id="search", times=1)]
        # the class's own @trigger()s / @subscribe_to()s: a dialog of the app closing with the
        # listing's event makes it search again (Java's CrudTriggersBuilder)
        triggers = triggers + self.events_of(cls)[0]
        return ServerSideComponent(
            id=_id(), server_side_type=type_name(cls), route=route, children=[page],
            initial_data={}, actions=actions, triggers=triggers,
            page_width=getattr(cls, "__mateu_page_width__", None),
            page_type=page_type_of(cls),
            style=FULL_WIDTH,
        )

    @staticmethod
    def aggregate_of(f) -> str | None:
        """The Aggregate() function of a listing column as its wire name (sum|avg|min|max|count);
        None on non-aggregated columns (mirrors Java's ListingColumnBuilder)."""
        marker = f.marker(Aggregate)
        return marker.function.name if marker is not None else None

    def typed_column(self, meta: GridColumnMeta, f) -> GridColumnMeta:
        """A column whose row field carries ``FieldType("X")`` takes the type's COLUMN attributes
        (label, dataType, stereotype, width, autoWidth, tones) as defaults — the code twin of
        ``fieldType:`` on an authored GridColumn. What the field declares itself wins (a Label()
        marker, a PrimaryColumn stereotype); an unknown type is WARNed about and the column
        rendered as declared."""
        marker = f.marker(FieldType)
        if marker is None:
            return meta
        registry = self.field_types
        if registry is None:
            from ..field_type_registry import default_registry

            registry = default_registry()
        entry = registry.get(marker.id)
        if entry is None:
            import logging

            logging.getLogger("mateu.field_types").warning(
                "Unknown field type '%s' (on '%s') — rendered as declared. Declare it in"
                " specs/ui/types.yaml or a FieldTypeCatalogSupplier.",
                marker.id,
                meta.id,
            )
            return meta
        update: dict[str, Any] = {}
        if entry.label and not f.has(Label):
            update["label"] = self.T(entry.label)
        if entry.data_type:
            update["data_type"] = entry.data_type
        if entry.stereotype and meta.stereotype is None:
            update["stereotype"] = entry.stereotype
        if entry.width and meta.width is None:
            update["width"] = entry.width
        if entry.auto_width is not None and not meta.auto_width:
            update["auto_width"] = bool(entry.auto_width)
        if entry.tones and meta.tones is None:
            update["tones"] = dict(entry.tones)
        return meta.model_copy(update=update) if update else meta

    @staticmethod
    def column_stereotype_of(f) -> str | None:
        """"primary" when the column field carries PrimaryColumn() (coherence-plan #6), "money"
        for Money(); None otherwise (mirrors Java's ColumnTypeMapper.getStereotypeForColumn)."""
        if f.marker(PrimaryColumn) is not None:
            return "primary"
        # Money(): the cell is written as an amount ("89.50" in the UI's locale), as Java's
        # @Stereotype(money) column
        return "money" if f.has(Money) else None

    @staticmethod
    def caption_path_of(f) -> str | None:
        marker = f.marker(PrimaryColumn)
        return marker.caption if marker is not None and marker.caption else None

    @staticmethod
    def tooltip_path_of(f) -> str | None:
        """Tooltip("other_field"): hovering the cell shows another field of the row (mirrors
        Java's ListingColumnBuilder.tooltipPathOf; the ports have no fixed column widths, so
        there is no own-name fallback). Camel-cased like the column ids it points at."""
        marker = f.marker(Tooltip)
        return camel_case(marker.value) if marker is not None and marker.value.strip() else None

    @staticmethod
    def leading_path_of(f) -> str | None:
        marker = f.marker(PrimaryColumn)
        return marker.leading if marker is not None and marker.leading else None

    @staticmethod
    def drag_type_of(listing_cls) -> str | None:
        """The drag type of a listing whose rows can be dragged (@drag_rows on its class); None =
        none (mirrors Java's ListingSummarySpec.dragTypeOf)."""
        t = getattr(listing_cls, "__mateu_drag_rows__", None)
        return t if isinstance(t, str) and t.strip() else None

    @staticmethod
    def row_status_field_of(row_type) -> str | None:
        """The RowStatus() field of a row class (camelCase field id) — its value tones the row;
        first declared wins, None when none (mirrors Java's ListingSummarySpec.rowStatusFieldOf)."""
        for f in view_fields(row_type):
            if f.has(RowStatus):
                return camel_case(f.name)
        return None

    def export_columns(self, element) -> list[ExportColumn]:
        """The columns of a crud export: (field name, column label) for every visible entity field
        (mirrors Java's ExportActionRunner.buildExportColumns)."""
        return [
            CallersColumn(
                f.name, f.marker(Label).value if f.has(Label) else humanize(f.name),
                lambda value: held_values.said(self, value) is not None,
            )
            for f in view_fields(element)
            if self.visible(f) and not f.has(HiddenInList)
        ]

    def group_by_of(self, row_type) -> str | None:
        """The GroupBy() column of a row class (camelCase field id); one per row class — first
        declared wins. None when the class declares none (mirrors Java's ListingSummarySpec) — and
        when the caller may not read it: a listing is not grouped by a column that is not theirs,
        and its metadata does not name it."""
        for f in view_fields(row_type):
            if f.has(GroupBy):
                return camel_case(f.name) if self._permitted(f) else None
        return None

    def caller_shape(self, row_type) -> dict:
        """:func:`listing_shape` for THIS caller: no group display nor parent columns of a group
        column they may not read."""
        out = listing_shape(row_type)
        if row_type is not None and ("group_display" in out or "group_columns" in out):
            grouped = next((f for f in view_fields(row_type) if f.has(GroupBy)), None)
            hidden = {camel_case(f.name) for f in view_fields(row_type) if not self._permitted(f)}
            if grouped is not None and not self._permitted(grouped):
                out.pop("group_display", None)
                out.pop("group_columns", None)
            elif "group_columns" in out:
                out["group_columns"] = [c for c in out["group_columns"] if c not in hidden]
        return out

    @staticmethod
    def editor_type_of(f) -> str:
        """The in-place editor widget for an @inline_editing column (mirrors Java's
        GridColumnBuilder.getEditorType): enums edit as a select, Money() as a number, the rest
        by data type."""
        t = f.type
        if f.has(Lookup):
            return "lookup"
        if is_enum(t):
            return "select"
        if f.has(Money):
            return "number"
        if t is bool:
            return "boolean"
        if t is int:
            return "integer"
        if t in (float, Decimal):
            return "number"
        if t is date:
            return "date"
        if t is datetime:
            return "datetime"
        return "text"

    @staticmethod
    def _crud_display(cls, instance=None):
        """The crud's ``display()`` (a CrudDisplay); the defaults when it cannot be built."""
        from mateu_ui.uidl import CrudDisplay

        try:
            target = instance if instance is not None else cls()
            display = target.display()
        except Exception:  # noqa: BLE001 - a crud without a no-arg constructor: defaults
            return CrudDisplay.defaults()
        display = display if isinstance(display, CrudDisplay) else CrudDisplay.defaults()
        # can_create() / can_delete() False take the button away (Java's CrudWriteGate.mayX)
        from dataclasses import replace

        from mateu_ui.uidl import Toggle

        if not _capable(target, "can_create"):
            display = replace(display, create=Toggle.off)
        if not _capable(target, "can_delete"):
            display = replace(display, delete=Toggle.off)
        return display

    def bulk_toolbar(
        self, cls, prefix: str
    ) -> tuple[list[Button], list[Action]]:
        """The ``@list_toolbar_button`` methods of ``cls`` as listing toolbar buttons and their
        advertised actions (Java's ``ToolbarButtons.listToolbarButton`` / ``toolbarAction``):
        dressed by a ``@toolbar`` on the same method (style, colour, size, separator; unset keeps
        the renderer's default), ordered by its ``order`` (stable), and behaving as an
        ``@action_options`` on it declares — confirmation texts, transport knobs — with the
        placement's confirmation/selection flags OR-ed in. Methods the caller may not see are
        left out (refused on invocation anyway). An unlabelled button reads as words."""
        from mateu_ui.uidl.method_decorators import ToolbarLook

        def look(fn) -> ToolbarLook:
            return getattr(fn, "__mateu_toolbar_look__", None) or ToolbarLook()

        methods = [
            (name, fn) for name, fn in methods_with(cls, "__mateu_list_toolbar_button__")
            if self.authorized(getattr(fn, "__mateu_eyes_only__", None))
        ]
        methods.sort(key=lambda m: look(m[1]).order)
        buttons: list[Button] = []
        actions: list[Action] = []
        for name, fn in methods:
            marker = getattr(fn, "__mateu_list_toolbar_button__")
            action_id = prefix + camel_case(name)
            style = getattr(fn, "__mateu_toolbar_style__", None)
            appearance = look(fn)
            label = self.T(marker.label or humanize(name))
            buttons.append(Button(
                label=label,
                action_id=action_id,
                button_style=style if style and style != "none" else None,
                color=appearance.button_color if appearance.button_color != "none" else None,
                size=appearance.button_size if appearance.button_size != "none" else None,
                separator_before=appearance.separator_before,
                shortcut=getattr(fn, "__mateu_shortcut__", None),
                **{"rows_selected_required": marker.rows_selected_required,
                   **action_enablement.wire_members(fn)},
            ))
            action = asks_what_it_writes(with_action_options(Action(
                id=action_id,
                validation_required=False,
                confirmation_required=marker.confirmation_required,
                rows_selected_required=marker.rows_selected_required,
                shortcut=getattr(fn, "__mateu_shortcut__", None),
            ), cls, camel_case(name)))
            actions.append(action)
        return buttons, actions

    def map_listing(self, cls, route: str, instance=None) -> ServerSideComponent:
        """A capability Listing view: columns from the Row type, and every further feature only
        because the class DECLARES the capability (mirrors Java's ``CapabilityCrud``) —
        Searchable the search box, Filterable the smart search bar built from the Filters type
        (typed DateRange/NumberRange/set fields render range and multi-select widgets),
        Navigable/Editable clickable rows (first column actionId "view"; the editor opens in a
        drawer when Editable without Navigable), Creatable the New button, Deletable row
        selection + the Delete button. A bare Listing is just the table."""
        filters_type, row_type = listing_types(cls) or (None, None)
        title = getattr(cls, "__mateu_title__", humanize(cls.__name__))
        searchable = issubclass(cls, Searchable)
        navigable = issubclass(cls, Navigable)
        editable = issubclass(cls, Editable)
        creatable = issubclass(cls, Creatable)
        deletable = issubclass(cls, Deletable)
        rows_clickable = navigable or editable
        # A self-referential children list makes rows hierarchical (grid_layout "tree"); it rides
        # inside the row dicts, never as a column.
        columns: list = []
        row_fields = [
            f for f in (view_fields(row_type) if row_type is not None else [])
            if self.grid_row_type(f) is None and self.visible(f)
        ]
        for f in frozen_at_their_edges(without_technical_id(row_fields, rows_clickable)):
            columns.append(GridColumn(id=camel_case(f.name), metadata=listing_column(column_options(self.typed_column(GridColumnMeta(
                id=camel_case(f.name),
                label=(f.marker(Label).value if f.has(Label) else humanize(f.name)),
                data_type=listing_data_type(f.type),
                aggregate=self.aggregate_of(f),
                stereotype=self.column_stereotype_of(f),
                caption_path=self.caption_path_of(f),
                leading_path=self.leading_path_of(f),
                tooltip_path=self.tooltip_path_of(f),
                value_labels=value_labels_of(f.type, self.T),
                # the first column of a Navigable/Editable listing opens the record
                action_id="view" if rows_clickable and not columns else None,
            ), f), f), f.type, grouped=row_type is not None and self.group_by_of(row_type) is not None)))
        # A listing declaring an interaction capability is a CRUD (Java bridges it to one with
        # CapabilityCrud); a plain one is a page holding a listing (Java's PageListingBuilder):
        # its title is the PAGE's, its row/view actions are open wildcards, nothing is validated.
        bridged = navigable or editable or creatable or deletable
        # what the listing says over its rows: its own title, subtitle and banners
        if isinstance(instance, TitleSupplier):
            title = instance.title()
        subtitle, banners = None, []
        if instance is not None and not subresources.hides_title(routed_tabs.request_route()):
            subtitle = self._opt_t(
                instance.subtitle() if isinstance(instance, SubtitleSupplier)
                else class_flag(cls, "__mateu_subtitle__", None)
            )
            banners = self.banners(cls, instance)
        # a crud's title goes up with them (a subtitle reads under its title)
        island = instance is None or subresources.hides_title(routed_tabs.request_route())
        kpis = [] if island else self.kpis(cls, instance)
        title_on_page = bridged and bool((subtitle and subtitle.strip()) or banners or kpis)
        actions = [Action(id="search", validation_required=False)]
        if not bridged and not issubclass(cls, Selector):
            actions.append(Action(id="action-on-row-*", validation_required=False))
            actions.append(Action(id="action-on-view-*", validation_required=False))
        if rows_clickable:
            actions.append(Action(id="view", validation_required=False))
        if editable:
            actions.append(Action(id="edit", validation_required=False))
            actions.append(Action(id="save"))
            actions.append(Action(id="cancel-edit", validation_required=False))
        if creatable:
            actions.append(Action(id="new", validation_required=False))
            actions.append(Action(id="create"))
            actions.append(Action(id="cancel-new", validation_required=False))
        if deletable:
            actions.append(Action(id="delete", validation_required=False,
                                  confirmation_required=not issubclass(cls, Restorable),
                                  rows_selected_required=True))
            if issubclass(cls, Restorable):
                actions.append(Action(id=Restorable.RESTORE_ACTION, validation_required=False))
        toolbar = []
        if creatable:
            toolbar.append(Button(label="New", action_id="new"))
        if deletable:
            toolbar.append(Button(label="Delete", action_id="delete", color="error"))
        # @list_toolbar_button methods on the listing: BULK actions over the selected rows,
        # LEADING the toolbar. A bridged listing (a CRUD) reaches them as action-on-row-<method>
        # (Java's CapabilityCrud → Crud.addButtonsToList); a plain one by
        # the method's own name, right after search (Java's Listing.actions + PageListingBuilder).
        bulk_buttons, bulk_actions = self.bulk_toolbar(
            cls, "action-on-row-" if bridged else "")
        toolbar = bulk_buttons + toolbar
        actions[1:1] = bulk_actions
        if uploaded_import.offered(self, cls):
            # Import (Java's PageListingBuilder), ahead of History
            upload = Button(label="Import", action_id=uploaded_import.OPEN_ACTION)
            toolbar.append(upload)
            bulk_buttons = list(bulk_buttons) + [upload]
            actions.append(Action(id=uploaded_import.OPEN_ACTION, validation_required=False))
            actions.append(Action(id=uploaded_import.ACTION, validation_required=False))
        if issubclass(cls, Auditable):
            # the History button (Java's PageListingBuilder / CrudActionsBuilder): on the listing's
            # toolbar and, for a plain listing, beside the title
            history = Button(label=history_label(cls, None), action_id=Auditable.HISTORY_ACTION)
            toolbar.append(history)
            bulk_buttons = list(bulk_buttons) + [history]
            actions.append(Action(id=Auditable.HISTORY_ACTION, validation_required=False))
        # the listing's own @toolbar methods are its page's buttons, as Java's (a bulk method wears
        # its @toolbar only as a look)
        own = [
            (n, f) for n, f in methods_with(cls, "__mateu_toolbar__")
            if not hasattr(f, action_guard.ROW_ACTION_MARKER)
            and self.authorized(getattr(f, "__mateu_eyes_only__", None))
        ]
        own_buttons = [self.map_toolbar_button(n, f) for n, f in own]
        if bridged:
            # a listing with capabilities runs them as it runs its list buttons
            own_buttons = [b.model_copy(update={"action_id": "action-on-row-" + b.action_id}) for b in own_buttons]
            if isinstance(instance, ToolbarSupplier):
                # what it supplies wins over its @toolbar methods; a button naming a method of it runs it
                own_buttons = [
                    b.model_copy(update={"action_id": "action-on-row-" + b.action_id})
                    if action_guard.user_method(cls, b.action_id) is not None else b
                    for b in (self._form_button(b) for b in (instance.toolbar() or []))
                ]
        # (none bubbles: unlike Java, no component sits above the list to claim it)
        actions.extend(Action(id=b.action_id, validation_required=False, shortcut=b.shortcut)
                       for b in own_buttons)
        if bridged:
            for name, fn in methods_with(cls, "__mateu_action__"):
                if hasattr(fn, "__mateu_toolbar__") or hasattr(fn, action_guard.ROW_ACTION_MARKER):
                    continue
                if all(a.id != camel_case(name) for a in actions):
                    actions.append(Action(id=camel_case(name), validation_required=False,
                                          shortcut=getattr(fn, "__mateu_shortcut__", None)))
            _warn_of_what_is_not_drawn(cls)
            # in the listing's own toolbar, after its list buttons, as Java draws them
            toolbar[len(bulk_buttons):len(bulk_buttons)] = own_buttons
        if issubclass(cls, Selector):
            # The rows of a selector dialog show a Select button (the frontend keys on the
            # "select" action column) and clicking dispatches action-on-row-select.
            columns.append(GridColumn(metadata=GridColumnMeta(
                id="select", label="Select", data_type="action", stereotype="button",
            )))
            actions.append(Action(id="action-on-row-select", validation_required=False))
        listing_filters = self.listing_filters(filters_type) if filters_type is not None else []
        crud = self.client(
            CrudMetadata(title=routed_tabs.dedupe_title(title) if bridged and not title_on_page else None, columns=columns, toolbar=toolbar,
                         filters_layout="auto" if bridged else select_filters_layout(
                             searchable, listing_filters),
                         searchable=searchable,
                         can_edit=editable,
                         # a bulk button works on the checked rows: it brings the boxes
                         rows_selection_enabled=deletable or any(
                             a.rows_selected_required for a in bulk_actions),
                         # Listing.bulk_bar(): the selection actions in a bulk bar
                         bulk_bar=_bulk_bar(cls),
                         # Listing.infinite_scrolling(): the next page at the end of the rows
                         infinite_scrolling=_asks(cls, "infinite_scrolling"),
                         filters=listing_filters,
                         grid_layout=grid_layouts.default_of(cls().grid_layout(), grid_layouts.grid_layouts_of(cls)),
                         grid_layouts=grid_layouts.offered(cls().grid_layout(), grid_layouts.grid_layouts_of(cls)),
                         group_by=self.group_by_of(row_type) if row_type is not None else None,
                         **self.caller_shape(row_type),
                         group_actions=self.group_action_buttons(cls),
                         row_status_field=(self.row_status_field_of(row_type)
                                           if row_type is not None else None),
                         # @rest_listing: rows fetched client-side from an arbitrary REST endpoint.
                         rows_source=self._rest_listing(cls),
                         drag_type=self.drag_type_of(cls),
                         # @compact on the listing: dense rows (Java: Listing.compact)
                         compact=bool(class_flag(cls, "__mateu_compact__", False)),
                         # @page_size / PageSizeSupplier: the listing's DEFAULT page size
                         page_size=declared_page_size(cls()) or 10),
            "crud",
            [],
        )
        # A listing fills the space its parent leaves and scrolls internally (coherence-plan #8).
        crud = crud.model_copy(update={"sizing": "fill", "style": LISTING_BOX_STYLE})
        page_children = []
        smart_search = issubclass(cls, SmartSearchPage)
        if smart_search:
            # An optional intro line renders under the page title, above the smart search bar.
            subtitle = cls().page_subtitle()
            if subtitle is not None:
                page_children.append(
                    self.client(TextMetadata(text=subtitle), "page-subtitle", []))
            # What the page shows BEFORE the first search (the smart-filter-search dashboard
            # slot) rides on the listing (mirrors Java's SmartSearchPage → CrudlDto.preSearch).
            pre_search = cls().pre_search_content()
            if pre_search is not None:
                crud = crud.model_copy(update={"metadata": crud.metadata.model_copy(
                    update={"pre_search": [self.map_component(pre_search)]}
                )})
        # HeroSearchListing (Java's HeroSearch<Filters, Row>, a ComponentTreeSupplier): a centered
        # hero over the listing, both in a full-width STRETCH vertical layout — no page frame.
        hero = cls() if issubclass(cls, HeroSearchListing) else None
        if hero is not None:
            page_children.append(self.client(
                HeroSectionMetadata(
                    title=hero.hero_title(), subtitle=hero.hero_subtitle(),
                    image=hero.hero_image(), centered=True,
                ),
                "hero", [],
            ))
        page_children.append(crud)
        if hero is not None:
            page = self.client(
                VerticalLayoutMetadata(spacing=True, horizontal_alignment="STRETCH", full_width=True),
                None, page_children,
            )
            page_style = None
        elif bridged:
            # a crud: a bare frame, the title rides on the listing (Java's ListRouteResolver)
            # unless it declares a subtitle or banners
            page = self.client(
                PageMetadata(title=routed_tabs.dedupe_title(title) if title_on_page else None,
                             subtitle=subtitle, banners=banners, kpis=kpis),
                None, page_children,
            )
            page_style = FULL_WIDTH
        else:
            page = self.client(
                # the page header shows the title and the listing's bulk buttons on one line
                # (Java's ReflectionPageMapper.listingPageToolbar)
                PageMetadata(title=title, page_title=humanize(cls.__name__),
                             subtitle=subtitle, banners=banners, kpis=kpis,
                             page_type=page_type_of(cls), toolbar=list(bulk_buttons) + own_buttons),
                None, page_children,
            )
            page_style = None
        if class_flag(cls, "__mateu_compact__", False):
            # @compact: the page carries the high-density preset + --mateu-compact:1, as a view
            page_style = COMPACT_STYLE
        page = page.model_copy(update={"style": page_style})
        return ServerSideComponent(
            id=_id(), server_side_type=type_name(cls), route=route, children=[page],
            initial_data={}, actions=actions,
            # A smart search / hero search page starts EMPTY (the user searches); plain listings
            # preload, once. The browser reads a @rest_listing's rows by itself: a search would put
            # none in their place (Java's TriggerMapper).
            triggers=(
                [] if smart_search or hero is not None or self._rest_listing(cls) is not None
                or not _asks(cls, "searches_on_opening", True)
                else [Trigger(type="OnLoad", action_id="search", times=1)]
            ) + ([CustomTrigger(event=LISTING_CHANGED_EVENT, action_id="search", source="DOCUMENT")]
                 if bridged else []) + self.events_of(cls)[0],
            page_width=getattr(cls, "__mateu_page_width__", None),
            page_type=page_type_of(cls),
            style=FULL_WIDTH if bridged else None,
        )

    def with_add_selected(self, component: ServerSideComponent) -> ServerSideComponent:
        """A multi-valued field's selector (Java's PageListingBuilder): its rows can be checked, and «Add
        selected» writes them all."""
        action = "action-on-row-" + searchable_selection.ADD_SELECTED

        def with_button(node):
            if isinstance(getattr(node, "metadata", None), CrudMetadata):
                return node.model_copy(update={"metadata": node.metadata.model_copy(update={
                    "rows_selection_enabled": True,
                    "toolbar": [*node.metadata.toolbar,
                                Button(label="Add selected", action_id=action, button_style="primary")],
                })})
            children = getattr(node, "children", None)
            return node if not children else node.model_copy(
                update={"children": [with_button(c) for c in children]})

        return with_button(component).model_copy(update={"actions": [
            *component.actions, Action(id=action, rows_selected_required=True, validation_required=False)]})

    def listing_filters(self, filters_type) -> list[FormFieldMetadata]:
        out: list[FormFieldMetadata] = []
        for f in view_fields(filters_type):
            # an EyesOnly filter the caller may not read is not offered (Java's FieldAccess)
            if not self._permitted(f):
                continue
            fid = camel_case(f.name)
            label = f.marker(Label).value if f.has(Label) else humanize(f.name)
            t = f.type
            if t is DateRange:
                out.append(FormFieldMetadata(field_id=fid, data_type="date", label=label, stereotype="dateRange"))
            elif t is NumberRange:
                out.append(FormFieldMetadata(field_id=fid, data_type="number", label=label, stereotype="numberRange"))
            elif enum_set_element_type(t) is not None:
                el: Any = enum_set_element_type(t)
                out.append(FormFieldMetadata(
                    field_id=fid, data_type="string", label=label, stereotype="multiSelect",
                    options=[Option(value=m.name, label=self.T(enum_label(m))) for m in el],
                ))
            elif is_enum(t):
                out.append(FormFieldMetadata(
                    field_id=fid, data_type="string", label=label, stereotype="select",
                    options=[Option(value=m.name, label=self.T(enum_label(m))) for m in t],
                ))
            else:
                out.append(FormFieldMetadata(field_id=fid, data_type=self.infer_data_type(t, f), label=label))
        # a filter is not a radio group: Java sends no optionsColumns on the smart search bar
        return _with_main_filters(
            filters_type, [field.model_copy(update={"options_columns": 0}) for field in out]
        )

    def crud_filters(self, element) -> list[FormFieldMetadata]:
        """The smart search bar's filters for a Crud entity (mirrors the Java AutoCrud
        semantics): every basic field and every enum becomes a filter — enums upgrade to
        multi-selects (IN) with their members as options, temporals to from-to date ranges,
        RangeFilter numerics to min-max ranges."""
        out: list[FormFieldMetadata] = []
        for f in view_fields(element):
            # a field the caller may not read is no filter either: its label, options and the
            # matching rows would tell what the hidden column holds (Java's FieldAccess)
            if not self._permitted(f):
                continue
            t = f.type
            if not (is_enum(t) or t in (str, bool, int, float, Decimal, date, datetime)):
                continue
            label = f.marker(Label).value if f.has(Label) else humanize(f.name)
            options: list[Option] = []
            if is_enum(t):
                stereotype = "multiSelect"
                options = [Option(value=m.name, label=self.T(enum_label(m))) for m in t]
            elif t in (date, datetime):
                stereotype = "dateRange"
            elif t in (int, float, Decimal) and f.has(RangeFilter):
                stereotype = "numberRange"
            else:
                stereotype = "regular"
            out.append(
                FormFieldMetadata(
                    field_id=camel_case(f.name),
                    data_type=self.infer_data_type(t, f),
                    label=label,
                    stereotype=stereotype,
                    options=options,
                    options_columns=0,
                )
            )
        # a filter named like a path parameter of the route's chain is fixed by where the listing is
        # mounted, not chosen by the user (Java's CrudlMapper.routeScope)
        scope = routed_tabs.route_scope()
        if scope:
            out = [f.model_copy(update={"read_only": True}) if f.field_id in scope else f for f in out]
        return _with_main_filters(element, out)

    def map_entity_form(
        self, crud_type, element, entity, mode: str, route: str,
        can_edit: bool = True, can_create: bool = True, save_action_id: str = "create",
        save_and_next: Button | None = None, cancel_label: str = "Cancel", record_actions: bool = False,
    ) -> ServerSideComponent:
        # a creation form starts with what the server generates for its GeneratedValue() fields
        # (Java's GeneratedValueInitializer, on a "new" request only)
        if mode == "new" and entity is not None:
            from mateu_ui.uidl.markers import GeneratedValue

            for f in view_fields(element):
                generated = f.marker(GeneratedValue)
                if generated is not None:
                    try:
                        setattr(entity, f.name, generated.generate())
                    except AttributeError:  # a frozen record: the form shows what it holds
                        pass
        # HiddenInView() / HiddenInEditor() / HiddenInCreate() drop their fields from this form
        with crud_form_mode(mode):
            return self._map_entity_form(
                crud_type, element, entity, mode, route, can_edit, can_create, save_action_id,
                save_and_next, cancel_label, record_actions,
            )

    def _record_own_actions(self, element, entity, said) -> list[Action]:
        """What a record's page sends besides its buttons: its rows' buttons, and the actions its components name."""
        taken = {a.id for a in said} | {a.id for a in self.field_actions(element)}
        out = []
        if row_buttons.row_lists(element):
            out.append(Action(id=row_buttons.ADVERTISED, validation_required=False))
        if isinstance(entity, ComponentTreeSupplier):
            ids = sorted(action_guard.advertised_ids(self, element, entity, None) - taken)
            out += [Action(id=i, validation_required=False) for i in ids
                    if action_guard.user_method(element, i) is not None]
        return out

    def record_buttons(self, element, entity, can_edit: bool = False) -> tuple[list, list, list]:
        """The ``@toolbar`` and ``@button`` methods of the record a Navigable listing shows, as Java's
        ViewToolbarBuilder and the page's button row draw them: (toolbar, buttons, actions)."""
        from mateu_ui.uidl.suppliers import DisabledSupplier, VisibilitySupplier

        cls = type(entity)

        def offered(name, fn) -> bool:
            return (
                self.authorized(getattr(fn, "__mateu_eyes_only__", None))
                and not (isinstance(entity, VisibilitySupplier) and entity.is_hidden(name))
            )

        def built(button, name):
            if isinstance(entity, DisabledSupplier) and entity.is_disabled(name):
                return button.model_copy(update={"disabled": True})
            return button

        toolbar, buttons, actions = [], [], []
        for name, fn in methods_with(cls, "__mateu_toolbar__"):
            if not offered(name, fn):
                continue
            action_id = "action-on-view-" + camel_case(name)
            toolbar.append(built(self.map_toolbar_button(name, fn).model_copy(update={"action_id": action_id}), name))
            actions.append(with_action_options(
                Action(id=action_id, validation_required=False), cls, camel_case(name)))
        if isinstance(entity, ToolbarSupplier):
            # what the record supplies wins over its @toolbar methods; a button naming a method of it runs it
            toolbar = []
            for b in (self._form_button(b) for b in (entity.toolbar() or [])):
                if action_guard.resolve_action(cls, b.action_id, lambda: {b.action_id}) is not None:
                    b = b.model_copy(update={"action_id": "action-on-view-" + b.action_id})
                toolbar.append(b)
            actions = [Action(id=b.action_id, validation_required=False) for b in toolbar]
        for name, fn in methods_with(cls, "__mateu_button__"):
            if hasattr(fn, "__mateu_toolbar__") or getattr(fn, "__mateu_for_grid__", None) or not offered(name, fn):
                continue
            # with no edit form this page is the only one the button has: it runs on the record
            action_id = camel_case(name) if can_edit else "action-on-view-" + camel_case(name)
            buttons.append(built(
                self.map_button(name, fn).model_copy(update={"action_id": action_id}), name))
            actions.append(with_action_options(
                Action(id=action_id, validation_required=False), cls, camel_case(name)))
        return toolbar, buttons, actions

    def _map_entity_form(
        self, crud_type, element, entity, mode: str, route: str,
        can_edit: bool = True, can_create: bool = True, save_action_id: str = "create",
        save_and_next: Button | None = None, cancel_label: str = "Cancel", record_actions: bool = False,
    ) -> ServerSideComponent:
        """The detail/edit/create form of a crud or capability listing. ``can_edit`` /
        ``can_create`` trim the view-mode toolbar to the declared capabilities (``can_create`` is
        kept for callers: the view no longer offers "Add another");
        ``save_action_id`` is the action Save dispatches ("create" on the crud path, "save" on
        a capability listing's editor)."""
        # The page is named after the RECORD, as Java's CrudFormComponentBuilder does
        # (getTitle(entity)): the entity's @title, else its own __str__, else its class name —
        # never the crud's title.
        title = self.T(record_title(element, entity))
        # The toolbar exactly as Java's CrudFormComponentBuilder / ViewToolbarBuilder draw it: the
        # way back (Cancel / Back to list) is a tertiary button, the view page offers "Edit" (no "Add
        # another": that belongs to the create flow — the toast confirming a create offers it), and
        # an EDIT form saves through "save" ("create" is the creation form's).
        view_actions: list[Action] = []
        record_toolbar: list = []
        record_footer: list = []
        if mode == "view":
            # @view_toolbar_button methods of the crud first, as Java's ViewToolbarBuilder draws
            # them (action-on-view-<method>, run on the record shown)
            toolbar = []
            for name, fn in methods_with(crud_type, "__mateu_view_toolbar_button__"):
                if not self.authorized(getattr(fn, "__mateu_eyes_only__", None)):
                    continue  # refused on invocation, and not advertised to this caller either
                marker = getattr(fn, "__mateu_view_toolbar_button__")
                action_id = "action-on-view-" + camel_case(name)
                toolbar.append(Button(label=self.T(marker.label or humanize(name)), action_id=action_id))
                view_actions.append(asks_what_it_writes(with_action_options(Action(
                    id=action_id, validation_required=False,
                    confirmation_required=marker.confirmation_required,
                ), crud_type, camel_case(name))))
            if record_actions:
                record_toolbar, record_footer, own_actions = self.record_buttons(element, entity, can_edit)
                toolbar += record_toolbar
                view_actions += own_actions
            # @split_crud: the list stays beside the record — no way back to it to offer (Java's
            # ViewToolbarBuilder)
            if not getattr(crud_type, "__mateu_split_crud__", False):
                toolbar.append(Button(label="Back to list", action_id="cancel-view", button_style="tertiary"))
            if can_edit:
                toolbar.append(Button(label="Edit", action_id="edit"))
        elif mode == "edit":
            if save_action_id == "create":
                save_action_id = "save"
            toolbar = [
                # an edit-in-place record page's "cancel" reloads the record (Java's
                # CrudFormComponentBuilder: reloadLabel)
                Button(
                    label="Cancel" if cancel_label == "Cancel" else self.T(cancel_label),
                    action_id="cancel-edit", button_style="tertiary",
                ),
                Button(label="Save", action_id=save_action_id, button_style="primary"),
            ]
            if save_and_next is not None:
                # the edit drawer's "Save and next" (CrudDisplay.save_and_next), before Save
                toolbar.insert(len(toolbar) - 1, save_and_next)
        else:  # new
            toolbar = [
                Button(label="Cancel", action_id="cancel-new", button_style="tertiary"),
                Button(label="Save", action_id=save_action_id, button_style="primary"),
            ]
            if getattr(crud_type, "__mateu_split_crud__", False):
                # @split_crud: the creation form has no Cancel — the list beside it is the way
                # back (Java's CrudFormComponentBuilder)
                toolbar = toolbar[1:]
        # A create/edit form IS a form page and a record's view is a detail page (Java's crud
        # forms answer pageType "form" / "detail"); the crud's own type (collection) describes its
        # listing, not its records. The type rides the ServerSide envelope only — Java's form Page
        # carries neither pageTitle nor pageType.
        form_page_type = "detail" if mode == "view" else "form"
        # the record's own @page_width (or supplier), else the crud's (Java's DeclaredPageMetadata)
        width = self.page_width_of(element, entity) or getattr(crud_type, "__mateu_page_width__", None)
        page = self.client(
            PageMetadata(
                title=title,
                toolbar=toolbar,
                buttons=record_footer,
                # what the record declares for its page (BannerSupplier, @banner)
                banners=self.banners(element, entity),
                title_is_text=True if titled_by_data(element, entity) else None,
                # the record's own @toc, else the crud's: @toc(False) on a record opened from a
                # row turns its index off (Java's DeclaredPageMetadata, 3.0.22)
                toc=declared_toc(element, crud_type),
                page_width=width,
            ),
            None,
            self.detail_content(entity, mode)
            or self.form_cards(element, entity, read_only=mode == "view"),
        ).model_copy(update={"style": "max-width:900px;margin: auto;"})
        return ServerSideComponent(
            id=_id(), server_side_type=type_name(crud_type), route=route, children=[page],
            style="width: 100%;",
            # The entity's field values ride in initialData / fragment state (Java parity).
            initial_data=self.form_initial_data(element, entity),
            # The toolbar's actions, advertised: this port answers them in place (there is no
            # mediator above the form for them to bubble to, as in Java), and the web client only
            # SENDS what the component advertises — unadvertised, Save/Edit/Cancel did nothing.
            # Saving validates the form on the client first.
            actions=[
                *(self._record_own_actions(element, entity, view_actions) if record_actions else []),
                # the entity's nested data objects' actions (nested-form-action-<field>-<method>)
                # lead, as Java's ActionMapper advertises them on the entity's record form
                *self.nested_form_actions(element, entity),
                *self.field_actions(element),
                *view_actions,
                *(
                    Action(id=b.action_id, validation_required=b.action_id == save_action_id)
                    for b in toolbar
                    if all(a.id != b.action_id for a in view_actions)
                    and b not in record_toolbar
                ),
            ],
            triggers=[],
            # Hidden()/Disabled() on entity fields rule the detail form too.
            rules=self.map_rules(element, entity),
            page_width=width,
            page_type=form_page_type,
            # a create/edit form guards its unsaved changes, like Java's CRUD forms (the dirty
            # guard is automatic there): leaving it half-typed asked nothing
            confirm_on_navigation_if_dirty=mode != "view" or bool(class_flag(element, "__mateu_confirm_dirty__", False)),
            validations=client_validations(self, element, entity, read_only=mode == "view"),
        )

    def detail_content(self, entity, mode: str) -> list | None:
        """The record page's own content (Java's ViewRouteResolver + DetailContent): what a
        :class:`DetailContentSupplier` record returns, on the VIEW page only — the edit and create
        forms of the same class keep their forms. An archetype / ComponentTreeSupplier is composed
        in place (no island of its own), so its buttons reach the crud; ``None`` = the form."""
        if mode != "view" or not isinstance(entity, (DetailContentSupplier, ComponentTreeSupplier)):
            return None
        content = entity.detail_content() if isinstance(entity, DetailContentSupplier) else entity
        if isinstance(content, ComponentTreeSupplier):
            content = self.component_tree(content)
        if content is None:
            return None
        return [self.map_component(content)]

    def map_rules(self, cls, instance, fields=None) -> list[RuleRecord]:
        """Client-side rules of a view (mirrors Java's RuleMapper.createRules): ``Disabled()``
        fields disable unconditionally, ``Hidden(expr)`` fields hide while the expression is
        truthy, and a :class:`RuleSupplier` contributes programmatic rules. The class-level
        ``@rule`` declarations come first, as Java's class ``@Rule``s do."""
        rules: list[RuleRecord] = [
            RuleRecord(
                filter=r.filter, action=r.action, field_name=r.field_name,
                field_attribute=r.field_attribute, value=r.value, expression=r.expression,
                result=r.result, action_id=r.action_id,
            )
            for r in (getattr(cls, "__dict__", {}).get("__mateu_rules__", ()) if isinstance(cls, type) else ())
        ]
        fields = view_fields(cls) if fields is None else fields
        for f in fields:
            field_id = camel_case(f.name)
            disabled = f.marker(Disabled)
            if disabled is not None or not action_guard.left_enabled(self, f):
                always = disabled is None or not disabled.value or not action_guard.left_enabled(self, f)
                rules.append(RuleRecord(
                    filter="true", action="SetDataValue", field_name=field_id,
                    field_attribute="disabled", expression="true" if always else disabled.value,
                ))
        if isinstance(instance, DisabledSupplier):
            # fields the form disables for this request (Java's DisabledSupplier → a disabled rule)
            for f in fields:
                if instance.is_disabled(f.name):
                    rules.append(RuleRecord(
                        filter="true", action="SetDataValue", field_name=camel_case(f.name),
                        field_attribute="disabled", expression="true",
                    ))
        for f in fields:
            field_id = camel_case(f.name)
            hidden = f.marker(Hidden)
            if hidden is not None and hidden.value:
                rules.append(RuleRecord(
                    filter="true", action="SetDataValue", field_name=field_id,
                    field_attribute="hidden", expression=hidden.value,
                ))
        if isinstance(instance, RuleSupplier):
            rules.extend(
                RuleRecord(
                    filter=r.filter, action=r.action, field_name=r.field_name,
                    field_attribute=r.field_attribute, value=r.value, expression=r.expression,
                    result=r.result, action_id=r.action_id,
                )
                for r in instance.rules()
            )
        return rules


def _capable(crud, gate: str) -> bool:
    """``crud.can_create()`` / ``can_edit()`` / ``can_delete()`` — True when the crud does not
    answer it (an object that is not a Crud); a gate that fails to run denies (fail closed)."""
    method = getattr(crud, gate, None)
    if not callable(method):
        return True
    try:
        return bool(method())
    except Exception:  # noqa: BLE001 - a broken gate denies rather than writes
        return False


def _unwrap_optional(t):
    import types
    import typing

    args = [a for a in typing.get_args(t) if a is not type(None)]
    if args and typing.get_origin(t) in (typing.Union, getattr(types, "UnionType", None)):
        return args[0]
    return t


def listing_data_type(t) -> str:
    """A LISTING column's dataType (Java: ColumnTypeMapper.getDataTypeForListingColumn): booleans
    are "bool", numbers keep their number-ness ("integer" / "number") so the renderers right-align
    them, dates and times say so ("date" / "dateTime" / "time") so the renderers write them in the
    UI's locale, and everything else — text, enums — is "string"."""
    import datetime as _dt

    from mateu_ui.uidl.listing import Bar

    t = _unwrap_optional(t)
    if t is ColumnAction:
        return "action"
    if t is ColumnActionGroup:
        return "actionGroup"
    if t is bool:
        return "bool"
    # a Bar is drawn as a block on its scale (Java's ColumnTypeMapper)
    if t is Bar:
        return "bar"
    if t is int:
        return "integer"
    if t in (float, Decimal):
        return "number"
    # datetime is a subclass of date: check it first
    if isinstance(t, type) and issubclass(t, _dt.datetime):
        return "dateTime"
    if isinstance(t, type) and issubclass(t, _dt.date):
        return "date"
    if isinstance(t, type) and issubclass(t, _dt.time):
        return "time"
    return "string"


#: Java's WeightEstimator.base, by stereotype first.
_STEREOTYPE_WEIGHTS = {
    "icon": 1.0, "combobox": 2.0, "select": 2.0, "link": 2.5, "image": 4.0,
    "html": 5.0, "richText": 5.0, "markdown": 5.0, "textarea": 5.0,
}


def column_weight(t, stereotype: str | None) -> float:
    """The display-width weight of a listing column (1u ≈ 76px), from the FINE type of its field —
    Java's WeightEstimator.base: icon/bool 1, integer 1.5, select/number/date 2, link/datetime 2.5,
    text 3, image 4, rich text 5."""
    if stereotype in _STEREOTYPE_WEIGHTS:
        return _STEREOTYPE_WEIGHTS[stereotype]
    t = _unwrap_optional(t)
    if t is bool:
        return 1.0
    if t is int:
        return 1.5
    if t is datetime:  # before date: a datetime IS a date
        return 2.5
    if t in (float, Decimal, date):
        return 2.0
    return 3.0


def sortable_type(t) -> bool:
    """Whether a column of this type sorts from its header (Java's ListingColumnBuilder.isSortable):
    text, numbers, booleans, enums, dates and times."""
    t = _unwrap_optional(t)
    return t in (str, int, float, bool, Decimal, date, datetime, time) or is_enum(t)


def history_label(cls, instance) -> str:
    """The History button's label: a view's own ``history_label()`` (Java's Crud.historyLabel),
    else "History"."""
    own = getattr(instance if instance is not None else cls, "history_label", None)
    if callable(own):
        try:
            label = own() if instance is not None else own(cls())
        except TypeError:
            label = None
        if label:
            return label
    return "History"


#: Java's FilterLayoutSelector thresholds.
_FILTERS_INLINE_WEIGHT = 4.0
_FILTERS_DRAWER_WEIGHT = 8.0
_FILTERS_DRAWER_COUNT = 6

_DATA_TYPE_WEIGHTS = {
    "bool": 1.0, "boolean": 1.0, "status": 1.5, "integer": 1.5,
    "number": 2.0, "date": 2.0, "money": 2.0, "dateTime": 2.5, "dateRange": 2.5,
}


def filter_weight(f) -> float:
    """Java's FilterLayoutSelector.filterWeight: the WeightEstimator base of the filter's type,
    ×1.5 for a date range (two pickers) or a list box."""
    meta = getattr(f, "metadata", f)
    stereotype = getattr(meta, "stereotype", None)
    data_type = getattr(meta, "data_type", None)
    base = _STEREOTYPE_WEIGHTS.get(stereotype or "") or _DATA_TYPE_WEIGHTS.get(data_type or "", 3.0)
    if data_type == "dateRange" or stereotype == "listBox":
        return base * 1.5
    return base


def select_filters_layout(searchable: bool, filters: list) -> str:
    """Java's FilterLayoutSelector.selectLayout: no filters or a light set (≤ 4u) inline, 6+
    filters or a heavy set (> 8u) in a drawer, else a popover."""
    if not filters:
        return "inline"
    total = sum(filter_weight(f) for f in filters)
    if total <= _FILTERS_INLINE_WEIGHT:
        return "inline"
    if len(filters) >= _FILTERS_DRAWER_COUNT or total > _FILTERS_DRAWER_WEIGHT:
        return "drawer"
    return "popover"


#: Java's WeightEstimator.PX_PER_UNIT.
_PX_PER_UNIT = 76.0


def parse_px(value: str | None) -> float:
    """Java's WeightEstimator.parsePx: a px width / 76, and 3.0 for anything else (``9rem``)."""
    if value is None:
        return 3.0
    try:
        return float(value.strip().lower().replace("px", "").strip()) / _PX_PER_UNIT
    except ValueError:
        return 3.0


def column_options(meta: GridColumnMeta, f) -> GridColumnMeta:
    """The options a reflected listing row field declares (Java's ListingColumnBuilder.getColumn):
    Priority() → priority/identifier; ColumnWidth() → a fixed width, flex-grow "0", the column's
    own text as its tooltip unless a Tooltip() names another field; Line(); Style(); Frozen() →
    frozen / frozen_to_end (3.4)."""
    update: dict = {}
    # a Status(mappings) field's cells are status chips (Java's ColumnTypeMapper)
    if f.has(StatusMarker):
        update["data_type"] = "status"
    priority = f.marker(Priority)
    if priority is not None:
        update["priority"] = priority.value
        update["identifier"] = bool(priority.identifier) or meta.identifier
    width = f.marker(ColumnWidth)
    if width is not None:
        update["width"] = width.value
        update["flex_grow"] = "0"
        if not meta.tooltip_path:
            update["tooltip_path"] = camel_case(f.name)
    line = f.marker(Line)
    if line is not None:
        update["line"] = line.value
    # Frozen(): the column stays in view at its edge while the table scrolls sideways (3.4)
    frozen = f.marker(Frozen)
    if frozen is not None:
        if FrozenEdge(frozen.value) is FrozenEdge.END:
            update["frozen_to_end"] = True
        else:
            update["frozen"] = True
    style = f.marker(Style)
    if style is not None and style.value:
        update["style"] = style.value
    # a Lookup() column draws its label (the row's <field>-label); the id stays the value (3.4)
    if f.has(Lookup):
        update["label_path"] = camel_case(f.name) + "-label"
    update.update(cell_rules(f))
    return meta.model_copy(update=update) if update else meta


def cell_rules(f) -> dict:
    """What a row field declares about drawing its cells, for a listing or a record's grid:
    IconFor(), the icon each value is drawn as; ToneWhen(), cell tones by rule (3.0.23)."""
    update: dict = {}
    icons = {
        m.value: IconSpec(icon=m.icon, tone=_blank_to_none(m.tone), label=_blank_to_none(m.label))
        for m in f.markers if isinstance(m, IconFor)
    }
    if icons:
        update["icons"] = icons
    rules = tone_rules([(m.expr, m.tone) for m in f.markers if isinstance(m, ToneWhen)])
    if rules:
        update["tone_when"] = rules
    return update


def _blank_to_none(s) -> str | None:
    return s.strip() if isinstance(s, str) and s.strip() else None


def tone_rules(pairs) -> list[ToneRule] | None:
    """Tone rules on the wire: None when there are none, blank expressions/tones dropped (Java's
    GridColumnMapper.mapToneRules)."""
    out = [
        ToneRule(expression=_blank_to_none(e), tone=_blank_to_none(t))
        for e, t in (pairs or [])
        if _blank_to_none(e) is not None and _blank_to_none(t) is not None
    ]
    return out or None


def listing_shape(row_type) -> dict:
    """What a row class says about its listing beyond the columns (3.0.23, Java's
    ListingSummarySpec + CrudlMapper): row tone rules (@tone_when), a SPAN grouping's display and
    parent columns (declared, else the group column alone) and the summary band's position."""
    if row_type is None:
        return {}
    out: dict = {}
    rows = tone_rules(getattr(row_type, "__mateu_tone_when__", None))
    if rows:
        out["row_tone_when"] = rows
    for f in view_fields(row_type):
        marker = f.marker(GroupBy)
        if marker is None:
            continue
        if marker.display is GroupDisplay.SPAN:
            out["group_display"] = "span"
            out["group_columns"] = [camel_case(c) for c in marker.columns] or [camel_case(f.name)]
        break
    declared = getattr(row_type, "__mateu_summary__", None)
    if declared is not None and getattr(declared[1], "value", None) == "bottom":
        out["summary_position"] = "bottom"
    return out


def listing_column(meta: GridColumnMeta, t, grouped: bool = False) -> GridColumnMeta:
    """What every LISTING column carries on Java's wire (ListingColumnBuilder + GridColumnMapper):
    a "regular" stereotype unless it declares one, resizable, sortable when its values have a
    natural order (unless the rows are grouped), sized to its content unless a width is fixed,
    right-aligned numbers and centred booleans, and its layout weight."""
    stereotype = meta.stereotype or "regular"
    align = None
    if meta.data_type in ("integer", "number", "money") or stereotype == "money":
        align = "end"
    elif meta.data_type == "bool":
        align = "center"
    return meta.model_copy(update={
        "stereotype": stereotype,
        "resizable": True,
        "sortable": not grouped and sortable_type(t),
        "auto_width": meta.auto_width or meta.width is None,
        "align": align,
        "weight": parse_px(meta.width) if meta.width else column_weight(t, meta.stereotype),
    })


def _with_main_filters(filters_type, filters: list) -> list:
    """MainFilter() on a filter field: the smart search bar shows it first (Java's
    PageListingBuilder: FormField.mainFilter)."""
    main = {camel_case(f.name): f.marker(MainFilter).folds_to_chip for f in view_fields(filters_type) if f.has(MainFilter)}
    if not main:
        return filters
    return [
        f.model_copy(update={"main_filter": True, "folds_to_chip": main[f.field_id]}) if f.field_id in main else f
        for f in filters
    ]


def declared_toc(*classes) -> bool | None:
    """The first ``@toc`` declared among ``classes`` (None = the renderer's auto rule) — what a
    record page built by hand carries (Java's DeclaredPageMetadata.toc)."""
    for cls in classes:
        value = getattr(cls, "__mateu_toc__", None) if cls is not None else None
        if value is not None:
            return value
    return None


#: what makes the list search again with its own filters
LISTING_CHANGED_EVENT = "mateu-crud:listing-changed"

#: the listings already told what of theirs is not drawn: once per class
WARNED_ABOUT: set[type] = set()


def _warn_of_what_is_not_drawn(cls) -> None:
    """Said once per class: what a page draws and a list with records does not."""
    if cls in WARNED_ABOUT:
        return
    WARNED_ABOUT.add(cls)
    log = logging.getLogger("mateu.sync")
    for name, fn in methods_with(cls, "__mateu_button__"):
        if not any(hasattr(fn, m) for m in ("__mateu_toolbar__", "__mateu_list_toolbar_button__",
                                            "__mateu_view_toolbar_button__")):
            log.warning("%s.%s is a @button and a listing with capabilities draws none: use @toolbar, or "
                        "@list_toolbar_button when it works on the selected rows", cls.__name__, name)
    for f in view_fields(cls):
        if f.has(HeaderBadge):
            log.warning("%s.%s is a HeaderBadge and a listing with capabilities draws none: use @kpi, or "
                        "implement SubtitleSupplier", cls.__name__, f.name)


def _bulk_bar(target) -> bool:
    """``bulk_bar()`` of a listing or crud."""
    return _asks(target, "bulk_bar")


def _asks(target, name: str, default: bool = False) -> bool:
    """What a yes/no method of a listing or crud answers (an instance, else a fresh one of the class);
    ``default`` when it has none, cannot be built or fails."""
    obj = target
    if isinstance(target, type):
        try:
            obj = target()
        except Exception:  # noqa: BLE001 — a class that cannot be built asks for nothing
            return default
    ask = getattr(obj, name, None)
    try:
        return bool(ask()) if callable(ask) else default
    except Exception:  # noqa: BLE001
        return default
