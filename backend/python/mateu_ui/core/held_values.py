"""What a request says of an object, laid over the one the server has.

What the caller may not read is not sent to them, and what they may not change is not theirs to say: a class
says it (``EyesOnly``, ``ReadOnlyUnless``, ``DisabledUnless``), or a definition file that is of the class. A
value with something like that inside, at any depth, is never taken whole from the request. Each object is laid
over the server's: a field over the object there, a map key by key, a list row by row (:func:`rows_over`)."""

from __future__ import annotations

import copy
import re
from collections.abc import Callable, Collection, Iterator, Mapping
from contextvars import ContextVar
from datetime import date, datetime, time
from decimal import Decimal
from enum import Enum
from typing import Any, get_args, get_origin
from uuid import UUID

from . import action_guard
from .naming import camel_case
from .reflection import view_fields

_PLAIN = (str, int, float, bool, bytes, complex, Decimal, date, datetime, time, Enum, type)
_NUMBER = re.compile(r"[+-]?\d+(\.\d+)?")
_DEPTH = 32


#: Whether what is bound is a record (or a row) to save. The state of a page is not (False): see :func:`rows_over`.
#: None when nothing is being bound.
saving: ContextVar[bool | None] = ContextVar("mateu_saving", default=None)
#: Whether the record that is being saved is a new one: so is all it has. None when what is bound is not to be saved.
creating: ContextVar[bool | None] = ContextVar("mateu_creating", default=None)
#: Whether what is bound is an object chosen among others: another one is another object, and comes whole.
chosen: ContextVar[bool] = ContextVar("mateu_chosen", default=False)
#: Whoever may offer the options of what is bound, and what the name of a field has before it (``customer-``).
offering: ContextVar[tuple[tuple, str]] = ContextVar("mateu_offering", default=((), ""))
_said_unclear: set[type] = set()


def _unclear_in_a_page(cls: Any) -> None:
    if cls not in _said_unclear:
        _said_unclear.add(cls)
        action_guard.log.warning(
            "A list of %s in a page says no id, and its rows can't be told apart: what the user may not change of the "
            "ones they changed is what the class says. Give the rows a visible id. (Said once per class.)",
            getattr(cls, "__qualname__", cls),
        )


def rows_unclear(name: str) -> str:
    """The refusal when the rows of a list say too little to know which stored one each is."""
    return f"The rows of {name} can't be told apart. Reload the page and change them one at a time."


def theirs(mapper, f, owner) -> bool:
    """Whether the field is the caller's: to see and to change."""
    return action_guard.may_write(mapper, f, owner) and mapper._permitted(f)


def _no_forms(f, cls: Any, new: bool, by_form: bool = True) -> bool:
    """Whether what is being saved can't change the field whoever saves it (:func:`mapper.crud_modes.fixed`). In the
    state of a page nothing says so: there it comes back from the browser as it was sent."""
    from .mapper.crud_modes import fixed

    return (
        creating.get() is not None and not chosen.get() and not action_guard.server_says.get()
        and fixed(f, cls, new or bool(creating.get()), by_form)
    )


def fixed_in(cls: Any, new: bool, in_form: bool = False) -> frozenset:
    """The names of what no form of an object of the class writes (a ``new`` one, or one that was there). ``in_form``: it
    is drawn as part of the record's form, so one that is not there yet is in the form of an existing record."""
    by_form = not (in_form and new and not creating.get())
    return frozenset(camel_case(f.name) for f in fields_of(cls) if _no_forms(f, cls, new, by_form))


def _own(mapper, f, owner) -> bool:
    """Whether the field of an object that was there is the caller's, and some form writes it."""
    return theirs(mapper, f, owner) and not _no_forms(f, owner, False)


def _in_a_form(_mapper, f, owner) -> bool:
    return not (_no_forms(f, owner, False) or _no_forms(f, owner, True))


def fields_of(cls: Any) -> list:
    """The fields of an application class; none for anything else."""
    if not isinstance(cls, type) or issubclass(cls, (*_PLAIN, list, tuple, set, frozenset, dict)):
        return []
    if (getattr(cls, "__module__", "") or "").startswith(("builtins", "typing", "collections", "mateu_ui.uidl")):
        return []
    try:
        return view_fields(cls)
    except Exception:  # noqa: BLE001 - a class whose hints do not resolve says nothing
        return []


def _types_in(hint: Any) -> list:
    """The classes a type hint names, inside its collections and unions too."""
    if get_origin(hint) is None:
        return [hint] if isinstance(hint, type) else []
    return [cls for arg in get_args(hint) for cls in _types_in(arg)]


