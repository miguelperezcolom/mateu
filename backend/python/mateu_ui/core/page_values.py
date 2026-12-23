"""What a page says of the fields its user cannot edit, for what the server does on its behalf.

A proxied REST source (``${state.bookingId}`` in its url, headers or body) and the re-check of an action's
``enabled_when`` read the state of the request. For a field the user cannot edit, or the page's address
names, that state is not the request's to say: :func:`checked` answers it as the page does — its address,
else what this server signed when it drew the page (:func:`signed`), else the page built anew with nothing
from the request. A page that says something else with no signature (one opened before this version, or a
made-up request) is refused: the user reloads it.

Which fields those are is what the page is drawn with (:mod:`editable_now`). When its code decides, the
server's page (its address, the caller, what is signed) says what can be edited; that is taken from the
request, and it is asked again with it, until nothing changes. A value stays only if its field can be edited
in the end; what does not settle, or fails, is locked."""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from contextvars import ContextVar
from enum import Enum
from typing import Any

from . import editable_now, nested_forms
from .naming import camel_case
from .reflection import view_fields
from .registry import normalize, type_name

from mateu_ui.uidl.messages import UserFacingException

SEAL = "_pageSeal"
_TTL = 8 * 3600
_NOTHING = (None, "")
#: how many times a page is asked what can be edited of it before what still changes counts as locked
_ROUNDS = 5
_RELOAD = "This page is out of date. Reload it and try again."
_current: ContextVar[Any] = ContextVar("mateu_page_values", default=None)
# what can be edited of the page of this request, once asked: its code is not run again for it
_editable: ContextVar[tuple[type, dict[str, bool]] | None] = ContextVar("mateu_page_editable", default=None)
#: the stored record this request is of (a loader), and whether nothing of it can be edited there
_record: ContextVar[Any] = ContextVar("mateu_page_values_record", default=None)
_log = logging.getLogger("mateu.security")


def begin(handler: Any, rq: Any) -> None:
    """The request in flight: its handler (the routes, the binder, the caller) and itself."""
    _current.set((handler, rq))
    _record.set(None)


def checked(state: dict[str, Any], but: tuple[str, ...] = ()) -> dict[str, Any]:
    """``state`` — a request's, with whatever its parameters or its rows laid over it — with every field the
    request may not decide as the page says it. ``but``: left as they are."""
    current = _current.get()
    if current is None:
        return state
    out = dict(state)
    for key, value in _page_says(*current).items():
        if key not in but:
            _lay(out, key, value)
    if (record := record_of()) is not None:
        from .mapper.crud_modes import crud_form_mode

        with crud_form_mode("edit"):
            locks = editable_now.locks(current[0].mapper, type(record), record)
        for key, locked in locks.items():
            if locked or _record.get()[1]:
                _lay(out, key, _at(record, key))
    return out


def seen(state: dict[str, Any]) -> dict[str, Any]:
    """``state`` without what this request's caller may not see: for a text they are shown."""
    current = _current.get()
    if current is None:
        return state
    handler, rq = current
    out, record = dict(state), record_of()
    for cls in (handler.registry.resolve(rq.server_side_type, rq.route), type(record) if record is not None else None):
        if isinstance(cls, type):
            for key in editable_now.unseen(handler.mapper, cls):
                _lay(out, key, None)
    return out


def settled(handler: Any, rq: Any) -> Any:
    """``rq`` with what the server signed in the fields the page's code has locked since: what was typed in one
    while it could be edited is not of the page any more."""
    _current.set((handler, rq))
    _editable.set(None)
    cls = handler.registry.resolve(rq.server_side_type, rq.route)
    if not isinstance(cls, type) or _is_list(cls) or not editable_now.by_code(cls):
        return rq
    values, _ = _open(handler, cls, rq)
    if values is None:
        return rq
    address, state = _address(handler, rq), dict(rq.component_state or {})
    declared = _locks(handler, cls)
    now = _asked(handler, cls, address, values, state, declared)
    for key, locked in now.items():
        if locked and not declared[key] and key not in address and _from(state, key) is not None:
            _lay(state, key, _own(values, state, key))
    rq = rq.model_copy(update={"component_state": state})
    _current.set((handler, rq))
    _editable.set((cls, now))
    return rq


