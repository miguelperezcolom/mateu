"""What a page says a list it embeds is about comes from the page's address and from the server, never
from the request.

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
"""

from __future__ import annotations

from typing import Any

from . import nested_forms, scope_seals, subresources
from .naming import camel_case
from .reflection import view_fields
from .registry import normalize, type_name

#: The state key a page's seal travels under.
PAGE_SEAL = "_pageSeal"

_cache: dict[type, dict[str, bool]] = {}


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
    out = {
        camel_case(f.name): _locked(cls, f)
        for f in fields
        if camel_case(f.name) in named and not subresources.is_orchestrator(f.type)
    }
    if len(_cache) > 4096:
        _cache.clear()
    _cache[cls] = out
    return out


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
    """One request's page: the state it may be bound from, and what is still to check once it is."""

    def __init__(self, mapper, cls: type, state: dict[str, Any] | None, address: dict[str, Any], route: str | None, query: dict[str, Any] | None = None):
        self._cls = cls
        self._claims: list[tuple[str, Any]] = []
        self.state = dict(state or {})
        if not any(True for _ in _levels(cls, self.state)):
            return
        sealed, here = _open(mapper, cls, self.state, route)
        for level, prefix, own in _levels(cls, dict(self.state)):
            for wire, locked in feeding(level).items():
                key = prefix + wire
                if key in sealed and (here or prefix or wire not in address):
                    self._put(prefix, wire, sealed[key])
                elif not prefix and wire in address:
                    self._put(prefix, wire, address[wire])
                elif locked and not prefix and (query or {}).get(wire) not in _NOTHING:
                    self._put(prefix, wire, (query or {})[wire])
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
