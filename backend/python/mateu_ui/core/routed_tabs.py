"""Routed tabs — a record master whose registry ``children`` are its tabs, and in-page tabs that
are URLs (Java's ``RouteChains`` + ``RouteRegistry.chain/childrenOf/defaultChildOf``,
``AppMenuBuilder.childRouteTabs``, ``FormLayoutBuilder.routedTabKey`` and ``FeatureFlagGate``).

A child route (``customers/:customerId/orders``) is the content of its parent's slot: the parent —
an app with no menu of its own, typically ``@app(variant=AppVariant.TABS)`` — offers its children
as its tabs, opens its default one (``default_child``, else the first visible) when reached on its
own, and a tab's own page does not repeat the tab's label as its title (``dedupe_title``). A
child's ``show`` names a feature flag (:class:`~mateu_ui.uidl.FeatureFlags`): a tab whose flag is
off leaves the bar, but its route keeps answering. Every helper answers "nothing" rather than
raising, so an app with no authored routes behaves as before.
"""

from __future__ import annotations

import re

from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any

from .naming import humanize_constant

#: The request route of the request being handled (the URL the browser shows): what the tab key
#: and the title de-duplication are read against, deep in the mapping.
_route: ContextVar[str | None] = ContextVar("mateu_request_route", default=None)
#: The deployment's FeatureFlags instances, for this request.
_flags: ContextVar[tuple] = ContextVar("mateu_feature_flags", default=())
#: The handler's route table and type registry, for this request.
_tables: ContextVar[tuple] = ContextVar("mateu_route_tables", default=(None, None))


def begin(route: str | None, flags, routes=None, registry=None) -> tuple:
    """Remembers the request's route, the deployment's flags and its route table / type
    registry; returns the tokens to reset."""
    return _route.set(route), _flags.set(tuple(flags or ())), _tables.set((routes, registry))


def end(tokens: tuple) -> None:
    _route.reset(tokens[0])
    _flags.reset(tokens[1])
    _tables.reset(tokens[2])


def request_route() -> str | None:
    return _route.get()


def set_request_route(route: str | None):
    """The request's route as an embedded list names itself (its page's state says it, when the
    route sent is its host's); returns the token for :func:`reset_request_route`."""
    return _route.set(route)


def reset_request_route(token) -> None:
    _route.reset(token)


def _normalize(path: str | None) -> str:
    return (path or "").split("?", 1)[0].strip("/")


def is_on(flag: str) -> bool:
    """A flag no FeatureFlags instance knows is ON (Java's FeatureFlagGate.isOn)."""
    for supplier in _flags.get():
        try:
            answer = supplier.is_enabled(flag)
        except Exception:  # noqa: BLE001 - a broken supplier has no say
            continue
        if answer is not None:
            return bool(answer)
    return True


def shows(condition: str | None) -> bool:
    """A ``show`` condition — a flag name, optionally negated with ``!``; blank means shown."""
    if condition is None or not condition.strip():
        return True
    trimmed = condition.strip()
    negated = trimmed.startswith("!")
    flag = trimmed[1:].strip() if negated else trimmed
    return negated != is_on(flag)


@dataclass(frozen=True)
class ChildRoute:
    """A child route as seen from a concrete parent path: ``relative`` with a leading slash
    (``/orders``), ``path`` the child's concrete absolute path (``/customers/7/orders``)."""

    entry: Any
    relative: str
    path: str


def children_of(routes, concrete_path: str | None) -> list[ChildRoute]:
    """The authored children of the route answering ``concrete_path``, in authored order."""
    if routes is None or concrete_path is None:
        return []
    try:
        normalized = _normalize(concrete_path)
        match = routes.match(normalized)
        if match is None:
            return []
        parent_route = _normalize(match.entry.route)
        out = []
        for entry in routes.authored().routes:
            if not entry.has_parent() or _normalize(entry.parent) != parent_route:
                continue
            child_route = _normalize(entry.route)
            suffix = child_route[min(len(parent_route), len(child_route)):]
            if not suffix.startswith("/"):
                suffix = "/" + suffix
            out.append(ChildRoute(entry, suffix, "/" + normalized + suffix))
        return out
    except Exception:  # noqa: BLE001 - no say
        return []


