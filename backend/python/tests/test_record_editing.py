"""Record editing across levels (design/backoffice-components.md A1/A2/A5 — Java
RecordEditingSyncTest): an edit-in-place record page, a dialog/drawer bound to the host's state,
an island taking part in its host's save and a lazy tab whose level is an island."""

from __future__ import annotations

import sys
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.uidl import (
    AutoEditableView,
    Crud,
    Inline,
    Length,
    Message,
    Required,
    Tab,
    TabLoad,
    UserFacingException,
    record_page,
    title,
    toolbar,
    ui,
)
from mateu_ui.uidl.components import Dialog, Drawer, ModelViewComponent, Text


# ── A1: edit in place ──────────────────────────────────────────────────────────
class Product:
    id: str = ""
    name: str = ""

    def __init__(self, id="", name=""):
        self.id, self.name = id, name


PRODUCTS: dict[str, Product] = {}


class _Products(Crud[Product]):
    def fetch(self, search):
        return list(PRODUCTS.values())

    def get(self, id):
        return PRODUCTS.get(id)

    def save(self, entity):
        PRODUCTS[entity.id] = entity

    def delete(self, id):
        PRODUCTS.pop(id, None)


@ui("re/in-place")
@title("Products")
@record_page(edit_in_place=True)
class InPlaceProducts(_Products):
    pass


@ui("re/read-only-page")
@title("Products")
class ReadOnlyPageProducts(_Products):
    pass


# ── A2 / A5: the hotel ─────────────────────────────────────────────────────────
class RoomRates:
    double_room: int = 120
    single_room: int = 90


class Prices:
    season: str = "High"
    room_rates: RoomRates = None  # type: ignore[assignment]

    def __init__(self):
        self.room_rates = RoomRates()

    @toolbar
    def edit_rates(self):
        return Dialog(
            id="edit-rates", header_title="Edit rates", bind="roomRates",
            content=ModelViewComponent(self.room_rates),
        )

    @toolbar
    def edit_season(self):
        return Drawer(header_title="Season", bind="season", content=Text("Season"))


class Allotment:
    released: int = 0


class Offer:
    id: str = "o1"
    headline: Annotated[str, Required()] = "Early booking"


OFFERS_SAVED: list[str] = []


@ui("re/offers")
class OffersView(AutoEditableView[Offer]):
    def load(self) -> Offer:
        return Offer()

    def persist(self, entity: Offer) -> None:
        OFFERS_SAVED.append(entity.headline)


@ui("re/hotel")
@title("Hotel")
class Hotel:
    name: Annotated[str, Tab("General", key="general"), Required()] = "Hotel 42"
    prices: Annotated[Prices, Tab("Prices", key="prices")] = None  # type: ignore[assignment]
    allotment: Annotated[Allotment, Tab("Allotment", key="allotment", load=TabLoad.ON_OPEN)] = None  # type: ignore[assignment]
    offers: Annotated[OffersView, Tab("Offers", key="offers"), Inline(participates_in_host_save=True)] = None  # type: ignore[assignment]

    def __init__(self):
        self.prices = Prices()
        self.allotment = Allotment()
        self.offers = OffersView()

    @toolbar
    def save(self):
        return Message(
            f"Saved {self.name} / double {self.prices.room_rates.double_room}"
            f" / released {self.allotment.released}"
        )


@ui("re/sneaky-hotel")
@title("Hotel")
class SneakyHotel:
    """An editable view island NOT declared to take part in the host's save."""

    name: str = "Hotel 7"
    offers: Annotated[OffersView, Inline()] = None  # type: ignore[assignment]

    def __init__(self):
        self.offers = OffersView()

    @toolbar
    def save(self):
        return Message("Saved " + self.name)


MODULE = sys.modules[__name__]


@pytest.fixture(autouse=True)
def reset():
    PRODUCTS.clear()
    PRODUCTS["P-001"] = Product("P-001", "Espresso machine")
    OFFERS_SAVED.clear()


def run(route, action_id="", state=None, server_side_type=None, consumed_route=None, parameters=None):
    return SyncHandler(MateuRegistry(MODULE)).handle(RunActionRq(
        route=route, consumed_route=route if consumed_route is None else consumed_route,
        action_id=action_id, server_side_type=server_side_type,
        component_state=state or {}, parameters=parameters or {},
        initiator_component_id="host",
    ))


def walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from walk(v)


def doc(inc) -> dict:
    return inc.model_dump(by_alias=True, mode="json")


def metas(inc, type_):
    return [n for n in walk(doc(inc)) if n.get("type") == type_ and "type" in n]


def field_ids(inc) -> list[str]:
    return [m["fieldId"] for m in metas(inc, "FormField")]


def messages(inc) -> list[str]:
    return [m.text for m in inc.messages]


def page_toolbar_ids(inc) -> list[str]:
    pages = metas(inc, "Page")
    return [b.get("actionId") for b in (pages[0].get("toolbar") or [])] if pages else []


# ── A1 ─────────────────────────────────────────────────────────────────────────
def test_an_edit_in_place_record_page_is_its_edit_form():
    inc = run("re/in-place/P-001", consumed_route="re/in-place")
    assert set(page_toolbar_ids(inc)) == {"cancel-edit", "save"}
    labels = {b["actionId"]: b["label"] for b in metas(inc, "Page")[0]["toolbar"]}
    assert labels["cancel-edit"] == "Reload"
    servers = [n for n in walk(doc(inc)) if n.get("type") == "ServerSide"]
    assert any(s.get("confirmOnNavigationIfDirty") for s in servers)


