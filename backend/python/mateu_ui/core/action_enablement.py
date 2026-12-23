"""Hierarchical actions: the enablement a button declares, compiled for the wire and re-checked
before its action runs (design/backoffice-components.md §B, implementation contract D-B2).

A button may declare ``enabled_when`` (a client expression), a ``disabled_reason`` and — on the
declarative decorators — ``selection`` (any | none | one | many), which the SERVER compiles into
``enabled_when`` here (:func:`compile_selection`), never sent as such. Before an action method runs
the server finds the button that dispatches it — the decorator on the method, a fluent button of
the view's component tree, an app header action — and, when it declares ``enabled_when``, evaluates
it with :mod:`proxy_expression` over ``state`` (the component state), ``appState``, ``selection``
and ``selectionCount``; falsy → :class:`UserFacingException` with the interpolated reason, else
:data:`NOT_AVAILABLE`, and the method never runs. An expression naming a client-only root
(``data``, ``appData``) or outside the subset is not checked (the client decides it alone).
Identical in Java (``ActionEnablement``) and .NET.
"""

from __future__ import annotations

import dataclasses
import logging
import re
from contextvars import ContextVar
from typing import Any

from mateu_ui.uidl import UserFacingException
from mateu_ui.uidl import components as fluent
from mateu_ui.uidl.method_decorators import ActionLook, Selection

from . import proxy_expression

log = logging.getLogger("mateu.actions")

#: The refusal when the button declares no reason (same text in Java/.NET/Python).
NOT_AVAILABLE = "This action is not available."

#: The refusal when the page says the button is enabled and the stored record no longer does.
NO_LONGER = "This is no longer possible. Reload the page and try again."

#: The roots only the browser has: an expression naming one is not checked on the server.
CLIENT_ONLY = ("data", "appData")

_SELECTION_RULES = {
    Selection.NONE: ("selectionCount == 0", "Clear the selection first"),
    Selection.ONE: ("selectionCount == 1", "Select one row"),
    Selection.MANY: ("selectionCount >= 1", "Select at least one row"),
}

#: On a collection-detail page the selection is the OPEN ITEM: it has no checked rows, so
#: ``selectionCount`` would always be 0.
_OPEN_ITEM_RULES = {
    Selection.NONE: ("!state._selectedId", "Clear the selection first"),
    Selection.ONE: ("!!state._selectedId", "Select an item"),
    Selection.MANY: ("!!state._selectedId", "Select an item"),
}


def compile_selection(
    selection: Selection | str | None,
    enabled_when: str | None,
    disabled_reason: str | None,
    open_item: bool = False,
) -> tuple[str | None, str | None, bool]:
    """``(enabled_when, disabled_reason, rows_selected_required)`` once ``selection`` is compiled:
    the selection condition ANDed before a declared ``enabled_when``
    (``(selectionCount == 1) && (<declared>)``), the default reason only when neither a reason nor
    an ``enabled_when`` is declared, ``many`` also requiring selected rows. ``open_item``: a CollectionDetail's action, whose
    selection is the open item."""
    if selection is not None and not isinstance(selection, Selection):
        selection = Selection(str(selection).lower())
    rules = _OPEN_ITEM_RULES if open_item else _SELECTION_RULES
    rule = rules.get(selection) if selection is not None else None
    if rule is None:
        return enabled_when, disabled_reason, False
    condition, default_reason = rule
    compiled = f"({condition}) && ({enabled_when})" if enabled_when else condition
    reason = disabled_reason if disabled_reason else (None if enabled_when else default_reason)
    return compiled, reason, selection is Selection.MANY and not open_item


def look_of(fn) -> ActionLook | None:
    return getattr(fn, "__mateu_action_look__", None) if fn is not None else None


def picks_an_item(fn) -> bool:
    """Whether ``fn`` is an action of a CollectionDetail (marked when the class is defined)."""
    return bool(getattr(fn, "__mateu_picks_item__", False))


def wire_members(fn) -> dict:
    """The ``ButtonDto`` members a decorated method's :class:`ActionLook` adds (selection
    compiled), for the declarative button mappers. ``rows_selected_required`` only when ``many``."""
    look = look_of(fn)
    if look is None:
        return {}
    enabled_when, reason, rows = compile_selection(
        look.selection, look.enabled_when, look.disabled_reason, picks_an_item(fn)
    )
    out: dict[str, Any] = {
        "section": look.section,
        "enabled_when": enabled_when,
        "visible_when": look.visible_when,
        "disabled_reason": reason,
        "confirm": look.confirm,
    }
    if rows:
        out["rows_selected_required"] = True
    return out


