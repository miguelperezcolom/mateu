"""A definition-only page whose route ``data:`` names a PROXIED source: the browser asks the server
(``__restfetch__`` kind ``data``) and the server answers with the record. Nothing declared that
source on the server side, so the fetch answered ``{}`` and the record page stayed empty (found on
the pages mateu-openapi generates, whose sources are proxied by default). Java's
ProxiedRouteDataSyncTest."""

from __future__ import annotations

import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.core.rest_source_registry import RestSourceRegistry  # noqa: E402
from mateu_ui.core.route_registry import RouteRegistry  # noqa: E402
from mateu_ui.core.yaml_spec_loader import YamlSpecLoader  # noqa: E402

MODULE = sys.modules[__name__]


class _Person(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802 - the stdlib's name
        body = json.dumps({"id": 7, "name": "Wedge Antilles"}).encode()
        self.send_response(200 if self.path == "/api/people/7" else 404)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):  # quiet
        pass


def test_a_proxied_route_data_source_is_fetched_by_the_server(tmp_path):
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Person)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f"http://127.0.0.1:{server.server_address[1]}"
        (tmp_path / "routes.yaml").write_text(
            "routes:\n  - route: person/:id\n    layout: person.yaml\n    data: person-get\n"
        )
        (tmp_path / "sources.yaml").write_text(
            "type: Sources\nsources:\n  - name: person-get\n    source:\n"
            f"      url: '{base}/api/people/${{state.id}}'\n      proxy: true\n"
        )
        (tmp_path / "person.yaml").write_text(
            "type: Form\ntitle: '${state.name}'\ncontent:\n"
            "  - {type: FormField, id: name, label: Name, dataType: string}\n"
        )
        registry = MateuRegistry(MODULE)
        h = SyncHandler(registry, rest_sources=RestSourceRegistry(directory=str(tmp_path), classes=registry.classes))
        h.routes = RouteRegistry(str(tmp_path))
        h.yaml_specs = YamlSpecLoader(str(tmp_path), h.routes)

        load = h.handle(RunActionRq(route="person/7")).model_dump(by_alias=True, mode="json")
        assert "__restdata__" in json.dumps(load)

        fetched = h.handle(
            RunActionRq(
                route="person/7",
                action_id="__restfetch__",
                component_state={"id": "7"},
                parameters={"_sourceKind": "data", "_sourceId": "__restdata__"},
            )
        ).model_dump(by_alias=True, mode="json")
        assert fetched["appData"]["_restfetch"]["name"] == "Wedge Antilles"
    finally:
        server.shutdown()
