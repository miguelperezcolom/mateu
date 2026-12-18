"""Resolves a partial's ``ref`` into the YAML nodes it stands for — the Python analogue of Java's
``PartialRegistry`` and .NET's ``PartialRegistry``.

A partial is authored exactly like a page — one component, or a ``content:`` list of them — but has
no route and no chrome. Definitions live in ``<specs>/partials/<ref>.yaml``; a ref that already ends
in ``.yaml`` is honoured as a path relative to the specs directory, so a partial can live next to the
pages that use it.

Refs resolve to raw YAML nodes rather than to built components: the builder splices them into the
parent's node list and builds once, which is what lets a partial standing for several components
behave like those components rather than like a wrapper around them.

A ref that resolves to nothing is **not** fatal — the partial renders as no content. A page is not
worth taking down over one piece of it, and the alternative turns a typo into a 500 on every request
to every page that mentions the ref.

As in Java, a ref may also name a CLASS — ``module.QualName`` of a class already imported (nothing
is ever imported for a ref): a ``ComponentTreeSupplier`` contributes its tree, a fluent component
class an instance of itself (:meth:`PartialRegistry.from_class`). Precedence as in Java: registered
in code, then a class, then a file.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any

import yaml

from mateu_ui.core.yaml_text import safe_load as _yaml_safe_load
_NONE: list[Any] = []


class PartialRegistry:
    def __init__(self, directory: str | None = None) -> None:
        self._dir = Path(directory or os.environ.get("MATEU_SPECS_DIR") or Path("specs") / "ui")
        self._by_ref: dict[str, list[Any]] = {}
        self._registered: dict[str, list[Any]] = {}
        from mateu_ui.core import dev_specs

        dev_specs.register(self)

    def invalidate_specs(self) -> None:
        """Dev mode: a spec changed — the YAML partials are read again (code registrations stay)."""
        self._by_ref.clear()

    def register(self, ref: str, nodes: list[Any]) -> None:
        """Contribute a partial programmatically. A registration wins over a file of the same name —
        the same precedence a route registration has over the route convention."""
        self._registered[ref] = list(nodes)
        self._by_ref.pop(ref, None)

    def reset(self) -> None:
        """Forget everything registered in code, and every cached lookup. Tests."""
        self._registered.clear()
        self._by_ref.clear()

    def resolve(self, ref: str | None) -> list[Any]:
        """The YAML nodes ``ref`` stands for; empty when it resolves to nothing."""
        if not ref:
            return _NONE
        if ref in self._registered:
            return self._registered[ref]
        if ref in self._by_ref:
            return self._by_ref[ref]
        nodes = self._from_yaml(ref)
        # a ref that names nothing is not remembered: refs reach here from request-supplied YAML
        # (the live preview), and caching every one of them grew the table forever (GA review 2,
        # Y2); a found partial is a file of the deployment, bounded by what ships
        if nodes is not _NONE:
            self._by_ref[ref] = nodes
        return nodes

    def from_class(self, ref: str | None) -> list[Any] | None:
        """The components a ref naming a CLASS stands for (Java's ``PartialRegistry.fromClass``):
        None when the ref names no loaded class (a dotted YAML name is perfectly legal — the caller
        falls through to the file); a ``ComponentTreeSupplier`` subclass → its tree (built per call:
        a supplier may answer differently per request), a fluent ``Component`` subclass → a fresh
        instance; a class that cannot be built is no content and a warning. LOOKUP ONLY: the class
        must already be imported (refs also reach here from request-supplied YAML — the preview)."""
        if not ref or "." not in ref or ref.endswith((".yaml", ".yml")) or ref in self._registered:
            return None
        cls = _loaded_component_class(ref)
        if cls is None:
            return None
        from mateu_ui.uidl.views import ComponentTreeSupplier

        try:
            instance = cls()
            if isinstance(instance, ComponentTreeSupplier):
                tree = instance.component()
                return [] if tree is None else [tree]
            return [instance]
        except Exception:  # noqa: BLE001 - a broken partial costs the partial, not the page
            logging.getLogger("mateu_ui.partials").exception("Could not build partial from class %r", ref)
            return []

    @staticmethod
    def candidate_paths(ref: str) -> list[str]:
        """The paths, relative to the specs directory, a partial ``ref`` may live at, in lookup
        order. A short name is ``partials/<ref>.yaml`` (or ``.yml``); an explicit ``.yaml``/``.yml``
        path is relative to the specs directory, and the classpath spelling Java takes
        (``specs/ui/partials/x.yaml``, leading slash ignored) is honoured too — one definition
        resolves in every backend."""
        if not ref:
            return []
        if not ref.endswith((".yaml", ".yml")):
            return [f"partials/{ref}.yaml", f"partials/{ref}.yml"]
        path = ref.lstrip("/")
        return [path, path[len("specs/ui/") :]] if path.startswith("specs/ui/") else [path]

    def key(self, ref: str) -> str:
        """What identifies the partial a ref names — the file it resolves to (the ref itself when
        registered in code or missing), so two spellings of one file are one link of a cycle."""
        if ref in self._registered:
            return ref
        return next((c for c in self.candidate_paths(ref) if (self._dir / c).is_file()), ref)

    def _contained(self, relative: str) -> bool:
        """Whether ``relative`` names a file UNDER the specs directory — no ``..`` walking out of
        it, no absolute path, no symlink pointing elsewhere (GA review 2, Y2: a previewed
        ``ref: ../../x.yaml`` read any file the process could)."""
        if not relative or "\\" in relative or any(seg == ".." for seg in relative.split("/")):
            return False
        try:
            root = self._dir.resolve()
            target = (self._dir / relative).resolve()
        except (OSError, RuntimeError):
            return False
        return target != root and root in target.parents and target.is_file()

    def _from_yaml(self, ref: str) -> list[Any]:
        relative = next((c for c in self.candidate_paths(ref) if self._contained(c)), None)
        if relative is None:
            return _NONE
        path = self._dir / relative
        try:
            root = _yaml_safe_load(path.read_text())
        except (OSError, yaml.YAMLError) as e:
            # a partial that cannot be read is left out — but said, with its file and the reason
            logging.getLogger("mateu_ui.partials").warning(
                "Could not read the partial %r: %s: %s. It is left out of the page.", ref, relative, e
            )
            return _NONE
        if root is None:
            return _NONE
        return _nodes_of(root)

    def compose(self, tree: Any) -> Any:
        """The tree with its partials inlined as SOURCE — each ``{type: Partial, ref: …}`` node
        replaced by the partial's own nodes, recursively — the twin of Java's ``YamlPartials``.

        Done before anything else reads a definition, so the access keys (``eyesOnly:``,
        ``readOnlyUnless:``, ``disabledUnless:``, ``access:``) and ``${i18n.…}`` texts of a partial
        are seen by the passes that apply them per caller. Built as components, a partial had
        already lost them: a section guarded in a partial reached every caller. In a list the
        partial's nodes are spliced; in a one-component slot several are stacked in a
        ``VerticalLayout``. A ref that resolves to nothing is left for the builder (no content)."""
        if not _mentions_partial(tree):
            return tree
        return self._compose_node(tree, [])

    def _compose_node(self, node: Any, chain: list[str]) -> Any:
        if isinstance(node, list):
            out: list[Any] = []
            for child in node:
                items = self._items_of(child, chain)
                if items is None:
                    out.append(self._compose_node(child, chain))
                else:
                    out.extend(items)
            return out
        if isinstance(node, dict):
            out_map: dict[Any, Any] = {}
            for name, value in node.items():
                items = self._items_of(value, chain)
                if items is None:
                    out_map[name] = self._compose_node(value, chain)
                elif len(items) == 1:
                    out_map[name] = items[0]
                elif items:
                    out_map[name] = {"type": "VerticalLayout", "content": items}
            return out_map
        return node

    def _items_of(self, node: Any, chain: list[str]) -> list[Any] | None:
        """The composed nodes a partial node stands for; None when ``node`` is not a partial or
        names nothing (left to the builder); empty for a cycle or a nesting too deep."""
        if not (isinstance(node, dict) and node.get("type") == "Partial" and node.get("ref")):
            return None
        ref = node["ref"]
        nodes = self.resolve(ref)
        if not nodes:
            return None
        key = self.key(ref)
        if key in chain or len(chain) >= _MAX_COMPOSE_DEPTH:
            return []
        chain.append(key)
        try:
            out: list[Any] = []
            for child in nodes:
                items = self._items_of(child, chain)
                out.extend(items if items is not None else [self._compose_node(child, chain)])
            # the reference's own access keys guard everything the partial stands for
            return _guarded(node, out)
        finally:
            chain.pop()


_MAX_COMPOSE_DEPTH = 20

#: The access keys a partial document or a ``type: Partial`` reference may carry.
_ACCESS_KEYS = ("eyesOnly", "readOnlyUnless", "disabledUnless")


def _is_partial_document(root: Any) -> bool:
    """Whether a partial file's root is the "several components" document — no ``type`` (or the
    ``type: Partial`` header) and a ``content:`` list — whose components are spliced where the
    partial is named. Any other root IS one component and is kept whole."""
    return (
        isinstance(root, dict)
        and "ref" not in root
        and root.get("type") in (None, "Partial")
        and isinstance(root.get("content"), list)
    )


def _guarded(holder: Any, items: list[Any]) -> list[Any]:
    """``items`` under the access keys ``holder`` declares (a partial document's root, or the
    ``type: Partial`` reference itself): stacked in a ``VerticalLayout`` carrying them, so the access
    pass applies them to all of it — splicing them bare dropped the keys. The same items when the
    holder declares none."""
    if not items or not isinstance(holder, dict):
        return items
    keys = {k: holder[k] for k in _ACCESS_KEYS if k in holder}
    if not keys:
        return items
    return [{"type": "VerticalLayout", **keys, "content": list(items)}]


#: The one rule every reader of a partial file follows (server composition and the bundle inliner).
is_partial_document = _is_partial_document
guarded_by_access_keys = _guarded


def _nodes_of(root: Any) -> list[Any]:
    """The nodes a partial document stands for. Only the "several components" document is unwrapped
    (its own access keys kept on a wrapper); a root with a ``type`` IS one component and is kept
    whole — its ``eyesOnly``/``readOnlyUnless``/``disabledUnless``, id and style included.
    Unwrapping a typed root dropped the container and its access keys, so a guarded Card in a
    partial reached every caller."""
    if _is_partial_document(root):
        return _guarded(root, list(root["content"]))
    return [root]


def _mentions_partial(node: Any) -> bool:
    if isinstance(node, dict):
        if node.get("type") == "Partial":
            return True
        return any(_mentions_partial(v) for v in node.values())
    if isinstance(node, list):
        return any(_mentions_partial(v) for v in node)
    return False


def _subclasses(root: type) -> list[type]:
    out: list[type] = []
    todo: list[type] = list(root.__subclasses__())
    while todo:
        cls = todo.pop()
        if cls not in out:
            out.append(cls)
            todo.extend(cls.__subclasses__())
    return out


def _loaded_component_class(ref: str) -> type | None:
    """The already-imported ``ComponentTreeSupplier`` or fluent ``Component`` subclass whose
    ``module.QualName`` is ``ref`` (Mateu's own component classes are not partials)."""
    from mateu_ui.uidl.components import Component
    from mateu_ui.uidl.views import ComponentTreeSupplier

    for root in (ComponentTreeSupplier, Component):
        for cls in _subclasses(root):
            if f"{cls.__module__}.{cls.__qualname__}" == ref and not cls.__module__.startswith("mateu_ui."):
                return cls
    return None
