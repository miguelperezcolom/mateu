"""The app shell and its app-level actions: notifications and global search (Java's NotificationsActionRunner / GlobalSearchActionRunner)."""

from __future__ import annotations

from typing import Any

from mateu_ui.dtos import (
    UICommand,
    UIFragment,
    UIIncrement,
)
from mateu_ui.uidl import (
    AppSupplier,
    GlobalSearchSupplier,
    NotificationsSupplier,
    UserFacingException,
)

from ..mapper.app import back_link_parent
from ..registry import type_name
from ._base import MixinBase
from ._common import RunActionRq


class AppHandlerMixin(MixinBase):
    # ── Plain views ─────────────────────────────────────────────────────────────
    def render_app(
        self,
        app_type,
        rq: RunActionRq | None = None,
        request_base_url: str | None = None,
        home_route_override: str | None = None,
        routed_mount: str | None = None,
    ) -> UIIncrement:
        title = getattr(app_type, "__mateu_app__")
        # A reflected (@menu_item-method) app is a @UI-annotated instance → CommandMapper's isPage
        # is true → it emits SetWindowTitle. An AppSupplier app renders from a fluent AppShell (not
        # a @UI page) → isPage is false → NO SetWindowTitle command (Java parity).
        commands = (
            []
            if issubclass(app_type, AppSupplier)
            else [UICommand(target_component_id=self.target(rq), type="SetWindowTitle", data=self.mapper.T(title))]
        )
        app_component = self.mapper.map_app(app_type, request_base_url)
        app_component = self.with_back_link(app_component, back_link_parent(app_type))
        # R2 (App ≠ its Home Screen, coherence-plan #5): type the home fragment with the home
        # SCREEN's class when the home route resolves to a DIFFERENT registered type than the app —
        # a multi-screen app whose home is a distinct route. A single-screen app, a home with no
        # backing Screen (a bare menu link / sentinel route), or an unresolvable home keeps the
        # app's own type. Mirrors Java's AppHomeRouteResolver.get_home_server_side_type. Only the
        # conflated TYPE is fixed; the home-fragment mechanism is untouched.
        meta = getattr(app_component, "metadata", None)
        if home_route_override and meta is not None:
            # a fresh deep link to one of the app's menu routes: the shell opens ON that route
            # (Java's AppMenuResolver answers the app with the deep-linked route as its home)
            meta.home_route = home_route_override
        if routed_mount is not None and meta is not None and rq is not None:
            self._as_routed_master(meta, app_type, routed_mount, rq)
        home_route = getattr(meta, "home_route", None) if meta is not None else None
        if routed_mount is not None and meta is not None:
            # the routed master's home is its TAB's screen (Java's RouteChains.screenFor)
            from .. import routed_tabs

            chain = routed_tabs.chain_links(self.routes, home_route)
            if chain and chain[-1][0].view_model:
                meta.home_server_side_type = chain[-1][0].view_model
            home_route = None
        if home_route and not home_route.endswith("_page") and not home_route.endswith("_no_home_route"):
            home_type = self.registry.resolve(None, home_route)
            if home_type is not None:
                home_name = type_name(home_type)
                if home_name and home_name != type_name(app_type) and meta is not None:
                    meta.home_server_side_type = home_name
        return UIIncrement.of(
            commands=commands,
            fragments=[UIFragment(target_component_id=self.target(rq), component=app_component, action="Replace")],
        )

    def _as_routed_master(self, meta, app_type, mount: str, rq: RunActionRq) -> None:
        """An app the authored route table binds at ``mount`` with CHILDREN (a record master): an
        app with no menu of its own offers its visible children as its tabs (label = the child's
        title, else its segment), its route is the mount, and its home is the rest of the request
        path — or, reached on its own, its default tab (Java's AppMenuBuilder.childRouteTabs +
        HomeRouteResolver.getHomeRoute + ActionInstanceCreator's app-not-on-screen branch)."""
        from mateu_ui.dtos import MenuItem

        from .. import routed_tabs
        from ..registry import normalize

        requested = "/" + normalize(rq.route)
        children = routed_tabs.visible_children_of(self.routes, mount, self.mapper.authorized)
        if not meta.menu and children:
            meta.menu = [
                MenuItem(
                    label=routed_tabs.tab_label(self.registry, child.entry, child.relative),
                    route=child.path,
                    server_side_type=type_name(app_type),
                    consumed_route=mount,
                    path=child.relative,
                    uri_prefix=mount,
                    selected=child.path == requested,
                )
                for child in children
            ]
            meta.total_menu_options = len(meta.menu)
        meta.route = mount
        meta.root_route = mount
        if len(requested) > len(mount):
            meta.home_route = requested
        else:
            default_child = routed_tabs.default_child_path(self.routes, mount, self.mapper.authorized)
            if default_child is not None:
                meta.home_route = default_child
        meta.home_consumed_route = mount

    # ── The "← Parent" link (@app(back_link=PARENT) / a YAML shell's backLink: PARENT) ──
    def with_back_link(self, app_component, parent: bool):
        """The app with its "← Parent" link when it asks for one (``parent``): no breadcrumb trail,
        and the route and title of the nearest route above the app's that resolves to a screen,
        resolved against what this server serves (Java's AppMapper.parentLink)."""
        meta = getattr(app_component, "metadata", None)
        if meta is None or not parent:
            return app_component
        meta.no_breadcrumbs = True
        meta.back_route, meta.back_label = self.parent_link(meta.root_route)
        return app_component

    def parent_link(self, app_route: str | None) -> tuple[str | None, str | None]:
        """The "← Parent" link of an app at ``app_route``: the route and label of the nearest route
        ABOVE it that resolves to a screen — ``/customers`` ("Customers") for ``/customers/7``. The
        label is the screen's ``@title``, else its last segment humanized. ``(None, None)`` when no
        route above resolves (an app at its mount's root has none)."""
        from ..naming import humanize_constant

        path = (app_route or "").rstrip("/")
        while path.rfind("/") > 0:
            path = path[: path.rfind("/")]
            screen = self._screen_at(path)
            if screen is None:
                continue
            title = getattr(screen, "__mateu_title__", None)
            segment = path[path.rfind("/") + 1:]
            label = title if isinstance(title, str) and title.strip() else humanize_constant(segment.replace("-", " "))
            return path, label
        return None, None

    def _screen_at(self, path: str):
        """The class answering ``path``: a ``@ui`` route, else a routes.yaml entry bound to a view
        model (a definition-only route has no class, and no title to label a link with)."""
        found = self.registry.resolve(None, path)
        if found is not None:
            return found
        match = self.routes.match(path)
        view_model = match.entry.view_model if match is not None else None
        return self.registry.authored_type(view_model) if view_model else None

    # ── Idle session & live header values (E2 patterns; mirror Java's runners) ──
    def keep_alive_action(self, cls, rq: RunActionRq) -> UIIncrement:
        """``_keep-alive`` (the idle warning's "Stay signed in"): reaching the server is most of it;
        an app class implementing :class:`KeepAliveHandler` is called too. Answers an empty
        increment."""
        from mateu_ui.uidl import KeepAliveHandler

        if isinstance(cls, type) and issubclass(cls, KeepAliveHandler):
            cls().keep_alive()
        return UIIncrement.of()

    def presence_action(self, type_, rq: RunActionRq) -> UIIncrement:
        """The ``_presence`` app-level action: records this tab on the record (route + view,
        viewing | editing | leave) and answers a PresenceChanged command with the OTHER people.
        Nothing for an anonymous caller, an app without ``@app(presence=True)`` or a page that is
        no record (mirrors Java's PresenceActionRunner)."""
        from mateu_ui.core import presence
        from mateu_ui.core.request_context import current_request
        from mateu_ui.core.route_registry import final_address

        principal = self._inbox_principal()
        if principal is None or not presence.enabled_for(type_, self.registry):
            return UIIncrement.of()
        params = rq.parameters or {}

        def text(key):
            value = params.get(key)
            return None if value is None else str(value)

        page = final_address(text("route"))
        record = presence.record_of(page, text("view"))
        # judged at the address it is kept under as well as at the page's
        if record is None or not all(
            self._may_reach_record(at, text("view"), type_) for at in (page, record.rpartition("|")[0])
        ):
            # a record the caller cannot open: who is on it is none of their business, and they
            # may not show themselves there either
            return UIIncrement.of()
        store = self.presence_store
        request = current_request()
        scope = presence.scope_of(request.base_url if request else None, rq.server_side_type or getattr(type_, "__qualname__", ""))
        tab = text("tab")
        presence.sweep(store)
        if text("state") == "leave":
            presence.leave(store, scope, record, principal, tab)
            return UIIncrement.of()
        presence.touch(store, scope, record, principal, tab, text("state") == "editing")
        return UIIncrement.of(commands=[presence.command(presence.snapshot(store, scope, record, principal))])

    def _may_reach_record(self, route: str | None, view: str | None, type_=None) -> bool:
        """Whether the caller may open the record (Java's ``PresenceActionRunner.mayOpen``): its
        route is reachable for them — the ``access:`` of the authored entries answering it and their
        ancestors, tried also prefixed with the app's mount — and ``view`` names a type the app
        EXPOSES (a registered view or an authored view model) whose class-level ``@eyes_only`` they
        satisfy, as the route's own view."""
        from .. import action_guard

        path = str(route or "").split("?", 1)[0].split("#", 1)[0]
        authorized = self.mapper.authorized
        if self.routes.refusing_entry(path, authorized) is not None:
            return False
        from ..registry import normalize

        mount = normalize(
            (type_.__dict__.get("__mateu_app_route__") or type_.__dict__.get("__mateu_ui__") or "")
            if isinstance(type_, type) else ""
        )
        relative = normalize(path)
        if mount and relative != mount and not relative.startswith(mount + "/"):
            if self.routes.refusing_entry(mount + "/" + relative, authorized) is not None:
                return False
        owner = self.registry.resolve(None, path) or (self.registry.resolve_by_prefix(path) or (None,))[0]
        if view and view.strip():
            wanted = view.strip()
            named = self.registry.known_type(wanted)
            if named is None and any(e.view_model == wanted for e in self.routes.authored().routes):
                # a view model bound only by routes.yaml that THIS process has not imported yet
                # (another worker served the page): safe to import — an authored entry binds
                # exactly this name (GA review 2, B-3; .NET scans its assemblies, so it never had
                # the gap)
                named = self.registry.authored_type(wanted)
            if named is None:
                return False  # no type the app exposes: nothing to learn about
        else:
            named = None
        return all(action_guard.class_access_granted(self.mapper, t) for t in (owner, named) if t is not None)

    @staticmethod
    def live_updates_snapshot() -> UIIncrement:
        """The first increment of the ``_live-updates`` stream: the last value PUBLISHED for each
        id (``LiveHeaderValues.current``) as UpdateHeaderValue commands, or an empty increment."""
        from mateu_ui.uidl import LiveHeaderValues

        return UIIncrement.of(
            commands=[
                UICommand.update_header_value(vid, value)
                for vid, value in LiveHeaderValues.current().items()
            ]
        )

    # ── Remote push: the phone registers its push token (mirrors Java's PushActionRunner) ──
    def push_action(self, rq: RunActionRq) -> UIIncrement:
        """``_push-register {token, platform, deviceId, ui}`` keeps the token for the caller (the
        principal, else the anonymous session ``session:<X-Session-Id>``); ``_push-unregister
        {token}`` forgets it (no identity needed: the token is the phone's own). Both answer Data
        ``{_push: {registered}}`` — false when the app sends no pushes."""
        from .. import push
        from ..request_context import current_request
        from mateu_ui.uidl import UserFacingException

        params = rq.parameters or {}
        token = params.get("token")
        token = token.strip() if isinstance(token, str) else None
        if token is None or not push.valid_token(token):
            raise UserFacingException("A push token is needed.")
        store = push.default_store_warned(self.push_token_store)
        registered = False
        if rq.action_id == push.UNREGISTER_ACTION:
            store.unregister(token)
        elif self.push_sender is not None:
            in_flight = current_request()
            owner = push.owner_of(
                self._inbox_principal(), in_flight.header("X-Session-Id") if in_flight else None
            )
            if owner is not None:
                store.register(
                    owner,
                    push.token_of(token, params.get("platform"), params.get("deviceId"), params.get("ui")),
                )
                registered = True
        return UIIncrement.of(
            fragments=[
                UIFragment(
                    target_component_id=self.target(rq),
                    data={"_push": {"registered": registered}},
                    action="Replace",
                )
            ]
        )

    # ── Live UI push: the UI side of the agent channel (conformance/mcp "Live UI push") ──
    def agent_push_action(self, rq: RunActionRq) -> UIIncrement:
        """``_agent-channel`` (the first increment of the stream: the session's status; the
        stream itself is served by the adapter's SSE endpoint), ``_agent-pair`` (Data
        ``{_agentPairing: {code, expiresInSeconds}}``) and ``_agent-unpair`` (Data
        ``{_agentPairing: null}``). App-level: whatever the type and route. The session's owner
        is the caller's principal NAME (None when anonymous); the per-owner cap counts an
        anonymous UI by its client address."""
        from .. import agent_push
        from ..request_context import current_request

        identity = self.mapper.identity_provider() if self.mapper.identity_provider else None
        principal = getattr(identity, "name", None) or None
        in_flight = current_request()
        answer = agent_push.channel_action(
            self.agent_push,
            rq.action_id or "",
            rq.parameters,
            principal,
            in_flight.client_address if in_flight is not None else None,
        )
        if rq.action_id == agent_push.CHANNEL_ACTION:
            assert answer is not None
            return UIIncrement.of(
                commands=[UICommand.agent_push(answer["kind"], answer["event"], answer["detail"])]
            )
        if rq.action_id in (agent_push.SCREEN_ACTION, agent_push.BIND_ACTION):
            # the UI's answer to a query message: Data{} (Java's AgentChannelActionRunner)
            return UIIncrement.of(
                fragments=[UIFragment(target_component_id=self.target(rq), data={}, action="Replace")]
            )
        return UIIncrement.of(
            fragments=[
                UIFragment(
                    target_component_id=self.target(rq),
                    data={agent_push.PAIRING_KEY: (answer or {}).get("pairing")},
                    action="Replace",
                )
            ]
        )

    # ── Notification inbox (NotificationsSupplier, mirrors Java's NotificationsActionRunner) ──
    def notifications_action(self, cls, rq: RunActionRq) -> UIIncrement:
        """The notification inbox's app-level actions: ``_notifications-list`` answers the
        supplier's current entries plus the caller's stored ones (``InboxStore``) as a data-only
        fragment under ``_notifications`` (per request, so per user); ``_notifications-read`` marks
        the resolved ids read and answers the REFRESHED list. The fragment targets the initiator,
        like the lookup searches. An ``@app(inbox=True)`` app without a supplier lists the store."""
        has_supplier = isinstance(cls, type) and issubclass(cls, NotificationsSupplier)
        if not has_supplier and not (isinstance(cls, type) and getattr(cls, "__mateu_app_inbox__", False)):
            return self.error(
                "the app class does not implement NotificationsSupplier — no inbox to serve"
            )
        supplier = cls() if has_supplier else None
        inbox = _Inbox(supplier, self._inbox_principal(), getattr(self, "inbox_store", None), rq)
        parameters = rq.parameters or {}
        # every id the panel sends back comes from the browser: the supplier is only handed ids of
        # the CALLER's own list (what it answers for this request) and only the actions an entry
        # offers — an app that looks entries up by id alone must not open another user's inbox
        if rq.action_id == "_notifications-open":
            # the entry's detail (a drawer, a dialog…) answered like any action's result
            nid = self._str_param(parameters, "id")
            entry = inbox.supplier_entry(nid)
            if nid is None or entry is None or not getattr(entry, "has_detail", False):
                return UIIncrement.of()
            if supplier is None:
                return UIIncrement.of()
            detail = supplier.notification_detail(nid, rq)
            return self.map_result(detail, rq) if detail is not None else UIIncrement.of()
        answer: UIIncrement | None = None
        if rq.action_id == "_notifications-read":
            inbox.mark_read(self._notification_read_ids(inbox, rq))
        elif rq.action_id == "_notifications-dismiss":
            ids = parameters.get("ids")
            inbox.dismiss([str(v) for v in ids] if isinstance(ids, list) else ([] if ids is None else [str(ids)]))
        elif rq.action_id == "_notifications-act":
            nid = self._str_param(parameters, "id")
            action_id = self._str_param(parameters, "actionId")
            if nid is None or action_id is None:
                return self.error("Which notification, and which action?")
            # a stored entry offers no action to run: it is refused like an entry not offering it
            entry = inbox.supplier_entry(nid)
            if entry is None or not any(
                getattr(a, "action_id", None) == action_id for a in (getattr(entry, "actions", None) or [])
            ):
                from ..action_guard import deny

                deny("_notifications-act: the caller's inbox has no entry offering that action")
            result = supplier.on_notification_action(nid, action_id, rq) if supplier is not None else None
            answer = self.map_result(result, rq) if result is not None else None
        data = {"_notifications": [self._notification_json(n) for n in inbox.entries(refresh=True)]}
        listed = UIFragment(target_component_id=self.target(rq), data=data, action="Replace")
        if answer is None:
            return UIIncrement.of(fragments=[listed])
        return answer.model_copy(update={"fragments": [*answer.fragments, listed]})

    # ── Saved listing views kept on the server (mirrors Java's SavedViewsActionRunner) ──
    def saved_views_action(self, rq: RunActionRq) -> UIIncrement:
        """``_saved-views-list|save|rename|delete|default``: each answers the caller's views of that
        listing under ``_savedViews``. The owner is ALWAYS the signed-in caller (never a
        parameter); an anonymous caller or browser storage is refused (403)."""
        from .. import saved_views as sv
        from ..action_guard import deny

        owner = self.mapper.saved_views_owner()
        if owner is None or not self.mapper.saved_views_server_storage():
            deny(f"{rq.action_id}: views are not kept on the server for this caller")
        store = self.saved_view_store or sv.default_store()
        parameters = rq.parameters or {}
        scope = sv.scope_of(parameters.get("scope"))
        action = rq.action_id
        if action == "_saved-views-list":
            pass
        elif action == "_saved-views-save":
            name = sv.name_of(parameters.get("name"))
            values = sv.values_of(parameters.get("values"))
            existing = store.list(owner, scope)
            if all(v.name != name for v in existing) and len(existing) >= sv.MAX_VIEWS_PER_LISTING:
                raise UserFacingException("This listing has too many saved views. Delete some first.")
            from mateu_ui.uidl.saved_views import SavedListingView

            store.save(owner, scope, SavedListingView(name, values, parameters.get("isDefault") is True))
        elif action == "_saved-views-delete":
            store.delete(owner, scope, sv.name_of(parameters.get("name")))
        elif action == "_saved-views-rename":
            name = sv.name_of(parameters.get("name"))
            new_name = sv.name_of(parameters.get("newName"))
            existing = store.list(owner, scope)
            view = next((v for v in existing if v.name == name), None)
            if view is None:
                raise UserFacingException("That view no longer exists.")
            if new_name != name and any(v.name == new_name for v in existing):
                raise UserFacingException("A view with that name already exists.")
            if new_name != name:
                from mateu_ui.uidl.saved_views import SavedListingView

                store.save(owner, scope, SavedListingView(new_name, dict(view.values), view.preferred))
                store.delete(owner, scope, name)
                if view.preferred:
                    store.set_preferred(owner, scope, new_name)
        elif action == "_saved-views-default":
            raw = parameters.get("name")
            preferred: str | None = None if raw in (None, "") else sv.name_of(raw)
            if preferred is not None and all(v.name != preferred for v in store.list(owner, scope)):
                raise UserFacingException("That view no longer exists.")
            store.set_preferred(owner, scope, preferred)
        else:
            deny(f"{action}: no such action")
        data = {"_savedViews": sv.to_wire(store.list(owner, scope))}
        return UIIncrement.of(fragments=[UIFragment(target_component_id=self.target(rq), data=data, action="Replace")])

    def _inbox_principal(self) -> str | None:
        """The authenticated caller's name the stored inbox is kept under (None = anonymous)."""
        identity = self.mapper.identity_provider() if self.mapper.identity_provider else None
        name = getattr(identity, "name", None)
        return name if name and str(name).strip() else None

    @staticmethod
    def _notification_read_ids(inbox: "_Inbox", rq: RunActionRq) -> list[str]:
        """The ``ids`` parameter: an explicit list, "all" → every currently-unread notification's
        id, or a single bare id."""
        ids = (rq.parameters or {}).get("ids")
        if isinstance(ids, list):
            return [str(v) for v in ids]
        if ids == "all":
            return [n.id for n in inbox.entries() if n.unread]
        return [] if ids is None else [str(ids)]

    @staticmethod
    def _str_param(parameters: dict, key: str) -> str | None:
        value = parameters.get(key)
        return None if value is None else str(value)

    @staticmethod
    def _notification_json(n) -> dict[str, Any]:
        """One inbox entry on the wire — {id, title, text, route, unread, when} (mirrors
        AppNotification's JSON shape)."""
        if hasattr(n, "to_json"):
            return n.to_json()
        return {
            "id": n.id, "title": n.title, "text": n.text,
            "route": n.route, "unread": n.unread, "when": n.when,
        }

    # ── @app_context pickers' search (mirrors Java's AppContextSearchActionRunner) ──
    APP_CONTEXT_SEARCH_PREFIX = "_appcontext-search-"

    def app_context_search_action(self, cls, rq: RunActionRq) -> UIIncrement:
        """The header picker of an ``@app_context`` asks ``_appcontext-search-<field>`` (with a
        ``searchText`` parameter) whenever it opens or the user types: answers the selector's
        options whose label contains the text, as a data-only page under
        ``_appcontext_<field>`` for the initiator. Unanswered, every picker the web shell drew for
        a Python app greeted the user with an "Action not found" error toast."""
        field = (rq.action_id or "")[len(self.APP_CONTEXT_SEARCH_PREFIX):]
        text = str((rq.parameters or {}).get("searchText") or "").strip().lower()
        options: list = next(
            (s.options for s in self.mapper.map_context_selectors(cls) if s.field_name == field), []
        )
        content = [
            {"value": o.value, "label": o.label}
            for o in options
            if not text or text in str(o.label or "").lower()
        ]
        page = {
            "content": content, "totalElements": len(content),
            "pageSize": len(content), "pageNumber": 0,
        }
        return UIIncrement.of(
            fragments=[
                UIFragment(
                    target_component_id=self.target(rq),
                    data={f"_appcontext_{field}": page},
                    action="Replace",
                )
            ]
        )

    # ── Global entity search (GlobalSearchSupplier, mirrors Java's GlobalSearchActionRunner) ──
    def global_search_action(self, cls, rq: RunActionRq) -> UIIncrement:
        """The command palette's entity search: ``_globalsearch`` with a ``searchText``
        parameter answers the app class's :class:`GlobalSearchSupplier` hits as a data-only
        fragment under ``_globalsearch``. The fragment targets the initiator, like the inbox."""
        if not (isinstance(cls, type) and issubclass(cls, GlobalSearchSupplier)):
            return self.error(
                "the app class does not implement GlobalSearchSupplier — no global search to serve"
            )
        raw = (rq.parameters or {}).get("searchText")
        hits = cls().global_search("" if raw is None else str(raw)) or []
        data = {
            "_globalsearch": [
                {
                    "label": h.label, "description": h.description,
                    "route": h.route, "category": h.category,
                }
                for h in hits
            ]
        }
        return UIIncrement.of(
            fragments=[
                UIFragment(target_component_id=self.target(rq), data=data, action="Replace")
            ]
        )


