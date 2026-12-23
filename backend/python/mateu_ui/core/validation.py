"""Declared constraints, both legs: the client-side ``validations`` a form carries on the wire and
the server-side check run when a form is saved.

The client leg mirrors Java's ``ValidationMapper`` / ``ConstraintValidationMapper`` condition for
condition and message for message (``state['age'] >= 18`` / ``Must be at least 18``), so the same
declaration produces the same wire on every server. The server leg re-checks the same constraints,
because a rule enforced only in the browser is a suggestion.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any

from mateu_ui.dtos import ValidationRecord
from mateu_ui.uidl import (
    Hidden,
    HiddenInList,
    Label,
    Max,
    Min,
    Multilingual,
    Pattern,
    Required,
    Length,
    ValidationSupplier,
)

from .naming import camel_case, humanize
from .reflection import view_fields


#: What an open maximum reads as in a length message — Java's ``Integer.MAX_VALUE``, the default of
#: ``@Size(max)`` — so the three servers say "Size must be between 2 and 2147483647" alike.
OPEN_LENGTH = 2147483647


def _num(value: float) -> str:
    """A bound as Java prints its ``long``: ``18``, not ``18.0``."""
    return str(int(value)) if float(value).is_integer() else str(value)


def field_constraints(f, prefix: str = "", required: bool | None = None) -> list[tuple[str, str]]:
    """``(condition, message)`` pairs for a field, in Java's order (Length, Min, Max, Pattern, then the
    not-empty constraint). ``prefix``: the field lives in an inline nested object (``guest-``).
    ``required``: a field rule by scope's answer (None = the declaration's ``Required()``)."""
    fid = prefix + camel_case(f.name)
    ref = f"state['{fid}']"
    out: list[tuple[str, str]] = []
    size = f.marker(Length)
    if size is not None:
        upper = size.max if size.max is not None else OPEN_LENGTH
        default = f"Size must be between {size.min} and {upper}"
        # a condition HOLDS when the value is valid (it read `x && x.length < min`, true for a value
        # too SHORT); an absent value and one with no length pass, as on the server — Java's
        # ConstraintValidationMapper.sized, character for character
        sized = f"{ref} == null || {ref} === '' || {ref}.length === undefined || {ref}.length"
        if size.min > 0:
            out.append((f"{sized} >= {size.min}", size.message or default))
        if size.max is not None and size.max < OPEN_LENGTH:
            out.append((f"{sized} <= {size.max}", size.message or default))
    # Bean Validation reads an absent value as valid for Min / Max / Pattern (requiring it is the
    # not-empty constraint's job), so an optional bounded field left empty passes.
    absent = f"{ref} == null || {ref} === ''"
    low = f.marker(Min)
    if low is not None:
        out.append((f"{absent} || {ref} >= {_num(low.value)}", low.message or f"Must be at least {_num(low.value)}"))
    high = f.marker(Max)
    if high is not None:
        out.append((f"{absent} || {ref} <= {_num(high.value)}", high.message or f"Must be at most {_num(high.value)}"))
    pattern = f.marker(Pattern)
    if pattern is not None:
        out.append((f"{absent} || /{pattern.regexp}/.test({ref})", pattern.message or "Invalid format"))
    if f.has(Required) if required is None else required:
        if f.has(Multilingual):
            # a multilingual field: a text in its MAIN language (Java's requiredOf)
            from . import multilingual

            main = multilingual.current().languages_of(f)[0]
            out.append((multilingual.main_language_condition(ref, main), "Cannot be empty"))
        else:
            out.append((required_condition(ref), "Cannot be empty"))
    return out


def required_condition(ref: str) -> str:
    """A required field holds a value: not null, not a cleared input, not an empty list — while
    ``0`` and ``false`` ARE values (a bare ``state['x']`` rejected both). Java's
    ConstraintValidationMapper.required, character for character."""
    return f"{ref} != null && {ref} !== '' && ({ref}.length === undefined || {ref}.length > 0)"


def editable(mapper, cls, f) -> bool:
    """Whether the user can EDIT field ``f`` of ``cls`` (Java's ``PageFormBuilder.isEditable``): not
    ``ReadOnly()`` / ``PlainText()`` (on the field, or ``@read_only`` / ``@plain_text`` on the class),
    not locked by a ``ReadOnlyUnless`` (field or class) or a ``DisabledUnless`` the caller does not
    satisfy. Only these fields carry their constraints — to the client and in the server's re-check:
    a constraint the user cannot fix would block the submit for ever (conformance cases
    ``validation-locked``, ``validation-unless``, ``validation-read-only-view``). The server never
    WRITES the locked ones either (``action_guard.may_write``)."""
    from mateu_ui.uidl import DisabledUnless, PlainText, ReadOnly, ReadOnlyUnless

    from .reflection import class_flag

    from . import field_rules

    # a field rule by scope locks the field, or lifts its ReadOnly() (never the rest below)
    override = field_rules.of(cls, f) if cls is not None else field_rules.NONE
    if override.locked or (f.has(ReadOnly) and not override.unlocked) or f.has(PlainText):
        return False
    from .mapper.crud_modes import current_mode, is_technical_id

    if current_mode() == "edit" and is_technical_id(f):
        return False  # shown read-only on a crud edit form (Java's TechnicalId.isLockedOnTheEditForm)
    if cls is not None and (
        class_flag(cls, "__mateu_read_only__", False) or class_flag(cls, "__mateu_plain_text__", False)
    ):
        return False
    if mapper is None:
        return True
    return (
        mapper.authorized(f.marker(ReadOnlyUnless))
        and mapper.authorized(getattr(cls, "__mateu_read_only_unless__", None))
        and mapper.authorized(f.marker(DisabledUnless))
    )


def validated_fields(mapper, cls, read_only: bool = False, fields: Iterable | None = None) -> list:
    """The fields a form sends constraints for: the ones it renders as an input the user can EDIT
    (``editable``) — a locked field (``ReadOnly()``, ``PlainText()``, an unauthorized
    ``ReadOnlyUnless``, a ``@read_only`` class) sends none, as in Java. ``read_only=True`` from the
    caller — a page that is not a form at all, like a crud record's view page — sends none."""
    if read_only:
        return []
    from . import field_rules

    return [
        f
        for f in (fields if fields is not None else view_fields(cls))
        if mapper.visible(f)
        # hidden by a field rule by scope, or by an unconditional Hidden() no rule shows: not
        # rendered, so not validated
        and _rendered(cls, f, field_rules.of(cls, f))
        and editable(mapper, cls, f)
    ]


def _rendered(cls, f, override) -> bool:
    if override.hidden:
        return False
    hidden = f.marker(Hidden)
    return override.shown or hidden is None or bool((hidden.value or "").strip())


def client_validations(
    mapper, cls, instance, read_only: bool = False, fields: Iterable | None = None
) -> list[ValidationRecord]:
    """The ``validations`` of a form view: a ``ValidationSupplier`` replaces everything; otherwise
    one entry per constraint of every field the form renders as an INPUT (a constraint on a field
    the user cannot type into would block the submit for ever), then the class-level
    ``@validation`` entries. A ``Hidden(expr)`` field's constraint is relaxed while it is hidden."""
    if isinstance(instance, ValidationSupplier):
        return [
            ValidationRecord(condition=v.condition, field_id=v.field_id, message=v.message)
            for v in instance.validations() or []
        ]
    out: list[ValidationRecord] = []
    _add_client_validations(mapper, cls, instance, read_only, fields, "", out, 0)
    for v in getattr(cls, "__mateu_validations__", ()) or ():
        out.append(ValidationRecord(condition=v.condition, field_id=v.field_id, message=mapper.T(v.message)))
    return out


def _row_cells(mapper, row_type) -> list:
    return [
        f for f in validated_fields(mapper, row_type) if not f.has(Hidden) and not f.has(HiddenInList)
    ]


def row_validations(mapper, row_type) -> list[ValidationRecord]:
    """The constraints of a grid row edited in place (``row_editing``), one per cell the user can fill
    in: ``field_id`` is the column, ``state`` in the condition is the row."""
    return [
        ValidationRecord(condition=condition, field_id=camel_case(f.name), message=mapper.T(message))
        for f in _row_cells(mapper, row_type)
        for condition, message in field_constraints(f, "")
    ]


def row_violations(mapper, f, rows) -> list[str]:
    """"Lines 2 · Concept: Cannot be empty" for every broken cell of a grid edited in place: its rows
    are the form's input (a row with a form of its own is checked when that form is sent)."""
    from . import row_editing

    if not isinstance(rows, (list, tuple)) or not row_editing.in_place(mapper, f):
        return []
    return [
        f"{_label(f)} {i} · {_label(cell)}: {mapper.T(message)}"
        for i, row in enumerate(rows, start=1)
        if row is not None
        for cell in _row_cells(mapper, type(row))
        for message in field_violations(cell, getattr(row, cell.name, None))
    ]


def _label(f) -> str:
    return f.marker(Label).value if f.has(Label) else humanize(f.name)


def _inline_nested(f) -> bool:
    from mateu_ui.uidl import Inline

    from .nested_forms import is_nested_form_field

    return f.has(Inline) and is_nested_form_field(f)


def _nested_of(instance, f):
    value = getattr(instance, f.name, None) if instance is not None and not isinstance(instance, type) else None
    if value is None:
        try:
            value = f.type()
        except Exception:  # noqa: BLE001 - a class that cannot be built without args
            return None
    return value


def _add_client_validations(mapper, cls, instance, read_only, fields, prefix, out, depth) -> None:
    """The constraints of ``cls``'s fields under ``prefix``, descending into ``Inline()`` nested
    objects: their fields render on the page as ``<field>-<nested>`` and are validated with it
    (Java's ValidationMapper.addFieldValidations)."""
    for f in validated_fields(mapper, cls, read_only, fields):
        if _inline_nested(f):
            nested = _nested_of(instance, f)
            if nested is not None and not isinstance(nested, ValidationSupplier) and depth < 8:
                _add_client_validations(
                    mapper, type(nested), nested, False, None,
                    prefix + camel_case(f.name) + "-", out, depth + 1,
                )
            continue
        # a field rule by scope: its required answer, and a field it SHOWS is no longer relaxed
        # by its Hidden(expr) (Java's ValidationMapper)
        from . import field_rules

        override = field_rules.of(cls, f)
        hidden = None if override.shown else f.marker(Hidden)
        for condition, message in field_constraints(f, prefix, override.required):
            if hidden is not None and hidden.value:
                condition = f"({hidden.value}) || ({condition})"
            out.append(
                ValidationRecord(
                    condition=condition, field_id=prefix + camel_case(f.name), message=mapper.T(message)
                )
            )


def _is_blank(value: Any) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "") or (
        isinstance(value, (list, tuple, set, dict)) and len(value) == 0
    )


