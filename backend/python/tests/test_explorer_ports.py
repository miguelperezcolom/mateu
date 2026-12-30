"""The Python examples of the Explorer (demo/demo-explorer/src/main/ports) are shown next to the Java
ones: each file imports, and every page it declares (``@ui``/``@app``) answers without an error. The
checks they bring of their own (``test_…``, of the screens written in YAML) run too, and the servers
only have to import."""

from __future__ import annotations

import importlib
import re
import sys
from pathlib import Path
from types import ModuleType

import pytest

from mateu_ui.core.route_registry import RouteEntrySupplier
from mateu_ui.testing import MateuTest, MateuTestError

DEMO = Path(__file__).resolve().parents[3] / "demo" / "demo-explorer"
PORTS = DEMO / "src" / "main" / "ports"
FILES = sorted(PORTS.rglob("*.py"))
PACKAGE = "explorer_ports"
# the entries that navigate to "the small demo apps' pages" import them from the folder that has them
SHARED = sorted({str(file.parent) for file in FILES if file.name == "pages.py"})
# a page that a route entry puts under an app: the app opens itself instead, again and again (Java opens the page)
KNOWN = {"behaviour/menus-in-code/hotel_chain_app.py": "hotels/:code"}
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
    parameter filled with 1 (a date with one)."""
    routes = []
    for cls in vars(module).values():
        if not isinstance(cls, type) or cls.__module__ != module.__name__:
            continue
        own = cls.__dict__
        if "__mateu_ui__" in own or "__mateu_app__" in own:
            routes.append(own.get("__mateu_app_route__") or own.get("__mateu_ui__") or "")
        if issubclass(cls, RouteEntrySupplier):
            routes += [entry.route for entry in cls().routes()]
    return ["/" + re.sub(r":\w+", "1", route.strip("/").replace(":date", "2026-12-24")) for route in routes]


def test_there_are_ports() -> None:
    assert FILES, f"no Python port under {PORTS}"


def _specs(file: Path) -> str | None:
    """The definitions an example says it needs: "Set MATEU_SPECS_DIR to <folder> before…"."""
    said = re.search(r"Set MATEU_SPECS_DIR to (\S+)", file.read_text(encoding="utf-8"))
    return said and said[1]


def _own_checks(file: Path) -> bool:
    return "\ndef test_" in file.read_text(encoding="utf-8")


def _runs_apart(file: Path) -> bool:
    return file.parent.name == "server" or _own_checks(file)


@pytest.mark.parametrize("folder", sorted({f.parent for f in FILES}), ids=lambda f: str(f.relative_to(PORTS)))
def test_every_folder_has_something_to_open(folder: Path) -> None:
    files = [f for f in FILES if f.parent == folder]
    assert any(_runs_apart(f) or _pages(_load(f)) for f in files), f"{folder} declares no page"


@pytest.mark.parametrize("file", [f for f in FILES if _own_checks(f)], ids=lambda f: str(f.relative_to(PORTS)))
def test_own_checks(file: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.chdir(DEMO)
    specs = _specs(file)
    assert specs, f"{file.name} does not say where its definitions are"
    monkeypatch.setenv("MATEU_SPECS_DIR", specs)
    for name, check in vars(_load(file)).items():
        if name.startswith("test_"):
            check()


@pytest.mark.parametrize("file", [f for f in FILES if f.parent.name == "server"], ids=lambda f: str(f.relative_to(PORTS)))
def test_server_compiles(file: Path) -> None:
    compile(file.read_text(encoding="utf-8"), str(file), "exec")


@pytest.mark.parametrize("file", [f for f in FILES if not _runs_apart(f)], ids=lambda f: str(f.relative_to(PORTS)))
def test_port_answers(file: Path) -> None:
    module = _load(file)
    shells = ["/" + (cls.__dict__.get("__mateu_app_route__") or cls.__dict__.get("__mateu_ui__") or "").strip("/")
              for cls in vars(module).values() if isinstance(cls, type) and "__mateu_app__" in cls.__dict__]
    mateu = MateuTest(module)
    known = KNOWN.get(str(file.relative_to(PORTS)))
    for route in _pages(module):
        if known and route == "/" + known.replace(":code", "1"):
            with pytest.raises(MateuTestError, match="keeps redirecting"):
                mateu.open(route)
            continue
        if route in shells:
            shell = str(mateu.exchange({"route": route, "consumedRoute": ""}))
            assert "'type': 'App'" in shell, f"{route} drew no app"
            assert not [e for e in ERRORS if e in shell], route
            continue
        screen = mateu.open(route)
        assert not [m for m in screen.messages if m.is_error], f"{route}: {screen.messages}"
        assert screen.component, f"{route} drew nothing"
        for error in ERRORS:
            assert not screen.shows(error), f"{route} shows '{error}'"
