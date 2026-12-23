"""The title of a page built from an instance — a record page is named after the RECORD, as Java
names it (``PageMetadataExtractor.getTitle``, used by ``CrudFormComponentBuilder`` /
``EditableView`` / ``ReflectionPageMapper``).

Precedence: the declared ``@title`` wins; else a ``__str__`` (or, failing that, a ``__repr__``,
which is what ``str()`` falls back to) the DEVELOPER wrote names the record ("Booking 123"); a
fluent component, an inherited ``object`` one, a library's (pydantic's ``BaseModel.__str__`` is a
field dump) and a dataclass's generated ``Name(a=1, b=2)`` are field dumps, not names, and fall back
to the humanized class name. A record's text is DATA, not a template: its ``${`` is escaped.
"""

from __future__ import annotations

import dataclasses

from .naming import humanize, humanize_class

_LIBRARY_MODULES = ("builtins", "pydantic", "enum", "typing", "abc")


def record_title(cls: type, instance: object | None) -> str:
    """The untranslated title: a ``TitleSupplier``'s answer, the declared ``@title`` of the
    instance's class (else of ``cls``), a developer-written ``__str__``/``__repr__``, else the
    tab title — a ``PageTitleSupplier``, ``@page_title``, the humanized class name (Java's
    ``PageMetadataExtractor.getTitle``)."""
    from mateu_ui.uidl.suppliers import TitleSupplier

    actual = type(instance) if instance is not None else cls
    if isinstance(instance, TitleSupplier):
        supplied = instance.title()
        return "" if supplied is None else str(supplied)
    declared = getattr(actual, "__mateu_title__", None)
    if declared is not None:
        return str(declared)
    if instance is None or _is_component(instance):
        return _tab_title(actual, instance)
    if not _names_itself(actual, instance):
        return _tab_title(actual, instance)
    text = str(instance)
    if not text:
        return _tab_title(actual, instance)
    return template_literal(text)


def _tab_title(actual: type, instance: object | None) -> str:
    """A ``PageTitleSupplier``'s answer, else ``@page_title``, else the humanized class name."""
    from mateu_ui.uidl.suppliers import PageTitleSupplier

    if isinstance(instance, PageTitleSupplier):
        supplied = instance.page_title()
        if supplied:
            return str(supplied)
    declared = getattr(actual, "__mateu_page_title__", None)
    return str(declared) if declared else humanize_class(actual.__name__)


def titled_by_data(cls: type, instance: object | None) -> bool:
    """Whether :func:`record_title` names ``instance`` with DATA — its own ``__str__`` — rather than
    a declared ``@title`` or the class name (Java's ``PageMetadataExtractor.titledByData``): such a
    title travels marked ``title_is_text`` so the web header renders it as text."""
    from mateu_ui.uidl.suppliers import TitleSupplier

    actual = type(instance) if instance is not None else cls
    if isinstance(instance, TitleSupplier) or getattr(actual, "__mateu_title__", None) is not None:
        return False
    if instance is None or _is_component(instance) or not _names_itself(actual, instance):
        return False
    return bool(str(instance))


def template_literal(text: str) -> str:
    """Escapes a value so a label interpolator leaves it as written (Java's ``Templates.literal``)."""
    if "${" not in text:
        return text
    return text.replace("\\", "\\\\").replace("${", "\\${")


def _is_component(instance: object) -> bool:
    try:
        from mateu_ui.uidl.components import Component
    except ImportError:  # pragma: no cover
        return False
    return isinstance(instance, Component)


def _declaring_class(cls: type, name: str) -> type | None:
    for base in cls.__mro__:
        if name in vars(base):
            return base
    return None


def _is_library(declaring: type | None) -> bool:
    return declaring is None or declaring is object or (declaring.__module__ or "").split(".")[0] in _LIBRARY_MODULES


def _names_itself(cls: type, instance: object) -> bool:
    """Whether ``str(instance)`` is a name the developer wrote rather than a type/field dump."""
    by_str = _declaring_class(cls, "__str__")
    if not _is_library(by_str):
        return True
    if by_str is not object and by_str is not None:
        return False  # a library's __str__ (pydantic's) — a field dump
    # object.__str__ delegates to __repr__
    by_repr = _declaring_class(cls, "__repr__")
    if _is_library(by_repr):
        return False
    if dataclasses.is_dataclass(cls) and _is_generated_dataclass_repr(cls, repr(instance)):
        return False
    if _is_field_dump(cls, repr(instance)):
        return False
    return True


def _is_field_dump(cls: type, text: str) -> bool:
    """Whether ``text`` is the ``Name(first=1, …)`` a library writes into the class (``attrs``): it
    names nothing, and says every field, the ones the caller may not read too."""
    from .reflection import view_fields

    name, _, inside = text.partition("(")
    return (
        name.rpartition(".")[2] == cls.__name__ and text.endswith(")")
        and any(inside.startswith(f.name + "=") for f in view_fields(cls))
    )


def _is_generated_dataclass_repr(cls: type, text: str) -> bool:
    """Whether ``text`` is the repr a dataclass generates: ``Name(first=1, …)`` (``Name()`` with no fields)."""
    prefix = cls.__qualname__ + "("
    if not text.startswith(prefix) or not text.endswith(")"):
        return False
    fields = dataclasses.fields(cls)  # type: ignore[arg-type]
    if not fields:
        return text == prefix + ")"
    return text.startswith(prefix + fields[0].name + "=")
