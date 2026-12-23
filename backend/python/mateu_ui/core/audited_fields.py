"""What of an audit trail its reader may see: an entry about a field they may not see is left out
whole, before the page, the groups and the totals are made of the rest. The other backends do the same."""

from __future__ import annotations

import logging
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field, replace
from typing import Any, get_args

from mateu_ui.uidl import Creatable, Editable, EditableView, Label, ListingData, Navigable

from .naming import camel_case, humanize
from .nested_forms import is_nested_form_type
from .reflection import view_fields
from .yaml_access import hidden_of, yaml_hidden

log = logging.getLogger("mateu.sync")

#: How many entries are asked for at a time, and at most (and in how many calls), of a trail the
#: application pages itself.
STEP = 500
MOST = 10_000
CALLS = 200
_DEEPEST = 5


_PARTS = re.compile(r"(?:[^\w]|_)+")


def _raw(name: Any) -> str:
    return re.sub(r"\s+", " ", str(name)).strip().lower()


def _plain(name: str) -> str:
    """A name as it is compared: its letters and digits, without case."""
    return _PARTS.sub("", name).lower()


@dataclass(eq=False)
class _Field:
    """A field of the records of a trail: what it is called, and the fields inside it."""

    names: set[str]
    hidden: bool
    within: list[_Field] = field(default_factory=list)


@dataclass
class KeptFields:
    """The fields of the records of a trail, and which of them the caller may not see."""

    fields: list[_Field] = field(default_factory=list)
    #: what the hidden ones and the others are called, as written
    hidden: set[str] = field(default_factory=set)
    shown: set[str] = field(default_factory=set)
    any: bool = False
    _said: dict[str, bool] = field(default_factory=dict)

    def hold(self, name: Any) -> bool:
        """Whether what an entry says it is about is a field the caller may not see, or is inside one."""
        if not name:
            return False
        text = str(name)
        if text not in self._said:
            self._said[text] = self._about_hidden(text)
        return self._said[text]

    def _about_hidden(self, text: str) -> bool:
        """The text is read as a path through the fields. A position or a key in a list, or something
        before the first name, may be skipped: the reading that skips least says what it is about. Of
        two that skip the same, a whole name goes before the start of one, and a hidden one before
        another."""
        raw = _raw(text)
        if raw in self.hidden or raw in self.shown:
            return raw in self.hidden
        name, cuts, starts, last = "", set(), {0}, 0
        for m in _PARTS.finditer(text):
            name += text[last:m.start()].lower()
            last = m.end()
            mark = re.sub(r"[\s_]", "", m.group())
            if mark:
                cuts.add(len(name))
                if mark != "-" or len(m.group()) > 1:
                    starts.add(len(name))
        name += text[last:].lower()
        end = len(name)
        readings: list[tuple[int, int]] = []
        been: dict[tuple[int, int], int] = {}

        def read(fields: list[_Field], at: int, skipped: int) -> None:
            if been.get((id(fields), at), skipped + 1) <= skipped:
                return
            been[id(fields), at] = skipped
            for f in fields:
                for called in f.names:
                    if not name.startswith(called, at):
                        continue
                    to = at + len(called)
                    if to == end:
                        readings.append((skipped, 0 if f.hidden else 1))
                        continue
                    if f.hidden and to in cuts:
                        readings.append((skipped, 2))
                    if f.within:
                        digits = to
                        while digits < end and name[digits].isdigit():
                            digits += 1
                        after = {to, digits} | ({cut for cut in cuts if cut > to} if to in cuts else set())
                        for go_on in after:
                            read(f.within, go_on, skipped + go_on - to)

        for start in starts:
            if start < end:
                read(self.fields, start, start)
        return bool(readings) and min(readings)[1] != 1


def _class_of(type_: Any) -> type | None:
    if is_nested_form_type(type_):
        return type_
    return next((found for arg in get_args(type_) if (found := _class_of(arg)) is not None), None)


def record_classes(cls: type) -> list[type]:
    """The audited view's class and those of the records it shows."""
    from .mapper._common import _generic_class, capability_class, crud_element_type, listing_row_type

    records = [cls, crud_element_type(cls), listing_row_type(cls)]
    records += [capability_class(cls, c) for c in (Navigable, Editable, Creatable)]
    if issubclass(cls, EditableView):
        records += [_generic_class(cls, EditableView, 0), _generic_class(cls, EditableView, 1)]
    return list(dict.fromkeys(c for c in records if c is not None))


