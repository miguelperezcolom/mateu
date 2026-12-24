"""Definition files that cannot be read. One may have been closing something — a route, a field, an
action — so what depends on it is refused until it is fixed, and the rest of the application works.
The log says the file and the line; the user, only that the page is not available (in development
mode, the file and the line too)."""

from __future__ import annotations

import logging
import os
import re
from pathlib import Path
from typing import Any, NoReturn

import yaml

from mateu_ui.core.yaml_text import safe_load
from mateu_ui.uidl.messages import UserFacingException

_log = logging.getLogger("mateu.yaml_specs")

_NAMED = {
    "routes": "Routes",
    "actions": "Actions",
    "components": "Components",
    "sources": "Sources",
    "offline": "Offline",
    "types": "Types",
}
#: However it is written; to take a page for a file of routes only refuses more.
_ROUTES = re.compile(r"\broutes[\"']?\s*:|\btype[\"']?\s*:\s*(!\S*\s+)?[\"']?(Routes|UI)\b")
_TYPE = re.compile(r"\btype[\"']?\s*:\s*(?:!\S*\s+)?[\"']?(Actions|Sources|Components)\b")
#: What says it is something else: a page, or another kind of file.
_PAGE = re.compile(r"\b(?:layout[\"']?\s*:|type[\"']?\s*:\s*(?:!\S*\s+)?[\"']?[A-Z])")
_VIEW_MODEL = re.compile(r"\bviewModel[\"']?\s*:\s*(?:!\S*\s+)?[\"']?([\w.$-]+)")
_SOURCE = re.compile(r"(source|mark_?read)$", re.IGNORECASE)


def _kind_said(text: str) -> str | None:
    if _ROUTES.search(text):
        return "Routes"
    said = _TYPE.search(text)
    return said.group(1) if said else "" if _PAGE.search(text) else None


def text_of(path: Path) -> str | None:
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, ValueError):
        return None


def view_model_in(path: Path) -> str | None:
    """The view class a definition names, also when the rest of it cannot be read."""
    found = _VIEW_MODEL.search(text_of(path) or "")
    return found.group(1) if found else None


def refuse(problem: str) -> NoReturn:
    """Refuses the request, for what ``problem`` says."""
    from mateu_ui.core import dev_specs

    _log.error(
        "Refused request: a definition cannot be read: %s. What depends on it is not served until it is fixed",
        problem,
    )
    said = "This page is not available."
    raise UserFacingException(f"{said} Development mode: {problem}" if dev_specs.enabled() else said, "Not available")