# ── the server re-check ─────────────────────────────────────────────────────────

_request: ContextVar[Any] = ContextVar("mateu_action_enablement_rq", default=None)


_posted: ContextVar[Any] = ContextVar("mateu_action_enablement_posted", default=None)


def begin(rq: Any, posted: Any = None) -> None:
    """The request in flight (the sync handler sets it): its component and app state. ``posted``: the same as
    the browser sent it, when ``rq`` carries the stored rows in the place of the selected ones."""
    _request.set(rq)
    _posted.set(posted)


def selection_of(state: dict | None, listing_id: str | None = None) -> list:
    """The selected rows: with a ``listing_id`` (a bulk bar's grid) ``<listing_id>_selected_items``
    when a list; else ``crud_selected_items`` when a list, else the first ``*_selected_items`` list
    by sorted key, else none (conformance/client/action-enablement.json ``selectionOf``)."""
    state = state or {}
    if listing_id:
        own = state.get(f"{listing_id}_selected_items")
        if isinstance(own, list):
            return own
    crud = state.get("crud_selected_items")
    if isinstance(crud, list):
        return crud
    for key in sorted(k for k in state if isinstance(k, str)):
        if key.endswith("_selected_items") and isinstance(state[key], list):
            return state[key]
    return []


def _scope(state: dict, app_state: dict, header: bool, listing_id: str | None = None) -> tuple[dict, dict]:
    # an app header action is checked over the same request state as any other (Java's
    # ActionEnablement.check): the shell sends the app state, its component state is empty
    selection = selection_of(state, listing_id)
    return state, {"appState": app_state, "selection": selection, "selectionCount": float(len(selection))}


def _interpolate(text: str, state: dict, roots: dict) -> str:
    def value(match: re.Match) -> str:
        try:
            v = proxy_expression.evaluate(match.group(1), state, None, None, roots)
        except Exception:  # noqa: BLE001 — an unreadable placeholder renders empty
            return ""
        return proxy_expression.text(v)

    return re.sub(r"\$\{([^}]*)\}", value, text)


def ensure_enabled(
    enabled_when: str | None, disabled_reason: str | None, header: bool = False, listing_id: str | None = None
) -> None:
    """Refuses (:class:`UserFacingException`) when ``enabled_when`` is falsy for the request in
    flight; does nothing when there is no expression, it names a client-only root or it is outside
    the subset the server evaluates. ``listing_id`` (a bulk bar's grid) makes ``selection`` that
    grid's selected rows first."""
    if not enabled_when or not enabled_when.strip():
        return
    if proxy_expression.names_root(enabled_when, CLIENT_ONLY):
        return
    rq = _request.get()
    from . import page_scope

    # as the page has checked it: a read-only status is not the request's to say
    state = page_scope.checked(dict(getattr(rq, "component_state", None) or {}))
    app_state = dict(getattr(rq, "app_state", None) or {})
    state, roots = _scope(state, app_state, header, listing_id)
    try:
        value = proxy_expression.evaluate(enabled_when, state, None, None, roots)
    except proxy_expression.Unsupported:
        return  # outside the subset: only the client decides
    except Exception as e:  # noqa: BLE001 — nobody can say it is enabled: a member of a missing value…
        log.warning(
            "refused: '%s' of %s is enabled when \"%s\", which cannot be evaluated over what the page holds (%s)."
            " Write it so that it can be when a value is missing (state.name?.length > 0)",
            getattr(rq, "action_id", None), getattr(rq, "server_side_type", None), enabled_when, type(e).__name__,
        )
        value = False
    gone = page_scope.record_gone()
    if proxy_expression.truthy(value) and not gone:
        return
    if gone or _was_enabled(enabled_when, header, listing_id):
        log.info("refused: the stored record no longer allows it")
        raise UserFacingException(NO_LONGER)
    reason = _interpolate(disabled_reason, page_scope.seen(state), roots).strip() if disabled_reason else ""
    log.info("refused: enabledWhen is false for this request")
    raise UserFacingException(reason or NOT_AVAILABLE)


