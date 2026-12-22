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
  :func:`bind`, loaded by the application's store (:func:`from_server`), or built by the page
  (:func:`built`). A page made any other way draws its lists without a seal, and they answer 403;
- and only while the page AGREES (:class:`Bound`): the page's own code may make a list about any of its
  fields, whatever its name, so nothing the user cannot edit and nothing the address names may hold a
  value of the request that neither the address, nor the page's seal, nor the page itself says.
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
        #: the pages bound from this request's state (not records)
        self.pages: list[Bound] = []

    @classmethod
    def alone(cls, other: Request) -> Request:
        """The same address, with nothing said by the request."""
        made = object.__new__(cls)
        made.mapper, made.route, made.address, made.query = other.mapper, other.route, other.address, other.query
        made.sent, made.loading, made.known, made.pages = {}, True, [], []
        return made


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
    """``view``, which a page built in its own code (an ``EmbeddedView``, what an action returned): vouched
    for as its page is."""
    from mateu_ui.uidl.components import Component

    # a component is no page: what it embeds is checked where it is drawn
    return view if isinstance(view, Component) else from_server(view)


def vouched(host: Any) -> bool:
    """Whether what ``host`` says may be sealed: it, or the page object that holds it, came through here, and
    the pages of this request agree. Outside a request there is nobody to distrust."""
    current = _request.get()
    if current is None:
        return True
    if not any(_holds(root, host, set()) for root in current.known):
        _log.warning("Not sealing what %s embeds: it was not bound by page_scope", type_name(type(host)))
        return False
    for page in current.pages:
        doubt = page.disagrees(current)
        if doubt is not None:
            _log.warning("Not sealing what %s embeds: only the request says its '%s'", type_name(type(host)), doubt[:60])
            return False
    return True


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


def bind(
    values, hooks, instance: Any, state: dict[str, Any] | None, *, record: bool = False, fixed: dict[str, Any] | None = None
) -> None:
    """Binds the request's ``state`` to ``instance``: the ONE way in. ``values(instance, state)`` writes it,
    ``hooks(instance)`` runs the page's own code on it. ``record``: a crud's record, a row, a form's object
    — not the page at the address, whose parameters are not its own; what the user cannot edit keeps what the
    object holds. ``fixed``: what the seal of the page it is embedded in says (``scope_seals``)."""
    current = _request.get()
    if current is None:
        values(instance, state or {})
        hooks(instance)
        return
    page = Page(current, type(instance), state, record=record, fixed=fixed)
    values(instance, page.state)
    if not record:
        # as bound: what the page's code does with it from here on is its own
        current.pages.append(Bound(instance, page, values, hooks))
    current.known.append(instance)
    hooks(instance)
    if not record:
        page.check(instance)


class Bound:
    """A page bound from the request, and what of it only the request says."""

    def __init__(self, page: Any, rule: Page, values, hooks):
        self.page = page
        self.sealed = rule.sealed
        self.held = {key: _at(page, key) for key in rule.keys}
        self._loose = {key: named for key, named in rule.loose.items() if self.held.get(key) not in _NOTHING}
        self._values, self._hooks = values, hooks
        self._doubt: str | None | bool = False

    def disagrees(self, current: Request) -> str | None:
        """The first of its fields only the request says, or None."""
        if self._doubt is False:
            self._doubt = self._find(current)
        return self._doubt  # type: ignore[return-value]

    def _find(self, current: Request) -> str | None:
        fresh: Any = None
        for key, named in self._loose.items():
            value = self.held[key]
            if named is not None and _same(value, named):
                continue
            if key in self.sealed and _same(value, self.sealed[key]):
                continue
            if named is not None:
                return key  # the address says another
            if fresh is None:
                fresh = self._fresh(current)
            if not _same(value, _at(fresh, key)):
                return key
        return None

    def _fresh(self, current: Request) -> Any:
        """The page as it is at this address when the request says nothing."""
        alone = Request.alone(current)
        token = _request.set(alone)
        try:
            page = type(self.page)()
            if hasattr(self.page, "http_request"):
                page.http_request = self.page.http_request
            bind(self._values, self._hooks, page, {})
            return page
        except Exception:  # noqa: BLE001 - a page that cannot say vouches for nothing
            return None
        finally:
            _request.reset(token)


def _same(value: Any, other: Any) -> bool:
    if other in _NOTHING:
        return False
    if str(value) == str(other):
        return True
    try:
        return not isinstance(value, bool) and isinstance(value, (int, float)) and float(value) == float(other)
    except (TypeError, ValueError):
        return False


def _at(page: Any, key: str) -> Any:
    """The value of the field a dash path names (``section-parentId``)."""
    value = page
    for step in key.split("-"):
        if value is None:
            return None
        value = next((getattr(value, f.name, None) for f in view_fields(type(value)) if camel_case(f.name) == step), None)
    return value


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