class UnreadableFiles:
    """The files of a specs directory that cannot be read, found once (dev mode: once per change)."""

    def __init__(self, directory: Path, registry: Any, partials: Any) -> None:
        self._dir = directory
        self._registry = registry
        self._partials = partials
        self._found: dict[str, tuple[str | None, str]] | None = None
        self._by_route: dict[str, str | None] = {}

    def reset(self) -> None:
        self._found = None
        self._by_route = {}

    def _files(self) -> dict[str, tuple[str | None, str]]:
        """By name: what kind of file it is ("" for a page, None when nothing says) and what is wrong."""
        if self._found is None:
            found: dict[str, tuple[str | None, str]] = {}
            files = sorted(self._dir.rglob("*")) if self._dir.is_dir() else []
            for error in self._unlisted():
                # what it holds cannot be known
                name = Path(error.filename).relative_to(self._dir).as_posix() + "/"
                found[name] = (None, f"{name}: {error.strerror}")
            listed: set[Path] = set()
            for path in files:
                if path.suffix not in (".yaml", ".yml") or os.path.isdir(path):
                    continue
                name = path.relative_to(self._dir).as_posix()
                kind = _NAMED.get(path.stem)
                text = None
                try:
                    text = path.read_text(encoding="utf-8")
                    root = safe_load(text)
                    if isinstance(root, dict) and root.get("type") == "UI":
                        routes = root.get("routes")
                        for r in [routes] if isinstance(routes, str) else routes if isinstance(routes, list) else []:
                            if isinstance(r, str):
                                listed.add((self._dir / r).resolve())
                except (OSError, ValueError, yaml.YAMLError) as e:
                    mark = getattr(e, "problem_mark", None)
                    where = f"{name}, line {mark.line + 1}" if mark is not None else name
                    why = getattr(e, "problem", None) or getattr(e, "strerror", None) or type(e).__name__
                    if kind is None and text is not None:
                        kind = _kind_said(text)
                    found[name] = (kind, f"{where}: {why}")
            for name, (_, problem) in list(found.items()):
                if (self._dir / name).resolve() in listed:
                    found[name] = ("Routes", problem)
            self._found = found
        return self._found

    def _unlisted(self) -> list[OSError]:
        errors: list[OSError] = []
        for _ in os.walk(self._dir, onerror=errors.append) if self._dir.is_dir() else ():
            pass
        return errors

    def of_kind(self, *kinds: str) -> str | None:
        return next((problem for kind, problem in self._files().values() if kind in kinds), None)

    def routes(self) -> str | None:
        """Why the routes cannot be known: a file that declares them cannot be read, so nobody can say
        which it closed. One nothing is known of may be such a file, unless a route or a partial names it."""
        problem = self.of_kind("Routes", "UI")
        if problem is None and any(kind is None for kind, _ in self._files().values()):
            pages = {str(e.definition or "").strip().lstrip("/") for e in self._registry.authored().routes}
            problem = next(
                (p for name, (kind, p) in self._files().items()
                 if kind is None and name not in pages and not name.startswith("partials/")),
                None,
            )
        return problem

    def of_route(self, route: str) -> str | None:
        """Why what ``route`` draws, or who may see it, cannot be known: its layout is named and missing,
        or cannot be read, or uses something that cannot be."""
        if route not in self._by_route:
            found = self._of_route(route)
            if found is not None or len(self._by_route) >= 4096:
                return found
            self._by_route[route] = found
        return self._by_route[route]

    def _of_route(self, route: str) -> str | None:
        from mateu_ui.core.route_registry import has_unsafe_segments

        if has_unsafe_segments(route):
            return None
        match = self._registry.match(route)
        entry = match.entry if match is not None else None
        declared = str((entry.definition if entry is not None else None) or "").strip()
        name = declared.lstrip("/") or f"{route}.yaml"
        path = self._dir / name
        if not os.path.isfile(path):
            return f"{name}: it does not exist, and the route '{entry.route}' names it" if declared and entry else None
        if (problem := self._at(path)) is not None:
            return problem
        tree = safe_load(path.read_text(encoding="utf-8"))
        actions = self.of_kind("Actions")
        if actions is not None:
            from mateu_ui.core.action_registry import catalogue_ids_named_by

            if catalogue_ids_named_by(self._partials.compose(tree)):
                return actions
        said = {"data": getattr(entry, "data", None), "app_data": getattr(entry, "app_data", None)}
        return self._in(tree, []) or self._in(said, [])

    def _at(self, path: Path) -> str | None:
        try:
            found = self._files().get(path.resolve().relative_to(self._dir.resolve()).as_posix())
        except (OSError, ValueError):
            return None
        return found[1] if found is not None else None

    def _missing(self, ref: str, key: str) -> bool:
        try:
            if os.path.isfile(self._dir / key):
                return False
        except OSError:
            return True
        return not self._partials.resolve(ref) and self._partials.from_class(ref) is None

    def _in(self, node: Any, chain: list[str]) -> str | None:
        if len(chain) > 20:
            return None
        if isinstance(node, list):
            return next((found for n in node if (found := self._in(n, chain))), None)
        if not isinstance(node, dict):
            return None
        ref = node.get("ref")
        why: str | None = None
        if node.get("type") == "Partial" and ref:
            key = self._partials.key(str(ref))
            if self._missing(str(ref), key):
                return f"{self._partials.candidate_paths(str(ref))[0]}: it does not exist, and a definition names it"
            path = self._dir / key
            if key not in chain and os.path.isfile(path):
                why = self._at(path) or self._in(safe_load(path.read_text(encoding="utf-8")), [*chain, key])
        elif node.get("type") == "ComponentRef":
            # a business component may draw any of them
            why = self.of_kind("Components", "Sources", "Actions")
        elif ref and node.get("type") is None:
            why = self.of_kind("Sources")
        if why is None and any(isinstance(v, str) and _SOURCE.search(str(k)) for k, v in node.items()):
            why = self.of_kind("Sources")
        return why or next((found for v in node.values() if (found := self._in(v, chain))), None)
