"""The access keys of a YAML definition, applied for ONE request — the Python mirror of Java's
``io.mateu.core.application.security.YamlAccess``.

The keys are an overlay every component accepts (like ``note:``): this pass reads them off the
parsed tree BEFORE it is built into components, rewrites the tree for the caller's identity and
strips them. What reaches the wire is what the caller may see — decided on the server, never
shipped for the browser to honour:

- ``eyesOnly:`` (or ``access:``) on a component — removed;
- ``readOnlyUnless:`` — ``readOnly: true`` on it and on every FormField under it;
- ``disabledUnless:`` — ``disabled: true`` (a FormField, which has no disabled state, becomes
  read-only, and so does every one inside it);
- ``access:`` on an ``actions:`` entry — removed, its id reported in ``refused_actions`` (the server
  refuses it if called anyway) and every Button naming it disabled;
- ``access:`` on a menu item — removed; a ``RouteLink`` with none of its own inherits its route's
  (via ``route_reachable``), and a ``Menu`` group left empty goes too.

Fields that end up hidden or read-only are reported in ``locked_fields``: their client-sent values
are dropped (as ``action_guard.may_write`` does for the markers).

The matching is NOT re-implemented here: ``authorized`` is the mapper's ``authorized`` — the one
rule behind ``EyesOnly``/``ReadOnlyUnless``/``DisabledUnless``.
"""

from __future__ import annotations

import copy
import logging
import os
from dataclasses import dataclass, field
from typing import Any, Callable

from contextvars import ContextVar

from mateu_ui.uidl import Access

#: The fields the YAML layout(s) guarding THIS request hide from the caller (eyesOnly:/access:):
#: kept out of the view model's outgoing state (Java's ComponentState.YAML_HIDDEN_ATTRIBUTE).
yaml_hidden: ContextVar[frozenset] = ContextVar("mateu_yaml_hidden", default=frozenset())

#: Those its access keys hide or lock: what the page says of them is not the request's to say.
yaml_locked: ContextVar[frozenset] = ContextVar("mateu_yaml_locked", default=frozenset())


#: Per class, the wire names hidden from the caller for THIS request although the class says nothing: the
#: page that holds it took their value from something they may not read (``scope_seals``).
hidden_of: ContextVar[dict | None] = ContextVar("mateu_hidden_of", default=None)


#: What the YAML of a class keeps from the caller where another page shows it: asked for once per class
#: and request, the first time one of its fields is.
elsewhere: ContextVar[Callable[[type], Any] | None] = ContextVar("mateu_yaml_elsewhere", default=None)


def hide(cls: type, names: Any) -> None:
    """Hides ``names`` of ``cls`` from the caller for the rest of the request. One with dashes is of a
    section the class nests: it is hidden of the section's class."""
    taken = hidden_of.get()
    if taken is None or not names:
        return
    taken.setdefault(cls, set()).update(names)
    for name in names:
        section, _, inner = name.partition("-")
        if inner:
            from .naming import camel_case
            from .nested_forms import is_nested_form_field
            from .reflection import view_fields

            for f in view_fields(cls):
                if camel_case(f.name) == section and is_nested_form_field(f):
                    hide(f.type, {inner})


def hidden_in(cls: type) -> Any:
    """The wire names of ``cls`` hidden from the caller for this request."""
    ask = elsewhere.get()
    if ask is not None:
        ask(cls)
    return (hidden_of.get() or {}).get(cls, ())


#: Per class, what its definition files keep the caller from changing, and whether they hide it too. Not what a
#: page hides because of where it took it from: that is the server's to say, not the caller's.
shut_of: ContextVar[dict | None] = ContextVar("mateu_shut_of", default=None)


