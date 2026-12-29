"""The Python examples of the Explorer (demo/demo-explorer/src/main/ports) are shown next to the Java
ones: each file imports, and every page it declares (``@ui``/``@app``) answers without an error."""

from __future__ import annotations

import importlib
import re
import sys
from pathlib import Path
from types import ModuleType

import pytest

from mateu_ui.core.route_registry import RouteEntrySupplier
from mateu_ui.testing import MateuTest

PORTS = Path(__file__).resolve().parents[3] / "demo" / "demo-explorer" / "src" / "main" / "ports"
FILES = sorted(PORTS.rglob("*.py"))
PACKAGE = "explorer_ports"
# the entries that navigate to "the small demo apps' pages" import them from the folder that has them
SHARED = sorted({str(file.parent) for file in FILES if file.name == "pages.py"})
ERRORS = ("Page not found", "Route not found", "Unknown metadata type", "Something went wrong")


def _package(name: str, path: list[str]) -> None:
    if name not in sys.modules:
        module = ModuleType(name)
        module.__path__ = path
        sys.modules[name] = module


def _load(file: Path) -> ModuleType:
    """The folders have dashes in their names, so the packages are made here."""
    name = PACKAGE
    _package(name, [str(PORTS)])
    folder = PORTS
    for part in file.parent.relative_to(PORTS).parts:
        name, folder = f"{name}.{part}", folder / part
        _package(name, [str(folder), *SHARED])
    # the folder is shown by the Explorer and copied into its jar: no __pycache__ in it
    written, sys.dont_write_bytecode = sys.dont_write_bytecode, True
    try:
        return importlib.import_module(f"{name}.{file.stem}")
    finally:
        sys.dont_write_bytecode = written


def _pages(module: ModuleType) -> list[str]:
    """The routes of its ``@ui``/``@app`` classes and of its route entry suppliers, any path
    parameter filled with 1."""
    routes = []
    for cls in vars(module).values():
        if not isinstance(cls, type) or cls.__module__ != module.__name__:
            continue
        own = cls.__dict__
        if "__mateu_ui__" in own or "__mateu_app__" in own:
            routes.append(own.get("__mateu_app_route__") or own.get("__mateu_ui__") or "")
        if issubclass(cls, RouteEntrySupplier):
            routes += [entry.route for entry in cls().routes()]
    return ["/" + re.sub(r":\w+", "1", route.strip("/")) for route in routes]


def test_there_are_ports() -> None:
    assert FILES, f"no Python port under {PORTS}"


@pytest.mark.parametrize("file", FILES, ids=[str(f.relative_to(PORTS)) for f in FILES])
def test_port_answers(file: Path) -> None:
    module = _load(file)
    routes = _pages(module)
    assert routes, f"{file.name} declares no page"
    mateu = MateuTest(module)
    for route in routes:
        screen = mateu.open(route)
        assert not [m for m in screen.messages if m.is_error], f"{route}: {screen.messages}"
        assert screen.component, f"{route} drew nothing"
        for error in ERRORS:
            assert not screen.shows(error), f"{route} shows '{error}'"