def _was_enabled(enabled_when: str, header: bool, listing_id: str | None) -> bool:
    """Whether the request, of a stored record or of stored rows, says itself that the button is enabled: the
    page is behind the store."""
    from . import page_scope

    posted = _posted.get()
    if posted is None and page_scope.record_of() is None:
        return False
    rq = posted or _request.get()
    state, roots = _scope(dict(rq.component_state or {}), dict(getattr(rq, "app_state", None) or {}), header, listing_id)
    try:
        return proxy_expression.truthy(proxy_expression.evaluate(enabled_when, state, None, None, roots))
    except Exception:  # noqa: BLE001 — what the browser could not evaluate it did not enable
        return False


def declared_enablement(mapper, instance, fn, action_id: str | None, layout_override=None):
    """``(enabled_when, disabled_reason, header)`` of the button dispatching ``action_id``: the
    decorator on the method first, else a fluent button of the view's tree, else an app header
    action. None when nothing declares one."""
    look = look_of(fn)
    if look is not None:
        enabled_when, reason, _ = compile_selection(
            look.selection, look.enabled_when, look.disabled_reason, picks_an_item(fn)
        )
        if enabled_when:
            return enabled_when, reason, False
    if not action_id or instance is None:
        return None
    from mateu_ui.uidl import AppActionsSupplier

    tree = None
    if layout_override is not None:
        tree = layout_override
    elif mapper is not None:
        try:
            tree = mapper.component_tree(instance)
        except Exception as e:  # noqa: BLE001 — nobody can say whether its button is enabled
            raise _undrawn(instance, action_id, e) from e
    found = _find_button(tree, action_id, set(), 0)
    if found is not None:
        return found.enabled_when, found.disabled_reason, False
    if isinstance(instance, AppActionsSupplier):
        try:
            header = _find_header_action(instance.app_actions() or [], action_id)
        except Exception as e:  # noqa: BLE001
            raise _undrawn(instance, action_id, e) from e
        if header is not None:
            return header.enabled_when, header.disabled_reason, True
    return None


def _undrawn(instance, action_id: str, failure: Exception) -> UserFacingException:
    log.warning("%s could not be drawn, so '%s' is refused: %s", type(instance).__name__, action_id, failure)
    return UserFacingException(NOT_AVAILABLE)


def _find_button(node, action_id: str, seen: set, depth: int):
    if node is None or depth > 64 or isinstance(node, (str, bytes, int, float, bool)):
        return None
    if id(node) in seen:
        return None
    seen.add(id(node))
    if isinstance(node, fluent.Button):
        if node.action_id == action_id and node.enabled_when:
            return node
    children: Any
    if isinstance(node, dict):
        children = node.values()
    elif isinstance(node, (list, tuple, set, frozenset)):
        children = node
    elif dataclasses.is_dataclass(node) and not isinstance(node, type):
        children = (getattr(node, f.name, None) for f in dataclasses.fields(node))
    else:
        return None
    for child in children:
        hit = _find_button(child, action_id, seen, depth + 1)
        if hit is not None:
            return hit
    return None


def _find_header_action(actions, action_id: str):
    for a in actions:
        if getattr(a, "action_id", None) == action_id and getattr(a, "enabled_when", None):
            return a
        hit = _find_header_action(getattr(a, "children", None) or [], action_id)
        if hit is not None:
            return hit
    return None


def check(mapper, instance, fn, action_id: str | None, layout_override=None) -> None:
    """The D-B2 re-check: refuses an action whose dispatching button is disabled for this request."""
    declared = declared_enablement(mapper, instance, fn, action_id, layout_override)
    if declared is not None:
        enabled_when, reason, header = declared
        ensure_enabled(enabled_when, reason, header, bulk_bar_grid_of(fn))


def bulk_bar_grid_of(fn) -> str | None:
    """The grid a bulk-bar button (``@button(for_grid)``) acts on, as its state key reads (under
    the nested form it runs in); None for any other button (Java's ActionEnablement.bulkBarGridOf)."""
    grid = getattr(fn, "__mateu_for_grid__", None) if fn is not None else None
    if not grid:
        return None
    from . import nested_forms
    from .naming import camel_case

    return nested_forms.action_path() + camel_case(grid)