class _Inbox:
    """The caller's inbox for one request: the supplier's entries (the app's own) ∪ the caller's
    stored ones (``InboxStore``), each id routed back to whoever holds it — and only the caller's
    own ids at all."""

    def __init__(self, supplier, principal: str | None, store, rq: RunActionRq):
        self.supplier = supplier
        self.principal = principal
        self.store = store if principal else None
        self.rq = rq
        self._supplied: list | None = None
        self._stored: list | None = None

    def supplied(self) -> list:
        if self._supplied is None:
            listed = self.supplier.notifications(self.rq) if self.supplier is not None else None
            self._supplied = [n for n in (listed or []) if n is not None]
        return self._supplied

    def stored(self) -> list:
        if self._stored is None:
            self._stored = list(self.store.list(self.principal)) if self.store is not None else []
        return self._stored

    def entries(self, refresh: bool = False) -> list:
        """Supplier first; a stored id the supplier already lists is skipped."""
        if refresh:
            self._supplied = None
            self._stored = None
        supplied = self.supplied()
        known = {n.id for n in supplied}
        return [*supplied, *(n for n in self.stored() if n.id not in known)]

    def supplier_entry(self, nid: str | None):
        if nid is None:
            return None
        return next((n for n in self.supplied() if n.id == nid), None)

    def _split(self, ids: list[str]) -> tuple[list[str], list[str]]:
        supplied = {n.id for n in self.supplied()}
        stored = {n.id for n in self.stored()} - supplied
        return [i for i in ids if i in supplied], [i for i in ids if i in stored]

    def mark_read(self, ids: list[str]) -> None:
        own, kept = self._split(ids)
        if self.supplier is not None:
            self.supplier.mark_notifications_read(own, self.rq)
        if kept and self.store is not None:
            self.store.mark_read(self.principal, kept)

    def dismiss(self, ids: list[str]) -> None:
        own, kept = self._split(ids)
        if self.supplier is not None:
            self.supplier.dismiss_notifications(own, self.rq)
        if kept and self.store is not None:
            self.store.dismiss(self.principal, kept)