def of_record(load: Any, *, whole: bool = False) -> None:
    """This request is of the record ``load()`` answers from the store: what the user cannot edit of it
    (``whole``: anything, on a page that edits nothing) is that one's to say. It is loaded once, and only when
    something asks."""
    found: list[Any] = []

    def once() -> Any:
        if not found:
            found.append(load())
        return found[0]

    _record.set((once, whole))


def record_of() -> Any:
    """The stored record this request is of; None when it is of none, or the store has it no more."""
    return _record.get()[0]() if _record.get() is not None else None


def record_gone() -> bool:
    return _record.get() is not None and record_of() is None


def signed(component: Any) -> Any:
    """``component``, a page, carrying the signature of what it says of the fields its user cannot edit."""
    current = _current.get()
    initial = getattr(component, "initial_data", None)
    if current is None or not isinstance(initial, dict):
        return component
    handler, rq = current
    cls = handler.registry.resolve(component.server_side_type, None) or handler.registry.known_type(component.server_side_type)
    if not isinstance(cls, type) or _is_list(cls) or not _is_asked_for(cls, component):
        return component
    # what the request said and the page does not: nothing the page answers with is new then, for its code
    # may have made it of that
    try:
        doubtful = any(
            _from(rq.component_state or {}, key) is not None and _canonical(_from(rq.component_state, key)) != _canonical(value)
            for key, value in _page_says(handler, rq).items()
        )
    except UserFacingException:
        doubtful = True
    signed_before = _open(handler, cls, rq)[0]
    before = signed_before or {}
    # one whose code decides what can be edited says all it was drawn with: any of it may be locked next, and a
    # request of a page nobody signed says nothing new
    code = editable_now.by_code(cls)
    asks = handler.registry.resolve(rq.server_side_type, rq.route) is cls
    if code and doubtful and asks and signed_before is None:
        return component
    # what the caller may not see is not in the state, and is not to be read in its signature either
    unseen = {*editable_now.unseen(handler.mapper, cls)}
    values = {}
    for key, locked in _locks(handler, cls).items():
        if key in unseen or any(key.startswith(section + "-") for section in unseen):
            continue
        value = _short(_from(initial, key))
        if (locked or code) and (not doubtful or (key in before and _canonical(before[key]) == _canonical(value))):
            values[key] = value
    if not values and not code:
        return component
    payload = json.dumps(
        [type_name(cls), _path(rq), _caller(handler), int(time.time()) + _TTL, values], default=str, separators=(",", ":")
    )
    token = payload.encode().hex() + "." + _sign(handler, payload)
    return component.model_copy(update={"initial_data": {**initial, SEAL: token}})


def _is_asked_for(cls: type, component: Any) -> bool:
    """Whether the server does anything for this page that reads its state."""
    from mateu_ui.uidl import AppActionsSupplier, ComponentTreeSupplier

    from .action_enablement import look_of

    return (
        issubclass(cls, (ComponentTreeSupplier, AppActionsSupplier))
        or any(getattr(action, "id", None) == "__restfetch__" for action in component.actions or ())
        or any(
            callable(member) and (look := look_of(member)) is not None and (look.enabled_when or look.selection)
            for klass in cls.__mro__ for member in vars(klass).values()
        )
    )


