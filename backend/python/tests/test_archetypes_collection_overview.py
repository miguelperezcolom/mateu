"""The CollectionDetail / GeneralOverview archetypes (Redwood "Collection Detail" and "General
Overview" templates), built on the fluent FormField primitive — mirroring Java's
CollectionDetailSyncTest / GeneralOverviewSyncTest and the .NET ArchetypeTests."""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    CollectionDetail,
    GeneralOverview,
    UserFacingException,
    app,
    menu_item,
    title,
    toolbar,
    ui,
)
from mateu_ui.uidl import components as fluent  # noqa: E402


class Hotel:
    def __init__(self, id: str, name: str, city: str):
        self.id = id
        self.name = name
        self.city = city


HOTELS = [
    Hotel("h1", "Mirador Palace", "Palma"),
    Hotel("h2", "Mirador Plaza", "Madrid"),
    Hotel("h3", "Mirador Playa", "Cancún"),
]


@ui("hotel-directory")
@title("Hotels")
class HotelDirectory(CollectionDetail):
    def rows(self, search):
        if not search:
            return HOTELS
        needle = search.lower()
        return [h for h in HOTELS if needle in (h.name + " " + h.city).lower()]

    def id_of(self, row):
        return row.id

    def title_of(self, row):
        return row.name

    def caption_of(self, row):
        return row.city

    def detail(self, row):
        return fluent.EntityHeader(title=row.name, subtitle=row.city)


@ui("catalogue-tree")
@title("Catalogue")
class CatalogueTreeDirectory(CollectionDetail):
    CATALOGUE = [
        ("rooms", "Rooms", [
            ("double", "Double room", []),
            ("suites", "Suites", [("junior", "Junior suite", []), ("royal", "Royal suite", [])]),
        ]),
        ("spa", "Spa", [("massage", "Massage", [])]),
    ]

    def rows(self, search):
        return self.CATALOGUE

    def children_of(self, row):
        return row[2]

    def selectable(self, row):
        return not row[2]

    def id_of(self, row):
        return row[0]

    def title_of(self, row):
        return row[1]

    def detail(self, row):
        return fluent.Text(text="Detail of " + row[1])


@ui("requisition-overview")
@title("Requisitions")
class RequisitionOverview(GeneralOverview):
    RECORDS = {"r1": ("Requisition 204", "Vision Operations"), "r2": ("Requisition 205", "Vision Services")}

    def switcher_options(self):
        return [(rid, data[0]) for rid, data in self.RECORDS.items()]

    def load(self, record_id):
        return self.RECORDS.get(record_id)

    def overview(self, row):
        return fluent.EntityHeader(
            title=row[0], facts=(fluent.Fact(label="Business Unit", value=row[1]),)
        )


@ui("chain-office")
@app("Chain office")
class ChainOffice:
    @menu_item("Hotels")
    def hotels(self) -> HotelDirectory:
        return HotelDirectory()


MODULE = sys.modules[__name__]


def handler() -> SyncHandler:
    return SyncHandler(MateuRegistry(MODULE))


def render(inc) -> str:
    return inc.model_dump_json(by_alias=True)


def run(route="/hotel-directory", type_="HotelDirectory", action=None, state=None, parameters=None):
    return handler().handle(
        RunActionRq(route=route, actionId=action, serverSideType=f"{__name__}.{type_}",
                    initiatorComponentId="ux_main", componentState=state or {},
                    parameters=parameters or {})
    )


def as_json(inc) -> dict:
    return json.loads(render(inc))


def find(node, match):
    if isinstance(node, dict):
        if match(node):
            return node
        for v in node.values():
            found = find(v, match)
            if found is not None:
                return found
    elif isinstance(node, list):
        for v in node:
            found = find(v, match)
            if found is not None:
                return found
    return None


def listing(inc) -> dict:
    """The collection listing (wire Crud, id "collection")."""
    return find(as_json(inc)["fragments"][0]["component"], lambda n: n.get("id") == "collection")["metadata"]


def rows_of(inc) -> list:
    """The rows the listing draws: data["collection"].page.content."""
    return as_json(inc)["fragments"][0]["data"]["collection"]["page"]["content"]


def titles(rows) -> list:
    return [r["title"] for r in rows]


