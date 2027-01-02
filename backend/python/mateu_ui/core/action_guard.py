"""The security gate of the action pipeline (mirrors Java's action authorization).

An ``actionId`` arrives from the wire, so it must only ever reach a method DECLARED as an action.
:func:`resolve_action` accepts the member whose camelCase name is the action id only when:

- its name does not start with ``_`` (no private, name-mangled or dunder members);
- it is a plain function defined in a class body (``inspect.isfunction``) — never a nested
  class, a ``staticmethod``/``classmethod`` object, a callable class attribute or a builtin;
- it is marked as an action — ``@action``, ``@button`` or ``@fab`` — or its id is ADVERTISED by
  the view: an ``OnRowSelected`` value, a ``@subscribe_to`` action, the view's refresh action,
  any ``*action_id`` of its component tree (fluent archetype tree, ``@auto_page``-inferred tree
  or the YAML layout bound to it), of its ``RuleSupplier`` rules or of its
  ``AppActionsSupplier`` header actions;
- framework base classes (``mateu_ui.uidl``/``mateu_ui.core``/…, ``object``, ``typing``) only
  contribute MARKED methods — the advertised path never reaches them.

Bulk row actions (``action-on-row-*``) only reach ``@list_toolbar_button`` methods
(:func:`resolve_row_action`). Once resolved, :func:`ensure_may_invoke` enforces the access
decorators at invocation (``eyes_only``, ``disabled_unless`` — never ``audience``, which the client
chooses); a denied invocation
raises :class:`MateuForbiddenException` (HTTP 403 at the FastAPI edge) and the method never runs.
A class-level ``@eyes_only`` refuses the whole type (:func:`ensure_class_access`). The field marker
``EyesOnly`` is enforced on render and — see :func:`may_write` — on binding.
"""

from __future__ import annotations

import dataclasses
import inspect
import logging
from contextvars import ContextVar
from typing import Any, Callable, Iterator, NoReturn

from mateu_ui.uidl import (
    AppActionsSupplier,
    DisabledUnless,
    EyesOnly,
    OnRowSelected,
    ReadOnlyUnless,
    RuleSupplier,
)
from mateu_ui.uidl import components as fluent

from .naming import camel_case
from .reflection import view_fields

log = logging.getLogger("mateu.security")

#: Decorator markers that make a method invocable as a view action.
ACTION_MARKERS = ("__mateu_action__", "__mateu_button__", "__mateu_toolbar__", "__mateu_fab__")
ROW_ACTION_MARKER = "__mateu_list_toolbar_button__"

_FRAMEWORK_PACKAGES = {"mateu_ui"}  # the one namespace every Mateu module lives under
_PLATFORM_MODULES = {"builtins", "typing", "abc", "collections.abc", "enum"}


class MateuForbiddenException(Exception):
    """A request the caller may not perform: an action gated by ``eyes_only``/``disabled_unless``
    the caller does not satisfy. The FastAPI adapter answers it with HTTP 403
    and a generic body; the reason is only logged server-side."""

    #: 401 for a refusal that signing in may change: a device waits on it, keeping what it has.
    status = 403


def _is_framework_class(klass) -> bool:
    module = getattr(klass, "__module__", "") or ""
    return (
        klass is object
        or module in _PLATFORM_MODULES
        or module.split(".")[0] in _FRAMEWORK_PACKAGES
    )


def _members(type_):
    """``(name, value, declaring class)`` for every member the instance's attribute lookup would
    resolve (the first definition along the MRO wins), skipping ``_``-prefixed names."""
    seen: set[str] = set()
    for klass in type_.__mro__:
        for name, val in vars(klass).items():
            if name in seen:
                continue
            seen.add(name)
            if name.startswith("_"):
                continue
            yield name, val, klass


def _has_marker(fn, markers) -> bool:
    return any(hasattr(fn, m) for m in markers)


def resolve_action(type_, action_id: str | None, advertised: Callable[[], set[str]]):
    """The function ``action_id`` may invoke on a view of ``type_``, or ``None`` when no
    declared action has that id (see the module docstring for the recognition rule)."""
    if not action_id or action_id.startswith("_"):
        return None
    ids: set[str] | None = None
    for name, val, klass in _members(type_):
        if camel_case(name) != action_id or not inspect.isfunction(val):
            continue
        if _has_marker(val, ACTION_MARKERS):
            return val
        if _is_framework_class(klass):
            continue
        if ids is None:
            ids = advertised()
        if action_id in ids:
            return val
    return None


