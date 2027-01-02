"""The app's business-component catalogue (the Python port of Java's ``ComponentRegistry``).

Derived half: ``@business_component`` methods on the classes the app registers + the
``ComponentCatalogSupplier`` classes; authored half: ``specs/ui/components.yaml`` merged on top —
authored wins, in place. Never fails: a broken file or a failing producer logs and contributes
nothing.
"""

from __future__ import annotations

import copy
import dataclasses
import inspect
import logging
import os
import threading
from pathlib import Path
from typing import Any, Callable

import yaml

from mateu_ui.core.yaml_text import safe_load as _yaml_safe_load
from mateu_ui.core import yaml_access
from mateu_ui.uidl import components as fluent
from mateu_ui.uidl.business_components import ComponentCatalogSupplier, ComponentEntry

log = logging.getLogger("mateu.components")

FILE = "components.yaml"


@dataclasses.dataclass(frozen=True)
class ReadOnlyRef(fluent.ComponentRef):
    """A reference under a key that keeps the caller from changing it: what it stands for is drawn
    read-only."""


class ComponentRegistry:
    def __init__(
        self,
        directory: str | None = None,
        classes: list[type] | None = None,
        suppliers: list[type] | None = None,
    ) -> None:
        self._dir = Path(directory or os.environ.get("MATEU_SPECS_DIR") or Path("specs") / "ui")
        self._classes = list(classes or [])
        self._suppliers = list(suppliers or [])
        self._catalog: list[ComponentEntry] | None = None
        #: authored entries whose composition declares access keys, by name: their SOURCE, rebuilt
        #: per caller (Java's ComponentRegistry.get(name, request)) and read by the write-side guard
        self._sources: dict[str, Any] = {}
        self._lock = threading.Lock()
        from mateu_ui.core import dev_specs

        dev_specs.register(self)

    def invalidate_specs(self) -> None:
        """Dev mode: a spec changed — the catalogue is read again on next use."""
        self._catalog = None
        self._sources = {}

    def catalog(self) -> list[ComponentEntry]:
        if self._catalog is None:
            with self._lock:
                if self._catalog is None:
                    self._sources = {}
                    by_name = {e.name: e for e in self.derived()}
                    for e in self.authored():
                        by_name[e.name] = e
                    self._catalog = list(by_name.values())
        return self._catalog

    def get(self, name: str | None) -> ComponentEntry | None:
        if not name:
            return None
        return next((e for e in self.catalog() if e.name == name.strip()), None)

    def derived(self) -> list[ComponentEntry]:
        by_name: dict[str, ComponentEntry] = {}
        for cls in self._classes:
            for attr, raw in cls.__dict__.items():
                fn = raw.__func__ if isinstance(raw, (staticmethod, classmethod)) else raw
                name = getattr(fn, "__mateu_business_component__", None)
                if not name:
                    continue
                try:
                    bound = getattr(cls, attr) if isinstance(raw, (staticmethod, classmethod)) else getattr(cls(), attr)
                    component = bound() if callable(bound) else bound
                except Exception as e:  # noqa: BLE001 - a broken producer contributes nothing
                    log.warning("Business component '%s' (%s.%s) failed: %s", name, cls.__name__, attr, e)
                    continue
                if component is not None:
                    by_name[name] = ComponentEntry(name, component)
        for supplier in self._suppliers:
            try:
                contributed = supplier().business_components() or []
            except Exception as e:  # noqa: BLE001
                log.warning("Component catalogue: %s failed (%s)", supplier.__name__, e)
                continue
            for entry in contributed:
                if isinstance(entry, ComponentEntry) and entry.name and entry.component is not None:
                    by_name[entry.name] = entry
        return list(by_name.values())

    def authored(self) -> list[ComponentEntry]:
        path = self._dir / FILE
        if not path.is_file():
            return []
        try:
            root = _yaml_safe_load(path.read_text(encoding="utf-8"))
        except Exception as e:  # noqa: BLE001
            log.warning("Ignoring unreadable %s (%s)", path, e)
            return []
        nodes = root.get("components") if isinstance(root, dict) else root
        if not isinstance(nodes, list):
            return []
        from .yaml_preview import build_node

        out = []
        for node in nodes:
            if not isinstance(node, dict) or not str(node.get("name") or "").strip():
                continue
            # the entry's own access keys guard the composition it names
            named = node.get("component")
            source = yaml_access.guarded(node, [named])[0] if named else named
            component = build_node(source)
            if component is None:
                log.warning("components.yaml: could not parse component '%s'", node.get("name"))
                continue
            name = str(node["name"]).strip()
            if yaml_access.declares_access(source):
                self._sources[name] = copy.deepcopy(source)
            out.append(ComponentEntry(name, component))
        return out

    # ── per caller ───────────────────────────────────────────────────────────────────────────────

    def get_for(self, name: str | None, authorized: Callable[[Any], bool] | None) -> ComponentEntry | None:
        """The entry AS THIS CALLER SEES IT: an authored composition declaring ``eyesOnly:`` /
        ``readOnlyUnless:`` / ``disabledUnless:`` / ``access:`` is rebuilt from its source with
        the access keys applied (Java's ``ComponentRegistry.get(name, request)``). A failure
        applying them yields an EMPTY composition, never the unrestricted one."""
        entry = self.get(name)
        if entry is None:
            return None
        source = self._sources.get(entry.name)
        if source is None:
            return entry
        try:
            applied = yaml_access.apply(source, authorized or _nobody)
            if applied.tree is None:
                return ComponentEntry(entry.name, fluent.VerticalLayout(content=()))
            from .yaml_preview import build_node

            return ComponentEntry(entry.name, build_node(applied.tree) or fluent.VerticalLayout(content=()))
        except Exception:  # noqa: BLE001 - fail closed
            log.exception("Could not apply the access keys of business component '%s'", entry.name)
            return ComponentEntry(entry.name, fluent.VerticalLayout(content=()))

    def restricted_names(self) -> list[str]:
        self.catalog()
        return list(self._sources)

    def locked_for(self, names, authorized: Callable[[Any], bool] | None) -> set[str]:
        """The ids of the fields the business components ``names`` (and the ones they nest) hide or
        lock for the caller — dropped from the state the client posts (Java's
        ``ClientLockedFields``). Fails CLOSED: a composition whose access keys cannot be evaluated
        locks every field it holds."""
        return set(self.locked_by(names, authorized))

    def locked_by(self, names, authorized: Callable[[Any], bool] | None) -> dict[str, str]:
        """As :meth:`locked_for`, field id → the business component that locks it (for the log)."""
        self.catalog()
        out: dict[str, str] = {}
        for name in names:
            self._locked(str(name).strip(), authorized, (), out, lock_all=False)
        return out

    def app_wide_locked_by(self, authorized: Callable[[Any], bool] | None) -> dict[str, str]:
        """STRICT (Java's ``ClientLockedFields.appWideLockedFor``): every field ANY restricted
        business component of the app hides or locks for the caller, field id → the component. A
        view that may draw pieces is checked against all of them, whatever it drew before — a page
        may draw a piece only in some state."""
        names = self.restricted_names()
        return self.locked_by(names, authorized) if names else {}

    def hidden_for(self, names, authorized: Callable[[Any], bool] | None) -> set[str]:
        """The ids of the fields the business components ``names`` (and the ones they nest) REMOVE
        for the caller (eyesOnly:/access:, a composition hidden as a whole or under a section the
        caller may not see) — the read-only ones excluded: they are drawn, with their value. What a
        definition-only page drops from its route seeds (Java's
        ``ClientLockedFields.hiddenByPiecesOf``): the compositions are resolved while the page is
        mapped, after the route seeded its state. Fails closed like :meth:`locked_for`."""
        self.catalog()
        out: dict[str, str] = {}
        for name in names:
            self._locked(str(name).strip(), authorized, (), out, lock_all=False, hidden_only=True)
        return set(out)

    def all_fields_of(self, names) -> dict[str, str]:
        """Every field of the business components ``names`` (nested ones included), field id → the
        component: they sit where the caller may not see them."""
        self.catalog()
        out: dict[str, str] = {}
        for name in names:
            self._locked(str(name).strip(), None, (), out, lock_all=True)
        return out

    def of_layout(self, whole: Any, drawn: Any, authorized) -> tuple[dict[str, str], set[str]]:
        """What the business components of a layout keep from the caller — ``whole``, and as they get
        it, ``drawn`` —: the fields they may not change and, of those, the ones they may not see
        (field id → component; ids). One that is not drawn for them keeps every field it holds, one
        under a key that makes it read-only keeps them from being changed."""
        gone = component_refs_in(whole) - component_refs_in(drawn)
        hidden = self.all_fields_of(sorted(gone))
        locked = {**self.all_fields_of(sorted(component_refs_in(drawn, read_only=True))), **hidden}
        return locked, {*hidden, *self.hidden_for(component_refs_in(drawn), authorized)}

    def _locked(
        self,
        name,
        authorized,
        chain,
        out_by: dict[str, str],
        lock_all: bool,
        hidden_only: bool = False,
    ) -> None:
        if name in chain or len(chain) >= 20:
            return
        out = _Locking(out_by, name)
        source = self._sources.get(name)
        chain = (*chain, name)
        if source is None:
            # no access keys of its own: it locks nothing — unless it sits under a section (or a
            # parent piece) the caller may not see, where none of it (nested pieces included) does
            entry = self.get(name) if lock_all else None
            if entry is not None:
                out.update(component_field_ids_in(entry.component))
                for child in component_refs_in(entry.component):
                    self._locked(child, authorized, chain, out_by, lock_all=True, hidden_only=hidden_only)
            return
        nested = _refs_in_yaml(source)
        visible = nested
        fixed: set[str] = set()
        if lock_all:
            out.update(_field_ids_in(source))
            visible = set()
        else:
            try:
                applied = yaml_access.apply(source, authorized or _nobody)
                out.update(applied.hidden_fields if hidden_only else applied.locked_fields)
                if applied.tree is None:
                    out.update(_field_ids_in(source))
                    visible = set()
                else:
                    visible = _refs_in_yaml(applied.tree)
                    fixed = set() if hidden_only else _refs_in_yaml(applied.tree, read_only=True)
            except Exception:  # noqa: BLE001 - fail closed
                log.exception("Could not apply the access keys of business component '%s'", name)
                out.update(_field_ids_in(source))
                visible = set()
        for child in nested:
            self._locked(
                child,
                authorized,
                chain,
                out_by,
                lock_all=child not in visible or child in fixed,
                hidden_only=hidden_only,
            )