def _page_says(handler: Any, rq: Any) -> dict[str, Any]:
    address = _address(handler, rq)
    cls = handler.registry.resolve(rq.server_side_type, rq.route)
    if not isinstance(cls, type) or _is_list(cls):
        return address
    values, here = _open(handler, cls, rq)
    state = rq.component_state or {}
    out: dict[str, Any] = {}
    silent: Any = None
    locks = _locks(handler, cls)
    if editable_now.by_code(cls):
        if values is not None:
            known = _editable.get()
            locks = known[1] if known and known[0] is cls else _asked(handler, cls, address, values, state, locks)
        elif any(not locked and key not in address and _from(state, key) is not None for key, locked in locks.items()):
            raise UserFacingException(_RELOAD)
        else:
            locks = dict.fromkeys(locks, True)
    for key, locked in locks.items():
        raw = _from(state, key)
        if values and key in values and (here or key not in address) and _canonical(_short(raw)) == _canonical(values[key]):
            out[key] = raw
        elif key in address:
            out[key] = address[key]
        elif not locked:
            continue
        elif values and key in values:
            out[key] = None if str(values[key]).startswith("#") else values[key]
        else:
            silent = silent or _silent(handler, cls, address)
            said = _at(silent, key)
            out[key] = said if said not in _NOTHING or said is False else _query().get(key)
            if values is None and raw is not None and _canonical(raw) != _canonical(out[key]):
                raise UserFacingException(_RELOAD)
    return out


def _silent(handler: Any, cls: type, address: dict[str, Any]) -> Any:
    """The page as its own code leaves it when the request says nothing (as far as its code gets)."""
    page = cls()
    try:
        handler.bind_state(page, dict(address))
    except Exception:  # noqa: BLE001 - what it says until then is what it says
        _log.debug("page_values: %s built with no request stopped", type_name(cls))
    return page


def _locks(handler: Any, cls: type) -> dict[str, bool]:
    """Every field of ``cls`` and of the sections it nests: its key, and whether the caller cannot edit it, as
    it is declared — in it, in the page's YAML layout or in a business component its own tree may draw."""
    from .yaml_access import yaml_locked

    elsewhere = {*yaml_locked.get()}
    components = getattr(handler, "components", None)
    if components is not None and callable(getattr(cls, "component", None)):
        elsewhere |= components.app_wide_locked_by(handler.mapper.authorized).keys()
    locks = editable_now.locks(handler.mapper, cls)
    return {key: locked or key.split("-", 1)[0] in elsewhere for key, locked in locks.items()}


def _own(values: dict[str, Any], state: dict[str, Any], key: str) -> Any:
    """What the server signed of ``key``: a long value, as the request says it while it is that one."""
    value = values.get(key)
    if not str(value).startswith("#"):
        return value
    raw = _from(state, key)
    return raw if _canonical(_short(raw)) == value else None


def _asked(
    handler: Any, cls: type, address: dict[str, Any], values: dict[str, Any], state: dict[str, Any], declared: dict[str, bool]
) -> dict[str, bool]:
    """What can be edited NOW, of a page whose code decides it: see the module's text."""
    says = {key: value for key in declared if (value := address.get(key, _own(values, state, key))) is not None}
    claims = {
        key: raw for key, locked in declared.items()
        if not locked and key not in address and (raw := _from(state, key)) is not None and _canonical(raw) != _canonical(says.get(key))
    }

    def can(accepted: set[str]) -> set[str]:
        page = _servers_page(handler, cls, {**says, **{key: claims[key] for key in accepted}})
        if page is None:
            return set()
        asked = editable_now.locks(handler.mapper, cls, page)
        return {key for key, locked in declared.items() if not locked and not asked.get(key, True)}

    before: set[str] = set()
    taken: set[str] = set()
    barred: set[str] = set()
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
            editable = set()
    return {key: locked or key not in editable or key in barred for key, locked in declared.items()}


def _servers_page(handler: Any, cls: type, says: dict[str, Any]) -> Any:
    """The page as the server builds it when it says ``says`` itself; None when it cannot."""
    from .action_guard import server_says

    state: dict[str, Any] = {}
    for key, value in says.items():
        _lay(state, key, value)
    trusted = server_says.set(True)
    try:
        page = cls()
        handler.bind_state(page, state)
        return page
    except Exception as e:  # noqa: BLE001 - whoever cannot say does not unlock
        _log.warning("%s could not be built to ask what can be edited of it: %s", type_name(cls), e)
        return None
    finally:
        server_says.reset(trusted)


