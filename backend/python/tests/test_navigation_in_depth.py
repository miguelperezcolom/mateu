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


# ── phase 2: the trail ──────────────────────────────────────────────────────────────────────


def trail_of(wire: dict):
    for f in wire.get("fragments") or []:
        trail = (f.get("data") or {}).get("_trail")
        if trail is not None:
            return trail
    return None


def crumbs(trail) -> list[str]:
    return [f"{t['route']} | {t.get('label', '<none>')} | {t['kind']}" for t in trail]


def test_a_deep_page_carries_the_trail_of_every_level():
    assert crumbs(trail_of(load("/nid/customers/acme/orders/1234/lines/3"))) == [
        "/nid/customers | Customers | collection",
        # `${data.customer.name}` is not cheap on a deep link: the client fills it
        "/nid/customers/acme | <none> | record",
        "/nid/customers/acme/orders | Orders of acme | collection",
        "/nid/customers/acme/orders/1234 | Order 1234 | record",
        # the route's own title wins over its layout's
        "/nid/customers/acme/orders/1234/lines/3 | Line 3 of 1234 | record",
    ]


def test_a_top_level_route_carries_no_trail():
    assert trail_of(load("/nid/customers")) is None


def test_routes_yaml_carries_title_and_kind():
    routes = RouteRegistry(str(FIXTURE))
    customer = routes.match("nid/customers/acme").entry
    assert customer.title == "${data.customer.name}"
    assert customer.level_kind_or_inferred() == "record"
    assert routes.match("nid/customers").entry.level_kind_or_inferred() == "collection"
    assert RouteEntry(route="x/:id", kind="Collection").level_kind_or_inferred() == "collection"


def test_a_label_is_filled_only_from_the_route_scope():
    assert routed_tabs.trail_label("Order ${route.orderId}", {"orderId": "7"}) == "Order 7"
    assert routed_tabs.trail_label("${ route.a }-${route.b}", {"a": "1", "b": "2"}) == "1-2"
    assert routed_tabs.trail_label("${data.customer.name}", {}) is None
    assert routed_tabs.trail_label("Order ${route.missing}", {}) is None
    assert routed_tabs.trail_label("Orders", {}) == "Orders"
    assert routed_tabs.trail_label("  ", {}) is None
    assert routed_tabs.segment_label("a/sales-orders") == "Sales orders"
    assert routed_tabs.segment_label("a/:id") is None


from mateu_ui.uidl import LevelKind, level, title  # noqa: E402


@title("Items")
@level(LevelKind.RECORD)
class TrailLevelItems:
    note: str = ""


@title("Item")
class TrailLevelItem:
    id: str = ""


def test_a_view_model_declares_its_level_kind(tmp_path):
    module = __name__
    (tmp_path / "routes.yaml").write_text(
        f"""routes:
  - route: lvl/items
    viewModel: {module}.TrailLevelItems
    children:
      - route: ":id"
        viewModel: {module}.TrailLevelItem
"""
    )
    h = SyncHandler(MateuRegistry(MODULE))
    h.routes = RouteRegistry(str(tmp_path))
    h.yaml_specs = YamlSpecLoader(str(tmp_path), h.routes)
    wire = h.handle(RunActionRq(route="/lvl/items/9", consumed_route="_empty", action_id="")).model_dump(
        by_alias=True, mode="json", exclude_none=True
    )
    assert crumbs(trail_of(wire)) == ["/lvl/items | Items | record", "/lvl/items/9 | Item | record"]


def test_level_refuses_an_unknown_kind():
    with pytest.raises((TypeError, ValueError)):
        level("folder")