def _declares(mapper, hint: Any, seen: set, ask: Any = None) -> bool:
    for cls in _types_in(hint):
        if cls in seen:
            continue
        seen.add(cls)
        for f in fields_of(cls):
            if not (ask or theirs)(mapper, f, cls) or _declares(mapper, f.type, seen, ask):
                return True
    return False


def of_many(value: Any) -> bool:
    """Whether it is a library's collection other than the usual ones: a deque, the values of a map."""
    return (
        isinstance(value, Collection) and not isinstance(value, (*_PLAIN, bytearray, memoryview, Mapping))
        and type(value).__module__ in ("builtins", "collections")
    )


def _has(mapper, value: Any, seen: set, clear: set, ask: Any = None) -> bool:
    if value is None or isinstance(value, _PLAIN) or id(value) in seen:
        return False
    seen.add(id(value))
    if isinstance(value, Mapping):
        # the text of a map says its keys too
        return any(_has(mapper, v, seen, clear, ask) for v in (*value.values(), *(value if ask else ())))
    if isinstance(value, (list, tuple, set, frozenset)):
        return any(_has(mapper, v, seen, clear, ask) for v in value)
    cls = type(value)
    fields = fields_of(cls)
    if not fields and of_many(value):
        return any(_has(mapper, v, seen, clear, ask) for v in value)
    if cls not in clear:
        if _declares(mapper, cls, set(), ask):
            return True
        clear.add(cls)
    return any(_has(mapper, getattr(value, f.name, None), seen, clear, ask) for f in fields)


def _may_read(mapper, f: Any, _owner: Any) -> bool:
    return mapper._permitted(f)


def shown(mapper, value: Any) -> Any:
    """A value the application gives to be sent as it is (the props of a component, the data of a command), without what
    is inside it, at any depth, that is not for the caller to read. One with nothing hidden is the same object."""
    return _shown(mapper, value, 0) if _has(mapper, value, set(), set(), _may_read) else value


def _shown(mapper, value: Any, depth: int) -> Any:
    if value is None or isinstance(value, _PLAIN):
        return value
    if depth > 32:
        return None  # a cycle, or a structure no screen draws
    if isinstance(value, Mapping):
        return {k: _shown(mapper, v, depth + 1) for k, v in value.items() if k is None or said(mapper, k) is not None}
    if isinstance(value, (list, tuple, set, frozenset)) or of_many(value):
        return [_shown(mapper, v, depth + 1) for v in value]
    if not (fields := fields_of(type(value))):
        return value
    if type(value).__module__.startswith("mateu_ui.") and hasattr(value, "model_copy"):  # an event of a command
        return value.model_copy(update={f.name: _shown(mapper, getattr(value, f.name, None), depth + 1) for f in fields})
    # by the names it has: those it is sent with when nothing in it is hidden
    return {f.name: _shown(mapper, getattr(value, f.name, None), depth + 1) for f in fields if mapper._permitted(f)}


def said(mapper, value: Any, plain: Any = str) -> str | None:
    """The text a page writes a value as (``plain``). None when something inside it, at any depth, is not for the
    caller to read, unless its class says its own name: what a library writes of an object is all its fields."""
    from .titles import names_itself

    if value is None:
        return None
    if _has(mapper, value, set(), set(), _may_read):
        cls = type(value)
        if not fields_of(cls) or not names_itself(cls, value):
            return None
    return plain(value)


def keeps(mapper, hint: Any, held: Any = None) -> bool:
    """Whether a value holds, at any depth, something the caller may not read or change: by the classes its
    type names, or by the real ones of what the server has there."""
    if action_guard.server_says.get():
        return False
    return keeps_from_them(mapper, hint, held) or (
        creating.get() is not None and (_declares(mapper, hint, set(), _in_a_form) or _has(mapper, held, set(), set(), _in_a_form))
    )


def keeps_from_them(mapper, hint: Any, held: Any) -> bool:
    """The same, only what this caller may not read or change."""
    return not action_guard.server_says.get() and (_declares(mapper, hint, set()) or _has(mapper, held, set(), set()))


def of_other_class(hint: Any, held: Any, seen: set | None = None) -> bool:
    """Whether something the server has there, at any depth, is of another class than the one its type names (a
    subclass, or any where it names none): a request cannot say which, nor what is only of it."""
    seen = set() if seen is None else seen
    if held is None or isinstance(held, _PLAIN) or id(held) in seen:
        return False
    seen.add(id(held))
    args = [a for a in get_args(hint) if a is not Ellipsis and a is not type(None)]
    if get_origin(hint) is not None and type(None) in get_args(hint):
        return of_other_class(args[0] if len(args) == 1 else None, held, seen - {id(held)})
    if isinstance(held, Mapping):
        return any(of_other_class(args[1] if len(args) > 1 else None, one, seen) for one in held.values())
    if isinstance(held, (list, tuple, set, frozenset)):
        return any(of_other_class(args[0] if args else None, one, seen) for one in held)
    cls = type(held)
    if not fields_of(cls):
        return False
    return cls is not hint or any(of_other_class(f.type, getattr(held, f.name, None), seen) for f in fields_of(cls))


