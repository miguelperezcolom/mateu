"""One edit state across levels (design/backoffice-components.md A2/A5 — Java's
``HostSaveIslands``).

Islands that take part in their HOST's save post their state with the host's validated actions,
under ``componentState._islands.<key>`` — the key being the island field's dash path in the host's
state (``conditions-allotment``). Two kinds, told apart by the field the key names:

* a LEVEL — a nested form drawn as a lazy island (``Tab(load=TabLoad.ON_OPEN)``): its state IS
  part of the host's, so it is merged into the host's state under that path before the host is
  built (:func:`merge_levels`);
* an ORCHESTRATOR island — an ``EditableView`` field marked
  ``Inline(participates_in_host_save=True)``: it owns its persistence, so it is saved, with its
  posted state, right before the host's validated action runs (the sync handler's
  ``save_host_islands``). A refusal there stops the host's save.
"""

from __future__ import annotations

import logging
from typing import Any

from .islands import HOST_SAVE_MARKER

_log = logging.getLogger(__name__)

#: The component-state key carrying the islands' states.
ISLANDS = "_islands"

__all__ = ["HOST_SAVE_MARKER", "ISLANDS", "field_at", "merge_levels", "posted_islands"]


def field_at(type_, path: str):
    """The field a dash path names (``conditions-allotment``), walking the nested forms; None
    when ``type_`` holds no such field."""
    from .naming import camel_case
    from .reflection import view_fields

    current, found = type_, None
    for segment in path.split("-"):
        if not isinstance(current, type) or not segment:
            return None
        try:
            fields = view_fields(current)
        except Exception:  # noqa: BLE001 - a class whose hints do not resolve holds nothing
            return None
        found = next((f for f in fields if camel_case(f.name) == segment or f.name == segment), None)
        if found is None:
            return None
        current = found.type
    return found


def _data_of(island_state: dict) -> dict[str, Any]:
    """The island's own values: its markers and the framework's private keys left behind."""
    return {k: v for k, v in island_state.items() if isinstance(k, str) and not k.startswith("_")}


def merge_levels(state: dict | None, host_type) -> dict | None:
    """``state`` with every LEVEL island's state merged into the host's under its path (the
    flattened keys of that path dropped, so the island's values win), and ``_islands`` left with
    the orchestrator islands only. ``state`` itself when nothing was posted."""
    if not state or not isinstance(state.get(ISLANDS), dict) or not state[ISLANDS]:
        return state
    from .subresources import is_orchestrator

    merged = {k: v for k, v in state.items() if k != ISLANDS}
    orchestrators: dict[str, Any] = {}
    for key, island_state in state[ISLANDS].items():
        if not isinstance(key, str) or not key.strip() or not isinstance(island_state, dict):
            continue
        f = field_at(host_type, key) if host_type is not None else None
        if f is None:
            _log.debug("Dropped the state of an island the host does not hold: %s", key)
            continue
        if is_orchestrator(f.type):
            orchestrators[key] = island_state
            continue
        for k in [k for k in merged if k == key or (isinstance(k, str) and k.startswith(key + "-"))]:
            merged.pop(k)
        merged[key] = _data_of(island_state)
    if orchestrators:
        merged[ISLANDS] = orchestrators
    return merged


def posted_islands(state: dict | None) -> dict[str, dict]:
    """The islands' states a host action posted (``_islands``), well-formed entries only."""
    islands = (state or {}).get(ISLANDS)
    if not isinstance(islands, dict):
        return {}
    return {k: v for k, v in islands.items() if isinstance(k, str) and isinstance(v, dict)}
