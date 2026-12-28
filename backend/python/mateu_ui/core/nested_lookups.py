"""The ``Lookup()`` and ``Searchable()`` fields of a view's nested forms: ``search-supplier-address-city``,
``codesearch-supplier-city``. A view declares the ones it draws for the caller and answers no other."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any, NamedTuple

from mateu_ui.uidl import Lookup, Searchable, VisibilitySupplier
from mateu_ui.uidl.markers import Hidden

from . import nested_forms
from .naming import camel_case
from .reflection import view_fields

#: As far as a view's nested forms are walked for their other actions.
_MAX_FORMS = 7


def is_one(action_id: str) -> bool:
    """Whether the action is a nested form's lookup, by its id: ``search-<form>-<field>``."""
    kind, _, field_id = action_id.partition("-")
    return kind in ("search", "codesearch") and "-" in field_id


class Found(NamedTuple):
    owner: Any
    field: Any


def _drawn(mapper, f, holder) -> bool:
    if not mapper.visible(f):
        return False
    hidden = f.marker(Hidden)
    if hidden is not None and not hidden.value:
        return False
    return not (isinstance(holder, VisibilitySupplier) and holder.is_hidden(f.name))


def _form_of(f, value, holders: tuple) -> type | None:
    """The class of the form ``f`` holds; None when one of that class already holds it (it is not drawn again)."""
    if not nested_forms.is_nested_form_field(f) or len(holders) > _MAX_FORMS:
        return None
    cls = type(value) if value is not None else f.type
    return None if cls in holders else cls


def action_ids(mapper, cls: type, instance, only=None) -> list[str]:
    """The actions of the lookups in the nested forms among ``only`` (all the view's fields, by default)."""

    def walk(fields, holder, prefix: str, holders: tuple) -> Iterator[str]:
        shown = [f for f in fields if _drawn(mapper, f, holder)]
        if prefix:
            yield from (f"search-{prefix}{camel_case(f.name)}" for f in shown if f.has(Lookup))
            yield from (f"code-{prefix}{camel_case(f.name)}" for f in shown if f.has(Searchable))
            yield from (f"codesearch-{prefix}{camel_case(f.name)}" for f in shown if f.has(Searchable))
        for f in shown:
            value = getattr(holder, f.name, None) if nested_forms.is_nested_form_field(f) else None
            form = _form_of(f, value, holders)
            if form is not None:
                yield from walk(view_fields(form), value, f"{prefix}{camel_case(f.name)}-", (*holders, form))

    holder = None if isinstance(instance, type) else instance
    return list(walk(view_fields(cls) if only is None else only, holder, "", (cls,)))


def values(mapper, instance) -> list[tuple[str, Any, Any]]:
    """Each ``Lookup()`` drawn in the nested forms ``instance`` holds: its form's prefix, the object holding it, the field."""

    def walk(holder, cls: type, prefix: str, holders: tuple) -> Iterator[tuple[str, Any, Any]]:
        for f in (f for f in view_fields(cls) if mapper._permitted(f) and _drawn(mapper, f, holder)):
            if prefix and f.has(Lookup):
                yield prefix, holder, f
            value = getattr(holder, f.name, None) if nested_forms.is_nested_form_field(f) else None
            form = _form_of(f, value, holders) if value is not None else None
            if form is not None:
                yield from walk(value, form, f"{prefix}{camel_case(f.name)}-", (*holders, form))

    return list(walk(instance, type(instance), "", (type(instance),)))


def find(mapper, form, field_id: str, marker: type, only=None) -> Found | None:
    """The field ``field_id`` names in ``form``'s nested forms and the object holding it; None when no such field
    is drawn for the caller."""
    holders: tuple = (type(form),)
    owner, fields = form, view_fields(type(form)) if only is None else only
    *path, name = field_id.split("-")
    for step in path:
        f = next((f for f in fields if camel_case(f.name) == step), None)
        if f is None or not _drawn(mapper, f, owner):
            return None
        cls = _form_of(f, getattr(owner, f.name, None), holders)
        value = nested_forms.nested_value(owner, f) if cls is not None else None
        if value is None:
            return None
        owner, fields, holders = value, view_fields(cls), (*holders, cls)
    f = next((f for f in fields if camel_case(f.name) == name), None)
    return Found(owner, f) if f is not None and f.has(marker) and _drawn(mapper, f, owner) else None