def has_objects(held: Any) -> bool:
    """Whether a list or a map of the server has objects of the application in it, at any depth."""
    if isinstance(held, Mapping):
        return any(has_objects(one) or bool(fields_of(type(one))) for one in held.values() if one is not None)
    if isinstance(held, (list, tuple)):
        return any(has_objects(one) or bool(fields_of(type(one))) for one in held if one is not None)
    return False


def text_of(value: Any) -> str:
    """A value as one text whichever side wrote it: typed by the page, or read from the wire."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, Enum):
        return value.name
    if isinstance(value, datetime):
        from .mapper._common import local_date_time_text

        return str(local_date_time_text(value))
    if isinstance(value, (date, time)):
        return value.isoformat()
    if isinstance(value, (int, float, Decimal)) or (isinstance(value, str) and _NUMBER.fullmatch(value)):
        number = Decimal(str(value))
        return format(number.normalize(), "f") if number.is_finite() else str(value)
    if isinstance(value, str):
        return value
    if isinstance(value, Mapping):
        texts = ((str(k), text_of(v)) for k, v in value.items() if not str(k).startswith("_"))
        return repr(sorted((k, v) for k, v in texts if v))
    if isinstance(value, (list, tuple)):
        return repr([text_of(v) for v in value])
    if isinstance(value, (set, frozenset)):
        return repr(sorted(text_of(v) for v in value))
    return repr(sorted((f.name, text_of(getattr(value, f.name, None))) for f in fields_of(type(value)))) or repr(value)


def _kept(mapper, value: Any, hint: Any = None, depth: int = 0) -> Any:
    """What an object keeps from the caller, at any depth: also the class it is of and what is only of it, where
    another is declared."""
    if value is None or isinstance(value, _PLAIN) or depth > _DEPTH:
        return None
    args = [a for a in get_args(hint) if a is not Ellipsis and a is not type(None)]
    if isinstance(value, Mapping):
        inner = args[1] if len(args) > 1 else None
        return {str(k): kept for k, v in value.items() if (kept := _kept(mapper, v, inner, depth + 1))} or None
    if isinstance(value, (list, tuple, set, frozenset)):
        found = [_kept(mapper, v, args[0] if args else None, depth + 1) for v in value]
        return found if any(found) else None
    out = {}
    declared = next(iter(_types_in(hint)), None)
    known = None
    if declared is not None and declared is not type(value):
        known = {f.name for f in fields_of(declared)}
        out[""] = type(value).__qualname__
    for f in fields_of(type(value)):
        now = getattr(value, f.name, None)
        said = _own(mapper, f, type(value)) and (known is None or f.name in known)
        kept = _kept(mapper, now, f.type, depth + 1) if said else "=" + text_of(now)
        if kept:
            out[f.name] = kept
    return out or None


def _number(raw: Any) -> Decimal | None:
    """The ``_rowNumber`` of a row; None when it is not one (an added row has another kind of name)."""
    if isinstance(raw, bool):
        return None
    try:
        number = Decimal(str(raw))
    except ArithmeticError:
        return None
    return number if number.is_finite() else None


def rows_over(mapper, posted: list[dict], stored: list, row_type: Any, name: str) -> list:
    """Which stored row each posted one is, in a list with something the caller may not read or change, or
    with rows of another class than it declares; None for a new one. In this order, the same in the four
    backends: by an id the caller has; the ones they left as they were; the number they were drawn with, when
    none is missing and it contradicts nothing; the only one left at its place, or any when they all keep the
    same. Whatever is still unclear is refused: a wrong guess gives one row what another one hides. Rows of one
    class that keep nothing from the caller are never refused: one that nothing tells is a new one. Nor is the
    state of a page: only the rows left as they were are told then, and the others are new ones. Where the rows have an
    id that the caller can't see, that is all that ever tells them in a page (``_as_in_the_page``)."""
    from mateu_ui.uidl import UserFacingException

    over: list[Any] = [None] * len(posted)
    try:
        if stored:
            _tell_rows(mapper, posted, stored, row_type, over)
    except _Unclear:
        if keeps_from_them(mapper, row_type, stored) or _of_several_classes(list[row_type], stored):
            if saving.get() is not False:
                raise UserFacingException(rows_unclear(name)) from None
            _unclear_in_a_page(row_type)
        elif not keeps(mapper, row_type, stored):
            return over
        over = [None] * len(posted)
        _tell_rows(mapper, posted, stored, row_type, over, unchanged=True)
    return over