def visible_children_of(routes, concrete_path: str | None, authorized=None) -> list[ChildRoute]:
    """:func:`children_of` without the ones whose ``show`` flag is off, or whose ``access:`` the
    caller does not satisfy."""
    return [
        c
        for c in children_of(routes, concrete_path)
        # a `display: page` child is a level of its own, never one of the master's tabs
        if not _declares_page(c.entry)
        and shows(getattr(c.entry, "show", None))
        and (
            authorized is None
            or not c.entry.restricts_access()
            or authorized(c.entry.access)
        )
    ]


def default_child_path(routes, concrete_path: str | None, authorized=None) -> str | None:
    """The default child of the route answering ``concrete_path`` among the VISIBLE ones: the one
    its ``default_child`` names when that one shows, else the first that does; None for none."""
    children = visible_children_of(routes, concrete_path, authorized)
    if not children:
        return None
    try:
        match = routes.match(_normalize(concrete_path))
        named = getattr(match.entry, "default_child", None) if match is not None else None
        if named and named.strip():
            wanted = "/" + _normalize(named)
            for child in children:
                if child.relative == wanted:
                    return child.path
    except Exception:  # noqa: BLE001 - the first one
        pass
    return children[0].path


def chain_links(routes, path: str | None) -> list[tuple[Any, str]]:
    """The chain answering ``path`` (outermost first), each entry with its CONCRETE path; past a
    CHILD route the path is that child's own (a crud's record): the leaf is the longest prefix the
    table answers (Java's RouteRegistry.chain)."""
    if routes is None or path is None:
        return []
    try:
        normalized = _normalize(path)
        segments = normalized.split("/") if normalized else []
        leaf_path: str | None = normalized
        if routes.match(normalized) is None:
            leaf_path = None
            for n in range(len(segments) - 1, 0, -1):
                prefix = "/".join(segments[:n])
                match = routes.match(prefix)
                if match is not None:
                    if not match.entry.has_parent():
                        return []
                    leaf_path = prefix
                    break
            if leaf_path is None:
                return []
        entries = routes.chain(leaf_path)
        out = []
        for entry in entries:
            depth = len(_normalize(entry.route).split("/")) if _normalize(entry.route) else 0
            out.append((entry, "/" + "/".join(segments[:depth])))
        return out
    except Exception:  # noqa: BLE001 - no say
        return []


def _static_title_of(registry, view_model: str | None) -> str | None:
    if not view_model or registry is None:
        return None
    try:
        cls = registry.authored_type(view_model)
    except Exception:  # noqa: BLE001
        return None
    value = getattr(cls, "__mateu_title__", None) if cls is not None else None
    return value if isinstance(value, str) and value.strip() else None


def tab_label(registry, entry, relative: str) -> str:
    """The label of a child route offered as a tab: its view model's title, else its segment."""
    title = _static_title_of(registry, getattr(entry, "view_model", None))
    if title is not None:
        return title
    trimmed = relative.strip("/")
    last = trimmed[trimmed.rfind("/") + 1:] if "/" in trimmed else trimmed
    return humanize_constant(last.replace("-", " "))


def dedupe_title(title: str | None, routes=None, registry=None, route: str | None = None) -> str | None:
    """``title`` unless the request is a routed tab's own page and ``title`` equals that tab's
    label or the enclosing master's title — then None: the label is drawn once, by the tab (Java's
    RouteChains.dedupeTitle)."""
    route = request_route() if route is None else route
    if routes is None and registry is None:
        routes, registry = _tables.get()
    if not title or not title.strip() or route is None:
        return title
    try:
        chain = chain_links(routes, route)
        if len(chain) < 2:
            return title
        leaf, leaf_path = chain[-1]
        if _declares_page(leaf):
            return title  # a page of its own: no tab draws its label
        if "/" + _normalize(route) != leaf_path:
            return title  # a record inside the tab: its own title
        parent, parent_path = chain[-2]
        relative = leaf_path[min(len(parent_path), len(leaf_path)):]
        if title.strip().lower() == tab_label(registry, leaf, relative).strip().lower():
            return None
        parent_title = _static_title_of(registry, parent.view_model)
        if parent_title is not None and title.strip().lower() == parent_title.strip().lower():
            return None
        return title
    except Exception:  # noqa: BLE001
        return title


