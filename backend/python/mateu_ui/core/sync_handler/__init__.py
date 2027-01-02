"""Handles a single POST /mateu/v3/sync/{route} call -> a UIIncrement. Port of C#'s SyncHandler.
"""

from __future__ import annotations

from collections.abc import Callable

from mateu_ui.core import observability
from .record_not_found import RecordNotFound, not_found_page
from ..page_breadcrumbs import with_back_link_breadcrumbs

from ._common import (  # noqa: F401 - the public import path of every helper
    Action,
    Aggregate,
    AggregateFunction,
    Any,
    AppSupplier,
    BannerDto,
    BaseModel,
    ButtonMetadata,
    CalendarPage,
    ClientSideComponent,
    ComponentTreeSupplier,
    ConfigDict,
    ContextVar,
    Creatable,
    CustomEventRecord,
    DataManagement,
    DateRange,
    Decimal,
    Deletable,
    DialogMetadata,
    DrawerMetadata,
    Editable,
    Enum,
    Field,
    Filterable,
    FlowStep,
    FormFieldMetadata,
    GanttPage,
    GlobalSearchSupplier,
    GroupBy,
    HorizontalLayoutMetadata,
    Label,
    ListingData,
    Lookup,
    LookupLabelSupplier,
    MateuForbiddenException,
    MateuRegistry,
    Message,
    MessageDto,
    Navigable,
    NotificationsSupplier,
    NumberRange,
    PageBanner,
    Pageable,
    ReflectionMapper,
    Required,
    RestAction,
    RestDataSource,
    RouteRegistry,
    RunActionRq,
    SAVED_IN_DRAWER_EVENT,
    SearchRequest,
    Searchable,
    Selector,
    ServerSideComponent,
    SortSpec,
    Step,
    TextMetadata,
    TodoList,
    Trigger,
    UICommand,
    UIFragment,
    UIIncrement,
    Version,
    VerticalLayoutMetadata,
    Wizard,
    YamlSpecLoader,
    _route_seed,
    _sort_key,
    action_guard,
    base64,
    camel_case,
    capabilities,
    capability_class,
    crud_element_type,
    date,
    datetime,
    enum_set_element_type,
    fluent,
    get_args,
    get_origin,
    hashlib,
    humanize,
    inspect,
    is_enum,
    json,
    listing_types,
    log,
    logging,
    normalize,
    os,
    re,
    set_current_audience,
    to_camel,
    type_name,
    urllib,
    version_field,
    view_fields,
)
from ..component_registry import ComponentRegistry
from ..action_registry import ActionRegistry
from ..rest_source_registry import RestSourceRegistry
from ..field_type_registry import FieldTypeRegistry
from ..export import Exporters
from ..agent_push import (
    DEFAULT_ANSWER_TIMEOUT_MS,
    DEFAULT_MAX_SESSIONS,
    DEFAULT_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS,
    DEFAULT_MAX_SESSIONS_PER_OWNER,
    DEFAULT_RATE_PER_MINUTE,
    AgentSessions,
)
from .. import action_guard, host_save_islands, islands, progress
from ..action_guard import _for_log
from ..route_registry import has_unsafe_segments
from ..unreadable import refuse as refuse_unreadable
from ..yaml_access import elsewhere, hidden_of, note_closing_locks, note_ignored_pages, shut, shut_in, shut_of, yaml_hidden, yaml_locked
from ._base import MixinBase
from .dispatch import DispatchMixin
from .audit import AuditHandlerMixin
from .wizard import WizardHandlerMixin
from .listing import ListingHandlerMixin
from .crud import CrudHandlerMixin
from .search import SearchHandlerMixin
from .app import AppHandlerMixin
from .render import RenderHandlerMixin
from .proxy import ProxyHandlerMixin
from .contract import ContractHandlerMixin
from .actions import ActionHandlerMixin
from .helpers import ResponseHelpersMixin
from .grid_field import GridFieldHandlerMixin
from .editable_view import EditableViewHandlerMixin



#: What names or moves the window: never sent to an embedded micro frontend (Java's
#: EmbeddedWindowCommands.WINDOW_COMMANDS).
WINDOW_COMMANDS = frozenset({"SetWindowTitle", "SetFavicon", "PushStateToHistory"})


def without_window_commands(increment):
    """The increment without its window commands — the answer to an EMBEDDED micro frontend's
    request: the island is a block of another page, and the window (its title, the address bar,
    the favicon) belongs to that page. Stripped at the end of every answer, so no producer of
    those commands has to know (mirrors Java's EmbeddedWindowCommands.strip)."""
    if increment is None or not increment.commands:
        return increment
    kept = [c for c in increment.commands if c is None or c.type not in WINDOW_COMMANDS]
    if len(kept) == len(increment.commands):
        return increment
    return increment.model_copy(update={"commands": kept})


#: The placeholder a command built in user code carries (``UICommand.close_modal()``, a flow
#: ``Step``…) before the answer knows who asked: ``"ux_main"``.
PLACEHOLDER_TARGET = "ux_main"


def aimed_at_the_initiator(increment, initiator: str | None):
    """The increment with every ``"ux_main"`` placeholder target replaced by the request's
    initiator, ECHOED as Java does (an empty initiator — a page load — gives an empty target, the
    page). Applied at the end of every answer, so no producer has to remember it: before, a
    placeholder that reached the wire unchanged addressed a slot only the web client knows, and
    the Redwood renderer drew the shell and left the content blank."""
    target = initiator or ""
    if increment is None or target == PLACEHOLDER_TARGET:
        return increment
    update = {}
    if increment.fragments and any(f is not None and f.target_component_id == PLACEHOLDER_TARGET
                                   for f in increment.fragments):
        update["fragments"] = [
            f.model_copy(update={"target_component_id": target})
            if f is not None and f.target_component_id == PLACEHOLDER_TARGET else f
            for f in increment.fragments
        ]
    if increment.commands and any(c is not None and c.target_component_id == PLACEHOLDER_TARGET
                                  for c in increment.commands):
        update["commands"] = [
            c.model_copy(update={"target_component_id": target})
            if c is not None and c.target_component_id == PLACEHOLDER_TARGET else c
            for c in increment.commands
        ]
    return increment.model_copy(update=update) if update else increment


