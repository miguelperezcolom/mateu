"""What a page fixes for a list it embeds is SEALED by the server, never taken from the browser.

A ``Subresource()`` list is given its parent as context (``{bookingId: 7}``): the list's store
reads it to know whose rows it lists, and whose a new row is. The list is a separate island and
the browser sends that context back with each of its requests, so a request could name another
parent. Now the page seals the context when it draws the list (``_seal``, in the island's route
and its initial data: an HMAC with the upload tickets' secret over the list's type, where the page
embeds it, the values and the caller, valid for a working day), and every request of the list is
checked against it before the list is built:

- a valid seal: the context fields take the sealed values, whatever the request says;
- a missing, tampered, expired or foreign seal on a request of the island: refused (403), and the
  list's store is never called;
- the list on a page of its own (its menu route): its context fields are NOT taken from the
  request; a list with no route of its own is reachable only through a sealed island.

Which fields are context ("context names") is read from the declarations: the list's own fields
that a ``Subresource()`` of it could fill — named like a field of the host page, like a path
parameter of the route table, or bound by its ``context=``. What the route itself names (a crud
under ``customers/:customerId/orders``) is the URL: the application checks it like any URL.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import parse_qs

from . import islands, routed_tabs, subresources
from .action_guard import MateuForbiddenException
from .naming import camel_case
from .reflection import view_fields
from .registry import normalize, type_name

#: The route marker (and state key) the seal travels under.
SEAL_MARKER = "_seal"
SUBRESOURCE_PREFIX = "_subresource/"

_names_cache: dict[tuple[int, type], frozenset[str]] = {}


def origin_of(host_type: type, field_name: str) -> str:
    """Where a page embeds a list: ``BookingPage.guests`` (its ``_subresource`` route's names)."""
    return f"{host_type.__name__}.{camel_case(field_name)}"


def issue(mapper, island_type: type, origin: str, scope: dict[str, Any]) -> str:
    identity = mapper.identity_provider() if getattr(mapper, "identity_provider", None) else None
    return _uploads(mapper).issue_seal(type_name(island_type), origin, scope, identity)


def scope_of_initial(initial: dict[str, Any]) -> dict[str, Any]:
    """What an island's page fixes: the state it starts with, but its own markers."""
    return {k: v for k, v in initial.items() if not k.startswith("_") and v is not None}


def _uploads(mapper):
    uploads = getattr(mapper, "uploads", None)
    if uploads is None:
        from .uploads import Uploads

        uploads = mapper.uploads = Uploads()
    return uploads


def _hosts(registry, routes) -> list[type]:
    """The page types a list could be embedded in: the registered ones, the route table's, and the
    types their fields nest."""
    seen: list[type] = []
    pending: list[type] = list(registry.registered_types) if registry is not None else []
    if routes is not None and registry is not None:
        for entry in routes.authored().routes:
            t = registry.authored_type(entry.view_model)
            if isinstance(t, type):
                pending.append(t)
    while pending:
        t = pending.pop()
        if t in seen or not isinstance(t, type) or (t.__module__ or "").startswith(("mateu_ui", "builtins", "typing")):
            continue
        seen.append(t)
        try:
            fields = view_fields(t)
        except Exception:  # noqa: BLE001 - a type that is no view: nothing nested
            continue
        for f in fields:
            if isinstance(f.type, type):
                pending.append(f.type)
    return seen


def _route_params(routes) -> set[str]:
    names: set[str] = set()
    if routes is None:
        return names

    def walk(entries):
        for e in entries or ():
            names.update(seg[1:] for seg in (e.route or "").split("/") if seg.startswith(":"))
            walk(getattr(e, "children", None))

    walk(routes.authored().routes)
    return names


def context_names(cls: type) -> frozenset[str]:
    """The wire names of ``cls``'s fields a ``Subresource()`` of it could fill as context."""
    routes, registry = routed_tabs._tables.get()
    key = (id(registry), cls)
    known = _names_cache.get(key)
    if known is not None:
        return known
    own = subresources.own_fields(cls)
    params = _route_params(routes)
    names: set[str] = set()
    for host in _hosts(registry, routes):
        for f in view_fields(host):
            marker = subresources.marker_of(f)
            if marker is None or not (isinstance(f.type, type) and issubclass(cls, f.type)):
                continue
            candidates = set(params) | {camel_case(h.name) for h in view_fields(host) if h.name != f.name}
            for binding in marker.context or ():
                candidates.add(binding.partition("=")[0].strip())
            names.update(own.keys() & candidates)
    known = frozenset(names)
    if len(_names_cache) > 4096:
        _names_cache.clear()
    _names_cache[key] = known
    return known


def _query_value(route: str | None, key: str) -> str | None:
    if not route or "?" not in route:
        return None
    values = parse_qs(route.partition("?")[2], keep_blank_values=True).get(key)
    return values[0] if values else None


def token_of(rq) -> str | None:
    """The seal a request carries: in its route, its host's route, or its state."""
    for route in (rq.route, routed_tabs.request_route()):
        value = _query_value(route, SEAL_MARKER)
        if value:
            return value
    value = (rq.component_state or {}).get(SEAL_MARKER)
    return value if isinstance(value, str) and value else None


def _subresource_origin(rq) -> str | None:
    """``BookingPage.guests`` when the request addresses ``/_subresource/BookingPage/guests…``."""
    for route in (rq.route, routed_tabs.request_route()):
        path = normalize(route)
        if path.startswith(SUBRESOURCE_PREFIX):
            parts = path.split("/")
            if len(parts) >= 3:
                return f"{parts[1]}.{parts[2]}"
    return None


def _is_island(rq) -> bool:
    return (
        islands.EMBEDDED_MARKER in islands.island_flags()
        or islands.EMBEDDED_MARKER in islands.markers_of_state(rq.component_state)
        or _subresource_origin(rq) is not None
        or subresources.EMBEDDED_MARKER in (routed_tabs.request_route() or "")
    )


def _has_own_route(cls: type) -> bool:
    if getattr(cls, "__mateu_ui__", None) is not None:
        return True
    routes, _registry = routed_tabs._tables.get()
    if routes is None:
        return False
    wanted = type_name(cls)

    def walk(entries) -> bool:
        return any(e.view_model == wanted or walk(getattr(e, "children", None)) for e in entries or ())

    return walk(routes.authored().routes)


def fixed_scope(mapper, cls: type, rq) -> dict[str, Any] | None:
    """The values ``cls``'s context fields take for this request (wire name → value, None = left
    unset), or None when nothing of ``cls`` is context (nothing to enforce). Raises
    :class:`MateuForbiddenException` when the request may not reach the list as it asks to."""
    names = context_names(cls)
    if not names:
        return None
    token = token_of(rq)
    if token is not None:
        identity = mapper.identity_provider() if getattr(mapper, "identity_provider", None) else None
        seal = _uploads(mapper).open_seal(token, identity)
        origin = _subresource_origin(rq)
        if seal is None or seal.island_type != type_name(cls) or (origin is not None and seal.origin != origin):
            raise MateuForbiddenException(f"Forbidden: {type_name(cls)} with a seal that is not its own")
        return {n: seal.scope.get(n) for n in names}
    if _is_island(rq) or not _has_own_route(cls):
        raise MateuForbiddenException(f"Forbidden: {type_name(cls)} without the seal of its page")
    return {n: None for n in names}


def apply(instance, fixed: dict[str, Any], keep: dict[str, Any] | None = None) -> None:
    """Sets the context fields to ``fixed``; an unsealed None leaves what the route set (``keep``)."""
    own = subresources.own_fields(type(instance))
    for wire, value in fixed.items():
        name = own.get(wire)
        if name is None or (value is None and keep and name in keep):
            continue
        setattr(instance, name, value)


def sealed(fixed: dict[str, Any] | None) -> dict[str, Any]:
    """The values a seal fixed (what the list's own pages carry), without the unset ones."""
    return {k: v for k, v in (fixed or {}).items() if v is not None}
