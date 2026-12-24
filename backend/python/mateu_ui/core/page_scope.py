"""THE place where the state a request brings is bound to a page object, and what a page says a list it
embeds is about.

``scope_seals`` binds a list to the page that drew it. The page itself is drawn from a request too: its
address (``/bookings/7``) and the state the browser holds, which used to win over the address — so a
request for ``/bookings/7`` naming another booking in its state drew the page, and sealed its lists, for
that other booking, while whoever checked the address had seen 7. For the fields of a page that say what
a list it embeds is about (:func:`feeding`), and only for those, a value is taken from the first of:

- the page's own seal (``_pageSeal``, in the state the server answered): what the server itself set, for
  this caller; over the address only when the page was drawn at this address;
- the address: the path parameters of the route;
- a field the user can edit: the request — it is what the user typed;
- a field the user cannot edit (``ReadOnly()``, ``Hidden()``): what the page itself says, else the
  query string. When neither says anything and the request claims a value, the request is refused: a list
  with no parent may list all.

No kind of page can forget it, for it is not theirs to remember:

- the rule is applied by the binder itself (:func:`bind`, behind ``bind_state``), whoever calls it: a
  plain view, a wizard, a master-detail, an editable view, a crud's record, a list's own fields
  (:func:`bind_list`);
- a list is sealed only for a page object that came through here (:func:`vouched`): bound by
  :func:`bind`, loaded by the application's store (:func:`from_server`), or built by the page
  (:func:`built`). A page made any other way draws its lists without a seal, and they answer 403;
- and only while the page AGREES (:class:`Bound`): the page's own code may make a list about any of its
  fields, whatever its name, so nothing the user cannot edit and nothing the address names may hold a
  value of the request that neither the address, nor the page's seal, nor the page itself says.
"""

from __future__ import annotations

import contextvars
import hashlib
import inspect
import json
import logging
from contextlib import contextmanager
from contextvars import ContextVar
from decimal import Decimal
from enum import Enum
from typing import Any

from . import editable_now, nested_forms, scope_seals, subresources
from .action_guard import server_says
from .naming import camel_case
from .reflection import view_fields
from .registry import normalize, type_name

from mateu_ui.uidl.messages import UserFacingException

log = logging.getLogger(__name__)

#: The refusal when nobody can say what the page says.
_RELOAD = "This page is out of date. Reload it and try again."

#: The state key a page's seal travels under.
PAGE_SEAL = "_pageSeal"

_log = logging.getLogger("mateu.security")

_cache: dict[type, tuple[str, ...]] = {}


class Request:
    """What the binder knows of the request in flight, and the page objects it vouches for."""

    def __init__(self, mapper, rq, address: dict[str, Any], query: dict[str, Any]):
        self.mapper = mapper
        self.route = rq.route
        self.sent = dict(rq.component_state or {})
        self.loading = not rq.action_id
        #: a page built with nothing from the request: all it has is its address
        self.by_address = False
        self.address = address
        self.query = query
        #: page objects bound here, or made by the server
        self.known: list[Any] = []
        #: the pages bound from this request's state (not records)
        self.pages: list[Bound] = []
        #: the records creation forms start from: not stored yet
        self.blank: list[Any] = []
        #: every record a crud or a listing draws, stored or not
        self.records: list[Any] = []
        #: those of them rebuilt from the request
        self.rebuilt: list[Any] = []
        self.address_at: Any = None
        #: the stored record this request is of, and whether nothing of it can be edited there
        self.record: Any = None
        self.whole = False
        self._locks: dict[Any, dict[str, bool]] = {}
        #: what is locked of a class elsewhere than in it: by a layout, or by a business component
        self.locked_elsewhere: Any = None
        #: what the list this request is of was given: by the page it is embedded in, or by its address
        self.given: dict[str, Any] = {}
        #: the page, when no object of it could be made of this request: nobody says what is its own
        self.unbound: type | None = None

    def locks(self, cls: type) -> dict[str, bool]:
        """What is declared of every simple field of ``cls``, for this request's caller."""
        from .mapper.crud_modes import current_mode

        at = cls, current_mode()
        if at not in self._locks:
            found = editable_now.locks(self.mapper, cls)
            elsewhere = {*(self.locked_elsewhere(cls) if self.locked_elsewhere is not None else ())}
            found.update((key, True) for key in found if key.split("-", 1)[0] in elsewhere)
            self._locks[at] = found
        return self._locks[at]

    @classmethod
    def alone(cls, other: Request) -> Request:
        """The same address, with nothing said by the request."""
        made = object.__new__(cls)
        made.mapper, made.route, made.address, made.query = other.mapper, other.route, other.address, other.query
        made.sent, made.loading, made.known, made.pages, made.blank = {}, True, [], [], []
        made.records, made.rebuilt = [], []
        made.by_address = True
        made.record, made.whole, made._locks, made.unbound = None, False, other._locks, None
        made.locked_elsewhere, made.given = other.locked_elsewhere, {}
        return made


_request: ContextVar[Request | None] = ContextVar("mateu_page_binding", default=None)


def asking() -> Any:
    """The mapper of the request in flight, which knows its user; None outside one."""
    current = _request.get()
    return current.mapper if current is not None else None


