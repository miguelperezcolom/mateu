"""Request dispatch: route seeds (routes.yaml state/appState/data/appData) and the reserved and routed actions (Java's RunActionUseCase / ActionInstanceCreator)."""

from __future__ import annotations

from mateu_ui.dtos import (
    Action,
    ClientSideComponent,
    RestAction,
    RestDataSource,
    ServerSideComponent,
    Trigger,
    UIFragment,
    UIIncrement,
)
from mateu_ui.uidl import (
    CalendarPage,
    ComponentTreeSupplier,
    DataManagement,
    GanttPage,
    RecordSwitcherSupplier,
    TodoList,
    Wizard,
)

from .. import action_guard, capabilities, crud_navigation
from ..agent_push import ACTIONS as AGENT_PUSH_ACTIONS
from ..push import PUSH_ACTIONS
from ..mapper import set_current_audience, set_current_translate
from ..mapper._common import busy_label_of, crud_element_type, listing_types
from ..registry import normalize, type_name
from .. import layout_delta
from ._base import MixinBase
from ._common import (
    _route_seed,
    RunActionRq,
)
from .. import uploaded_import
from mateu_ui.dtos import UICommand
from mateu_ui.uidl import UploadEnabled


class DispatchMixin(MixinBase):
    def _seed_increment(self, inc: UIIncrement, rq: RunActionRq) -> UIIncrement:
        """Apply a matched route's `appState`/`appData` seeds onto the response (component `data`
        rides on the component via the mapper's __restdata__ path; `state` was folded into the
        component state at resolution). appState is merged UNDER the client's app state so the
        route's values are defaults and the persisted @app_context still wins; appData is emitted
        on the app metadata (mirrors ReflectionUiIncrementMapper.mapToAppState + AppDto.appDataSource)."""
        seed = _route_seed.get()
        if seed is None:
            return inc
        entry = seed.entry
        if entry.app_state:
            merged = dict(entry.app_state)
            merged.update(rq.app_state or {})
            inc = inc.model_copy(update={"app_state": merged})
        # `data`: the route names a component-scope source. Advertise the same synthetic
        # __restdata__ action + OnLoad trigger the @rest_data surface uses, so the client fetches it
        # and merges it into the state (mirrors Java's ActionMapper/TriggerMapper reading _routeData).
        if entry.data is not None:
            inc = self._advertise_route_data(inc, entry.data)
        # `appData`: an app-scope source, emitted on the app metadata (AppDto.appDataSource) so the
        # shell fetches it once. Applied only when the response carries the app shell.
        if entry.app_data is not None:
            inc = self._advertise_route_app_data(inc, entry.app_data)
        return inc

    @staticmethod
    def _rest_action_from_ref(source) -> RestAction:
        """A client-side REST descriptor for a route-declared data/appData source (a ref into
        sources.yaml, or an inline endpoint). Blank result_path merges the whole response."""
        return RestAction(
            source=RestDataSource(
                ref=source.ref,
                url=source.url,
                method=source.method,
                body=source.body,
                items_path=source.items_path,
                value_path=source.value_path,
                label_path=source.label_path,
                proxy=source.proxy,
            ),
            success_message=None,
            result_path="",
        )

    def _advertise_route_data(self, inc: UIIncrement, source) -> UIIncrement:
        rest_action = self._rest_action_from_ref(source)
        for i, frag in enumerate(inc.fragments):
            comp = frag.component
            if not isinstance(comp, ServerSideComponent):
                continue
            actions = list(comp.actions or [])
            if not any(a.id == "__restdata__" for a in actions):
                actions.append(
                    Action(id="__restdata__", validation_required=False, rest_action=rest_action)
                )
            triggers = list(comp.triggers or [])
            if not any(
                (isinstance(t, Trigger) and t.type == "OnLoad" and t.action_id == "__restdata__")
                or (isinstance(t, dict) and t.get("type") == "OnLoad" and t.get("actionId") == "__restdata__")
                for t in triggers
            ):
                triggers.append(Trigger(type="OnLoad", action_id="__restdata__"))
            new_comp = comp.model_copy(update={"actions": actions, "triggers": triggers})
            inc.fragments[i] = frag.model_copy(update={"component": new_comp})
            break
        return inc

    def _advertise_route_app_data(self, inc: UIIncrement, source) -> UIIncrement:
        rest_source = RestDataSource(
            ref=source.ref,
            url=source.url,
            method=source.method,
            body=source.body,
            items_path=source.items_path,
            value_path=source.value_path,
            label_path=source.label_path,
            proxy=source.proxy,
        )
        for i, frag in enumerate(inc.fragments):
            comp = frag.component
            if isinstance(comp, ClientSideComponent) and getattr(comp.metadata, "type", None) == "App":
                # app-data becomes a REQUIRED capability the moment an app-scope source is present
                # (the descriptor never contradicts the metadata it is derived from). Sorted+deduped.
                caps = set(getattr(comp.metadata, "required_capabilities", []) or [])
                caps.add(capabilities.APP_DATA)
                new_meta = comp.metadata.model_copy(
                    update={
                        "app_data_source": rest_source,
                        "required_capabilities": sorted(caps),
                    }
                )
                new_comp = comp.model_copy(update={"metadata": new_meta})
                inc.fragments[i] = frag.model_copy(update={"component": new_comp})
                break
        return inc

    def _handle_inner(self, rq: RunActionRq, request_base_url: str | None = None) -> UIIncrement:
        token = crud_navigation.current.set(None)
        try:
            return self._handle_resolved(rq, request_base_url)
        finally:
            crud_navigation.current.reset(token)

    def _declared_for_the_view(self, rq: RunActionRq) -> dict[str, str]:
        """The parameters of the @ui route answering the request, when they are the state of the view it is for:
        not a list's, nor those of the page around an island."""
        declared = self.registry.path_params(rq.route)
        found = self.registry.resolve_by_prefix(rq.route) if declared else None
        if found is None or crud_element_type(found[0]) is not None or listing_types(found[0]) is not None:
            return {}
        named = self.registry.known_type(rq.server_side_type)
        return declared if named is None or named is found[0] or "__mateu_app__" in named.__dict__ else {}

    def _handle_resolved(self, rq: RunActionRq, request_base_url: str | None = None) -> UIIncrement:
        # 0. Audience projection: the appState value under "audience" (the @app_context selector
        # named audience) filters Audience()-marked members for the whole request.
        set_current_audience(rq.app_state.get("audience"))
        # busy labels are translated like the button labels, through the request's translator
        set_current_translate(self.mapper.T)

        # the parameters of a @ui route (@ui("/things/:thing_id")) are the view's state; what the
        # client already holds wins (the order of RouteMatch.params). A list takes them from the address
        # (page_scope.bind_list): in its state they would be fields of the record its form saves
        declared = self._declared_for_the_view(rq)
        if declared:
            state = rq.component_state or {}
            missing = {k: v for k, v in declared.items() if state.get(k) is None}
            rq = rq.model_copy(update={"component_state": {**state, **missing}})

        # 0b. Visual-builder contract: the ModelView's bindable fields + actions instead of a render
        # (the tooling POSTs a sync request with the ModelView as serverSideType and this action;
        # mirrors Java's __contract__ reserved action).
        if rq.action_id == "__contract__" and rq.server_side_type:
            cls = self.registry.resolve(rq.server_side_type, rq.route)
            if cls is not None:
                return self._contract_response(cls, rq)

        # 0c. Visual-builder live preview: render arbitrary YAML page text (the plugin's preview
        # pane POSTs the editor buffer under _yaml). No ModelView binding — layout only (mirrors
        # Java's __preview__ reserved action / YamlUidlLoader.parseText).
        # The AI chat's built-in render target posts it too (render-screen with no subscriber on
        # screen): with no YAML it answers the same "Invalid or empty YAML" notice as Java.
        if rq.action_id == "__preview__":
            return self._preview_response(str((rq.parameters or {}).get("_yaml") or ""), rq)

        # 0c'. Authoring validation: the report of arbitrary YAML text (parameters._yaml) on
        # appData._validation — the MCP authoring tools' validator (mirrors Java's __validate__).
        if rq.action_id == "__validate__":
            from ..action_guard import MateuForbiddenException
            from ..authoring_gate import validation_served

            if not validation_served(getattr(self, "authoring_open", False)):
                raise MateuForbiddenException(
                    "__validate__ is served only to MCP callers, or with the MCP endpoint enabled "
                    "or in dev mode"
                )
            return self._validate_response(rq.parameters.get("_yaml"))

        # 0c''. Live UI push: the UI side of the agent channel — app-level, answered whatever the
        # type and route (mirrors Java's agentpush runners; the stream is the adapter's SSE).
        if rq.action_id in AGENT_PUSH_ACTIONS:
            return self.agent_push_action(rq)

        # 0c'''. Remote push: the phone registers / forgets its push token — app-level, whatever
        # the type and route (mirrors Java's PushActionRunner).
        if rq.action_id in PUSH_ACTIONS:
            return self.push_action(rq)

        # 0d. Proxy-mode external fetch: a proxy source's renderer POSTs __restfetch__ with
        # _sourceKind/_sourceId + component state; resolve the DECLARED source (never a client url),
        # inject ${secret.X} and fetch server-side, returning the raw JSON on app_data._restfetch
        # (mirrors Java's __restfetch__ reserved action).
        if rq.action_id == "__restfetch__":
            return self._rest_fetch_response(rq)
        # 0d+. A data-authored shell's PROXIED sources (its pickers, inbox, palette search): the
        # browser names the ROLE, never a url (Java's RestProxyCalls.appSourceCall).
        if rq.action_id == "_appsource":
            from .. import yaml_app_shell

            return yaml_app_shell.app_source_response(self, rq)

        # 0d'. A FRESH deep link (consumedRoute "_empty", no type yet) to one of the root app's menu
        # routes — or a route under one, a CRUD sub-route — renders the APP SHELL opening on that
        # route, so a bookmarked /products shows the header and the menu around the screen (Java
        # parity: there the root app answers a deep link and the shell loads the route inside).
        if not rq.action_id and not rq.server_side_type and rq.consumed_route == "_empty":
            app_t = self.registry.app_type
            if app_t is not None and self._app_menu_claims(app_t, rq.route, request_base_url):
                return self.render_app(app_t, rq, request_base_url, home_route_override=rq.route)

        # 0f. Routed tabs: an APP the client names by type that the AUTHORED route table binds under
        # the request route (a record master, a deep link to one of its tabs) renders ITSELF — its
        # tabs, the rest of the path as its home (Java's ActionInstanceCreator: the known type's
        # mount, the app not on screen yet).
        routed_mount = None
        if not rq.action_id and not rq.server_side_type:
            # a load naming no type (a fresh deep link, a reload) of a TAB of a record master that
            # is not on screen yet: the master renders it in its slot (Java's
            # RouteChains.pendingAppAncestor)
            from .. import routed_tabs

            ancestor = routed_tabs.pending_app_ancestor(
                self.routes, self.registry, rq.route, rq.consumed_route
            )
            if ancestor is not None:
                return self.render_app(ancestor[0], rq, request_base_url, routed_mount=ancestor[1])
        if not rq.action_id and rq.server_side_type:
            from .. import routed_tabs

            routed_mount = routed_tabs.mount_of(self.routes, rq.route, rq.server_side_type)
            if routed_mount is not None:
                # safe to import: mount_of found an AUTHORED entry binding exactly this name
                master = self.registry.authored_type(rq.server_side_type)
                if master is not None and "__mateu_app__" in master.__dict__:
                    return self.render_app(master, rq, request_base_url, routed_mount=routed_mount)

        # 0e. A menu leaf carries the APP's serverSideType (Java parity: there the app resolves its
        # own menu routes), so loading a menu route the app does not render itself — a route owned
        # by a registered view, or one of its CRUD sub-routes — loads that view, not the app again
        # (which the shell would nest inside its own content area).
        if not rq.action_id and rq.server_side_type and routed_mount is None:
            app_t = self.registry.resolve(rq.server_side_type, None)
            if app_t is not None and "__mateu_app__" in app_t.__dict__:
                owner = self.registry.resolve_by_prefix(rq.route)
                if owner is not None and owner[0] is not app_t:
                    rq = rq.model_copy(update={"server_side_type": type_name(owner[0])})
                elif self._is_record_route_under(app_t, rq.route):
                    # a RECORD route an author registered under the app (hotels/:code): the record's
                    # page, not the app inside itself (Java's authoredRecordRouteUnderTheApp). The
                    # app the request names keeps its own gate.
                    action_guard.ensure_class_access(self.mapper, app_t)
                    rq = rq.model_copy(update={"server_side_type": None})

        # 1. App shell at the root route — unless this is the shell's own CONTENT load: an app with
        # no home route aims its content area at the "_no_home_route" sentinel with its own type,
        # and answering the shell again nested a second shell inside the first, which asked again
        # (the browser's loop guard). That load renders the app as a page, as Java does.
        if not rq.action_id:
            t0 = self.registry.resolve(rq.server_side_type, rq.route)
            if t0 is not None and "__mateu_app__" in t0.__dict__:
                if _is_terminal_route(rq.route):
                    # The shell's content slot loading the home of an app that declares none
                    # ("_no_home_route" / "_page"): Java renders the app class as a plain page
                    # (ActionInstanceCreator.isTerminalRoute). Answering the shell again nested it
                    # inside its own content area, which reloaded it forever.
                    return self._handle_view(t0, rq, None)
                return self.render_app(t0, rq, request_base_url)

        # 1a. A lazy tab's LEVEL island (/_level/<Host>/<key>): the nested form the host holds
        # under that key, drawn on its own with no page title (Java's LevelIslands).
        level = self._level_island(rq)
        if level is not None:
            action_guard.ensure_class_access(self.mapper, level[0])
            return self._handle_view(level[1], rq, None)

        # 1b. An Auditable view's History (and its dialog's own search): answered before the view's
        # own handlers, which would refuse it or answer the dialog's search with their rows (Java's
        # AuditActionRunner, checked before a view's action handlers).
        audited = self.audited_type(rq)
        if audited is not None:
            return self.audit_action(audited, rq)

        # A page authored over a crud's sub-screen (<base>/:id, /:id/edit, /new) answers instead of
        # the crud: explicit beats derived (Java's authored registry); over a Crud it gets the crud's
        # navigation (crud_navigation).
        sub_page = crud_navigation.sub_page(self, rq)
        if sub_page is not None:
            crud_navigation.current.set(sub_page)
            if rq.server_side_type and self.registry.known_type(rq.server_side_type) is not sub_page.view_type:
                rq = rq.model_copy(update={"server_side_type": None})

        # 2. A Crud (by serverSideType or route prefix) — list / detail / new / edit + actions.
        c = self.resolve_crud(rq) if sub_page is None else None
        if c is not None:
            return self.handle_crud(*c, rq)

        # 2a. A capability Listing (by serverSideType or route prefix) — the listing plus ONLY
        # the routes/actions of the capabilities the class declares (mirrors Java's
        # CapabilityCrud bridging).
        lst = self.resolve_listing(rq) if sub_page is None else None
        if lst is not None:
            return self.handle_listing(*lst, rq)

        # 2a'. An EditableView / MasterDetailView (by serverSideType or route prefix, so its
        # /edit · /view · /__md/<key> sub-routes resolve) — Java's MultiView orchestrators.
        orchestrated = self.resolve_orchestrated_view(rq) if sub_page is None else None
        if orchestrated is not None:
            return self.handle_orchestrated_view(*orchestrated, rq)

        # The AUTHORED registry answers before the decorator-declared views — explicit beats
        # derived, the same precedence the layout and page inference already use. Its parameters are
        # folded into the component state here, at the single point every downstream step reads:
        #
        #   fixed > client state > path > query > defaults
        #
        # The fixed ones are re-applied on the SERVER rather than trusted from the client, because
        # route resolution also runs in the browser (a statically deployed mount has no server to
        # ask) and a parameter pinned only there would be a suggestion, not a constraint.
        route_match = self.routes.match(rq.route)
        if rq.server_side_type:
            # the type the client names is resolved where it is MOUNTED in the route — the shortest
            # prefix the authored table binds to it (Java's ActionInstanceCreator.mountOf): a page
            # with routed in-page tabs on /vcn/7/gateways is the page answering /vcn/7
            from .. import routed_tabs

            route_match = routed_tabs.entry_of(
                self.routes, rq.route, rq.server_side_type, self.registry.known_type(rq.server_side_type)
            )
        type_ = None
        client_state = dict(rq.component_state or {})
        route_seeds = False
        if route_match is not None:
            from ..request_context import current_request

            in_flight = current_request()
            query = dict(in_flight.query_params) if in_flight is not None else {}
            # What makes a definition-only page's route SEED it (Java's seedBareLayout): a path
            # parameter alone does not — the browser resolves ${state.x} from the route itself.
            entry = route_match.entry
            route_seeds = bool(
                entry.data is not None
                or entry.app_data is not None
                or entry.app_state
                or entry.state
                or entry.default_params
                or entry.fixed_params
                or query
            )
            rq = rq.model_copy(
                update={
                    "component_state": route_match.params(rq.component_state or {}, query)
                }
            )
            if route_match.entry.view_model:
                type_ = self.registry.authored_type(route_match.entry.view_model)
        if type_ is None:
            type_ = self.registry.resolve(rq.server_side_type, rq.route)
        from ..translations import locale_of

        # As THIS request sees it: access keys applied for the caller, ${i18n.…} for their locale.
        yaml_spec = self.yaml_specs.load_spec_for(
            rq.route, self.mapper.authorized, locale_of(self.mapper)
        )
        # A FRESH deep link (consumedRoute "_empty") to a route of a mount whose root is a
        # `type: AppShell`: the SHELL answers, opening on that route — the page is its content load
        # (Java's ActionInstanceCreator.wrapsInAppShell).
        if not rq.action_id and not rq.server_side_type and rq.consumed_route == "_empty":
            from .. import yaml_app_shell

            mount, mount_home = yaml_app_shell.mount_of(self.routes, rq.route)
            relative = normalize(rq.route)[len(mount):].strip("/") if mount else normalize(rq.route)
            if relative and not _is_terminal_route(rq.route):
                root = self.yaml_specs.load_spec_for(
                    mount, self.mapper.authorized, locale_of(self.mapper)
                )
                if root is not None and isinstance(root.layout, yaml_app_shell.YamlAppShell):
                    return self.fragment_response(
                        "",
                        self.with_back_link(
                            yaml_app_shell.app_component(
                                # aimed at the route as Java aims it: "/about", the route the
                                # shell's content slot loads (a bundle pins this answer)
                                self.mapper, root.layout, mount, mount_home, home_route="/" + relative
                            ),
                            yaml_app_shell.back_link_parent(root.layout.node),
                        ),
                        rq,
                        with_title_command=False,
                    )
        if type_ is None and yaml_spec is not None:
            # A route with no view class → a YAML page. A bare layout renders as a static, unbound
            # page; a page that declares viewModel: instantiates that logic class (state + actions)
            # and renders the YAML layout bound to it (mirrors Java's ActionInstanceCreator.load_yaml).
            from .. import yaml_app_shell

            if isinstance(yaml_spec.layout, yaml_app_shell.YamlAppShell):
                # A `type: AppShell` definition: the App of the mount, named by no class (Java's
                # YamlAppLoader); it emits no window title of its own, as an @app class does not.
                mount, mount_home = yaml_app_shell.mount_of(self.routes, rq.route)
                return self.fragment_response(
                    "",
                    self.with_back_link(
                        yaml_app_shell.app_component(self.mapper, yaml_spec.layout, mount, mount_home),
                        yaml_app_shell.back_link_parent(yaml_spec.layout.node),
                    ),
                    rq,
                    with_title_command=False,
                )
            if not yaml_spec.model_view:
                # The route's seeds (state:, fixed/default params, a query string) are the page's
                # state: a bare layout has nowhere to hold them, so a seeded page is wrapped, as
                # Java's SeededYamlPage does (they were dropped: ${state.x} rendered blank). So are
                # declared actions/triggers/pageType and a proxied source. A path parameter ALONE is
                # no seed: such a page answers its bare layout, as Java's seedBareLayout does.
                page_actions = self._definition_page_actions(yaml_spec)
                # a field hidden from the caller (eyesOnly:/access:) never gets a value from the
                # route either: a state:/defaultParams:/fixedParams: seed of it would otherwise
                # travel to that caller (a read-only field keeps its seed: it is drawn, with it).
                # So does one a business component the layout names hides: compositions are
                # resolved while the page is mapped, after this seeding
                hidden = set(yaml_spec.hidden_fields)
                components = getattr(self, "components", None)
                if components is not None:
                    from ..component_registry import component_refs_in

                    hidden |= components.hidden_for(
                        component_refs_in(yaml_spec.layout), self.mapper.authorized
                    )
                if hidden:
                    rq = rq.model_copy(
                        update={
                            "component_state": {
                                k: v
                                for k, v in (rq.component_state or {}).items()
                                if k not in hidden
                            }
                        }
                    )
                    client_state = {k: v for k, v in client_state.items() if k not in hidden}
                wraps = bool(
                    route_seeds or yaml_spec.page_type or page_actions or list(yaml_spec.triggers)
                )
                # wrapped: every parameter folded in (path ones too); a page with no route entry
                # keeps the client's state, as Java's (componentState)
                seeded = (
                    dict(rq.component_state or {}) if route_match is not None else client_state
                )
                title_state = seeded if wraps else client_state
                # the route's PATTERN names the window, never the concrete path's id
                title_route = route_match.entry.route if route_match is not None else rq.route
                return self.fragment_response(
                    _definition_window_title(yaml_spec.layout, title_state, title_route),
                    _with_declared_page_type(
                        self.mapper.map_component(yaml_spec.layout),
                        yaml_spec.page_type,
                        rq,
                        seeded,
                        page_actions,
                        yaml_spec,
                        wraps,
                    ),
                    rq,
                    flatten=False,
                )
            type_ = self.registry.authored_type(yaml_spec.model_view)
        if type_ is None:
            return self.error(f"Route not found: {rq.route}")
        # A YAML page bound to this modelView re-applies its layout on every render (first load AND
        # any in-place re-render) so the layout stays authoritative (mirrors Java's
        # ReflectionObjectToComponentMapper.layout_for_route).
        bound_spec = yaml_spec is not None and yaml_spec.model_view == type_name(type_)
        layout_override = yaml_spec.layout if bound_spec else None
        # A layoutDelta: page re-applies its delta over the view model's INFERRED layout on every
        # render of this request (Java's LayoutDeltaApplier).
        delta_token = layout_delta.activate(type_, yaml_spec.delta if bound_spec else None)
        try:
            increment = self._handle_view(type_, rq, layout_override)
        finally:
            layout_delta.deactivate(delta_token)
        # A `pageType:` the bound definition declares wins over the inferred one, as its layout does
        # (Java's ReflectionObjectToComponentMapper.pageTypeOf).
        if bound_spec and yaml_spec.page_type:
            increment = _with_page_type_on_view(increment, type_name(type_), yaml_spec.page_type)
        return increment

    def _is_record_route_under(self, app_type: type, route: str | None) -> bool:
        """Whether ``route`` is an authored one with a path parameter that shows another view than
        the app, deeper than the app's own route."""
        from ..registry import normalize

        path = normalize(route)
        if not path or "_level" in path or "/_" in path:
            return False
        found = self.routes.match(route)
        if found is None or not found.path_params or not found.entry.view_model:
            return False
        own = normalize(app_type.__dict__.get("__mateu_app_route__") or app_type.__dict__.get("__mateu_ui__") or "")
        return found.entry.view_model != type_name(app_type) and len(normalize(found.entry.route)) > len(own)

    def _level_island(self, rq: RunActionRq):
        """``(host type, level type)`` a ``/_level/<Host>/<key>`` route addresses: a known host
        class (registered, or bound by the authored table) holding, at that dash path, a nested
        form whose type is the request's server-side type — nothing else is resolved by type."""
        parts = normalize(rq.route).split("/")
        if len(parts) != 3 or parts[0] != "_level" or not rq.server_side_type:
            return None
        from .. import host_save_islands
        from ..mapper.layout import LayoutMapperMixin

        hosts = list(getattr(self.registry, "classes", []) or [])
        hosts += [t for t in getattr(self.registry, "_authored", {}).values() if t not in hosts]
        try:
            authored = self.routes.authored().routes if self.routes is not None else ()
        except Exception:  # noqa: BLE001 - no authored table
            authored = ()
        for entry in authored:
            vm = getattr(entry, "view_model", None) or ""
            if vm.rpartition(".")[2] == parts[1]:
                # an AUTHORED binding: safe to import
                t = self.registry.authored_type(vm)
                if t is not None and t not in hosts:
                    hosts.append(t)
        for host in hosts:
            if getattr(host, "__name__", None) != parts[1]:
                continue
            f = host_save_islands.field_at(host, parts[2])
            if (
                f is not None
                and LayoutMapperMixin.is_lazy_level(f)
                and type_name(f.type) == rq.server_side_type
            ):
                return host, f.type
        return None

    def _app_menu_claims(self, app_t, route: str | None, request_base_url: str | None) -> bool:
        """Whether ``route`` is one of the root app's menu routes, or a route under one (a CRUD
        sub-route such as ``products/P-001``)."""
        norm = normalize(route)
        if not norm:
            return False
        try:
            menu = getattr(self.mapper.map_app(app_t, request_base_url).metadata, "menu", None) or []
        except Exception:  # noqa: BLE001 - an app that cannot map claims nothing
            return False

        def claims(items) -> bool:
            for item in items:
                if getattr(item, "remote", False) or getattr(item, "rules", None):
                    continue
                leaf = normalize(getattr(item, "route", "") or "")
                if leaf and (norm == leaf or norm.startswith(leaf + "/")):
                    return True
                if claims(getattr(item, "submenus", None) or []):
                    return True
            return False

        return claims(menu)

    def _handle_view(self, type_, rq: RunActionRq, layout_override) -> UIIncrement:
        # a view bound only by the authored table (routes.yaml viewModel:, a page's viewModel:) is
        # resolved by name, past _handle_core's check of the @ui/@app classes: gated here, once
        action_guard.ensure_class_access(self.mapper, type_)

        # 2b. The notification inbox's app-level actions — dispatched with the app's
        # serverSideType (the same rail as the @app_context pickers' remote search), exempt
        # from regular action resolution.
        if rq.action_id in (
            "_notifications-list", "_notifications-read", "_notifications-act",
            "_notifications-dismiss", "_notifications-open",
        ):
            return self.notifications_action(type_, rq)

        # 2b'. Saved listing views kept on the server — the same app-level rail (mirrors Java's
        # SavedViewsActionRunner).
        if (rq.action_id or "").startswith("_saved-views-"):
            return self.saved_views_action(rq)

        # 2c. The command palette's entity search — same app-level rail (mirrors Java's
        # GlobalSearchActionRunner).
        if rq.action_id == "_globalsearch":
            return self.global_search_action(type_, rq)

        # 2c'. The @app_context pickers' search — the same app-level rail (mirrors Java's
        # AppContextSearchActionRunner).
        if (rq.action_id or "").startswith(self.APP_CONTEXT_SEARCH_PREFIX):
            return self.app_context_search_action(type_, rq)

        # 2d. The idle warning's keep-alive and the live-updates stream are app-level too (mirrors
        # Java's KeepAliveActionRunner / LiveUpdatesActionRunner; the stream itself is served by
        # the adapter's SSE endpoint).
        if rq.action_id == "_keep-alive":
            return self.keep_alive_action(type_, rq)
        if rq.action_id == "_live-updates":
            return self.live_updates_snapshot()
        # 2d'. Record presence: a page reports itself, the app answers who else is there (mirrors
        # Java's PresenceActionRunner).
        if rq.action_id == "_presence":
            return self.presence_action(type_, rq)
        # 2d''. Offline operation + sync: the manifest, a screen's pack, a dataset's pull and a
        # device's change (mirrors Java's OfflineActionRunner; design/offline/protocol.md).
        from .. import offline

        if offline.is_offline_action(rq.action_id):
            return offline.answer(self, type_, rq)

        # 3. A wizard.
        if issubclass(type_, Wizard):
            return self.handle_wizard(type_, rq)

        # 3b. A model with a ComponentAdapter: rebuilt from the state by the adapter, rendered
        # through it, its listed action ids run on the model (Java's AdapterInstanceFactory +
        # AdaptedComponentTree).
        adapter = self.registry.adapter_for(type_) if hasattr(self.registry, "adapter_for") else None
        if adapter is not None:
            return self.handle_adapted(type_, adapter, rq)

        # 4. A plain view.
        instance = type_()
        self.bind_state(instance, rq.component_state)
        # a CollectionDetail's selection travels as state._selectedId (Java's key, the one the
        # renderers mark the open row from); "selectedId", bound above, is still read
        from mateu_ui.uidl import CollectionDetail as _CollectionDetail

        if isinstance(instance, _CollectionDetail):
            selected = (rq.component_state or {}).get(_CollectionDetail.SELECTED_ID_KEY)
            if selected is not None:
                instance.select(selected)
        # the URL is the selection: a reload, a shared link or Back/forward load ?item= / ?record=
        from . import selection_in_url
        from mateu_ui.uidl import GeneralOverview as _GeneralOverview

        if isinstance(instance, _GeneralOverview):
            # a level of a trail: its records go to the breadcrumb's switcher (navigation in depth
            # §7), which replaces its own (Java's GeneralOverview.isHidden("record"))
            from .. import routed_tabs as _routed_tabs

            if _routed_tabs.trail_of(self.routes, self.registry, selection_in_url.route_with_query.get() or rq.route):
                options = [(o[0], o[1]) for o in instance.switcher_options()]
                if options:
                    setattr(instance, "_switcher_in_trail", True)  # read by GeneralOverview.component()
                    _routed_tabs.trail_siblings.set((selection_in_url.RECORD, options))
        if not rq.action_id:
            if isinstance(instance, _CollectionDetail):
                item = selection_in_url.from_url(rq, selection_in_url.ITEM)
                if item is not None:
                    instance.select(item)
            if isinstance(instance, _GeneralOverview):
                record = selection_in_url.from_url(rq, selection_in_url.RECORD)
                if record is not None:
                    instance.record = record
        if isinstance(instance, (TodoList, CalendarPage)):
            # The archetype's data (and its click's action_on) may depend on the inbound
            # request — the port's analogue of Java's HttpRequest injection.
            instance.http_request = rq  # type: ignore[assignment]
        # 4a. A list (grid) field's row editing: add / select / create / save / move / remove
        # edit the rows held in the form state (Java's FieldCrudActionRunner).
        list_action = self.list_field_action(type_, rq.action_id)
        if list_action is not None:
            return self.handle_list_field_action(type_, *list_action, rq)
        if rq.action_id and rq.action_id.startswith("search-"):
            return self.field_search(instance, rq)
        if rq.action_id and rq.action_id.startswith("codesearch-"):
            return self.field_code_search(type_, rq, instance)
        if not rq.action_id:
            return self.render(type_, instance, rq, layout_override)
        sub_page = crud_navigation.current.get()
        if (sub_page is not None and sub_page.view_type is type_ and rq.action_id in sub_page.targets
                and not crud_navigation.owns(type_, rq.action_id)):
            return UIIncrement(commands=[UICommand(
                target_component_id=self.target(rq), type="NavigateTo", data=sub_page.targets[rq.action_id])])
        # 4a'. The header record switcher's pick (_switchRecord, the picked value in _record):
        # runs the page's switch_to; None (or the page itself) re-renders in place (mirrors
        # Java's RecordSwitcherActionRunner).
        if (
            isinstance(instance, RecordSwitcherSupplier)
            and rq.action_id == RecordSwitcherSupplier.ACTION_ID
        ):
            raw = (rq.parameters or {}).get(RecordSwitcherSupplier.VALUE_PARAMETER)
            result = instance.switch_to(None if raw is None else str(raw))
            if result is None or result is instance:
                return self.render(type_, instance, rq, layout_override)
            return self.map_result(result, rq)
        # 4a''. A CollectionDetail's built-in actions (Java's @Action methods on the archetype):
        # the listing's row-open "view" (the row's id in id, else _clickedRow.id, else _item) and
        # the older selectCollectionItem (_item) select a row and re-render in place; the listing's
        # own "search" answers the same rows as data; filterCollection re-renders with the search.
        from mateu_ui.uidl import CollectionDetail

        if isinstance(instance, CollectionDetail) and rq.action_id in CollectionDetail.ACTION_IDS:
            params = rq.parameters or {}
            if rq.action_id == "view":
                row_id = params.get("id")
                clicked = params.get("_clickedRow")
                if row_id is None and isinstance(clicked, dict):
                    row_id = clicked.get("id")
                if row_id is None:
                    row_id = params.get("_item")
                if row_id is not None:
                    instance.select(row_id)
                return selection_in_url.with_selection_in_url(
                    self.render(type_, instance, rq), rq, self.target(rq), selection_in_url.ITEM, row_id
                )
            elif rq.action_id == "selectCollectionItem":
                instance.select(params.get("_item"))
                return selection_in_url.with_selection_in_url(
                    self.render(type_, instance, rq),
                    rq,
                    self.target(rq),
                    selection_in_url.ITEM,
                    params.get("_item"),
                )
            elif rq.action_id == "search":
                return UIIncrement.of(
                    fragments=[
                        UIFragment(
                            target_component_id=self.target(rq),
                            data={CollectionDetail.COLLECTION_ID: instance.collection_page()},
                            action="Replace",
                        )
                    ]
                )
            return self.render(type_, instance, rq)
        # 4b. Archetype in-place actions (CollectionDetail / GeneralOverview): selection, search
        # filtering and record switching mutate the bound state and re-render the tree — no
        # navigation, no method dispatch.
        if isinstance(instance, ComponentTreeSupplier):
            if rq.action_id == "selectCollectionItem":
                raw = rq.parameters.get("_item") if rq.parameters else None
                instance.selected_id = None if raw is None else str(raw)  # type: ignore[attr-defined]
                return self.render(type_, instance, rq)
            if rq.action_id == "switchRecord" and isinstance(instance, _GeneralOverview):
                return selection_in_url.with_selection_in_url(
                    self.render(type_, instance, rq),
                    rq,
                    self.target(rq),
                    selection_in_url.RECORD,
                    instance.record,
                )
            if rq.action_id in ("filterCollection", "switchRecord"):
                return self.render(type_, instance, rq)
        # 4c. A CalendarPage's built-in actions: the toolbar chevrons/Today move the displayed
        # period (a month, week or day by the view) and the view buttons (parameters._view)
        # switch the view, both re-rendering; a date cell click (parameters._date) runs
        # action_on_day; an event click ACTS on the
        # event — the frontend sends it as parameters._clickedEvent = {id, title, date, color}
        # and the archetype finds it back by id, its action_on result mapping as a regular
        # action result (a route string → NavigateTo); "+ Create" runs create_action. Unknown
        # events / None results just re-render the page (mirrors Java's CalendarPage actions
        # returning `this`).
        if isinstance(instance, CalendarPage):
            if rq.action_id == "openCalendarEvent":
                opened = instance.open_calendar_event(self._clicked_event_id(rq))
                return self.map_result(opened, rq) if opened is not None else self.render(type_, instance, rq)
            if rq.action_id == "previousCalendarMonth":
                instance.previous_calendar_month()
                return self.render(type_, instance, rq)
            if rq.action_id == "nextCalendarMonth":
                instance.next_calendar_month()
                return self.render(type_, instance, rq)
            if rq.action_id == "goCalendarToday":
                instance.go_calendar_today()
                return self.render(type_, instance, rq)
            if rq.action_id == "goCalendarToDate":
                instance.go_calendar_to_date((rq.parameters or {}).get("_date"))
                return self.render(type_, instance, rq)
            if rq.action_id == "switchCalendarView":
                instance.switch_calendar_view(
                    (rq.parameters or {}).get("_view"), (rq.parameters or {}).get("_date")
                )
                return self.render(type_, instance, rq)
            if rq.action_id == "openCalendarDay":
                opened_day = instance.open_calendar_day((rq.parameters or {}).get("_date"))
                return (
                    self.map_result(opened_day, rq)
                    if opened_day is not None
                    else self.render(type_, instance, rq)
                )
            if rq.action_id == "createCalendarEvent":
                created = instance.create_calendar_event()
                return self.map_result(created, rq) if created is not None else self.render(type_, instance, rq)
        # 4d. A GanttPage bar click ACTS on the task: the frontend sends its id as
        # parameters._clickedTaskId and the archetype opens it in a side Drawer (mirrors Java's
        # GanttPage.select_gantt_task). Unknown task / None just re-renders the canvas.
        if isinstance(instance, GanttPage) and rq.action_id == "selectGanttTask":
            clicked = (rq.parameters or {}).get("_clickedTaskId")
            task_id = None if clicked is None else str(clicked)
            drawer = instance.select_gantt_task(task_id)
            return self.map_result(drawer, rq) if drawer is not None else self.render(type_, instance, rq)
        # 4e. A DataManagement toolbar switch flips the active view and re-renders in place.
        if isinstance(instance, DataManagement) and rq.action_id in ("switchToGrid", "switchToGantt"):
            instance.view = "gantt" if rq.action_id == "switchToGantt" else "grid"
            return self.render(type_, instance, rq)
        # 4f. A DataManagement docked-panel toggle flips that panel and re-renders in place.
        if isinstance(instance, DataManagement) and rq.action_id == "toggleEndPanel":
            instance.toggle_end_panel()
            return self.render(type_, instance, rq)
        if isinstance(instance, DataManagement) and rq.action_id == "toggleBottomPanel":
            instance.toggle_bottom_panel()
            return self.render(type_, instance, rq)
        if rq.action_id == uploaded_import.ACTION and isinstance(instance, UploadEnabled):
            return self.map_result(uploaded_import.run(self._invoke, self.mapper, type_, instance, rq), rq)
        return self.run_action(type_, instance, rq, layout_override)

    def _definition_page_actions(self, spec) -> list:
        """What a definition-only page advertises: its DECLARED actions (a refused one is not in
        the caller's copy), then the catalogue entries its layout — or its own flows — names but
        does not declare (OWNER FIRST), then ``__restfetch__`` when a declared call is proxied, as a
        Java ``RestSourceSupplier`` page does (Java's ``seedBareLayout.withCatalogue`` +
        ``SeededYamlPage``). Never the "*" wildcard a class view advertises."""
        from mateu_ui.dtos import Action

        from ..action_registry import to_dto

        declared = [a for a in spec.actions if a.id not in spec.refused_actions]
        # a declared busy label and dialog title travel translated for this request (as authored in the spec)
        actions = [
            a.dto.model_copy(update={"busy_label": busy_label_of(a.dto.busy_label),
                                     "modal_title": busy_label_of(a.dto.modal_title)})
            if a.dto.busy_label or a.dto.modal_title else a.dto
            for a in declared
        ]
        if self.action_catalog is not None and spec.layout is not None:
            named = list(self.mapper.collect_action_ids(spec.layout))
            for a in actions:
                for command in a.commands or []:
                    if command.type == "RunAction" and isinstance(command.data, dict):
                        named.append(str(command.data.get("actionId") or ""))
            owned = {a.id for a in actions} | set(spec.refused_actions)
            actions += [
                to_dto(e) for e in self.action_catalog.referenced_by(named, owned, self.mapper.authorized)
            ]
        # a proxied call — a declared action's, or a listing's rows / a select's options read off a
        # keyed catalogue entry — is the server's to make through __restfetch__, which only a
        # server-side page answers (Java's SeededYamlPage as a RestSourceSupplier)
        from ..yaml_spec_loader import definition_sources

        resolve = self.rest_sources.resolve if self.rest_sources is not None else None
        if any(getattr(d.source, "proxy", False) for d in definition_sources(spec, resolve)):
            actions.append(Action(id="__restfetch__", validation_required=False))
        return actions

    @staticmethod
    def _clicked_event_id(rq: RunActionRq) -> str | None:
        """The id inside the calendar's ``_clickedEvent`` action parameter — a map
        ``{id, title, date, color}`` the frontend sends with every "openCalendarEvent" dispatch
        (mirrors Java reading ``httpRequest.runActionRq().parameters().get("_clickedEvent")`` as
        a Map)."""
        clicked = (rq.parameters or {}).get("_clickedEvent")
        if isinstance(clicked, dict) and clicked.get("id") is not None:
            return str(clicked.get("id"))
        return None


