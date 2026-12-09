"""Dense header + grid bulk bar (design/backoffice-components.md §4, wave 1): ``Section(dense=True)``
lays a section out as read-only property cells, ``@button(for_grid=...)`` moves a button into a
grid's bulk bar (not validated, fed the grid's selected rows, its selection rule re-checked against
that grid's own selection) and ``Listing.bulk_bar()`` asks a listing for the same bar. The wire
shape is pinned by the dense-header-bulk-bar* and bulk-bar-listing conformance cases."""

import sys
from pathlib import Path
from typing import Annotated

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, action_enablement  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Listing,
    Message,
    ReadOnly,
    Required,
    Section,
    UserFacingException,
    button,
    list_toolbar_button,
    title,
    ui,
)

CALLS: list = []


class Line:
    sku: str = ""
    qty: int = 0

    def __init__(self, sku="", qty=0):
        self.sku, self.qty = sku, qty


@ui("/bb-order")
@title("Order")
class Order:
    number: Annotated[str, Section("Header", dense=True)] = "A-1"
    customer: Annotated[str, Required()] = ""
    lines: Annotated[list[Line], Section("Lines"), ReadOnly()] = None  # type: ignore[assignment]
    notes: str = "-"

    def __init__(self):
        self.lines = [Line("L1", 1), Line("L2", 2), Line("L3", 3)]

    @button(for_grid="lines", order=2, selection="many")
    def ship(self, picked: list[Line]):
        CALLS.append(("ship", [line.sku for line in picked]))
        return Message.success("shipped")

    @button(for_grid="lines", order=1, group="More", selection="one")
    def split(self, picked: list[Line]):
        CALLS.append(("split", [line.sku for line in picked]))

    @button
    def save(self):
        CALLS.append(("save", None))


@ui("/bb-narrow")
class NarrowHeader:
    a: Annotated[str, Section("Head", dense=True, columns=2)] = "1"
    b: str = "2"
    c: str = "3"


@ui("/bb-listing")
class Shelf(Listing[Line]):
    def search(self, request, http=None):
        return [Line("L1", 1)]

    def bulk_bar(self) -> bool:
        return True

    @list_toolbar_button(selection="many")
    def archive(self, selection: list[Line]):
        return Message.success("archived")


@ui("/bb-plain-listing")
class PlainShelf(Listing[Line]):
    def search(self, request, http=None):
        return []


def _handler():
    return SyncHandler(MateuRegistry(sys.modules[__name__]))


def _run(cls, route, action_id="", state=None):
    return _handler().handle(RunActionRq(
        route=route, consumed_route=route, action_id=action_id,
        server_side_type=f"{__name__}.{cls.__name__}", component_state=state or {},
    ))


def _walk(node, out):
    meta = getattr(node, "metadata", None)
    if meta is not None:
        out.append(meta)
        content = getattr(meta, "content", None)
        if content is not None:
            _walk(content, out)
    for child in getattr(node, "children", None) or []:
        _walk(child, out)
    return out


def _metas(cls, route):
    return _walk(_run(cls, route).fragments[0].component, [])


def _field(metas, field_id):
    return next(m for m in metas if getattr(m, "type", None) == "FormField" and m.field_id == field_id)


def test_a_dense_section_is_read_only_property_cells_in_four_columns():
    metas = _metas(Order, "/bb-order")
    for fid in ("number", "customer"):
        cell = _field(metas, fid)
        assert cell.property_cell and cell.read_only
    layouts = [m for m in metas if getattr(m, "type", None) == "FormLayout"]
    assert layouts[0].max_columns == 4 and not layouts[0].labels_aside
    # the other section is a regular one
    assert not _field(metas, "notes").property_cell


def test_a_dense_section_keeps_its_declared_columns():
    layouts = [m for m in _metas(NarrowHeader, "/bb-narrow") if getattr(m, "type", None) == "FormLayout"]
    assert layouts[0].max_columns == 2


def test_the_grid_carries_its_bulk_bar_and_the_page_does_not():
    increment = _run(Order, "/bb-order")
    metas = _walk(increment.fragments[0].component, [])
    grid = _field(metas, "lines")
    assert grid.read_only and not grid.property_cell
    # ordered (split has order 1, inside More; ship has order 2) and grouped
    more, ship = grid.bulk_actions
    assert more.label == "More" and [c.action_id for c in more.children] == ["split"]
    assert more.children[0].enabled_when == "selectionCount == 1"
    assert ship.action_id == "ship" and ship.rows_selected_required
    page = next(m for m in metas if getattr(m, "type", None) == "Page")
    assert [b.action_id for b in page.buttons] == ["save"]
    actions = {a.id: a for a in increment.fragments[0].component.actions}
    assert not actions["ship"].validation_required and not actions["split"].validation_required
    assert actions["save"].validation_required


def test_a_grid_without_bulk_buttons_has_no_bar():
    assert _field(_metas(Order, "/bb-order"), "number").bulk_actions is None


def test_a_bulk_action_gets_the_grids_selection_and_skips_validation():
    CALLS.clear()
    # customer is Required() and empty: a page button would be refused
    _run(Order, "/bb-order", "ship", {"lines_selected_items": [{"sku": "L1", "qty": 1}, {"sku": "L3", "qty": 3}]})
    assert CALLS == [("ship", ["L1", "L3"])]


def test_the_selection_rule_reads_the_buttons_own_grid():
    CALLS.clear()
    # another grid's single selection sorts first: the bar's own grid (two rows) decides
    state = {"a_selected_items": [{"sku": "X"}], "lines_selected_items": [{"sku": "L1"}, {"sku": "L2"}]}
    with pytest.raises(UserFacingException, match="Select one row"):
        _run(Order, "/bb-order", "split", state)
    assert CALLS == []
    _run(Order, "/bb-order", "split", {"a_selected_items": [{"sku": "X"}, {"sku": "Y"}],
                                         "lines_selected_items": [{"sku": "L2"}]})
    assert CALLS == [("split", ["L2"])]


@pytest.mark.parametrize("state,listing_id,expected", [
    ({"lines_selected_items": [1, 2], "a_selected_items": [3]}, "lines", [1, 2]),
    ({"lines_selected_items": [1, 2], "a_selected_items": [3]}, None, [3]),
    ({"a_selected_items": [3]}, "lines", [3]),
])
def test_selection_of_prefers_the_listing_id(state, listing_id, expected):
    assert action_enablement.selection_of(state, listing_id) == expected


def test_a_listing_asks_for_the_bulk_bar():
    crud = next(m for m in _metas(Shelf, "/bb-listing") if getattr(m, "type", None) == "Crud")
    assert crud.bulk_bar is True
    plain = next(m for m in _metas(PlainShelf, "/bb-plain-listing") if getattr(m, "type", None) == "Crud")
    assert plain.bulk_bar is False
