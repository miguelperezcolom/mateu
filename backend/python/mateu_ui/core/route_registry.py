"""A mount's route registry — the Python mirror of Java's RouteEntry/RouteTable/RouteRegistry.

A *mount* is a UI application served at a base path (what ``@ui`` declares, whose decorated class is
the mount's root view). Everything inside it can be resolved through this registry, declared in a
``routes.yaml`` sitting next to the definitions it routes to.

Why a registry and not just decorators: a decorator says "this class lives at this path", the
one-to-one case. An entry binds a *definition*, a *view model* and *parameters* independently, so the
same screen can answer several routes with different parameters pinned, and a route can exist with no
server class behind it at all — which is what a statically deployed screen is.
"""

from __future__ import annotations

import logging
import os
import re
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

import yaml

from mateu_ui.core.yaml_text import safe_load as _yaml_safe_load
_log = logging.getLogger("mateu.route_registry")

# Mount homes already warned about (file#home), so a bad home is logged once per process.
_WARNED_HOMES: set[str] = set()


def _normalize(route: str | None) -> str:
    """Routes are relative to the mount, so a leading or trailing slash carries no meaning."""
    r = (route or "").strip("/")
    return "" if r in ("_empty", "_no_route", "_no_home_route") else r


def final_address(address: str | None) -> str | None:
    """An address in its final form, as everything that reads it takes it: what comes after ``?`` is
    not touched, and no two slashes go together before it."""
    if address is None:
        return None
    path, mark, query = address.partition("?")
    return re.sub("/{2,}", "/", path) + mark + query


def mount_relative_route(routes, route: str | None, consumed_route: str | None) -> str | None:
    """MOUNT-RELATIVE CONTENT LOAD: the absolute route a content load names relative to the base
    path of the ``type: UI`` mount it consumed, or None when ``route`` resolves as it is.

    The shell of a mount at ``basePath: gallery`` aims its content slot at ``homeRoute: /badge`` with
    ``homeConsumedRoute: /gallery`` (a deep link, the mount's ``home:``), so the renderer loads route
    ``/badge`` with consumedRoute ``/gallery``; the mount's pages are registered under the base path
    (``gallery/badge``), so the consumed route is put back in front — what the shell told the
    renderer, and what Java resolves (it serves the YAML UI at its own base url, routes relative).
    Only when ``route`` matches no entry and the prefixed one does. Mirrors TypeScript's
    ``mountRelativeRoute`` and .NET's ``RouteRegistry.MountRelativeRoute``."""
    consumed = _normalize(consumed_route)
    relative = _normalize(route)
    if routes is None or not consumed or not relative:
        return None
    if relative == consumed or relative.startswith(consumed + "/"):
        return None
    if routes.match(relative) is not None:
        return None
    joined = consumed + "/" + relative
    if routes.match(joined) is None:
        return None
    scan = getattr(routes, "_scan_mount_descriptors", None)
    if scan is None or not any(_normalize(d.get("base_path")) == consumed for d in scan()):
        return None
    return "/" + joined


def has_unsafe_segments(route: str | None) -> bool:
    """Whether ``route`` (its path, before any query) has a ``.`` or ``..`` segment — also
    percent-encoded — or a backslash: a spelling that names another file than the route says (GA
    round 2, J1). No real route has one. Mirrors Java's ``YamlUidlLoader.hasUnsafeSegments``."""
    if not route:
        return False
    path = route.split("?", 1)[0]
    decoded = re.sub("%2e", ".", path, flags=re.IGNORECASE)
    decoded = re.sub("%2f", "/", decoded, flags=re.IGNORECASE)
    decoded = re.sub("%5c", lambda _m: "\\", decoded, flags=re.IGNORECASE)
    if "\\" in decoded or "\0" in decoded:
        return True
    return any(segment in (".", "..") for segment in decoded.split("/"))


def _definition_file_of(entry) -> str | None:
    if entry.definition and entry.definition.strip():
        return entry.definition.strip()
    route = _normalize(entry.route)
    return None if not route or ":" in route else f"{route}.yaml"


def _canonical_file(file: str) -> str:
    parts: list[str] = []
    for segment in file.replace("\\", "/").split("/"):
        if segment in ("", "."):
            continue
        if segment == "..":
            if parts:
                parts.pop()
        else:
            parts.append(segment)
    return "/".join(parts).lower()