class _Locking:
    """``out.update(ids)`` recording the business component that locks each field (first wins)."""

    def __init__(self, out: dict[str, str], name: str) -> None:
        self._out = out
        self._name = name

    def update(self, ids) -> None:
        for field_id in ids:
            self._out.setdefault(field_id, self._name)


_REPORTED: set[str] = set()


def without_locked(owner: str, state: dict[str, Any], locked_by: dict[str, str]) -> dict[str, Any]:
    """``state`` without the keys ``locked_by`` names (field id → the piece locking it), one WARN
    per (owner, key) naming the piece — then DEBUG. The same dict when nothing is dropped."""
    if not state or not locked_by or not any(k in state for k in locked_by):
        return state
    for key in state:
        if key not in locked_by:
            continue
        piece = locked_by[key] or "a YAML partial/component"
        if f"{owner}#{key}" not in _REPORTED:
            _REPORTED.add(f"{owner}#{key}")
            log.warning(
                "Dropped client state for '%s' of %s: business component '%s' hides or locks a field"
                " of that name for the caller. Every view that may draw business components is"
                " checked against every restricted one of the app; if that component is unrelated"
                " to this view, rename one of the two fields (further drops are logged at DEBUG)",
                key,
                owner,
                piece,
            )
        else:
            log.debug("Dropped client state for locked field '%s' of %s (%s)", key, owner, piece)
    return {k: v for k, v in state.items() if k not in locked_by}