def test_without_the_opt_in_the_record_page_stays_read_only():
    inc = run("re/read-only-page/P-001", consumed_route="re/read-only-page")
    assert "save" not in page_toolbar_ids(inc)


def test_saving_an_edit_in_place_record_persists_and_stays_on_the_record():
    inc = run(
        "re/in-place/P-001", "save",
        {"id": "P-001", "name": "Grinder"},
        consumed_route="re/in-place",
    )
    assert PRODUCTS["P-001"].name == "Grinder"
    navigations = [c.data for c in inc.commands if c.type in ("NavigateTo", "PushStateToHistory")]
    assert any("P-001" in str(d) for d in navigations)


# ── A2: bound overlays ─────────────────────────────────────────────────────────
def test_a_bound_dialog_edits_the_hosts_state_under_the_levels_path():
    inc = run("re/hotel", "nested-form-action-prices-editRates", {"name": "Hotel 42"})
    [dialog] = metas(inc, "Dialog")
    assert dialog["boundStatePath"] == "prices-roomRates"
    buttons = [b for b in walk(dialog["footer"]) if b.get("type") == "Button"]
    assert [b["actionId"] for b in buttons] == ["bound-cancel", "bound-apply"]
    assert [b["label"] for b in buttons] == ["Cancel", "Apply"]


def test_a_bound_drawer_carries_its_path_too():
    inc = run("re/hotel", "nested-form-action-prices-editSeason", {"name": "Hotel 42"})
    [drawer] = metas(inc, "Drawer")
    assert drawer["boundStatePath"] == "prices-season"


def test_the_hosts_save_reads_what_the_bound_dialog_applied():
    inc = run("re/hotel", "save", {"name": "Hotel 42", "prices-roomRates-doubleRoom": 135})
    assert any("double 135" in m for m in messages(inc))


# ── A2: an island in the host's save ───────────────────────────────────────────
def test_a_participating_island_shows_its_editor_without_its_own_save():
    host = run("re/hotel")
    island = next(
        n for n in walk(doc(host))
        if n.get("type") == "ServerSide" and "_hostSave=offers" in (n.get("route") or "")
    )
    assert island["initialData"]["_hostSave"] == "offers"
    inc = run(island["route"], state=island["initialData"], server_side_type=type_name(OffersView))
    assert page_toolbar_ids(inc) == []
    headline = next(m for m in metas(inc, "FormField") if m["fieldId"] == "headline")
    assert not headline.get("readOnly")


def test_the_hosts_save_saves_the_participating_island_with_the_state_it_posted():
    inc = run("re/hotel", "save", {
        "name": "Hotel 42",
        "_islands": {"offers": {"_hostSave": "offers", "id": "o1", "headline": "Last minute"}},
    })
    assert OFFERS_SAVED == ["Last minute"]
    assert any(m.startswith("Saved Hotel 42") for m in messages(inc))


def test_the_hosts_save_is_refused_when_the_island_refuses():
    with pytest.raises(UserFacingException):
        run("re/hotel", "save", {
            "name": "Hotel 42",
            "_islands": {"offers": {"id": "o1", "headline": ""}},
        })
    assert OFFERS_SAVED == []


def test_the_hosts_own_violations_refuse_before_the_islands_are_saved():
    with pytest.raises(UserFacingException):
        run("re/hotel", "save", {
            "name": "",
            "_islands": {"offers": {"id": "o1", "headline": "Last minute"}},
        })
    assert OFFERS_SAVED == []


def test_an_island_not_declared_to_take_part_is_refused():
    with pytest.raises(MateuForbiddenException):
        run("re/sneaky-hotel", "save", {
            "name": "Hotel 7",
            "_islands": {"offers": {"id": "o1", "headline": "Last minute"}},
        })
    assert OFFERS_SAVED == []


# ── A5: lazy tabs ──────────────────────────────────────────────────────────────
def test_a_lazy_tab_is_lazy_on_the_wire_and_its_level_is_an_island_loaded_when_shown():
    inc = run("re/hotel")
    tabs = {t["label"]: t for t in metas(inc, "Tab")}
    assert tabs["Allotment"].get("lazy") is True
    assert not tabs["Prices"].get("lazy")
    ids = field_ids(inc)
    assert "allotment-released" not in ids
    assert "prices-season" in ids
    island = next(
        n for n in walk(doc(inc))
        if n.get("type") == "ServerSide" and (n.get("route") or "").startswith("/_level/")
    )
    assert "_lazy=1" in island["route"] and "_hostSave=allotment" in island["route"]
    assert island["initialData"]["released"] == 0


def test_a_lazy_level_loads_on_its_own_without_a_page_title():
    inc = run(
        "/_level/Hotel/allotment?_embeddedMediator=1&_lazy=1&_level=1&_hostSave=allotment",
        state={"_embeddedMediator": True, "_level": True, "_hostSave": "allotment", "released": 3},
        server_side_type=type_name(Allotment),
    )
    assert "released" in field_ids(inc)
    pages = metas(inc, "Page")
    assert pages and not pages[0].get("title")


def test_a_level_route_naming_another_type_resolves_nothing():
    inc = run(
        "/_level/Hotel/allotment?_level=1", server_side_type=type_name(Prices),
    )
    assert "released" not in field_ids(inc)


def test_the_hosts_save_merges_the_lazy_levels_posted_state():
    inc = run("re/hotel", "save", {
        "name": "Hotel 42",
        "allotment-released": 0,
        "_islands": {"allotment": {"_level": True, "_hostSave": "allotment", "released": 12}},
    })
    assert any("released 12" in m for m in messages(inc))