def test_collection_detail_renders_the_search_field_the_list_and_the_empty_detail():
    inc = run()
    j = render(inc).replace(" ", "")
    assert '"type":"FormField"' in j
    assert '"fieldId":"search"' in j
    # the collection is THE listing (wire Crud) in its list layout, not a hand-made card list
    assert '"type":"TaskQueue"' not in j
    meta = listing(inc)
    assert meta["type"] == "Crud"
    assert meta["gridLayout"] == "list"
    assert meta["subtitle"] == "3 items"
    assert meta.get("title") is None
    assert meta["allRowsVisible"] is True
    assert meta["searchable"] is False
    assert titles(rows_of(inc)) == ["Mirador Palace", "Mirador Plaza", "Mirador Playa"]
    first = rows_of(inc)[0]
    assert first["id"] == "h1" and first["caption"] == "Palma"
    assert "children" not in first
    assert '"type":"EmptyState"' in j
    # typing re-filters through the AutoSave trigger
    assert '"type":"AutoSave"' in j
    assert '"actionId":"filterCollection"' in j
    # coherence-plan #7/#9: the layout is a named-slot template on the one responsive grid, not the
    # bespoke ContentLayout — a "list detail" template with list/detail placed by slot.
    assert '"type":"ResponsiveGrid"' in j
    assert '"gridTemplateAreas":"\\"listdetail\\""' in j
    assert '"slot":"list"' in j
    assert '"slot":"detail"' in j
    assert '"type":"ContentLayout"' not in j


def test_the_first_column_opens_the_row_and_the_built_in_actions_are_advertised():
    inc = run()
    column = listing(inc)["columns"][0]["metadata"]
    assert column["id"] == "title" and column["actionId"] == "view"
    ids = [a["id"] for a in as_json(inc)["fragments"][0]["component"]["actions"]]
    assert {"search", "view", "selectCollectionItem", "filterCollection"} <= set(ids)


def test_opening_a_row_of_the_listing_selects_it_and_renders_its_detail():
    # the listing's own "view", carrying the row (what every renderer sends on a row click)
    j = render(run(action="view", parameters={"id": "h2", "title": "Mirador Plaza"})).replace(" ", "")
    assert '"type":"EntityHeader"' in j
    assert '"subtitle":"Madrid"' in j
    assert '"type":"EmptyState"' not in j
    # the selection survives the response: it rides in initialData
    assert '"_selectedId":"h2"' in j


def test_opening_a_row_reads_the_clicked_row_too():
    j = render(run(action="view", parameters={"_clickedRow": {"id": "h3"}})).replace(" ", "")
    assert '"type":"EntityHeader"' in j
    assert '"_selectedId":"h3"' in j


def test_the_old_selection_action_still_selects():
    j = render(run(action="selectCollectionItem", parameters={"_item": "h2"})).replace(" ", "")
    assert '"type":"EntityHeader"' in j
    assert '"subtitle":"Madrid"' in j
    assert '"type":"EmptyState"' not in j
    assert '"_selectedId":"h2"' in j


def test_the_listings_own_search_answers_the_same_rows_as_data():
    inc = run(action="search", parameters={"crudId": "collection"})
    assert as_json(inc)["fragments"][0].get("component") is None
    assert titles(rows_of(inc)) == ["Mirador Palace", "Mirador Plaza", "Mirador Playa"]


def test_typing_in_the_search_box_filters_the_list():
    inc = run(action="filterCollection", state={"search": "cancún"})
    assert titles(rows_of(inc)) == ["Mirador Playa"]
    # one result is "1 item", not "1 items"
    assert listing(inc)["subtitle"] == "1 item"


def test_a_hierarchy_is_drawn_by_the_listings_tree_layout():
    inc = run("/catalogue-tree", "CatalogueTreeDirectory")
    meta = listing(inc)
    assert meta["gridLayout"] == "tree"
    assert meta["subtitle"] == "7 items"  # every node counts
    roots = rows_of(inc)
    assert titles(roots) == ["Rooms", "Spa"]
    assert roots[0]["viewable"] is False
    assert titles(roots[0]["children"]) == ["Double room", "Suites"]
    suites = roots[0]["children"][1]
    assert [r["id"] for r in suites["children"]] == ["junior", "royal"]
    # a leaf carries an empty children list and opens
    junior = suites["children"][0]
    assert junior["children"] == []
    assert "viewable" not in junior


def test_the_selection_rides_in_the_fragment_state_under_the_renderers_key():
    # the renderers mark the open row from state._selectedId (the listing contract)
    inc = run("/catalogue-tree", "CatalogueTreeDirectory", action="view", parameters={"id": "royal"})
    state = as_json(inc)["fragments"][0]["state"]
    assert state["_selectedId"] == "royal"
    assert "selectedId" not in state
    # and it is read back from there on the next request: the detail stays open
    nxt = run("/catalogue-tree", "CatalogueTreeDirectory", action="filterCollection",
              state={"_selectedId": "royal", "search": "suite"})
    assert "Detail of Royal suite" in render(nxt)


def test_opening_a_nested_node_shows_its_detail():
    j = render(run("/catalogue-tree", "CatalogueTreeDirectory", action="view", parameters={"id": "royal"}))
    assert "Detail of Royal suite" in j
    assert '"type":"EmptyState"' not in j.replace(" ", "")