GROUP_ACTION_MARKER = "__mateu_group_action__"


def resolve_row_action(type_, name: str | None):
    """The ``@list_toolbar_button`` (bulk) or ``@group_action`` (group header) function an
    ``action-on-row-{name}`` may invoke, or None."""
    if not name or name.startswith("_"):
        return None
    for member, val, _klass in _members(type_):
        if (
            camel_case(member) == name
            and inspect.isfunction(val)
            and (hasattr(val, ROW_ACTION_MARKER) or hasattr(val, GROUP_ACTION_MARKER))
        ):
            return val
    return None


VIEW_ACTION_MARKER = "__mateu_view_toolbar_button__"


def answers(type_, of_a_list: bool = False) -> Iterator[tuple[str, Any, bool]]:
    """``(name, function, of a record)`` for the actions of a class; those with no decorator too, which only a layout
    advertises, when they are asked for ``of_a_list``. Those of a record are the buttons that a list puts on its page."""
    marked = (*ACTION_MARKERS, ROW_ACTION_MARKER, GROUP_ACTION_MARKER, VIEW_ACTION_MARKER)
    contract = {name for klass in type_.__mro__ if _is_framework_class(klass) for name in vars(klass)}
    for name, val, klass in _members(type_):
        if inspect.isfunction(val) and not _is_framework_class(klass) and (
                any(hasattr(val, marker) for marker in marked) or of_a_list and name not in contract):
            yield name, val, hasattr(val, VIEW_ACTION_MARKER)


def user_method(type_, name: str | None):
    """The application's own method ``name`` (camelCase) of a class, never the framework's."""
    for member, val, klass in _members(type_):
        if camel_case(member) == name and inspect.isfunction(val) and not _is_framework_class(klass):
            return val
    return None


def resolve_record_action(type_, name: str | None, toolbar: bool):
    """The method of a record's class a button of its page runs: ``@toolbar`` (``action-on-view-{name}``)
    or ``@button`` (its own name); nothing else of it."""
    fn = user_method(type_, name) if name and not name.startswith("_") else None
    if fn is None:
        return None
    if toolbar:
        return fn if hasattr(fn, "__mateu_toolbar__") else None
    plain = hasattr(fn, "__mateu_button__") and not hasattr(fn, "__mateu_toolbar__")
    return fn if plain and not getattr(fn, "__mateu_for_grid__", None) else None


def resolve_view_action(type_, name: str | None):
    """The ``@view_toolbar_button`` function an ``action-on-view-{name}`` may invoke, or None —
    never any other method of the crud (the id is wire input)."""
    if not name or name.startswith("_"):
        return None
    for member, val, _klass in _members(type_):
        if camel_case(member) == name and inspect.isfunction(val) and hasattr(val, VIEW_ACTION_MARKER):
            return val
    return None


def ensure_may_invoke(mapper, type_, fn, action_id: str | None, instance=None, layout_override=None) -> None:
    """Enforces the access decorators of a resolved action at invocation: the render path only
    disables/hides the button, the wire can still name the action.

    ``@audience`` is deliberately NOT enforced here (Java's AudienceGate, .NET's EnsureMayInvoke):
    the audience is client-controlled app state, so a check on it would only stop a client that
    chose to be stopped. It is a projection of what is rendered; access control is ``eyes_only`` /
    ``disabled_unless``, matched against the server-resolved identity."""
    reason = None
    if not mapper.authorized(getattr(fn, "__mateu_eyes_only__", None)):
        reason = "eyes_only"
    elif not class_access_granted(mapper, type_):
        reason = "class-level eyes_only"
    elif not mapper.authorized(getattr(fn, "__mateu_disabled_unless__", None)):
        reason = "disabled_unless"
    if reason is not None:
        deny(f"action '{_for_log(action_id)}' on {type_.__module__}.{type_.__qualname__} denied by {reason}")
    # the button dispatching it may be disabled for this request (its enabled_when, a compiled
    # selection): re-checked here, refused with its reason (hierarchical actions, D-B2)
    from . import action_enablement

    action_enablement.check(mapper, instance, fn, action_id, layout_override)
    # a @step_up action waits for its proof here: answered with a challenge, it never claims its key
    from . import step_up

    step_up.check(fn, type_, action_id)
    # the action passed every check it is subject to: only NOW may a repeated Idempotency-Key be
    # answered from memory (a refused request never is)
    from . import idempotency_keys

    idempotency_keys.checkpoint()


