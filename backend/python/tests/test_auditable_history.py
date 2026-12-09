"""An Auditable view: its History button opens the audit dialog, and the dialog's own listing
searches the view's history — grouped by save moment, filtered by AuditFilters (Java
AuditableCrudHistorySyncTest, .NET AuditableHistoryTests)."""

import json
import sys
from datetime import date, datetime

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler
from mateu_ui.uidl import AuditEntry, Auditable, Crud, ListingData, title, ui


class Product:
    id: str = ""
    name: str = ""


def _product(id_, name):
    p = Product()
    p.id, p.name = id_, name
    return p


SEEN: dict = {}


@ui("audited-prices")
@title("Prices")
class PricesCrud(Crud[Product], Auditable):
    def fetch(self, search):
        return [_product("P-1", "Product 1")]

    def history(self, search_text, filters, pageable, http=None):
        SEEN.update(search_text=search_text, filters=filters, page=pageable.page)
        rows = [AuditEntry(datetime(2026, 11, 2, 10, 30), "ada", "update", "P-1 price", "4.5", "5.0")]
        return ListingData(rows, total_elements=len(rows))


@ui("relabelled-prices")
class RelabelledPrices(Crud[Product], Auditable):
    def fetch(self, search):
        return []

    def history_label(self):
        return "Changes"

    def history(self, search_text, filters, pageable, http=None):
        return ListingData([], total_elements=0)


@ui("plain-prices")
class PlainPrices(Crud[Product]):
    def fetch(self, search):
        return []


MODULE = sys.modules[__name__]


@pytest.fixture(autouse=True)
def reset():
    SEEN.clear()


def run(route, action_id="", state=None, server_side_type=None):
    return SyncHandler(MateuRegistry(MODULE)).handle(RunActionRq(
        route=route, consumed_route=route, action_id=action_id,
        server_side_type=server_side_type, component_state=state or {},
        initiator_component_id="c1_app",
    ))


def wire(inc) -> str:
    return json.dumps(inc.model_dump(by_alias=True, exclude_none=True))


def buttons(node, found=None):
    found = [] if found is None else found
    meta = getattr(node, "metadata", None)
    for b in getattr(meta, "toolbar", None) or []:
        found.append((b.label, b.action_id))
    for child in getattr(node, "children", None) or []:
        buttons(child, found)
    return found


def test_an_auditable_crud_offers_history():
    listing = run("audited-prices").fragments[0].component
    assert ("History", "history") in buttons(listing)
    assert any(a.id == "history" for a in listing.actions)


def test_the_label_is_the_views_own_and_a_plain_crud_has_none():
    assert ("Changes", "history") in buttons(run("relabelled-prices").fragments[0].component)
    plain = run("plain-prices").fragments[0].component
    assert not any(action_id == "history" for _, action_id in buttons(plain))
    assert not any(a.id == "history" for a in plain.actions)


def test_history_opens_the_audit_dialog_and_its_listing_searches():
    history = run("audited-prices", "history", server_side_type=f"{__name__}.PricesCrud")
    [fragment] = history.fragments
    assert fragment.action == "Add"
    dialog = fragment.component.metadata
    assert dialog.type == "Dialog" and dialog.header_title == "History"
    island = dialog.content
    # the island names the AUDITED view: a type the client may send back
    assert island.server_side_type.endswith("PricesCrud")
    assert island.initial_data == {Auditable.ISLAND_MARKER: True}

    search = run(island.route, "search", dict(island.initial_data), island.server_side_type)
    text = wire(search)
    assert "P-1 price" in text and "Product 1" not in text
    # grouped by save moment: one version of the record
    assert search.fragments[0].data["crud"]["groups"] == [
        {"value": "2026-11-02T10:30", "count": 1, "aggregates": {}}]


def test_the_dialogs_search_hands_the_history_its_text_and_filters():
    run("audited-prices", "search", {
        Auditable.ISLAND_MARKER: True, "searchText": "price",
        "dateFrom": "2026-11-01", "action": "update",
    }, f"{__name__}.PricesCrud")
    assert SEEN["search_text"] == "price"
    assert SEEN["filters"].date_from == date(2026, 11, 1)
    assert SEEN["filters"].action == "update"


def test_the_crud_s_own_search_is_untouched():
    text = wire(run("audited-prices", "search", {}, f"{__name__}.PricesCrud"))
    assert "Product 1" in text and "P-1 price" not in text
