"""THE place where the state a request brings is bound to a page object, and what a page says a list it
embeds is about.

``scope_seals`` binds a list to the page that drew it. The page itself is drawn from a request too: its
address (``/bookings/7``) and the state the browser holds, which used to win over the address — so a
request for ``/bookings/7`` naming another booking in its state drew the page, and sealed its lists, for
that other booking, while whoever checked the address had seen 7. For the fields of a page that say what
a list it embeds is about (:func:`feeding`), and only for those, a value is taken from the first of:

- the page's own seal (``_pageSeal``, in the state the server answered): what the server itself set, for
  this caller; over the address only when the page was drawn at this address;
- the address: the path parameters of the route (its query string, for a field the user cannot edit);
- a field the user can edit: the request — it is what the user typed;
- a field the user cannot edit (``ReadOnly()``, ``Hidden()``): what the page itself says. When it says
  nothing and the request claims a value, the request is refused: a list with no parent may list all.

No kind of page can forget it, for it is not theirs to remember:

- the rule is applied by the binder itself (:func:`bind`, behind ``bind_state``), whoever calls it: a
  plain view, a wizard, a master-detail, an editable view, a crud's record, a list's own fields
  (:func:`bind_list`);
- a list is sealed only for a page object that came through here (:func:`vouched`): bound by
  :func:`bind`, loaded by the application's store (:func:`from_server`), or built by a page whose address
  agrees with it (:func:`built`). A page built any other way draws its lists without a seal, and they answer 403.
"""

from __future__ import annotations

import logging
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any

from . import nested_forms, scope_seals, subresources
from .naming import camel_case
from .reflection import view_fields
from .registry import normalize, type_name

#: The state key a page's seal travels under.
PAGE_SEAL = "_pageSeal"

_log = logging.getLogger("mateu.security")

_cache: dict[type, dict[str, bool]] = {}


class Request:
    """What the binder knows of the request in flight, and the page objects it vouches for."""

    def __init__(self, mapper, rq, address: dict[str, Any], query: dict[str, Any]):
        self.mapper = mapper
        self.route = rq.route
        self.sent = dict(rq.component_state or {})
        self.loading = not rq.action_id
        self.address = address
        self.query = query
        #: page objects bound here, or made by the server
        self.known: list[Any] = []
        #: the pages bound from this request's state (not records), and the values their seal gave them
        self.pages: list[tuple[Any, dict[str, Any]]] = []


_request: ContextVar[Request | None] = ContextVar("mateu_page_binding", default=None)


@contextmanager
def request(mapper, rq, address: dict[str, Any], query: dict[str, Any]):
    """The request whose state is bound from here on."""
    token = _request.set(Request(mapper, rq, address, query))
    try:
        yield
    finally:
        _request.reset(token)


def from_server(made: Any) -> Any:
    """``made``, which the application's store loaded: the lists it embeds may be sealed for what it says.
    Never for an object filled from the request, nor for one a page built (:func:`built`)."""
    current = _request.get()
    if current is not None and made is not None:
        current.known.append(made)
    return made


def built(view: Any) -> Any:
    """``view``, which a page built in its own code (an ``EmbeddedView``, what an action returned): no declaration says which field
    of the page it is about, so it is vouched for only when every field of the page its address names
    says what the address does (or what the server itself changed it to)."""
    from mateu_ui.uidl.components import Component

    current = _request.get()
    if current is None or view is None or isinstance(view, Component):
        return view  # a component is no page: what it embeds is checked where it is drawn
    if any(view is page for page, _sealed in current.pages):
        return view
    for page, sealed in current.pages:
        for f in view_fields(type(page)):
            wire = camel_case(f.name)
            if wire not in current.address:
                continue
            value = getattr(page, f.name, None)
            if (
                value in _NOTHING
                or str(value) == str(current.address[wire])
                or (wire in sealed and str(value) == str(sealed[wire]))
                or str(value) != str(current.sent.get(wire))
            ):
                continue
            _log.warning(
                "Not sealing what %s embeds: its %s is not the one its address names", type_name(type(page)), wire
            )
            return view
    return from_server(view)


def vouched(host: Any) -> bool:
    """Whether what ``host`` says may be sealed: it, or the page object that holds it, came through here.
    Outside a request there is nobody to distrust."""
    current = _request.get()
    return current is None or any(_holds(root, host, set()) for root in current.known)


def _holds(root: Any, wanted: Any, seen: set[int]) -> bool:
    if root is wanted:
        return True
    if id(root) in seen or isinstance(root, (str, int, float, bool, bytes, dict, list, tuple, set, type)):
        return False
    seen.add(id(root))
    try:
        fields = view_fields(type(root))
    except Exception:  # noqa: BLE001 - no view: it holds none
        return False
    return any(
        _holds(value, wanted, seen)
        for f in fields
        if (value := getattr(root, f.name, None)) is not None
    )


