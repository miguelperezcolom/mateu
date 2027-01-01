"""A crud's record page opened from a row (view / edit / new) carries what its record class
declares about the frame: ``@toc(False)`` turns the section index off and ``@page_width`` names the
width — mirrors Java's RecordPageTocSyncTest (3.0.22)."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.uidl import Crud, PageWidth, page_width, title, toc, ui  # noqa: E402


@toc(False)
@page_width(PageWidth.FULL_WIDTH)
class Ticket:
    id: str = ""
    title: str = ""

    def __init__(self, id: str = "", title: str = ""):
        self.id = id
        self.title = title


@ui("toc-tickets")
@title("Tickets")
class TicketsCrud(Crud[Ticket]):
    element_type = Ticket

    def fetch(self, search):
        return [Ticket("1", "Printer on fire")]

    def save(self, entity):
        pass


def pages(route: str) -> list[dict]:
    handler = SyncHandler(MateuRegistry(sys.modules[__name__]))
    wire = json.loads(
        handler.handle(RunActionRq(route=route, serverSideType=f"{__name__}.TicketsCrud")).model_dump_json(by_alias=True)
    )
    found: list[dict] = []

    def walk(node):
        if isinstance(node, dict):
            if node.get("type") == "ServerSide" and node.get("pageWidth"):
                found.append({"pageWidth": node["pageWidth"]})
            meta = node.get("metadata")
            if isinstance(meta, dict) and meta.get("type") == "Page":
                found.append({"toc": meta.get("toc")})
                if meta.get("pageWidth"):
                    found.append({"onPage": meta["pageWidth"]})
            for v in node.values():
                walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(wire)
    return found


def test_the_record_view_editor_and_creation_form_keep_the_declared_toc_and_width():
    for route in ("/toc-tickets/1", "/toc-tickets/1/edit", "/toc-tickets/new"):
        found = pages(route)
        assert {"toc": False} in found, (route, found)
        assert {"pageWidth": "fullWidth"} in found, (route, found)
        assert {"onPage": "fullWidth"} in found, (route, found)