def _with_declared_page_type(
    layout,
    page_type: str | None,
    rq: RunActionRq,
    state: dict | None = None,
    actions=(),
    spec=None,
    wraps: bool | None = None,
):
    """A definition-only page that declares a ``pageType:`` or that its route SEEDS (``state:``,
    fixed/default/path params): the bare layout carries neither, so it is wrapped in a server-side
    page that does (Java's ``ActionInstanceCreator.seedBareLayout`` → ``SeededYamlPage``).
    A page that declares ``actions:`` (or names catalogue actions) is wrapped too, carrying THOSE
    actions (wire DTOs) — never the "*" wildcard a class view advertises, which would claim every id
    for a server that has no behaviour behind it (Java's SeededYamlPage.actions) — with the client
    validations of its required fields and the Form's ``confirmOnNavigationIfDirty``, as Java's.
    Neither → unchanged."""
    triggers = list(spec.triggers) if spec is not None else []
    if wraps is None:
        wraps = bool(page_type or state or actions or triggers)
    if not wraps:
        return layout
    import re

    from mateu_ui.dtos import ServerSideComponent

    from ..yaml_spec_loader import required_field_validations

    bare = spec.layout if spec is not None else None
    if not page_type:
        # wrapped for its seeds: a page that fills a template is the template's kind of page, a
        # listing is a collection, anything else a form (Java's SeededYamlPage.declaredPageType +
        # the PageTypeResolver default)
        from mateu_ui.uidl.components import Form, ListingComponent

        from .. import page_templates

        of_template = (
            page_templates.page_type_of(bare.template)
            if isinstance(bare, Form) and getattr(bare, "template", None) is not None
            else None
        )
        page_type = of_template or ("collection" if isinstance(bare, ListingComponent) else "form")
    route = (rq.route or "").split("?")[0].strip("/")
    return ServerSideComponent(
        id="page_" + re.sub(r"[^A-Za-z0-9_-]", "_", route or "root"),
        server_side_type="",
        # the consumed route ECHOED, "_empty" only when the request names none (Java's
        # DefaultMateuService): a mounted page's content load consumed "" and answers ""
        route=rq.consumed_route if rq.consumed_route is not None else "_empty",
        children=[layout],
        initial_data=dict(state or {}),
        page_type=page_type,
        actions=list(actions),
        triggers=triggers,
        # ComponentTreeSupplier.style()'s default: the page's reading measure
        style="max-width:900px;margin: auto;",
        validations=required_field_validations(bare),
        confirm_on_navigation_if_dirty=bool(spec is not None and spec.confirm_on_navigation_if_dirty),
        # a message page owns the viewport (its illustrated background is full-bleed): edge to
        # edge; every other page leaves the width to inference (Java's SeededYamlPage.pageWidth)
        page_width="edgeToEdge"
        if type(getattr(bare, "template", None)).__name__ == "MessagePage"
        else None,
    )


