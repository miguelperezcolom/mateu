"""Can THIS user edit THIS field of THIS page, as the server draws it?

What a page says of a field its user cannot edit is the server's to say. The rule is written the safe way
round: a field is the user's only when the answer is yes; every other one, of a kind known here or not,
keeps the server's value. A lock nobody can answer for (its code fails) is a lock."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from typing import Any

from . import nested_forms, subresources
from .naming import camel_case
from .reflection import view_fields

log = logging.getLogger(__name__)

#: What a form implements to lock or hide its fields in code: the class, and the method that answers.
SUPPLIERS = (("ReadOnlySupplier", "is_read_only"), ("VisibilitySupplier", "is_hidden"), ("DisabledSupplier", "is_disabled"),
             ("StereotypeSupplier", "stereotype"))

#: The stereotypes every renderer draws as a value, never as an input.
SHOWN = ("plainText", "badge", "bulletedList")


def _declared(mapper: Any, cls: type, f: Any) -> bool:
    """Whether what is DECLARED of the field, for this caller, leaves it without an input."""
    from mateu_ui.uidl import BulletedList, Disabled, Hidden, Notice, Status, Stereotype, Text, Version

    from .mapper.crud_modes import current_mode, in_creation_form, is_technical_id, server_owned
    from .validation import editable

    mode = current_mode()
    hidden = f.marker(Hidden)
    return (
        not editable(mapper, cls, f)
        or f.has(Disabled)
        # drawn as a value, or not at all
        or any(f.has(marker) for marker in (BulletedList, Notice, Status, Text, Version))
        or _is_shown(getattr(f.marker(Stereotype), "value", None))
        # hidden always; one hidden while an expression holds is an input when it does not
        or (hidden is not None and not getattr(hidden, "value", None))
        or server_owned(f, in_creation_form())
        or (mode in ("edit", "new") and is_technical_id(f))
        or (mapper is not None and not mapper.visible(f))
    )


def _shown_sections(cls: type) -> set[str]:
    """The fields of the sections drawn as a list of properties, or dense: no inputs — but in one that holds
    tabs or a list, which is drawn as any other; and a grid or a form of its own in one stays as it is."""
    from mateu_ui.uidl import Section, Tab

    from .mapper.fields import FieldMapperMixin

    out: set[str] = set()
    marker: Any = None
    group: list[Any] = []

    def close() -> None:
        if marker is not None and (marker.property_list or marker.dense) and not any(
            f.has(Tab) or subresources.is_subresource(f) for f in group
        ):
            out.update(
                f.name for f in group
                if not nested_forms.is_nested_form_field(f) and FieldMapperMixin.grid_row_type(f) is None
            )

    for f in _fields(cls):
        declared = f.marker(Section)
        if declared is not None and declared != marker:
            close()
            marker, group = declared, []
        group.append(f)
    close()
    return out


def _result_step(cls: type) -> set[str]:
    """The fields of the step a wizard shows what it did in: nobody edits those."""
    from mateu_ui.uidl import Step

    from .mapper.wizard import completion_method

    if completion_method(cls) is None:
        return set()
    steps = [(f.name, f.marker(Step).step if f.has(Step) else 1) for f in _fields(cls)]
    last = max((step for _, step in steps), default=0)
    return {name for name, step in steps if step == last} if last > 1 else set()


def _is_shown(stereotype: Any) -> bool:
    return str(getattr(stereotype, "name", stereotype)) in SHOWN


def _suppliers(cls: type) -> list[str]:
    from mateu_ui.uidl import suppliers

    return [answers for name, answers in SUPPLIERS if issubclass(cls, getattr(suppliers, name))]


def by_code(cls: type, within: tuple[type, ...] = ()) -> bool:
    """Whether code of ``cls``, or of a section it nests, decides what can be edited."""
    known = _by_code.get(cls)
    if known is None:
        known = bool(_suppliers(cls)) or any(
            by_code(f.type, (*within, cls))
            for f in _fields(cls)
            if nested_forms.is_nested_form_field(f) and f.type is not cls and f.type not in within
        )
        if not within:
            _by_code[cls] = known
    return known


_by_code: dict[type, bool] = {}  # of the class alone: the same for every caller


def _fields(cls: type) -> list[Any]:
    # one whose fields cannot be read has none to be drawn, and none to be believed: it fails
    return list(view_fields(cls))


def shuts(mapper: Any, page: Any, f: Any) -> bool:
    """Whether the field ``f`` of ``page`` that holds a section locks what it holds."""
    cls = page if isinstance(page, type) else type(page)
    return _declared(mapper, cls, f) or (page is not cls and _by_its_code(cls, page, f.name))


def locks(mapper: Any, cls: type, page: Any = None) -> dict[str, bool]:
    """Every simple field of ``cls`` and of the sections it nests: its key (``section-field``), and whether
    this caller cannot edit it. ``page``: the page as the server builds it, that its suppliers are asked on;
    without one only what is declared counts."""
    return dict(_walk(mapper, cls, page, page is not None, "", False, ()))


def unseen(mapper: Any, cls: type, prefix: str = "", within: tuple[type, ...] = ()) -> Iterator[str]:
    """The keys of what the caller may not even see of ``cls``: no text for them carries it."""
    for f in _fields(cls):
        key = prefix + camel_case(f.name)
        if not mapper._permitted(f):
            yield key
        elif nested_forms.is_nested_form_field(f) and f.type is not cls and f.type not in within:
            yield from unseen(mapper, f.type, key + "-", (*within, cls))


def _walk(
    mapper: Any, cls: type, page: Any, asks: bool, prefix: str, within_a_lock: bool, within: tuple[type, ...]
) -> Iterator[tuple[str, bool]]:
    results, shown = _result_step(cls), _shown_sections(cls)
    for f in _fields(cls):
        key = prefix + camel_case(f.name)
        nested = nested_forms.is_nested_form_field(f)
        if not nested and (subresources.is_orchestrator(f.type) or subresources.is_subresource(f)):
            continue
        locked = within_a_lock or f.name in shown or f.name in results or _declared(mapper, cls, f) or (asks and _by_its_code(cls, page, f.name))
        if not nested:
            yield key, locked
        elif f.type is not cls and f.type not in within:
            inner = getattr(page, f.name, None) if page is not None else None
            yield from _walk(mapper, f.type, inner, asks, key + "-", locked, (*within, cls))


def _by_its_code(cls: type, page: Any, name: str) -> bool:
    for answers in _suppliers(cls):
        if page is None:
            return True  # nobody to ask
        try:
            answer = getattr(page, answers)(name)
            if _is_shown(answer) if answers == "stereotype" else answer:
                return True
        except Exception as e:  # noqa: BLE001 - whoever cannot say does not unlock
            log.warning("%s.%s(%r) failed, and the field counts as locked: %s", cls.__name__, answers, name, e)
            return True
    return False