def shut(cls: type, hidden: Any, locked: Any) -> None:
    """The definition files of ``cls`` hide ``hidden`` from the caller, and lock ``locked`` for them, for the rest
    of the request: wherever an object of the class is. One with dashes is of a section it nests."""
    hide(cls, hidden)
    taken = shut_of.get()
    if taken is None:
        return
    from .naming import camel_case
    from .nested_forms import is_nested_form_field
    from .reflection import view_fields

    names = taken.setdefault(cls, {})
    names.update({name: True for name in hidden})
    for name in locked:
        names.setdefault(name, False)
    sections: dict[str, tuple[set, set]] = {}
    for at, group in enumerate((hidden, locked)):
        for name in group:
            section, _, inner = name.partition("-")
            if inner:
                sections.setdefault(section, (set(), set()))[at].add(inner)
    for f in view_fields(cls) if sections else ():
        if camel_case(f.name) in sections and is_nested_form_field(f):
            shut(f.type, *sections[camel_case(f.name)])


def shut_in(cls: type) -> dict:
    """The wire names of ``cls`` a definition file of it hides from the caller (True) or locks (False)."""
    ask = elsewhere.get()
    if ask is not None:
        ask(cls)
    return (shut_of.get() or {}).get(cls) or {}


def without_yaml_hidden(state: dict) -> dict:
    """``state`` without the fields the request's layout hides from the caller (a nested
    ``<field>-x`` key of a hidden field too)."""
    hidden = yaml_hidden.get()
    if not hidden or not state:
        return state
    return _without(state, hidden)


def _without(state: dict, hidden: Any) -> dict:
    out = {}
    for key, value in state.items():
        if key in hidden or key.split("-", 1)[0] in hidden:
            continue
        # and inside the object it is of, when that travels whole
        inside = {name[len(key) + 1:] for name in hidden if name.startswith(key + "-")}
        out[key] = _without(value, inside) if inside and isinstance(value, dict) else value
    return out


ACCESS = "access"
EYES_ONLY = "eyesOnly"
READ_ONLY_UNLESS = "readOnlyUnless"
DISABLED_UNLESS = "disabledUnless"
KEYS = (ACCESS, EYES_ONLY, READ_ONLY_UNLESS, DISABLED_UNLESS)


@dataclass(frozen=True)
class Applied:
    tree: Any
    refused_actions: frozenset[str] = field(default_factory=frozenset)
    locked_fields: frozenset[str] = field(default_factory=frozenset)
    #: The fields REMOVED for the caller (eyesOnly:/access:) — a subset of ``locked_fields``, which
    #: also holds the read-only ones: a hidden field's value must not travel at all (not even as a
    #: route seed), a read-only one's does (it is drawn, with its value).
    hidden_fields: frozenset[str] = field(default_factory=frozenset)


def _strings(node: Any) -> tuple[str, ...]:
    if node is None:
        return ()
    if isinstance(node, (list, tuple)):
        return tuple(str(n) for n in node if n is not None)
    return tuple(p.strip() for p in str(node).split(",") if p.strip())


def access_of(node: Any) -> Access | None:
    """An ``access:``-shaped node as a restriction, or None when absent/empty. A string or a list
    is the roles shorthand."""
    if node is None:
        return None
    if isinstance(node, (str, list, tuple)):
        access = Access(roles=_strings(node))
    elif isinstance(node, dict):
        access = Access(
            roles=_strings(node.get("roles")),
            groups=_strings(node.get("groups")),
            scopes=_strings(node.get("scopes")),
            permissions=_strings(node.get("permissions")),
        )
    else:
        return None
    return access if access.restricts() else None


def gates_of(node: Any) -> tuple[Access, ...]:
    """What the caller must ALL hold where a definition says who may open or run something (a route, a
    file of routes, a UI, an action): there is nothing there to show read-only or disabled, so every
    access key closes it."""
    if not isinstance(node, dict):
        return ()
    return tuple(gate for key in KEYS if (gate := access_of(node.get(key))) is not None)


def closing_locks(node: Any, at: str | None = None) -> set[str]:
    """The ``readOnlyUnless:`` / ``disabledUnless:`` of a definition file that close what they are on
    (:func:`gates_of`): on a route, a file of routes, a UI or an action."""
    if isinstance(node, list):
        return set().union(*(closing_locks(child, at) for child in node))
    if not isinstance(node, dict):
        return set()
    opens = at in ("routes", "actions") or node.get("type") in ("UI", "Routes") or isinstance(node.get("routes"), list)
    found = {key for key in (READ_ONLY_UNLESS, DISABLED_UNLESS) if opens and access_of(node.get(key))}
    if at == "actions":
        return found
    for name, child in node.items():
        if name in ("routes", "actions") or at is None:
            found |= closing_locks(child, name if name in ("routes", "actions") else None)
        elif at == "routes" and name == "children":
            found |= closing_locks(child, "routes")
    return found