def mount_of(routes, route: str | None, wanted: str | None) -> str | None:
    """Where ``type_`` is mounted inside ``route``: the SHORTEST prefix of it the authored table
    answers with that very view model (``wanted``, its type name; a crud also answers its own sub-routes, which are not its
    mount) — ``/customers/7`` for the master on ``/customers/7/orders``. None when no prefix does
    (Java's ActionInstanceCreator.mountOf)."""
    if routes is None or route is None or not wanted:
        return None
    segments = [s for s in _normalize(route).split("/") if s]
    for n in range(1, len(segments) + 1):
        prefix = "/".join(segments[:n])
        try:
            match = routes.match(prefix)
        except Exception:  # noqa: BLE001
            match = None
        if match is not None and match.entry.view_model == wanted:
            return "/" + prefix
    return None


def entry_of(routes, route: str | None, wanted: str | None, type_: type | None = None):
    """The match a request for ``wanted`` at ``route`` answers to: the one the whole route names, when
    it is that page's (``path`` and ``path/:id`` may be the same page), else where it is mounted. A
    crud answers its own sub-routes too, and those are not its address."""
    from mateu_ui.uidl import Crud, Listing

    if routes is None:
        return None
    try:
        whole = routes.match(route) if route is not None else None
    except Exception:  # noqa: BLE001
        whole = None
    is_list = isinstance(type_, type) and issubclass(type_, (Crud, Listing))
    if whole is not None and not is_list and wanted and whole.entry.view_model == wanted:
        return whole
    mount = mount_of(routes, route, wanted)
    return routes.match(mount) if mount is not None else whole


def chain_params(routes=None, route: str | None = None) -> dict[str, Any]:
    """The path parameters of the request route's chain, outermost first (``customerId`` under
    ``/customers/7/orders/new``)."""
    if routes is None:
        routes = _tables.get()[0]
    route = request_route() if route is None else route
    out: dict[str, Any] = {}
    for _entry, path in chain_links(routes, route):
        try:
            match = routes.match(path)
        except Exception:  # noqa: BLE001
            match = None
        if match is not None:
            out.update(match.path_params)
    return out


def _declares_page(entry) -> bool:
    check = getattr(entry, "declares_page_display", None)
    return bool(check()) if callable(check) else False


def deepest_page_level(chain: list[tuple[Any, str]]) -> int:
    """The index of the deepest level of ``chain`` (below its root) declared ``display: page``, or
    0 when none is (Java's RouteChains.deepestPageLevel)."""
    for i in range(len(chain) - 1, 0, -1):
        if _declares_page(chain[i][0]):
            return i
    return 0


#: The reserved data key the ``route`` scope travels under (Java's RouteParamsData.KEY).
ROUTE_PARAMS_KEY = "_routeParams"


def route_params(routes=None, route: str | None = None) -> dict[str, Any]:
    """The ``route`` scope: the path parameters of EVERY level of ``route``'s chain (``${route.x}``),
    outermost first, a deeper value winning. Empty when the route has no authored chain (Java's
    RouteChains.routeParamsOf)."""
    return chain_params(routes, route)


#: The reserved data key the trail travels under (Java's RouteTrail.KEY).
TRAIL_KEY = "_trail"