def _said(cls: type, prefix: str = "", within: tuple[type, ...] = ()):
    """Every simple field of ``cls`` and of the sections it nests: its key, and whether the user cannot edit
    it."""
    try:
        fields = view_fields(cls)
    except Exception:  # noqa: BLE001 - a type that is no view
        return
    for f in fields:
        key = prefix + camel_case(f.name)
        if nested_forms.is_nested_form_field(f):
            if f.type is not cls and f.type not in within:
                yield from _said(f.type, key + "-", (*within, cls))
        elif not subresources.is_orchestrator(f.type) and not subresources.is_subresource(f):
            yield key, _locked(cls, f)


def embeds(cls: type) -> bool:
    """Whether a page draws a list: one it (or a section of it) declares or holds, or any its code builds."""
    known = _embeds.get(cls)
    if known is None:
        known = _embeds[cls] = _builds_its_tree(cls) or _own_page(cls) or _declares_list(cls, ())
    return known


_embeds: dict[type, bool] = {}


def _declares_list(cls: type, within: tuple[type, ...]) -> bool:
    try:
        fields = view_fields(cls)
    except Exception:  # noqa: BLE001 - a type that is no view
        return False
    return any(
        subresources.is_subresource(f)
        or subresources.is_orchestrator(f.type)
        or (
            nested_forms.is_nested_form_field(f) and f.type is not cls and f.type not in within
            and _declares_list(f.type, (*within, cls))
        )
        for f in fields
    )


def _own_page(cls: type) -> bool:
    from mateu_ui.uidl import EditableView, MasterDetailView

    return issubclass(cls, MasterDetailView) or (issubclass(cls, EditableView) and scope_seals.scoped(cls))


def _locked(cls: type, f) -> bool:
    from mateu_ui.uidl import Hidden, PlainText, ReadOnly

    hidden = f.marker(Hidden)
    return (
        f.has(ReadOnly)
        or f.has(PlainText)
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
        #: the fields the request still says though the user cannot edit them, or the address names them →
        #: what the address says, None when it says nothing
        self.loose: dict[str, Any] = {}
        #: every simple field, to know later what the page's code changed
        self.keys: list[str] = []
        address = {} if record else current.address
        levels = list(_levels(cls, self.state))
        if record and not levels:
            return
        here = False
        if not record:
            self.sealed, here = _open(current.mapper, cls, self.state, current.route)
            said = dict(_said(cls))
            self.keys = list(said)
            if embeds(cls) and current.loading:
                # its code may make the list about any of its fields: on a load the address says the ones
                # it names. An action keeps what the user typed, and `Bound` checks it before any seal
                for wire in said:
                    if wire in address and not (here and wire in self.sealed):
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
        if not record:
            for key, locked in said.items():
                if key in (fixed or {}) or (key in self.sealed and _same(self._now(key), self.sealed[key])):
                    continue
                if self._now(key) in _NOTHING or not (locked or key in address):
                    continue
                if key in address or not _same(self._now(key), current.query.get(key)):
                    self.loose[key] = address.get(key)

    def _now(self, key: str) -> Any:
        """What the state says of ``key``, nested or flattened."""
        path = key.split("-")
        level: Any = self.state
        for i, step in enumerate(path):
            flat = level.get("-".join(path[i:])) if isinstance(level, dict) else None
            if flat not in _NOTHING and i < len(path) - 1:
                return flat
            level = level.get(step) if isinstance(level, dict) else None
        return level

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
    if not embeds(cls):
        return None
    current = _request.get()
    bound = next((b for b in (current.pages if current is not None else ()) if type(b.page) is cls), None)
    doubtful = bound is not None and current is not None and bound.disagrees(current) is not None
    scope: dict[str, Any] = {}
    for key, locked in _said(cls):
        value = _from(initial, key)
        if value in _NOTHING or isinstance(value, (dict, list)):
            continue
        if key in address:
            if _same(value, address[key]):
                continue
        elif not locked:
            continue
        # what the server says: it was sealed, or its code set it (never what the request alone says)
        if bound is None or not doubtful or not _same(value, bound.held.get(key)):
            scope[key] = value
    if not scope:
        return None
    return scope_seals._uploads(mapper).issue_seal(
        type_name(cls), scope_seals.PAGE_ORIGIN + _path(route), scope, _identity(mapper)
    )


def _from(state: dict[str, Any], key: str) -> Any:
    value: Any = state
    for step in key.split("-"):
        value = value.get(step) if isinstance(value, dict) else None
    return value if value is not None else state.get(key)


def stored(cls: type, record, original) -> None:
    """``record`` (rebuilt from a page's state) with what the STORED one says its lists are about."""
    if original is None:
        return
    names = {camel_case(f.name): f.name for f in view_fields(cls)}
    for wire in feeding(cls):
        name = names.get(wire)
        if name is not None:
            setattr(record, name, getattr(original, name, None))
