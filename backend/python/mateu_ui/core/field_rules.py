"""The field rules a :class:`~mateu_ui.uidl.FieldOverrideStore` holds for the request's scope chain,
resolved per field: required / visible / read-only, each ``None`` when no scope of the chain says
anything (Java's ``FieldRuleOverrides``).

The one place every path asks — the form's field filter, the field's required and read-only
flags, the client validations and rules, the server's own check and the client-writable state — so
they always agree. The request's stores, chain inputs and the merged answer per view live in a
``ContextVar`` bound by the SyncHandler around each request (:func:`begin` / :func:`end`): a store
is asked once per view per request; outside a request nothing is overridden."""

from __future__ import annotations

import logging
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Callable

from mateu_ui.uidl.field_rules import FieldRuleScopes

from .naming import camel_case

_log = logging.getLogger("mateu.field_rules")


@dataclass(frozen=True)
class Resolved:
    """What the chain says about one field; ``*_scope`` name the scope each answer came from."""

    required: bool | None = None
    visible: bool | None = None
    read_only: bool | None = None
    required_scope: str | None = None
    visible_scope: str | None = None
    read_only_scope: str | None = None

    @property
    def hidden(self) -> bool:
        """Hidden by an override."""
        return self.visible is False

    @property
    def shown(self) -> bool:
        """Shown by an override (lifts ``Hidden()`` / a ``VisibilitySupplier``)."""
        return self.visible is True

    @property
    def locked(self) -> bool:
        """Made read-only by an override."""
        return self.read_only is True

    @property
    def unlocked(self) -> bool:
        """Made editable by an override (lifts ``ReadOnly()`` / a ``ReadOnlySupplier``)."""
        return self.read_only is False

    @property
    def not_client_writable(self) -> bool:
        """The client may not write the field: hidden or read-only by an override."""
        return self.hidden or self.locked


NONE = Resolved()


@dataclass
class _Request:
    stores: tuple
    scopes: tuple
    app_state: dict
    user: Callable[[], str | None]
    chain: list[str] | None = None
    #: view id → field id → Resolved
    cache: dict[str, dict[str, Resolved]] = field(default_factory=dict)


_current: ContextVar[_Request | None] = ContextVar("mateu_field_rules", default=None)


def begin(registry, app_state: dict | None, user: Callable[[], str | None]):
    """Binds the request's field rules (the registry's stores and scopes, the app state the client
    sent, how to read the caller's name); returns the token for :func:`end`. A registry with no
    store binds nothing: the rules cost nothing then."""
    stores = tuple(getattr(registry, "field_override_stores", ()) or ())
    if not stores:
        return _current.set(None)
    return _current.set(
        _Request(
            stores=stores,
            scopes=tuple(getattr(registry, "field_rule_scopes", ()) or ()),
            app_state=dict(app_state or {}),
            user=user,
        )
    )


def end(token) -> None:
    _current.reset(token)


def view_id_of(view) -> str:
    """The view id a store is asked with: the simple name of the form's class."""
    cls = view if isinstance(view, type) else type(view)
    return cls.__name__


def scope_chain() -> list[str]:
    """The request's scope chain: the app's FieldRuleScopes (the first non-empty answer), else
    ``["global"]`` (+ ``user:<name>``)."""
    rq = _current.get()
    if rq is None:
        return [FieldRuleScopes.GLOBAL]
    if rq.chain is None:
        rq.chain = _chain_of(rq)
    return rq.chain


def _chain_of(rq: _Request) -> list[str]:
    user = _user(rq)
    for scopes in rq.scopes:
        try:
            chain = scopes.scope_chain(dict(rq.app_state), user)
        except Exception as e:  # noqa: BLE001 - logged, the next one is asked
            _log.warning("field rule scopes %s failed: %s", type(scopes).__name__, e)
            continue
        if chain:
            return [str(s) for s in chain]
    return FieldRuleScopes.from_app_context(rq.app_state, user)


def _user(rq: _Request) -> str | None:
    try:
        name = rq.user() if rq.user is not None else None
    except Exception:  # noqa: BLE001 - no caller then
        return None
    return name if name and str(name).strip() else None


def for_view(view) -> dict[str, Resolved]:
    """Field id (the wire id) → its overrides, for every overridden field of ``view`` (a class or
    an instance); empty outside a request or with no store."""
    rq = _current.get()
    if rq is None or view is None:
        return {}
    view_id = view_id_of(view)
    known = rq.cache.get(view_id)
    if known is None:
        known = resolve(rq.stores, view_id, scope_chain())
        rq.cache[view_id] = known
    return known