#: The records a GeneralOverview gives the CURRENT level of its trail (Java's
#: ``RouteTrail.SIBLINGS_ATTRIBUTE``): ``(parameter, [(value, label), …])``, per request.
trail_siblings: ContextVar[tuple[str, list] | None] = ContextVar("mateu_trail_siblings", default=None)

_ROUTE_PLACEHOLDER = None


def trail_label(template: str | None, params: dict[str, Any]) -> str | None:
    """``template`` with its ``${route.x}`` placeholders filled from ``params``; None when there is
    no template, a placeholder reads another scope, or a route value is missing (Java's
    RouteTrail.labelOf)."""
    import re

    global _ROUTE_PLACEHOLDER
    if _ROUTE_PLACEHOLDER is None:
        _ROUTE_PLACEHOLDER = re.compile(r"\$\{\s*route\.([A-Za-z_$][A-Za-z0-9_$]*)\s*}")
    if not template or not template.strip():
        return None
    missing = False

    def fill(m):
        nonlocal missing
        value = params.get(m.group(1))
        if value is None:
            missing = True
            return ""
        return str(value)

    filled = _ROUTE_PLACEHOLDER.sub(fill, template)
    if missing:
        return None
    label = filled.strip()
    return None if not label or "${" in label else label


def segment_label(route: str) -> str | None:
    """A collection named by its last segment: ``sales-orders`` → Sales orders (Java's
    RouteTrail.segmentLabel)."""
    trimmed = _normalize(route)
    last = trimmed[trimmed.rfind("/") + 1:] if "/" in trimmed else trimmed
    if not last or last.startswith(":"):
        return None
    return humanize_constant(last.replace("-", " ").replace("_", " "))


def _level_kind_of(registry, entry) -> str:
    """The route's declared kind, else its view model's ``@level``, else inferred."""
    if entry.kind and str(entry.kind).strip():
        return entry.level_kind_or_inferred()
    if entry.view_model and registry is not None:
        try:
            cls = registry.authored_type(entry.view_model)
            value = getattr(cls, "__mateu_level__", None) if cls is not None else None
            if value in ("collection", "record"):
                return value
        except Exception:  # noqa: BLE001 - not a class we can read: inferred
            pass
    return entry.level_kind_or_inferred()


def _trail_title_of(registry, entry, definition_title) -> str | None:
    """The route's title, else its layout's title, else its view model's static title."""
    if entry.title and str(entry.title).strip():
        return entry.title
    if definition_title is not None:
        layout_title = definition_title(entry.definition)
        if layout_title is not None:
            return layout_title
    title = _static_title_of(registry, entry.view_model)
    if title is None and entry.view_model and registry is not None:
        # the port idiom: an app's title is its @app("…") (Java's @Title on the app class)
        try:
            cls = registry.authored_type(entry.view_model)
            app_title = getattr(cls, "__mateu_app__", None) if cls is not None else None
            title = app_title if isinstance(app_title, str) and app_title.strip() else None
        except Exception:  # noqa: BLE001
            title = None
    return title


def trail_of(routes, registry, route: str | None, definition_title=None) -> list[dict[str, Any]]:
    """The trail of ``route``: one ``{route, label, kind}`` per level of its chain (Java's
    RouteTrail.of) — a chain of two levels or more, answered exactly by its leaf, not under an
    ``@app(back_link=PARENT)`` ancestor; the mount root is no level. Empty otherwise."""
    if routes is None or route is None:
        return []
    chain = chain_links(routes, route)
    if len(chain) < 2:
        return []
    requested = "/" + _normalize(re.split(r"[?#]", route)[0])
    if requested != chain[-1][1]:
        return []
    from .page_breadcrumbs import inside_back_link_app

    if registry is not None and inside_back_link_app(routes, registry, route):
        return []
    trail: list[dict[str, Any]] = []
    params: dict[str, Any] = {}
    for entry, path in chain:
        try:
            match = routes.match(path)
        except Exception:  # noqa: BLE001
            match = None
        if match is not None:
            params.update(match.path_params)
        if not _normalize(entry.route):
            continue  # the mount root is the app, not a level
        kind = _level_kind_of(registry, entry)
        label = trail_label(_trail_title_of(registry, entry, definition_title), params)
        if label is None and kind == "collection":
            label = segment_label(entry.route)
        item: dict[str, Any] = {"route": path}
        if label is not None:
            item["label"] = label
        item["kind"] = kind
        trail.append(item)
    if len(trail) < 2:
        return []
    siblings = trail_siblings.get()
    if siblings is not None:
        from urllib.parse import quote

        parameter, options = siblings
        path = trail[-1]["route"]
        listed = [
            {
                "route": path + "?" + quote(parameter, safe="") + "=" + quote(str(value), safe=""),
                "label": str(label) if label is not None else str(value),
            }
            for value, label in options
            if value is not None
        ]
        if listed:
            trail[-1]["siblings"] = listed
    return trail


