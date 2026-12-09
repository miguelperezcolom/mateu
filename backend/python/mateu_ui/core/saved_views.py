"""Saved listing views kept on the server (EXPERIMENTAL) — mirrors Java's
``io.mateu.core.infra.savedviews``: the in-memory default store and the checks every request
passes before the store is called (the browser decides nothing)."""

from __future__ import annotations

import logging
import threading
from dataclasses import replace
from typing import Any

from mateu_ui.uidl import UserFacingException
from mateu_ui.uidl.saved_views import SavedListingView, SavedViewStore

log = logging.getLogger("mateu_ui.saved_views")

ACTION_PREFIX = "_saved-views-"
MAX_VIEWS_PER_LISTING = 50
MAX_NAME_LENGTH = 100
MAX_SCOPE_LENGTH = 512
MAX_VALUES = 100
MAX_KEY_LENGTH = 200
MAX_TEXT_LENGTH = 2000
MAX_LIST_SIZE = 200


class InMemorySavedViewStore(SavedViewStore):
    """Mateu's default store: in memory, per process, LOST ON RESTART, bounded — 10 000 owners and
    500 views per owner (a save beyond a bound is refused, nothing is evicted)."""

    MAX_OWNERS = 10_000
    MAX_VIEWS_PER_OWNER = 500

    def __init__(self) -> None:
        self._views: dict[str, dict[str, list[SavedListingView]]] = {}
        self._lock = threading.Lock()

    def list(self, owner: str, scope: str) -> list[SavedListingView]:
        with self._lock:
            return list(self._views.get(owner, {}).get(scope, []))

    def save(self, owner: str, scope: str, view: SavedListingView) -> None:
        with self._lock:
            by_scope = self._views.get(owner)
            if by_scope is None:
                if len(self._views) >= self.MAX_OWNERS:
                    raise UserFacingException("Saved views are full on this server. Try again later.")
                by_scope = self._views[owner] = {}
            views = by_scope.setdefault(scope, [])
            at = next((i for i, v in enumerate(views) if v.name == view.name), -1)
            if at < 0 and sum(len(v) for v in by_scope.values()) >= self.MAX_VIEWS_PER_OWNER:
                raise UserFacingException("You have too many saved views. Delete some first.")
            if view.preferred:
                views[:] = [replace(v, preferred=False) for v in views]
            if at < 0:
                views.append(view)
            else:
                views[at] = view

    def delete(self, owner: str, scope: str, name: str) -> None:
        with self._lock:
            by_scope = self._views.get(owner)
            if not by_scope or scope not in by_scope:
                return
            by_scope[scope] = [v for v in by_scope[scope] if v.name != name]
            if not by_scope[scope]:
                del by_scope[scope]
            if not by_scope:
                del self._views[owner]

    def set_preferred(self, owner: str, scope: str, name: str | None) -> None:
        with self._lock:
            views = self._views.get(owner, {}).get(scope)
            if views:
                views[:] = [replace(v, preferred=v.name == name) for v in views]


DEFAULT_STORE = InMemorySavedViewStore()
_warned = False


def default_store() -> SavedViewStore:
    """The in-memory store, warning once that it is lost on restart."""
    global _warned
    if not _warned:
        _warned = True
        log.warning(
            "Saved listing views are kept in memory and are lost on restart: pass a SavedViewStore"
            " to add_mateu(saved_view_store=…) to keep them, or add_mateu(saved_views='browser')"
        )
    return DEFAULT_STORE


def _cannot_save() -> UserFacingException:
    return UserFacingException("That view cannot be saved.")


def scope_of(raw: Any) -> str:
    if not isinstance(raw, str) or not raw.strip() or len(raw) > MAX_SCOPE_LENGTH:
        raise UserFacingException("Which listing?")
    return raw


def name_of(raw: Any) -> str:
    name = raw.strip() if isinstance(raw, str) else ""
    if not name:
        raise UserFacingException("Give the view a name.")
    if len(name) > MAX_NAME_LENGTH or any(ord(c) < 32 or 127 <= ord(c) < 160 for c in name):
        raise UserFacingException("That name is too long.")
    return name


def _scalar_or_list(value: Any, nested: bool) -> Any:
    if value is None:
        return None
    if isinstance(value, bool) or isinstance(value, (int, float)):
        return value
    if isinstance(value, str):
        if len(value) > MAX_TEXT_LENGTH:
            raise _cannot_save()
        return value or None
    if isinstance(value, list):
        if nested or len(value) > MAX_LIST_SIZE:
            raise _cannot_save()
        items = [i for i in (_scalar_or_list(v, True) for v in value) if i is not None]
        return items or None
    raise _cannot_save()


def values_of(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict) or len(raw) > MAX_VALUES:
        raise _cannot_save()
    values: dict[str, Any] = {}
    for key, value in raw.items():
        if not isinstance(key, str) or not key.strip() or len(key) > MAX_KEY_LENGTH:
            raise _cannot_save()
        kept = _scalar_or_list(value, False)
        if kept is not None:
            values[key] = kept
    if not values:
        raise UserFacingException("Apply some filters first.")
    return values


def to_wire(views: list[SavedListingView]) -> list[dict[str, Any]]:
    """The views as the browser reads them: ``[{name, values, isDefault}]``."""
    return [{"name": v.name, "values": dict(v.values), "isDefault": v.preferred} for v in views if v is not None]