def ensure_field_visible(mapper, type_, f) -> None:
    """Refuses (403) a request reaching a field the caller may not see — its ``EyesOnly``
    (Java's ``ActionMethods.checkFieldVisible``)."""
    if f is not None and not may_read(mapper, f, type_):
        deny(f"field '{f.name}' on {type_.__module__}.{type_.__qualname__}: EyesOnly not satisfied")


def _for_log(text: str | None, limit: int = 120) -> str:
    """Wire text fit for a log line: control characters (CR/LF…) replaced, so a request cannot
    forge a line of the security log, and clipped."""
    return "".join(c if c.isprintable() else "?" for c in (text or "")[:limit])


def class_gates(klass) -> list:
    """The class-level access gates declared on ``klass`` itself: its ``@eyes_only``."""
    gate = klass.__dict__.get("__mateu_eyes_only__")
    return [gate] if gate is not None else []


def class_access_granted(mapper, type_) -> bool:
    """Whether the caller passes every class-level ``@eyes_only`` of ``type_`` and
    of its bases (Java's ``WireTypePolicy.classLevelAccessGranted``)."""
    if not isinstance(type_, type):
        return True
    for klass in type_.__mro__:
        if any(not mapper.authorized(gate) for gate in class_gates(klass)):
            return False
    return True


def ensure_class_access(mapper, type_, what: str = "request") -> None:
    """Refuses (403) a request that names a type the caller may not see."""
    if type_ is not None and not class_access_granted(mapper, type_):
        deny(
            f"{what} for {type_.__module__}.{type_.__qualname__}: "
            "class-level eyes_only not satisfied"
        )


def no_such_action(type_, action_id: str | None) -> NoReturn:
    """Refuses an action id no handler of the view claims: wire input naming nothing — a WARN and
    a 403, never an error toast (the same answer Java and .NET give)."""
    name = f"{type_.__module__}.{type_.__qualname__}" if isinstance(type_, type) else str(type_)
    deny(f"action '{_for_log(action_id)}' on {name}: no such action")


def deny(what: str) -> NoReturn:
    log.warning("Mateu request denied: %s — rejected with 403, the action did not run", what)
    raise MateuForbiddenException(f"Forbidden: {what}")


#: While the server lays over a page what it said itself, which is not the caller's to be refused.
server_says: ContextVar[bool] = ContextVar("mateu_server_says", default=False)


def may_write(mapper, f, owner=None) -> bool:
    """Whether the wire may WRITE field ``f``: an ``EyesOnly`` field the caller cannot see or a
    ``ReadOnlyUnless``/``DisabledUnless`` field the caller cannot edit is dropped, keeping the server-side value
    (mirrors Java's Hydrater). So is one a definition file of its class hides or locks, wherever the object is."""
    from .naming import camel_case
    from .yaml_access import shut_in

    return server_says.get() or (opened(mapper, f, owner) and camel_case(f.name) not in shut_in(owner or f.owner))


def may_read(mapper, f, owner=None) -> bool:
    """Whether the caller may see field ``f``: what its class says, and every definition file that is of it."""
    from .naming import camel_case
    from .yaml_access import hidden_in

    owner = f.owner or owner
    return shown(mapper, f) and not (owner is not None and camel_case(f.name) in hidden_in(owner))


def opened(mapper, f, owner=None) -> bool:
    """What the class itself says of writing the field."""
    return shown(mapper, f) and left_open(mapper, f, owner) and left_enabled(mapper, f)


def shown(mapper, f) -> bool:
    """What the class itself says of reading the field: ``EyesOnly``."""
    return mapper.authorized(f.marker(EyesOnly))


def left_open(mapper, f, owner=None) -> bool:
    """``ReadOnlyUnless`` of the field; a class-level read_only_unless(...) locks every field (.NET's owner check)."""
    return mapper.authorized(f.marker(ReadOnlyUnless)) and mapper.authorized(getattr(owner, "__mateu_read_only_unless__", None))


def left_enabled(mapper, f) -> bool:
    """``DisabledUnless`` of the field."""
    return mapper.authorized(f.marker(DisabledUnless))


def locked_by_a_file(f, owner=None) -> bool:
    """Whether a definition file of the field's class lets the caller see it and not change it."""
    from .naming import camel_case
    from .yaml_access import shut_in

    return shut_in(owner or f.owner).get(camel_case(f.name)) is False


