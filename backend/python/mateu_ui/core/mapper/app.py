"""The app shell: metadata, menus, context selectors and header actions (Java's AppMapper / AppMenuBuilder / MenuEntryMapper)."""

from __future__ import annotations

from enum import Enum
from typing import (
    get_args,
    get_origin,
    get_type_hints,
)

from mateu_ui.dtos import ComponentEntryRecord
from mateu_ui.dtos import (
    AppContextSelector,
    AppHeaderAction,
    AppShortcut as AppShortcutDto,
    HeaderValue as HeaderValueDto,
    IdleSession,
    AppMetadata,
    ClientSideComponent,
    MenuItem,
    Option,
    RuleRecord,
)
from mateu_ui.uidl import (
    AppActionsSupplier,
    HeaderValuesSupplier,
    LiveHeaderValues,
    AppVariant,
    AppSupplier,
    ColorScheme,
    GlobalSearchSupplier,
    HomeRouteSupplier,
    MenuSupplier,
    NotificationsSupplier,
    Rule,
)

from .. import capabilities, sample_sources
from ..naming import humanize
from ..reflection import methods_with
from ..registry import (
    normalize,
    type_name,
)
from ._base import MixinBase
from ._common import (
    _log,
    enum_label,
    for_current_audience,
)


class AppMapperMixin(MixinBase):
    # ── App shell ──────────────────────────────────────────────────────────────
    def map_app(self, cls, request_base_url: str | None = None) -> ClientSideComponent:
        app_title = getattr(cls, "__mateu_app__")
        # An app can compose its shell + menu IN CODE — a menu (or whole shell) computed at request
        # time, overriding the static decorators: AppSupplier returns the shell (chrome + menu),
        # MenuSupplier just the menu (mirrors Java's AppSupplier/MenuSupplier). Whatever the shell
        # leaves None falls back to the @app decorator / the derived menu below.
        shell = cls().get_app() if issubclass(cls, AppSupplier) else None
        if shell is not None:
            items = list(shell.menu or [])
        elif issubclass(cls, MenuSupplier):
            items = list(cls().menu() or [])
        else:
            # menu_item(group=...) entries sharing a group nest as that folder's submenu (the
            # folder appears where its first entry was declared); ungrouped entries stay leaves. A
            # "/" in the group nests folders ("Bookings/Reservations" = the Reservations folder
            # inside Bookings) — how a card of a @menu_group(display="cards") gets its actions.
            items = []
            folders: dict[str, MenuItem] = {}
            looks = getattr(cls, "__mateu_menu_groups__", {})

            def folder_of(path: str) -> MenuItem:
                if path in folders:
                    return folders[path]
                parent, _, name = path.rpartition("/")
                folder = self._presented(
                    MenuItem(label=self.T(name), route="", server_side_type=""), looks.get(path)
                )
                folders[path] = folder
                (folder_of(parent).submenus if parent else items).append(folder)
                return folder

            for n, f in methods_with(cls, "__mateu_menu_item__"):
                if not for_current_audience(getattr(f, "__mateu_audience__", None)):
                    continue
                # @eyes_only on the entry, or on the view it leads to: hidden from the caller
                # who cannot open it (Java's AppMenuBuilder EyesOnly filter).
                if not self.authorized(getattr(f, "__mateu_eyes_only__", None)):
                    continue
                if not self._target_visible(f):
                    continue
                entry = self._presented(
                    self.map_menu_item(n, f), getattr(f, "__mateu_menu_look__", None)
                )
                group = getattr(f, "__mateu_menu_group__", "").strip("/")
                if not group:
                    items.append(entry)
                else:
                    folder_of(group).submenus.append(entry)
            # @remote_menu entries: federated options — the frontend fetches the remote backend's
            # menu itself and mounts its views (no server-side proxying).
            for label, base_url, route, explode, path in getattr(cls, "__mateu_remote_menus__", []):
                # the section's own path (Java's @Menu field name): where its screens live
                own = self._prepend("", path.strip()) if path and path.strip() else ""
                declared = bool(label and label.strip())
                items.append(MenuItem(
                    label=self.T(label) if declared else remote_label(self, own),
                    route=route, server_side_type="", path=own,
                    consumed_route="_empty", remote=True, base_url=base_url, explode=explode,
                    route_prefix=remote_route_prefix(own),
                    # the shell named it: its label wins over the one the remote answers with
                    shell_label=declared,
                ))
        variant = (
            AppVariant.to_wire(shell.variant)
            if (shell and shell.variant)
            else self.variant_of(cls, items)
        )
        # Routes are RELATIVE to the mount: prefix every menu route with the app's mount base path,
        # and stamp each option with its bare path, its consumedRoute and its uriPrefix (all the
        # mount). Mirrors Java's AppMenuDtoBuilder.buildMenu — a submenu nests under its parent's
        # path, and an entry spelled with the mount ("/x/home") or already under its parent ("/g/x"
        # under "/g") resolves ONCE (it used to become "/x/x/home" and "/g/g/x").
        mount_raw = normalize(getattr(cls, "__mateu_ui__", ""))
        # The mount base path (Java's appRoute): "" for a root-mounted app, "/x/y" otherwise. A
        # root app must NOT become "/" or every route below it would gain a leading double slash.
        mount = "/" + mount_raw if mount_raw else ""
        app_ssn = type_name(cls)
        items = self._apply_mount_routing(items, mount, app_ssn)
        home = items[0] if items else None
        sse_url = getattr(cls, "__mateu_ai_sse__", None)
        follow_label = (getattr(cls, "__mateu_ai_follow_label__", "") or "").strip() or None
        following_label = (getattr(cls, "__mateu_ai_following_label__", "") or "").strip() or None
        conversations_url = (getattr(cls, "__mateu_ai_conversations__", "") or "").strip() or None
        context_selectors = self.map_context_selectors(cls)
        context_actions = self.map_context_actions(cls)
        # a NotificationsSupplier, or @app(inbox=True): the bell over the server-side InboxStore
        notifications_enabled = issubclass(cls, NotificationsSupplier) or bool(
            getattr(cls, "__mateu_app_inbox__", False)
        )
        global_search_enabled = issubclass(cls, GlobalSearchSupplier)
        command_center_enabled = bool(
            getattr(cls, "__mateu_app_command_center__", False)
            or getattr(cls, "__mateu_app_chromeless__", False)
        )
        # The home route: an AppSupplier shell that sets one wins (app-in-code → "/a"); a reflected
        # @Menu-field app declares no explicit home, so it lands on its first navigable menu item
        # (Java parity); "_no_home_route" only when it has none.
        # A @menu_item app names its landing route with HomeRouteSupplier (Java's
        # HomeRouteSupplier); the sync handler then types the home with that screen's class.
        supplied_home = (
            (cls().home_route() or "").strip("/")
            if shell is None and issubclass(cls, HomeRouteSupplier)
            else ""
        )
        home_route = (
            shell.home_route
            if (shell and shell.home_route)
            else supplied_home or _first_navigable_route(items) or "_no_home_route"
        )
        # A reflected (@menu_item-method) app carries its own mount as the wire's `route`; an
        # AppSupplier shell leaves it None (AppShell has no route). Mirrors AppDto.route.
        app_route = mount if shell is None else None
        meta = AppMetadata(
            title=self.T(shell.title if (shell and shell.title) else app_title),
            subtitle=shell.subtitle if shell else None,
            variant=variant,
            menu=items,
            route=app_route,
            root_route=mount,
            # app-level floating buttons: the @fab methods of the app class (Java's AppDto.fabs)
            fabs=self.fabs(cls),
            total_menu_options=self._total_menu_options(items),
            home_route=home_route,
            # The home always lives under the mount and is served by the app class itself.
            home_consumed_route=mount,
            home_base_url=request_base_url or "",
            home_server_side_type=app_ssn,
            server_side_type=type_name(cls),
            sse_url=sse_url,
            follow_label=follow_label,
            following_label=following_label,
            conversations_url=conversations_url,
            context_selectors=context_selectors,
            context_actions=context_actions,
            # Notification inbox: the app class implements NotificationsSupplier → the shell
            # shows the header bell (mirrors AppMapper's notificationsEnabled).
            notifications_enabled=notifications_enabled,
            # Command palette entity search: the app class implements GlobalSearchSupplier →
            # the palette also asks _globalsearch (mirrors AppMapper's globalSearchEnabled).
            global_search_enabled=global_search_enabled,
            # Command center (Ask-Oracle): the FAB + full-screen palette; chromeless implies it.
            command_center_enabled=command_center_enabled,
            chromeless=bool(getattr(cls, "__mateu_app_chromeless__", False)),
            # Keyboard access keys (hold Alt to see them): opt-in, mirrors AppDto.accessKeys.
            access_keys=bool(getattr(cls, "__mateu_app_access_keys__", False)),
            # The header's light/dark switch: opt-in, mirrors AppDto.themeToggle.
            theme_toggle=bool(getattr(cls, "__mateu_app_theme_toggle__", False)),
            # The scheme the app opens in until the user flips the toggle (AppDto.defaultColorScheme)
            default_color_scheme=(
                ColorScheme.to_wire(shell.default_color_scheme)
                if (shell and shell.default_color_scheme)
                else getattr(cls, "__mateu_app_default_color_scheme__", None)
            ),
            # "Open on mobile" (experimental): opt-in, mirrors AppDto.mobileQr.
            mobile_qr=bool(getattr(cls, "__mateu_app_mobile_qr__", False)),
            # @app(layout, accent_color, ask_label, ask_icon) (mirror AppDto's members)
            **_app_presentation(cls),
            # @no_breadcrumbs on the app class (no trail on any of its pages), or @app(back_link=
            # PARENT): the "← Parent" link replaces the trail; the link itself (the parent screen's
            # route and title) is resolved by the sync handler (with_back_link) — AppMapper's rule
            no_breadcrumbs=bool(getattr(cls, "__mateu_no_breadcrumbs__", False)) or back_link_parent(cls),
            # The UI language: what the translator says, else the request's Accept-Language — the
            # chrome follows the browser, as on Java (DefaultTranslator.locale; mirrors AppDto.locale).
            locale=self._locale() or _accept_language(),
            # The capability tokens this app requires from its host renderer: derived from the
            # app-scoped features it declares plus whatever @app(requires=[...]) adds. app-data /
            # rest-sources are not carried by this port at build time (app_data_source is applied
            # post-hoc by the sync handler; there is no rest-source catalogue here), matching the
            # 🟡 matrix. Sorted + deduped so the wire is stable (mirrors AppMapper).
            # the catalogue rides the app metadata once (surfaces carry only the names)
            rest_sources=self.rest_sources.wire() if self.rest_sources is not None else [],
            components=self._component_catalogue(),
            action_catalogue=self.action_catalog.wire(self.authorized) if self.action_catalog is not None else [],
            # Sample mode (MATEU_SOURCES_MOCK=true): tell the client so its direct leg answers
            # sampled sources with their samples too. True or absent (mirrors AppDto.mockSources).
            mock_sources=True if sample_sources.enabled() else None,
            # E2 patterns (mirror Java's AppShellExtrasMapper)
            shortcuts=self._app_shortcuts(cls, shell, mount),
            header_values=self._header_values(cls, shell),
            live_updates=self._live_updates(cls, shell),
            presence=self._presence(cls, shell),
            web_mcp=self._web_mcp(cls, shell),
            # offline operation (EXPERIMENTAL): the app has a dataset the caller may hold
            offline=bool(self.offline_held(cls)) if getattr(self, "offline_held", None) else False,
            # the header's user menu: the signed-in user, None (omitted) when anonymous
            user=self.signed_in_user(),
            saved_views_on_server=self.saved_views_on_server(),
            # OS-level notifications (experimental): opt-in, mirrors AppDto.osNotifications
            os_notifications=bool(getattr(cls, "__mateu_app_os_notifications__", False)),
            idle_session=self._idle_session(cls, shell, mount),
            # Live UI push (phase C): set by add_mateu when MCP push is on (mirrors AppDto.agentPush)
            agent_push=self.agent_push_enabled,
            # remote push: the app opts in to OS notifications AND something sends pushes
            push_notifications=bool(getattr(cls, "__mateu_app_os_notifications__", False))
            and self.push_enabled,
            required_capabilities=self._required_capabilities(
                cls,
                sse_url=sse_url,
                command_center_enabled=command_center_enabled,
                global_search_enabled=global_search_enabled,
                notifications_enabled=notifications_enabled,
                context_selectors=context_selectors,
                context_actions=context_actions,
            ),
        )
        # the code shell's own page width wins over @app(page_width) (Java's AppMapper.getPageWidth)
        shell_page_width = page_width_wire_name(getattr(shell, "page_width", None)) if shell else None
        if shell_page_width is not None:
            meta.page_width = shell_page_width
        # the code shell's own density wins over @app(density) (Java's AppMapper.getDensity)
        if shell is not None and getattr(shell, "density", None) is not None:
            meta.density = density_wire_name(shell.density)
        if shell is not None and getattr(shell, "density_toggle", None) is not None:
            meta.density_toggle = bool(shell.density_toggle)
        if shell is not None:
            meta = self._with_code_shell(meta, shell, mount)
            meta = meta.model_copy(update={"required_capabilities": self._required_capabilities(
                cls,
                sse_url=meta.sse_url,
                command_center_enabled=meta.command_center_enabled,
                global_search_enabled=meta.global_search_enabled,
                notifications_enabled=meta.notifications_enabled,
                context_selectors=meta.context_selectors,
                context_actions=meta.context_actions,
            )})
        return ClientSideComponent(
            metadata=meta, id="ux_main_app", children=self._app_widgets(cls, shell),
            style=meta.style, css_classes=meta.css_classes,
        )

    # ── the app shell authored IN CODE (AppSupplier → AppShell) beyond title/menu/home ──────
    def _with_code_shell(self, meta, shell, mount: str):
        """Every member Java's fluent AppShell carries, lowered through the SAME helpers as a YAML
        ``type: AppShell`` (selector_of / header_action_of; shortcuts, header values, live updates,
        presence and the idle warning already read the shell above). A member the shell leaves
        None keeps what the ``@app`` class says (Java's AppMapper)."""
        from .components import _wire_source
        from ..action_registry import to_dto
        from ..yaml_app_shell import header_action_of, selector_of

        def text(v):
            return v.strip() if isinstance(v, str) and v.strip() else None

        def header_action(a):
            return header_action_of(
                self, text(a.action_id), a.label or "", text(a.icon), text(getattr(a, "route", None)),
                [header_action(c) for c in a.children] if a.children else None, mount,
                section=getattr(a, "section", None),
                separator_before=bool(getattr(a, "separator_before", False)),
                disabled=bool(getattr(a, "disabled", False)),
                disabled_reason=getattr(a, "disabled_reason", None),
                confirm=getattr(a, "confirm", None),
                enabled_when=getattr(a, "enabled_when", None),
                visible_when=getattr(a, "visible_when", None),
            )

        update: dict = {}
        for name in ("home_base_url", "home_server_side_type", "home_uri_prefix", "home_consumed_route",
                     "logo", "favicon", "style", "css_classes", "accent_color"):
            if text(getattr(shell, name, None)) is not None:
                update[name] = text(getattr(shell, name))
        if shell.layout is not None:
            update["layout"] = "SPLIT" if shell.layout.strip().upper() == "SPLIT" else "SINGLE_SLOT"
        for name in ("drawer_closed", "theme_toggle", "access_keys", "mobile_qr"):
            if getattr(shell, name, None) is not None:
                update[name] = bool(getattr(shell, name))
        if shell.chromeless is not None:
            update["chromeless"] = bool(shell.chromeless)
        if shell.command_center is not None or shell.chromeless is not None:
            update["command_center_enabled"] = bool(shell.command_center) or bool(shell.chromeless)
        if shell.ai is not None:
            ai = shell.ai
            update.update(
                sse_url=text(ai.sse), mcp_url=text(ai.mcp), upload_url=text(ai.upload),
                follow_label=text(ai.follow_label), following_label=text(ai.following_label),
            )
        # the shell's own entries first, then the ones the app class adds (Java's AppMapper)
        selectors = [
            selector_of(
                self, s.field_name.strip(), text(s.label),
                [(getattr(o, "value", None), getattr(o, "label", None)) for o in s.options or []],
                s.options_source,
                s.default_value,
            )
            for s in shell.context_selectors or []
            if text(s.field_name) is not None
        ]
        if selectors:
            update["context_selectors"] = selectors + list(meta.context_selectors)
        actions = [header_action(a) for a in shell.header_actions or []]
        if actions:
            update["context_actions"] = actions + list(meta.context_actions)
        if shell.notifications is not None and shell.notifications.source is not None:
            update.update(
                notifications_enabled=True,
                notifications_source=_wire_source(shell.notifications.source),
                notifications_read_source=_wire_source(shell.notifications.mark_read),
            )
        if shell.global_search is not None and shell.global_search.source is not None:
            update.update(global_search_enabled=True, global_search_source=_wire_source(shell.global_search.source))
        if shell.actions:
            update["actions"] = [to_dto(a) for a in shell.actions]
        return meta.model_copy(update=update) if update else meta

    def _app_widgets(self, cls, shell) -> list:
        """The app header's widgets (slot ``widgets``): the code shell's, then a WidgetSupplier's —
        which wins over ``Widget()`` fields, as Java's WidgetSupplier wins over its @Widget fields."""
        from mateu_ui.uidl import Widget, WidgetSupplier

        from ..reflection import view_fields

        components = list(getattr(shell, "widgets", None) or []) if shell is not None else []
        if issubclass(cls, WidgetSupplier):
            components.extend(cls().widgets() or [])
        else:
            fields = [f for f in view_fields(cls) if f.has(Widget) and self._permitted(f)]
            if fields:
                instance = cls()
                components.extend(
                    v for v in (getattr(instance, f.name, None) for f in fields) if v is not None
                )
        out = []
        for w in components:
            child = self.map_component(w)
            child.slot = "widgets"
            out.append(child)
        return out

    # ── E2 patterns: app shortcuts, live header values, idle-session warning ─────
    def _app_shortcuts(self, cls, shell, mount: str) -> list[AppShortcutDto]:
        """The shell's shortcuts, then the ``@app_shortcut`` ones; an entry with no key nor code,
        or nowhere to go, is dropped; routes absolute like the menu's (mirrors Java's
        AppShellExtrasMapper.shortcuts)."""
        from ..naming import humanize_constant

        raw = []
        for e in (getattr(shell, "shortcuts", None) or []) if shell is not None else []:
            raw.append((e.key, e.route, e.action_id, e.label, e.code))
        raw.extend(getattr(cls, "__mateu_app_shortcuts__", []))

        def blank(v):
            return v.strip() if isinstance(v, str) and v.strip() else None

        out: list[AppShortcutDto] = []
        for key, route, action_id, label, code in raw:
            key, route, action_id, label, code = (blank(key), blank(route), blank(action_id), blank(label), blank(code))
            if (key is None and code is None) or (route is None and action_id is None):
                continue
            absolute = None
            if route is not None:
                if mount and (route == mount or route.startswith(mount + "/")):
                    absolute = route
                else:
                    absolute = self._prepend(mount, route)
            if label is None:
                if route is not None:
                    path = route.rstrip("/")
                    segment = path[path.rfind("/") + 1:]
                    label = humanize_constant(segment.replace("-", " ")) if segment else "Home"
                else:
                    label = humanize_constant(action_id or "")
            out.append(AppShortcutDto(
                key=key.lower() if key else None, label=label, route=absolute,
                action_id=action_id, code=code,
            ))
        return out

    def _web_mcp(self, cls, shell) -> bool:
        if shell is not None and getattr(shell, "web_mcp", None) is not None:
            return bool(shell.web_mcp)
        return bool(getattr(cls, "__mateu_app_web_mcp__", False))

    def _presence(self, cls, shell) -> bool:
        if shell is not None and getattr(shell, "presence", None) is not None:
            return bool(shell.presence)
        return bool(getattr(cls, "__mateu_app_presence__", False))

    def _live_updates(self, cls, shell) -> bool:
        if shell is not None and getattr(shell, "live_updates", None) is not None:
            return bool(shell.live_updates)
        return bool(getattr(cls, "__mateu_app_live_updates__", False))

    def _header_values(self, cls, shell) -> list[HeaderValueDto]:
        """The shell's values, then the supplier's (same id replaces), and for a live app the last
        PUBLISHED value of each declared id (mirrors AppShellExtrasMapper.headerValues)."""
        by_id: dict[str, tuple[str | None, str | None]] = {}
        for v in (getattr(shell, "header_values", None) or []) if shell is not None else []:
            if v is not None and v.id:
                by_id[v.id] = (v.label, v.value)
        if issubclass(cls, HeaderValuesSupplier):
            for v in cls().header_values() or []:
                if v is not None and v.id:
                    by_id[v.id] = (v.label, v.value)
        if self._live_updates(cls, shell):
            for vid, published in LiveHeaderValues.current().items():
                if vid in by_id:
                    by_id[vid] = (by_id[vid][0], published)
        return [
            HeaderValueDto(id=vid, label=label if label and label.strip() else None, value=value)
            for vid, (label, value) in by_id.items()
        ]

    def _idle_session(self, cls, shell, mount: str) -> IdleSession | None:
        minutes, warning, sign_out = getattr(cls, "__mateu_app_idle__", (0, 60, ""))
        if shell is not None:
            if getattr(shell, "idle_timeout_minutes", None) is not None:
                minutes = shell.idle_timeout_minutes
            if getattr(shell, "idle_warning_seconds", None) is not None:
                warning = shell.idle_warning_seconds
            if getattr(shell, "idle_sign_out_url", None):
                sign_out = shell.idle_sign_out_url
        if not minutes or minutes <= 0:
            return None
        timeout = minutes * 60
        warning = max(5, min(warning, timeout))
        url = sign_out.strip() if sign_out and sign_out.strip() else (mount or "/")
        return IdleSession(
            timeout_seconds=timeout, warning_seconds=warning, sign_out_url=url,
            keep_alive_action_id="_keep-alive",
        )

    @staticmethod
    def _prepend(app_route: str, path: str) -> str:
        """Join a mount/parent prefix with a relative path, mirroring Java's
        AppMenuDtoBuilder.prepend (strip a trailing slash on the prefix, a leading slash on the path)."""
        prefix = app_route[:-1] if app_route.endswith("/") else app_route
        suffix = path[1:] if path.startswith("/") else path
        return prefix + "/" + suffix

    @classmethod
    def _relative(cls, mount: str, prefix: str, path: str) -> str:
        """An entry's path below its group and relative to the mount (Java's
        AppMenuDtoBuilder.relative): the mount in front is dropped, and a path already under the
        group is kept as it is. Strictly under: a path equal to the group's is a child named like it,
        and goes below it ("/users" in "/users" → "/users/users")."""
        own = path
        if mount and mount != "/" and own.startswith(mount):
            if len(own) == len(mount):
                own = "/"
            elif own[len(mount)] == "/":
                own = own[len(mount):]
        if not prefix or prefix == "/":
            return cls._prepend("", own)
        if own.startswith(prefix + "/"):
            return own
        return cls._prepend(prefix, own)

    def _apply_mount_routing(self, items, mount: str, app_ssn: str, prefix: str = ""):
        """Re-stamp menu options relative to the mount (mirrors Java's AppMenuDtoBuilder.buildMenu).
        Each option gets its bare ``path`` (prefix + its declared route), its absolute ``route``
        (mount + path), its ``consumed_route`` and ``uri_prefix`` (the mount) and the app's
        server-side type. A remote (@remote_menu) option keeps its own route/base_url verbatim.
        Submenus nest under their parent's path."""
        out = []
        for item in items:
            if getattr(item, "remote", False):
                # Federated entry: the frontend owns its routing; leave it verbatim — but like every
                # entry it lives under the mount (Java's AppMenuDtoBuilder: uriPrefix = appRoute).
                out.append(item.model_copy(update={"uri_prefix": mount}))
                continue
            if item.rules:
                # A rule leaf does not navigate: keep its (empty) route verbatim, do not mount it.
                out.append(item)
                continue
            if not (item.route or ""):
                # A folder with no route of its own (a pure grouping node): it does not navigate, so
                # keep its route empty and just nest its children under the mount.
                out.append(
                    item.model_copy(
                        update={
                            "submenus": self._apply_mount_routing(
                                item.submenus, mount, app_ssn, prefix
                            )
                        }
                    )
                )
                continue
            path = self._relative(mount, prefix, item.route)
            out.append(
                item.model_copy(
                    update={
                        "path": path,
                        "route": mount + path,
                        "consumed_route": mount,
                        "uri_prefix": mount,
                        "server_side_type": app_ssn,
                        "submenus": self._apply_mount_routing(
                            item.submenus, mount, app_ssn, path
                        ),
                    }
                )
            )
        return out

    def _total_menu_options(self, items) -> int:
        """The number of options across the whole (flattened) menu tree — a folder counts as one
        option plus its children (mirrors Java's AppMappingUtils.totalMenuOptions)."""
        return sum(1 + self._total_menu_options(i.submenus) for i in items)

    def _required_capabilities(
        self,
        cls,
        *,
        sse_url,
        command_center_enabled: bool,
        global_search_enabled: bool,
        notifications_enabled: bool,
        context_selectors: list,
        context_actions: list,
    ) -> list[str]:
        """The sorted, deduped capability tokens the app REQUIRES from its host — derived from the
        same flags the metadata carries, plus the explicit @app(requires=[...]) tokens (trimmed,
        non-blank). Mirrors Java's AppMapper.getRequiredCapabilities."""
        caps: set[str] = set()
        if sse_url and str(sse_url).strip():
            caps.add(capabilities.SSE)
        if command_center_enabled:
            caps.add(capabilities.COMMAND_CENTER)
        if global_search_enabled:
            caps.add(capabilities.GLOBAL_SEARCH)
        if notifications_enabled:
            caps.add(capabilities.NOTIFICATIONS)
        if self.rest_sources is not None and self.rest_sources.catalog():
            caps.add(capabilities.REST_SOURCES)
        if context_selectors:
            caps.add(capabilities.CONTEXT_SELECTORS)
        if context_actions:
            caps.add(capabilities.HEADER_ACTIONS)
        for token in getattr(cls, "__mateu_app_requires__", []) or []:
            if token and token.strip():
                caps.add(token.strip())
        return sorted(caps)

    def map_context_actions(self, cls) -> list[AppHeaderAction]:
        """Header action buttons next to the context selectors: the app class implements
        :class:`AppActionsSupplier` and decides on every shell build which actions exist
        (visibility follows server-side state). Each action_id dispatches against the app class:
        the method with that name runs."""
        if not issubclass(cls, AppActionsSupplier):
            return []
        actions = cls().app_actions() or []
        return [self._map_header_action(a) for a in actions]

    def _map_header_action(self, action) -> AppHeaderAction:
        return AppHeaderAction(
            action_id=action.action_id,
            label=action.label,
            icon=action.icon,
            children=[self._map_header_action(child) for child in action.children]
            if action.children is not None
            else None,
            section=getattr(action, "section", None),
            separator_before=bool(getattr(action, "separator_before", False)),
            disabled=bool(getattr(action, "disabled", False)),
            disabled_reason=getattr(action, "disabled_reason", None),
            confirm=getattr(action, "confirm", None),
            enabled_when=getattr(action, "enabled_when", None),
            visible_when=getattr(action, "visible_when", None),
        )

    def map_context_selectors(self, cls) -> list[AppContextSelector]:
        """@app_context methods of the app class become header context selectors: the method's
        return annotation may be an Enum (its members are the options), or the method is called
        (zero args, on a fresh instance) and must return Option-likes or (value, label) pairs."""
        selectors: list[AppContextSelector] = []
        for name, fn in self.offered_with(cls, "__mateu_app_context__"):
            marker = getattr(fn, "__mateu_app_context__")
            label = self.T(marker) if marker else humanize(name)
            options: list[Option] = []
            try:
                return_type = get_type_hints(fn).get("return")
            except Exception as e:  # noqa: BLE001 - logged, not fatal
                _log.warning("map_context_selectors failed, falling back (%s)", e)
                return_type = None
            if isinstance(return_type, type) and issubclass(return_type, Enum):
                options = [
                    Option(value=member.name, label=self.T(enum_label(member)))
                    for member in return_type
                ]
            else:
                try:
                    for item in fn(cls()) or []:
                        if isinstance(item, Option):
                            options.append(self.readable_option(item))
                        elif isinstance(item, (tuple, list)) and len(item) == 2:
                            options.append(Option(value=self._option_text(item[0]), label=self._option_text(item[1])))
                        elif hasattr(item, "value") and hasattr(item, "label"):
                            options.append(Option(value=self._option_text(item.value), label=self._option_text(item.label)))
                except Exception as e:  # noqa: BLE001 - logged, not fatal
                    _log.warning("map_context_selectors failed, falling back (%s)", e)
                    options = []
            selectors.append(
                AppContextSelector(field_name=name, label=label, options=options,
                                   default_value=getattr(fn, "__mateu_app_context_default__", "") or None)
            )
        return selectors

    def _component_catalogue(self) -> list[ComponentEntryRecord]:
        """The business-component catalogue on the app metadata, each composition resolved."""
        if self.components is None:
            return []
        out = []
        for entry in self.components.catalog():
            try:
                out.append(ComponentEntryRecord(name=entry.name, component=self.map_component(entry.component)))
            except Exception as e:  # noqa: BLE001 - one broken entry must not take the shell down
                _log.warning("Business component '%s' could not be mapped (%s)", entry.name, e)
        return out

    def _target_visible(self, fn) -> bool:
        """Whether the caller may open the view a menu method leads to (its return annotation)."""
        try:
            target = get_type_hints(fn).get("return")
        except Exception:  # noqa: BLE001 - an unresolvable annotation hides nothing
            return True
        if not isinstance(target, type):
            return True
        from ..action_guard import class_access_granted

        return class_access_granted(self, target)

    @staticmethod
    def variant_of(cls, items) -> str:
        """The navigation chrome (mirrors Java's AppMetadataExtractor.getVariant): an explicit
        @app(variant=...) always wins; a menu with folders → TILES when a folder nests another
        folder, HAMBURGER_MENU past 7 top-level entries, else MENU_ON_TOP; a flat menu of leaf
        entries → TABS. The result is the WIRE value (``AppVariant.to_wire``)."""
        explicit = getattr(cls, "__mateu_app_variant__", "")
        if explicit:
            return AppVariant.to_wire(explicit)
        if any(i.submenus for i in items):
            if any(s.submenus for i in items for s in i.submenus):
                return "TILES"
            return AppVariant.to_wire(
                AppVariant.HAMBURGER_MENU if len(items) > 7 else AppVariant.MENU_ON_TOP
            )
        return "TABS"

    def _presented(self, entry: MenuItem, look) -> MenuItem:
        """The card look of a menu entry: display "cards" on a group, description/icon/image on an
        entry. Blank values stay None, so a plain menu travels exactly as before (mirrors Java's
        MenuEntryMapper.presented + AppMenuDtoBuilder)."""
        if look is None:
            return entry
        entry.display = "cards" if (look.display or "").lower() == "cards" else None
        entry.description = self.T(look.description) if look.description else None
        entry.icon = look.icon or None
        entry.image = look.image or None
        return entry

    def map_menu_item(self, name: str, fn) -> MenuItem:
        try:
            view_type = get_type_hints(fn).get("return")
        except Exception as e:  # noqa: BLE001 - logged, not fatal
            _log.warning("map_menu_item failed, falling back (%s)", e)
            view_type = fn.__annotations__.get("return")
        marker = getattr(fn, "__mateu_menu_item__")
        # A menu leaf is one of two primitives: a route or a rule. A @menu_item returning a Rule
        # (or list[Rule]) becomes the rule leaf — clicking it runs client-side rules instead of
        # navigating — and carries them in MenuItem.rules; every other return shape is a route leaf
        # (mirrors Java's MenuEntryMapper: a @Menu field typed Rule/List<Rule>).
        rules = self._menu_rule_leaf(fn, view_type)
        if rules is not None:
            label = marker if isinstance(marker, str) else humanize(name)
            return MenuItem(
                label=self.T(label), route="", server_side_type="", rules=rules
            )
        # A @menu_item bound to a view uses that view's mount as its route; a @menu_item with no
        # return type is a bare leaf whose route is derived from the METHOD NAME (mirrors Java's
        # @Menu field, whose path is "/" + fieldName — the field VALUE is not the path).
        route = (
            "/" + normalize(getattr(view_type, "__mateu_ui__", ""))
            if view_type
            else "/" + name
        )
        label = (
            marker
            if isinstance(marker, str)
            else (getattr(view_type, "__mateu_title__", None) or humanize(name))
        )
        ssn = type_name(view_type) if view_type else ""
        return MenuItem(label=self.T(label), route=route, server_side_type=ssn, consumed_route=route)

    def _menu_rule_leaf(self, fn, return_type) -> "list[RuleRecord] | None":
        """The rules of a rule-leaf @menu_item, or None when the entry is a route leaf. A method
        annotated to return a Rule (or list[Rule]) is a rule leaf — clicking it runs client-side
        rules instead of navigating; every other return shape is a route (mirrors MenuEntryMapper's
        Rule / List<Rule> branch). Detection is by the declared return type, so mapping a menu never
        speculatively calls a view-factory method."""
        is_rule_return = return_type is Rule or (
            get_origin(return_type) is list
            and (get_args(return_type) or (None,))[0] is Rule
        )
        if not is_rule_return:
            return None
        try:
            result = fn(self._owner_of(fn)())
        except Exception as e:  # noqa: BLE001 - logged, not fatal
            _log.warning("_menu_rule_leaf failed, falling back (%s)", e)
            result = None
        if isinstance(result, Rule):
            result = [result]
        if isinstance(result, list) and all(isinstance(r, Rule) for r in result):
            return [self._map_rule(r) for r in result]
        return []

    @staticmethod
    def _owner_of(fn):
        """The class that declares an unbound @menu_item function (so it can be instantiated to
        call the rule-leaf method). Falls back to a no-arg lambda when it cannot be found."""
        qual = getattr(fn, "__qualname__", "")
        if "." in qual:
            import sys

            owner_name = qual.rsplit(".", 1)[0]
            module = sys.modules.get(getattr(fn, "__module__", ""))
            owner = getattr(module, owner_name, None)
            if isinstance(owner, type):
                return owner
        return lambda: None

    @staticmethod
    def _map_rule(r) -> RuleRecord:
        return RuleRecord(
            filter=r.filter, action=r.action, field_name=r.field_name,
            field_attribute=r.field_attribute, value=r.value, expression=r.expression,
            result=r.result, action_id=r.action_id,
        )