def _prefix(base_path: str, route: str) -> str:
    """Prefix a relative route with the mount base path: ``(shop, orders) → shop/orders``."""
    if not base_path:
        return route
    return base_path if not route else base_path + "/" + route


def _params_of(node: dict, *keys: str) -> dict[str, Any]:
    """A literal params/state map under any of the accepted keys (camelCase or snake_case)."""
    for key in keys:
        value = node.get(key)
        if isinstance(value, dict):
            return dict(value)
    return {}


def _data_source_of(node: dict, *keys: str) -> "RestSourceRef | None":
    """Parse a ``data``/``appData`` node into a :class:`RestSourceRef`. A bare string is the
    ``data: countries`` shorthand (a reference by name); an object may carry inline endpoint
    fields — mirrors Java's RouteRegistry.dataSourceOf."""
    for key in keys:
        if key not in node or node.get(key) is None:
            continue
        n = node[key]
        if isinstance(n, str):
            return RestSourceRef(ref=n)
        if isinstance(n, dict):
            return RestSourceRef(
                ref=n.get("ref"),
                url=n.get("url"),
                method=n.get("method"),
                body=n.get("body"),
                items_path=n.get("itemsPath") or n.get("items_path"),
                value_path=n.get("valuePath") or n.get("value_path"),
                label_path=n.get("labelPath") or n.get("label_path"),
                proxy=bool(n.get("proxy", False)),
            )
    return None


def _access_of(node):
    from .yaml_access import access_of

    return access_of(node)


def _gates_of(node) -> tuple:
    from .yaml_access import gates_of

    return gates_of(node)


def _flatten_node(
    node: dict, parent_route: str | None, prefix: str, out: list["RouteEntry"]
) -> None:
    """Flatten one authored node and its nested ``children`` into flat entries. A child's route is
    composed RELATIVE to its parent (``orders`` under ``use-cases/rra`` → ``use-cases/rra/orders``)
    and carries the parent's route as :attr:`RouteEntry.parent`, so the sub-route renders into the
    parent screen's slot instead of replacing the page. Routes are still relative to the mount here;
    the base path is applied afterwards (mirrors Java's RouteRegistry.flattenNode)."""
    relative = _normalize(node.get("route"))
    full = relative if not prefix else (prefix if not relative else prefix + "/" + relative)
    out.append(
        RouteEntry(
            route=full,
            # `layout:` names the layout file. The field stays `definition`.
            definition=node.get("layout"),
            view_model=node.get("viewModel") or node.get("view_model"),
            fixed_params=_params_of(node, "fixedParams", "fixed_params"),
            default_params=_params_of(node, "defaultParams", "default_params"),
            parent=parent_route,
            state=_params_of(node, "state"),
            app_state=_params_of(node, "appState", "app_state"),
            data=_data_source_of(node, "data"),
            app_data=_data_source_of(node, "appData", "app_data"),
            access=_access_of(node.get("access")),
            also=_gates_of({k: v for k, v in node.items() if k != "access"}),
            default_child=_normalize(node.get("defaultChild") or node.get("default_child")) or None,
            show=node.get("show"),
            display=_display_of(node),
            title=str(node["title"]) if node.get("title") is not None else None,
            kind=_kind_of(node),
        )
    )
    children = node.get("children")
    if isinstance(children, list):
        for child in children:
            if isinstance(child, dict):
                _flatten_node(child, parent_route=full, prefix=full, out=out)


def _with_base_path(entry: "RouteEntry", base_path: str) -> "RouteEntry":
    """Return the entry with its (and its parent's) route prefixed by the file's base path."""
    if not base_path:
        return entry
    from dataclasses import replace

    return replace(
        entry,
        route=_prefix(base_path, entry.route or ""),
        parent=_prefix(base_path, entry.parent or "") if entry.has_parent() else entry.parent,
    )


@dataclass(frozen=True)
class RestSourceRef:
    """A route's ``data``/``appData`` source — a reference to a named entry of ``sources.yaml`` (the
    ``data: countries`` shorthand), or an inline endpoint. The Python mirror of Java's
    ``RestDataSource`` in this file (kept tiny: the registry only needs to carry the ref through)."""

    ref: str | None = None
    url: str | None = None
    method: str | None = None
    body: str | None = None
    items_path: str | None = None
    value_path: str | None = None
    label_path: str | None = None
    proxy: bool = False