@contextmanager
def request(mapper, rq, address_at, query: dict[str, Any], locked_elsewhere: Any = None):
    """The request whose state is bound from here on. ``address_at(route, type)``: what an address says."""
    token = _request.set(Request(mapper, rq, address_at(rq.route, rq.server_side_type), query))
    current = _request.get()
    current.address_at = address_at  # type: ignore[union-attr]
    current.locked_elsewhere = locked_elsewhere  # type: ignore[union-attr]
    try:
        yield
    finally:
        _request.reset(token)


def checked(state: dict[str, Any], but: tuple[str, ...] = ()) -> dict[str, Any]:
    """``state`` — a request's, with whatever its parameters or its rows laid over it — with every field the
    request may not decide as the page says it. What the server does on a page's behalf (a proxied call, the
    re-check of an action's ``enabled_when``) reads this, never the request. ``but``: left as they are."""
    current = _request.get()
    if current is None:
        return state
    out = dict(state)
    if current.unbound is not None:
        code = editable_now.by_code(current.unbound)
        if any((locked or code) and _from(out, key) not in _NOTHING for key, locked in current.locks(current.unbound).items()):
            raise UserFacingException(_RELOAD)
    # a page with no object of its own (a definition) still has an address
    said = dict(current.address) if not current.pages else {}
    said.update(current.given)
    for page in current.pages:
        said.update(page.checked(current))
    if (record := record_of()) is not None:
        from .mapper.crud_modes import crud_form_mode

        with crud_form_mode("edit"):
            locks = editable_now.locks(current.mapper, type(record), record)
        said.update((key, _wire(_at(record, key))) for key, locked in locks.items() if locked or current.whole)
    for key, value in said.items():
        if key not in but:
            _lay(out, key, value)
    return out


def seen(state: dict[str, Any]) -> dict[str, Any]:
    """``state`` without what this request's caller may not see: for a text they are shown."""
    current = _request.get()
    if current is None or current.mapper is None:
        return state
    out = dict(state)
    record = record_of()
    for shown in (*(page.page for page in current.pages), *((record,) if record is not None else ())):
        for key in editable_now.unseen(current.mapper, type(shown)):
            _lay(out, key, None)
    return out


def unbound(cls: type) -> None:
    """No page of ``cls`` could be made of this request."""
    current = _request.get()
    if current is not None:
        current.unbound = cls


def of_record(load: Any, *, whole: bool = False) -> None:
    """This request is of the record ``load()`` answers from the store: what the user cannot edit of it
    (``whole``: anything, on a page that edits nothing) is that one's to say. It is loaded once, and only when
    something asks."""
    current = _request.get()
    if current is None:
        return
    found: list[Any] = []

    def once() -> Any:
        if not found:
            found.append(load())
        return found[0]

    current.record, current.whole = once, whole


def of_new(record: Any) -> None:
    """This request is of ``record``, which a creation form is making: what the user cannot edit there is what the
    server's own new record says."""
    current = _request.get()
    if current is not None:
        locks = editable_now.locks(current.mapper, type(record), record)
        current.given.update((key, _wire(_at(record, key))) for key, locked in locks.items() if locked)


def record_of() -> Any:
    """The stored record this request is of; None when it is of none, or the store has it no more."""
    current = _request.get()
    return current.record() if current is not None and current.record is not None else None


def record_gone() -> bool:
    current = _request.get()
    return current is not None and current.record is not None and record_of() is None


def _lay(state: dict[str, Any], key: str, value: Any) -> None:
    """``value`` as what ``state`` says of ``key``, however the request spelled it (nested, flattened with
    dashes or with dots)."""
    for other in [k for k in state if str(k) != key and str(k).replace(".", "-") == key]:
        del state[other]
    step, _, rest = key.partition("-")
    if not rest:
        state[key] = value
        return
    inner = {**(nested_forms.nested_state_of(state, step) or {})}
    _lay(inner, rest, value)
    state[step] = inner


def later(draw):
    """``draw``, called once this request is over (an item its task streams): what it draws is still of this
    request, all that is known of it included — its caller, its pages, what they may not read. The one way
    to draw a view outside its request."""
    from . import progress

    request = contextvars.copy_context()

    def alone(*args):
        # a task it answers has no stream of its own to go to: it runs to its end
        progress.pending_streams.set(None)
        return draw(*args)

    # a copy each time: what one item sets is not the next one's, and two threads may draw at once
    return lambda *args: request.copy().run(alone, *args)


def address() -> dict[str, Any]:
    """What the address of this request says, by name."""
    current = _request.get()
    return dict(current.address) if current is not None else {}


def from_server(made: Any) -> Any:
    """``made``, which the application's store loaded: the lists it embeds may be sealed for what it says.
    Never for an object filled from the request, nor for one a page built (:func:`built`)."""
    current = _request.get()
    if current is not None and made is not None:
        current.known.append(made)
    return made


def blank(made: Any) -> Any:
    """``made``, the record a creation form starts from: the server's own, and not stored yet — a list it
    embeds has no parent, so it is empty and its store is never asked (:func:`no_parent`)."""
    current = _request.get()
    if current is not None:
        current.blank.append(made)
    return drawn_record(made)


def on_screen(made: Any, *, unsaved: bool = False) -> None:
    """``made``, rebuilt from the request, is the record its action runs on: what the action builds is about it.
    Not vouched for: that is the binder's to say."""
    current = _request.get()
    if current is not None:
        current.records.append(made)
        current.rebuilt.append(made)
        if unsaved:
            current.blank.append(made)


def drawn_record(made: Any) -> Any:
    """``made``, a record the framework draws: whoever its lists are of, it says it."""
    current = _request.get()
    if current is not None and made is not None:
        current.records.append(made)
    return from_server(made)


