"""The reserved id-set filter (``?ids=A,B``), on every listing without the app declaring it (Java's
``IdSetFilter``). It travels in the listing's state under ``ids``, as comma-joined text or a list."""

from __future__ import annotations

from enum import Enum
from typing import Any

from .mapper.crud_modes import record_id_field

KEY = "ids"


def ids_of(state: dict | None) -> tuple[str, ...]:
    """The ids asked for: trimmed, blanks and duplicates dropped, order kept."""
    raw = (state or {}).get(KEY)
    if raw is None:
        return ()
    items = raw if isinstance(raw, (list, tuple)) else str(raw).split(",")
    return tuple(dict.fromkeys(text for item in items if item is not None and (text := str(item).strip())))


def narrow(rows: list, ids: tuple[str, ...], row_type: Any = None) -> list:
    """Only the rows whose id is one of ``ids``. A row whose id cannot be read is kept: dropping it
    because we could not tell what it is would be a wrong answer, keeping it only an imprecise one."""
    if not ids or not rows:
        return rows
    wanted = set(ids)
    field = record_id_field(row_type) if row_type is not None else None

    def keep(row) -> bool:
        name = field or record_id_field(type(row)) or "id"
        found = row.get(name) if isinstance(row, dict) else getattr(row, name, None)
        # an enum travels by its name
        return found is None or (found.name if isinstance(found, Enum) else str(found)) in wanted

    return [row for row in rows if keep(row)]