def test_the_tree_search_keeps_the_ancestors_of_every_match():
    inc = run("/catalogue-tree", "CatalogueTreeDirectory", action="filterCollection", state={"search": "royal"})
    roots = rows_of(inc)
    assert titles(roots) == ["Rooms"]
    assert titles(roots[0]["children"]) == ["Suites"]
    assert titles(roots[0]["children"][0]["children"]) == ["Royal suite"]
    assert listing(inc)["subtitle"] == "3 items"


def test_general_overview_selects_the_first_record_and_renders_the_switcher():
    inc = handler().handle(
        RunActionRq(route="/requisition-overview", serverSideType=f"{__name__}.RequisitionOverview",
                    initiatorComponentId="ux_main")
    )
    j = render(inc).replace(" ", "")
    assert '"fieldId":"record"' in j
    assert "Requisition205" in j  # in the switcher options
    assert '"type":"EntityHeader"' in j
    assert "VisionOperations" in j  # the FIRST record's overview
    assert '"record":"r1"' in j  # initialData carries the selection


def test_switching_the_record_re_renders_the_overview_in_place():
    inc = handler().handle(
        RunActionRq(route="/requisition-overview", actionId="switchRecord",
                    serverSideType=f"{__name__}.RequisitionOverview", initiatorComponentId="ux_main",
                    componentState={"record": "r2"})
    )
    j = render(inc).replace(" ", "")
    assert "VisionServices" in j
    assert "VisionOperations" not in j
    assert not any(c.type == "NavigateTo" for c in inc.commands)


# ── the selection is in the URL (design/navigation-in-depth.md §5/§8) ──────────────────────────


def pushed_urls(inc) -> list:
    return [c.data for c in inc.commands if c.type == "PushStateToHistory"]


def test_opening_a_row_writes_the_selection_into_the_url():
    assert pushed_urls(run(action="view", parameters={"id": "h2"})) == ["/hotel-directory?item=h2"]
    assert pushed_urls(run(action="selectCollectionItem", parameters={"_item": "h3"})) == [
        "/hotel-directory?item=h3"
    ]
    # the other query parameters stay, the selection is replaced
    assert pushed_urls(
        run(route="/hotel-directory?item=h1&tab=rooms", action="view", parameters={"id": "h2 b"})
    ) == ["/hotel-directory?tab=rooms&item=h2%20b"]


def test_loading_the_url_with_a_selection_opens_it():
    inc = run(route="/hotel-directory?item=h2")
    j = render(inc).replace(" ", "")
    assert '"subtitle":"Madrid"' in j
    assert '"type":"EmptyState"' not in j
    assert '"_selectedId":"h2"' in j
    assert pushed_urls(inc) == []
    # without the parameter: the empty detail, as before
    assert '"type":"EmptyState"' in render(run()).replace(" ", "")


def test_switching_the_record_writes_it_into_the_url_and_loading_it_shows_it():
    switched = run(
        route="/requisition-overview", type_="RequisitionOverview", action="switchRecord",
        state={"record": "r2"},
    )
    assert pushed_urls(switched) == ["/requisition-overview?record=r2"]
    loaded = render(run(route="/requisition-overview?record=r2", type_="RequisitionOverview"))
    assert "Vision Services" in loaded and "Vision Operations" not in loaded
    # without the parameter: the first option, as before
    assert "Vision Operations" in render(run(route="/requisition-overview", type_="RequisitionOverview"))


def test_opened_from_an_apps_menu_it_also_carries_its_rows():
    """Java's CollectionDetailSyncTest.openedFromAnAppsMenuItAlsoCarriesItsRows: the menu mounts it."""
    shell = json.loads(render(handler().handle(RunActionRq(server_side_type=f"{__name__}.ChainOffice"))))
    (entry,) = shell["fragments"][0]["component"]["metadata"]["menu"]
    for opened_as in (entry["serverSideType"], f"{__name__}.ChainOffice"):
        inc = json.loads(
            render(handler().handle(RunActionRq(server_side_type=opened_as, route=entry["route"])))
        )
        rows = inc["fragments"][0]["data"]["collection"]["page"]["content"]
        assert [row["title"] for row in rows] == ["Mirador Palace", "Mirador Plaza", "Mirador Playa"]


@ui("approvals-queue")
@title("Approvals")
class ApprovalsQueue(HotelDirectory):
    @toolbar(selection="one")
    def approve(self):
        return "Approved"

    @toolbar
    def refresh(self):
        return "Refreshed"


def test_an_action_that_needs_a_selection_needs_an_open_item():
    text = render(run(route="/approvals-queue", type_="ApprovalsQueue")).replace(": ", ":")
    assert '"enabledWhen":"!!state._selectedId"' in text
    assert '"disabledReason":"Select an item"' in text
    with pytest.raises(UserFacingException, match="Select an item"):
        run(route="/approvals-queue", type_="ApprovalsQueue", action="approve")
    done = render(
        run(route="/approvals-queue", type_="ApprovalsQueue", action="approve", state={"_selectedId": "h2"})
    )
    assert "Approved" in done