def bind(raw, instance: Any, state: dict[str, Any] | None, *, record: bool = False, fixed: dict[str, Any] | None = None) -> None:
    """Binds the request's ``state`` to ``instance`` with ``raw(instance, state)``: the ONE way in.
    ``record``: a crud's record, a row, a form's object — not the page at the address, whose parameters
    are not its own; what the user cannot edit keeps what the object holds. ``fixed``: what the seal of
    the page it is embedded in says (``scope_seals``)."""
    current = _request.get()
    if current is None:
        raw(instance, state or {})
        return
    page = Page(current, type(instance), state, record=record, fixed=fixed)
    raw(instance, page.state)
    if not record:
        page.check(instance)
        current.pages.append((instance, page.sealed))
    current.known.append(instance)


def bind_list(instance: Any, state: dict[str, Any] | None, fixed: dict[str, Any] | None) -> None:
    """A crud's or a listing's OWN fields: what the page it is embedded in sealed (``fixed``), else what
    the address names, else (a field that is no page's context) the state its page sent."""
    current = _request.get()
    address = current.address if current is not None else {}
    for wire, name in subresources.own_fields(type(instance)).items():
        if wire in (fixed or {}):
            continue
        value = address[wire] if wire in address else (state or {}).get(wire)
        if value is not None and getattr(instance, name, None) is None:
            setattr(instance, name, value)


def _builds_its_tree(cls: type) -> bool:
    """Whether a page's code builds what it shows: the list it embeds may be about any of its fields."""
    from mateu_ui.uidl import CollectionDetail, ComponentTreeSupplier

    return issubclass(cls, (ComponentTreeSupplier, CollectionDetail))


def feeding(cls: type) -> dict[str, bool]:
    """The wire names of ``cls``'s fields that say what a list it embeds is about → whether the user
    cannot edit them. Empty for a page that embeds none."""
    known = _cache.get(cls)
    if known is not None:
        return known
    try:
        fields = view_fields(cls)
    except Exception:  # noqa: BLE001 - a type that is no view
        return {}
    named: set[str] = set()
    for f in fields:
        marker = subresources.marker_of(f)
        if marker is None and not subresources.is_orchestrator(f.type):
            continue
        named |= scope_seals.simple_own_fields(f.type)
        for binding in (marker.context if marker is not None else None) or ():
            target, _, source = binding.partition("=")
            named.add(camel_case((source or target).strip()))
    if _own_page(cls):
        # what an editable view or a master-detail is about are its own fields
        named |= set(subresources.own_fields(cls))
    out = {
        camel_case(f.name): _locked(cls, f)
        for f in fields
        if camel_case(f.name) in named and not subresources.is_orchestrator(f.type)
    }
    if len(_cache) > 4096:
        _cache.clear()
    _cache[cls] = out
    return out


def _own_page(cls: type) -> bool:
    from mateu_ui.uidl import EditableView, MasterDetailView

    return issubclass(cls, MasterDetailView) or (issubclass(cls, EditableView) and scope_seals.scoped(cls))


def _locked(cls: type, f) -> bool:
    from mateu_ui.uidl import Hidden, ReadOnly

    hidden = f.marker(Hidden)
    return (
        f.has(ReadOnly)
        or bool(getattr(cls, "__mateu_read_only__", False))
        or (hidden is not None and not getattr(hidden, "value", None))
    )


def _levels(cls: type, state: dict[str, Any], prefix: str = "", within: tuple[type, ...] = ()):
    """``cls`` and the sections it nests that embed a list, each with its key prefix and its state."""
    if feeding(cls):
        yield cls, prefix, state
    try:
        fields = view_fields(cls)
    except Exception:  # noqa: BLE001
        return
    for f in fields:
        if nested_forms.is_nested_form_field(f) and f.type is not cls and f.type not in within:
            key = camel_case(f.name)
            yield from _levels(f.type, nested_forms.nested_state_of(state, key) or {}, f"{prefix}{key}-", (*within, cls))