class _Unclear(Exception):
    """Nothing tells which row is which."""


def _of_several_classes(hint: Any, held: Any) -> bool:
    """Whether a list, or one of the lists in it, has a row of another class than it declares, or of several."""
    classes = set(_types_in(hint))

    def walk(one: Any) -> None:
        if isinstance(one, (list, tuple, set, frozenset)):
            for inner in one:
                walk(inner)
        elif one is not None and fields_of(type(one)):
            classes.add(type(one))

    walk(held)
    return len(classes) > 1


def _tell_rows(mapper, posted: list[dict], stored: list, row_type: Any, over: list, unchanged: bool = False) -> None:
    free = set(range(len(stored)))

    def take(row: int, one: int) -> None:
        over[row] = stored[one]
        free.discard(one)

    def id_of(cls: Any):
        return next((f for f in fields_of(cls) if f.name in ("id", "Id")), None)

    own_ids = [(id_of(cls), cls) for cls in {row_type, *(type(row) for row in stored)}]
    if all(f is not None and theirs(mapper, f, cls) for f, cls in own_ids):
        field = own_ids[0][0].name
        for row, raw in enumerate(posted):
            said = raw.get(camel_case(field), raw.get(field))
            found = next((
                i for i in sorted(free) if _id_text(type(stored[i]), field, getattr(stored[i], field, None)) == _id_text(type(stored[i]), field, said)
            ), None) if text_of(said) else None
            if found is not None:
                take(row, found)
        return

    if saving.get() is False and any(f is not None and not theirs(mapper, f, cls) for f, cls in own_ids):
        _as_in_the_page(mapper, posted, stored, row_type, take, free)
        if free and any(one is None and (raw.get("_rowNumber") in (None, "") or _number(raw["_rowNumber"]) is not None) for one, raw in zip(over, posted)):
            _unclear_in_a_page(row_type)
        return

    numbers: list[int | None] = [None] * len(posted)
    added = [False] * len(posted)
    broken = False
    for row, raw in enumerate(posted):
        if raw.get("_rowNumber") in (None, ""):
            continue
        number = _number(raw["_rowNumber"])
        if number is None:
            added[row] = True
        elif number < 0 or number != number.to_integral_value():
            broken = True
        else:
            numbers[row] = int(number)
    said = [n for n in numbers if n is not None]
    within = [n for n in said if n < len(stored)]
    if broken or len(set(within)) != len(within):
        if not unchanged:
            raise _Unclear
        broken, numbers = True, [None] * len(posted)
    counts = len(within) == len(said) == len(stored)

    seen, asked = [], []
    for one in stored:
        shown = mapper.readable(one)
        texts = {k: text_of(v) for k, v in shown.items()} if isinstance(shown, dict) else {}
        seen.append(texts)
        # a locked value the request makes up is not the caller's to say: it does not make the row another one
        own = {camel_case(f.name) for f in fields_of(type(one)) if _own(mapper, f, type(one))}
        asked.append({k: v for k, v in texts.items() if k in own})
    twins: dict[tuple, list[int]] = {}
    for row, raw in enumerate(posted):
        if added[row]:
            continue
        known = {k: text_of(v) for k, v in raw.items() if not str(k).startswith("_")}
        same = _alike(known, seen) or [
            i for i in _alike(known, asked)
            # one it has of another stored row says it is that one, changed
            if not any(known.get(k) not in (None, v) and any(known[k] == other.get(k) for other in seen)
                       for k, v in seen[i].items() if k not in asked[i])
        ]
        if len(same) > 1 and not said and not broken and len(posted) == len(stored) and row in same and row in free:
            same = [row]  # they look the same, and nothing says that they are not where they were
        if len(same) > 1:
            twins.setdefault(tuple(same), []).append(row)
        if len(same) != 1 or same[0] not in free:
            continue
        take(row, same[0])
        counts = counts and numbers[row] == same[0]
    for each, rows in twins.items():
        # the ones that look the same are all there still, and nothing says that they are others
        at = [numbers[row] for row in rows]
        if not broken and len(rows) == len(each) and free.issuperset(each) and (set(at) == {None} or set(at) == set(each)):
            for row, one, said_at in zip(rows, each, at):
                take(row, one if said_at is None else said_at)
    left = [row for row in range(len(posted)) if over[row] is None and not added[row]]
    if unchanged:
        if creating.get() is not None:
            _tell_by_what_is_fixed(posted, stored, seen, left, free, numbers, take)
        return
    if not left or not free:
        return
    if counts:
        for row in left:
            number_ = numbers[row]
            if number_ is not None:
                if number_ not in free:
                    raise _Unclear
                take(row, number_)
        return
    if len(left) == 1 and free == {left[0]} and added.count(False) == len(stored):
        take(left[0], left[0])
        return
    kept = [_kept(mapper, stored[i], row_type) for i in sorted(free)]
    # one that is not at its place may be new, and what another one hides is not for it: only its defaults are
    if any(k != kept[0] for k in kept) or (not free <= set(left) and kept[0] != _kept(mapper, made(row_type), row_type)):
        raise _Unclear
    for row in [r for r in left if r in free]:
        take(row, row)
    for row in left:
        if over[row] is None and free:
            take(row, min(free))


