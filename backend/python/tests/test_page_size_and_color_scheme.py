"""A listing's DEFAULT page size (``@page_size(n)`` / ``PageSizeSupplier`` → CrudlDto ``pageSize``,
used by a search that asks no size; the user's size wins) and an app's DEFAULT colour scheme
(``@app(default_color_scheme=...)`` → ``AppMetadata.defaultColorScheme`` + the served page's
``mateu-color-scheme`` meta) — the Python mirror of Java's ``@PageSize`` / ``@App(defaultColorScheme)``."""

import json
import sys
from dataclasses import dataclass
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core import color_schemes, ui_page  # noqa: E402
from mateu_ui.core import yaml_app_shell  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    ColorScheme,
    Crud,
    Listing,
    PageSizeSupplier,
    app,
    menu_item,
    page_size,
    title,
    ui,
)


@dataclass
class PsItem:
    id: str = ""
    name: str = ""


ITEMS = [PsItem(id=str(i), name=f"Item {i}") for i in range(60)]


@ui("ps-crud")
@page_size(25)
class PsCrud(Crud[PsItem]):
    def fetch(self, search):
        return list(ITEMS)


# the supplier wins over the decorator (Java's PageSizeSupplier over @PageSize)
@ui("ps-listing")
@title("Items")
@page_size(7)
class PsListing(Listing[PsItem], PageSizeSupplier):
    def page_size(self) -> int:
        return 3

    def search(self, request, http=None):
        return list(ITEMS)


@ui("ps-plain")
@title("Items")
class PsPlain(Listing[PsItem]):
    def search(self, request, http=None):
        return list(ITEMS)


@app("Dark by default", default_color_scheme=ColorScheme.DARK)
class DarkApp:
    @menu_item("Home")
    def home(self):
        return None


@app("Light by default", default_color_scheme="light")
class LightApp:
    @menu_item("Home")
    def home(self):
        return None


@app("Device decides")
class SystemApp:
    @menu_item("Home")
    def home(self):
        return None


MODULE = sys.modules[__name__]


def handler() -> SyncHandler:
    return SyncHandler(MateuRegistry(MODULE))


def as_json(inc) -> dict:
    return json.loads(json.dumps(inc.model_dump(by_alias=True, mode="json")))


def walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from walk(v)


def crud_page_size(cls, route) -> int:
    inc = as_json(handler().handle(RunActionRq(route=route, consumed_route=route, server_side_type=type_name(cls))))
    return next(n["pageSize"] for n in walk(inc) if n.get("type") == "Crud")


def search(cls, route, state) -> dict:
    inc = as_json(handler().handle(RunActionRq(
        route=route, consumed_route=route, server_side_type=type_name(cls),
        action_id="search", initiator_component_id="ps", component_state=state,
    )))
    return inc["fragments"][0]["data"]["crud"]["page"]


def app_meta(cls) -> dict:
    inc = as_json(handler().handle(RunActionRq(server_side_type=type_name(cls))))
    return inc["fragments"][0]["component"]["metadata"]


def test_a_crud_carries_its_declared_page_size():
    assert crud_page_size(PsCrud, "ps-crud") == 25


def test_a_listing_supplier_wins_over_the_decorator():
    assert crud_page_size(PsListing, "ps-listing") == 3


def test_an_undeclared_listing_keeps_the_renderer_default():
    assert crud_page_size(PsPlain, "ps-plain") == 10


def test_a_search_without_a_size_uses_the_declared_default():
    page = search(PsCrud, "ps-crud", {"page": 0})
    assert page["pageSize"] == 25 and len(page["content"]) == 25
    page = search(PsListing, "ps-listing", {"page": 1})
    assert page["pageSize"] == 3 and len(page["content"]) == 3


def test_the_users_size_wins():
    page = search(PsCrud, "ps-crud", {"page": 0, "size": 5})
    assert page["pageSize"] == 5 and len(page["content"]) == 5


def test_page_size_refuses_a_non_positive_number():
    with pytest.raises(ValueError):
        page_size(0)


def test_an_app_declares_its_default_colour_scheme():
    assert app_meta(DarkApp)["defaultColorScheme"] == "dark"
    assert app_meta(LightApp)["defaultColorScheme"] == "light"
    # system (the default): the device decides — nothing on the wire
    assert app_meta(SystemApp).get("defaultColorScheme") is None


def test_an_unknown_scheme_is_refused():
    with pytest.raises(ValueError):
        app("X", default_color_scheme="purple")


def test_a_yaml_app_shell_declares_it_too():
    def scheme(declared):
        shell = yaml_app_shell.parse({"type": "AppShell", "title": "Y", "defaultColorScheme": declared}, lambda n: None)
        return yaml_app_shell.app_component(handler().mapper, shell, "/y").metadata.default_color_scheme

    assert scheme("Dark") == "dark"
    assert scheme("light") == "light"
    assert scheme("system") is None


def test_the_served_page_carries_the_scheme_right_after_head():
    page = '<!doctype html><html><head lang="x"><script src="/assets/mateu-theme.js"></script></head></html>'
    assert color_schemes.head(page, "dark") == (
        '<!doctype html><html><head lang="x"><meta name="mateu-color-scheme" content="dark">'
        '<script src="/assets/mateu-theme.js"></script></head></html>'
    )
    assert color_schemes.head(page, None) == page
    assert color_schemes.head(page, "purple") == page
    once = color_schemes.head(page, "light")
    assert color_schemes.head(once, "dark") == once
    assert color_schemes.head("<p>no head</p>", "dark") == "<p>no head</p>"


def test_render_index_writes_the_apps_scheme():
    template = "<!doctype html><html><head><title>t</title></head><body></body></html>"
    html = ui_page.render_index(template, "", "t", app_type=DarkApp)
    assert html.startswith('<!doctype html><html><head><meta name="mateu-color-scheme" content="dark">')
    assert "mateu-color-scheme" not in ui_page.render_index(template, "", "t", app_type=SystemApp)


def test_a_yaml_only_mount_serves_its_shells_scheme(tmp_path, monkeypatch):
    """No @app class: the page of a YAML-only mount takes the scheme its `type: AppShell` declares
    (Java's YamlMounts), the same meta an @app class gets."""
    import types

    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from mateu_ui.fastapi import add_mateu

    specs = tmp_path / "specs"
    specs.mkdir()
    (specs / "routes.yaml").write_text('type: Routes\nroutes:\n  - route: ""\n    layout: shell.yaml\n')
    (specs / "shell.yaml").write_text(
        "type: AppShell\ntitle: Y\ndefaultColorScheme: dark\nmenu:\n  - {type: RouteLink, label: Home, route: home}\n"
    )
    static = tmp_path / "static"
    static.mkdir()
    (static / "_index.html").write_text(
        "<!doctype html><html><head><title>AQUIELTITULODELAPAGINA</title></head>"
        "<body>AQUIUI<mateu-ui></mateu-ui>HASTAAQUIUI</body></html>"
    )
    monkeypatch.setenv("MATEU_SPECS_DIR", str(specs))
    app_ = FastAPI()
    add_mateu(app_, types.ModuleType("yaml_only_mount"), ui=str(static))
    page = TestClient(app_, headers={"accept": "text/html"}).get("/")
    assert page.status_code == 200
    assert '<head><meta name="mateu-color-scheme" content="dark">' in page.text