class Page:
    """One page object: the state it may be bound from, and what is still to check once it is."""

    def __init__(self, current: Request, cls: type, state: dict[str, Any] | None, *, record: bool, fixed: dict[str, Any] | None):
        self._cls = cls
        self._claims: list[tuple[str, Any]] = []
        self.state = dict(state or {})
        self.sealed: dict[str, Any] = {}
        address = {} if record else current.address
        levels = list(_levels(cls, self.state))
        if not levels and not _builds_its_tree(cls):
            return
        here = False
        if not record:
            self.sealed, here = _open(current.mapper, cls, self.state, current.route)
        if _builds_its_tree(cls) and not record:
            # its code may build the list from any of its fields. On a load the address says them; an
            # action keeps what the user typed, and `built` checks it before sealing anything
            for f in view_fields(cls):
                wire = camel_case(f.name)
                if wire in address and current.loading and not (here and wire in self.sealed):
                    self._put("", wire, address[wire])
        for level, prefix, own in levels:
            for wire, locked in feeding(level).items():
                key = prefix + wire
                if not prefix and wire in (fixed or {}):
                    continue
                if key in self.sealed and (here or prefix or wire not in address):
                    self._put(prefix, wire, self.sealed[key])
                elif not prefix and wire in address:
                    self._put(prefix, wire, address[wire])
                elif locked and not prefix and not record and current.query.get(wire) not in _NOTHING:
                    self._put(prefix, wire, current.query[wire])
                elif locked:
                    if own.get(wire) not in _NOTHING:
                        self._claims.append((key, own[wire]))
                    self._put(prefix, wire, None)

    def _put(self, prefix: str, wire: str, value: Any) -> None:
        path = [p for p in prefix.split("-") if p]
        level = self.state
        for i, step in enumerate(path):
            level.pop("-".join([*path[i:], wire]), None)
            nested = level.get(step)
            if not isinstance(nested, dict):
                if value is None:
                    return
                nested = {}
            level[step] = nested = dict(nested)
            level = nested
        level.pop(wire, None)
        if value is not None:
            level[wire] = value

    def check(self, instance) -> None:
        """Refuses the request when it claims a value the page itself does not say."""
        from .action_guard import deny

        for key, claimed in self._claims:
            value = instance
            for step in key.split("-"):
                value = next(
                    (getattr(value, f.name, None) for f in view_fields(type(value)) if camel_case(f.name) == step), None
                ) if value is not None else None
            if value in _NOTHING:
                deny(f"{type_name(self._cls)}: the request says '{key[:60]}', which only the page can")


_NOTHING = (None, "", 0)


def _open(mapper, cls: type, state: dict[str, Any], route: str | None) -> tuple[dict[str, Any], bool]:
    token = state.get(PAGE_SEAL)
    if not isinstance(token, str) or not token:
        return {}, False
    seal = scope_seals._uploads(mapper).open_seal(token, _identity(mapper))
    if seal is None or seal.island_type != type_name(cls) or not seal.origin.startswith(scope_seals.PAGE_ORIGIN):
        return {}, False
    return dict(seal.scope), seal.origin == scope_seals.PAGE_ORIGIN + _path(route)


def _path(route: str | None) -> str:
    return normalize((route or "").split("?", 1)[0])


def _identity(mapper):
    return mapper.identity_provider() if getattr(mapper, "identity_provider", None) else None


def seal_of(mapper, cls: type, initial: dict[str, Any], address: dict[str, Any], route: str | None) -> str | None:
    """The seal of a page's own values, from the state it is answered with: those its address does not
    say. None when there is nothing to say."""
    scope: dict[str, Any] = {}
    for level, prefix, own in _levels(cls, initial):
        for wire, locked in feeding(level).items():
            value = own.get(wire)
            if value in _NOTHING or isinstance(value, (dict, list)):
                continue
            if not prefix and wire in address:
                if str(address[wire]) == str(value):
                    continue
            elif not locked:
                continue
            scope[prefix + wire] = value
    current = _request.get()
    if current is not None and _builds_its_tree(cls):
        # what the server changed of what the address names (the id a new record was given)
        kept = next((sealed for page, sealed in current.pages if type(page) is cls), {})
        for wire, named in address.items():
            value = initial.get(wire)
            if value in _NOTHING or isinstance(value, (dict, list)) or str(value) == str(named):
                continue
            if str(value) != str(current.sent.get(wire)) or str(kept.get(wire)) == str(value):
                scope[wire] = value
    if not scope:
        return None
    return scope_seals._uploads(mapper).issue_seal(
        type_name(cls), scope_seals.PAGE_ORIGIN + _path(route), scope, _identity(mapper)
    )


def stored(cls: type, record, original) -> None:
    """``record`` (rebuilt from a page's state) with what the STORED one says its lists are about."""
    if original is None:
        return
    names = {camel_case(f.name): f.name for f in view_fields(cls)}
    for wire in feeding(cls):
        name = names.get(wire)
        if name is not None:
            setattr(record, name, getattr(original, name, None))