def _nobody(gate) -> bool:
    """No identity to ask: only what declares no restriction is granted."""
    return gate is None


def _refs_in_yaml(node: Any, read_only: bool = False) -> set[str]:
    out: set[str] = set()
    if isinstance(node, dict):
        if (
            node.get("type") == "ComponentRef"
            and str(node.get("ref") or "").strip()
            and (not read_only or node.get("readOnly") is True)
        ):
            out.add(str(node["ref"]).strip())
        for v in node.values():
            out |= _refs_in_yaml(v, read_only)
    elif isinstance(node, list):
        for v in node:
            out |= _refs_in_yaml(v, read_only)
    return out


def _field_ids_in(node: Any) -> set[str]:
    out: set[str] = set()
    if isinstance(node, dict):
        if node.get("type") == "FormField" and node.get("id") is not None:
            out.add(str(node["id"]))
        for v in node.values():
            out |= _field_ids_in(v)
    elif isinstance(node, list):
        for v in node:
            out |= _field_ids_in(v)
    return out


def component_refs_in(tree: Any, _depth: int = 0, read_only: bool = False) -> set[str]:
    """The business components a fluent tree (built in code or by the YAML builder) references
    (``read_only``: only the ones it draws read-only)."""
    out: set[str] = set()
    if tree is None or _depth > 64:
        return out
    if isinstance(tree, fluent.ComponentRef):
        if tree.ref and (isinstance(tree, ReadOnlyRef) or not read_only):
            out.add(tree.ref.strip())
        return out
    if isinstance(tree, (list, tuple)):
        for v in tree:
            out |= component_refs_in(v, _depth + 1, read_only)
    elif isinstance(tree, dict):
        for v in tree.values():
            out |= component_refs_in(v, _depth + 1, read_only)
    elif dataclasses.is_dataclass(tree) and not isinstance(tree, type):
        for f in dataclasses.fields(tree):
            v = getattr(tree, f.name, None)
            if isinstance(v, (fluent.Component, list, tuple, dict)) or dataclasses.is_dataclass(v):
                out |= component_refs_in(v, _depth + 1, read_only)
    return out