#: What a list has no parent for: its record is not stored yet; its page gives it one, and it is empty.
NOT_STORED, NO_PARENT = "new", "none"


def no_parent(host: Any, island: type, scope: dict[str, Any]) -> str | None:
    """Why the list ``island`` that ``host`` embeds has no parent: it is empty then, and its store is never
    asked. ``host`` is the list itself when a page's own code built it. None for a list that has one, for one
    its page gives none (a list of its own), and for one whose parent the user can still choose."""
    current = _request.get()
    if current is None:
        return None
    if _of_no_stored_record(current, host, scope):
        return NOT_STORED
    page = host
    if isinstance(host, island):
        # what is on screen: the page of this request, else the record it is of
        shown = [bound.page for bound in current.pages] or current.records
        if not shown:
            return None
        page = shown[-1]
    given = _given(current, page, island)
    # a `context` names the parents: what else the page says under a name of the list's is a filter, not one
    declared = [g for g in given if g[1]]
    given = declared or given
    of_record = any(_holds(made, page, set()) for made in current.records)
    unstored = any(_holds(made, page, set()) for made in current.blank)
    sources = {target: source for target, _, _, source in given}

    def empty(target: str) -> bool:
        value = scope.get(target)
        if value == 0 and not isinstance(value, bool):
            # a number nobody set is often its default: a real one when the address or the store gave it
            return sources.get(target, target) not in current.address and not (of_record and not unstored)
        return value in _NOTHING

    counting = [g for g in given if of_record or g[2]]
    # a record not stored yet has nothing to give what a `context` names, even when another field says something
    if unstored and any(explicit and empty(target) for target, explicit, _, _ in counting):
        return NOT_STORED
    if isinstance(host, island) or not any(f.type is island and subresources.is_subresource(f) for f in view_fields(type(page))):
        # a list the page's code builds has no `context` to say which field its parent goes in
        values = _fixed_on_screen(current, page, of_record)
        if any(_canonical(scope.get(name)) in values for name in scope_seals.simple_own_fields(island)):
            return None  # it was handed what is on screen
        # ...and what the page says under the same name, and the list does not, was not handed over
        sources = {t: source for t, source in sources.items() if not (empty(t) and _canonical(_at(page, source)) not in _NO_VALUE)}
        counting = [g for g in counting if g[0] in sources]
    named = {*sources} if declared else {*sources, *(current.address.keys() & scope_seals.simple_own_fields(island))}
    return NO_PARENT if counting and all(empty(target) for target in named) else None


#: What names nobody, as text.
_NO_VALUE = ("", "0", "0.0", "None", "False", "false")


def _fixed_on_screen(current: Request, page: Any, of_record: bool) -> set[str]:
    """What is on screen and the user cannot have typed, as text: what the address says, what the page says of
    the fields they cannot edit, the record as the store has it."""
    said = list(current.address.values())
    if of_record and (current.record is not None or not any(made is page for made in current.rebuilt)):
        stored = record_of() if current.record is not None else page
        said += [_at(stored, key) for key in current.locks(type(stored))] if stored is not None else []
    else:
        said += [_at(page, key) for key, locked in _locks_of(current, page).items() if locked]
    return {text for value in said if (text := str(_canonical(value) or "")) not in _NO_VALUE}


def _locks_of(current: Request, page: Any) -> dict[str, bool]:
    """Every simple field of ``page``, and whether the user cannot edit it: as the server's own page says of
    one bound from the request, and as it says itself of one the server made."""
    bound = next((b for b in current.pages if b.page is page), None)
    return bound.locks() if bound is not None else editable_now.locks(current.mapper, type(page), page)


def _given(current: Request, page: Any, island: type) -> list[tuple[str, bool, bool, str]]:
    """What ``page`` gives ``island``: the list's field, whether a ``context`` names it, whether the user cannot
    edit where it comes from, and where that is."""
    fields = {camel_case(f.name): f for f in view_fields(type(page)) if not subresources.is_orchestrator(f.type)}
    names = scope_seals.simple_own_fields(island)

    locks = _locks_of(current, page)

    def fixed(name: str) -> bool:
        return name in current.address or locks.get(name, False)

    given = {name: (name, False, fixed(name), name) for name in fields if name in names}
    for f in view_fields(type(page)):
        marker = subresources.marker_of(f) if f.type is island else None
        for binding in (marker.context if marker is not None else None) or ():
            target, _, source = binding.partition("=")
            source = camel_case((source or target).strip())
            if source in fields:
                given[target.strip()] = (target.strip(), True, fixed(source), source)
    return list(given.values())


def _of_no_stored_record(current: Request, host: Any, scope: dict[str, Any]) -> bool:
    """Whether the list ``host`` embeds is about a record that is not stored yet: a creation form's, when
    nothing says whose list it is, or only the id the form was just given does."""
    from mateu_ui.uidl.markers import GeneratedValue

    record = next((made for made in current.blank if _holds(made, host, set())), None)
    if record is None:
        return False
    given = {
        str(value) for f in view_fields(type(record))
        if (camel_case(f.name) == "id" or f.has(GeneratedValue)) and (value := getattr(record, f.name, None)) not in _NOTHING
    }
    said = [str(value) for value in scope.values() if value not in _NOTHING]
    return not said or any(value in given for value in said)