def _as_in_the_page(mapper, posted, stored, row_type, take, free) -> None:
    """The rows of a page that say all the caller sees of only one of those it has, or of several that keep the same
    from them. Never by a number or a place: another one may be there by now."""
    seen = []
    for one in stored:
        shown = mapper.readable(one)
        seen.append({k: text_of(v) for k, v in shown.items() if not str(k).startswith("_")} if isinstance(shown, dict) else {})
    for row, raw in enumerate(posted):
        same = [i for i, texts in enumerate(seen) if texts.keys() & raw.keys() and all(text_of(raw.get(k)) == v for k, v in texts.items())]
        left = next((i for i in same if i in free), None)
        kept = [_kept(mapper, stored[i], row_type) for i in same]
        if left is not None and all(k == kept[0] for k in kept):
            take(row, left)


def _tell_by_what_is_fixed(posted, stored, seen, left, free, numbers, take) -> None:
    """The rows still untold in a list that keeps nothing from this caller, only what no form writes: by those values,
    which came with them; then by the number they were drawn with, or by their place, when there are as many (a list that
    is numbered again after one is taken out says another row's). The rest are new ones."""
    rest = []
    for row in left:
        said = {k: text_of(v) for k, v in posted[row].items()}
        for one in sorted(free, key=lambda i: (i != numbers[row], i)):
            kept = {camel_case(f.name) for f in fields_of(type(stored[one])) if _no_forms(f, type(stored[one]), False)}
            if (common := kept & said.keys() & seen[one].keys()) and all(said[k] == seen[one][k] for k in common):
                take(row, one)
                break
        else:
            rest.append(row)
    if len(posted) >= len(stored):
        for row in rest:
            if numbers[row] in free:
                take(row, numbers[row])
                rest = [r for r in rest if r != row]
    if len(posted) == len(stored):
        for row in rest:
            if row in free:
                take(row, row)


def _id_of(cls: Any) -> str | None:
    return next((f.name for f in fields_of(cls) if f.name in ("id", "Id")), None)


def _id_text(cls: Any, name: str, value: Any) -> str:
    """An id as one text, once it is of its field's type: ``" 1"`` is 1 for a number, and ``1.0`` is not ``"1"`` for a text."""
    types = {t for hint in (getattr(f, "type", None) for f in fields_of(cls) if f.name == name) for t in (get_args(hint) or (hint,))}
    said = str(value).strip()
    if value is None or isinstance(value, bool) or not said:
        return text_of(value)
    if types & {int, float, Decimal}:
        try:
            return text_of(Decimal(said))
        except ArithmeticError:
            return text_of(value)
    if UUID in types:
        try:
            return str(UUID(said))
        except ValueError:
            return text_of(value)
    return str(value) if str in types and isinstance(value, (str, int, float, Decimal)) else text_of(value)


def _says(value: Any, was: Any) -> bool:
    """Whether a form still says what it was drawn with: two texts are compared as they are ("01" is not "1")."""
    return value == was if isinstance(value, str) and isinstance(was, str) else text_of(value) == text_of(was)


def _inside(shown: Any, key: str) -> Any:
    """What the form of an object was drawn with for one of its fields, or of the objects inside it (``address-city``)."""
    for name in key.split("-"):
        shown = shown.get(name) if isinstance(shown, Mapping) else None
    return shown


def _is_a_record(f, cls: Any, name: str) -> bool:
    """Whether something says that the object of a field is a record of its own, that others may have too."""
    from mateu_ui.uidl import GeneratedValue, Lookup

    return f.has(Lookup) or any(one.name == name and one.has(GeneratedValue) for one in view_fields(cls))


