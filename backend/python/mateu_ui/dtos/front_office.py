"""Front-office components: EntityHeader, Meter, StatusList, ActionPanel, MatrixGrid, Map, TaskQueue, OfferCard, Ledger, ..."""

from __future__ import annotations

from typing import (
    TYPE_CHECKING,
    Any,
    Literal,
)

from pydantic import Field, model_serializer

from .base import Wire

if TYPE_CHECKING:  # resolved when the package rebuilds its models (dtos/__init__.py)
    from .records import ConfirmationTextsRecord


class ChipRecord(Wire):
    """A small colored chip (mirrors ``ChipDto``); badge palette colors."""

    label: str | None = None
    color: str | None = None


class FactRecord(Wire):
    """A label-over-value pair (mirrors ``FactDto``). The action members are OMITTED from the JSON
    when absent (as Java/.NET do), so a display-only fact keeps its ``{"label", "value"}`` wire."""

    label: str | None = None
    value: str | None = None
    action_id: str | None = None
    icon: str | None = None
    action_label: str | None = None
    parameters: dict[str, Any] | None = None

    @model_serializer(mode="wrap")
    def _omit_absent_action(self, handler):
        data = handler(self)
        for key in ("action_id", "actionId", "icon", "action_label", "actionLabel", "parameters"):
            if key in data and data[key] in (None, {}):
                del data[key]
        return data


class EntityHeaderMetadata(Wire):
    """Entity-header metadata: identity + facts + highlighted metric (mirrors ``EntityHeaderDto``)."""

    type: Literal["EntityHeader"] = "EntityHeader"
    title: str | None = None
    badges: list[ChipRecord] = Field(default_factory=list)
    subtitle: str | None = None
    facts: list[FactRecord] = Field(default_factory=list)
    metric_label: str | None = None
    metric_value: str | None = None
    metric_caption: str | None = None


class MeterMetadata(Wire):
    """Meter metadata: consumption vs limit with thresholds (mirrors ``MeterDto``)."""

    type: Literal["Meter"] = "Meter"
    label: str | None = None
    value: float | None = None
    max: float | None = None
    unit: str | None = None
    caption: str | None = None
    warn_at: float | None = None
    danger_at: float | None = None


class TaskProgressMetadata(Wire):
    """Task-progress metadata: done/total pills + CTA (mirrors ``TaskProgressDto``)."""

    type: Literal["TaskProgress"] = "TaskProgress"
    label: str | None = None
    total: int = 0
    done: int = 0
    action_label: str | None = None
    action_id: str | None = None


class StatusItemRecord(Wire):
    """One status-list row (mirrors ``StatusItemDto``)."""

    id: str | None = None
    icon: str | None = None
    avatar: str | None = None
    title: str | None = None
    description: str | None = None
    status: str | None = None
    status_color: str | None = None
    action_label: str | None = None
    action_id: str | None = None


class StatusListMetadata(Wire):
    """Status-list metadata: icon/text rows with status chip or action (mirrors ``StatusListDto``)."""

    type: Literal["StatusList"] = "StatusList"
    items: list[StatusItemRecord] = Field(default_factory=list)
    compact: bool = False
    frameless: bool = False
    row_action_id: str | None = None


class BulletedListMetadata(Wire):
    """Plain bulleted list (``<ul>``) of text items (mirrors ``BulletedListDto``)."""

    type: Literal["BulletedList"] = "BulletedList"
    items: list[str] = Field(default_factory=list)


class ActionPanelItemRecord(Wire):
    """One action of an action panel (mirrors ``ActionPanelItemDto``)."""

    label: str | None = None
    action_id: str | None = None
    parameters: dict[str, object] | None = None
    count: int | None = None
    populated: bool = False
    disabled: bool = False


class ActionPanelCategoryRecord(Wire):
    """A column of an action panel (mirrors ``ActionPanelCategoryDto``)."""

    title: str | None = None
    actions: list[ActionPanelItemRecord] = Field(default_factory=list)