def _definition_window_title(layout, state: dict | None, route: str | None) -> str:
    """What a definition-only page names the window with (Java's
    ``ActionInstanceCreator.nameTheWindow``): the root component's own ``title``, interpolated
    against the page state — unless an expression in it has no value yet —, else the route's last
    literal segment humanized (``orders/:id/edit-notes`` → "Edit notes")."""
    import re

    from ..naming import humanize_constant

    title = getattr(layout, "title", None)
    if isinstance(title, str) and title.strip():
        values = state or {}
        from .. import routed_tabs

        # `${route.x}`: the path parameters of every level of the route (the request's scope)
        route_scope = routed_tabs.route_params()

        def value_of(expression: str):
            key = expression.strip()
            if key.startswith("route."):
                value = route_scope.get(key[len("route.") :])
                return None if value is None or str(value).strip() == "" else str(value)
            key = key[len("state.") :] if key.startswith("state.") else key
            value = values.get(key)
            return None if value is None or str(value).strip() == "" else str(value)

        placeholders = re.findall(r"\$\{([^}]+)}", title)
        if all(value_of(p) is not None for p in placeholders):
            return re.sub(r"\$\{([^}]+)}", lambda m: value_of(m.group(1)) or "", title)
    for segment in reversed((route or "").split("?", 1)[0].split("/")):
        if (
            segment.strip()
            and not segment.startswith(":")
            and not segment.startswith("{")
            and not segment.isdigit()  # a concrete path's id never names the window
        ):
            return humanize_constant(segment)
    return route or ""


def _with_page_type_on_view(increment: UIIncrement, server_side_type: str, page_type: str):
    """The increment with the bound view's page wrapper carrying the declared page type."""
    from mateu_ui.dtos import ServerSideComponent

    changed = False
    fragments = []
    for fragment in increment.fragments or []:
        component = fragment.component
        if isinstance(component, ServerSideComponent) and component.server_side_type == server_side_type:
            fragment = fragment.model_copy(update={"component": component.model_copy(update={"page_type": page_type})})
            changed = True
        fragments.append(fragment)
    return increment.model_copy(update={"fragments": fragments}) if changed else increment


def _is_terminal_route(route: str | None) -> bool:
    """A content load of a sentinel route — an app with no home answers ``_no_home_route``
    (Java's ``ActionInstanceCreator.isTerminalRoute``)."""
    r = (route or "").split("?", 1)[0]
    return r.endswith("_no_home_route") or r.endswith("_page")