def advertised_ids(mapper, type_, instance, layout_override=None) -> set[str]:
    """Every action id the view advertises besides its marked methods — the ids the mapper puts
    on the wire (or the client sends back from the rendered tree) that route to a view method."""
    ids: set[str] = set()
    try:
        fields = view_fields(type_)
    except Exception as e:  # noqa: BLE001 - logged, not fatal
        log.warning("advertised_ids failed, falling back (%s)", e)
        fields = []
    for f in fields:
        on_row = f.marker(OnRowSelected)
        if on_row is not None and on_row.value:
            ids.add(camel_case(on_row.value))
    # the actions the view's own @trigger()s / @subscribe_to()s name
    from .mapper.decorations import triggered_action_ids

    ids.update(triggered_action_ids(type_))
    # the buttons a listing supplies for its toolbar may name its methods
    from mateu_ui.uidl import Listing
    from mateu_ui.uidl.suppliers import ToolbarSupplier

    if isinstance(instance, Listing) and isinstance(instance, ToolbarSupplier):
        ids.update(getattr(b, "action_id", "") for b in (instance.toolbar() or []))
    # Section(add_action / edit_action / view_more_action) affordance buttons
    from .mapper.layout import section_affordance_ids

    ids.update(section_affordance_ids(type_))
    # @app_shortcut(action_id=...) on an app class: the shortcut runs that app-level method
    for _key, _route, shortcut_action, _label, _code in getattr(type_, "__mateu_app_shortcuts__", ()) or ():
        if shortcut_action:
            ids.add(shortcut_action)
    refresh = getattr(type_, "__mateu_refresh_action__", None)
    if isinstance(refresh, str) and refresh:
        ids.add(refresh)

    seen: set[int] = set()

    def collect(source: Callable[[], Any]) -> None:
        try:
            root = source()
        except Exception as e:  # noqa: BLE001 - logged, not fatal
            log.warning("collect failed, falling back (%s)", e)
            return
        _walk(root, ids, seen, 0)

    collect(lambda: layout_override if layout_override is not None else mapper.component_tree(instance))
    collect(lambda: instance.rules() if isinstance(instance, RuleSupplier) else None)
    collect(lambda: instance.app_actions() if isinstance(instance, AppActionsSupplier) else None)
    # an app's menu: a rule leaf's RunAction names a method of the app (the shell dispatches it on
    # the app-level rail, like a header action) — Java's MenuRuleActions
    collect(lambda: mapper.map_app(type_) if "__mateu_app__" in getattr(type_, "__dict__", {}) else None)
    # a component may name an action as the method is written (action_names): the wire's id is advertised too
    from .action_names import aliases, named

    ids.update([named(aliases(type_), i) for i in ids])
    return ids


def _is_walkable(node) -> bool:
    if isinstance(node, fluent.Component):
        return True
    module = getattr(type(node), "__module__", "") or ""
    return module.split(".")[0] in _FRAMEWORK_PACKAGES


def _walk(node, ids: set[str], seen: set[int], depth: int) -> None:
    """Collects every string value held under a name ending in ``action_id`` (snake) or
    ``ActionId`` (wire dict keys) anywhere in a fluent tree / mapped component graph."""
    if node is None or depth > 64 or isinstance(node, (str, bytes, int, float, bool)):
        return
    if id(node) in seen:
        return
    seen.add(id(node))
    if isinstance(node, dict):
        for k, v in node.items():
            if isinstance(v, str):
                if isinstance(k, str) and v and (k.endswith("action_id") or k.endswith("ActionId")):
                    ids.add(v)
            else:
                _walk(v, ids, seen, depth + 1)
        return
    if isinstance(node, (list, tuple, set, frozenset)):
        for item in node:
            _walk(item, ids, seen, depth + 1)
        return
    if not _is_walkable(node):
        return
    items: Any
    if dataclasses.is_dataclass(node):
        items = ((f.name, getattr(node, f.name, None)) for f in dataclasses.fields(node))
    elif hasattr(type(node), "model_fields"):
        items = ((name, getattr(node, name, None)) for name in type(node).model_fields)
    else:
        items = list(getattr(node, "__dict__", {}).items())
    for name, value in items:
        if isinstance(value, str):
            if value and name.endswith("action_id"):
                ids.add(value)
        else:
            _walk(value, ids, seen, depth + 1)