def _is_there(mapper, held: Any, name: str) -> bool:
    """Whether the record that is being edited has an object there: one that says which it is, or anything of its own."""
    if held is None or creating.get() is not False:
        return False
    cls, fresh = type(held), made(type(held))
    return any(
        text_of(value := getattr(held, one.name, None)) != "" and (one.name == name or text_of(value) != text_of(getattr(fresh, one.name, None)))
        for one in view_fields(cls) if one.name == name or theirs(mapper, one, cls)
    )


def in_part(mapper, f, held: Any, incoming: dict) -> bool:
    """Whether what came in the place of an object that is no record of its own leaves out something that one has and the
    caller can see and edit: to save it would empty it, and nobody asked for that. A record may say only its id."""
    cls = type(held)
    if (name := _id_of(cls)) is None or not _is_there(mapper, held, name) or _is_a_record(f, cls, name):
        return False
    return any(
        one.name != name and _own(mapper, one, cls) and text_of(getattr(held, one.name, None)) != ""
        and not any(key == camel_case(one.name) or key.startswith(camel_case(one.name) + "-") for key in incoming)
        for one in view_fields(cls)
    )


def _offered(mapper) -> Iterator[list]:
    """The objects that each one who is asked offers for the field that is being bound, as the server has them."""
    hosts, path = offering.get()

    def values(options: list) -> Iterator[Any]:
        for option in options:
            yield option.value
            yield from values(option.children)

    for host in hosts:
        for name in dict.fromkeys((path[:-1], path[:-1].rpartition("-")[2])):
            yield list(values(mapper.offered_options(host, name)))


def _unnamed(mapper, f, cls: Any, sent: Any) -> Callable[[Any], bool] | None:
    """What tells whether an object is the one that ``sent`` is, for the field whose user picks one from a list, when they
    can't see its id: they are not told it, and don't say it. None when ``sent`` is not that."""
    from mateu_ui.uidl import Lookup

    ids = [one for one in fields_of(cls) if one.name == _id_of(cls)]
    if not f.has(Lookup) or not isinstance(sent, dict) or action_guard.server_says.get() or any(mapper._permitted(one) for one in ids):
        return None
    said = {k: v for k, v in sent.items() if not str(k).startswith("_") and k not in {camel_case(one.name) for one in ids}}

    def same(one: Any) -> bool:
        shown = mapper.readable(one)
        known = [k for k in said if k in shown] if isinstance(shown, dict) else []
        return bool(known) and all(_says(said[k], shown[k]) for k in known)

    return same if any(text_of(v) != "" for v in said.values()) else None


def _found(mapper, cls: Any, same: Callable[[Any], bool]) -> list:
    """Those offered that are the ``same``, as the server has them: only when it is one, that is the one that was picked."""
    for options in _offered(mapper):
        if found := [one for one in options if isinstance(one, cls) and same(one)]:
            return found
    return []


def _has_something(held: Any) -> bool:
    """Whether an object says more than a new one of its class."""
    fresh = made(type(held))
    return any(
        text_of(value := getattr(held, one.name, None)) != "" and text_of(value) != text_of(getattr(fresh, one.name, None))
        for one in fields_of(type(held))
    )


def picked_rows(mapper, f, row_type: Any, posted: list[dict], stored: list) -> list:
    """The ones of a list that were picked by a user who can't see their ids, as the server has them: one that was there
    says its number, or the same as one of them. None for the others; refused when nothing says which one it is."""
    from mateu_ui.uidl import UserFacingException

    from .validation import _label

    out: list[Any] = [None] * len(posted)
    for row, raw in enumerate(posted):
        same = _unnamed(mapper, f, row_type, raw) if raw.get("_rowNumber") in (None, "") else None
        if same is None or any(same(one) for one in stored):
            continue
        found = _found(mapper, row_type, same)
        out[row] = found[0] if len(found) == 1 else None
        if out[row] is None and stored and keeps_from_them(mapper, row_type, stored):
            raise UserFacingException(not_found(_label(f)))
    return out


def not_found(name: str) -> str:
    """The refusal when nothing says which one of a list was picked."""
    return f"{name} could not be found. Nothing was saved."