def of(view, field_or_name: Any) -> Resolved:
    """The overrides of a field of ``view``: ``field_or_name`` is a reflected field (its ``name``)
    or a name, matched by its wire id (``tax_id`` → ``taxId``) or as written."""
    overrides = for_view(view)
    if not overrides:
        return NONE
    name = field_or_name if isinstance(field_or_name, str) else getattr(field_or_name, "name", None)
    if not name:
        return NONE
    return overrides.get(camel_case(name)) or overrides.get(name) or NONE


def resolve(stores, view_id: str, chain: list[str]) -> dict[str, Resolved]:
    """Merges the stores' answers: per field and per attribute, the entry whose scope comes latest
    in ``chain`` wins; entries for scopes outside the chain are ignored."""
    rank = {scope: i for i, scope in enumerate(chain)}
    winners: dict[str, list] = {}
    for store in stores:
        try:
            answer = store.overrides(view_id, list(chain))
        except Exception as e:  # noqa: BLE001 - a failing store is skipped, logged
            _log.warning("field override store %s failed for %s: %s", type(store).__name__, view_id, e)
            continue
        for override in answer or ():
            if override is None or not getattr(override, "field_id", None):
                continue
            position = rank.get(override.scope)
            if position is None:
                continue  # a scope outside this request's chain
            slot = winners.setdefault(override.field_id, [(-1, None)] * 3)
            values = (override.required, override.visible, override.read_only)
            for a in range(3):
                if values[a] is not None and position >= slot[a][0]:
                    slot[a] = (position, override)
    out: dict[str, Resolved] = {}
    for field_id, slot in winners.items():
        req, vis, ro = (s[1] for s in slot)
        out[field_id] = Resolved(
            required=req.required if req else None,
            visible=vis.visible if vis else None,
            read_only=ro.read_only if ro else None,
            required_scope=req.scope if req else None,
            visible_scope=vis.scope if vis else None,
            read_only_scope=ro.scope if ro else None,
        )
    return out


def without_locked(view, state: dict) -> dict:
    """``state`` (as the client posted it for ``view``) without the top-level fields a field rule
    hides or makes read-only for this request: the client may not write them — the field keeps its
    own value. The same dict when nothing is removed."""
    if not state:
        return state
    overrides = for_view(view)
    locked = {fid for fid, r in overrides.items() if r.not_client_writable}
    if not locked:
        return state
    # a nested object also arrives flattened, as <field>-<key>
    return {k: v for k, v in state.items() if str(k).split("-", 1)[0] not in locked}


def required_of(view, f, declared: bool) -> bool:
    """Whether field ``f`` of ``view`` is required: the override when there is one, else
    ``declared``."""
    r = of(view, f).required
    return declared if r is None else r


def pin_rules(view, rules: list) -> list:
    """A field rule wins over the view's own client rules: when one of them also drives the
    ``required`` or ``hidden`` of an overridden field, a rule pinning the override is appended LAST,
    so the dynamic rule cannot flip it back in the browser. With no competing rule nothing is added
    (Java's RuleMapper.pinFieldRuleOverrides)."""
    if not rules:
        return rules
    overrides = for_view(view)
    if not overrides:
        return rules
    from mateu_ui.dtos import RuleRecord

    def drives(field_id: str, attribute: str) -> bool:
        for rule in rules:
            attr = getattr(rule.field_attribute, "value", rule.field_attribute)
            names = rule.field_name or ""
            if str(attr) == attribute and any(n.strip() == field_id for n in names.split(",")):
                return True
        return False

    def pin(field_id: str, attribute: str, value: bool):
        return RuleRecord(
            filter="true", action="SetDataValue", field_name=field_id,
            field_attribute=attribute, expression="true" if value else "false", result="Continue",
        )

    pins = []
    for field_id, r in overrides.items():
        if r.required is not None and drives(field_id, "required"):
            pins.append(pin(field_id, "required", r.required))
        if r.visible is not None and drives(field_id, "hidden"):
            pins.append(pin(field_id, "hidden", not r.visible))
    return rules + pins if pins else rules


__all__ = [
    "NONE",
    "Resolved",
    "begin",
    "end",
    "for_view",
    "of",
    "pin_rules",
    "required_of",
    "resolve",
    "scope_chain",
    "view_id_of",
    "without_locked",
]
