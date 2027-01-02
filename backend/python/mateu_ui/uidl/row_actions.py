"""The buttons a row carries in a list of a form (Java's ``ColumnAction`` / ``ColumnActionGroup``): a field
of the row class typed ``ColumnAction``. ``ColumnAction("move", "Move")`` runs the form's ``move(row)``."""

from __future__ import annotations

from dataclasses import dataclass, fields


@dataclass(frozen=True)
class ColumnAction:
    method_name_in_crud: str | None
    label: str
    icon: str = ""
    disabled: bool = False
    disabled_reason: str | None = None
    confirm: str | None = None
    section: str | None = None
    separator_before: bool = False
    children: list["ColumnAction"] | None = None
    count: int | None = None
    populated: bool = False


@dataclass(frozen=True)
class ColumnActionGroup:
    actions: list[ColumnAction]


ROW_ACTION_TYPES = (ColumnAction, ColumnActionGroup)


def is_row_action_type(t) -> bool:
    return t in ROW_ACTION_TYPES


def to_wire(value) -> dict:
    """The camelCase map the renderers read off a row's cell."""
    def wire(v):
        if isinstance(v, ROW_ACTION_TYPES):
            return to_wire(v)
        return [wire(x) for x in v] if isinstance(v, (list, tuple)) else v

    out = {}
    for f in fields(value):
        head, *rest = f.name.split("_")
        out[head + "".join(w.title() for w in rest)] = wire(getattr(value, f.name))
    return out