def with_route_params(increment, routes, route: str | None, registry=None, definition_title=None):
    """``increment`` with the route scope added under ``_routeParams`` — and the trail under
    ``_trail`` — to the data of each fragment that draws a view (Java's RouteParamsData.apply)."""
    fragments = getattr(increment, "fragments", None)
    if not fragments:
        return increment
    params = route_params(routes, route) if routes is not None else {}
    # the trail of the levels the user navigated travels next to it (Java's RouteTrail)
    trail = trail_of(routes, registry, route, definition_title)
    if not params and not trail:
        return increment
    changed = False
    out = []
    for fragment in fragments:
        if fragment is None or fragment.component is None or (
            fragment.data is not None and not isinstance(fragment.data, dict)
        ):
            out.append(fragment)
            continue
        data = dict(fragment.data or {})
        if params:
            data[ROUTE_PARAMS_KEY] = dict(params)
        if trail:
            data[TRAIL_KEY] = [dict(item) for item in trail]
        out.append(fragment.model_copy(update={"data": data}))
        changed = True
    return increment.model_copy(update={"fragments": out}) if changed else increment


def relative_row_route(template: str | None) -> str | None:
    """A listing's ``rowRoute`` as the clients should read it (Java's RouteChains.relativeRowRoute):
    a BARE template (``orders/${row.id}``) whose reading UNDER the request route is a declared route
    goes out as ``./orders/${row.id}``; one starting with ``/`` or ``.``, a whole URL, one starting
    with a placeholder and a bare one with no such level come back unchanged."""
    import re

    routes = _tables.get()[0]
    if not template or not template.strip() or routes is None:
        return template
    t = template.strip()
    if t.startswith(("/", ".", "${")) or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", t):
        return template
    try:
        current = _normalize(request_route())
        if not current or current == "_empty":
            return template
        sample = re.sub(r"\$\{[^}]*}", "x", re.split(r"[?#]", t, maxsplit=1)[0])
        candidate = current + "/" + sample.strip("/")
        return "./" + t if routes.match(_normalize(candidate)) is not None else template
    except Exception:  # noqa: BLE001 - no say
        return template


def route_scope() -> set[str]:
    """The names a listing's filters cannot change because the route fixes them: the path
    parameters of the request route's chain (Java's CrudlMapper.routeScope)."""
    from .subresources import route_scope_names

    names = set(chain_params()) if len(chain_links(_tables.get()[0], request_route())) > 1 else set()
    # a sub-resource island's parent fixes its scope too (Java's EmbeddedOrchestratorFieldBuilder.scopeOf)
    return names | route_scope_names(request_route())


def hides_listing_title() -> bool:
    """Whether the request is a sub-resource island whose listing draws no title of its own (the
    host draws it above the island)."""
    from .subresources import hides_title

    return hides_title(request_route())


