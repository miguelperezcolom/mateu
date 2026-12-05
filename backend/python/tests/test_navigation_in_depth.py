"""Navigating datasets in depth, phase 1 — the Python mirror of Java's NavigationInDepthSyncTest and
.NET's NavigationInDepthTests, over the SAME fixture (backend/shared/core/src/test/resources/
navigation-in-depth): ``display: page | slot`` on a child route, the ``route`` scope
(``_routeParams`` in each drawn view's data, ``${route.x}`` on the proxied leg and in the window
title) and relative row routes (a bare rowRoute naming a level below → ``./…``)."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, routed_tabs  # noqa: E402
from mateu_ui.core.route_registry import RouteEntry, RouteRegistry  # noqa: E402
from mateu_ui.core.url_template import interpolate_url, resolve_expression, template_text  # noqa: E402
from mateu_ui.core.yaml_spec_loader import YamlSpecLoader  # noqa: E402

MODULE = sys.modules[__name__]
FIXTURE = (
    Path(__file__).resolve().parents[2]
    / "shared" / "core" / "src" / "test" / "resources" / "navigation-in-depth" / "specs" / "ui"
)


def load(route: str) -> dict:
    h = SyncHandler(MateuRegistry(MODULE))
    h.routes = RouteRegistry(str(FIXTURE))
    h.yaml_specs = YamlSpecLoader(str(FIXTURE), h.routes)
    return h.handle(RunActionRq(route=route, consumed_route="_empty", action_id="")).model_dump(
        by_alias=True, mode="json", exclude_none=True
    )


def route_params_of(wire: dict):
    for f in wire.get("fragments") or []:
        params = (f.get("data") or {}).get("_routeParams")
        if params is not None:
            return params
    return None


def row_routes_of(node) -> list[str]:
    found: list[str] = []

    def walk(n):
        if isinstance(n, dict):
            for k, v in n.items():
                if k == "rowRoute" and isinstance(v, str):
                    found.append(v)
                else:
                    walk(v)
        elif isinstance(n, list):
            for v in n:
                walk(v)

    walk(node)
    return found


def test_routes_yaml_carries_display():
    routes = RouteRegistry(str(FIXTURE))
    assert routes.match("nid/customers/acme/orders").entry.display == "page"
    assert routes.match("nid/customers/acme").entry.display is None


def test_a_deep_page_carries_the_path_parameters_of_every_level():
    params = route_params_of(load("/nid/customers/acme/orders/1234/lines/3"))
    assert params == {"customerId": "acme", "orderId": "1234", "lineId": "3"}


def test_the_window_is_named_from_the_route_scope():
    wire = load("/nid/customers/acme/orders/1234")
    assert {"type": "SetWindowTitle", "data": "Order 1234"}.items() <= next(
        c for c in wire["commands"] if c["type"] == "SetWindowTitle"
    ).items()


def test_a_route_without_parameters_carries_no_route_scope():
    assert route_params_of(load("/nid/customers")) is None


@pytest.mark.parametrize(
    "route, expected",
    [
        ("/nid/customers/acme", ["./orders/${row.id}"]),
        ("/nid/customers/acme/orders/1234", ["./lines/${row.id}", "products/${row.id}"]),
        ("/nid/customers", ["nid/customers/${row.id}"]),
        ("/nid/customers/acme/orders", ["./${row.id}"]),
    ],
)
def test_a_bare_row_route_that_names_a_level_below_becomes_relative(route, expected):
    assert row_routes_of(load(route)) == expected


class _Master:
    __mateu_app__ = True


class _Registry:
    def authored_type(self, name):
        return _Master if name == "x.Master" else None


def test_a_page_child_is_not_a_tab_and_is_not_rendered_by_the_master(tmp_path):
    routes = RouteRegistry(
        str(tmp_path),
        supplied=[
            RouteEntry(route="customers/:customerId", view_model="x.Master"),
            RouteEntry(route="customers/:customerId/notes", view_model="x.Notes", parent="customers/:customerId"),
            RouteEntry(
                route="customers/:customerId/shipments",
                view_model="x.Shipments",
                parent="customers/:customerId",
                display="page",
            ),
            RouteEntry(
                route="customers/:customerId/shipments/:shipmentId",
                view_model="x.Shipment",
                parent="customers/:customerId/shipments",
            ),
        ],
    )
    registry = _Registry()
    tokens = routed_tabs.begin("/customers/7", [], routes, registry)
    try:
        assert [c.path for c in routed_tabs.visible_children_of(routes, "/customers/7")] == ["/customers/7/notes"]
        assert routed_tabs.pending_app_ancestor(routes, registry, "/customers/7/notes", "_empty") is not None
        assert routed_tabs.pending_app_ancestor(routes, registry, "/customers/7/shipments", "_empty") is None
        assert routed_tabs.pending_app_ancestor(routes, registry, "/customers/7/shipments/9", "_empty") is None
        assert routed_tabs.route_params(routes, "/customers/7/shipments/9") == {
            "customerId": "7",
            "shipmentId": "9",
        }
    finally:
        routed_tabs.end(tokens)


def _url(template: str, route: dict) -> str:
    return interpolate_url(template, lambda e: template_text(resolve_expression(e, {}, lambda _k: None, route)))


def test_a_proxied_url_reads_the_route_scope_and_a_route_value_never_chooses_the_origin():
    route = {"customerId": "a b", "host": "https://evil"}
    assert (
        _url("https://api.example.com/customers/${route.customerId}/orders?from=${route.orderId ?? 0}", route)
        == "https://api.example.com/customers/a%20b/orders?from=0"
    )
    with pytest.raises(ValueError):
        _url("${route.host}/x", route)