def _first_navigable_route(items) -> str | None:
    """The route of the first menu leaf a click would NAVIGATE to — an app that names no home lands
    there (Java's AppMapper.withFirstMenuItemAsHome). Rule leaves, remote menus, separators and
    hidden entries are skipped; None when there is no such leaf (the app draws itself)."""
    for item in items or []:
        if item.separator or not item.visible:
            continue
        if item.submenus:
            nested = _first_navigable_route(item.submenus)
            if nested:
                return nested
            continue
        if item.remote or item.rules or not item.route:
            continue
        return item.route
    return None


def back_link_parent(cls) -> bool:
    """Whether the app (its code shell first, else its ``@app``) offers a "← Parent" link instead of
    the breadcrumb trail (Java's AppMapper.backLinkParent)."""
    if isinstance(cls, type) and issubclass(cls, AppSupplier):
        shell = cls().get_app()
        declared = getattr(shell, "back_link", None) if shell is not None else None
        if declared is not None:
            return str(getattr(declared, "value", declared)).strip().upper() == "PARENT"
    return getattr(cls, "__mateu_app_back_link__", None) == "PARENT"


def remote_label(mapper, path: str | None) -> str:
    """What a remote section is called until the remote answers when the shell names no label: the
    last segment of its path, humanized (Java's AppMenuDtoBuilder.remoteLabel)."""
    from ..naming import humanize_constant

    if not path or not path.strip():
        return ""
    segment = path[path.rfind("/") + 1:]
    return mapper.T(humanize_constant(segment)) if segment else ""


