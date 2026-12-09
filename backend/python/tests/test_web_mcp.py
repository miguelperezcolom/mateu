"""WebMCP (``@app(web_mcp=True)``) — the Python mirror of Java's ``WebMcpSyncTest``: the browser offers
WebMCP tools only when the app asks for them (wire ``webMcp``)."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import app, ui  # noqa: E402


@ui("/webmcp-desk")
@app("Desk", web_mcp=True)
class WebMcpDesk:
    pass


@ui("/webmcp-off")
@app("Plain desk")
class WebMcpOffDesk:
    pass


MODULE = sys.modules[__name__]


def _meta(cls):
    h = SyncHandler(MateuRegistry(MODULE))
    wire = json.loads(json.dumps(h.handle(RunActionRq(server_side_type=type_name(cls))).model_dump(by_alias=True, mode="json")))
    return wire["fragments"][0]["component"]["metadata"]


def test_the_app_says_whether_web_mcp_is_on():
    assert _meta(WebMcpDesk)["webMcp"] is True
    assert _meta(WebMcpOffDesk)["webMcp"] is False