def built(view: Any) -> Any:
    """``view``, which a page built in its own code (an ``EmbeddedView``, what an action returned): vouched
    for as its page is."""
    from mateu_ui.uidl.components import Component

    # a component is no page: what it embeds is checked where it is drawn
    return view if isinstance(view, Component) else from_server(view)


def vouched(host: Any) -> bool:
    """Whether what ``host`` says may be sealed: it, or the page object that holds it, came through here, and
    the pages of this request agree. Outside a request there is nobody to distrust."""
    current = _request.get()
    if current is None:
        return True
    if not any(_holds(root, host, set()) for root in current.known):
        _log.warning("Not sealing what %s embeds: it was not bound by page_scope", type_name(type(host)))
        return False
    for page in current.pages:
        doubt = page.disagrees(current)
        if doubt is not None:
            _log.warning("Not sealing what %s embeds: only the request says its '%s'", type_name(type(host)), doubt[:60])
            return False
    return True


def _holds(root: Any, wanted: Any, seen: set[int]) -> bool:
    if root is wanted:
        return True
    if id(root) in seen or isinstance(root, (str, int, float, bool, bytes, dict, list, tuple, set, type)):
        return False
    seen.add(id(root))
    try:
        fields = view_fields(type(root))
    except Exception:  # noqa: BLE001 - no view: it holds none
        return False
    return any(
        _holds(value, wanted, seen)
        for f in fields
        if (value := getattr(root, f.name, None)) is not None
    )


def bind(
    values, hooks, instance: Any, state: dict[str, Any] | None, *, record: bool = False, fixed: dict[str, Any] | None = None
) -> None:
    """Binds the request's ``state`` to ``instance``: the ONE way in. ``values(instance, state)`` writes it,
    ``hooks(instance)`` runs the page's own code on it. ``record``: a crud's record, a row, a form's object
    — not the page at the address, whose parameters are not its own; what the user cannot edit keeps what the
    object holds. ``fixed``: what the seal of the page it is embedded in says (``scope_seals``)."""
    current = _request.get()
    if current is None:
        values(instance, state or {})
        hooks(instance)
        return

    def silent(made: Any = None) -> Any:
        """The page as its own code leaves it when neither the request nor its query string says anything
        (and as far as its code gets: one opened by a link may not load without it). ``made``: run what
        fills a page after its hooks on this one."""
        from mateu_ui.uidl import ComponentTreeSupplier, MasterDetailView

        alone = Request.alone(current)
        alone.query = {}
        token = _request.set(alone)
        try:
            if isinstance(made, MasterDetailView):
                made.load()
            elif isinstance(made, ComponentTreeSupplier):
                made.component()
            if made is not None:
                return made
            made = type(instance)()
            if hasattr(instance, "http_request"):
                made.http_request = instance.http_request
            bind(values, hooks, made, {k: v for k, v in (fixed or {}).items() if v is not None}, fixed=fixed)
        except Exception:  # noqa: BLE001 - what it says until then is what it says
            pass
        finally:
            _request.reset(token)
        return made

    def server(says: dict[str, Any]) -> Any:
        """The page as the server builds it when it says ``says`` itself; None when it cannot."""
        token = _request.set(Request.alone(current))
        trusted = server_says.set(True)
        try:
            made = type(instance)()
            if hasattr(instance, "http_request"):
                made.http_request = instance.http_request
            state: dict[str, Any] = {}
            for key, value in says.items():
                _lay(state, key, value)
            values(made, state)
            hooks(made)
            return made
        except Exception as e:  # noqa: BLE001 - whoever cannot say does not unlock
            log.warning("%s could not be built to ask what can be edited of it: %s", type_name(type(instance)), e)
            return None
        finally:
            server_says.reset(trusted)
            _request.reset(token)

    page = Page(current, type(instance), state, record=record, fixed=fixed, silent=silent, server=server)
    before = {key: _at(instance, key) for key in page.guarded}
    token = _put_in.set((instance, frozenset({*page.written(instance, current.loading), *(k for k, v in (fixed or {}).items() if v is not None)})))
    try:
        values(instance, page.state)
    finally:
        _put_in.reset(token)
    if not record:
        # as bound: what the page's code does with it from here on is its own
        current.pages.append(Bound(instance, page, before, values, hooks))
    current.known.append(instance)
    hooks(instance)
    if not record:
        page.check(instance)