def fields_kept_from(mapper, classes: Iterable[type]) -> KeptFields:
    """The fields of ``classes`` with their names (id, and label in every language of the catalogue),
    and which the caller may not see. A hidden field inside another counts by its name alone too,
    unless one they may see has it."""
    classes = list(classes)
    noted = {_plain(name) for name in yaml_hidden.get()}
    for cls in classes:
        noted |= {_plain(name) for name in mapper.unreadable(cls)}
        noted |= {_plain(name) for name in (hidden_of.get() or {}).get(cls, ())}
    noted.discard("")
    out = KeptFields([_Field({name}, True) for name in sorted(noted)])
    inner: list[tuple[_Field, set[str]]] = []
    seen: set[str] = set()

    def walk(cls: type, into: list[_Field], path: str, hidden: bool, above: tuple) -> None:
        for f in view_fields(cls):
            at = path + camel_case(f.name)
            unseen = hidden or not mapper._permitted(f) or _plain(at) in noted
            label = f.marker(Label).value if f.has(Label) else humanize(f.name)
            texts = {str(text) for text in (f.name, camel_case(f.name), label, *_labels(mapper, label)) if text}
            node = _Field({_plain(text) for text in texts} - {""}, unseen)
            into.append(node)
            if unseen and path:
                inner.append((node, texts))
            elif unseen:
                out.hidden.update(map(_raw, texts))
            elif not path:
                seen.update(node.names)
                out.shown.update(map(_raw, texts))
            nested = _class_of(f.type)
            if nested is not None and nested not in above and len(above) <= _DEEPEST:
                walk(nested, node.within, f"{at}-", unseen, (*above, nested))
            out.any = out.any or unseen

    for cls in classes:
        walk(cls, out.fields, "", False, (cls,))
    for node, texts in inner:
        out.fields.append(_Field(node.names - seen, True, node.within))
        out.hidden.update({_raw(text) for text in texts} - out.shown)
    out.any = out.any or bool(noted)
    return out


def _labels(mapper, label: str) -> set[str]:
    """The label as every reader reads it: the caller may read the trail in any language."""
    said = {label, mapper.T(label)}
    if mapper.translator:
        said.add(mapper.translator.translate(label))
    if mapper.translations is not None:
        said |= {text for each in list(said) if each for text in mapper.translations.in_every_language(each)}
    return said


def visible_trail(read: Callable[[Any], Any], kept: KeptFields, pageable, of: str) -> Any:
    """What ``read(pageable)`` answers, for a caller some fields are kept from. A trail the application
    pages is read from its start and paged here: its own total and pages count entries whose existence
    is not this caller's to know."""
    if not kept.any:
        return read(pageable)

    def visible(rows) -> list:
        return [entry for entry in rows if not kept.hold(entry.field)]

    everything: list = []
    before: list = []
    page, step, total = 0, STEP, 0
    while True:
        found = read(replace(pageable, page=page, size=step))
        if not isinstance(found, ListingData):
            return visible(found or [])
        if found.total_elements is None:
            return ListingData(visible(found.rows))
        rows, total = list(found.rows), found.total_elements
        if not rows or [vars(entry) for entry in rows] == [vars(entry) for entry in before]:
            break  # one that answers the same whatever the page has said it all
        everything += rows
        before = rows
        if len(rows) < step and len(everything) == total:
            break  # its total is not to be trusted while it answers full pages, or more than it says
        if page == 0 and len(rows) < step:
            step = len(rows)  # it answers no more than these at a time: the next ones start after them
        if len(everything) >= MOST or page + 1 >= CALLS:
            log.warning(
                "%s: the history was read up to its entry %d: a caller who may not see every field gets none after it",
                of, len(everything),
            )
            total = 0
            break
        page += 1
    if len(everything) < total:
        log.warning("%s: the history answered %d entries of the %d it says it has", of, len(everything), total)
    mine = visible(everything)
    size = pageable.size if pageable.size > 0 else max(len(mine), 1)
    start = max(pageable.page, 0) * size
    return ListingData(mine[start:start + size], total_elements=len(mine), page_size=size)