def as_read_only(tree: Any, _depth: int = 0) -> Any:
    """A fluent tree with every form field, and every business component it references, read-only."""
    if tree is None or _depth > 64:
        return tree
    if isinstance(tree, (list, tuple)):
        return type(tree)([as_read_only(v, _depth + 1) for v in tree])
    if not isinstance(tree, (fluent.Component, fluent.CodeNote)) or not dataclasses.is_dataclass(tree):
        return tree
    changed = {
        f.name: as_read_only(v, _depth + 1)
        for f in dataclasses.fields(tree)
        if f.init and isinstance(v := getattr(tree, f.name, None), (fluent.Component, list, tuple))
    }
    if isinstance(tree, fluent.ComponentRef):
        return ReadOnlyRef(ref=tree.ref)
    if isinstance(tree, fluent.FormField):
        changed["read_only"] = True
    return dataclasses.replace(tree, **changed) if changed else tree


def component_field_ids_in(tree: Any, _depth: int = 0) -> set[str]:
    """The ids of every ``FormField`` of a fluent tree (business component references not followed)."""
    out: set[str] = set()
    if tree is None or _depth > 64 or isinstance(tree, fluent.ComponentRef):
        return out
    if isinstance(tree, fluent.FormField) and tree.field_id:
        out.add(tree.field_id)
    if isinstance(tree, (list, tuple)):
        for v in tree:
            out |= component_field_ids_in(v, _depth + 1)
    elif isinstance(tree, dict):
        for v in tree.values():
            out |= component_field_ids_in(v, _depth + 1)
    elif dataclasses.is_dataclass(tree) and not isinstance(tree, type):
        for f in dataclasses.fields(tree):
            v = getattr(tree, f.name, None)
            if isinstance(v, (fluent.Component, list, tuple, dict)) or dataclasses.is_dataclass(v):
                out |= component_field_ids_in(v, _depth + 1)
    return out


def is_catalog_supplier(cls: Any) -> bool:
    return (
        inspect.isclass(cls)
        and issubclass(cls, ComponentCatalogSupplier)
        and cls is not ComponentCatalogSupplier
    )


__all__ = ["ComponentRegistry", "is_catalog_supplier"]