class Bound:
    """A page bound from the request, and what of it only the request says."""

    def __init__(self, page: Any, rule: Page, before: dict[str, Any], values, hooks):
        self.page = page
        self.sealed = rule.sealed
        self._rule = rule
        # what the request changed of what the user cannot edit or the address names — emptying it, or
        # switching it off, counts — unless it says just what the server or the address does
        self._loose: dict[str, tuple[Any, Any]] = {}
        for key in rule.guarded:
            value = _at(page, key)
            held = _canonical(value)
            # an empty text where there was nothing is a change too
            changed = held != _canonical(before[key]) or (value is None) != (before[key] is None)
            if (changed or rule.addressed(key)) and not rule.confirmed(key, held):
                self._loose[key] = held, rule.address.get(key)
        self._values, self._hooks, self._fixed = values, hooks, rule.fixed
        self._doubt: str | None | bool = False

    @property
    def unsigned(self) -> bool:
        return self._rule.unsigned

    def locks(self) -> dict[str, bool]:
        return self._rule.locks()

    def checked(self, current: Request) -> dict[str, Any]:
        """What the page says of each field a request may not decide, as the wire says it: what the request
        does when it says just what the server or the address did, else the address, the page's seal, or the
        page itself."""
        if self._rule.unsigned:
            raise UserFacingException(_RELOAD)
        out: dict[str, Any] = {}
        fresh: Any = None
        for key in self._rule.guarded:
            raw = _from(self._rule.state, key)
            if raw == "" and key not in self.sealed:
                raw = None  # emptied says nothing, unless the page itself was signed so
            held = _at(self.page, key)
            if key not in self._loose and raw is not None and (
                _canonical(raw) == _canonical(held) or self._rule.confirmed(key, _canonical(held))
            ):
                out[key] = raw
            elif key in self._rule.address:
                out[key] = self._rule.address[key]
            # what the page's code made of a request that says what the page does not is not the page's
            elif not self._loose and key not in self.sealed:
                out[key] = _wire(held)
            elif key in self.sealed:
                value = self.sealed[key]
                out[key] = None if str(value).startswith(_DIGEST) else value
            else:
                fresh = fresh or self._fresh(current)
                if fresh is None:
                    raise UserFacingException(_RELOAD)
                out[key] = _wire(_at(fresh, key))
        return out

    def disagrees(self, current: Request) -> str | None:
        """The first of its fields only the request says, or None."""
        if self._doubt is False:
            self._doubt = self._find(current)
        return self._doubt  # type: ignore[return-value]

    def _find(self, current: Request) -> str | None:
        fresh: Any = None
        for key, (held, named) in self._loose.items():
            if named is not None:
                return key  # the address says another
            if fresh is None:
                fresh = self._fresh(current)
            if fresh is None or held != _canonical(_at(fresh, key)):
                return key
        return None

    def _fresh(self, current: Request) -> Any:
        """The page as it is at this address when the request says nothing."""
        alone = Request.alone(current)
        token = _request.set(alone)
        try:
            page = type(self.page)()
            if hasattr(self.page, "http_request"):
                page.http_request = self.page.http_request
            bind(self._values, self._hooks, page, {k: v for k, v in self._fixed.items() if v is not None}, fixed=self._fixed)
            return page
        except Exception:  # noqa: BLE001 - a page that cannot say vouches for nothing
            return None
        finally:
            _request.reset(token)


def _canonical(value: Any) -> Any:
    """``value`` as one text whichever side wrote it: typed by the page, or read from the wire."""
    if value is None or value == "":
        return ""
    if isinstance(value, Enum):
        return value.name
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(int(value)) if float(value).is_integer() else str(value)
    if isinstance(value, (str, Decimal)):
        return str(value)
    if isinstance(value, (list, tuple, set)):
        return json.dumps([_canonical(v) for v in value])
    if isinstance(value, dict):
        said = {str(k): _canonical(v) for k, v in value.items() if not str(k).startswith("_")}
        return json.dumps({k: v for k, v in said.items() if v != ""}, sort_keys=True)
    if hasattr(value, "isoformat"):
        return value.isoformat()
    if hasattr(value, "__dict__"):
        return _canonical({camel_case(k): v for k, v in vars(value).items()})
    return str(value)


#: How a value too long for a seal is said in it: by its digest.
_DIGEST = "#sha256:"


def _sealed_form(value: Any) -> Any:
    if not isinstance(value, (dict, list, str)) or (isinstance(value, str) and len(value) <= 100):
        return value
    return _DIGEST + hashlib.sha256(_canonical(value).encode()).hexdigest()


def _wire(value: Any) -> Any:
    if isinstance(value, Enum):
        return value.name
    return value.isoformat() if hasattr(value, "isoformat") else value


def _at(page: Any, key: str) -> Any:
    """The value of the field a dash path names (``section-parentId``)."""
    value = page
    for step in key.split("-"):
        if value is None:
            return None
        value = next((getattr(value, f.name, None) for f in view_fields(type(value)) if camel_case(f.name) == step), None)
    return value


#: The page being bound, and the names whose value in its state the server put there.
_put_in: ContextVar[tuple[Any, frozenset]] = ContextVar("mateu_put_in", default=(None, frozenset()))


def current() -> Request | None:
    """The request in flight; None outside one."""
    return _request.get()


def put_in(instance: Any) -> frozenset:
    """The names of ``instance`` whose value the server put in the state being bound (the address, a seal): it is
    written whatever a definition file says of it, or a list would lose what it is about."""
    page, names = _put_in.get()
    return names if page is instance else frozenset()


def bind_list(instance: Any, state: dict[str, Any] | None, fixed: dict[str, Any] | None) -> None:
    """A crud's or a listing's OWN fields: what the page it is embedded in sealed (``fixed``), else what
    the address names, else (a field that is no page's context) the state its page sent."""
    current = _request.get()
    address = current.address if current is not None else {}
    if current is not None:
        own = subresources.own_fields(type(instance))
        current.given = {**{k: v for k, v in address.items() if k in own}, **scope_seals.sealed(fixed)}
    for wire, name in subresources.own_fields(type(instance)).items():
        if wire in (fixed or {}):
            continue
        value = address[wire] if wire in address else (state or {}).get(wire)
        if value is not None and getattr(instance, name, None) is None:
            setattr(instance, name, value)


def _builds_its_tree(cls: type) -> bool:
    """Whether a page's code builds what it shows: the list it embeds may be about any of its fields."""
    from mateu_ui.uidl import CollectionDetail, ComponentTreeSupplier

    return issubclass(cls, (ComponentTreeSupplier, CollectionDetail))