class ActionPanelMetadata(Wire):
    """Categorised action panel ("I want to…") (mirrors ``ActionPanelDto``)."""

    type: Literal["ActionPanel"] = "ActionPanel"
    # the trigger's label; an inline link cloud's optional heading (None = no heading)
    label: str | None = "I want to…"
    shortcut: str | None = None
    categories: list[ActionPanelCategoryRecord] = Field(default_factory=list)
    max_per_category: int = 10
    hide_unpopulated_toggle: bool = False
    #: drawn in the page as a link cloud instead of behind a trigger (omitted when false)
    inline: bool = False
    #: the link cloud's columns (inline only, defaulted to 3 by the mapper; omitted when 0)
    columns: int = 0
    #: An action answered with it (a listing row's "Actions…"): it opens at once, without its
    #: trigger, and closing it removes it.
    overlay: bool = False

    @model_serializer(mode="wrap")
    def _omit_inline_defaults(self, handler):
        data = handler(self)
        if not data.get("inline", True):
            data.pop("inline", None)
        if data.get("columns", 1) == 0:
            data.pop("columns", None)
        return data


class MergeRecordRecord(Wire):
    """A column of a record merge (mirrors ``MergeRecordDto``)."""

    id: str | None = None
    label: str | None = None
    caption: str | None = None


class MergeFieldRecord(Wire):
    """A row of a record merge: one value per record (mirrors ``MergeFieldDto``)."""

    field_id: str | None = None
    label: str | None = None
    values: list[object] = Field(default_factory=list)
    chosen: str | None = None
    editable: bool = False
    differs: bool = False


class RecordMergeMetadata(Wire):
    """Compare and merge: records side by side, a pick per field (mirrors ``RecordMergeDto``)."""

    type: Literal["RecordMerge"] = "RecordMerge"
    title: str | None = None
    records: list[MergeRecordRecord] = Field(default_factory=list)
    fields: list[MergeFieldRecord] = Field(default_factory=list)
    merge_action_id: str | None = None
    merge_label: str = "Merge"
    parameters: dict[str, object] | None = None
    differences_only: bool = False


class MatrixEditorRecord(Wire):
    """How a matrix-grid cell is edited (mirrors ``MatrixEditorDto``)."""

    type: str = "text"
    min: float | None = None
    max: float | None = None
    step: float | None = None


class MatrixColumnRecord(Wire):
    """A matrix-grid column (mirrors ``MatrixColumnDto``)."""

    id: str | None = None
    label: str | None = None
    group: str | None = None
    tone: str | None = None
    past: bool = False
    editor: MatrixEditorRecord | None = None


class MatrixCellRecord(Wire):
    """A matrix-grid cell (mirrors ``MatrixCellDto``)."""

    value: str = ""
    tone: str | None = None
    link: bool = False
    mark: str | None = None
    icon: str | None = None
    tooltip: str | None = None
    disabled: bool = False
    past: bool = False
    #: the value in each layer, by layer id (3.4); None for a grid without layers
    values: dict[str, str] | None = None


class MatrixLayerRecord(Wire):
    """A layer of a matrix grid: one of the values each cell holds (mirrors ``MatrixLayerDto``)."""

    id: str | None = None
    label: str | None = None
    editable: bool = False
    hidden: bool = False
    editor: MatrixEditorRecord | None = None


class MatrixRowRecord(Wire):
    """A matrix-grid row (mirrors ``MatrixRowDto``)."""

    id: str | None = None
    label: str | None = None
    cells: list[MatrixCellRecord] = Field(default_factory=list)
    editable: bool = False
    emphasis: bool = False
    children: list["MatrixRowRecord"] = Field(default_factory=list)
    collapsed: bool = False
    editor: MatrixEditorRecord | None = None
    attributes: dict[str, str] = Field(default_factory=dict)


class MatrixSectionRecord(Wire):
    """A collapsible matrix-grid section (mirrors ``MatrixSectionDto``)."""

    id: str | None = None
    title: str | None = None
    collapsed: bool = False
    rows: list[MatrixRowRecord] = Field(default_factory=list)
    header: str | None = None