def field_violations(f, value: Any, required: bool | None = None) -> list[str]:
    """The messages of the constraints ``value`` breaks (server-side leg). ``required``: a field
    rule by scope's answer (None = the declaration's ``Required()``)."""
    problems: list[str] = []
    is_required = f.has(Required) if required is None else required
    if f.has(Multilingual):
        # required = a text in the MAIN language, like the client's condition
        from . import multilingual

        main = multilingual.current().languages_of(f)[0]
        text = value.get(main) if isinstance(value, dict) else None
        if is_required and (text is None or not str(text).strip()):
            problems.append("Cannot be empty")
        return problems
    if is_required and _is_blank(value):
        problems.append("Cannot be empty")
        return problems
    if _is_blank(value):
        return problems  # an absent optional value satisfies Min/Max/Length/Pattern
    size = f.marker(Length)
    if size is not None and hasattr(value, "__len__"):
        n = len(value)
        if n < size.min or (size.max is not None and n > size.max):
            upper = size.max if size.max is not None else OPEN_LENGTH
            problems.append(size.message or f"Size must be between {size.min} and {upper}")
    numeric = isinstance(value, (int, float)) and not isinstance(value, bool)
    if not numeric:
        try:
            from decimal import Decimal

            numeric = isinstance(value, Decimal)
        except ImportError:  # pragma: no cover
            pass
    low = f.marker(Min)
    if low is not None and numeric and value < low.value:
        problems.append(low.message or f"Must be at least {_num(low.value)}")
    high = f.marker(Max)
    if high is not None and numeric and value > high.value:
        problems.append(high.message or f"Must be at most {_num(high.value)}")
    pattern = f.marker(Pattern)
    if pattern is not None and isinstance(value, str) and re.search(pattern.regexp, value) is None:
        problems.append(pattern.message or "Invalid format")
    return problems