def feeding(cls: type) -> tuple[str, ...]:
    """The wire names of ``cls``'s fields that say what a list it embeds is about. Empty for a page that
    embeds none."""
    known = _cache.get(cls)
    if known is not None:
        return known
    try:
        fields = view_fields(cls)
    except Exception:  # noqa: BLE001 - a type that is no view
        return ()
    named: set[str] = set()
    for f in fields:
        marker = subresources.marker_of(f)
        if marker is None and not subresources.is_orchestrator(f.type):
            continue
        named |= scope_seals.simple_own_fields(f.type)
        for binding in (marker.context if marker is not None else None) or ():
            target, _, source = binding.partition("=")
            named.add(camel_case((source or target).strip()))
    if _own_page(cls):
        # what an editable view or a master-detail is about are its own fields
        named |= set(subresources.own_fields(cls))
    out = tuple(
        camel_case(f.name)
        for f in fields
        if camel_case(f.name) in named and not subresources.is_orchestrator(f.type)
    )
    if len(_cache) > 4096:
        _cache.clear()
    _cache[cls] = out
    return out


def embeds(cls: type) -> bool:
    """Whether a page draws a list: one it (or a section of it) declares or holds, or any its code builds."""
    known = _embeds.get(cls)
    if known is None:
        known = _embeds[cls] = _builds_its_tree(cls) or _own_page(cls) or _declares_list(cls, ())
    return known


_embeds: dict[type, bool] = {}


def _declares_list(cls: type, within: tuple[type, ...]) -> bool:
    try:
        fields = view_fields(cls)
    except Exception:  # noqa: BLE001 - a type that is no view
        return False
    return any(
        subresources.is_subresource(f)
        or subresources.is_orchestrator(f.type)
        or (
            nested_forms.is_nested_form_field(f) and f.type is not cls and f.type not in within
            and _declares_list(f.type, (*within, cls))
        )
        for f in fields
    )


def _opens(cls: type) -> bool:
    """Whether a page may show a list at all: it embeds one, or has code of its own (an action may open one)."""
    return embeds(cls) or any(
        inspect.isfunction(member) and not name.startswith("__")
        for base in cls.__mro__
        if not base.__module__.startswith("mateu_ui.")
        for name, member in vars(base).items()
    )


def _own_page(cls: type) -> bool:
    from mateu_ui.uidl import EditableView, MasterDetailView

    return issubclass(cls, MasterDetailView) or (issubclass(cls, EditableView) and scope_seals.scoped(cls))


def _levels(cls: type, state: dict[str, Any], prefix: str = "", within: tuple[type, ...] = ()):
    """``cls`` and the sections it nests that embed a list, each with its key prefix and its state."""
    if feeding(cls):
        yield cls, prefix, state
    try:
        fields = view_fields(cls)
    except Exception:  # noqa: BLE001
        return
    for f in fields:
        if nested_forms.is_nested_form_field(f) and f.type is not cls and f.type not in within:
            key = camel_case(f.name)
            yield from _levels(f.type, nested_forms.nested_state_of(state, key) or {}, f"{prefix}{key}-", (*within, cls))