def referenced_rest_source_names(increment) -> tuple[set[str], bool]:
    """The source names a response's components reference by ``ref``, and whether it already
    carries the app's catalogue (an App metadata with ``rest_sources``)."""
    from pydantic import BaseModel
    from mateu_ui.dtos import AppMetadata, RestDataSource

    refs: set[str] = set()
    carries = False
    seen: set[int] = set()
    stack: list[object] = [increment]
    while stack:
        node = stack.pop()
        if node is None or isinstance(node, (str, bytes, int, float, bool)):
            continue
        if id(node) in seen:
            continue
        seen.add(id(node))
        if isinstance(node, dict):
            stack.extend(node.values())
        elif isinstance(node, (list, tuple, set)):
            stack.extend(node)
        elif isinstance(node, BaseModel):
            if isinstance(node, AppMetadata) and node.rest_sources:
                carries = True
            if isinstance(node, RestDataSource) and node.ref and node.ref.strip():
                refs.add(node.ref.strip())
            stack.extend(getattr(node, name, None) for name in _walkable_fields(type(node)))
    return refs, carries


_WALKABLE: dict[type, tuple[str, ...]] = {}
_SCALARS = (str, int, float, bool, bytes, type(None))


def _walkable_fields(model_type) -> tuple[str, ...]:
    """The fields of a wire model that can hold another model (scalars — text, numbers, flags,
    enums — are skipped by declared type), once per class: reading every field of every node
    was ~20% of a listing load (2026-11). Java's ``ComponentRecords`` "walkable" rule."""
    names = _WALKABLE.get(model_type)
    if names is None:
        names = tuple(n for n, f in model_type.model_fields.items() if not _scalar(f.annotation))
        _WALKABLE[model_type] = names
    return names


def _scalar(annotation) -> bool:
    import enum
    import types as _types
    import typing

    if annotation in _SCALARS:
        return True
    if isinstance(annotation, type) and issubclass(annotation, enum.Enum):
        return True
    origin = typing.get_origin(annotation)
    if origin is typing.Literal:
        return True
    if origin in (typing.Union, getattr(_types, "UnionType", ())):
        return all(_scalar(a) for a in typing.get_args(annotation))
    return False