def scope_values_for(cls, routes=None, route: str | None = None) -> dict[str, Any]:
    """The chain's path parameters ``cls`` has a field for (by its wire name, ``customerId`` →
    ``customer_id``) — what a new child record created under a master starts with (Java's
    RouteChains.scopeValuesFor). Empty when the route has no chain."""
    if routes is None:
        routes = _tables.get()[0]
    route = request_route() if route is None else route
    if cls is None or len(chain_links(routes, route)) < 2:
        return {}
    from .naming import camel_case
    from .reflection import view_fields

    params = chain_params(routes, route)
    out: dict[str, Any] = {}
    for f in view_fields(cls):
        wire = camel_case(f.name)
        if wire in params:
            out[f.name] = params[wire]
    return out


def pending_app_ancestor(routes, registry, route: str | None, consumed: str | None):
    """The ancestor of ``route`` that has to render it: the outermost link of its chain beyond
    ``consumed`` when that link is an ANCESTOR (not the route itself) backed by an app class — an
    app has a slot to render the rest into. ``(app type, its concrete path)`` or None (Java's
    RouteChains.pendingAppAncestor)."""
    chain = chain_links(routes, route)
    if len(chain) < 2 or registry is None:
        return None
    done = "" if consumed in (None, "_empty") else _normalize(consumed)
    pending = next(
        (
            (entry, path)
            for entry, path in chain
            if len(_normalize(path)) > len(done) and (not done or _normalize(path).startswith(done))
        ),
        None,
    )
    # a level declared `display: page` is its own page: no ancestor ABOVE it renders it in a slot
    page_level = deepest_page_level(chain)
    if pending is not None and page_level > 0 and chain.index(pending) < page_level:
        pending = chain[page_level]
    if pending is None or pending == chain[-1] or not pending[0].view_model:
        return None
    cls = registry.authored_type(pending[0].view_model)
    if cls is None or "__mateu_app__" not in cls.__dict__:
        return None
    return cls, pending[1]


#: The keys of the tabs holding the form being mapped, outermost first (Java's
#: ``TabPaths.ENCLOSING_TAB_KEYS``): a strip inside the Conditions tab has ``("conditions",)``.
_enclosing: ContextVar[tuple] = ContextVar("mateu_enclosing_tab_keys", default=())


def _segments(path: str | None) -> list[str]:
    clean = (path or "").split("?", 1)[0].split("#", 1)[0]
    return [s for s in clean.split("/") if s]


def selected_index(path: str | None, ancestors, keys) -> int:
    """The index of the strip's tab the path names — the key ending the LAST occurrence of
    ``ancestors + key`` among the path's segments — or -1 (Java's ``TabPaths.selectedIndex``,
    pinned by ``conformance/client/tab-paths.json``)."""
    segments = _segments(path)
    outer = [k for k in (ancestors or []) if k]
    for i in range(len(segments) - 1, -1, -1):
        index = next((j for j, k in enumerate(keys) if k and k == segments[i]), -1)
        if index >= 0 and i - len(outer) >= 0 and segments[i - len(outer):i] == outer:
            return index
    return -1


def enclosing_tab_keys() -> tuple:
    """The keys of the tabs holding the form being mapped, outermost first."""
    return _enclosing.get()


class within_tab:
    """Context manager: map a tab's content with its key added to the enclosing tab keys (a tab
    without a key adds none) — the strips inside it name it as their ancestor."""

    def __init__(self, key: str | None):
        self._key = key
        self._token = None

    def __enter__(self):
        if self._key and self._key.strip():
            self._token = _enclosing.set(_enclosing.get() + (self._key,))
        return self

    def __exit__(self, *exc):
        if self._token is not None:
            _enclosing.reset(self._token)
        return False


def routed_tab_key(keys: list[str | None]) -> str | None:
    """The tab key the request route names, or None: ``/vcn/7/gateways`` opens Gateways; in a
    strip held by the tab ``conditions``, ``/hotels/42/conditions/prices`` opens Prices (the keys
    are a suffix of the record level, outermost first — Java's ``FormLayoutBuilder.routedTabKey``
    + ``TabPaths``)."""
    route = request_route()
    if not route or not route.strip():
        return None
    index = selected_index(route, enclosing_tab_keys(), keys)
    return None if index < 0 else keys[index]