class MatrixSelectionActionRecord(Wire):
    """An action of a matrix grid's selection bar (mirrors ``MatrixSelectionActionDto``)."""

    action_id: str | None = None
    label: str | None = None
    icon: str | None = None
    #: fixed parameters sent with the selection; None when there are none
    parameters: dict[str, Any] | None = None
    #: the menu it is an item of; None for a button of its own
    group: str | None = None
    #: the question asked before it runs; None to run at once
    confirmation: ConfirmationTextsRecord | None = None


class MatrixToneRuleRecord(Wire):
    """A client-evaluated tone rule of a matrix grid (mirrors ``MatrixToneRuleDto``)."""

    when: str | None = None
    tone: str | None = None


class MatrixLegendItemRecord(Wire):
    """A legend entry of a matrix grid (mirrors ``MatrixLegendItemDto``)."""

    label: str | None = None
    tone: str | None = None
    kind: str | None = None


class MatrixGridMetadata(Wire):
    """Matrix grid: rows × columns in collapsible sections (mirrors ``MatrixGridDto``)."""

    type: Literal["MatrixGrid"] = "MatrixGrid"
    row_header_label: str | None = None
    columns: list[MatrixColumnRecord] = Field(default_factory=list)
    sections: list[MatrixSectionRecord] = Field(default_factory=list)
    cell_action_id: str | None = None
    edit_action_id: str | None = None
    selection: str | None = None
    selection_actions: list[MatrixSelectionActionRecord] = Field(default_factory=list)
    selection_action_id: str | None = None
    edit_mode: str | None = None
    tone_rules: list[MatrixToneRuleRecord] = Field(default_factory=list)
    legend: list[MatrixLegendItemRecord] = Field(default_factory=list)
    row_filter: bool = False
    attribute_columns: list[MatrixColumnRecord] = Field(default_factory=list)
    add_column_action_id: str | None = None
    add_column_label: str | None = None
    #: the layers a cell's values are in (3.4); empty: one value per cell
    layers: list[MatrixLayerRecord] = Field(default_factory=list)
    #: the action « / » run to page the date window (3.4); None: no paging
    window_action_id: str | None = None
    window_start: str | None = None
    window_label: str | None = None


class MapMarkerRecord(Wire):
    """One point on a map (mirrors ``MapMarkerDto``)."""

    id: str | None = None
    latitude: float = 0.0
    longitude: float = 0.0
    label: str | None = None
    description: str | None = None
    color: str | None = None


class MapMetadata(Wire):
    """Street map: centre (``"lat, lon"``), zoom, markers and the action a marker click runs with
    ``{"_markerId"}`` (mirrors ``MapDto``)."""

    type: Literal["Map"] = "Map"
    position: str | None = None
    zoom: str | None = None
    markers: list[MapMarkerRecord] = Field(default_factory=list)
    marker_action_id: str | None = None
    tile_url: str | None = None
    attribution: str | None = None


class DropZoneMetadata(Wire):
    """A drop target for dragged listing rows; its content travels as the component's children
    (mirrors ``DropZoneDto``)."""

    type: Literal["DropZone"] = "DropZone"
    accept: str | None = None
    action_id: str | None = None
    parameters: dict[str, Any] = Field(default_factory=dict)
    title: str | None = None
    subtitle: str | None = None


class QueueItemRecord(Wire):
    """One task-queue card (mirrors ``QueueItemDto``)."""

    id: str | None = None
    title: str | None = None
    caption: str | None = None
    badges: list[ChipRecord] = Field(default_factory=list)
    selected: bool = False
    #: An optional button on the card (``actionLabel`` + ``actionId``), dispatched with
    #: ``{"_item": id}`` — e.g. "Claim" on a team queue's card (QueueItemDto.actionLabel/actionId).
    action_label: str | None = None
    action_id: str | None = None