def remote_route_prefix(own_path: str | None) -> str | None:
    """Where a remote section's screens live, as far as the shell can tell before the remote
    answers: its own path, NOT the groups it sits in; None for none or the root (Java's
    AppMenuDtoBuilder.remoteRoutePrefix)."""
    if not own_path or not own_path.strip() or own_path.strip() == "/":
        return None
    own = own_path.strip()
    return own if own.startswith("/") else "/" + own


def _accept_language() -> str | None:
    """The app's pinned language (``add_mateu(locale=…)`` / ``MATEU_LOCALE``), else the request's
    ``Accept-Language``."""
    from ..translations import request_locale

    return request_locale()


def _app_presentation(cls) -> dict:
    """What ``@app(layout=, accent_color=, ask_label=, ask_icon=)`` puts on the wire; nothing for
    an app that declares none of it."""
    # the shell's presentation on the class: @logo, @favicon, @drawer_closed, @style, @css_classes
    # (Java's @Logo / @FavIcon / @DrawerClosed / @Style / @CssClasses on the app class)
    def text(name):
        value = getattr(cls, name, None)
        return value.strip() if isinstance(value, str) and value.strip() else None

    shown = {
        k: v for k, v in {
            "logo": text("__mateu_logo__"),
            "favicon": text("__mateu_favicon__"),
            "style": text("__mateu_style__"),
            "css_classes": text("__mateu_css_classes__"),
        }.items() if v is not None
    }
    if getattr(cls, "__mateu_drawer_closed__", False):
        shown["drawer_closed"] = True
    declared = getattr(cls, "__mateu_app_presentation__", None)
    if not declared:
        return shown
    return shown | {
        "layout": declared["layout"],
        "accent_color": declared["accent_color"],
        "ask_label": declared["ask_label"],
        "ask_icon": declared["ask_icon"],
        "page_width": declared.get("page_width"),
        "density": declared.get("density"),
        "density_toggle": bool(declared.get("density_toggle", False)),
    }


def density_wire_name(value) -> str | None:
    """A density given as the enum, its name or its wire name: ``"compact"`` or ``"dense"`` when it
    says so (any case), else None = the ordinary density — what a YAML shell's ``density:`` reads too
    (Java's YamlAppLoader.densityOf)."""
    if value is None:
        return None
    raw = str(getattr(value, "value", value)).strip().lower()
    return raw if raw in ("compact", "dense") else None


def page_width_wire_name(value) -> str | None:
    """A page width given as the enum, its name (``FULL_WIDTH``) or its wire name (``fullWidth``);
    anything else (``AUTO``, blank) = None — what a YAML shell's ``pageWidth:`` reads too."""
    if value is None:
        return None
    raw = str(getattr(value, "value", value)).strip()
    names = {"FIXED": "fixed", "FULL_WIDTH": "fullWidth", "EDGE_TO_EDGE": "edgeToEdge"}
    if raw in names.values():
        return raw
    return names.get(raw)