def violations(entity: Any, cls: type, fields: Iterable | None = None) -> list[tuple[str, str]]:
    """``(label, message)`` for every constraint ``entity`` breaks (a field rule by scope's
    required answer applied)."""
    from . import field_rules

    out: list[tuple[str, str]] = []
    for f in fields if fields is not None else view_fields(cls):
        label = f.marker(Label).value if f.has(Label) else humanize(f.name)
        required = field_rules.of(cls, f).required
        for message in field_violations(f, getattr(entity, f.name, None), required):
            out.append((label, message))
    return out


#: The title the client gives its own validation toast (Java's ServerConstraintCheck.TITLE).
VALIDATION_TITLE = "There are validation errors"


def form_violations(mapper, cls, instance) -> list[str]:
    """``"<label>: <message>"`` for every constraint the hydrated view breaks, checked over exactly
    the fields the client checks (a ``Hidden(expr)`` field is the browser's to judge, and a
    ``ValidationSupplier`` replaces the field constraints). The server-side leg of a view action
    the client is told to validate: the browser is not to be trusted, nor the only client."""
    return _violations(mapper, cls, instance, 0)


def _violations(mapper, cls, instance, depth: int) -> list[str]:
    if isinstance(instance, ValidationSupplier):
        return []
    from . import field_rules

    out = []
    for f in validated_fields(mapper, cls):
        # a field rule by scope: what the client was told, checked the same (Java's
        # ServerConstraintCheck)
        override = field_rules.of(cls, f)
        hidden = f.marker(Hidden)
        if hidden is not None and hidden.value and not override.shown:
            continue
        if _inline_nested(f):
            # an inline nested object's fields are the page's: checked with the page (Java's
            # ServerConstraintCheck)
            nested = getattr(instance, f.name, None)
            if nested is not None and depth < 8:
                out.extend(_violations(mapper, type(nested), nested, depth + 1))
            continue
        label = f.marker(Label).value if f.has(Label) else humanize(f.name)
        for message in field_violations(f, getattr(instance, f.name, None), override.required):
            out.append(f"{label}: {mapper.T(message)}")
        out.extend(row_violations(mapper, f, getattr(instance, f.name, None)))
    return out


def describe(broken: list[str]) -> str:
    """The violations as the one text the client shows for its own check."""
    return "\n".join(f"• {b}" for b in broken)


__all__ = [
    "VALIDATION_TITLE",
    "client_validations",
    "describe",
    "field_constraints",
    "field_violations",
    "row_violations",
    "row_validations",
    "form_violations",
    "required_condition",
    "editable",
    "validated_fields",
    "violations",
]