#: ``display: page`` — the child route renders as its own page (a drill-down level).
DISPLAY_PAGE = "page"
#: ``display: slot`` — the child route renders inside its parent screen's slot (a tab).
DISPLAY_SLOT = "slot"


#: ``kind: collection`` — the level is a list or a tree of records.
KIND_COLLECTION = "collection"
#: ``kind: record`` — the level is one record.
KIND_RECORD = "record"


def _kind_of(node: dict) -> str | None:
    """The authored ``kind:`` of a route node — collection or record; any other value warns and
    counts as not declared (the kind is inferred). Java's RouteRegistry.kindOf."""
    raw = node.get("kind")
    if raw is None:
        return None
    value = str(raw).strip().lower()
    if value in (KIND_COLLECTION, KIND_RECORD):
        return value
    import logging

    logging.getLogger("mateu_ui.routes").warning(
        "Route '%s' declares kind '%s': expected 'collection' or 'record'; inferring it",
        node.get("route") or "",
        value,
    )
    return None


def _display_of(node: dict) -> str | None:
    """The authored ``display:`` of a route node — page or slot; any other value warns and counts
    as not declared (the default applies). Java's RouteRegistry.displayOf."""
    raw = node.get("display")
    if raw is None:
        return None
    value = str(raw).strip().lower()
    if value in (DISPLAY_PAGE, DISPLAY_SLOT):
        return value
    import logging

    logging.getLogger("mateu_ui.routes").warning(
        "Route '%s' declares display '%s': expected 'page' or 'slot'; using the default",
        node.get("route") or "",
        value,
    )
    return None


