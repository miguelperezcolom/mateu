"""A back-office record page (the "record page spacing" report, 2026-12) — the Python mirror of
Java's ``RecordPageSpacingSyncTest``: zoned columns keep a real gutter, and a grid that opens a
section or a tab named like it does not repeat that title as its own label."""

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import Label, Section, Tab, read_only, title, ui, zones  # noqa: E402


@dataclass
class Line:
    description: str = ""
    status: str = ""


@ui("record-spacing-zones")
@title("Zoned record")
@read_only
@zones(("a", "60%"), ("b", "40%"))
class ZonedRecord:
    audit: Annotated[str, Section("Booking", zone="a", property_list=True)] = "IKABRTOVA (06/12/2026)"
    net: Annotated[str, Section("Sale", zone="b", property_list=True)] = "147.00"


@ui("record-spacing-sections")
@title("Sectioned record")
@read_only
class SectionedRecord:
    locator: Annotated[str, Section("Header")] = "1411569"
    services: Annotated[list[Line], Section("Services")] = [Line("x", "OK")]
    note: Annotated[str, Section("Notes")] = "n"
    notes: Annotated[list[Line], Section("Notes")] = [Line("x", "OK")]
    other: Annotated[list[Line], Section("Other"), Label("Lines")] = [Line("x", "OK")]


@ui("record-spacing-tabs")
@title("Tabbed record")
@read_only
class TabbedRecord:
    passengers: Annotated[list[Line], Tab("Passengers")] = [Line("x", "OK")]
    lines: Annotated[list[Line], Tab("Rooms")] = [Line("x", "OK")]


MODULE = sys.modules[__name__]


def component_tree(view_cls) -> dict:
    handler = SyncHandler(MateuRegistry(MODULE))
    inc = handler.handle(RunActionRq(server_side_type=type_name(view_cls)))
    return inc.model_dump(by_alias=True, mode="json")["fragments"][0]["component"]


def walk(node):
    if not isinstance(node, dict):
        return
    yield node
    meta = node.get("metadata")
    if isinstance(meta, dict) and isinstance(meta.get("content"), dict):
        yield from walk(meta["content"])
    for child in node.get("children") or []:
        yield from walk(child)


def metadata_of(root, meta_type: str) -> list[dict]:
    return [
        c["metadata"]
        for c in walk(root)
        if isinstance(c.get("metadata"), dict) and c["metadata"].get("type") == meta_type
    ]


def label_of(field_id: str, view=SectionedRecord) -> str:
    return next(
        m.get("label", "")
        for m in metadata_of(component_tree(view), "FormField")
        if m["fieldId"] == field_id
    )


def test_zoned_columns_keep_a_gutter():
    grids = metadata_of(component_tree(ZonedRecord), "ResponsiveGrid")
    assert grids and grids[0]["gap"] == "2rem"


def test_a_grid_opening_a_section_named_like_it_drops_its_label():
    assert label_of("services") == ""


def test_a_grid_named_like_the_tab_it_opens_drops_its_label():
    assert label_of("passengers", TabbedRecord) == ""


def test_a_grid_after_other_fields_keeps_its_label():
    assert label_of("notes") == "Notes"


def test_a_grid_named_otherwise_keeps_its_label():
    assert label_of("other") == "Lines"
    assert label_of("lines", TabbedRecord) == "Lines"
