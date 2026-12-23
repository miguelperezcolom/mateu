"""Field rules by scope — required / visible / read-only overrides per scope (Java's
``FieldOverrideStore`` / ``FieldRuleScopes`` / ``FieldOverride``; experimental since 3.4).

A multi-site app (a chain of stores with a site picker in the header) needs switches an
administrator changes without a deploy: "in site BCN the customer's tax id is required", "in region
NORTH hide the loyalty number", "for user ann the discount is read-only". A
:class:`FieldOverrideStore` holds them per scope; a :class:`FieldRuleScopes` says the scope chain of
the request, most general first (``["global", "region:NORTH", "site:BCN", "user:ann"]``); per field
and per attribute the entry whose scope comes latest in the chain wins over the declaration.

Subclass them among the sources handed to :class:`~mateu_ui.core.MateuRegistry` (instantiated with
no arguments, like :class:`~mateu_ui.uidl.FeatureFlags`)."""

from __future__ import annotations

import threading
from dataclasses import dataclass, replace

#: The scope every chain starts with.
GLOBAL = "global"


@dataclass(frozen=True)
class FieldOverride:
    """One entry of a store: what ``scope`` says about the field ``field_id`` (its wire id, e.g.
    ``taxId``) of a view. ``None`` = this scope says nothing about that attribute: each attribute is
    inherited on its own. Java's ``FieldOverride`` record."""

    scope: str
    field_id: str
    required: bool | None = None
    visible: bool | None = None
    read_only: bool | None = None


class FieldOverrideStore:
    """Holds field overrides per scope. ``view_id`` is the simple name of the form's class
    (``Customer``, the same string in every backend); answer every entry of the chain's scopes for
    that view — Mateu merges them (the most specific scope wins, per attribute) and ignores scopes
    outside the chain. Asked once per view per request. Several stores: their answers are
    concatenated. Java's ``FieldOverrideStore``."""

    def overrides(self, view_id: str, scope_chain: list[str]) -> list[FieldOverride]:
        return []


class FieldRuleScopes:
    """The scope chain of a request, most general first. Mateu does not know what a region or a
    site is, so the app says. With none (or none answering a non-empty list) the chain is
    ``["global"]`` plus ``user:<name>`` when the request has a caller. Java's ``FieldRuleScopes``."""

    GLOBAL = GLOBAL

    def scope_chain(self, app_state: dict, user: str | None) -> list[str] | None:
        """The chain for this request: ``app_state`` holds the ``@app_context`` values the client
        sent, ``user`` the caller's name (or None). None / empty = not answered."""
        return None

    @staticmethod
    def from_app_context(app_state: dict | None, user: str | None, *app_context_fields: str) -> list[str]:
        """``global``, then ``<name>:<value>`` for each of ``app_context_fields`` that has a value in
        ``app_state`` (in the order given), then ``user:<name>`` when there is a caller:
        ``from_app_context(app_state, user, "region", "site")`` →
        ``["global", "region:NORTH", "site:BCN", "user:ann"]``."""
        chain = [GLOBAL]
        state = app_state if isinstance(app_state, dict) else {}
        for name in app_context_fields:
            value = state.get(name)
            if value is not None and str(value).strip():
                chain.append(f"{name}:{value}")
        if user is not None and str(user).strip():
            chain.append(f"user:{user}")
        return chain


class InMemoryFieldOverrideStore(FieldOverrideStore):
    """A thread-safe in-memory store for tests and samples (Java's ``InMemoryFieldOverrideStore``):
    ``required`` / ``visible`` / ``read_only`` set one attribute of one field of one view in one
    scope, and return the store (fluent). A real app backs :class:`FieldOverrideStore` with its own
    table (scope, view, field, three nullable booleans)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        #: (view_id, scope, field_id) → the entry, in insertion order
        self._entries: dict[tuple[str, str, str], FieldOverride] = {}

    def required(self, scope: str, view_id: str, field_id: str, value: bool | None) -> InMemoryFieldOverrideStore:
        return self._set(scope, view_id, field_id, required=value)

    def visible(self, scope: str, view_id: str, field_id: str, value: bool | None) -> InMemoryFieldOverrideStore:
        return self._set(scope, view_id, field_id, visible=value)

    def read_only(self, scope: str, view_id: str, field_id: str, value: bool | None) -> InMemoryFieldOverrideStore:
        return self._set(scope, view_id, field_id, read_only=value)

    def clear(self, scope: str, view_id: str, field_id: str) -> InMemoryFieldOverrideStore:
        """Forgets what ``scope`` says about the field."""
        with self._lock:
            self._entries.pop((view_id, scope, field_id), None)
        return self

    def clear_all(self) -> InMemoryFieldOverrideStore:
        with self._lock:
            self._entries.clear()
        return self

    def overrides(self, view_id: str, scope_chain: list[str]) -> list[FieldOverride]:
        wanted = set(scope_chain or ())
        with self._lock:
            return [e for (v, s, _), e in self._entries.items() if v == view_id and s in wanted]

    def _set(self, scope: str, view_id: str, field_id: str, **attribute) -> InMemoryFieldOverrideStore:
        key = (view_id, scope, field_id)
        with self._lock:
            current = self._entries.get(key) or FieldOverride(scope=scope, field_id=field_id)
            self._entries[key] = replace(current, **attribute)
        return self


__all__ = [
    "GLOBAL",
    "FieldOverride",
    "FieldOverrideStore",
    "FieldRuleScopes",
    "InMemoryFieldOverrideStore",
]
