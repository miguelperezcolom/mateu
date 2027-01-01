"""Flat helper records outside the polymorphic unions: options, grid columns, menu items, KPIs, actions, triggers."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Literal

from pydantic import Field

from .base import Wire
from .components import RuleRecord
from .fields import RestDataSource

if TYPE_CHECKING:
    from .envelope import CustomEventRecord, UICommand


# ── Flat helper records (not part of the polymorphic unions) ────────────────────
class Button(Wire):
    label: str
    action_id: str
    type: str = "Button"
    disabled: bool = False
    button_style: str | None = None
    #: An icon drawn before / after the label (ButtonDto.iconOnLeft / iconOnRight).
    icon_on_left: str | None = None
    icon_on_right: str | None = None
    #: The button's colour theme (e.g. "error" on a crud's Delete) — mirrors ButtonDto.color.
    color: str | None = None
    #: The button's size (small | large…; None = the default) — mirrors ButtonDto.size.
    size: str | None = None
    #: Draws a separator before the button — mirrors ButtonDto.separatorBefore.
    separator_before: bool = False
    shortcut: str | None = None
    # a bulk action (@list_toolbar_button): the renderer disables the button while no row is
    # selected — on the BUTTON so no renderer has to look the advertised action up by id
    # (mirrors Java's ButtonDto.rowsSelectedRequired)
    rows_selected_required: bool = False
    #: A route the button NAVIGATES to on the client instead of running ``action_id`` (a
    #: RouteLink button) — mirrors ButtonDto.route.
    route: str | None = None
    #: The buttons behind this one's ▾ — a dropdown group (no action of its own) or a SPLIT button
    #: (``split``); mirrors ButtonDto.children.
    children: list["Button"] | None = None
    #: A SPLIT button: it runs its own action and its ▾ opens ``children`` (ButtonDto.split).
    split: bool = False
    #: The heading of the section the item belongs to inside its menu (ButtonDto.section).
    section: str | None = None
    #: Client expression: falsy → disabled (ButtonDto.enabledWhen; re-checked by the server).
    enabled_when: str | None = None
    #: Client expression: falsy → not drawn (ButtonDto.visibleWhen).
    visible_when: str | None = None
    #: ``${…}`` text shown while disabled (ButtonDto.disabledReason).
    disabled_reason: str | None = None
    #: ``${…}`` question asked before dispatching (ButtonDto.confirm).
    confirm: str | None = None


class Option(Wire):
    value: Any
    label: str
    description: str | None = None
    image: str | None = None
    image_style: str | None = None
    icon: str | None = None
    # sub-options of a hierarchical option set (tree selects); empty on flat lists
    children: list["Option"] = Field(default_factory=list)


class IconSpec(Wire):
    """The icon a listing cell is drawn as for one value (``IconFor()``; mirrors IconSpecDto):
    blank tone/label travel absent."""

    icon: str
    tone: str | None = None
    label: str | None = None


class ToneRule(Wire):
    """A tone rule of a listing cell or row (``ToneWhen()`` / ``@tone_when``; mirrors
    ToneRuleDto): the tone applies when the expression over the row holds."""

    expression: str
    tone: str


class GridColumnMeta(Wire):
    id: str
    label: str
    type: str = "GridColumn"
    #: The column's value type (string|integer|number|boolean|date|money) — drives the renderer's
    #: cell formatting. None on legacy crud columns.
    data_type: str | None = None
    stereotype: str | None = None
    #: Rich "primary" column (coherence-plan #6): the row field for the secondary caption line, and
    #: the one for the leading avatar/icon. Set only when stereotype == "primary".
    caption_path: str | None = None
    leading_path: str | None = None
    # Inline editing (class-level @inline_editing on the crud): the cell renders an in-place
    # editor (select|boolean|integer|number|date|datetime|text) and each commit dispatches the
    # crud's update-row action. editor_options carries a select editor's enum constants.
    editable: bool = False
    editor_type: str | None = None
    editor_options: list[Option] | None = None
    #: The Aggregate() function of the column — sum|avg|min|max|count — computed over the WHOLE
    #: filtered result set and shown in the listing's totals footer (and per group). None on
    #: non-aggregated columns (mirrors GridColumnDto.aggregate).
    aggregate: str | None = None
    #: Action dispatched when the cell is clicked — "view" on the first column of a
    #: Navigable/Editable listing makes its rows clickable (mirrors GridColumnDto.actionId).
    action_id: str | None = None
    #: The row field whose text the cell shows on hover (Tooltip("other_field") on the row field);
    #: None when the column declares none (mirrors GridColumnDto.tooltipPath).
    tooltip_path: str | None = None
    #: The column sizes to its content (header + widest cell) — true unless a width is fixed.
    auto_width: bool = False
    #: Cell alignment: "end" for numbers, "center" for booleans, None = start (mirrors
    #: GridColumnDto.align).
    align: str | None = None
    #: The user can resize the column (listing columns are; mirrors GridColumnDto.resizable).
    resizable: bool = False
    #: The column holding the row's identity (mirrors GridColumnDto.identifier).
    identifier: bool = False
    #: The header sorts: a listing column whose values have a natural order (text, numbers,
    #: booleans, enums, dates and times) unless the rows are grouped (mirrors
    #: GridColumnDto.sortable / Java's ListingColumnBuilder.isSortable).
    sortable: bool = False
    #: Display-width weight (1u ≈ 76px) the renderer's layout heuristics read (mirrors
    #: GridColumnDto.weight / Java's WeightEstimator).
    weight: float | None = None
    #: A fixed column width (e.g. "3rem"); None shares the remaining space.
    width: str | None = None
    #: flex-grow of the column ("0" for fixed/auto columns).
    #: The column stays put at the start edge while the grid scrolls sideways (GridColumnDto.frozen).
    frozen: bool = False
    #: The column stays put at the end edge while the grid scrolls sideways — Frozen(FrozenEdge.END)
    #: on the row field (GridColumnDto.frozenToEnd, since 3.4).
    frozen_to_end: bool = False
    flex_grow: str | None = None
    #: The column's priority (lower = more important) — Priority() on the row field (mirrors
    #: GridColumnDto.priority).
    priority: int | None = None
    #: The line of a multi-line list item the column goes on — Line() (mirrors GridColumnDto.line).
    line: int | None = None
    #: The column's own inline CSS — Style() on the row field (mirrors GridColumnDto.style).
    style: str | None = None
    #: The text of a button-stereotype cell (e.g. a grid field's "Edit" column).
    text: str | None = None
    #: value → badge tone (success|warning|danger|info|neutral) for a status cell, usually from a
    #: field type; a declared tone wins over the renderer's word heuristics. None when absent
    #: (mirrors GridColumnDto.tones).
    tones: dict[str, str] | None = None
    #: value → what it reads as: an enum column's labels (enum_label), the same as its options.
    #: Display only — rows keep the raw member name. None for any other column (mirrors
    #: GridColumnDto.valueLabels).
    value_labels: dict[str, str] | None = None
    #: value → the icon the cell is drawn as (IconFor() markers); None when none (mirrors
    #: GridColumnDto.icons, since 3.0.23).
    icons: dict[str, IconSpec] | None = None
    #: The cell's tone rules (ToneWhen() markers, in order); None when none (mirrors
    #: GridColumnDto.toneWhen, since 3.0.23).
    tone_when: list[ToneRule] | None = None
    #: A Lookup() column: the row key with the text to draw (its label, ``<field>-label``); the id
    #: stays the value. None for any other column (mirrors GridColumnDto.labelPath, since 3.4).
    label_path: str | None = None


class GridColumn(Wire):
    """A grid column travels as a client-side component whose metadata is the column (mirrors
    Java, where a column is a ClientSideComponentDto with GridColumnDto metadata)."""

    type: Literal["ClientSide"] = "ClientSide"
    metadata: GridColumnMeta
    id: str | None = None
    #: The column component's style: the column's own (Java's GridColumnMapper hands the column
    #: style to the component too).
    style: str | None = None

    def model_post_init(self, __context) -> None:  # noqa: D401 - pydantic hook
        if self.style is None and self.metadata.style:
            object.__setattr__(self, "style", self.metadata.style)


class MenuItem(Wire):
    label: str
    route: str
    server_side_type: str
    consumed_route: str = ""
    #: The bare route relative to the mount (what the app declared, e.g. "/a"); ``route`` is the
    #: absolute route (mount + path). Mirrors MenuOptionDto.path.
    path: str = ""
    #: The mount base path this option lives under (mirrors MenuOptionDto.uriPrefix).
    uri_prefix: str = ""
    action_id: str | None = None
    separator: bool = False
    visible: bool = True
    #: The option the request route names (a record master's open tab — mirrors
    #: MenuOptionDto.selected).
    selected: bool = False
    submenus: list["MenuItem"] = Field(default_factory=list)
    #: Federated entry (@remote_menu): the frontend fetches the remote backend's menu from
    #: base_url and mounts its views under this option.
    remote: bool = False
    base_url: str | None = None
    #: Inline the remote entries at this level instead of nesting under label.
    explode: bool = False
    #: A remote section only: the route prefix the remote's screens live under, as far as the shell
    #: can tell before the remote answers — its own path, without the groups the shell nests it in
    #: (mirrors MenuOptionDto.routePrefix).
    route_prefix: str | None = None
    #: A remote section only: True when the shell DECLARED the label, which then wins over the one
    #: the remote answers with (mirrors MenuOptionDto.shellLabel).
    shell_label: bool = False
    #: A rule leaf (mirrors MenuOptionDto.rules): a menu entry that RUNS client-side rules when
    #: clicked instead of navigating. Non-empty only for a Rule / list[Rule] menu entry; a route
    #: leaf leaves it empty.
    rules: list["RuleRecord"] = Field(default_factory=list)
    #: The entry's icon (e.g. "vaadin:calendar"), shown on its card (mirrors MenuOptionDto.icon).
    icon: str | None = None
    #: The entry's description — the text of a card (mirrors MenuOptionDto.description).
    description: str | None = None
    #: A GROUP that opens as a panel of cards ("cards") instead of the usual list (None). Its
    #: entries are the cards; each entry's own submenus are the card's actions (mirrors
    #: MenuOptionDto.display).
    display: str | None = None
    #: The image of an entry shown as a card (a URL or a data URI); None for none (mirrors
    #: MenuOptionDto.image).
    image: str | None = None


class Kpi(Wire):
    # The wire discriminator is "KPIDto" and the value member is "text" (mirrors Java's KPIDto).
    type: Literal["KPIDto"] = "KPIDto"
    title: str
    text: str
    icon: str | None = None
    color: str | None = None
    #: info, success, warning or danger; None for none (Java's KPIDto.tone).
    tone: str | None = None
    #: date, dateTime, time or money: ``text`` is a plain value the client writes in the UI's locale;
    #: None for a text to show as it comes (Java's KPIDto.dataType).
    data_type: str | None = None
    #: The amount's own locale; None for the UI's (Java's KPIDto.locale).
    locale: str | None = None


class Fab(Wire):
    icon: str
    action_id: str
    label: str | None = None
    #: Sort key only: FABs travel already in order, and Java's FabDto has no such member.
    order: int = Field(default=0, exclude=True)
    #: The button emphasis (Java's FabDto.buttonStyle, "primary" for a FAB).
    button_style: str = "primary"
    #: The FAB's id (a data-declared FAB carries its action id here, like Java's FabDto.id).
    id: str | None = None


class PeerNav(Wire):
    #: Lateral navigation across peer objects — the previous/next arrows in the page header (the
    #: Oracle Redwood "next/previous object" element). A None route on a side hides that arrow.
    prev_label: str | None = None
    prev_route: str | None = None
    next_label: str | None = None
    next_route: str | None = None


class RecordSwitcherRecord(Wire):
    """The record/context switcher of the page header (mirrors ``io.mateu.dtos.RecordSwitcherDto``,
    the Redwood selectObject/selectContext element). Picking an option dispatches ``action_id``
    with the picked value in the ``_record`` parameter. ``type``: "object" | "context"."""

    options: list[Option] = Field(default_factory=list)
    value: str | None = None
    type: str = "object"
    label: str | None = None
    searchable: bool = False
    disabled: bool = False
    action_id: str = "_switchRecord"
    #: Where the client fetches the options from (a catalogue ref or an inline endpoint), like a
    #: field's options source; None when the options are inline.
    options_source: "RestDataSource | None" = None
    #: When set, a pick navigates here (interpolated with ``${state._record}`` = the picked value)
    #: instead of dispatching ``action_id``.
    route: str | None = None


class Banner(Wire):
    theme: str
    title: str | None = None
    description: str | None = None
    has_icon: bool = True
    has_close_button: bool = False
    timeout_seconds: int = 0


class Badge(Wire):
    #: BadgeDto is a ComponentMetadataDto: Jackson writes its discriminator
    type: Literal["Badge"] = "Badge"
    text: str
    color: str
    primary: bool = False
    small: bool = False
    pill: bool = True


class Action(Wire):
    id: str
    validation_required: bool = True
    # Field names mirror io.mateu.dtos.ActionDto: the frontend blocks a rows_selected_required
    # action while the grid selection is empty, and bubble lets the event reach the enclosing
    # crud component.
    confirmation_required: bool = False
    rows_selected_required: bool = False
    bubble: bool = False
    #: Comma-separated ids of the fields to validate before the action runs (a list field's
    #: row editor validates the row's constrained fields; mirrors ActionDto.fieldsToValidate).
    fields_to_validate: str | None = None
    #: The keyboard shortcut that runs this action (``ctrl+s``): the web client scans the
    #: component's ACTIONS for it, not the buttons (mirrors io.mateu.dtos.ActionDto.shortcut).
    shortcut: str | None = None
    # Client-side request ceiling in ms; 0 keeps the client default (60s). One global timeout
    # cannot serve both a type-ahead lookup and a report export.
    timeout_millis: int = 0
    # Declares that re-sending this action cannot apply the same change twice, so the client may
    # retry it by itself after a transient failure. Only for reads or naturally idempotent
    # writes: after a timeout the client cannot know whether the server processed the request.
    idempotent: bool = False
    #: Makes this action call an arbitrary (non-Mateu) REST endpoint CLIENT-SIDE instead of
    #: dispatching to the Mateu server (@rest_action); None for normal actions (mirrors
    #: io.mateu.dtos.ActionDto.restAction).
    rest_action: "RestAction | None" = None
    #: A declared client-side flow lowered to the wire commands the client applies with no server
    #: round trip (an action-catalogue entry's steps); None for a normal server-dispatched action
    #: (mirrors io.mateu.dtos.ActionDto.commands).
    commands: "list[UICommand] | None" = None
    #: Runs without the busy veil / double-submit lock (mirrors ActionDto.background).
    background: bool = False
    #: The client calls the streaming (SSE) endpoint — a LongTask answer (ActionDto.sse).
    sse: bool = False
    #: The confirmation dialog's texts; None = the renderer's own wording.
    confirmation_texts: "ConfirmationTextsRecord | None" = None
    #: The confirmation dialog's title when ``confirmation_texts`` has none (ActionDto.modalTitle).
    modal_title: str | None = Field(default=None, exclude_if=lambda v: v is None)
    #: A link: the client navigates there instead of calling the server (ActionDto.href).
    href: str | None = None
    #: Client JavaScript to run (only when the page opts into RunJS; ActionDto.js).
    js: str | None = None
    #: A browser custom event dispatched instead of a server call (ActionDto.customEvent).
    custom_event: "CustomEventRecord | None" = None
    #: ``"queue"`` when the native app may keep the action in its offline send queue and send it
    #: later with an Idempotency-Key; None = fail while offline (ActionDto.offline). Experimental.
    offline: str | None = None
    #: What the pressed button says while the action runs (a spinner is always shown inside it);
    #: None keeps the button's own label (ActionDto.busyLabel). Experimental (busy button, 3.2).
    busy_label: str | None = None


class ConfirmationTextsRecord(Wire):
    """Mirrors ``io.mateu.dtos.ConfirmationTextsDto``."""

    title: str | None = None
    message: str | None = None
    confirmation_text: str | None = None
    denial_text: str | None = None


class RestAction(Wire):
    """Descriptor for a button that calls an arbitrary (non-Mateu) REST endpoint CLIENT-SIDE
    (mirrors ``io.mateu.dtos.RestActionDto``): the renderer fetches ``source`` directly, shows
    ``success_message`` as a toast on a 2xx response and — when ``result_path`` is set — merges the
    object at that path in the JSON response into the form state."""

    source: "RestDataSource"
    success_message: str | None = None
    result_path: str | None = None
    #: Where the client navigates after a successful call — a TEMPLATE (``people/${state.id}``)
    #: resolved after the response merges into the state (mirrors RestActionDto.successRoute).
    success_route: str | None = None
    #: The call runs once per selected listing row (mirrors RestActionDto.forEachSelectedRow).
    for_each_selected_row: bool = False


class Trigger(Wire):
    type: str
    action_id: str
    #: How many times the trigger fires (an OnLoad search runs once); 0 = unlimited (mirrors
    #: TriggerDto.times).
    times: int = 0


class CustomTrigger(Wire):
    """A trigger that fires ``action_id`` when a named custom event is received (mirrors
    ``OnCustomEventTriggerDto``). The event travels as ``eventName``, the member every renderer
    reads (filled from ``event`` when omitted); ``event`` itself is not serialised — until
    3.0-alpha.426 the port sent only ``event``, which no renderer reads, so its subscriptions
    listened to nothing."""

    event: str = Field(exclude=True)
    action_id: str
    type: str = "OnCustomEvent"
    event_name: str | None = None
    #: DOCUMENT (the global bus, @subscribe_to's default) | COMPONENT (filtered by ``from``) | SELF.
    source: str = "DOCUMENT"
    from_: str | None = Field(default=None, alias="from")
    condition: str | None = None

    def model_post_init(self, __context: Any) -> None:
        if self.event_name is None:
            self.event_name = self.event


class OnLoadTrigger(Wire):
    """Runs ``action_id`` when the view loads — once, or every ``timeout_millis`` up to ``times``
    times (0 = unbounded): the periodic refresh (mirrors ``OnLoadTriggerDto``)."""

    type: str = "OnLoad"
    action_id: str
    timeout_millis: int = 0
    times: int = 1
    condition: str | None = None
    background: bool = False


class OnSuccessTrigger(Wire):
    """Runs ``action_id`` after ``called_action_id`` succeeds — after ``timeout_millis`` when set:
    chained actions and polls (mirrors ``OnSuccessTriggerDto``)."""

    type: str = "OnSuccess"
    action_id: str
    called_action_id: str | None = None
    condition: str | None = None
    timeout_millis: int = 0
    background: bool = False


class OnErrorTrigger(Wire):
    """Runs ``action_id`` after ``called_action_id`` fails (mirrors ``OnErrorTriggerDto``)."""

    type: str = "OnError"
    action_id: str
    called_action_id: str | None = None
    condition: str | None = None


class OnValueChangeTrigger(Wire):
    """Runs ``action_id`` when the field ``property_name`` (any field when blank) changes (mirrors
    ``OnValueChangeTriggerDto``)."""

    type: str = "OnValueChange"
    action_id: str
    property_name: str | None = None
    condition: str | None = None