def said_of(mapper, f, held: Any, state: dict, key: str, incoming: dict | None) -> tuple[Any, str]:
    """What a request says of the ONE object a field holds, and which one that is: "same", the one there is; "another",
    chosen by its id, which is another object and comes whole, with nothing of the one before; "none", taken away. The
    fields of its form travel beside the object (``customer-name``): where they still say what there was, the object that
    came in its place is what was changed. "picked": the object itself, and what stands beside it (:func:`_found`);
    "not found": nothing says which one was picked. "only its id": the form of the one there was says another id, and all the rest it
    shows is still of the one before."""
    prefix = key + "-"
    beside = {k[len(prefix):]: v for k, v in state.items() if isinstance(k, str) and k.startswith(prefix) and len(k) > len(prefix)}
    shown = mapper.readable(held if held is not None else made(f.type)) or {}
    of = type(held) if held is not None else f.type
    name = _id_of(of)
    now = _id_text(of, name, getattr(held, name, None)) if name else ""
    typed = _id_text(of, name, beside.get(camel_case(name))) if name else ""
    # without its id, an object is the one there was; but for one picked from a list whose ids the user can't see
    same_as = _unnamed(mapper, f, of, state.get(key))
    if same_as is not None and not (held is not None and same_as(held)):
        if len(found := _found(mapper, f.type, same_as)) == 1:
            changed = {k: v for k, v in beside.items() if text_of(v) != "" and not _says(v, _inside(shown, k))}
            if creating.get() is None:
                # a page draws the object and its inputs with the same: what differs was typed, but when they all are still
                # those of the one there was
                left = all(_says(v, _inside(shown, k)) for k, v in beside.items())
                changed = {} if left else {k: v for k, v in beside.items() if not _says(v, _inside(state[key], k))}
            return (found[0], changed), "picked"
        # the state of a page may say of none that it was edited, and drawn again
        if (found or creating.get() is not None) and held is not None and _has_something(held) and keeps_from_them(mapper, f.type, held):
            return None, "not found"

    def same(incoming: dict | None) -> tuple[dict | None, str]:
        """The one there is, with the id it has: neither another way of writing it nor a blank takes it away. Where nothing
        says it is a record of its own, and nothing of it is kept from the caller, its id can be cleared as any other field."""
        if incoming is None or name is None or creating.get() is True or now in ("", "0") or camel_case(name) not in incoming:
            return incoming, "same"
        stays = (said := _id_text(of, name, incoming[camel_case(name)])) == now
        if said in ("", "0"):
            stays = keeps_from_them(mapper, f.type, held) or (
                creating.get() is False and (_is_a_record(f, of, name) or camel_case(name) not in beside or typed not in ("", "0"))
            )
        return ({k: v for k, v in incoming.items() if k != camel_case(name)} if stays else incoming), "same"

    taken = key in state and (state[key] is None or state[key] == "")
    if taken:
        old = all(text_of(v) == "" or _says(v, _inside(shown, k)) for k, v in beside.items())
        if old:
            return (None, "none") if creating.get() is not None and held is not None else same(incoming)
    nested = state.get(key)
    if (isinstance(nested, dict) or taken) and creating.get() is not None:
        # in a save, what there is says what the form was drawn with: of the two ways, the one that was changed counts
        incoming = {**(nested or {}), **{k: v for k, v in beside.items() if not _says(v, _inside(shown, k))}}
    if incoming is None or name is None:
        return incoming, "same"
    wanted = _id_text(of, name, incoming.get(camel_case(name)))
    # an object that does not say which it is, is the one there was
    said = _id_text(of, name, nested.get(camel_case(name))) if isinstance(nested, dict) else ""
    had = said if said not in ("", "0") else now
    if creating.get() is not None and typed not in ("", "0", now, had) and (had not in ("", "0") or _is_there(mapper, held, name)):
        if _is_a_record(f, of, name):
            return incoming, "only its id"
        # nothing says it is a record of its own: its id is one more field of the record that has it (a passport's number)
        if held is not None and keeps_from_them(mapper, f.type, held):
            return incoming, "half"
        # taken away, and another in its place: nothing of the one before is part of it
        return incoming, "another" if taken else "same"
    if isinstance(nested, dict) and typed in ("", "0", now) and said not in ("", "0", now):
        incoming, wanted = {**nested, **{k: v for k, v in beside.items() if text_of(v) != "" and not _says(v, _inside(shown, k))}}, said
    # a page is made anew on each request: what it has before it is bound may have no id yet
    if wanted in ("", "0", now) or (creating.get() is None and now in ("", "0")):
        return same(incoming)
    return incoming, "another"


def _alike(known: dict[str, str], rows: list[dict[str, str]]) -> list[int]:
    return [
        i for i, texts in enumerate(rows)
        if (common := known.keys() & texts.keys()) and all(known[k] == texts[k] for k in common)
    ]


def made(cls: Any) -> Any:
    """An object of the class as the server makes it; None when it asks for values."""
    try:
        return cls()
    except Exception:  # noqa: BLE001 - nothing to take its defaults from
        return None


