"""What a page says of the fields its user cannot edit, for what the server does on its behalf.

A proxied REST source (``${state.bookingId}`` in its url, headers or body) and the re-check of an action's
``enabled_when`` read the state of the request. For a field the user cannot edit, or the page's address
names, that state is not the request's to say: :func:`checked` answers it as the page does — its address,
else what this server signed when it drew the page (:func:`signed`), else the page built anew with nothing
from the request. A page that says something else with no signature (one opened before this version, or a
made-up request) is refused: the user reloads it."""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from contextvars import ContextVar
from enum import Enum
from typing import Any

from . import nested_forms
from .naming import camel_case
from .reflection import view_fields
from .registry import normalize, type_name

from mateu_ui.uidl.messages import UserFacingException

SEAL = "_pageSeal"
_TTL = 8 * 3600
_NOTHING = (None, "")
_RELOAD = "This page is out of date. Reload it and try again."
_current: ContextVar[Any] = ContextVar("mateu_page_values", default=None)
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
        for key, locked in _fields(type(record)):
            if locked or _record.get()[1]:
                _lay(out, key, _at(record, key))
    return out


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
    before = _open(handler, cls, rq)[0] or {}
    values = {}
    for key, locked in _fields(cls):
        value = _short(_from(initial, key))
        if locked and (not doubtful or (key in before and _canonical(before[key]) == _canonical(value))):
            values[key] = value
    if not values:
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
    for key, locked in _fields(cls):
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


def _fields(cls: type, prefix: str = "", within: tuple[type, ...] = ()):
    """Every field of ``cls`` and of the sections it nests: its key, and whether the user cannot edit it."""
    from mateu_ui.uidl import Hidden, PlainText, ReadOnly

    whole = bool(getattr(cls, "__mateu_read_only__", False))
    for f in view_fields(cls):
        key = prefix + camel_case(f.name)
        if nested_forms.is_nested_form_field(f):
            if f.type is not cls and f.type not in within and not _is_list(f.type):
                yield from _fields(f.type, key + "-", (*within, cls))
            continue
        hidden = f.marker(Hidden)
        locked = whole or f.has(ReadOnly) or f.has(PlainText) or (hidden is not None and not getattr(hidden, "value", None))
        yield key, locked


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