class SyncHandler(
    DispatchMixin,
    AuditHandlerMixin,
    WizardHandlerMixin,
    ListingHandlerMixin,
    CrudHandlerMixin,
    SearchHandlerMixin,
    AppHandlerMixin,
    RenderHandlerMixin,
    ProxyHandlerMixin,
    ContractHandlerMixin,
    ActionHandlerMixin,
    ResponseHelpersMixin,
    GridFieldHandlerMixin,
    EditableViewHandlerMixin,
    MixinBase,
):
    def __init__(
        self,
        registry: MateuRegistry,
        translator=None,
        identity_provider=None,
        secrets_provider=None,
        proxy_timeout_seconds: float = 30.0,
        rest_sources: RestSourceRegistry | None = None,
        components: ComponentRegistry | None = None,
        environment: str | None = None,
        translations=None,
        action_catalog: ActionRegistry | None = None,
        field_types: FieldTypeRegistry | None = None,
    ):
        self.registry = registry
        #: The classes the log already said are shown elsewhere without some of their fields.
        self._said_elsewhere: set[str] = set()
        #: Where the ``inbox`` messages of authenticated callers are stored (EXPERIMENTAL):
        #: ``add_mateu(inbox_store=…)`` replaces Mateu's bounded in-memory default.
        from mateu_ui.uidl.inbox_store import InMemoryInboxStore

        self.inbox_store = InMemoryInboxStore()
        #: Remote push (EXPERIMENTAL): what sends pushes (None = off) and where the phones' tokens
        #: are kept (``add_mateu(push_sender=…, push_token_store=…)``; in memory by default).
        from mateu_ui.uidl.push import InMemoryPushTokenStore

        self.push_sender = None
        self.push_token_store = InMemoryPushTokenStore()
        #: Where record presence is kept (EXPERIMENTAL): ``add_mateu(presence_store=…)`` replaces
        #: Mateu's process-wide in-memory default.
        from mateu_ui.core.presence import DEFAULT_STORE

        self.presence_store = DEFAULT_STORE
        #: Where saved listing views are kept on the server (EXPERIMENTAL): ``add_mateu(saved_view_store=…)``;
        #: None = Mateu's process-wide in-memory default.
        self.saved_view_store: Any = None
        #: The rows one page of a listing may ask for: ``add_mateu(listing_max_page_size=…)``;
        #: None = ``MATEU_LISTING_MAX_PAGE_SIZE``, else 500 (``search.listing_max_page_size``).
        self.listing_max_page_size: int | None = None
        #: Whether the app exposes its authoring plane (the MCP endpoint is on): the reserved
        #: __validate__ action is then served on the plain sync endpoint too (the sidecar calls it
        #: there); otherwise only to an MCP tool call or in dev mode (mateu_ui.core.authoring_gate).
        self.authoring_open = False
        #: Upper bound for a proxied (__restfetch__) upstream call.
        self.proxy_timeout_seconds = proxy_timeout_seconds
        #: The REST source catalogue: @rest_source on the registered classes + the
        #: RestSourceCatalogSupplier classes (derived), specs/ui/sources.yaml on top (authored).
        self.rest_sources = rest_sources or RestSourceRegistry(
            classes=getattr(registry, "classes", []),
            suppliers=getattr(registry, "catalog_suppliers", []),
            environment=environment,
        )
        #: The business-component catalogue: @business_component methods + ComponentCatalogSupplier
        #: classes (derived), specs/ui/components.yaml on top (authored).
        self.components = components or ComponentRegistry(
            classes=getattr(registry, "classes", []),
            suppliers=getattr(registry, "component_suppliers", []),
        )
        #: The action catalogue: ActionCatalogSupplier classes (derived), specs/ui/actions.yaml and
        #: any `type: Actions` file on top (authored).
        self.action_catalog = action_catalog or ActionRegistry(
            suppliers=getattr(registry, "action_suppliers", []),
        )
        self.mapper = ReflectionMapper(translator, identity_provider, self.rest_sources, self.components)
        self.mapper.action_catalog = self.action_catalog
        self.mapper.adapters = getattr(registry, "adapters", {})
        #: AppMetadata.offline: whether an app has an offline dataset the caller may hold
        from .. import offline as _offline

        self.mapper.offline_held = lambda app_cls: _offline.any_held_by(self, app_cls)
        #: the build id an offline pack names (add_mateu sets the version-skew one)
        self.build_id_provider: Callable[[], str | None] | None = None
        #: an EmbeddedView island's own data (its lookup labels), computed like a routed page's
        self.mapper.island_data = lambda view: self.lookup_labels(type(view), view, view)
        #: The listing exporters (the app's ListingExporter subclasses + the built-in CSV writer).
        self.mapper.exporters = Exporters(getattr(registry, "exporters", []))
        #: The file stores (the app's FileStorage subclasses; add_mateu(file_storages=…) adds more).
        from ..uploads import Uploads

        self.mapper.uploads = Uploads(getattr(registry, "file_storages", []))
        #: The translation catalogue: TranslationsSupplier classes (code) under the
        #: `type: Translations` files of the specs directory (authored wins). ${i18n.key} in YAML
        #: definitions and in any translated text is resolved per request locale.
        from ..translations import TranslationRegistry

        self.translations = translations or TranslationRegistry(
            suppliers=getattr(registry, "translations_suppliers", [])
        )
        self.mapper.translations = self.translations
        #: The field type catalogue: FieldTypeCatalogSupplier classes (code) with
        #: specs/ui/types.yaml on top (authored wins). Resolves `fieldType:` in YAML definitions
        #: and FieldType() markers on listing columns.
        self.field_types = field_types or FieldTypeRegistry(
            suppliers=getattr(registry, "field_type_suppliers", []),
        )
        self.mapper.field_types = self.field_types
        #: resolves ${secret.X} for proxy mode; None → same-named env var fallback.
        self._secrets = secrets_provider
        #: The mount's authored route registry: specs/ui/routes.yaml merged OVER the routes
        #: contributed in code by RouteEntrySupplier subclasses (discovered by the MateuRegistry).
        #: Shared with the spec loader so both see one table.
        self.routes = RouteRegistry(supplied=getattr(registry, "supplied_routes", None))
        self.yaml_specs = YamlSpecLoader(
            registry=self.routes, translations=self.translations, field_types=self.field_types
        )
        self.yaml_specs.action_catalog = self.action_catalog
        note_closing_locks(self.yaml_specs._dir)
        note_ignored_pages(self.yaml_specs._dir)
        #: The live UI sessions an MCP caller may push UI to; None = live UI push is off.
        self.agent_push: AgentSessions | None = None
        #: Whether the reserved __content_slots__ action answers the content slot descriptor.
        self.content_slots_descriptor_enabled = False
        #: Resolves the micro frontends declared resolve=SERVER and the content slots.
        self.microfrontends: Any = None
        self.configure_microfrontends()

    def configure_microfrontends(
        self,
        remotes=None,
        default_timeout_ms: int | None = None,
        max_budget_ms: int | None = None,
        content_remote_id: str | None = None,
        content_route: str | None = None,
        self_base_url: str | None = None,
        content_slots_descriptor_enabled: bool | None = None,
        remote_registry=None,
        identity_strategies=None,
        fragment_cache_store=None,
        correlation_id_provider=None,
        resolution_listeners=None,
        http_client=None,
    ):
        """(Re)builds the server-side micro frontend resolver (``add_mateu`` calls it with its
        options): what is passed wins over what the registry discovered among the sources, which
        wins over Mateu's defaults (EXPERIMENTAL)."""
        from .. import microfrontends as mfe

        registry = self.registry
        settings = mfe.MicroFrontendSettings.from_env(
            default_timeout_ms=default_timeout_ms,
            max_budget_ms=max_budget_ms,
            content_remote_id=content_remote_id,
            content_route=content_route,
            self_base_url=self_base_url,
        )
        if content_slots_descriptor_enabled is None:
            content_slots_descriptor_enabled = os.environ.get(
                "MATEU_CONTENT_SLOTS_DESCRIPTOR_ENABLED", ""
            ).strip().lower() in ("1", "true", "yes", "on")
        self.content_slots_descriptor_enabled = bool(content_slots_descriptor_enabled)
        mapper = self.mapper
        self.microfrontends = mfe.MicroFrontendServerResolver(
            registry=remote_registry
            or getattr(registry, "remote_registry", None)
            or mfe.DefaultRemoteRegistry(
                getattr(registry, "remote_suppliers", []),
                # the settings' remotes (MATEU_REMOTES + MATEU_REMOTES_<ID>_*), then the explicit
                # ones, which win on the same id
                [*mfe.remotes_from_settings(), *(remotes or ())],
            ),
            http=http_client,
            cache=fragment_cache_store or getattr(registry, "fragment_cache_store", None),
            identities=mfe.RemoteIdentityStrategies(
                [*getattr(registry, "identity_strategies", []), *(identity_strategies or ())]
            ),
            correlation=correlation_id_provider or getattr(registry, "correlation_id_provider", None),
            listeners=[*getattr(registry, "resolution_listeners", []), *(resolution_listeners or ())],
            settings=settings,
            callers=lambda request: mapper.identity_provider() if mapper.identity_provider else None,
        )
        return self.microfrontends

    def enable_agent_push(
        self,
        rate_per_minute: int = DEFAULT_RATE_PER_MINUTE,
        max_sessions: int = DEFAULT_MAX_SESSIONS,
        max_sessions_per_owner: int = DEFAULT_MAX_SESSIONS_PER_OWNER,
        max_anonymous_sessions_per_address: int = DEFAULT_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS,
        answer_timeout_ms: int = DEFAULT_ANSWER_TIMEOUT_MS,
    ) -> AgentSessions:
        """Switch live UI push on (``add_mateu(..., mcp=True, mcp_push=True)`` calls it): the app
        metadata says ``agentPush: true``, the ``_agent-*`` actions answer and the MCP push tools
        reach the sessions registered here."""
        self.agent_push = AgentSessions(
            rate_per_minute=rate_per_minute,
            max_sessions=max_sessions,
            max_sessions_per_owner=max_sessions_per_owner,
            max_anonymous_sessions_per_address=max_anonymous_sessions_per_address,
            answer_timeout_ms=answer_timeout_ms,
        )
        self.mapper.agent_push_enabled = True
        return self.agent_push

    def handle(self, rq: RunActionRq, request_base_url: str | None = None) -> UIIncrement:
        from .. import step_up
        from ..request_context import current_request

        request = current_request()
        from .. import action_enablement
        from ..route_registry import final_address, mount_relative_route

        # the addresses in their final form, before anything reads them
        rq = rq.model_copy(update={
            name: final_address(getattr(rq, name))
            for name in ("route", "consumed_route", "server_side_component_route")
        })
        # a content load relative to the type: UI mount it consumed (route /badge, consumedRoute
        # /gallery) resolves the mount's own route (gallery/badge) — mount_relative_route
        absolute = mount_relative_route(getattr(self, "routes", None), rq.route, rq.consumed_route)
        if absolute is not None:
            rq = rq.model_copy(update={"route": absolute})
        action_enablement.begin(rq)
        step_up.begin(
            rq,
            (lambda name: request.header(name)) if request is not None else (lambda name: None),
            self.mapper.identity_provider() if self.mapper.identity_provider else None,
            self.step_up_providers,
        )
        if rq.action_id == step_up.VERIFY_ACTION:
            # step-up authentication's confirmation: answers for the action that asked for it
            return step_up.verify(rq)
        try:
            try:
                return self._as_the_wire_names(self._as_the_caller_reads(self._handle_guarded(rq, request_base_url)), rq)
            except RecordNotFound as missing:
                if rq.action_id not in (None, "", "__load__"):
                    raise
                parent = (rq.route or "").split("?")[0].strip("/").rpartition("/")[0]
                page = not_found_page(missing, self.mapper.T, parent)
                return self.fragment_response(page.title or "", self.mapper.map_component(page), rq)
        except Exception as error:  # noqa: BLE001 - only a held @step_up action is answered here
            required = step_up.find_required(error)
            if required is None:
                raise
            # a @step_up action without its proof: it did not run, the renderer asks the user
            return step_up.answer(required, rq)

    def _as_the_wire_names(self, increment: UIIncrement, rq: RunActionRq) -> UIIncrement:
        from .. import action_names

        if increment is not None:
            type_ = self.registry.known_type(rq.server_side_type) if rq.server_side_type else None
            action_names.name_the_actions(increment, self.registry, type_ or self.registry.resolve(None, rq.route))
        return increment

    def _as_the_caller_reads(self, increment: UIIncrement) -> UIIncrement:
        """What the application's own code answers to be sent as it is (the data of a command, of a fragment, of the
        app), without what is not for the caller to read."""
        from .. import held_values

        def shown(node, *names: str):
            changed = {n: new for n in names if (new := held_values.shown(self.mapper, old := getattr(node, n))) is not old}
            return node.model_copy(update=changed) if changed else node

        if increment is None:
            return increment
        commands = [shown(c, "data") for c in increment.commands or []]
        fragments = [shown(f, "state", "data") if f is not None else f for f in increment.fragments or []]
        return shown(increment, "app_data", "app_state").model_copy(update={"commands": commands, "fragments": fragments})

    #: The step-up providers (``add_mateu(step_up_providers=…, totp_secrets=…)``).
    step_up_providers: list = []

    def _handle_guarded(self, rq: RunActionRq, request_base_url: str | None = None) -> UIIncrement:
        from .. import microfrontends as mfe
        from ..request_context import current_request

        if rq.action_id == mfe.CONTENT_SLOTS_ACTION:
            return self._content_slots_response()
        if rq.action_id == progress.CANCEL_ACTION:
            # the user cancels a running task: no view to resolve, only the caller's own task
            task_id = (rq.parameters or {}).get("taskId")
            identity = self.mapper.identity_provider() if self.mapper.identity_provider else None
            return progress.cancel(None if task_id is None else str(task_id), identity)
        if rq.action_id == progress.TASKS_ACTION:
            # a reloaded page asks which of the tasks it remembers are still the caller's
            identity = self.mapper.identity_provider() if self.mapper.identity_provider else None
            return progress.tasks((rq.parameters or {}).get("taskIds"), identity)
        if rq.action_id == progress.RESUME_ACTION:
            # over the sync endpoint a resume is a snapshot (the SSE endpoint streams it)
            task_id = (rq.parameters or {}).get("taskId")
            identity = self.mapper.identity_provider() if self.mapper.identity_provider else None
            return progress.snapshot(None if task_id is None else str(task_id), identity)
        from .. import routed_tabs

        pending, token = mfe.begin_pending()
        # the request route + the deployment's flags, for the routed tabs deep in the mapping
        routed = routed_tabs.begin(
            rq.route, getattr(self.registry, "feature_flags", ()), self.routes, self.registry
        )
        try:
            increment = self._with_referenced_rest_sources(self._handle_core(rq, request_base_url))
            # a page under a back-link app (its routes.yaml chain) carries no trail of its own
            increment = with_back_link_breadcrumbs(increment, self.routes, self.registry, rq.route)
            # the `route` scope: every level's path parameters, in the data of each drawn view
            increment = routed_tabs.with_route_params(
                increment,
                self.routes,
                rq.route,
                self.registry,
                getattr(getattr(self, "yaml_specs", None), "definition_title_of", None),
            )
        finally:
            routed_tabs.end(routed)
            mfe.end_pending(token)
        request = current_request()
        # the REMOTE side: a view other hosts embed declares on its loads whether they may cache it
        if rq.action_id in (None, "", "__load__"):
            increment = mfe.stamp_fragment_cache(
                increment, rq.action_id, request, *self._fragment_cache_candidates(rq)
            )
        # the HOST side: the micro frontends this server resolves (resolve=SERVER, content slots)
        # never for a PREVIEW: its tree is built from the request's YAML, and the host would ask a
        # registered remote, with its identity, at whatever route the caller wrote (Java's preview
        # branch returns before resolveMicroFrontends: a previewed island stays client-resolved)
        if pending[0] and self.microfrontends is not None and rq.action_id != "__preview__":
            increment = self.microfrontends.resolve_sync(increment, request)
        if rq.embedded():
            increment = without_window_commands(increment)
        increment = aimed_at_the_initiator(increment, rq.initiator_component_id)
        return self.store_inbox_messages(increment)

    def store_inbox_messages(self, increment: UIIncrement) -> UIIncrement:
        """The ``inbox`` messages of ``increment`` stored for the authenticated caller (an anonymous
        caller's stay session-only) and published to the caller's other sessions; each message gets
        the stored entry's id as its ``key``, so the session entry and the stored one are one."""
        from .. import inbox

        if increment is None or not increment.messages:
            return increment
        if not any(m.persistence == "inbox" for m in increment.messages):
            return increment
        identity = self.mapper.identity_provider() if self.mapper.identity_provider else None
        return inbox.store_messages(
            increment, getattr(identity, "name", None), self.inbox_store, self.deliver_push
        )

    def enable_push(self, sender, store=None) -> None:
        """Turns remote push on with ``sender`` (and ``store`` for the tokens, else the in-memory
        default); ``PushNotifications.send`` then reaches it."""
        from mateu_ui.uidl.push import PushNotifications

        self.push_sender = sender
        if store is not None:
            self.push_token_store = store
        self.mapper.push_enabled = sender is not None
        if sender is not None:
            PushNotifications.subscribe(self.deliver_push)

    def deliver_push(self, principal: str, message) -> None:
        """Sends a push to ``principal``'s phones, off the request thread (nothing when off)."""
        from .. import push

        if self.push_sender is None:
            return
        push.deliver(
            principal, message, self.push_sender, push.default_store_warned(self.push_token_store)
        )

    def _fragment_cache_candidates(self, rq: RunActionRq) -> list:
        """The routed view declaring a fragment cache policy, if any: its class for
        ``@cacheable_fragment``, a fresh instance for a ``fragment_cache_policy`` method."""
        cls = self.registry.resolve(rq.server_side_type, rq.route)
        if cls is None:
            return []
        if callable(getattr(cls, "fragment_cache_policy", None)):
            try:
                return [cls()]
            except Exception:  # noqa: BLE001 - a view that needs arguments: only its decorator
                return [cls]
        return [cls] if getattr(cls, "__mateu_cacheable_fragment__", None) is not None else []

    def _content_slots_response(self) -> UIIncrement:
        """The reserved ``__content_slots__`` action: every content slot of the application (what
        the content service lists in its backoffice), served only when enabled."""
        from .. import microfrontends as mfe

        if not self.content_slots_descriptor_enabled:
            raise MateuForbiddenException(
                f"{mfe.CONTENT_SLOTS_ACTION} is served only with "
                "add_mateu(content_slots_descriptor_enabled=True)"
            )
        slots = getattr(self.registry, "content_slots", {}).values()
        return UIIncrement(app_data={mfe.CONTENT_SLOTS_KEY: mfe.content_slot_descriptor(slots)})

    def _with_referenced_rest_sources(self, increment: UIIncrement) -> UIIncrement:
        """The response with the catalogue entries its components name by ``ref``: a page served
        with NO app shell never receives the app's catalogue (it rides ``AppMetadata.rest_sources``),
        so a by-ref call could not be resolved in the browser. Nothing is added when the response
        already carries the app catalogue or names no source (mirrors Java's ReferencedRestSources)."""
        refs, carries = referenced_rest_source_names(increment)
        if carries or not refs or increment is None or self.rest_sources is None:
            return increment
        entries = [e for e in self.rest_sources.wire() if e.name in refs]
        return increment.model_copy(update={"rest_sources": entries}) if entries else increment

    def _handle_core(self, rq: RunActionRq, request_base_url: str | None = None) -> UIIncrement:
        # "__load__" is the documented load action (Java treats it as the route load; the Redwood
        # renderer boots with it): answered "Action not found" here, Redwood rendered nothing.
        if rq.action_id == "__load__":
            rq = rq.model_copy(update={"action_id": ""})
        # A route (routes.yaml) may seed state/appState/data/appData. `state` folds into the
        # component state at resolution (see below), but the other three are applied on the
        # RESPONSE side, so the matched entry is stashed for this request and read back when the
        # increment is built (mirrors Java's HttpRequest.setAttribute("_routeAppState"/…)).
        # An embedded island's route carries its markers in a query string: strip them before
        # resolving, and remember them for the request (islands.island_flags).
        # the route as the browser sent it, query included: the selection of CollectionDetail /
        # GeneralOverview lives there (selection_in_url)
        from . import selection_in_url

        selection_in_url.route_with_query.set(rq.route)
        from .. import routed_tabs as _trail_tabs

        _trail_tabs.trail_siblings.set(None)
        path, markers = islands.split_route(rq.route)
        state = rq.component_state or {}
        markers = markers | islands.markers_of_state(state)
        if path != rq.route:
            rq = rq.model_copy(update={"route": path})
        # the islands that take part in the host's save (design A2/A5): a lazy level's state joins
        # the host's under its path before the host is built (Java's HostSaveIslands.mergeLevels)
        if isinstance(state.get(host_save_islands.ISLANDS), dict):
            merged = host_save_islands.merge_levels(state, self._host_type_of(rq))
            if merged is not state:
                rq = rq.model_copy(update={"component_state": merged})
        # A class-level @eyes_only view is for the authorized only, whichever way the request names
        # it — its server-side type, its route, or a sub-route of it (a crud's /new, /{id}).
        resolved_view = False
        for named in (
            self.registry.resolve(rq.server_side_type, None) if rq.server_side_type else None,
            self.registry.resolve(None, rq.route) if rq.route is not None else None,
            (self.registry.resolve_by_prefix(rq.route) or (None,))[0] if rq.route else None,
        ):
            action_guard.ensure_class_access(self.mapper, named)
            if named is not None and observability.current() is not None and not resolved_view:
                # the view the request resolved to, for its span and the audit trail
                observability.set_view(named)
                resolved_view = True
        # The YAML access keys (the data twin of @eyes_only & co.): a refused route / declared
        # action answers 403, and fields locked for the caller lose their client-sent values.
        hidden_token = yaml_hidden.set(frozenset())
        taken_token = hidden_of.set({})
        shut_token = shut_of.set({})
        locked_token = yaml_locked.set(frozenset())
        elsewhere_token = elsewhere.set(None)
        try:
            asked, rq = rq, self._guard_yaml_access(rq)
            self.ensure_record_of_an_open_list(rq)
            known = set(self._view_model_names(rq))
            seen: set[type] = set()

            def opened(cls: type) -> None:
                if cls in seen:
                    return
                seen.add(cls)
                if type_name(cls) not in known:
                    self._opened_elsewhere(cls, rq.route or "")
                # what a class inherits is still kept from the caller: its own files only add to it
                for base in cls.__bases__:
                    if base is not object and (kept := shut_in(base)):
                        shut(cls, [k for k, hides in kept.items() if hides], [k for k, hides in kept.items() if not hides])

            elsewhere.set(opened)
            flags_token = islands.set_flags(markers)
            try:
                from .. import page_scope
                from ..request_context import current_request

                in_flight = current_request()
                with page_scope.request(
                    self.mapper, rq, self._address_at, dict(in_flight.query_params) if in_flight is not None else {},
                    lambda cls: self._locked_elsewhere(cls, asked, rq),
                ):
                    return self._handle_routed(rq, request_base_url)
            finally:
                islands.reset_flags(flags_token)
        finally:
            yaml_hidden.reset(hidden_token)
            hidden_of.reset(taken_token)
            shut_of.reset(shut_token)
            yaml_locked.reset(locked_token)
            elsewhere.reset(elsewhere_token)

    def _locked_elsewhere(self, cls: type, asked: RunActionRq, narrowed: RunActionRq) -> set[str]:
        """The fields of ``cls`` the page's YAML layout, or a business component its own tree may draw, locks
        for the caller."""
        out = set(yaml_locked.get())
        components = getattr(self, "components", None)
        if components is not None and callable(getattr(cls, "component", None)):
            out |= components.app_wide_locked_by(self.mapper.authorized).keys()
        return out | (asked.component_state or {}).keys() - (narrowed.component_state or {}).keys()

    def _host_type_of(self, rq: RunActionRq):
        """The view a host action runs on, for its islands' states: the registered type it names,
        else the route's (registered, or bound by the authored table). Lookups only."""
        try:
            found = self.registry.known_type(rq.server_side_type) or self.registry.resolve(
                rq.server_side_type, rq.route
            )
            if found is None and rq.route is not None:
                match = self.routes.match(rq.route)
                if match is not None and match.entry.view_model:
                    # an AUTHORED binding: safe to import
                    found = self.registry.authored_type(match.entry.view_model)
            return found
        except Exception:  # noqa: BLE001 - a lookup failure merges nothing
            return None

    def _guard_yaml_access(self, rq: RunActionRq) -> RunActionRq:
        """Java's ``YamlUidlLoader.guard``: route ``access:`` (the entry and its ancestors) → 403;
        a declared action whose ``access:`` the caller does not satisfy → 403 (dispatched, or
        proxied through ``__restfetch__`` by source id); locked fields dropped from the state, and
        the fields the layout HIDES from the caller kept out of the view model's outgoing state.

        The view model that runs is the one the request NAMES. When that type is bound by authored
        routes and the request's route is not one of them (another route, an unknown one, none, a
        ``./..`` spelling), the route says nothing about it: one of the type's own routes must be
        reachable for the caller, and the locks, refused actions and hidden fields of EVERY one of
        them apply (GA review S1). A sub-path of a bound route (``/payroll/7``) keeps THAT entry's
        rules."""
        route = rq.route if rq.route is not None else ""
        if (problem := self.yaml_specs.unreadable.routes()) is not None:
            refuse_unreadable(problem)
        if rq.route is not None:
            # a dot segment or a backslash names another file than the route says: refused before
            # any lookup, or /hello/../admin served admin.yaml without admin's access: (J1)
            if has_unsafe_segments(rq.route):
                action_guard.deny(f"route '{_for_log(rq.route)}' carries a dot segment or a backslash")
            refusing = self.routes.refusing_entry(rq.route, self.mapper.authorized)
            if refusing is None:
                # a route's access: holds for its DEFINITION FILE, whatever spelling reaches it (the
                # layout file's own path, a case variant)
                refusing = self.routes.refusing_by_definition(rq.route, self.mapper.authorized)
            if refusing is not None:
                action_guard.deny(f"route '{refusing.route}' declares access: not satisfied")
        # The bindings follow the type that RUNS — the one the route resolves when the request names
        # none, names one nobody registered, or names one the route's own entry overrides — as well
        # as the one it names (GA review 2, Y3: omitting the type skipped every lock).
        foreign: list[str] | None = None
        for name in self._view_model_names(rq):
            bound = self._foreign_bindings_of(name, route)
            if bound is None:
                continue
            if not any(self.routes.is_reachable(b, self.mapper.authorized) for b in bound):
                action_guard.deny(
                    f"{_for_log(name)} is bound by routes the caller may not reach and "
                    f"was reached at route '{_for_log(route)}', which does not bind it"
                )
            foreign = (foreign or []) + [b for b in bound if b not in (foreign or [])]
        own = None
        if rq.route is not None:
            own = route if self._has_definition(route) else self._deepest_spec_prefix(route)
        if foreign is not None:
            # the route's own definition still applies: its entry may bind the type that runs
            spec_routes = list(foreign) + ([own] if own is not None and own not in foreign else [])
        else:
            spec_routes = [own] if own is not None else []
        spec_routes += [r for r in self._files_above(rq) if r not in spec_routes]
        if rq.route is None and not spec_routes:
            return rq
        for spec_route in spec_routes:
            if (problem := self.yaml_specs.problem_of(spec_route)) is not None:
                refuse_unreadable(problem)
        # the business components (components.yaml) lock fields too: they are resolved while the
        # tree is mapped, after the view model is bound. STRICT, like a code view: every restricted
        # component of the app is checked, not only the ones this layout names
        components = getattr(self, "components", None)
        by_pieces = components.app_wide_locked_by(self.mapper.authorized) if components is not None else {}
        from ..translations import locale_of

        any_spec = False
        locked: set[str] = set()
        hidden_fields: set[str] = set()
        pieces: set[str] = set()
        for spec_route in spec_routes:
            spec = self.yaml_specs.load_spec(spec_route)
            if spec is None:
                continue
            any_spec = True
            personal = (
                self.yaml_specs.load_spec_for(spec_route, self.mapper.authorized, locale_of(self.mapper))
                if spec.depends_on_request()
                else spec
            )
            if personal is None:
                continue
            if components is not None:
                kept, unseen = components.of_layout(spec.layout, personal.layout, self.mapper.authorized)
                by_pieces = {**by_pieces, **kept}
                pieces |= set(kept)
                hidden_fields |= unseen
            if personal is spec:
                continue
            if rq.action_id and rq.action_id in personal.refused_actions:
                action_guard.deny(f"action '{_for_log(rq.action_id)}' declares access: not satisfied")
            if rq.action_id == "__restfetch__":
                source_id = (rq.parameters or {}).get("_sourceId")
                if source_id is not None and str(source_id) in personal.refused_actions:
                    action_guard.deny(f"action '{_for_log(str(source_id))}' declares access: not satisfied")
            locked |= set(personal.locked_fields)
            hidden_fields |= set(personal.hidden_fields)
        if hidden_fields:
            # ...and what the layout hides from the caller is not SENT in the view model's state
            # either: the layout leaves the field out, its value travelled in the state all the same
            yaml_hidden.set(frozenset(hidden_fields))
        if hidden_fields or locked or pieces:
            # of the class that runs, wherever the request or the answer has one of it
            for name in self._view_model_names(rq):
                running = self.registry.known_type(name)
                if running is None and self._bindings_of(name)[0]:
                    # an authored file binds it: only such a name is ever imported, never one of the request alone
                    running = self.registry.authored_type(name)
                if running is not None:
                    shut(running, hidden_fields, locked | pieces)
        yaml_locked.set(frozenset({*locked, *hidden_fields, *(by_pieces if any_spec else ())}))
        narrowed = self._without_locked(rq, locked)
        return self._without_locked_by_pieces(narrowed, by_pieces) if any_spec else narrowed

    def _type_that_runs(self, rq: RunActionRq) -> str | None:
        """The view model the request will run: the registered type it names, else the one its
        route resolves to (Java's ``YamlUidlLoader.typeThatRuns``)."""
        try:
            cls = self.registry.resolve(rq.server_side_type, rq.route)
        except Exception:  # noqa: BLE001 - a lookup failure decides nothing
            cls = None
        return type_name(cls) if cls is not None else rq.server_side_type

    def _foreign_bindings_of(self, name: str | None, route: str) -> list[str] | None:
        """The authored routes binding view model ``name`` when the request names it at ``route``,
        a route that does NOT bind it — nor is a sub-path of one that does; None when no authored
        route binds the type or ``route`` is (under) one of its own (Java's foreignBindingsOf)."""
        if not name or not name.strip():
            return None
        name = name.strip()
        bound, own, declared = self._bindings_of(name)
        if not bound:
            return None
        path = str(route or "").split("?", 1)[0]
        segments = [x for x in path.split("/") if x]
        if any(x in (".", "..") for x in path.split("/")):
            return bound  # a ./.. spelling is no route of the type
        for n in range(len(segments), -1, -1):
            prefix = "/".join(segments[:n])
            if prefix in own and (prefix or not segments):
                # it is (under) one of them: that one's
                return None if n == len(segments) else [prefix]
            if prefix and prefix in declared:
                # another of its routes: only the ones that name it say something
                bound = [b for b in bound if b not in own]
            match = self.routes.match(prefix)
            if match is not None and (match.entry.view_model or "").strip() == name:
                return None
            spec = self.yaml_specs.load_spec(prefix) if n == len(segments) else None
            if spec is not None and (spec.model_view or "").strip() == name:
                return None
            if match is not None:
                break  # the deepest entry answering a prefix is another type's: foreign
        return bound or None

    def _files_above(self, rq: RunActionRq) -> list[str]:
        """The routes whose files say something of the classes that what runs extends: what is said of a class is
        said of the ones below it, at any route. Whose routes may be opened is not (Java's filesOf)."""
        out: list[str] = []
        for name in self._view_model_names(rq):
            running = self.registry.known_type(name)
            if running is None and self._bindings_of(name)[0]:
                running = self.registry.authored_type(name)
            for above in running.__mro__[1:] if running is not None else ():
                out += [r for r in self._bindings_of(type_name(above))[0] if r not in out]
        return out

    def _bindings_of(self, name: str) -> tuple[list[str], list[str], list[str]]:
        """Every route that opens view model ``name``: all of them; of those, its own that say what
        holds; and all the ones it declares."""
        bound = []
        for entry in self.routes.authored().routes:
            view_model = entry.view_model
            if not view_model:
                spec = self.yaml_specs.load_spec(entry.route)
                view_model = spec.model_view if spec is not None else None
            if view_model and view_model.strip() == name:
                bound.append(entry.route)
        # a definition file declaring viewModel: itself binds the type at its convention route
        inline = getattr(self.yaml_specs, "inline_bindings", None)
        for conv_route in (inline().get(name, ()) if inline is not None else ()):
            if conv_route not in bound:
                bound.append(conv_route)
        # the class's own routes open it too: those with a definition of their name, or closed to the
        # caller, say what holds
        declared = self.registry.routes_of(name)
        own = [
            r
            for r in declared
            if self._has_definition(r) or not self.routes.is_reachable(r, self.mapper.authorized)
        ]
        bound.extend(r for r in own if r not in bound)
        return bound, own, declared

    def _opened_elsewhere(self, cls: type, route: str) -> None:
        """Hides what the layouts of the routes that open ``cls`` hide from the caller, where ANOTHER
        page shows it."""
        name = type_name(cls)
        hidden, locked, _, files = self._kept_by_files(cls, route)
        shut(cls, hidden, locked)
        if not hidden:
            return
        if name not in self._said_elsewhere:
            self._said_elsewhere.add(name)
            action_guard.log.warning(
                "%s: another page shows it, without %s: the file of %s hides it from this caller. "
                "(Said once per class.)", name, ", ".join(sorted(hidden)), ", ".join(f"'{f}'" for f in files),
            )

    def _kept_by_files(self, cls: type, route: str) -> tuple[set[str], set[str], set[str], list[str]]:
        """What the layouts of the routes that open ``cls`` hide from the caller, lock for them and refuse them to run
        (and which hide something): at one of its own routes, that one's; anywhere else, all of them."""
        from ..translations import locale_of

        name = type_name(cls)
        hidden: set[str] = set()
        locked: set[str] = set()
        refused: set[str] = set()
        files: list[str] = []
        every, _, _ = self._bindings_of(name)
        if not every:
            return hidden, locked, refused, files
        foreign = self._foreign_bindings_of(name, route)
        at = route if self._has_definition(route) else self._deepest_spec_prefix(route)
        components = getattr(self, "components", None)
        for each in foreign if foreign is not None else [at] if at in every else every:
            if (problem := self.yaml_specs.problem_of(each)) is not None:
                refuse_unreadable(problem)
            spec = self.yaml_specs.load_spec(each)
            if spec is None:
                continue
            personal = (
                self.yaml_specs.load_spec_for(each, self.mapper.authorized, locale_of(self.mapper))
                if spec.depends_on_request()
                else spec
            )
            if personal is None:
                continue
            here = set(personal.hidden_fields)
            locked |= set(personal.locked_fields)
            refused |= set(personal.refused_actions)
            if components is not None:
                # what the business components it is made of keep from the caller
                kept, unseen = components.of_layout(spec.layout, personal.layout, self.mapper.authorized)
                here |= unseen
                locked |= set(kept)
            if here:
                hidden |= here
                files.append(each)
        return hidden, locked, refused, files

    def _view_model_names(self, rq: RunActionRq) -> list[str]:
        """The view models a request may run, by type name: the one it NAMES (as before), and the
        one that actually answers — the route's authored entry (which wins over the name, as in
        dispatch), else the named type when it is known, else whatever the route resolves to (a
        registered @ui route or one it is a sub-route of, or a convention page's ``viewModel:``).
        Lookups only: nothing named on the wire is imported."""
        names: list[str] = []

        def add(name: str | None) -> None:
            if name and name.strip() and name.strip() not in names:
                names.append(name.strip())

        named = (rq.server_side_type or "").strip() or None
        add(named)
        route = rq.route
        match = None
        if route is not None:
            try:
                match = self.routes.match(route)
                if named:
                    from .. import routed_tabs

                    mount = routed_tabs.mount_of(self.routes, route, named)
                    if mount is not None:
                        match = self.routes.match(mount)
            except Exception:  # noqa: BLE001 - an unmatchable spelling resolves nothing here
                match = None
        if match is not None and (match.entry.view_model or "").strip():
            add(match.entry.view_model)
            return names
        if named and self.registry.known_type(named) is not None:
            return names
        if route is None:
            return names
        resolved = self.registry.resolve(None, route)
        if resolved is None:
            by_prefix = self.registry.resolve_by_prefix(route)
            resolved = by_prefix[0] if by_prefix else None
        if resolved is not None:
            add(type_name(resolved))
            return names
        spec = self.yaml_specs.load_spec(route)
        if spec is not None:
            add(spec.model_view)
        return names

    def _has_definition(self, route: str) -> bool:
        """Whether a definition says what ``route`` draws, readable or not."""
        return (
            self.yaml_specs.load_spec(route) is not None
            or self.yaml_specs.problem_of(route) is not None
        )

    def _deepest_spec_prefix(self, route: str) -> str:
        """The longest proper prefix of ``route`` an authored entry answers with a definition (the
        route a sub-path belongs to), else ``route`` itself."""
        segments = [x for x in str(route or "").split("?", 1)[0].split("/") if x]
        for n in range(len(segments) - 1, 0, -1):
            prefix = "/".join(segments[:n])
            if self.routes.match(prefix) is not None and self._has_definition(prefix):
                return prefix
        return route

    @staticmethod
    def _without_locked_by_pieces(rq: RunActionRq, locked_by: dict[str, str]) -> RunActionRq:
        from ..component_registry import without_locked

        state = rq.component_state or {}
        narrowed = without_locked(rq.route or "", state, locked_by)
        return rq if narrowed is state else rq.model_copy(update={"component_state": narrowed})

    @staticmethod
    def _without_locked(rq: RunActionRq, locked) -> RunActionRq:
        state = rq.component_state or {}
        if locked and any(k in state for k in locked):
            narrowed = {k: v for k, v in state.items() if k not in locked}
            rq = rq.model_copy(update={"component_state": narrowed})
        return rq

    def _handle_routed(self, rq: RunActionRq, request_base_url: str | None = None) -> UIIncrement:
        token = _route_seed.set(self.routes.match(rq.route))
        try:
            return self._seed_increment(self._handle_inner(rq, request_base_url), rq)
        finally:
            _route_seed.reset(token)