@dataclass(frozen=True)
class RouteEntry:
    """What a URL resolves to.

    :param route: path relative to the mount, with ``:name`` segments for path parameters. ``""`` is
        the mount's root view.
    :param definition: the layout file. ``None`` when the view model supplies its own tree.
    :param view_model: the server class. **Optional on purpose**: a statically deployed route has no
        server behind it, so a definition with no view model is a valid, complete route.
    :param fixed_params: pinned — **not overridable by the request**. Re-applied on the server rather
        than trusted from the client, or "fixed" would be a suggestion and flipping one via the query
        string would be a capability escalation.
    :param default_params: seeded — the request may override them.
    :param parent: the ABSOLUTE route of the screen whose slot this route fills, or ``None`` for a
        top-level route. Set when the authored ``children`` tree is flattened.
    :param state: literal values seeding the route's component/route state on entry (at the defaults
        precedence level, so a pinned parameter still wins).
    :param app_state: literal values seeding the app-scope state on entry (merged UNDER the client's).
    :param data: the route's component/route data, a reference to a named source in ``sources.yaml``
        (there is no literal data channel; data is always sourced). Fetched when the route loads.
    :param app_data: the route's app-scope data, a reference to a named source resolved once at app
        scope (shared across routes).
    """

    route: str = ""
    definition: str | None = None
    view_model: str | None = None
    fixed_params: dict[str, Any] = field(default_factory=dict)
    default_params: dict[str, Any] = field(default_factory=dict)
    parent: str | None = None
    state: dict[str, Any] = field(default_factory=dict)
    app_state: dict[str, Any] = field(default_factory=dict)
    data: RestSourceRef | None = None
    app_data: RestSourceRef | None = None
    #: Who may reach this route (``access:``). An unsatisfied restriction answers 403 — for this
    #: route AND every route nested under it — the same as a class-level ``@eyes_only``.
    access: Any = None
    #: The child that opens when this route is reached on its own (its relative route); else the
    #: first visible child (Java's RouteEntry.defaultChild).
    default_child: str | None = None
    #: A feature flag (optionally negated with ``!``): as a child route, the tab is offered only
    #: while it is on — its route keeps answering (Java's RouteEntry.show).
    show: str | None = None
    #: How a CHILD route is shown: ``"page"`` — its own page, a level the user drills into, with
    #: every ancestor's path parameters still available (the ``route`` scope) — or ``"slot"`` — the
    #: content of its parent screen's slot (a record master's tab). ``None`` = the default: slot
    #: when an ancestor is an app with a slot, page otherwise. A page child is never a tab (Java's
    #: RouteEntry.display). EXPERIMENTAL.
    display: str | None = None
    #: How this level names itself in the trail (the breadcrumb of the levels navigated): literal
    #: text, or a template over the ``route`` scope (``Order ${route.orderId}``) the server fills.
    #: A template reading anything else is left to the client (the title the user saw, else the
    #: id). ``None`` = the layout's title, else the view model's title, else (a collection) its
    #: segment (Java's RouteEntry.title). EXPERIMENTAL.
    title: str | None = None
    #: What this level is: ``"collection"`` or ``"record"``. ``None`` = inferred (a route whose last
    #: segment is a ``:param`` is a record, any other a collection; a view model's ``@level`` also
    #: declares it) (Java's RouteEntry.kind). EXPERIMENTAL.
    kind: str | None = None
    #: What the caller must hold besides ``access``: ``eyesOnly:`` and the other access keys of the
    #: entry, of the file of routes it is in and of the UI that lists that file.
    also: tuple = ()

    def level_kind_or_inferred(self) -> str:
        """The declared ``kind``, else ``record`` when the last segment is a path parameter, else
        ``collection`` (Java's RouteEntry.levelKindOrInferred)."""
        if self.kind and self.kind.strip():
            return self.kind.strip().lower()
        segments = self.route.split("/")
        last = segments[-1] if segments else ""
        return KIND_RECORD if last.startswith(":") else KIND_COLLECTION

    def declares_page_display(self) -> bool:
        """Whether this route declares ``display: page``."""
        return (self.display or "").strip().lower() == DISPLAY_PAGE

    def restricts_access(self) -> bool:
        return any(gate is not None and gate.restricts() for gate in (self.access, *self.also))

    def granted(self, authorized) -> bool:
        """Whether the caller holds everything this route asks for (its ancestors not included)."""
        return all(
            authorized(gate)
            for gate in (self.access, *self.also)
            if gate is not None and gate.restricts()
        )

    def has_parent(self) -> bool:
        """Whether this route fills the slot of a parent screen rather than replacing the page."""
        return bool(self.parent and self.parent.strip())

    def path_params(self) -> list[str]:
        return [s[1:] for s in self.route.split("/") if s.startswith(":") and len(s) > 1]

    def resolve_params(self, from_request: dict[str, Any] | None) -> dict[str, Any]:
        """What the request brought, then ``state`` and the defaults filling only what is still
        missing (``None`` counts as missing), then the fixed ones — which win over everything,
        which is the whole point of declaring them fixed."""
        resolved = dict(from_request or {})
        for seeds in (self.state, self.default_params):
            for k, v in seeds.items():
                if resolved.get(k) is None:
                    resolved[k] = v
        resolved.update(self.fixed_params)
        return resolved