class Page:
    """One page object: the state it may be bound from, and what is still to check once it is."""

    def __init__(self, current: Request, cls: type, state: dict[str, Any] | None, *, record: bool, fixed: dict[str, Any] | None,
                 silent: Any = None, server: Any = None):
        self._cls = cls
        self._silent = silent
        self._server = server
        self._mapper = current.mapper
        self._said_alone: Any = None
        self._later: bool | None = None
        self._claims: list[tuple[str, Any]] = []
        #: the names whose value in the state the page signed; and those the address names, that anybody writes
        self.signed: set[str] = set()
        self.named: set[str] = set()
        self.state = dict(state or {})
        self.sealed: dict[str, Any] = {}
        #: the fields a request may not decide: those the user cannot edit, and those the address names
        self.guarded: list[str] = []
        self.address: dict[str, Any] = {}
        self.fixed = dict(fixed or {})
        self._query: dict[str, Any] = {}
        self._here = False
        #: its code decides what can be edited, the request says something, and no signature says of what page
        self.unsigned = False
        self._locks = locks = dict(current.locks(cls))
        code = editable_now.by_code(cls)
        levels = list(_levels(cls, self.state))
        if record:
            if levels:
                if code:
                    self._locks = locks = editable_now.locks(current.mapper, cls)
                    locks.update((key, True) for key in locks)  # what decides is not at hand
                self._feed(levels, {}, False)
            return
        self._query = current.query
        address = current.address
        self.sealed, here, signed = _open(current.mapper, cls, self.state, current.route)
        if code and not current.by_address:
            brought = [key for key, locked in locks.items() if not locked and key not in address and key not in self.fixed
                       and _from(self.state, key) is not None]
            self.unsigned = bool(brought) and not signed
            if self.unsigned or not signed:
                locks.update((key, True) for key in locks)
            else:
                self._ask(brought, address)
        # its code may make the list about any of its fields: the address says the ones it names. An
        # action keeps what the user typed in one they can edit, and `Bound` checks it before any seal
        loads = current.loading and embeds(cls)
        for wire, locked in locks.items():
            if wire in address and (loads or locked or current.by_address or wire not in self.state) and not (here and wire in self.sealed):
                self._put("", wire, address[wire], self.named)
        # the query string says what the page itself does not, of a field the user cannot edit
        for wire, locked in locks.items():
            if (
                locked and "-" not in wire and wire not in address and wire not in self.fixed
                and self._query.get(wire) not in _NOTHING
                and not (wire in self.sealed and _canonical(_sealed_form(self.state.get(wire))) == _canonical(self.sealed[wire]))
            ):
                self._put("", wire, self._asked(wire))
        self._feed(levels, address, here)
        self.guarded = [k for k, locked in locks.items() if (locked or k in address) and k not in self.fixed]
        self.address, self._here = address, here

    def written(self, instance: Any, loading: bool) -> set[str]:
        """Of a field a definition file keeps from the caller: what the page signed is written, or its lists would
        lose what they are about. What the address names only says what is shown or what a list is about, and never
        takes the place of a value the server has."""
        feeds = feeding(type(instance))
        return self.signed | {w for w in self.named if (loading or w in feeds) and _declares_nothing(_at(instance, w))}

    def _feed(self, levels: Any, address: dict[str, Any], here: bool) -> None:
        """What the lists it embeds are about."""
        for level, prefix, own in levels:
            for wire in feeding(level):
                key = prefix + wire
                locked = self._locks.get(key, True)
                if not prefix and wire in self.fixed:
                    continue
                if self.unsigned and own.get(wire) not in _NOTHING and wire not in address:
                    raise UserFacingException(_RELOAD)
                if key in self.sealed and (locked or wire in address) and (here or prefix or wire not in address):
                    self._put(prefix, wire, self.sealed[key], self.signed)
                elif not prefix and wire in address:
                    self._put(prefix, wire, address[wire], self.named)
                elif locked and not prefix and self._asked(wire) is not None:
                    self._put(prefix, wire, self._asked(wire))
                elif locked:
                    if own.get(wire) not in _NOTHING:
                        self._claims.append((key, own[wire]))
                    self._put(prefix, wire, None)

    def locks(self) -> dict[str, bool]:
        return self._locks

    def _ask(self, brought: list[str], address: dict[str, Any]) -> None:
        """What can be edited NOW, of a page whose code decides it. The server's page (its address, the caller,
        what is signed) says what can be edited; that is taken from the request, and it is asked again with it,
        until nothing changes. So whatever unlocks a field is something the user could edit. A value stays only
        if its field can be edited in the end; what does not settle is locked."""
        locks = self._locks
        says = {key: value for key in locks if key not in address and (value := self._own(key)) is not None}
        says.update((key, value) for key, value in address.items() if key in locks)
        claims = {key: value for key in brought
                  if _canonical(value := _from(self.state, key)) != _canonical(says.get(key))}
        taken: set[str] = set()
        barred: set[str] = set()

        def can(accepted: set[str]) -> set[str]:
            page = self._server({**says, **{key: claims[key] for key in accepted}})
            if page is None:
                return set()
            asked = editable_now.locks(self._mapper, self._cls, page)
            return {key for key, locked in locks.items() if not locked and not asked.get(key, True)}

        editable = can(taken)
        for _ in range(_ROUNDS):
            now = editable & claims.keys()
            if now == taken:
                break
            before, taken = taken, now
            editable = can(taken)
        else:
            barred = before ^ taken
            for _ in range(_ROUNDS):
                taken -= barred
                editable = can(taken)
                if taken <= editable:
                    break
                barred |= taken - editable
            else:
                barred, editable = {*claims}, set()
        for key in locks:
            locks[key] = locks[key] or key not in editable or key in barred
            if locks[key] and key not in address and key not in self.fixed:
                *path, wire = key.split("-")
                self._put("-".join(path), wire, self._own(key), self.signed)

    def _own(self, key: str) -> Any:
        """What the server signed of ``key``: a long value, as the request says it while it is that one."""
        value = self.sealed.get(key)
        if not str(value).startswith(_DIGEST):
            return value
        raw = _from(self.state, key)
        return raw if _canonical(_sealed_form(raw)) == value else None

    def _asked(self, wire: str) -> Any:
        """What the query string says of a field the user cannot edit: only when the page says nothing."""
        value = self._query.get(wire)
        if value in _NOTHING:
            return None
        if self._said_alone is None:
            self._said_alone = self._silent() if self._silent is not None else None
        if not self._says_alone(wire) and self._later is None:
            # what fills a field after the hooks: a master-detail's loading, the code that builds a tree
            self._later = True
            if self._silent is not None:
                self._silent(self._said_alone)
        return None if self._says_alone(wire) else value

    def _says_alone(self, wire: str) -> bool:
        said = _at(self._said_alone, wire)
        return said not in _NOTHING or said is False

    def addressed(self, key: str) -> bool:
        """Whether the address names ``key`` and the request says something of it too, even nothing."""
        return key in self.address and key in self.state

    def confirmed(self, key: str, held: Any) -> bool:
        """Whether what the request says of ``key`` (``held``, once bound) is what the page's seal, or its
        address, says."""
        raw = _from(self.state, key)
        addressed = key in self.address
        if key in self.sealed and (self._here or not addressed) and _canonical(_sealed_form(raw)) == _canonical(self.sealed[key]):
            return True
        said = self.address[key] if addressed else self._asked(key)
        return said is not None and _canonical(said) in (held, _canonical(raw))

    def _put(self, prefix: str, wire: str, value: Any, by: set[str] | None = None) -> None:
        path = [p for p in prefix.split("-") if p]
        if not path and by is not None:
            by.add(wire)
        level = self.state
        for i, step in enumerate(path):
            level.pop("-".join([*path[i:], wire]), None)
            nested = level.get(step)
            if not isinstance(nested, dict):
                if value is None:
                    return
                nested = {}
            level[step] = nested = dict(nested)
            level = nested
        level.pop(wire, None)
        if value is not None:
            level[wire] = value

    def check(self, instance) -> None:
        """Refuses the request when it claims a value the page itself does not say."""
        from .action_guard import deny

        for key, claimed in self._claims:
            value = instance
            for step in key.split("-"):
                value = next(
                    (getattr(value, f.name, None) for f in view_fields(type(value)) if camel_case(f.name) == step), None
                ) if value is not None else None
            if value in _NOTHING:
                deny(f"{type_name(self._cls)}: the request says '{key[:60]}', which only the page can")


