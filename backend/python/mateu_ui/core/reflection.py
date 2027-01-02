"""Introspection over user view classes: ordered fields + their ``Annotated`` markers, and the
methods carrying Mateu method-decorators. The Python analogue of C# reflection over attributes."""

from __future__ import annotations

import builtins
import inspect
import logging
import sys
import types
import weakref
from dataclasses import dataclass, field
from typing import Annotated, Any, Generic, Union, get_args, get_origin, get_type_hints

from mateu_ui.uidl import Crud, Wizard

_log = logging.getLogger("mateu.reflection")

# Base classes whose annotations/members are framework plumbing, not user fields.
# By IDENTITY: a user class that happens to be called "Generic", "Crud" or "Wizard" is not plumbing
# (matched by name, its fields silently vanished from the form).
_FRAMEWORK: frozenset = frozenset({Crud, Wizard, Generic, object})


@dataclass
class FieldInfo:
    name: str
    type: Any
    markers: list = field(default_factory=list)
    #: The class whose fields were asked for.
    owner: Any = field(default=None, compare=False)

    def marker(self, cls):
        for m in self.markers:
            if isinstance(m, cls):
                return m
        return None

    def has(self, cls) -> bool:
        return self.marker(cls) is not None


_HINTS: "weakref.WeakKeyDictionary[type, dict[str, Any]]" = weakref.WeakKeyDictionary()


def _local_hints(klass) -> dict[str, Any]:
    """A class's *own* annotations (not inherited), resolved to runtime values.

    Uses ``inspect.get_annotations`` so it works under PEP 649 lazy annotations (Python 3.14+),
    where annotations are no longer eagerly stored in ``__dict__['__annotations__']``.

    Resolved ONCE per class (a copy is returned): with ``eval_str`` every call ``eval``-ed each
    string annotation again, and ``view_fields`` runs several times per request — measured
    (2026-11, design/performance/baseline-2026-11.md) as ~20% of a listing load."""
    try:
        cached = _HINTS.get(klass)
    except TypeError:  # not weak-referenceable: not cached
        return _resolve_local_hints(klass)[0]
    if cached is None:
        hints, evaluated = _resolve_local_hints(klass)
        if not evaluated:
            # a forward reference not defined YET (asked for at import time): asked again next
            # time, when it may resolve — only an evaluated answer is final
            return hints
        cached = hints
        try:
            _HINTS[klass] = cached
        except TypeError:
            pass
    return dict(cached)


def _resolve_local_hints(klass) -> tuple[dict[str, Any], bool]:
    try:
        return inspect.get_annotations(klass, eval_str=True), True
    except Exception as e:  # noqa: BLE001 - an unresolvable forward ref: read them unevaluated
        _log.debug("%s: annotations not evaluable, reading them raw (%s)", klass, e)
        try:
            return {n: _markers_kept(klass, n, h) for n, h in _raw_hints(klass).items()}, False
        except Exception as e:  # noqa: BLE001 - logged, not fatal
            _log.warning("%s: annotations unreadable, no fields reflected (%s)", klass, e)
            return {}, False


def _raw_hints(klass) -> dict[str, Any]:
    if sys.version_info >= (3, 14):
        import annotationlib

        return annotationlib.get_annotations(klass, format=annotationlib.Format.FORWARDREF)
    return inspect.get_annotations(klass)


class _Unresolved:
    """Stands for a name an annotation uses and its module does not define (a type imported only for
    the type checker): whatever is done with it — ``X[int]``, ``X | None``, ``X(...)`` — goes through."""

    def __init__(self, *args, **kwargs):
        pass

    def __class_getitem__(cls, item):
        return cls


class _Names(dict):
    def __missing__(self, name):
        if hasattr(builtins, name):
            return getattr(builtins, name)
        return _Unresolved


def _markers_kept(klass, name: str, hint):
    """One annotation of a class where some annotation does not resolve. The others resolve as
    always, and the one that does not keeps its markers: who may read a field does not depend on
    whether a type — its own or another field's — can be imported."""
    text = hint if isinstance(hint, str) else getattr(hint, "__forward_arg__", None)
    if not isinstance(text, str):
        return hint
    module = vars(sys.modules.get(klass.__module__, builtins))
    try:
        return eval(text, dict(module), dict(vars(klass)))  # noqa: S307 - the class's own annotation
    except Exception:  # noqa: BLE001 - a name it uses is not there
        pass
    # a method of the class named like a type (Document.bytes) hides it: the annotation was written
    # before the method was, so it is read without the class's methods
    try:
        types = {k: v for k, v in vars(klass).items() if isinstance(v, type)}
        return eval(text, dict(module), types)  # noqa: S307 - the class's own annotation
    except Exception:  # noqa: BLE001 - a name it uses is not there
        pass
    try:
        lenient = eval(text, {}, _Names({**module, **vars(klass)}))  # noqa: S307
    except Exception as e:  # noqa: BLE001 - logged, not fatal
        _log.warning("%s.%s: annotation not readable, its markers are lost (%s)", klass, name, e)
        return hint
    return lenient if get_origin(lenient) is Annotated else hint


def _split(hint):
    """An ``Annotated[T, *markers]`` hint -> ``(T, [markers])``; a plain ``T`` -> ``(T, [])``."""
    if get_origin(hint) is Annotated:
        args = get_args(hint)
        return args[0], list(args[1:])
    return hint, []


def _underlying(t):
    """Strip ``Optional`` / ``X | None`` down to ``X`` for data-type inference."""
    if get_origin(t) in (Union, getattr(types, "UnionType", ())):
        non_none = [a for a in get_args(t) if a is not type(None)]
        if len(non_none) == 1:
            return non_none[0]
        if non_none:
            return non_none[0]
    return t


def view_fields(cls) -> list[FieldInfo]:
    """The user-defined fields of a view, in declaration order (derived overriding base)."""
    order: list[str] = []
    seen: dict[str, FieldInfo] = {}
    for klass in reversed(cls.__mro__):
        if klass in _FRAMEWORK:
            continue
        for name, hint in _local_hints(klass).items():
            base, markers = _split(hint)
            if name not in seen:
                order.append(name)
            seen[name] = FieldInfo(name, _underlying(base), markers, cls)
    return [seen[n] for n in order]


def return_type(fn) -> Any:
    """What a method says it returns, None when it does not say."""
    try:
        return get_type_hints(fn).get("return")
    except Exception:  # noqa: BLE001 - an unresolvable hint
        return getattr(fn, "__annotations__", {}).get("return")


def methods_with(cls, attr: str) -> list[tuple[str, Any]]:
    """``(name, function)`` for every method carrying ``attr``, leaf declaration order."""
    out: list[tuple[str, Any]] = []
    seen: set[str] = set()
    for klass in cls.__mro__:
        if klass in _FRAMEWORK:
            continue
        for name, val in vars(klass).items():
            if name in seen or not callable(val):
                continue
            seen.add(name)
            if hasattr(val, attr):
                out.append((name, val))
    return out


def class_flag(cls, attr: str, default=None):
    return getattr(cls, attr, default)
