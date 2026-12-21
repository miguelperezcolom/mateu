"""Where the rows of an editable grid field are edited: in the row itself or in a form of their own.
The ONE place that decides it, for the mapping, the "+" action and the save (Java's ``RowEditing``, the
same rule).

What the app declares wins: ``InlineEditing()`` is the row, ``DetailForm()`` the form. With no
declaration the row is edited in place when it is small — at most ``MAX_COLUMNS`` fields to fill in,
each a plain text, number, yes/no, date or choice — and everything the row holds is in its cells: a
field the grid does not show, one whose editing depends on the caller or on the other values, or a
row with buttons or suppliers of its own needs the form.
"""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal
from enum import Enum
from typing import Any

from mateu_ui.uidl import (
    DetailForm,
    Details,
    DisabledUnless,
    EditableOnlyWhenCreating,
    EyesOnly,
    GeneratedValue,
    Hidden,
    HiddenInCreate,
    HiddenInEditor,
    HiddenInList,
    InlineEditing,
    OnRowSelected,
    PlainText,
    ReadOnly,
    ReadOnlyUnless,
)
from mateu_ui.uidl.markers import Disabled

from .naming import camel_case
from .reflection import view_fields

#: How many fields a row edited in place may have. More than five inputs side by side leave each one
#: narrower than what is typed in it on a form's usual width (about 60rem).
MAX_COLUMNS = 5

#: The field attribute the cells' constraints travel in: ``{fieldId, condition, message}`` entries
#: whose conditions read the ROW as ``state``.
VALIDATIONS_ATTRIBUTE = "rowValidations"

#: The values a row added by "+" came with, kept in the row itself; only those rows have it.
_INITIAL = "_initial"

_FORM_ONLY = (
    HiddenInList,
    HiddenInCreate,
    HiddenInEditor,
    Details,
    EditableOnlyWhenCreating,
    GeneratedValue,
    Disabled,
    DisabledUnless,
    ReadOnlyUnless,
    EyesOnly,
)


def in_place(mapper, f) -> bool:
    """Whether the rows of ``f`` — an editable list — are edited in the grid's own cells."""
    row_type = mapper.grid_row_type(f)
    if f.has(InlineEditing):
        return row_type is not None
    # with OnRowSelected() a click on the row already does something else
    if row_type is None or f.has(DetailForm) or f.has(OnRowSelected):
        return False
    return is_small(mapper, row_type)


def is_small(mapper, row_type) -> bool:
    if row_type.__module__ == "builtins" or _has_behaviour(row_type):
        return False
    to_fill_in = 0
    for f in view_fields(row_type):
        hidden = f.marker(Hidden)
        if hidden is not None and not hidden.value:
            continue
        if hidden is not None or any(f.has(m) for m in _FORM_ONLY):
            return False
        if f.has(ReadOnly):
            continue
        if not _is_plain_input(mapper, f):
            return False
        to_fill_in += 1
    return 0 < to_fill_in <= MAX_COLUMNS


def _is_plain_input(mapper, f) -> bool:
    """A field a cell edits as well as a form would: no widget of its own (a text area, a lookup…)."""
    from mateu_ui.uidl import Multiline

    stereotype = mapper.stereotype_of(f, f.has(PlainText), f.has(Multiline))
    if isinstance(f.type, type) and issubclass(f.type, Enum):
        return stereotype in ("select", "radio", "combobox", "regular")
    return stereotype in ("regular", "money") and f.type in (str, bool, int, float, Decimal, date)


def _has_behaviour(row_type) -> bool:
    if getattr(row_type, "__mateu_read_only__", False) or getattr(row_type, "__mateu_plain_text__", False):
        return True
    if any(c is not row_type and c.__module__.startswith("mateu_ui.") for c in row_type.__mro__):
        return True
    return any(
        hasattr(m, "__mateu_button__") or hasattr(m, "__mateu_toolbar__")
        for c in row_type.__mro__
        for m in vars(c).values()
    )


def without_blank_rows(mapper, cls, state: dict[str, Any]) -> dict[str, Any]:
    """``state`` without the rows the user added to a grid of ``cls`` edited in place and left as they
    came: "+" is not a promise to fill a row in. Rows that were already there are never touched,
    however empty."""
    if not any(isinstance(v, list) and any(map(is_blank_row, v)) for v in state.values()):
        return state
    kept = dict(state)
    for f in view_fields(cls):
        rows = state.get(camel_case(f.name))
        if isinstance(rows, list) and any(map(is_blank_row, rows)) and in_place(mapper, f):
            kept[camel_case(f.name)] = [r for r in rows if not is_blank_row(r)]
    return kept


def new_row(row: dict[str, Any]) -> dict[str, Any]:
    """A fresh row as the one "+" appends: with an id of its own and the defaults its type gave it
    (``_initial``), which mark it as added and tell one nobody filled in."""
    return {
        **row,
        "_rowNumber": uuid.uuid4().hex,
        _INITIAL: {k: v for k, v in row.items() if not k.startswith("_") and not _is_blank(v)},
    }


def is_blank_row(row: Any) -> bool:
    """Whether ``row`` is one the user added in which nothing was filled in: every value blank, zero,
    false or the one the row came with."""
    if not isinstance(row, dict) or not isinstance(row.get(_INITIAL), dict):
        return False
    initial = row[_INITIAL]
    return all(
        _is_blank(v) or (k in initial and str(initial[k]) == str(v))
        for k, v in row.items()
        if not k.startswith("_")
    )


def _is_blank(value: Any) -> bool:
    if isinstance(value, str):
        return not value.strip()
    return not value