def note_closing_locks(directory: Any) -> None:
    """One log line for each definition file that has them: whoever wrote one may expect a read-only page."""
    from .yaml_text import safe_load

    files = sorted(directory.rglob("*")) if directory.is_dir() else []
    for path in files:
        if path.suffix not in (".yaml", ".yml") or not os.path.isfile(path):
            continue
        try:
            root = safe_load(path.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001 - said where it is used
            continue
        if keys := closing_locks(root, "actions" if path.stem == "actions" and isinstance(root, list) else
                                 "routes" if path.stem == "routes" and isinstance(root, list) else None):
            logging.getLogger("mateu_ui.yaml").warning(
                "%s: %s on a route, a UI or an action closes it to whoever does not meet it: there is nothing"
                " there to show read-only. Write access: there; for a read-only page, put the key on its layout",
                path.relative_to(directory).as_posix(),
                " and ".join(f"'{key}'" for key in sorted(keys)),
            )


def note_ignored_pages(directory: Any) -> None:
    """One log line for each page file that ends in ``.yml``: a page is looked for in the ``.yaml`` file of its
    route's name, so it is not read, and neither are the rules in it. The files a kind is read by, the partials
    and the ones another file names are read with either ending."""
    from .yaml_text import safe_load

    roots: dict[str, Any] = {}
    for path in sorted(directory.rglob("*")) if directory.is_dir() else []:
        if path.suffix in (".yaml", ".yml") and os.path.isfile(path):
            try:
                roots[path.relative_to(directory).as_posix()] = safe_load(path.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001 - said where it is used
                continue
    named: set[str] = set()

    def named_in(node: Any) -> None:
        if isinstance(node, str) and node.strip().endswith(".yml"):
            named.add(node.strip().lstrip("/"))
        elif isinstance(node, (dict, list)):
            for child in node.values() if isinstance(node, dict) else node:
                named_in(child)

    named_in(list(roots.values()))
    for at, root in roots.items():
        if not at.endswith(".yml") or at.startswith("partials/") or at in named or not isinstance(root, dict):
            continue
        if root.get("type") or not {"layout", "layoutDelta", "viewModel"} & root.keys():
            continue
        logging.getLogger("mateu_ui.yaml").warning(
            "%s is not read, so the page and the rules in it do not count: page files end in .yaml. Rename it to %s.yaml",
            at, at.removesuffix(".yml"),
        )


def guarded(holder: Any, items: list[Any]) -> list[Any]:
    """``items`` under the access keys ``holder`` declares, where the holder itself is not drawn and they
    are (a partial or its reference, an entry of the component catalogue): stacked in a
    ``VerticalLayout`` that carries them. The same items when it declares none."""
    keys = {k: holder[k] for k in KEYS if k in holder} if isinstance(holder, dict) else {}
    return [{"type": "VerticalLayout", **keys, "content": list(items)}] if items and keys else items


def declares_access(node: Any) -> bool:
    """Whether the tree declares any access key anywhere (a tree that does not can be cached)."""
    if isinstance(node, dict):
        if any(k in node for k in KEYS):
            return True
        return any(declares_access(v) for v in node.values())
    if isinstance(node, list):
        return any(declares_access(v) for v in node)
    return False


def apply(
    root: Any,
    authorized: Callable[[Any], bool],
    route_reachable: Callable[[str], bool] | None = None,
    also_refused: set[str] | frozenset[str] | None = None,
) -> Applied:
    """Applies the access keys of ``root`` for the caller ``authorized`` answers for, on a COPY.

    ``also_refused``: ids of actions refused elsewhere — the action CATALOGUE's restricted entries
    the tree names — enforced like the tree's own: buttons naming them disabled, and reported in
    ``refused_actions`` so a call that reaches the server is refused (Java's
    ``YamlAccess.apply(..., alsoRefused)``)."""
    if root is None:
        return Applied(None)
    tree = copy.deepcopy(root)
    walker = _Walker(authorized, route_reachable)
    walker.refused.update(also_refused or ())
    if walker.removes(tree, None):
        return Applied(
            None, frozenset(walker.refused), frozenset(walker.locked), frozenset(walker.hidden)
        )
    walker.walk(tree, None, False)
    if walker.refused:
        _disable_buttons_for(tree, walker.refused)
    return Applied(
        tree, frozenset(walker.refused), frozenset(walker.locked), frozenset(walker.hidden)
    )


class _Walker:
    def __init__(self, authorized, route_reachable):
        self.authorized = authorized
        self.route_reachable = route_reachable
        self.refused: set[str] = set()
        self.locked: set[str] = set()
        self.hidden: set[str] = set()

    def granted(self, access: Access | None) -> bool:
        return access is None or bool(self.authorized(access))

    def removes(self, node: Any, container_key: str | None) -> bool:
        if not isinstance(node, dict):
            return False
        gates = (
            gates_of(node)
            if container_key == "actions"
            else tuple(access_of(node.get(k)) for k in (ACCESS, EYES_ONLY))
        )
        link_refused = (
            access_of(node.get(ACCESS)) is None
            and self.route_reachable is not None
            and node.get("type") == "RouteLink"
            and node.get("route") is not None
            and not self.route_reachable(str(node.get("route")))
        )
        if not link_refused and all(self.granted(gate) for gate in gates):
            return False
        if container_key == "actions" and node.get("id") is not None:
            self.refused.add(str(node["id"]))
        self._lock_fields_under(node, hide=True)
        return True

    def walk(self, node: Any, container_key: str | None, read_only: bool) -> None:
        if isinstance(node, dict):
            is_field = node.get("type") == "FormField"
            if not self.granted(access_of(node.get(READ_ONLY_UNLESS))):
                read_only = True
            if not self.granted(access_of(node.get(DISABLED_UNLESS))):
                read_only = True  # what it holds cannot be changed either
                if not is_field:
                    node["disabled"] = True
            if read_only and is_field:
                node["readOnly"] = True
                self._lock(node)
            elif read_only and node.get("type") == "ComponentRef":
                node["readOnly"] = True  # and what it stands for
            elif read_only and "readOnly" in node:
                node["readOnly"] = True
            for key in KEYS:
                node.pop(key, None)
            for name in list(node.keys()):
                child = node[name]
                if isinstance(child, dict) and self.removes(child, name):
                    del node[name]
                elif isinstance(child, (dict, list)):
                    was_non_empty = isinstance(child, list) and bool(child)
                    self.walk(child, name, read_only)
                    # A menu group whose every entry was taken away is no group at all.
                    if (
                        was_non_empty
                        and not child
                        and name == "submenu"
                        and node.get("type") == "Menu"
                    ):
                        node["__emptied"] = True
        elif isinstance(node, list):
            kept = []
            for child in node:
                if self.removes(child, container_key):
                    continue
                self.walk(child, container_key, read_only)
                if isinstance(child, dict) and child.get("__emptied"):
                    continue
                kept.append(child)
            node[:] = kept

    def _lock(self, f: dict) -> None:
        if f.get("id") is not None:
            self.locked.add(str(f["id"]))

    def _lock_fields_under(self, node: Any, hide: bool = False) -> None:
        if isinstance(node, dict):
            if node.get("type") == "FormField":
                self._lock(node)
                if hide and node.get("id") is not None:
                    self.hidden.add(str(node["id"]))
            for v in node.values():
                self._lock_fields_under(v, hide)
        elif isinstance(node, list):
            for v in node:
                self._lock_fields_under(v, hide)


def _disable_buttons_for(node: Any, refused: set[str]) -> None:
    """Disables every Button that names an action the caller may not run."""
    if isinstance(node, dict):
        if node.get("type") == "Button" and str(node.get("actionId")) in refused:
            node["disabled"] = True
        for v in node.values():
            _disable_buttons_for(v, refused)
    elif isinstance(node, list):
        for v in node:
            _disable_buttons_for(v, refused)


__all__ = ["Applied", "access_of", "apply", "declares_access", "gates_of", "guarded", "KEYS"]
