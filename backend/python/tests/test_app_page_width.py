"""``@app(page_width=PageWidth.X)`` (Java's ``@App(pageWidth)``), a code shell's ``page_width`` and a
YAML shell's ``pageWidth:`` → ``AppMetadata.page_width``: the width every page that declares none
takes before the renderer infers one (3.0.22; mirror of the .NET ``AppPageWidthTests``)."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_yaml_app_shell import handler as yaml_handler  # noqa: E402

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.dtos import MenuItem  # noqa: E402
from mateu_ui.uidl import AppShell, AppSupplier, PageWidth, app, menu_item, ui  # noqa: E402

MODULE = sys.modules[__name__]


@ui("/pagewidth-tests/wide")
@app("Wide", page_width=PageWidth.FULL_WIDTH)
class PageWidthWideApp:
    @menu_item("Overview")
    def overview(self):
        return None


@ui("/pagewidth-tests/plain")
@app("Plain")
class PageWidthPlainApp:
    @menu_item("Overview")
    def overview(self):
        return None


@ui("/pagewidth-tests/code")
@app("Code", page_width="FIXED")
class PageWidthCodeShellApp(AppSupplier):
    def get_app(self):
        return AppShell(
            title="Code",
            menu=[MenuItem(label="Overview", route="/overview", server_side_type="")],
            page_width=PageWidth.EDGE_TO_EDGE,
        )


def app_of(cls) -> dict:
    increment = SyncHandler(MateuRegistry(MODULE)).handle(RunActionRq(server_side_type=type_name(cls)))
    return increment.model_dump(by_alias=True, mode="json")["fragments"][0]["component"]["metadata"]


def test_the_app_decorator_names_the_default_and_none_names_none():
    assert app_of(PageWidthWideApp)["pageWidth"] == "fullWidth"
    assert app_of(PageWidthPlainApp).get("pageWidth") is None


def test_a_code_shell_decides_its_own_page_width():
    assert app_of(PageWidthCodeShellApp)["pageWidth"] == "edgeToEdge"


def test_an_unknown_page_width_is_refused():
    with pytest.raises(ValueError):
        app("Bad", page_width="WIDEST")


@pytest.mark.parametrize("written,expected", [("FULL_WIDTH", "fullWidth"), ("fixed", "fixed"), ("AUTO", None)])
def test_a_yaml_shell_takes_the_enum_or_the_wire_name(tmp_path, written, expected):
    (tmp_path / "routes.yaml").write_text('type: Routes\nroutes:\n  - route: ""\n    layout: shell.yaml\n')
    (tmp_path / "shell.yaml").write_text(
        "type: AppShell\n"
        "title: Records\n"
        f"pageWidth: {written}\n"
        "menu:\n"
        "  - {type: RouteLink, label: Home, route: home}\n"
    )
    meta = yaml_handler(tmp_path).handle(RunActionRq(route="")).model_dump(by_alias=True, mode="json")[
        "fragments"
    ][0]["component"]["metadata"]
    assert meta.get("pageWidth") == expected