class QueueGroupRecord(Wire):
    """A labeled task-queue group (mirrors ``QueueGroupDto``)."""

    label: str | None = None
    items: list[QueueItemRecord] = Field(default_factory=list)


class TaskQueueMetadata(Wire):
    """Task-queue metadata: grouped work-queue rail (mirrors ``TaskQueueDto``)."""

    type: Literal["TaskQueue"] = "TaskQueue"
    action_id: str | None = None
    groups: list[QueueGroupRecord] = Field(default_factory=list)


class ResourceItemRecord(Wire):
    """One resource-grid cell (mirrors ``ResourceItemDto``)."""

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


class ResourceGridMetadata(Wire):
    """Resource-grid metadata: availability/selection grid (mirrors ``ResourceGridDto``)."""

    type: Literal["ResourceGrid"] = "ResourceGrid"
    action_id: str | None = None
    columns: int = 0
    recommended_label: str | None = None
    items: list[ResourceItemRecord] = Field(default_factory=list)


class OfferCardMetadata(Wire):
    """Offer-card metadata: current vs upgrade offer (mirrors ``OfferCardDto``)."""

    type: Literal["OfferCard"] = "OfferCard"
    tag: str | None = None
    title: str | None = None
    subtitle: str | None = None
    image: str | None = None
    features: list[str] = Field(default_factory=list)
    price_label: str | None = None
    action_label: str | None = None
    action_id: str | None = None
    current: bool = False
    current_label: str | None = None
    added: bool = False
    added_label: str | None = None


class AddOnRecord(Wire):
    """One priced extra (mirrors ``AddOnDto``)."""

    id: str | None = None
    icon: str | None = None
    title: str | None = None
    description: str | None = None
    price: float | None = None
    unit: str | None = None
    included_label: str | None = None
    added: bool = False


class AddOnPickerMetadata(Wire):
    """Add-on-picker metadata: priced extras with running total (mirrors ``AddOnPickerDto``)."""

    type: Literal["AddOnPicker"] = "AddOnPicker"
    total_label: str | None = None
    currency: str | None = None
    action_id: str | None = None
    items: list[AddOnRecord] = Field(default_factory=list)


class LedgerLineRecord(Wire):
    """One folio line (mirrors ``LedgerLineDto``)."""

    concept: str | None = None
    amount: float | None = None
    included: bool = False
    included_label: str | None = None


class LedgerMetadata(Wire):
    """Ledger metadata: folio breakdown with total (mirrors ``LedgerDto``)."""

    type: Literal["Ledger"] = "Ledger"
    currency: str | None = None
    total_label: str | None = None
    lines: list[LedgerLineRecord] = Field(default_factory=list)
    total: float | None = None


class PaymentMethodRecord(Wire):
    """One payment method (mirrors ``PaymentMethodDto``)."""

    id: str | None = None
    label: str | None = None


class PaymentPickerMetadata(Wire):
    """Payment-picker metadata: method + context + confirm CTA (mirrors ``PaymentPickerDto``)."""

    type: Literal["PaymentPicker"] = "PaymentPicker"
    action_id: str | None = None
    method_action_id: str | None = None
    methods: list[PaymentMethodRecord] = Field(default_factory=list)
    selected: str | None = None
    context_label: str | None = None
    context_value: str | None = None
    confirm_label: str | None = None


class ProcessItemRecord(Wire):
    """One monitored process (mirrors ``ProcessItemDto``); ``status``: ok|warning|error."""

    id: str | None = None
    name: str | None = None
    systems: list[str] = Field(default_factory=list)
    ok: int = 0
    warnings: int = 0
    errors: int = 0
    status: str | None = None
    action_label: str | None = None
    action_id: str | None = None


class ProcessMonitorMetadata(Wire):
    """Process-monitor metadata: automation processes with health + fix action (mirrors
    ``ProcessMonitorDto``)."""

    type: Literal["ProcessMonitor"] = "ProcessMonitor"
    items: list[ProcessItemRecord] = Field(default_factory=list)