def says_nothing(mapper, state: dict, cls: Any) -> bool:
    """Whether ``state`` is what the form of an object that is not there is drawn with: its class's defaults."""
    shown = mapper.readable(made(cls))
    if not isinstance(shown, dict):
        return False
    said = {str(k): v for k, v in state.items() if not str(k).startswith("_")}

    def drawn(key: str) -> Any:
        at: Any = shown
        for step in key.split("-"):
            at = at.get(step) if isinstance(at, dict) else None
        return at

    return bool(said) and all(text_of(value) == text_of(drawn(key)) or not value for key, value in said.items())


def shut_in(mapper, stored: list, row_type: Any) -> frozenset:
    """What the rows there keep from the caller, whatever class a new one is of."""
    return frozenset(
        camel_case(f.name) for cls in {row_type, *(type(row) for row in stored)} for f in fields_of(cls)
        if not theirs(mapper, f, cls)
    )


def _left_as_they_were(mapper, raw: Any, stored: list) -> list:
    """The stored list each one of ``raw`` still is, when it says the same as only that one; None for the others."""
    said = [text_of(mapper.readable(one)) for one in stored]
    asked = [text_of(one) for one in raw]
    return [stored[said.index(text)] if said.count(text) == 1 == asked.count(text) else None for text in asked]


def laid(mapper, raw: Any, hint: Any, held: Any, name: str, into: Any, shut: frozenset = frozenset(), like: bool = False) -> Any:
    """``raw`` of a type no form of its own binds (a map, a list in a list, a tuple), with what the caller may not
    change as the server has it: in ``held``, or by default in what is new. An object of the server stays one, of
    the class it is, and what is new beside it (``like``) is one too; anything else keeps the shape it came in.
    ``into(object, raw, shut)`` binds one."""
    from mateu_ui.uidl import UserFacingException

    args = [a for a in get_args(hint) if a is not Ellipsis]
    origin = get_origin(hint)
    if origin is not None and type(None) in args:  # an optional one is what it is when it is there
        rest = [a for a in args if a is not type(None)]
        return laid(mapper, raw, rest[0], held, name, into, shut, like) if len(rest) == 1 else raw
    if isinstance(raw, dict) and (origin in (dict, Mapping) or hint is dict or isinstance(held, Mapping)):
        inner = args[1] if len(args) > 1 else None
        before = {str(k): v for k, v in held.items()} if isinstance(held, Mapping) else {}
        beside = has_objects(before)
        return {k: laid(mapper, v, inner, before.get(str(k)), name, into, shut, beside) for k, v in raw.items()}
    if isinstance(raw, (list, tuple)):
        inner = args[0] if args else None
        stored = list(held) if isinstance(held, (list, tuple, set, frozenset)) else []
        beside = like or has_objects(stored)
        if raw and all(isinstance(r, dict) for r in raw) and not any(isinstance(s, (Mapping, list, tuple)) for s in stored):
            cls = next(iter(_types_in(inner)), None) or (type(stored[0]) if stored else None)
            over = rows_over(mapper, list(raw), stored, cls, name)
            new = shut | shut_in(mapper, stored, cls)
            return [laid(mapper, r, inner, o, name, into, shut if o is not None else new, beside) for r, o in zip(raw, over)]
        if (
            stored and len(raw) != len(stored) and any(isinstance(r, (list, tuple, dict)) for r in raw)
            and (keeps(mapper, hint, held) or _of_several_classes(hint, held))
        ):
            # a list in a list has nothing to be told by but its place
            if keeps_from_them(mapper, hint, held) or _of_several_classes(hint, held):
                if saving.get() is not False:
                    raise UserFacingException(rows_unclear(name))
                _unclear_in_a_page(next((c for c in (*_types_in(hint), *map(type, stored))), None))
            stored = _left_as_they_were(mapper, raw, stored)
        return [laid(mapper, r, inner, stored[i] if i < len(stored) else None, name, into, shut, beside) for i, r in enumerate(raw)]
    if not isinstance(raw, dict):
        return raw
    cls = type(held) if held is not None else next(iter(_types_in(hint)), None)
    mine = held if held is not None else made(cls)
    if mine is not None and (held is not None or like) and fields_of(type(mine)):
        mine = copy.copy(mine)
        into(mine, raw, shut | fixed_in(type(mine), held is None))
        return mine
    out = dict(raw)
    for f in fields_of(cls):
        key = camel_case(f.name)
        now = getattr(mine, f.name, None)
        if key in shut or not theirs(mapper, f, cls) or _no_forms(f, cls, held is None):
            out.pop(f.name, None)
            out[key] = copy.deepcopy(now)
        elif isinstance(out.get(key), (dict, list)):
            out[key] = laid(mapper, out[key], f.type, now, name, into)
    return out
