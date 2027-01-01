"""The row buttons of a form's own list (Java's ``FormGridRowActions``): a ``list[Row]`` field whose row class
has a :class:`~mateu_ui.uidl.ColumnAction` field. They work as in a listing: ``ColumnAction("move", "Move")``
runs the form's ``move(row)``."""

from __future__ import annotations

from ..uidl.row_actions import ColumnAction, ColumnActionGroup, is_row_action_type
from .reflection import view_fields

PREFIX = "action-on-row-"
#: what the form advertises for them, as a listing does
ADVERTISED = PREFIX + "*"


def has_row_actions(row_type) -> bool:
    return any(is_row_action_type(f.type) for f in view_fields(row_type))


def row_lists(cls) -> list:
    """``(field, row class)`` of the form's lists whose rows carry buttons."""
    from .mapper import ReflectionMapper

    out = []
    for f in view_fields(cls):
        row_type = ReflectionMapper.grid_row_type(f)
        if row_type is not None and has_row_actions(row_type):
            out.append((f, row_type))
    return out


def declared_by(cls) -> bool:
    from ..uidl import Crud, Listing

    return not issubclass(cls, (Listing, Crud)) and bool(row_lists(cls))


def offered(instance) -> set[str]:
    """The methods the rows of ``instance`` — as the SERVER built them — have a button for."""
    names: set[str] = set()

    def walk(action) -> None:
        if isinstance(action, ColumnActionGroup):
            for each in action.actions:
                walk(each)
        elif isinstance(action, ColumnAction):
            if action.method_name_in_crud:
                names.add(action.method_name_in_crud)
            for each in action.children or ():
                walk(each)

    for f, row_type in row_lists(type(instance)):
        for row in getattr(instance, f.name, None) or []:
            for c in view_fields(row_type):
                if is_row_action_type(c.type):
                    walk(getattr(row, c.name, None))
    return names
