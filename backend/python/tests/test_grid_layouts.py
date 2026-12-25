"""User-switchable result views: a listing's (or crud's) ``grid_layouts()`` travel as
``gridLayouts``, with ``gridLayout`` the default — the Python mirror of Java's GridLayoutsSyncTest.
The full wire is pinned by the grid-layouts conformance case."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core.mapper import grid_layouts  # noqa: E402
from mateu_ui.uidl import Crud, Listing, ListingData, title, ui  # noqa: E402
from mateu_ui.uidl import components as fluent  # noqa: E402

MODULE = sys.modules[__name__]


class GlProduct:
    name: str = ""
    price: float = 0.0

    def __init__(self, name="", price=0.0):
        self.name, self.price = name, price


class GlProducts(Listing[GlProduct]):
    def search(self, request, http=None):
        rows = [GlProduct("Desk", 199.0)]
        return ListingData(rows, total_elements=1, page_size=1)


@ui("/gl-switchable")
@title("Products")
class GlSwitchable(GlProducts):
    def grid_layouts(self):
        return ["table", "list", "cards"]


@ui("/gl-declared-default")
@title("Products")
class GlDeclaredDefault(GlProducts):
    def grid_layout(self):
        return "cards"

    def grid_layouts(self):
        return ["table", "masterDetail"]


@ui("/gl-listed-default")
@title("Products")
class GlListedDefault(GlProducts):
    def grid_layout(self):
        return "list"

    def grid_layouts(self):
        return ["table", "list", "cards"]


@ui("/gl-single")
@title("Products")
class GlSingle(GlProducts):
    def grid_layouts(self):
        return ["cards", "tree", "auto", "cards"]


@ui("/gl-plain")
@title("Products")
class GlPlain(GlProducts):
    pass


class GlItem:
    id: str = ""
    name: str = ""

    def __init__(self, id="", name=""):
        self.id, self.name = id, name


@ui("/gl-items")
@title("Items")
class GlItemsCrud(Crud[GlItem]):
    def fetch(self, search):
        return [GlItem("1", "One")]

    def get(self, id):
        return None

    def save(self, entity):
        pass

    def delete(self, id):
        pass

    def grid_layouts(self):
        return ["cards", "table"]


def _find_crud(node):
    if isinstance(node, dict):
        meta = node.get("metadata")
        if isinstance(meta, dict) and meta.get("type") == "Crud":
            return meta
        for value in node.values():
            found = _find_crud(value)
            if found is not None:
                return found
    elif isinstance(node, list):
        for value in node:
            found = _find_crud(value)
            if found is not None:
                return found
    return None


def listing(cls) -> dict:
    inc = SyncHandler(MateuRegistry(MODULE)).handle(RunActionRq(server_side_type=type_name(cls)))
    crud = _find_crud(inc.model_dump(by_alias=True, mode="json", exclude_none=True))
    assert crud is not None
    return crud


def test_the_first_declared_layout_is_the_default():
    crud = listing(GlSwitchable)
    assert crud["gridLayouts"] == ["table", "list", "cards"]
    assert crud["gridLayout"] == "table"


def test_a_declared_grid_layout_is_the_default_and_offered_first_when_the_list_leaves_it_out():
    crud = listing(GlDeclaredDefault)
    assert crud["gridLayout"] == "cards"
    assert crud["gridLayouts"] == ["cards", "table", "masterDetail"]


def test_a_declared_grid_layout_the_list_holds_keeps_the_developers_order():
    crud = listing(GlListedDefault)
    assert crud["gridLayout"] == "list"
    assert crud["gridLayouts"] == ["table", "list", "cards"]


def test_tree_auto_and_duplicates_are_not_choices_and_one_choice_is_no_switcher():
    crud = listing(GlSingle)
    assert "gridLayouts" not in crud
    assert crud["gridLayout"] == "auto"


def test_a_listing_that_declares_nothing_offers_no_switcher():
    crud = listing(GlPlain)
    assert "gridLayouts" not in crud
    assert crud["gridLayout"] == "auto"


def test_a_crud_offers_its_layouts_too():
    crud = listing(GlItemsCrud)
    assert crud["gridLayouts"] == ["cards", "table"]
    assert crud["gridLayout"] == "cards"


def test_a_fluent_listing_and_a_tree_default_follow_the_same_rules():
    assert grid_layouts.offered(None, ("list", "cards")) == ["list", "cards"]
    assert grid_layouts.default_of(None, ("list", "cards")) == "list"
    assert grid_layouts.offered("tree", ("list", "cards")) is None
    assert grid_layouts.default_of("tree", ("list", "cards")) == "tree"
    assert fluent.ListingComponent(grid_layouts=("list", "cards")).grid_layouts == ("list", "cards")
