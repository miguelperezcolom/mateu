"""Turns an annotated Python view instance into the Mateu component tree (App->Page->Card->...->FormField).
The Python port of C#'s ReflectionMapper.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping

from ...uidl.row_actions import ROW_ACTION_TYPES, to_wire
from .. import row_buttons
from ._common import (  # noqa: F401 - the public import path of every helper
    AccordionLayoutMetadata,
    AccordionPanelMetadata,
    Action,
    ActionPanelCategoryRecord,
    ActionPanelItemRecord,
    ActionPanelMetadata,
    AddOnPickerMetadata,
    AddOnRecord,
    Aggregate,
    AnchorMetadata,
    Any,
    AppActionsSupplier,
    AppContextSelector,
    AppHeaderAction,
    AppMetadata,
    AppSupplier,
    Aside,
    Audience,
    Badge,
    Banner,
    BulletedList,
    BulletedListMetadata,
    Button,
    ButtonMetadata,
    COMPACT_STYLE,
    CalendarDayRecord,
    CalendarEventRecord,
    CalendarMetadata,
    CalloutCardMetadata,
    CardMetadata,
    ChecklistItemRecord,
    ChecklistMetadata,
    ChipRecord,
    ClientSideComponent,
    CommentRecord,
    CommentThreadMetadata,
    ComparisonCardMetadata,
    ComponentTreeSupplier,
    ContentLayoutMetadata,
    ContextVar,
    Creatable,
    Crud,
    CrudMetadata,
    CustomComponentMetadata,
    CustomTrigger,
    Dashboard,
    DashboardLayoutMetadata,
    DashboardPanelMetadata,
    DateRange,
    Decimal,
    Deletable,
    DialogMetadata,
    Disabled,
    DisabledUnless,
    DivMetadata,
    DrawerMetadata,
    DropZoneMetadata,
    Editable,
    EmptyStateMetadata,
    EntityHeaderMetadata,
    Enum,
    EyesOnly,
    Fab,
    FactRecord,
    FaqItemRecord,
    FaqMetadata,
    FeatureGridMetadata,
    FeatureRecord,
    FileItemRecord,
    FileListMetadata,
    FileUpload,
    Filterable,
    Foldout,
    FoldoutLayoutMetadata,
    FoldoutNavigationWire,
    FoldoutPanelInfo,
    FormFieldMetadata,
    FormLayoutMetadata,
    FormRowMetadata,
    FormSectionMetadata,
    FunnelMetadata,
    FunnelStageRecord,
    GanttMetadata,
    GanttTaskRecord,
    GlobalSearchSupplier,
    GridColumn,
    GridColumnMeta,
    GroupBy,
    HeaderBadge,
    HeatCellRecord,
    HeatmapMetadata,
    HeroSearch,
    HeroSectionMetadata,
    Hidden,
    HorizontalLayoutMetadata,
    InlineEditing,
    ItemOverview,
    KanbanCardRecord,
    KanbanColumnRecord,
    KanbanMetadata,
    Kpi,
    KpiMarker,
    Label,
    LedgerLineRecord,
    LedgerMetadata,
    LinkSupplier,
    LinkTo,
    Listing,
    Lookup,
    MapMarkerRecord,
    MapMetadata,
    MatrixCellRecord,
    MatrixColumnRecord,
    MatrixGridMetadata,
    MatrixRowRecord,
    MatrixSectionRecord,
    MenuItem,
    MenuSupplier,
    MeterMetadata,
    MetricCardMetadata,
    MicroFrontendMetadata,
    Money,
    Multiline,
    NavLinkRecord,
    Navigable,
    NoticeMetadata,
    NotificationsSupplier,
    NumberRange,
    OfferCardMetadata,
    OnRowSelected,
    Option,
    OrgChartMetadata,
    OrgNodeRecord,
    PageMetadata,
    PairRecord,
    Panel,
    Password,
    PaymentMethodRecord,
    PaymentPickerMetadata,
    PeerNav,
    PeerNavigationSupplier,
    PhotoCapture,
    PlainText,
    PlanningBlockRecord,
    PlanningBoardMetadata,
    PlanningResourceRecord,
    PopoverMetadata,
    PricingPlanRecord,
    PricingTableMetadata,
    PrimaryColumn,
    ProcessItemRecord,
    ProcessMonitorMetadata,
    ProgressBarMetadata,
    ProgressStepsMetadata,
    QueueGroupRecord,
    QueueItemRecord,
    RangeFilter,
    ReadOnly,
    ReadOnlyUnless,
    RemoteCoordinates,
    Required,
    ResourceGridMetadata,
    ResourceItemRecord,
    ResponsiveGridMetadata,
    RestAction,
    RestDataSource,
    RestOptions,
    RowStatus,
    Rule,
    RuleRecord,
    RuleSupplier,
    ScoreboardMetadata,
    Searchable,
    Section,
    Selector,
    SeparatorBefore,
    SeparatorMetadata,
    ServerSideComponent,
    Signature,
    SkeletonMetadata,
    SmartSearchPage,
    StatMetadata,
    StatusItemRecord,
    StatusListMetadata,
    Step,
    StepRecord,
    Stereotype,
    Tab,
    TabLayoutMetadata,
    TabMetadata,
    TaskProgressMetadata,
    TaskQueueMetadata,
    TestimonialRecord,
    TestimonialsMetadata,
    TextMetadata,
    TimelineItemRecord,
    TimelineMetadata,
    Timestamp,
    Tooltip,
    Translator,
    TreeSelect,
    TrendChartMetadata,
    Trigger,
    TypeVar,
    UseRadioButtons,
    VerticalLayoutMetadata,
    Welcome,
    _current_audience,
    _generic_class,
    _id,
    _log,
    _resolved_generic_args,
    _row_cell,
    camel_case,
    capabilities,
    capability_class,
    class_flag,
    crud_element_type,
    dataclasses,
    date,
    datetime,
    enum_label,
    enum_set_element_type,
    filterable_filters_type,
    fluent,
    for_current_audience,
    format_value,
    get_args,
    get_origin,
    get_type_hints,
    humanize,
    humanize_constant,
    is_enum,
    labels_aside_inference,
    layout_inference,
    listing_row_type,
    listing_types,
    logging,
    methods_with,
    normalize,
    page_inference,
    page_type_of,
    resolve_action,
    set_current_audience,
    set_current_translate,
    type_name,
    uuid,
    view_fields,
    with_action_options,
)
from ._base import MixinBase
from mateu_ui.uidl.markers import Avatar as PageAvatar, Footer as PageFooter, Header as PageHeader
from .crud_modes import hidden_in_current_form
from .app import AppMapperMixin
from .view import ViewMapperMixin
from .archetypes import ArchetypeMapperMixin
from .components import ComponentMapperMixin
from .more_components import MoreComponentsMapperMixin
from .decorations import DecorationMapperMixin
from .wizard import WizardMapperMixin
from .crud import CrudMapperMixin
from .layout import LayoutMapperMixin
from .fields import FieldMapperMixin
from ..export import Exporters
from ..hidden_members import is_hidden as is_hidden_member


class ReflectionMapper(
    AppMapperMixin,
    ViewMapperMixin,
    ArchetypeMapperMixin,
    ComponentMapperMixin,
    MoreComponentsMapperMixin,
    DecorationMapperMixin,
    WizardMapperMixin,
    CrudMapperMixin,
    LayoutMapperMixin,
    FieldMapperMixin,
    MixinBase,
):
    def __init__(
        self, translator: Translator | None = None, identity_provider=None, rest_sources=None, components=None
    ):
        self.translator = translator
        self.identity_provider = identity_provider
        #: The app's REST source catalogue (a RestSourceRegistry); None = no catalogue.
        self.rest_sources = rest_sources
        #: The app's business-component catalogue (a ComponentRegistry); None = none.
        self.components = components
        #: The app's action catalogue (an ActionRegistry); None = none (set by the SyncHandler).
        self.action_catalog: Any = None
        #: model type → ComponentAdapter (set by the SyncHandler from the registry).
        self.adapters: dict = {}
        #: The listing exporters (set by the SyncHandler); default = the built-in CSV writer only.
        self.exporters: Any = Exporters()
        #: The application's FileStorage stores + the upload ticket secret (set by the SyncHandler /
        #: add_mateu); default = none, so a FileUpload() field keeps the data-URI fallback.
        from ..uploads import Uploads

        self.uploads: Any = Uploads()
        #: an EmbeddedView island's own data (its lookup labels); set by the SyncHandler
        self.island_data: Any = None
        #: The translation catalogue (a TranslationRegistry, set by the SyncHandler); None = none.
        self.translations: Any = None
        #: Live UI push is on (set by SyncHandler.enable_agent_push): the app says so on the wire.
        self.agent_push_enabled: bool = False
        #: app class → whether it has an offline dataset the caller may hold (set by the handler)
        self.offline_held: Callable[[Any], bool] | None = None
        #: Remote push can be sent (a push sender is configured) — AppDto.pushNotifications.
        self.push_enabled: bool = False
        #: The app's field type catalogue (a FieldTypeRegistry) for FieldType() markers on
        #: listing columns; None = the default one over MATEU_SPECS_DIR.
        self.field_types: Any = None
        #: The app's UserProfileSuppliers (``add_mateu(user_profile_suppliers=…)``), asked first
        #: how the signed-in user is shown in the header's user menu.
        self.user_profile_suppliers: list = []

    #: where a signed-in caller's saved listing views are kept: "server" (default) or "browser"
    #: (``add_mateu(saved_views=…)``; env ``MATEU_SAVED_VIEWS_STORAGE``). EXPERIMENTAL.
    saved_views_storage: str | None = None

    def saved_views_server_storage(self) -> bool:
        import os

        storage = self.saved_views_storage or os.environ.get("MATEU_SAVED_VIEWS_STORAGE") or "server"
        return storage.strip().lower() != "browser"

    def saved_views_owner(self) -> str | None:
        """The owner of the caller's saved views: the signed-in caller's name, or None."""
        identity = self.identity_provider() if self.identity_provider else None
        name = getattr(identity, "name", None)
        return name if name and str(name).strip() else None

    def saved_views_on_server(self) -> bool:
        """Whether this caller's saved views live on the server (AppDto.savedViewsOnServer)."""
        return self.saved_views_server_storage() and self.saved_views_owner() is not None

    def signed_in_user(self):
        """The header's user menu: the signed-in user (a ``UserProfileRecord``), or None for an
        anonymous caller (mirrors Java's ``AppMapper.signedInUser``)."""
        from mateu_ui.dtos import UserProfileRecord

        from ..user_profiles import profile_of

        identity = self.identity_provider() if self.identity_provider else None
        profile = profile_of(identity, self.user_profile_suppliers)
        if profile is None:
            return None
        return UserProfileRecord(name=profile.name, email=profile.email, picture=profile.picture)

    def _locale(self) -> str | None:
        """The UI language the translator declares, or None (the browser decides)."""
        locale = getattr(self.translator, "locale", None) if self.translator else None
        try:
            return locale() if callable(locale) else None
        except Exception:  # noqa: BLE001 - no locale is a valid answer
            return None

    def authorized(self, gate) -> bool:
        """Whether the caller passes ``gate`` (mirrors Java's Authorizer): AND across declared
        dimensions, OR within each; nothing declared → unrestricted; no identity → unauthorized."""
        if gate is None:
            return True
        declared = (gate.roles, gate.groups, gate.scopes, gate.permissions)
        if not any(declared):
            return True
        identity = self.identity_provider() if self.identity_provider else None
        if identity is None:
            return False
        held = (identity.roles, identity.groups, identity.scopes, identity.permissions)
        return all(
            not wanted or any(v in have for v in wanted)
            for wanted, have in zip(declared, held)
        )

    def visible(self, f) -> bool:
        """``EyesOnly()``: the field is visible only to authorized callers; an unmatched
        ``Audience()`` projects it out as well."""
        # Timestamp() fields render as the header "last updated" text, never as form fields.
        if f.has(Timestamp):
            return False
        # kpi() fields are hoisted into the page header (page.metadata.kpis), never form fields.
        if f.has(KpiMarker):
            return False
        # Aside() fields render in the ContentLayout aside slot, not the form body.
        if f.has(Aside):
            return False
        # HeaderBadge() fields are header chips, never form fields (Java's FormFieldFilter).
        if f.has(HeaderBadge):
            return False
        # Avatar()/Header()/Footer() fields are the PAGE's blocks, never form fields (Java's
        # FormFieldFilter.isPageDecoration)
        if f.has(PageAvatar) or f.has(PageHeader) or f.has(PageFooter):
            return False
        # a member the render in flight hides (a MasterDetailView's unselected detail parts)
        if is_hidden_member(f.name):
            return False
        # HiddenInView()/HiddenInEditor()/HiddenInCreate() inside the crud record form they name
        if hidden_in_current_form(f):
            return False
        # an archetype's own state (a CollectionDetail's selection): state, never a field
        from mateu_ui.uidl.archetypes import StateOnly

        if f.has(StateOnly):
            return False
        return self._permitted(f)

    def _permitted(self, f) -> bool:
        """Whether a field is permitted for the current caller/audience — the SECURITY gate only
        (EyesOnly + Audience). A field that fails this must never reach the wire, not even in
        initialData/state; the header-hoist exclusions (KPI/Timestamp/Aside) are separate."""
        from .. import action_guard

        return action_guard.may_read(self, f) and for_current_audience(f.marker(Audience))

    def permitted_in(self, real: type, f) -> bool:
        """``f`` of an object that is really a ``real``: its own class counts too, not only the one the list says."""
        from .. import held_values

        if not self._permitted(f):
            return False
        return f.owner is real or all(self._permitted(own) for own in held_values.fields_of(real) if own.name == f.name)

    def unreadable(self, cls) -> set[str]:
        """The wire names of a class's own fields the caller may not read: what a page gives the list
        it embeds travels in its seal, which only the server opens, and these not in its state."""
        return {camel_case(f.name) for f in view_fields(cls) if not self._permitted(f)}

    def grid_rows(self, f, row_type, instance) -> list[dict]:
        """The rows of a list of a form, each as the caller may read it: an EyesOnly cell, or one inside a cell's
        object, is not sent (GA review 2, Y5). In a list that keeps something from the caller, or has rows of a
        subclass, each says the place it has, so that it is known again when it comes back."""
        from .. import held_values
        from ..naming import camel_case
        from ..reflection import view_fields

        items = getattr(instance, f.name, None) or []
        numbered = (
            held_values.keeps(self, f.type, items) or held_values.of_other_class(f.type, items)
            or row_buttons.has_row_actions(row_type)
        )
        return [
            {
                camel_case(c.name): self.readable(getattr(item, c.name, None), hint=c.type)
                for c in view_fields(row_type)
                if self.permitted_in(type(item), c)
            } | ({"_rowNumber": at} if numbered else {})
            for at, item in enumerate(items)
        ]

    def readable(self, value: Any, _depth: int = 0, hint: Any = None) -> Any:
        """``value`` as the caller may READ it, at any depth: an application data object (a nested
        form type) becomes a camelCase map of the fields the caller is permitted, and lists, tuples,
        sets and dict values are walked the same way — Java's ``FieldAccess`` read walk. Scalars
        pass through unchanged. One rule for every row and state map that carries objects (GA
        review 2, Y5: one level down, an ``EyesOnly`` value still travelled). With ``hint``, the declared
        type, it is the state of a form: see ``grid_rows``."""
        from .. import held_values, nested_forms
        from ..naming import camel_case
        from ..reflection import view_fields

        if value is None or isinstance(value, (str, int, float, bool)):
            return value
        if isinstance(value, ROW_ACTION_TYPES):
            return to_wire(value)
        if _depth > 32:
            return None  # a cycle, or a structure no screen draws
        if isinstance(value, (list, tuple, set, frozenset)):
            rows = [self.readable(v, _depth + 1, hint) for v in value]
            if hint is not None and (held_values.keeps(self, hint, value) or held_values.of_other_class(hint, value)):
                for at, row in enumerate(rows):
                    if isinstance(row, dict):
                        row["_rowNumber"] = at
            return rows
        if isinstance(value, Mapping):
            return {
                k: self.readable(v, _depth + 1, hint) for k, v in value.items() if held_values.said(self, k) is not None or k is None
            }
        # a routed view held as data (a row, a value of a map) is one more object: it has no other form on the wire
        if nested_forms.is_nested_form_type(type(value)) or getattr(type(value), "__mateu_ui__", None) is not None:
            return {
                camel_case(f.name): self.readable(getattr(value, f.name, None), _depth + 1, hint and f.type)
                for f in view_fields(type(value))
                if self._permitted(f)
            }
        if held_values.of_many(value):
            return [self.readable(v, _depth + 1, hint) for v in value]
        from ._common import _row_cell

        return _row_cell(value)  # dates ISO, enums by name, anything else as it is

    def T(self, s: str) -> str:
        # ${i18n.key} expressions resolve against the translation catalogue first (Java's
        # DefaultTranslator), then the app's translator sees the result.
        if self.translations is not None and isinstance(s, str) and "i18n." in s:
            from ..translations import locale_of

            s = self.translations.interpolate(s, locale_of(self))
        if self.translator:
            s = self.translator.translate(s)
            if self.translations is not None and isinstance(s, str) and "i18n." in s:
                from ..translations import locale_of

                s = self.translations.interpolate(s, locale_of(self))
        # Then the catalogue, with or without an app translator (.NET's CatalogueTranslator): a
        # text that IS a key there takes its message (Java's DefaultTranslator) — an app's own
        # translator used to switch this lookup off.
        if self.translations is not None and isinstance(s, str) and self.translations.has_translations():
            from ..translations import locale_of

            as_key = self.translations.message(s, locale_of(self))
            if as_key is not None:
                return as_key
        return s

    def _opt_t(self, s: str | None) -> str | None:
        return None if s is None else self.T(s)