_NOTHING = (None, "", 0)


def _declares_nothing(value: Any) -> bool:
    """Of a page just made, whose fields have what the class declares: a parent is often declared as an empty text
    or a zero. A stored record is not asked this: what it has is what it has."""
    return value in _NOTHING and value is not False


#: How many times a page is asked what can be edited of it before what still changes counts as locked.
_ROUNDS = 5


def _open(mapper, cls: type, state: dict[str, Any], route: str | None) -> tuple[dict[str, Any], bool, bool]:
    """What the page's signature says, whether it is of this address, and whether there is one (it may say
    nothing)."""
    token = state.get(PAGE_SEAL)
    if not isinstance(token, str) or not token:
        return {}, False, False
    seal = scope_seals._uploads(mapper).open_seal(token, _identity(mapper))
    if seal is None or seal.island_type != type_name(cls) or not seal.origin.startswith(scope_seals.PAGE_ORIGIN):
        return {}, False, False
    return dict(seal.scope), seal.origin == scope_seals.PAGE_ORIGIN + _path(route), True


def _path(route: str | None) -> str:
    return normalize((route or "").split("?", 1)[0])


def _identity(mapper):
    return mapper.identity_provider() if getattr(mapper, "identity_provider", None) else None


def sealed(mapper, cls: type | None, component: Any, address: dict[str, Any] | None, route: str | None) -> Any:
    """``component``, a page of type ``cls``, with the seal of what the server says it is about.
    ``address``: None for a page drawn inside another, which answers on ``route``."""
    initial = getattr(component, "initial_data", None)
    if cls is None or not isinstance(initial, dict):
        return component
    current = _request.get()
    if address is None:
        if current is None or current.address_at is None:
            return component
        address = current.address_at(route, type_name(cls))
    seal = seal_of(mapper, cls, initial, address, route)
    return component if seal is None else component.model_copy(update={"initial_data": {**initial, PAGE_SEAL: seal}})


def seal_of(mapper, cls: type, initial: dict[str, Any], address: dict[str, Any], route: str | None) -> str | None:
    """The seal of a page's own values, from the state it is answered with: those its address does not
    say. None when there is nothing to say."""
    current = _request.get()
    # a page that did not come through here may say whatever the request did
    if not _opens(cls) or (current is not None and not any(type(root) is cls for root in current.known)):
        return None
    pages = current.pages if current is not None else []
    doubtful = current is not None and any(p.disagrees(current) is not None for p in pages)
    before = next((p.sealed for p in pages if type(p.page) is cls), {})
    feeds = {prefix + wire for _, prefix, own in _levels(cls, initial) for wire in own}
    scope: dict[str, Any] = {}
    # one whose code decides what can be edited says all it was drawn with: any of it may be locked next, and
    # a request of a page nobody signed says nothing new
    code = editable_now.by_code(cls)
    if code and any(p.unsigned for p in pages if type(p.page) is cls):
        return None
    locks = current.locks(cls) if current is not None else editable_now.locks(mapper, cls)
    # what the caller may not see is not in the state, and is not to be read in its signature either
    unseen = {*editable_now.unseen(mapper, cls)}
    for key, locked in locks.items():
        if key in unseen or any(key.startswith(section + "-") for section in unseen):
            continue
        value = _from(initial, key)
        if _canonical(value) == _canonical(address[key]) if key in address else not (locked or code):
            continue
        if key in feeds and value in _NOTHING:
            continue  # nothing to say: the list has no parent, and a request that claims one is refused
        value = value if key in feeds else _sealed_form(value)
        # in doubt, what the page says may have been made of what only the request said: nothing new
        if not doubtful or (key in before and _canonical(before[key]) == _canonical(value)):
            scope[key] = value
    if not code and all(value in (None, "") for value in scope.values()):
        return None
    return scope_seals._uploads(mapper).issue_seal(
        type_name(cls), scope_seals.PAGE_ORIGIN + _path(route), scope, _identity(mapper)
    )


def _from(state: dict[str, Any], key: str) -> Any:
    """What a state says of ``key``, nested or flattened — read as the binder reads it."""
    *path, wire = key.split("-")
    level: dict[str, Any] | None = state
    for step in path:
        level = nested_forms.nested_state_of(level, step) if level is not None else None
    return level.get(wire) if level is not None else None


def stored(cls: type, record, original) -> None:
    """``record`` (rebuilt from a page's state) with what the STORED one says its lists are about."""
    if original is None:
        return
    names = {camel_case(f.name): f.name for f in view_fields(cls)}
    for wire in feeding(cls):
        name = names.get(wire)
        if name is not None:
            setattr(record, name, getattr(original, name, None))