def _is_list(cls: Any) -> bool:
    from mateu_ui.uidl import Crud, Listing

    return isinstance(cls, type) and issubclass(cls, (Crud, Listing))


def _open(handler: Any, cls: type, rq: Any) -> tuple[dict[str, Any] | None, bool]:
    token = (rq.component_state or {}).get(SEAL)
    if not isinstance(token, str) or "." not in token:
        return None, False
    body, signature = token.rsplit(".", 1)
    try:
        payload = bytes.fromhex(body).decode()
        if not hmac.compare_digest(_sign(handler, payload), signature):
            return None, False
        of, path, caller, until, values = json.loads(payload)
    except (ValueError, TypeError):
        return None, False
    if of != type_name(cls) or caller != _caller(handler) or until < time.time():
        return None, False
    return values, path == _path(rq)


def _sign(handler: Any, payload: str) -> str:
    # not a signature an upload ticket could be mistaken for
    return hmac.new(_uploads(handler)._secret, b"page-values|" + payload.encode(), hashlib.sha256).hexdigest()


def _uploads(handler: Any) -> Any:
    uploads = getattr(handler.mapper, "uploads", None)
    if uploads is None:
        from .uploads import Uploads

        uploads = handler.mapper.uploads = Uploads()
    return uploads


def _caller(handler: Any) -> str:
    from .uploads import caller_hash

    provider = getattr(handler.mapper, "identity_provider", None)
    return caller_hash(provider() if provider else None)


def _path(rq: Any) -> str:
    return normalize((rq.route or "").split("?", 1)[0])


def _query() -> dict[str, Any]:
    from .request_context import current_request

    request = current_request()
    return dict(getattr(request, "query_params", None) or {}) if request is not None else {}


def _address(handler: Any, rq: Any) -> dict[str, Any]:
    from . import routed_tabs

    routes = getattr(handler, "routes", None)
    if routes is None:
        return {}
    mount = routed_tabs.mount_of(routes, rq.route, rq.server_side_type) if rq.server_side_type else None
    match = routes.match(mount if mount is not None else rq.route)
    return {**match.path_params, **(match.entry.fixed_params or {})} if match is not None else {}


def _from(state: dict[str, Any], key: str) -> Any:
    *path, wire = key.split("-")
    level: dict[str, Any] | None = state
    for step in path:
        level = nested_forms.nested_state_of(level, step) if level is not None else None
    return level.get(wire) if level is not None else None


def _lay(state: dict[str, Any], key: str, value: Any) -> None:
    for other in [k for k in state if str(k) != key and str(k).replace(".", "-") == key]:
        del state[other]
    step, _, rest = key.partition("-")
    if not rest:
        state[key] = value
        return
    inner = {**(nested_forms.nested_state_of(state, step) or {})}
    _lay(inner, rest, value)
    state[step] = inner


def _at(page: Any, key: str) -> Any:
    for step in key.split("-"):
        page = next((getattr(page, f.name, None) for f in view_fields(type(page)) if camel_case(f.name) == step), None)
        if page is None:
            return None
    if isinstance(page, Enum):
        return page.name
    return page.isoformat() if hasattr(page, "isoformat") else page


def _canonical(value: Any) -> str:
    if value in _NOTHING and value is not False:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, (dict, list)):
        return json.dumps(value, sort_keys=True, default=str)
    return str(value)


def _short(value: Any) -> Any:
    if isinstance(value, Enum):
        return value.name
    if isinstance(value, (dict, list)) or (isinstance(value, str) and len(value) > 100):
        return "#" + hashlib.sha256(_canonical(value).encode()).hexdigest()
    return value.isoformat() if hasattr(value, "isoformat") else value
