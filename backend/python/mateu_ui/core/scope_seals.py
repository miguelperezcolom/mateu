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

Which fields are context ("context names"): for a ``Subresource()``, the list's own fields it could
fill — named like a field of the host page, like a path parameter of the route table, or bound by its
``context=``; for a list a page HOLDS in a field, every simple field of its own, for the page may seed
any. They are read from the declarations (the registered classes and every type they lead to: nested
sections, the records and forms of their cruds) AND from what the pages of this process sealed: a page
the declarations do not lead to is known from the moment it is drawn. With a seal, what it carries is
enforced whatever is known.

What the route itself names (a crud under ``customers/:customerId/orders``) is the URL: the
application checks it like any URL.
"""

from __future__ import annotations

from enum import Enum
from typing import Any, get_args
from urllib.parse import parse_qs

from . import islands, routed_tabs, subresources, yaml_access
from .action_guard import MateuForbiddenException
from .naming import camel_case
from .reflection import view_fields
from .registry import normalize, type_name
from .uploads import HIDDEN

#: The route marker (and state key) the seal travels under.
SEAL_MARKER = "_seal"
SUBRESOURCE_PREFIX = "_subresource/"
#: The origin of a PAGE's own seal (``page_scope``): it opens no list.
PAGE_ORIGIN = "_page:"

_names_cache: dict[tuple[int, type], frozenset[str]] = {}

#: The context names the pages this process drew showed, whatever the declarations say.
_drawn: dict[type, set[str]] = {}


def origin_of(host_type: type, field_name: str) -> str:
    """Where a page embeds a list: ``BookingPage.guests`` (its ``_subresource`` route's names)."""
    return f"{host_type.__name__}.{camel_case(field_name)}"


def scoped(cls: Any) -> bool:
    """Whether ``cls`` is an island whose own fields say what it is about: a crud, a listing, an
    editable view. Not a master-detail (its fields are what it shows) nor a view that edits ITSELF
    (its fields are what the user types)."""
    if not isinstance(cls, type):
        return False
    from mateu_ui.uidl import Crud, EditableView, Listing

    if issubclass(cls, (Crud, Listing)):
        return True
    return issubclass(cls, EditableView) and not any(
        isinstance(model, type) and issubclass(cls, model) for model in _type_arguments(cls)
    )


def _type_arguments(cls: type) -> list[Any]:
    """What ``cls`` gives its generic bases: the record of a crud, the models of an editable view."""
    return [
        argument
        for klass in cls.__mro__
        for base in getattr(klass, "__orig_bases__", ())
        for argument in get_args(base)
    ]


def simple_own_fields(cls: type) -> set[str]:
    """The wire names of the own fields a page can seed (``islands.seed_state``'s rule, read from the
    declarations: a field whose type says it holds an object is no context)."""
    if not scoped(cls):
        return set()
    names = set()
    own = subresources.own_fields(cls)
    types = {camel_case(f.name): f.type for f in view_fields(cls)}
    for wire in own:
        t = types.get(wire)
        if not isinstance(t, type) or issubclass(t, (str, int, float, bool, Enum)):
            names.add(wire)
    return names


def _seedable(cls: type) -> set[str]:
    """What a page that HOLDS ``cls`` makes context of it: any field it can seed. Not for an editable
    view: on a page of its own its fields are that page's context (``/profile`` opened for a stay), which
    its state carries; inside a page the seal says them all the same."""
    from mateu_ui.uidl import EditableView

    return set() if issubclass(cls, EditableView) else simple_own_fields(cls)


#: What a seal says of a list with no parent, and why (``page_scope.no_parent``).
UNBORN = "_unborn"


def issue(
    mapper, island_type: type, origin: str, scope: dict[str, Any], subresource: bool = True, host: Any = None,
    hidden: set[str] | None = None,
) -> str | None:
    """``subresource``: the page gives the list its context; else the page holds it, and may have
    seeded any of its fields. None, and the list answers 403, when ``host`` did not come through
    ``page_scope``: whatever filled it may have been the request."""
    drawn = _drawn.setdefault(island_type, set())
    own = simple_own_fields(island_type)
    drawn.update(own & scope.keys() if subresource else _seedable(island_type))
    from . import page_scope

    if host is not None and not page_scope.vouched(host):
        return None
    from mateu_ui.uidl import EditableView

    # a list: an editable view saved with its host is saved with a new one too
    is_list = not issubclass(island_type, EditableView)
    if host is not None and is_list and own and (why := page_scope.no_parent(host, island_type, scope)):
        scope = {**scope, UNBORN: why}
    identity = mapper.identity_provider() if getattr(mapper, "identity_provider", None) else None
    return _uploads(mapper).issue_seal(
        type_name(island_type), origin, scope, identity, unreadable=mapper.unreadable(island_type) | (hidden or set()),
    )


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
    """The page types a list could be embedded in: the registered classes, the route table's, and
    every type they lead to — what their fields nest, the records and forms of their cruds, what
    their methods say they return."""
    seen: dict[type, None] = {}
    pending: list[Any] = []
    if registry is not None:
        pending += [*registry.registered_types, *(getattr(registry, "classes", None) or ())]
    if routes is not None and registry is not None:
        for entry in routes.authored().routes:
            pending.append(registry.authored_type(entry.view_model))
    while pending:
        t = pending.pop()
        if not isinstance(t, type):
            pending += get_args(t)
            continue
        if t in seen or (t.__module__ or "").split(".")[0] in ("mateu_ui", "builtins", "typing", "enum", "datetime", "decimal"):
            continue
        seen[t] = None
        pending += _type_arguments(t)
        for klass in t.__mro__:
            for member in vars(klass).values():
                returned = (getattr(member, "__annotations__", None) or {}).get("return") if callable(member) else None
                if returned is not None and not isinstance(returned, str):
                    pending.append(returned)
        try:
            fields = view_fields(t)
        except Exception:  # noqa: BLE001 - a type that is no view: nothing nested
            continue
        pending += [f.type for f in fields]
    return list(seen)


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
    """The wire names of ``cls``'s fields a page that embeds it could fix."""
    return _declared_names(cls) | frozenset(_drawn.get(cls, ()))


def _declared_names(cls: type) -> frozenset[str]:
    routes, registry = routed_tabs._tables.get()
    key = (id(registry), cls)
    known = _names_cache.get(key)
    if known is not None:
        return known
    own = subresources.own_fields(cls)
    params = _route_params(routes)
    names: set[str] = set()
    for host in _hosts(registry, routes):
        try:
            fields = view_fields(host)
        except Exception:  # noqa: BLE001 - a type that is no view
            continue
        for f in fields:
            marker = subresources.marker_of(f)
            if not (isinstance(f.type, type) and issubclass(cls, f.type)) or f.type is object:
                continue
            if marker is None:
                # a page that HOLDS the list seeds its fields: any of them
                if not (f.type.__module__ or "").startswith("mateu_ui"):
                    names.update(_seedable(cls))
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


def _tokens_of(rq) -> list[str]:
    """The seals a request carries: its state's, its route's, its host's route's."""
    state = (rq.component_state or {}).get(SEAL_MARKER)
    tokens = [state if isinstance(state, str) else None]
    tokens += [_query_value(route, SEAL_MARKER) for route in (rq.route, routed_tabs.request_route())]
    return [t for t in tokens if t]


def token_of(rq) -> str | None:
    """The seal a request carries, or None."""
    return next(iter(_tokens_of(rq)), None)


def _subresource_origin(rq) -> str | None:
    """``BookingPage.guests`` when the request addresses ``/_subresource/BookingPage/guests…``."""
    for route in (rq.route, routed_tabs.request_route()):
        path = normalize(route)
        if path.startswith(SUBRESOURCE_PREFIX):
            parts = path.split("/")
            if len(parts) >= 3:
                return f"{parts[1]}.{parts[2]}"
    return None


def no_parent(mapper, cls: type, rq) -> str | None:
    """Why the list has no parent, when the page that embeds it sealed that it has none."""
    identity = mapper.identity_provider() if getattr(mapper, "identity_provider", None) else None
    for token in _tokens_of(rq):
        seal = _uploads(mapper).open_seal(token, identity)
        if seal is not None and seal.island_type == type_name(cls) and not seal.origin.startswith(PAGE_ORIGIN):
            return seal.scope.get(UNBORN)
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


def fixed_scope(mapper, cls: type, rq, embedded: bool = False) -> dict[str, Any] | None:
    """The values ``cls``'s context fields take for this request (wire name → value, None = left
    unset), or None when nothing of ``cls`` is context (nothing to enforce). Raises
    :class:`MateuForbiddenException` when the request may not reach the list as it asks to.
    ``embedded``: it is an island whatever its markers say (one saved with its host)."""
    names = context_names(cls)
    own = simple_own_fields(cls)
    tokens = _tokens_of(rq)
    embedded = embedded or _is_island(rq)
    if not names and not (own and (tokens or embedded)):
        return None
    identity = mapper.identity_provider() if getattr(mapper, "identity_provider", None) else None
    origin = _subresource_origin(rq)
    for token in tokens:
        seal = _uploads(mapper).open_seal(token, identity)
        if seal is None or seal.island_type != type_name(cls) or (origin is not None and seal.origin != origin):
            continue
        if seal.origin.startswith(PAGE_ORIGIN):
            continue
        if seal.scope.get(UNBORN) and rq.action_id not in (None, ""):
            # its parent is not stored yet: whoever answers must have answered before asking the store
            raise MateuForbiddenException(f"Forbidden: {type_name(cls)}: its parent is not stored yet")
        # the page took these from something the caller may not read: nothing that is drawn says them
        yaml_access.hide(cls, seal.scope.get(HIDDEN))
        # whatever is known of the pages that embed it: what the seal says is fixed, is
        return {n: seal.scope.get(n) for n in names | (own & seal.scope.keys())}
    if not names and not embedded:
        return None  # nothing any page fixes: a seal of another view has nothing to say
    if embedded or not _has_own_route(cls):
        raise MateuForbiddenException(
            f"Forbidden: {type_name(cls)} "
            + ("with a seal that is not its own" if tokens else "without the seal of its page")
        )
    # on a page of its own: what the route itself names (``customers/:customerId/orders``), else nothing
    from . import page_scope

    given = {**page_scope.address(), **routed_tabs.chain_params()}
    return {n: given.get(n) for n in names}


def trusted_state(state: dict[str, Any] | None, fixed: dict[str, Any] | None) -> dict[str, Any]:
    """``state`` as the list may be hydrated from it: its context fields take what ``fixed`` says,
    never what the request does — so nothing it runs once bound (``on_hydrated``) sees another
    parent."""
    kept = {k: v for k, v in (state or {}).items() if k not in (fixed or {})}
    return {**kept, **sealed(fixed)}


def apply(instance, fixed: dict[str, Any], keep: dict[str, Any] | None = None) -> None:
    """Sets the context fields to ``fixed``; an unsealed None leaves what the route set (``keep``)."""
    own = subresources.own_fields(type(instance))
    for wire, value in fixed.items():
        name = own.get(wire)
        if name is None or (value is None and keep and name in keep):
            continue
        setattr(instance, name, value)


def readable(mapper, cls: type, scope: dict[str, Any]) -> dict[str, Any]:
    """``scope`` as the list's own pages may carry it: without what their reader may not see, which
    stays in the seal (a field of the list, or one its page took from a field of its own)."""
    hidden = mapper.unreadable(cls)
    return {k: v for k, v in scope.items() if k not in hidden}


def sealed(fixed: dict[str, Any] | None) -> dict[str, Any]:
    """The values a seal fixed (what the list's own pages carry), without the unset ones."""
    return {k: v for k, v in (fixed or {}).items() if v is not None}