@dataclass(frozen=True)
class Match:
    entry: RouteEntry
    path_params: dict[str, Any]

    def params(
        self, incoming: dict[str, Any] | None, query: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """The route's parameters for a request, in the order every Mateu server and client uses:

        ``fixed > client state > path > query > defaults``

        A ``None`` in the client state is no value at all — the path, the query and the defaults
        still fill it (a child record's form carries its own, still empty, parent id)."""
        resolved = dict(incoming or {})
        for level in (self.path_params, query or {}):
            for k, v in level.items():
                if resolved.get(k) is None:
                    resolved[k] = v
        return self.entry.resolve_params(resolved)


@dataclass(frozen=True)
class RouteTable:
    routes: tuple[RouteEntry, ...] = ()

    @staticmethod
    def of(entries) -> "RouteTable":
        return RouteTable(tuple(entries or ()))

    def merged_over(self, derived: "RouteTable") -> "RouteTable":
        """Authored entries replace derived ones outright rather than being combined field by field:
        a half-overridden route would be far harder to reason about than a replaced one."""
        by_route: dict[str, RouteEntry] = {e.route: e for e in derived.routes}
        for entry in self.routes:
            by_route[entry.route] = entry
        return RouteTable(tuple(by_route.values()))

    def match(self, path: str | None) -> Match | None:
        """Static routes are tried before parameterised ones, so ``orders/new`` is never swallowed by
        ``orders/:id``; among parameterised matches the most specific wins, so matching does not
        depend on declaration order. A query string or fragment is not part of the path (left on,
        ``orders/pending?x=1`` was swallowed by ``orders/:id``), as in Java's RouteTable.match."""
        target = _normalize(None if path is None else re.split(r"[?#]", path, maxsplit=1)[0])
        target_segments = target.split("/") if target else []
        best: Match | None = None
        for entry in self.routes:
            pattern = _normalize(entry.route)
            pattern_segments = pattern.split("/") if pattern else []
            if len(pattern_segments) != len(target_segments):
                continue
            path_params: dict[str, Any] = {}
            matched = True
            for pattern_segment, target_segment in zip(pattern_segments, target_segments):
                if pattern_segment.startswith(":") and len(pattern_segment) > 1:
                    path_params[pattern_segment[1:]] = target_segment
                elif pattern_segment != target_segment:
                    matched = False
                    break
            if not matched:
                continue
            if best is None or len(entry.path_params()) < len(best.entry.path_params()):
                best = Match(entry, path_params)
        return best


class RouteEntrySupplier:
    """Implemented by a class that contributes entries to the app's route registry IN CODE, rather
    than declaring them in ``routes.yaml`` — for routes that come from configuration, a database, or
    that differ per environment. The programmatic half of the authored side of the two-producer route
    table, the Python mirror of Java's ``RouteEntrySupplier`` and .NET's ``IRouteEntrySupplier``.

    A decorator can only express the one-to-one case (one class, one route). A :class:`RouteEntry`
    built here expresses the full model the YAML can — a route binding a definition, a view model and
    pinned parameters independently, one definition serving several routes, and a route with NO view
    model at all. (Python's ``RouteEntry`` has no nested ``children``: author flat entries and set
    :attr:`RouteEntry.parent` yourself, the same shape the YAML flattens to.)

    Discovered across the sources handed to :class:`~mateu_ui.core.registry.MateuRegistry` (like the
    ``@ui`` views) and instantiated with a no-arg constructor. The entries join the AUTHORED half and
    are consulted by resolution; an entry in ``routes.yaml`` for the same route still wins, so the
    order is ``routes.yaml > this supplier > decorator-derived``.
    """

    def routes(self) -> list[RouteEntry]:
        raise NotImplementedError


def flatten(entries) -> list[RouteEntry]:
    """Normalize a set of code-authored entries into the table's absolute-route shape (routes and
    parents stripped of leading/trailing slashes). A supplier authors absolute routes — it is not
    tied to a mount — so no base path is applied. The object-level twin of the YAML path's
    :func:`_flatten_node`; Python's :class:`RouteEntry` carries no nested ``children`` to expand."""
    out: list[RouteEntry] = []
    for entry in entries or []:
        if entry is None:
            continue
        out.append(
            replace(
                entry,
                route=_normalize(entry.route),
                parent=_normalize(entry.parent) if entry.has_parent() else entry.parent,
            )
        )
    return out


@dataclass(frozen=True)
class AppRef:
    """An app a deployment contributes: a mount root, with the class that backs it (``None`` for a
    purely-DSL app) and the definition it renders (``None`` for a class-based app). The Python mirror
    of Java's ``RouteRegistry.AppRef`` and .NET's ``RouteRegistry.AppRef``."""

    route: str
    class_name: str | None = None
    definition: str | None = None

    def is_dsl(self) -> bool:
        """No server class backs it — it is announced purely from its ``type: UI`` mount."""
        return not (self.class_name and self.class_name.strip())


class RouteRegistry:
    """Reads ``routes.yaml`` from the specs directory, next to the definitions it routes to."""

    FILE = "routes.yaml"

    def __init__(
        self, directory: str | None = None, supplied: "list[RouteEntry] | None" = None
    ) -> None:
        self._dir = Path(directory or os.environ.get("MATEU_SPECS_DIR") or Path("specs") / "ui")
        # Code-authored routes join the authored side UNDER the YAML (routes.yaml wins on collision).
        self._supplied = RouteTable(tuple(flatten(supplied or [])))
        self._authored: RouteTable | None = None
        from mateu_ui.core import dev_specs

        dev_specs.register(self)

    def invalidate_specs(self) -> None:
        """Dev mode: a spec changed — the authored table is read again on next use."""
        self._authored = None

    def authored(self) -> RouteTable:
        """routes.yaml merged OVER the code-supplied routes, so YAML wins the last-mile override and
        the code supplier still wins over the decorator-derived views."""
        if self._authored is None:
            self._authored = self._apply_homes(self._load()).merged_over(self._supplied)
        return self._authored

    def _apply_homes(self, table: RouteTable) -> RouteTable:
        """Applies each ``type: UI`` mount's ``home:`` — a route of the mount (relative to it) that is
        its home page. When the mount authors no root route (its base path), the root becomes an
        alias of the home entry (same definition, view model and parameters), so the mount root
        renders the home page. An authored root always wins: explicit beats derived. A home naming no
        route (or carrying ``:params``, which a root cannot fill) is warned about once and ignored.
        (Mirrors Java's RouteRegistry.applyHomes and .NET's ApplyHomes.)"""
        entries = list(table.routes)
        applied: set[str] = set()
        for descriptor in self._scan_mount_descriptors():
            base_path, home = descriptor["base_path"], descriptor["home"]
            if not home or base_path in applied:
                continue
            absolute = _prefix(base_path, home)
            entry = next((e for e in entries if _normalize(e.route) == absolute), None)
            if entry is None or ":" in home:
                key = f"{descriptor['file']}#{home}"
                if key not in _WARNED_HOMES:
                    _WARNED_HOMES.add(key)
                    _log.warning(
                        "Mount %s declares home '%s', which %s; ignoring it",
                        descriptor["file"],
                        home,
                        "is not a route of the mount"
                        if entry is None
                        else "has path parameters the mount root cannot fill",
                    )
                continue
            applied.add(base_path)
            if any(_normalize(e.route) == base_path for e in entries):
                continue
            entries.append(replace(entry, route=base_path, parent=None))
        return RouteTable(tuple(entries))

    def match(self, path: str | None) -> Match | None:
        return self.authored().match(path)

    def chain(self, path: str | None) -> list[RouteEntry]:
        """The authored entry answering ``path`` preceded by its ``parent`` ancestors, outermost
        first (empty when the table does not know the path)."""
        table = self.authored()
        m = table.match(path)
        if m is None:
            return []
        by_route = {_normalize(e.route): e for e in table.routes}
        out = [m.entry]
        seen = {_normalize(m.entry.route)}
        entry = m.entry
        while entry.has_parent():
            parent = by_route.get(_normalize(entry.parent))
            if parent is None or _normalize(parent.route) in seen:
                break
            seen.add(_normalize(parent.route))
            out.insert(0, parent)
            entry = parent
        return out

    def refusing_entry(self, path: str | None, authorized) -> RouteEntry | None:
        """The authored entry whose ``access:`` refuses the caller ``path``, or None when it is
        reachable. The deepest entry answering the path or a prefix of it (a crud's ``/new`` is still
        that crud's route) decides, together with all its ancestors; the root entry guards the root
        path only. ``authorized`` is the mapper's gate check (the one matching rule). Mirrors Java's
        ``RouteRegistry.refusingEntry``."""
        table = self.authored()
        if not any(e.restricts_access() for e in table.routes):
            return None
        normalized = _normalize((path or "").split("?", 1)[0])
        segments = normalized.split("/") if normalized else []
        lowest = 0 if not segments else 1
        for n in range(len(segments), lowest - 1, -1):
            prefix = "/".join(segments[:n])
            if table.match(prefix) is None:
                continue
            for entry in self.chain(prefix):
                if not entry.granted(authorized):
                    return entry
            return None
        return None

    def refusing_by_definition(self, path: str | None, authorized) -> RouteEntry | None:
        """The authored entry whose ``access:`` refuses ``path`` when the path is served BY
        CONVENTION (``<path>.yaml``, no authored entry answers it) and that file is an authored
        entry's definition — its ``layout:``, or the convention file of its own route. Compared
        without regard to case (a case-insensitive file system serves ``Admin.yaml`` for
        ``admin.yaml``). A route's access holds for its definition, whatever spelling reaches it
        (GA round 2, J1; mirrors Java's ``YamlUidlLoader.refusingByDefinition``)."""
        table = self.authored()
        if not any(e.restricts_access() for e in table.routes):
            return None
        normalized = _normalize((path or "").split("?", 1)[0])
        if not normalized:
            return None
        # an authored entry that NAMES its layout is served from that file, not by convention: its
        # own access: (checked by the caller) is the one that holds. An entry WITHOUT a layout
        # (pages/:name + viewModel:) is still served by convention from <path>.yaml — which may be
        # the layout of a restricted route, so it does not stand down (GA round 2, J1 residual on
        # rc.1; Java's refusingByDefinition)
        match = table.match(normalized)
        if match is not None and (match.entry.definition or "").strip():
            return None
        served = _canonical_file(f"{normalized}.yaml")
        for entry in table.routes:
            file = _definition_file_of(entry)
            if file is None or _canonical_file(file) != served:
                continue
            if not entry.granted(authorized):
                return entry
            if entry.has_parent():
                parent = self.refusing_entry(entry.parent, authorized)
                if parent is not None:
                    return parent
        return None

    def is_reachable(self, path: str | None, authorized) -> bool:
        return self.refusing_entry(path, authorized) is None

    def apps(self, derived: "list[AppRef] | None" = None) -> list[AppRef]:
        """Every app of the deployment, from TWO producers merged into ONE table — the same
        "authored wins" rule the routes and sources use:

        * **derived**: the reflection-discovered ``@ui`` classes (each an app at its path), supplied
          by the caller (there is no compile-time index here as in Java);
        * **authored**: the ``type: UI`` mounts discovered in the specs directory — which need NO
          class, so a deployment can ship a purely-DSL app and announce it here like any other.

        A mount at the same base path as a class replaces it (authored wins). This is the enumeration
        a federated shell (or a bundle/tool) reads to announce apps uniformly, with or without a
        class behind them.
        """
        by_route: dict[str, AppRef] = {}
        for ref in derived or []:
            route = _normalize(ref.route)
            by_route[route] = AppRef(route, ref.class_name, ref.definition)
        for base_path, route_files in self._scan_mounts():
            by_route[base_path] = AppRef(
                base_path, None, self._definition_of(base_path, route_files)
            )
        return list(by_route.values())

    def _scan_mounts(self) -> list[tuple[str, list[str]]]:
        """Scan the specs directory for ``type: UI`` files (by content, not by filename), so several
        DSL apps can coexist. Returns each mount's base path + its listed route files. (Mirrors
        Java's MountRegistry.mounts.)"""
        return [(d["base_path"], d["route_files"]) for d in self._scan_mount_descriptors()]

    def _scan_mount_descriptors(self) -> list[dict[str, Any]]:
        """Every ``type: UI`` descriptor: base path, route files, optional ``home`` (relative,
        slashes trimmed; ``None`` when not declared) and the file it was read from."""
        mounts: list[dict[str, Any]] = []
        if not self._dir.is_dir():
            return mounts
        for file in sorted(self._dir.rglob("*")):
            if file.suffix not in (".yaml", ".yml"):
                continue
            try:
                root = _yaml_safe_load(file.read_text())
            except Exception as e:  # noqa: BLE001 - logged, not fatal
                _log.warning("Skipping unreadable UI descriptor %s (%s)", file, e)
                continue  # a broken descriptor must not take app enumeration down
            if not isinstance(root, dict) or root.get("type") != "UI":
                continue
            base_path = _normalize(root.get("basePath") or root.get("base_path"))
            routes = root.get("routes")
            if isinstance(routes, str):
                route_files = [routes]
            elif isinstance(routes, list):
                route_files = [r for r in routes if isinstance(r, str)]
            else:
                route_files = []
            home = root.get("home")
            home = _normalize(home) if isinstance(home, str) else ""
            mounts.append(
                {
                    "base_path": base_path,
                    "route_files": route_files,
                    "home": home or None,
                    "file": str(file),
                    "gates": _gates_of(root),
                }
            )
        return mounts

    def _definition_of(self, base_path: str, route_files: list[str]) -> str | None:
        """The definition bound to a DSL mount's ROOT route: load its route files (relative entries
        prefixed with the base path), match the base path, read the definition. That root entry is
        where a DSL app's shell lives — a route with a definition and no class."""
        for route_file in route_files:
            path = self._dir / route_file
            if not path.is_file():  # as in _entries_of
                continue
            try:
                root = _yaml_safe_load(path.read_text())
            except Exception as e:  # noqa: BLE001 - logged, not fatal
                _log.warning("Skipping unreadable route file %s (%s)", path, e)
                continue
            nodes = root.get("routes") if isinstance(root, dict) else root
            if not isinstance(nodes, list):
                continue
            relative: list[RouteEntry] = []
            for node in nodes:
                if isinstance(node, dict):
                    _flatten_node(node, parent_route=None, prefix="", out=relative)
            entries = [_with_base_path(e, base_path) for e in relative]
            match = RouteTable(tuple(entries)).match(base_path)
            if match is not None and match.entry.definition:
                return match.entry.definition
        return None

    def _load(self) -> RouteTable:
        """Every authored route file, merged (a later file wins a route collision, as in Java):
        the files each ``type: UI`` mount lists (relative to the mount's base path), then
        ``routes.yaml`` and any other ``type: Routes`` file no mount lists (relative to their own
        ``basePath`` header, default the root). Only ``routes.yaml`` used to be read, so a mount
        splitting its routes over several files (what New › Mateu › Routes File creates) lost all
        but that one — the pages answered "Route not found"."""
        if not self._dir.is_dir():
            return RouteTable()
        by_route: dict[str, RouteEntry] = {}
        listed: set[Path] = set()
        for mount in self._scan_mount_descriptors():
            for route_file in mount["route_files"]:
                path = (self._dir / route_file).resolve()
                listed.add(path)
                for e in self._entries_of(path, mount["base_path"], mount["gates"]):
                    by_route[e.route] = e
        for file in sorted(self._dir.rglob("*")):
            if file.suffix not in (".yaml", ".yml") or file.resolve() in listed:
                continue
            if file.name != self.FILE and not self._declares_routes(file):
                continue
            for e in self._entries_of(file, None):
                by_route[e.route] = e
        return RouteTable(tuple(by_route.values()))

    @staticmethod
    def _declares_routes(file: Path) -> bool:
        try:
            root = _yaml_safe_load(file.read_text())
        except Exception:  # noqa: BLE001 - not a route file then
            return False
        return isinstance(root, dict) and root.get("type") == "Routes"

    def _entries_of(self, path: Path, mount_base: str | None, gates: tuple = ()) -> list[RouteEntry]:
        # not os.path.isfile(): before Python 3.14 this raises for a folder the process may not enter,
        # and that keeps its routes closed
        if not path.is_file():
            return []
        try:
            root = _yaml_safe_load(path.read_text())
        except Exception as e:  # noqa: BLE001 - logged, not fatal
            _log.warning("Ignoring unreadable %s: only the code-declared routes apply (%s)", path, e)
            # A broken route file must not take the app down: the decorator-declared routes still
            # work, and the failure is loud in the log rather than fatal at boot.
            return []
        if root is None:
            return []
        # Both shapes are accepted: a bare list of entries, or a `routes:` envelope. A standalone
        # `type: Routes` envelope may tag itself with a `basePath` so a class-declared @ui("/shop")
        # mount authors its inner routes relatively and they resolve absolutely; a file a mount lists
        # is relative to that mount unless its own header says otherwise.
        base_path = mount_base or ""
        nodes = root
        if isinstance(root, dict):
            declared = root.get("basePath") or root.get("base_path")
            if declared:
                base_path = _normalize(declared)
            nodes = root.get("routes")
            gates = (*gates, *_gates_of(root))  # what the file asks for holds for all its routes
        if not isinstance(nodes, list):
            return []
        # Flatten each authored node (composing nested `children` relative to their parent and
        # setting `parent`), then prefix everything with the file's base path into absolute routes.
        relative: list[RouteEntry] = []
        for node in nodes:
            if isinstance(node, dict):
                _flatten_node(node, parent_route=None, prefix="", out=relative)
        entries = [_with_base_path(e, base_path) for e in relative]
        return [replace(e, also=(*e.also, *gates)) for e in entries] if gates else entries
