"""Golden-JSON tests — the Python output must serialize to the same wire shape as the Java/C# backends."""

import json
import re
import sys
from datetime import date
from decimal import Decimal
from enum import Enum
from pathlib import Path
from typing import Annotated

# Make the backend/python packages importable when run from anywhere.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.dtos import MenuItem, Option, UICommand  # noqa: E402
from mateu_ui.uidl.components import Dialog, Drawer, Text  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    action_options,
    Aggregate,
    AggregateFunction,
    AppActionsSupplier,
    AppHeaderAction,
    BannerTheme,
    Emit,
    GroupBy,
    Disabled,
    MarkClean,
    Navigate,
    Hidden,
    PageBanner,
    PageWidth,
    PhotoCapture,
    RangeFilter,
    Rule,
    RuleSupplier,
    Searchable,
    SelectedItem,
    Selector,
    Signature,
    SmartSearchPage,
    TreeSelect,
    app_context,
    Crud,
    DateRange,
    Filterable,
    HeroSearch,
    LinkSupplier,
    Listing,
    NumberRange,
    LinkTo,
    Lookup,
    Message,
    RestOptions,
    Money,
    Multiline,
    NavLink,
    OnRowSelected,
    Password,
    PlainText,
    ReadOnly,
    Required,
    Section,
    AppShell,
    AppSupplier,
    Step,
    Tab,
    Translator,
    Wizard,
    app,
    banner,
    button,
    compact,
    static_view,
    confirm_on_navigation_if_dirty,
    emits,
    fab,
    folded_layout,
    inline_editing,
    kpi,
    list_toolbar_button,
    menu_item,
    page_width,
    shortcut,
    subscribe_to,
    subtitle,
    title,
    toc,
    ui,
    zones,
)
from mateu_ui.uidl import (  # noqa: E402
    Audience,
    DisabledUnless,
    EyesOnly,
    Identity,
    InlineEditing,
    Label,
    LookupLabelSupplier,
    Pageable,
    PageResult,
    ReadOnlyUnless,
    SortSpec,
    ai,
    audience,
    disabled_unless,
    remote_menu,
    rest_action,
    rest_data,
    rest_listing,
)
from mateu_ui.uidl.components import MicroFrontend  # noqa: E402


@ui("")
@title("Simple Form")
class SimpleForm:
    name: Annotated[str | None, Required()] = None

    @button()
    def greet(self) -> Message:
        return Message(f"Hello {self.name}!")

    @button()
    def warn(self):
        return PageBanner(BannerTheme.WARNING, "Heads up", "Something to note", closeable=True)

    @button()
    def go_home(self):
        return "/things"


@ui("static-view")
@title("About")
@static_view
class StaticViewForm:
    heading: str = "About"


@ui("action-options")
@title("Action options")
class ActionOptionsForm:
    """Two buttons that differ only in how the CLIENT should call them."""

    q: str | None = None

    # A lookup the user waits on: give up quickly so they can retype instead of staring.
    @button()
    @action_options(timeout_millis=5000)
    def quick_lookup(self):
        return None

    # Batch work: a long ceiling, and safe for the client to re-send after a network blip.
    @button()
    @action_options(timeout_millis=120000, idempotent=True)
    def recalculate_totals(self):
        return None

    @button()
    def save(self):
        return None


@ui("step-return")
@title("Step return")
class StepReturnForm:
    """A ModelView method may return a flow Step (or a list of them); each lowers to its wire
    command (coherence-plan #3, Phase 2 — port parity with Java)."""

    name: str | None = "n"

    @button()
    def do_flow(self):
        return [Navigate("/next"), Emit("done", {"ok": True})]

    @button()
    def single(self):
        return MarkClean()

    @button()
    def preview(self):
        return "No warnings."


@ui("amounts")
@title("Amounts")
class AmountsForm:
    total: float = 0.0
    price: Decimal = Decimal("0")

    @button()
    def echo(self) -> Message:
        return Message(f"{self.total}|{self.price}")


_LAST_PAGEABLE: list = []


@app("Test App")
@ai(
    "/ai/chat",
    follow_label=" Copilot ",
    following_label="Following the copilot",
    conversations=" /ai/api/conversations ",
)
@remote_menu("Payments", "https://payments.example.com", explode=True)
class TestApp(AppActionsSupplier):
    @menu_item("Things")
    def things(self) -> "Things":
        return Things()

    @app_context("Hotel")
    def hotel(self):
        return [("1", "Hotel 1"), ("2", "Hotel 2")]

    def app_actions(self) -> list[AppHeaderAction]:
        return [
            AppHeaderAction("sync", "Sync now", "refresh"),
            AppHeaderAction.menu(
                "Export", "download",
                [AppHeaderAction("exportPdf", "As PDF"), AppHeaderAction("exportExcel", "As Excel")],
            ),
        ]

    def sync(self) -> Message:
        return Message("Synced")


# ── R2 fixtures: an app whose home route resolves to a REAL, distinct Screen class ──────────────
@ui("/r2app/screen")
class R2Screen:
    note: str = "R2 home content"


@app("R2 App")
@ui("/r2app")
class R2App(AppSupplier):
    """A multi-screen app whose home is a DISTINCT Screen (R2Screen), not the app itself
    (coherence-plan #5, R2). The AppSupplier shell points home_route at /r2app/screen."""

    def get_app(self) -> AppShell:
        return AppShell(
            title="R2 App",
            home_route="/r2app/screen",
            menu=[MenuItem(label="Screen", route="/r2app/screen", server_side_type="")],
        )


# An app declared with the SINGLE @app(route="/x") decorator (coherence-plan #5) — no separate @ui.
@app("App via app route", route="/approute")
class AppViaAppRoute:
    @menu_item("Screen")
    def screen(self) -> R2Screen:
        return R2Screen()


class Thing:
    id: str = ""
    name: Annotated[str, Required()] = ""


@ui("orders-db")
@title("Orders (DB)")
class DbOrders(Crud[Thing]):
    def fetch(self, search):
        raise RuntimeError("pushdown must skip fetch")

    # Simulates a database query: count + page inside, real total.
    def find(self, search_text, filters, pageable):
        _LAST_PAGEABLE.append(pageable)
        t = Thing()
        t.id, t.name = "42", "From the DB"
        return PageResult(content=[t], total_elements=1234)


@ui("capture")
@title("Capture")
class CaptureForm:
    firma: Annotated[str, Signature()] = ""
    foto: Annotated[str, PhotoCapture()] = ""
    zone: Annotated[str, TreeSelect(leaves_only=True)] = ""

    def options(self, field_name):
        if field_name == "zone":
            return [
                Option(value="es", label="Spain", children=[Option(value="mca", label="Mallorca")]),
                Option(value="pt", label="Portugal"),
            ]
        return []


@ui("things")
@title("Things")
class Things(Crud[Thing]):
    def fetch(self, search):
        a, b = Thing(), Thing()
        a.id, a.name = "1", "Alpha"
        b.id, b.name = "2", "Beta"
        return [a, b]

    def save(self, entity):
        # a write the tests can observe — the default Crud.save refuses (it is not a no-op)
        entity.id = entity.id or "3"  # the store assigns a new record's id
        self.saved = entity


class NamedThing:
    """A record that names itself (its own __str__)."""

    id: str = ""
    name: str = ""

    def __str__(self) -> str:
        return f"Thing {self.name}"


@ui("named-things")
@title("Named things")
class NamedThings(Crud[NamedThing]):
    def fetch(self, search):
        a, b = NamedThing(), NamedThing()
        a.id, a.name = "1", "Alpha"
        b.id, b.name = "2", "Beta"
        return [a, b]


class BookingChannel(Enum):
    WEB = "WEB"
    PHONE = "PHONE"
    AGENCY = "AGENCY"


class Booking:
    id: str = ""
    guest: str = ""
    paid: bool = False
    channel: BookingChannel = BookingChannel.WEB
    created: date = date(2026, 1, 1)
    total: Annotated[float, RangeFilter()] = 0.0


@ui("bookings")
@title("Bookings")
class Bookings(Crud[Booking]):
    def fetch(self, search):
        def booking(id_, guest, paid, channel, created, total):
            b = Booking()
            b.id, b.guest, b.paid, b.channel, b.created, b.total = id_, guest, paid, channel, created, total
            return b

        return [
            booking("b1", "Smith", True, BookingChannel.WEB, date(2026, 1, 10), 100.0),
            booking("b2", "Jones", False, BookingChannel.PHONE, date(2026, 2, 10), 250.0),
            booking("b3", "Brown", True, BookingChannel.AGENCY, date(2026, 3, 10), 400.0),
        ]


# Listing aggregates + row grouping: Aggregate() columns total over the WHOLE filtered set,
# the GroupBy() column groups the rows (implicit primary sort + per-group subtotals).
class Sale:
    id: str = ""
    region: Annotated[str, GroupBy()] = ""
    product: str = ""
    amount: Annotated[float, Aggregate(AggregateFunction.sum)] = 0.0
    invoice: Annotated[str | None, Aggregate(AggregateFunction.count)] = None


@ui("sales")
@title("Sales")
class Sales(Crud[Sale]):
    def fetch(self, search):
        def sale(id_, region, product, amount, invoice):
            s = Sale()
            s.id, s.region, s.product, s.amount, s.invoice = id_, region, product, amount, invoice
            return s

        return [
            sale("1", "North", "Widget", 100.0, "F-1"),
            sale("2", "South", "Widget", 50.0, "F-2"),
            sale("3", "North", "Gadget", 25.0, "F-3"),
            sale("4", "South", "Gadget", 25.0, None),
        ]


@ui("zoned")
@title("Zoned")
@zones(("left", "64%"), ("right", "36%"))
class ZonedForm:
    a: Annotated[str | None, Section("Main", zone="left")] = None
    b: str | None = None
    c: Annotated[str | None, Section("Side", zone="right")] = None
    d: Annotated[str | None, Section("Loose")] = None


@ui("zoned-bands")
@title("Zoned with bands")
@zones(("left", "62%"), ("right", ""))
class ZonedBandsForm:
    contact: Annotated[str | None, Section("Contact")] = None
    account: Annotated[str | None, Section("Account", zone="left")] = None
    customer: Annotated[str | None, Section("Customer", zone="right")] = None
    notes: Annotated[str | None, Section("Notes")] = None


class SelectorHotelRow:
    id: str = ""
    name: str = ""


class SelectorHotelFilters:
    pass


@ui("hotel-selector")
@title("Hotels")
class HotelSelector(Listing[SelectorHotelRow], Searchable, Selector, LookupLabelSupplier):
    @staticmethod
    def _all():
        a = SelectorHotelRow()
        a.id, a.name = "h1", "Palace"
        b = SelectorHotelRow()
        b.id, b.name = "h2", "Marina"
        return [a, b]

    def search(self, request, http=None):
        return self._all()

    def selected(self, row):
        return SelectedItem(id=row.id, label=row.name)

    def label(self, field_name, id):
        return next((h.name for h in self._all() if h.id == str(id)), None)


@ui("reservation")
@title("Reservation")
class ReservationForm:
    hotel: Annotated[str | None, Searchable(HotelSelector)] = None


class ZoneRow:
    id: str = ""
    name: str = ""
    children: "list[ZoneRow]" = []


class ZoneFilters:
    pass


def _zone(id_, name, children=()):
    z = ZoneRow()
    z.id, z.name, z.children = id_, name, list(children)
    return z


@ui("zone-selector")
@title("Zones")
class ZoneSelector(Listing[ZoneRow], Searchable, Selector):
    def grid_layout(self):
        return "tree"

    def search(self, request, http=None):
        return [
            _zone("espana", "España", [
                _zone("baleares", "Baleares", [_zone("mallorca", "Mallorca")]),
            ]),
            _zone("portugal", "Portugal"),
        ]

    def selected(self, row):
        return SelectedItem(id=row.id, label=row.name)


class BookingSource(Enum):
    WEB = "WEB"
    PHONE = "PHONE"
    AGENCY = "AGENCY"


class ListedBooking:
    locator: str = ""
    guest: str = ""
    source: BookingSource = BookingSource.WEB
    created: date = date(2026, 1, 1)
    total: float = 0.0


class ListedBookingFilters:
    created: DateRange | None = None
    total: NumberRange | None = None
    sources: set[BookingSource] | None = None
    guest: str | None = None


def _listed_booking(locator, guest, source, created, total):
    b = ListedBooking()
    b.locator, b.guest, b.source, b.created, b.total = locator, guest, source, created, total
    return b


_LISTED_BOOKINGS = [
    _listed_booking("B-001", "Smith", BookingSource.WEB, date(2026, 7, 2), 320.0),
    _listed_booking("B-002", "Jones", BookingSource.PHONE, date(2026, 7, 5), 149.5),
    _listed_booking("B-003", "Garcia", BookingSource.AGENCY, date(2026, 7, 9), 890.0),
    _listed_booking("B-004", "Brown", BookingSource.WEB, date(2026, 7, 12), 260.0),
]


@ui("bookings-listing")
@title("Bookings (typed filters)")
class BookingsListing(Listing[ListedBooking], Searchable, Filterable[ListedBookingFilters]):
    def search(self, request, http=None):
        search_text = request.search_text
        filters = self.filters(request)
        return [
            r for r in _LISTED_BOOKINGS
            if (not search_text or search_text.lower() in f"{r.guest} {r.locator}".lower())
            and (filters.created is None or filters.created.contains(r.created))
            and (filters.total is None or filters.total.contains(r.total))
            and (not filters.sources or r.source in filters.sources)
        ]


class AssetStatus(Enum):
    ACTIVE = "ACTIVE"
    RETIRED = "RETIRED"


class AssetRow:
    code: str = ""
    name: str = ""
    status: AssetStatus = AssetStatus.ACTIVE
    purchased: date = date(2026, 1, 1)


class AssetFilters:
    statuses: set[AssetStatus] | None = None
    purchased: DateRange | None = None


def _asset(code, name, status, purchased):
    a = AssetRow()
    a.code, a.name, a.status, a.purchased = code, name, status, purchased
    return a


_ASSETS = [
    _asset("A-001", "Forklift", AssetStatus.ACTIVE, date(2026, 3, 2)),
    _asset("A-002", "Conveyor", AssetStatus.RETIRED, date(2026, 4, 11)),
    _asset("A-003", "Pallet jack", AssetStatus.ACTIVE, date(2026, 5, 6)),
]


@ui("asset-search")
@title("Asset search")
class AssetSearch(SmartSearchPage[AssetFilters, AssetRow]):
    def page_subtitle(self):
        return "Find assets by name, status or purchase date."

    def search(self, request, http=None):
        search_text = request.search_text
        filters = self.filters(request)
        return [
            a for a in _ASSETS
            if (not search_text or search_text.lower() in f"{a.code} {a.name}".lower())
            and (not filters.statuses or a.status in filters.statuses)
            and (filters.purchased is None or filters.purchased.contains(a.purchased))
        ]


@ui("wide-assets")
@title("Wide assets")
@page_width(PageWidth.FULL_WIDTH)
class WideAssetSearch(SmartSearchPage[AssetFilters, AssetRow]):
    def search(self, request, http=None):
        return list(_ASSETS)


@ui("folded")
@title("Folded")
@folded_layout
class FoldedForm:
    a: Annotated[str | None, Section("One")] = None
    b: Annotated[str | None, Section("Two")] = None


class Guest:
    name: str = ""
    age: int = 0


_LAST_SELECTED: list = []


@ui("checkin")
@title("Check-in")
class CheckInForm:
    guests: Annotated[list[Guest], OnRowSelected("onGuestSelected", shortcut="ctrl+shift")] = None  # type: ignore[assignment]

    def __init__(self):
        a = Guest()
        a.name, a.age = "Alice", 34
        b = Guest()
        b.name, b.age = "Bob", 29
        self.guests = [a, b]

    def on_guest_selected(self, guest: Guest):
        _LAST_SELECTED.append(f"{guest.name}/{guest.age}")
        return Message(f"Selected {guest.name}")


@ui("ruled")
@title("Ruled")
class RuledForm(RuleSupplier):
    special: bool = False
    special_code: Annotated[str | None, Hidden("!state.special")] = None
    locked: Annotated[str | None, Disabled()] = "fixed"

    def rules(self):
        return [Rule.disable("specialCode", "state.locked == 'frozen'")]


@ui("long-doc")
@title("Long Doc")
@toc
class LongDocForm:
    a: Annotated[str | None, Section("One")] = None
    b: Annotated[str | None, Section("Two")] = None


class Hotel:
    id: str = ""
    name: str = ""


@ui("hotel-search")
@title("Hotel Search")
class HotelSearch(HeroSearch[Hotel]):
    def hero_title(self):
        return "Find your stay"

    def hero_subtitle(self):
        return "Search 200 hotels"

    def fetch(self, search):
        h = Hotel()
        h.id, h.name = "h1", "Palace"
        return [h]


@ui("overlays")
@title("Overlays")
class OverlayDemo:
    @button()
    def open_panel(self):
        return Drawer(header_title="Edit contact", width="480px", content=Text(text="drawer body"))

    @button()
    def open_general_drawer(self):
        from mateu_ui.uidl import PeerNav
        from mateu_ui.uidl.components import DrawerSize

        return Drawer(
            header_title="Ada Lovelace",
            subtitle="Employee #100",
            size=DrawerSize.l,
            maximizable=True,
            peer_nav=PeerNav(None, None, "Alan Turing", "/staff/2"),
            content=Text(text="read-only details"),
        )

    @button()
    def open_bottom_drawer(self):
        from mateu_ui.uidl.components import DrawerPosition

        return Drawer(
            header_title="Detalles",
            position=DrawerPosition.bottom,
            collapsible=True,
            content=Text(text="bottom body"),
        )

    @button()
    def open_layout_drawer(self):
        return Drawer(
            header_title="Filters",
            layout=True,
            content=Text(text="push-mode body"),
        )

    @button()
    def open_dialog(self):
        return Dialog(header_title="Confirm", content=Text(text="dialog body"))

    @button()
    def save_and_close(self):
        return UICommand.close_modal("contact-saved", {"id": 7})


@ui("order")
@title("Order")
class OrderForm:
    supplier: Annotated[str, Lookup()] = ""

    def options(self, field_name):
        if field_name == "supplier":
            return [
                Option(value="a1", label="Acme Tools"),
                Option(value="a2", label="Acme Paint"),
                Option(value="b1", label="Bolts Inc"),
            ]
        return []


class StockStatus(Enum):
    OK = "OK"
    LOW = "LOW"
    OUT = "OUT"


class StockItem:
    id: Annotated[str, ReadOnly()] = ""
    name: str = ""
    units: int = 0
    active: bool = False
    status: StockStatus = StockStatus.OK


_STOCK_STORE: dict[str, StockItem] = {}


def _stock_item(id_, name, units, active, status):
    s = StockItem()
    s.id, s.name, s.units, s.active, s.status = id_, name, units, active, status
    return s


@ui("stock")
@title("Stock")
@inline_editing
class StockCrud(Crud[StockItem]):
    def fetch(self, search):
        return _STOCK_STORE.values()

    def get(self, id_):
        return _STOCK_STORE.get(id_)

    def save(self, entity):
        _STOCK_STORE[entity.id] = entity

    # A BULK list action over the grid's selected rows (list toolbar button).
    @list_toolbar_button
    def deactivate(self, rows: list[StockItem]):
        for row in rows:
            row.active = False
            self.save(row)

    @list_toolbar_button("Restock everything", confirmation_required=True, rows_selected_required=False)
    def restock_all(self):
        return Message("Restocked")


class UpperTranslator(Translator):
    def translate(self, key: str) -> str:
        return key.upper()


@ui("decorated")
@title("Decorated")
@subtitle("a subtitle")
@emits("ev-out")
@subscribe_to("ev-in", "act")
class Decorated:
    field: str | None = None

    @banner(BannerTheme.WARNING, "Careful")
    def warn(self) -> str:
        return "be careful"


@ui("wiz")
@title("Wiz")
class Wiz(Wizard):
    a: Annotated[str | None, Step(1)] = None
    b: Annotated[str | None, Step(2)] = None

    def complete(self) -> Message:
        return Message("done")


@ui("linked")
@title("Linked")
class LinkedForm:
    customer_id: str = "42"
    customer_name: Annotated[str | None, LinkTo("/customers/${state.customerId}")] = "Ada"
    website: Annotated[
        str | None,
        LinkTo(
            "https://mateu.io",
            icon="vaadin:external-link",
            title="Abrir ${state.customerName}",
            target="_blank",
        ),
    ] = None
    plain: str | None = None


@ui("supplied-links")
@title("Supplied links")
class SuppliedLinkForm(LinkSupplier):
    customer_id: Annotated[str, LinkTo("/annotated/${state.customerId}")] = "42"
    order_id: str = "A-1"

    def link(self, member_name):
        if member_name == "order_id":
            return NavLink(href="/orders/${state.orderId}", icon="vaadin:cart")
        return None


@ui("featured")
@title("Featured")
@compact
@confirm_on_navigation_if_dirty
class Featured:
    name: Annotated[str | None, Tab("One")] = None
    secret: Annotated[str | None, Tab("One"), Password()] = None
    bio: Annotated[str | None, Tab("Two"), Multiline()] = None
    salary: Annotated[float, Tab("Two"), Money()] = 0.0
    joined: Annotated[str | None, Tab("Two"), PlainText()] = "2021-03-14"

    @kpi("Tickets")
    def tickets(self) -> str:
        return "42"

    @fab("plus", "Add", 0)
    def add(self) -> Message:
        return Message("Added")

    @button()
    @shortcut("ctrl+s")
    def save(self) -> Message:
        return Message(f"Saved {self.name}")


class YamlBoundView:
    """A plain logic class (no @ui): a YAML page under specs/ui declares it as its modelView, so
    the YAML supplies the layout while this supplies the state (name) and the action (greet),
    bound by convention (FormField id="name" → name, Button actionId="greet" → greet())."""

    name: str | None = "seed"

    def greet(self) -> Message:
        return Message(f"Hello {self.name}!")


MODULE = sys.modules[__name__]


def handler(translator=None) -> SyncHandler:
    return SyncHandler(MateuRegistry(MODULE), translator)


def render(inc) -> str:
    return json.dumps(inc.model_dump(by_alias=True, mode="json"))


def test_action_options_travel_on_the_action_dto():
    inc = handler().handle(RunActionRq(route="action-options", consumed_route="action-options"))
    actions = {a.id: a for a in inc.fragments[0].component.actions}

    assert actions["quickLookup"].timeout_millis == 5000
    assert actions["quickLookup"].idempotent is False
    assert actions["recalculateTotals"].timeout_millis == 120000
    assert actions["recalculateTotals"].idempotent is True

    # Safe defaults when nothing is declared: the client's own timeout applies, and the action is
    # never re-sent on its own — after a timeout the client cannot know whether the server
    # already applied it.
    assert actions["save"].timeout_millis == 0
    assert actions["save"].idempotent is False


# ── Structure ETag / template-ref (phase b of the client structure cache) ──────


def _component_of(inc):
    return inc.fragments[0].component


def test_route_load_carries_a_structure_hash():
    c = _component_of(handler().handle(RunActionRq(route="", consumed_route="_empty")))
    assert c.structure_hash


def test_structure_hash_is_stable_across_identical_loads():
    h1 = _component_of(handler().handle(RunActionRq(route="", consumed_route="_empty"))).structure_hash
    h2 = _component_of(handler().handle(RunActionRq(route="", consumed_route="_empty"))).structure_hash
    assert h1 == h2


def test_the_structure_hash_ignores_the_page_values_and_random_nested_ids():
    # values are state, not structure (mirrors Java StructureHashPostProcessor): a page whose values
    # changed must still get the state-only answer
    from mateu_ui.core.sync_handler.helpers import ResponseHelpersMixin, _without_instance_ids

    c = _component_of(handler().handle(RunActionRq(route="", consumed_route="_empty")))
    other = c.model_copy(update={"initial_data": {"name": "something else"}})
    assert ResponseHelpersMixin._structure_hash(c) == ResponseHelpersMixin._structure_hash(other)
    tree = {"id": "9b2f6a8e-1c3d-4e5f-8a9b-0c1d2e3f4a5b", "children": [{"id": "name"}]}
    _without_instance_ids(tree)
    assert tree == {"id": None, "children": [{"id": "name"}]}


def test_echoing_the_matching_hash_omits_the_component():
    h = _component_of(handler().handle(RunActionRq(route="", consumed_route="_empty"))).structure_hash
    inc = handler().handle(
        RunActionRq(route="", consumed_route="_empty", known_structure_hash=h)
    )
    assert len(inc.fragments) == 1
    assert inc.fragments[0].component is None


def test_a_stale_or_missing_hash_still_sends_the_full_structure():
    stale = handler().handle(
        RunActionRq(route="", consumed_route="_empty", known_structure_hash="not-the-hash")
    )
    assert stale.fragments[0].component is not None
    assert _component_of(stale).structure_hash

    cold = handler().handle(RunActionRq(route="", consumed_route="_empty"))
    assert cold.fragments[0].component is not None


def test_static_view_is_flagged_only_when_declared():
    assert _component_of(handler().handle(RunActionRq(route="static-view", consumed_route="_empty"))).static_view is True
    assert _component_of(handler().handle(RunActionRq(route="", consumed_route="_empty"))).static_view is False


def test_a_static_view_is_never_omitted_even_when_the_hash_matches():
    h = _component_of(handler().handle(RunActionRq(route="static-view", consumed_route="_empty"))).structure_hash
    inc = handler().handle(
        RunActionRq(route="static-view", consumed_route="_empty", known_structure_hash=h)
    )
    assert inc.fragments[0].component is not None
    assert _component_of(inc).static_view is True


def test_contract_action_returns_bindable_fields_and_actions_on_app_data():
    inc = handler().handle(
        RunActionRq(
            route="",
            consumed_route="_empty",
            action_id="__contract__",
            server_side_type=_name(SimpleForm),
        )
    )
    assert inc.app_data is not None
    contract = inc.app_data["_contract"]
    by_id = {f["id"]: f for f in contract["fields"]}
    assert "name" in by_id
    assert by_id["name"]["dataType"] == "string"
    assert by_id["name"]["required"] is True
    assert "greet" in [a["id"] for a in contract["actions"]]


def test_preview_action_renders_arbitrary_yaml_page_text():
    yaml_text = """
type: VerticalLayout
spacing: true
content:
  - type: Text
    text: "Hi"
  - type: FormField
    id: email
    dataType: string
    label: "Email"
    required: true
  - type: Button
    label: "Save"
    actionId: "save"
    buttonStyle: primary
"""
    inc = handler().handle(
        RunActionRq(
            route="",
            consumed_route="_empty",
            action_id="__preview__",
            parameters={"_yaml": yaml_text},
        )
    )
    j = render(inc)
    assert '"VerticalLayout"' in j
    assert '"email"' in j  # YAML id → wire fieldId
    assert '"save"' in j
    assert '"required": true' in j or '"required":true' in j


def test_preview_action_on_invalid_yaml_renders_a_notice_instead_of_failing():
    inc = handler().handle(
        RunActionRq(
            route="",
            consumed_route="_empty",
            action_id="__preview__",
            parameters={"_yaml": ":\n  - broken: ["},
        )
    )
    assert inc.fragments[0].component is not None
    assert "Invalid YAML" in render(inc)  # says why (MCP authoring, 3.0-beta.4)


def test_preview_action_with_no_yaml_says_so_like_java():
    # the AI chat's built-in render target posts __preview__ from any page: no YAML is a notice,
    # never an attempt to run "__preview__" as an action of the page
    inc = handler().handle(RunActionRq(route="", consumed_route="_empty", action_id="__preview__"))
    assert "Invalid or empty YAML" in render(inc)


def test_yaml_page_binds_its_layout_to_the_declared_modelView():
    spec_dir = Path("specs") / "ui"
    spec_dir.mkdir(parents=True, exist_ok=True)
    spec_file = spec_dir / "yaml-bound-demo.yaml"
    spec_file.write_text(
        f"""
viewModel: {_name(YamlBoundView)}
layout:
  type: VerticalLayout
  content:
    - type: FormField
      id: name
      label: Name
    - type: Button
      label: Greet
      actionId: greet
"""
    )
    try:
        # First load: no view class resolves the route → the YAML page binds to its modelView.
        inc = handler().handle(
            RunActionRq(route="yaml-bound-demo", consumed_route="yaml-bound-demo")
        )
        j = render(inc)
        assert _name(YamlBoundView) in j  # serverSideType is the modelView
        assert '"fieldId": "name"' in j or '"fieldId":"name"' in j  # the YAML layout's field
        assert '"greet"' in j  # the YAML button routes to the modelView method
        assert '"seed"' in j  # the modelView's state seeded into initialData

        # Action round-trip: the button dispatches greet on the modelView (resolved by
        # serverSideType, which carries no @ui route — resolved by full name).
        acted = handler().handle(
            RunActionRq(
                route="yaml-bound-demo",
                action_id="greet",
                server_side_type=_name(YamlBoundView),
                component_state={"name": "Ann"},
            )
        )
        assert acted.messages[0].text == "Hello Ann!"
    finally:
        spec_file.unlink()


def test_initial_load_form_with_required_field_and_button():
    inc = handler().handle(RunActionRq(route="", consumed_route="_empty"))
    j = render(inc)
    assert '"type": "SetWindowTitle"' in j or '"type":"SetWindowTitle"' in j
    assert "Simple Form" in j
    assert '"ServerSide"' in j
    assert "SimpleForm" in j
    assert '"FormField"' in j
    assert '"name"' in j
    assert '"dataType": "string"' in j
    assert '"required": true' in j
    assert '"greet"' in j


def test_a_list_of_steps_is_lowered_to_commands_and_produces_no_fragment():
    inc = handler().handle(
        RunActionRq(
            route="step-return",
            action_id="doFlow",
            server_side_type=_name(StepReturnForm),
            component_state={},
        )
    )
    types = [c.type for c in inc.commands]
    assert "NavigateTo" in types
    assert "DispatchEvent" in types
    nav = next(c for c in inc.commands if c.type == "NavigateTo")
    assert nav.data == "/next"
    assert inc.fragments == []


def test_an_action_returning_text_shows_it_as_a_message_and_leaves_the_screen_alone():
    inc = handler().handle(
        RunActionRq(
            route="step-return",
            action_id="preview",
            server_side_type=_name(StepReturnForm),
            component_state={},
        )
    )
    assert [m.text for m in inc.messages] == ["No warnings."]
    assert inc.fragments == []
    assert inc.commands == []


def test_a_single_step_is_lowered_to_its_command():
    inc = handler().handle(
        RunActionRq(
            route="step-return",
            action_id="single",
            server_side_type=_name(StepReturnForm),
            component_state={},
        )
    )
    assert [c.type for c in inc.commands] == ["MarkAsClean"]
    assert inc.fragments == []


def test_greet_action_returns_hello_from_state():
    inc = handler().handle(
        RunActionRq(
            route="",
            action_id="greet",
            server_side_type=_name(SimpleForm),
            component_state={"name": "Mateu"},
        )
    )
    assert len(inc.messages) == 1
    assert inc.messages[0].text == "Hello Mateu!"
    assert inc.messages[0].variant == "success"
    assert inc.fragments == []


def test_integer_state_values_pour_into_float_and_decimal_fields():
    # The JS client integerizes whole doubles (343.0 travels as 343): numeric widening must
    # rebuild the typed fields. Pins the behavior the Java core guarantees after the
    # FieldValueConverter/TypeCoercionHelper widening fix.
    inc = handler().handle(
        RunActionRq(
            route="/amounts",
            action_id="echo",
            server_side_type=_name(AmountsForm),
            component_state={"total": 343, "price": 99},
        )
    )
    assert len(inc.messages) == 1
    assert inc.messages[0].text == "343.0|99"


def test_app_shell_menu():
    inc = handler().handle(RunActionRq(server_side_type=_name(TestApp)))
    j = render(inc)
    assert '"App"' in j
    assert "Test App" in j
    assert "Things" in j
    assert '"/things"' in j


def test_app_route_declares_an_app_and_its_route_in_one_decorator():
    # coherence-plan #5, Python parity: @app(route="/approute") with NO @ui resolves at /approute
    # and renders as an app.
    inc = handler().handle(RunActionRq(route="/approute", consumed_route=""))
    meta = inc.fragments[0].component.metadata
    assert meta.title == "App via app route"
    assert meta.server_side_type == _name(AppViaAppRoute)


def test_r2_a_home_that_resolves_to_a_distinct_screen_is_typed_with_that_screens_class():
    # coherence-plan #5 (R2, App ≠ its Home Screen), Python parity: /r2app's home (/r2app/screen)
    # resolves to a REAL distinct registered type (R2Screen), so the home fragment is typed with the
    # home SCREEN's class — not the app class. The app's own server_side_type stays the app.
    inc = handler().handle(RunActionRq(route="/r2app", consumed_route=""))
    meta = inc.fragments[0].component.metadata
    assert meta.home_route == "/r2app/screen"
    assert meta.home_server_side_type == _name(R2Screen)
    assert meta.server_side_type == _name(R2App)
    assert meta.home_server_side_type != meta.server_side_type


def test_capture_and_tree_fields_on_the_wire():
    inc = handler().handle(RunActionRq(route="/capture", server_side_type=_name(CaptureForm)))
    j = render(inc)
    assert '"stereotype": "signature"' in j
    assert '"stereotype": "camera"' in j
    assert '"stereotype": "treeSelect"' in j
    assert '"treeLeavesOnly": true' in j
    assert '"label": "Mallorca"' in j


def test_app_context_selectors_on_the_wire():
    inc = handler().handle(RunActionRq(server_side_type=_name(TestApp)))
    j = json.loads(render(inc))
    app_meta = j["fragments"][0]["component"]["metadata"]
    selectors = app_meta["contextSelectors"]
    assert selectors[0]["fieldName"] == "hotel"
    assert selectors[0]["label"] == "Hotel"
    assert [o["label"] for o in selectors[0]["options"]] == ["Hotel 1", "Hotel 2"]


@ui("request-injection")
@title("Request injection")
class RequestInjection:
    note: str | None = None

    @button()
    def who(self, request: "RunActionRq") -> Message:  # a quoted hint = `from __future__ import annotations`
        return Message(f"injected={request is not None}")


def test_the_request_is_injected_whatever_the_annotation_style():
    # under `from __future__ import annotations` (or a quoted hint) the annotation is a string; it
    # was compared to the class as it came, so the method got None instead of the request
    inc = handler().handle(RunActionRq(
        route="request-injection", server_side_type=_name(RequestInjection), action_id="who",
    ))
    assert [m.text for m in inc.messages] == ["injected=True"]


def test_the_shells_home_content_load_renders_the_app_as_a_page_not_the_shell_again():
    # an app with no home route aims its content area at "_no_home_route" with its own type: the
    # port answered the SHELL again, which the web client nested inside the first one and which
    # asked again — the browser's loop guard aborted it with console errors
    shell = handler().handle(RunActionRq(route="", consumed_route="_empty", server_side_type=_name(TestApp)))
    assert shell.fragments[0].component.metadata.type == "App"
    # the shell lands on its first menu item now; the sentinel load below still answers a page
    assert shell.fragments[0].component.metadata.home_route != "_no_home_route"
    content = handler().handle(RunActionRq(
        route="/_no_home_route", consumed_route="", server_side_type=_name(TestApp),
    ))
    component = content.fragments[0].component
    assert component.type == "ServerSide"
    assert getattr(getattr(component, "metadata", None), "type", None) != "App"


def test_an_app_context_picker_searches_its_options_on_the_app_level_rail():
    # the web picker asks _appcontext-search-<field> whenever it opens or the user types; the port
    # used to answer "Action not found" — an error toast on every picker of a Python app
    def search(text):
        inc = handler().handle(RunActionRq(
            server_side_type=_name(TestApp), action_id="_appcontext-search-hotel",
            initiator_component_id="appcontext-hotel", parameters={"searchText": text},
        ))
        assert not inc.messages
        fragment = inc.fragments[0]
        assert fragment.target_component_id == "appcontext-hotel"
        return [o["label"] for o in fragment.data["_appcontext_hotel"]["content"]]

    assert search("") == ["Hotel 1", "Hotel 2"]
    assert search("2") == ["Hotel 2"]


def test_app_header_actions_on_the_wire():
    inc = handler().handle(RunActionRq(server_side_type=_name(TestApp)))
    j = json.loads(render(inc))
    app_meta = j["fragments"][0]["component"]["metadata"]
    # the hierarchical-actions members of AppHeaderActionDto, all at their defaults here
    unset = {"section": None, "separatorBefore": False, "disabled": False, "disabledReason": None,
             "confirm": None, "enabledWhen": None, "visibleWhen": None}
    assert app_meta["contextActions"] == [
        {"actionId": "sync", "label": "Sync now", "icon": "refresh", "children": None, "route": None, **unset},
        {
            "actionId": None,
            "label": "Export",
            "icon": "download",
            "children": [
                {"actionId": "exportPdf", "label": "As PDF", "icon": None, "children": None, "route": None, **unset},
                {"actionId": "exportExcel", "label": "As Excel", "icon": None, "children": None, "route": None,
                 **unset},
            ],
            # AppHeaderActionDto.route: set only by a data-authored shell's navigating buttons
            "route": None,
            **unset,
        },
    ]


def test_app_header_action_dispatches_against_the_app_class():
    inc = handler().handle(RunActionRq(server_side_type=_name(TestApp), action_id="sync"))
    assert inc.messages[0].text == "Synced"


def test_crud_search_returns_rows():
    inc = handler().handle(
        RunActionRq(action_id="search", server_side_type=_name(Things), component_state={"searchText": ""})
    )
    assert len(inc.fragments) == 1
    # The data fragment goes back to the component that initiated the search: none named, an
    # empty target (the initiator echoed, as Java does — never a "ux_main" only the web knows).
    assert inc.fragments[0].target_component_id == ""
    assert inc.fragments[0].component is None
    named = handler().handle(RunActionRq(action_id="search", server_side_type=_name(Things),
                                         component_state={"searchText": ""}, initiator_component_id="crud1"))
    assert named.fragments[0].target_component_id == "crud1"
    j = render(inc)
    assert '"totalElements": 2' in j
    assert "Alpha" in j and "Beta" in j


def test_an_answer_echoes_the_initiator_like_java():
    """Redwood paints a fragment aimed at "ux_main" nowhere (it is no surface it knows): a load with
    no initiator — what every renderer sends for the page — answers an EMPTY target, fragments and
    commands alike, and a placeholder command built in code follows the initiator."""
    from mateu_ui.core.sync_handler import aimed_at_the_initiator
    from mateu_ui.dtos import UICommand, UIFragment, UIIncrement

    load = handler().handle(RunActionRq(action_id="", server_side_type=_name(Things)))
    assert load.fragments and all(f.target_component_id == "" for f in load.fragments)
    assert all(c.target_component_id in ("", None) for c in load.commands or [])
    placeholder = UIIncrement.of(fragments=[UIFragment(target_component_id="ux_main", action="Replace")],
                                 commands=[UICommand.close_modal()])
    for initiator, expected in ((None, ""), ("", ""), ("c-1", "c-1"), ("ux_main", "ux_main")):
        out = aimed_at_the_initiator(placeholder, initiator)
        assert [f.target_component_id for f in out.fragments] == [expected]
        assert [c.target_component_id for c in out.commands] == [expected]


@ui("booking-form")
@title("Booking")
class BookingWithLookup(LookupLabelSupplier):
    supplier: Annotated[str, Lookup()] = "a2"
    hotel: Annotated[str, Searchable(HotelSelector)] = "h2"

    def options(self, field_name):
        if field_name == "supplier":
            return [Option(value="a1", label="Acme Tools"), Option(value="a2", label="Acme Paint")]
        return []

    def label(self, field_name, id):
        return "Acme Paint" if field_name == "supplier" and id == "a2" else None


@ui("secured-form")
@title("Secured")
class SecuredForm:
    name: str | None = None
    internal_notes: Annotated[str | None, EyesOnly(roles=("staff",))] = None
    discount: Annotated[float, ReadOnlyUnless(roles=("manager",))] = 0.0
    approved: Annotated[bool, DisabledUnless(permissions=("approve",))] = False

    @button()
    @disabled_unless(roles=("manager",))
    def close(self):
        return Message("Closed")


# One declared model, projected per audience: Audience() hides the member when an audience IS
# selected (appState["audience"], the @app_context selector named audience) and doesn't match.
# A UX projection, NOT security — combine with EyesOnly() for real access control.
@ui("audience-form")
@title("Check-in")
class AudienceProjectedForm:
    booking_code: str = "B-42"
    internal_notes: Annotated[str | None, Audience("staff")] = "VIP, late arrival"
    welcome_message: Annotated[str | None, Audience("cliente")] = "Bienvenido"

    @button()
    @audience("staff")
    def audit(self):
        return Message("audited")


class EditableGuest:
    id: Annotated[str, ReadOnly()] = ""
    name: str = ""
    age: int = 0


@ui("editable-grid")
@title("Editable grid")
class EditableGridForm:
    guests: Annotated[list[EditableGuest], InlineEditing()] = None  # type: ignore[assignment]

    def __init__(self):
        g = EditableGuest()
        g.id, g.name, g.age = "g1", "Alice", 34
        self.guests = [g]

    @button()
    def save(self):
        g = self.guests[0]
        return Message(f"{len(self.guests)} guests: {g.name}/{g.age}")


@app("Grouped App", variant="TILES")
class ExplicitVariantApp:
    @menu_item("Things")
    def t1(self) -> "Things":
        return Things()


@app("Grouped Auto App")
class GroupedApp:
    @menu_item("Products", group="Catalog")
    def p1(self) -> "Things":
        return Things()

    @menu_item("Prices", group="Catalog")
    def p2(self) -> "Things":
        return Things()

    @menu_item("Home")
    def h1(self) -> "Things":
        return Things()


# A SEMANTIC annotation: one domain word bundling framework configuration — the Python analogue
# of Java's composed annotations is simply a reusable Annotated alias.
ImporteTotal = Annotated[float, Money(), Label("Importe total")]


@ui("invoice")
@title("Invoice")
class InvoiceForm:
    total: ImporteTotal = 0.0


def test_find_override_pushes_search_down_and_skips_the_in_memory_pipeline():
    _LAST_PAGEABLE.clear()
    inc = handler().handle(
        RunActionRq(
            action_id="search",
            server_side_type=_name(DbOrders),
            component_state={
                "page": 2,
                "size": 25,
                "sort": [{"field": "name", "direction": "descending"}],
            },
        )
    )
    j = render(inc)

    # The page comes back verbatim with the query's real total (fetch would have raised)…
    assert '"totalElements": 1234' in j
    assert "From the DB" in j
    # …and the request's paging + sort reached the override.
    assert _LAST_PAGEABLE == [Pageable(page=2, size=25, sort=(SortSpec("name", True),))]


def test_the_sort_a_grid_header_sends_reaches_the_crud_find():
    # the grid sends {fieldId, direction}; reading only "field" dropped every header sort
    _LAST_PAGEABLE.clear()
    handler().handle(
        RunActionRq(
            action_id="search",
            server_side_type=_name(DbOrders),
            component_state={"sort": [{"fieldId": "name", "direction": "descending"}]},
        )
    )
    assert _LAST_PAGEABLE[0].sort == (SortSpec("name", True),)


def test_remote_menu_emits_a_federated_entry():
    inc = handler().handle(RunActionRq(server_side_type=_name(TestApp)))
    j = render(inc)

    assert '"label": "Payments"' in j
    assert '"remote": true' in j
    assert '"baseUrl": "https://payments.example.com"' in j
    assert '"explode": true' in j


def test_micro_frontend_component_mounts_a_remote_island():
    from mateu_ui.core.mapper import ReflectionMapper

    dto = ReflectionMapper(None).map_component(
        MicroFrontend(base_url="https://billing.example.com", route="/invoices")
    )
    j = json.dumps(dto.model_dump(by_alias=True, mode="json"))

    assert '"type": "MicroFrontend"' in j
    assert '"baseUrl": "https://billing.example.com"' in j
    assert '"route": "/invoices"' in j
    # not declared: null, as in Java — the renderer loads it with "" (a content load)
    assert '"consumedRoute": null' in j


def test_app_metadata_carries_the_sse_chat_url():
    inc = handler().handle(RunActionRq(server_side_type=_name(TestApp)))
    assert '"sseUrl": "/ai/chat"' in render(inc)


def test_app_metadata_carries_the_chats_follow_labels_trimmed():
    # @ai(follow_label): the app's wording for the chat's Follow mode button (Java's
    # @AI(followLabel)); absent = the renderer's own ("Follow" / "Seguir").
    inc = handler().handle(RunActionRq(server_side_type=_name(TestApp)))
    assert '"followLabel": "Copilot"' in render(inc)
    assert '"followingLabel": "Following the copilot"' in render(inc)


def test_app_metadata_carries_the_chats_conversations_url_trimmed():
    # @ai(conversations): where the agent keeps the user's conversations (Java's
    # @AI(conversations) → AppDto.conversationsUrl); absent = no History in the panel.
    inc = handler().handle(RunActionRq(server_side_type=_name(TestApp)))
    assert '"conversationsUrl": "/ai/api/conversations"' in render(inc)


def test_preexisting_lookup_and_searchable_values_resolve_their_labels():
    inc = handler().handle(RunActionRq(route="booking-form", consumed_route="booking-form"))
    assert len(inc.fragments) == 1
    data = inc.fragments[0].data
    # Lookup() resolves via the view's LookupLabelSupplier / options…
    assert data["supplier-label"] == "Acme Paint"
    # …Searchable() asks its selector.
    assert data["hotel-label"] == "Marina"


def test_permission_gates_hide_readonly_and_disable_without_identity():
    j = render(handler().handle(RunActionRq(route="secured-form", consumed_route="secured-form")))

    # No identity: EyesOnly() hides, ReadOnlyUnless() locks, DisabledUnless() disables.
    assert "internalNotes" not in j
    assert '"label": "Discount", "stereotype": "regular", "treeLeavesOnly": false, "required": false, "readOnly": true' in j
    assert '"fieldId": "approved"' in j
    assert '"fieldName": "approved", "fieldAttribute": "disabled"' in j
    assert '"actionId": "close"' in j and '"disabled": true' in j


def test_permission_gates_open_up_for_an_authorized_identity():
    h = SyncHandler(
        MateuRegistry(MODULE),
        identity_provider=lambda: Identity(roles=("staff", "manager"), permissions=("approve",)),
    )
    j = render(h.handle(RunActionRq(route="secured-form", consumed_route="secured-form")))

    assert "internalNotes" in j
    assert '"fieldName": "approved", "fieldAttribute": "disabled"' not in j
    assert '"disabled": true' not in j


def test_audience_unset_shows_every_projection():
    # No audience selected → no projection active → the full model renders.
    j = render(handler().handle(RunActionRq(route="audience-form", consumed_route="audience-form")))

    assert "bookingCode" in j
    assert "internalNotes" in j
    assert "welcomeMessage" in j
    assert '"actionId": "audit"' in j


def test_audience_projection_hides_unmatched_fields_and_buttons():
    cliente = render(handler().handle(RunActionRq(
        route="audience-form", consumed_route="audience-form", app_state={"audience": "cliente"},
    )))
    assert "bookingCode" in cliente
    assert "internalNotes" not in cliente
    assert "welcomeMessage" in cliente
    assert '"actionId": "audit"' not in cliente

    staff = render(handler().handle(RunActionRq(
        route="audience-form", consumed_route="audience-form", app_state={"audience": "staff"},
    )))
    assert "bookingCode" in staff
    assert "internalNotes" in staff
    assert "welcomeMessage" not in staff
    assert '"actionId": "audit"' in staff


def test_blank_audience_counts_as_unset():
    j = render(handler().handle(RunActionRq(
        route="audience-form", consumed_route="audience-form", app_state={"audience": ""},
    )))
    assert "internalNotes" in j
    assert "welcomeMessage" in j


def test_inline_editing_grid_field_emits_editable_cells_and_rows_bind_back():
    j = render(handler().handle(RunActionRq(route="editable-grid", consumed_route="editable-grid")))
    # Cells edit in place, ReadOnly() row columns stay display-only.
    assert '"id": "name", "label": "Name", "type": "GridColumn", "dataType": "string", "stereotype": "regular", "captionPath": null, "leadingPath": null, "editable": true, "editorType": "text"' in j
    assert '"id": "id", "label": "Id", "type": "GridColumn", "dataType": "string", "stereotype": "regular", "captionPath": null, "leadingPath": null, "editable": false' in j

    # The edited rows travel in the form state and bind back into list[EditableGuest].
    inc = handler().handle(
        RunActionRq(
            action_id="save",
            route="editable-grid",
            server_side_type=_name(EditableGridForm),
            component_state={"guests": [{"id": "g1", "name": "Alice B.", "age": 35}]},
        )
    )
    assert inc.messages[0].text == "1 guests: Alice B./35"


def test_app_variant_follows_the_java_auto_decision_table():
    # Flat leaf menu → TABS.
    assert '"variant": "TABS"' in render(handler().handle(RunActionRq(server_side_type=_name(TestApp))))

    # Grouped menu (folders, ≤7 top-level) → MENU_ON_TOP, entries nested as submenus.
    grouped = render(handler().handle(RunActionRq(server_side_type=_name(GroupedApp))))
    assert '"variant": "MENU_ON_TOP"' in grouped
    assert '"label": "Catalog"' in grouped
    assert '"label": "Prices"' in grouped

    # An explicit @app(variant=...) always wins.
    assert '"variant": "TILES"' in render(handler().handle(RunActionRq(server_side_type=_name(ExplicitVariantApp))))


def test_semantic_annotated_alias_bundles_framework_configuration():
    inc = handler().handle(RunActionRq(route="invoice", consumed_route="invoice"))
    j = render(inc)

    # The ImporteTotal alias behaves as if the field carried Money() + Label() directly
    # (editable money fields keep the numeric data type; the stereotype carries the intent).
    assert '"dataType": "number", "label": "Importe total", "stereotype": "money"' in j


def test_tree_selector_emits_the_tree_grid_layout_without_a_children_column():
    inc = handler().handle(RunActionRq(route="zone-selector", consumed_route="zone-selector"))
    j = render(inc)

    assert '"gridLayout": "tree"' in j
    # The children list rides inside the rows, never as a column…
    assert '"id": "children"' not in j
    # …and the selector wiring is intact.
    assert '"id": "select"' in j
    assert "action-on-row-select" in j


def test_tree_search_returns_hierarchical_rows_with_nested_children():
    inc = handler().handle(
        RunActionRq(action_id="search", server_side_type=_name(ZoneSelector))
    )
    j = render(inc)

    # Two roots; the whole hierarchy rides in one payload as nested children arrays.
    assert '"totalElements": 2' in j
    assert '"name": "Baleares", "children": [{"id": "mallorca", "name": "Mallorca", "children": []}]' in j
    assert '"id": "portugal", "name": "Portugal", "children": []' in j


def test_searchable_field_renders_with_the_searchable_stereotype():
    inc = handler().handle(RunActionRq(route="reservation", consumed_route="reservation"))
    assert '"stereotype": "searchable"' in render(inc)


def test_codesearch_opens_the_selector_listing_in_a_dialog():
    inc = handler().handle(
        RunActionRq(
            action_id="codesearch-hotel",
            route="reservation",
            server_side_type=_name(ReservationForm),
            initiator_component_id="comp-3",
        )
    )
    assert len(inc.fragments) == 1
    assert inc.fragments[0].target_component_id == "comp-3"
    assert inc.fragments[0].action == "Add"
    j = render(inc)
    # A Dialog whose content is the selector's own server-side listing…
    assert '"type": "Dialog"' in j
    assert _name(HotelSelector) in j
    # …with the Select action column, the host field id, and its own search wiring.
    assert '"id": "select", "label": "Select", "type": "GridColumn", "dataType": "action"' in j
    assert '"_fieldId": "hotel"' in j
    assert "action-on-row-select" in j
    assert '"OnLoad"' in j


def test_selecting_a_row_writes_id_and_label_back_and_closes_the_dialog():
    inc = handler().handle(
        RunActionRq(
            action_id="action-on-row-select",
            server_side_type=_name(HotelSelector),
            component_state={"_fieldId": "hotel"},
            parameters={"_clickedRow": {"id": "h2", "name": "Marina"}},
        )
    )
    assert len(inc.commands) == 3
    j = render(inc)
    assert '"eventName": "value-changed"' in j
    assert '"fieldId": "hotel", "value": "h2"' in j
    assert '"eventName": "data-changed"' in j
    assert '"key": "hotel-label", "value": "Marina"' in j
    assert '"eventName": "close-modal-requested"' in j


def test_declarative_listing_emits_typed_filter_widgets_and_read_only_columns():
    inc = handler().handle(RunActionRq(route="bookings-listing", consumed_route="bookings-listing"))
    j = render(inc)

    # Typed filters render range/multi widgets — the type is the developer's explicit ask…
    assert '"fieldId": "created", "dataType": "date", "label": "Created", "stereotype": "dateRange"' in j
    assert '"fieldId": "total", "dataType": "number", "label": "Total", "stereotype": "numberRange"' in j
    assert '"fieldId": "sources", "dataType": "string", "label": "Sources", "stereotype": "multiSelect"' in j
    # …plain fields keep single-value widgets, and the listing is read-only.
    assert '"fieldId": "guest", "dataType": "string", "label": "Guest", "stereotype": "regular"' in j
    assert '"canEdit": false' in j
    assert '"id": "locator"' in j


def test_listing_search_assembles_typed_filters_from_flat_state_keys():
    inc = handler().handle(
        RunActionRq(
            action_id="search",
            server_side_type=_name(BookingsListing),
            component_state={
                "searchText": "",
                "created_from": "2026-07-04",
                "created_to": "2026-07-10",
                "sources": ["PHONE", "AGENCY"],
            },
        )
    )
    j = render(inc)

    # Only Jones (PHONE, 07-05) and Garcia (AGENCY, 07-09) fall in range AND source set.
    assert '"totalElements": 2' in j
    assert "Jones" in j and "Garcia" in j
    assert "Smith" not in j and "Brown" not in j


def test_listing_search_assembles_number_ranges_and_comma_joined_sets():
    inc = handler().handle(
        RunActionRq(
            action_id="search",
            server_side_type=_name(BookingsListing),
            component_state={
                "total_from": "200",
                # Comma-joined after a URL restore; a stale constant is dropped, not fatal.
                "sources": "WEB,GONE",
            },
        )
    )
    j = render(inc)

    assert '"totalElements": 2' in j
    assert "Smith" in j and "Brown" in j
    assert "Garcia" not in j


def test_folded_layout_puts_the_section_cards_in_one_horizontal_row():
    inc = handler().handle(RunActionRq(route="folded", consumed_route="folded"))
    j = render(inc)
    assert '"type": "HorizontalLayout"' in j
    assert "One" in j and "Two" in j
    # W-V-REFLOW-2: the row wraps and each column has a floor, so a phone stacks the sections.
    assert '"wrap": true' in j
    assert "min-width: min(20rem, 100%);" in j


def test_a_section_with_no_zone_is_a_full_width_band_around_the_zoned_row():
    inc = handler().handle(RunActionRq(route="zoned-bands", consumed_route="zoned-bands"))
    body = json.loads(render(inc))["fragments"][0]["component"]

    def find(node, kind):
        if isinstance(node, dict):
            if (node.get("metadata") or {}).get("type") == kind:
                yield node
            for v in node.values():
                yield from find(v, kind)
        elif isinstance(node, list):
            for v in node:
                yield from find(v, kind)

    grids = list(find(body, "ResponsiveGrid"))
    assert len(grids) == 1
    # only the zoned sections share the row: no leftover column for the bands
    assert grids[0]["metadata"]["gridTemplateColumns"] == "62% 1fr"
    assert len(grids[0]["children"]) == 2
    # the bands and the row stack, in declaration order, in one vertical layout
    stack = next(
        v for v in find(body, "VerticalLayout")
        if any((c.get("metadata") or {}).get("type") == "ResponsiveGrid" for c in v.get("children", []))
    )
    order = [c["metadata"]["type"] for c in stack["children"]]
    assert order == ["Card", "ResponsiveGrid", "Card"]
    flat = json.dumps(stack["children"][0])
    assert "Contact" in flat and "Account" not in flat
    assert "Notes" in json.dumps(stack["children"][2])


def test_zones_lay_sections_out_as_side_by_side_columns():
    inc = handler().handle(RunActionRq(route="zoned", consumed_route="zoned"))
    j = render(inc)

    # Consolidated onto the one responsive grid (coherence-plan #9): a grid of columns…
    assert '"type": "ResponsiveGrid"' in j
    assert "width: 100%; align-items: start;" in j
    # …one grid track per declared zone — the unzoned "Loose" section is a full-width band
    # below the row, not a third column (Java's renderZones)…
    assert len(re.findall(r'"gridTemplateColumns": "([^"]*)"', j)) == 1
    assert len(re.search(r'"gridTemplateColumns": "([^"]*)"', j).group(1).split()) == 2
    # …and it stacks to one column on narrow containers…
    assert '"stackBelow": "40rem"' in j
    # …and every section card survives.
    assert "Main" in j and "Side" in j and "Loose" in j


def test_percentage_zones_that_fill_the_row_share_what_the_gap_leaves():
    from mateu_ui.core.mapper.layout import proportional_zone_tracks

    # 62% + 38% + the column gap overflowed the page: as fr tracks they keep the ratio and fit.
    assert proportional_zone_tracks(["62%", "38%"]) == ["62fr", "38fr"]
    assert proportional_zone_tracks(["33.3%", "33.3%", "33.4%"]) == ["33.3fr", "33.3fr", "33.4fr"]
    # any other track keeps the row as declared
    assert proportional_zone_tracks(["64%", "36%", "1fr"]) == ["64%", "36%", "1fr"]
    assert proportional_zone_tracks(["20rem", "1fr"]) == ["20rem", "1fr"]


def test_list_of_rows_field_renders_as_a_grid_form_field():
    inc = handler().handle(RunActionRq(route="checkin", consumed_route="checkin"))
    j = render(inc)

    assert '"dataType": "array"' in j
    assert '"stereotype": "grid"' in j
    assert '"itemIdPath": "_rowNumber"' in j
    # Columns come from the row type, initial rows ride as camelCase dicts…
    assert '"id": "name", "label": "Name"' in j
    assert '"id": "age", "label": "Age"' in j
    assert "Alice" in j
    # …and OnRowSelected() wires the click + shortcut and advertises the action.
    assert '"onItemSelectionActionId": "onGuestSelected"' in j
    assert '"rowSelectionShortcut": "ctrl+shift"' in j
    assert '"id": "onGuestSelected"' in j


def test_row_click_injects_the_clicked_row_into_the_method():
    _LAST_SELECTED.clear()
    inc = handler().handle(
        RunActionRq(
            action_id="onGuestSelected",
            route="checkin",
            server_side_type=_name(CheckInForm),
            parameters={"_clickedRow": {"name": "Bob", "age": 29}},
        )
    )
    assert len(inc.messages) == 1
    assert inc.messages[0].text == "Selected Bob"
    assert _LAST_SELECTED == ["Bob/29"]


def test_a_row_sent_as_loose_parameters_is_the_clicked_row_too():
    # What the renderers send when a row is OPENED: the row's values as the action's own
    # parameters, not under _clickedRow (mirrors Java's HttpRequest.getClickedRow).
    _LAST_SELECTED.clear()
    inc = handler().handle(
        RunActionRq(
            action_id="onGuestSelected",
            route="checkin",
            server_side_type=_name(CheckInForm),
            parameters={"name": "Ann", "age": 41, "_internal": "x"},
        )
    )
    assert inc.messages[0].text == "Selected Ann"
    assert _LAST_SELECTED == ["Ann/41"]


def test_hidden_disabled_and_supplier_rules_ride_on_the_server_side_component():
    inc = handler().handle(RunActionRq(route="ruled", consumed_route="ruled"))
    j = render(inc)

    # Hidden(expr) → a hidden rule with the client-side expression…
    assert '"fieldName": "specialCode", "fieldAttribute": "hidden", "value": null, "expression": "!state.special"' in j
    # …Disabled() → an unconditional disabled rule…
    assert '"fieldName": "locked", "fieldAttribute": "disabled", "value": null, "expression": "true"' in j
    # …and RuleSupplier contributes programmatic rules.
    assert "state.locked == 'frozen'" in j
    assert '"action": "SetDataValue"' in j
    assert '"result": "Continue"' in j


def test_toc_marks_the_page_for_a_sticky_sections_index():
    inc = handler().handle(RunActionRq(route="long-doc", consumed_route="long-doc"))
    assert '"toc": true' in render(inc)


def test_hero_search_renders_a_hero_over_a_cards_listing_and_does_not_preload():
    inc = handler().handle(RunActionRq(route="hotel-search", consumed_route="hotel-search"))
    j = render(inc)

    assert '"type": "HeroSection"' in j
    assert '"title": "Find your stay"' in j
    assert '"crudlType": "cards"' in j
    # Starts empty: no OnLoad→search trigger (the user searches).
    assert '"OnLoad"' not in j


def test_smart_search_page_renders_subtitle_typed_filters_and_columns_and_does_not_preload():
    inc = handler().handle(RunActionRq(route="asset-search", consumed_route="asset-search"))
    j = render(inc)

    # The intro line travels as a Text component above the crud…
    assert '"type": "Text"' in j
    assert '"id": "page-subtitle"' in j
    assert "Find assets by name, status or purchase date." in j
    # …the listing renders its row columns, read-only…
    assert '"id": "code"' in j
    assert '"canEdit": false' in j
    # …typed filters arrive with their facet stereotypes…
    assert '"fieldId": "statuses", "dataType": "string", "label": "Statuses", "stereotype": "multiSelect"' in j
    assert '"fieldId": "purchased", "dataType": "date", "label": "Purchased", "stereotype": "dateRange"' in j
    # …and the page starts EMPTY (the user searches): no OnLoad→search trigger.
    assert '"OnLoad"' not in j


def test_smart_search_page_search_returns_rows():
    inc = handler().handle(
        RunActionRq(
            action_id="search",
            server_side_type=_name(AssetSearch),
            component_state={"searchText": "", "statuses": ["ACTIVE"]},
        )
    )
    j = render(inc)

    assert '"totalElements": 2' in j
    assert "Forklift" in j and "Pallet jack" in j


def test_page_width_rides_on_the_server_side_component():
    inc = handler().handle(RunActionRq(route="wide-assets", consumed_route="wide-assets"))
    j = render(inc)

    # The @page_width declaration travels on the ServerSideComponent under its wire name.
    assert '"pageWidth": "fullWidth"' in j


def test_page_width_is_null_when_the_view_declares_none():
    inc = handler().handle(RunActionRq(route="asset-search", consumed_route="asset-search"))
    j = render(inc)

    # No @page_width → null: the renderer infers the width from the page content.
    assert '"pageWidth": null' in j


def test_action_returned_drawer_is_an_add_fragment_on_the_initiator():
    inc = handler().handle(
        RunActionRq(
            action_id="openPanel",
            route="overlays",
            server_side_type=_name(OverlayDemo),
            initiator_component_id="comp-9",
        )
    )
    assert len(inc.fragments) == 1
    assert inc.fragments[0].target_component_id == "comp-9"
    assert inc.fragments[0].action == "Add"
    j = render(inc)
    assert '"type": "Drawer"' in j
    assert '"headerTitle": "Edit contact"' in j
    assert '"position": "end"' in j
    assert "drawer body" in j


def test_general_drawer_carries_subtitle_size_maximizable_and_peer_nav():
    inc = handler().handle(
        RunActionRq(
            action_id="openGeneralDrawer",
            route="overlays",
            server_side_type=_name(OverlayDemo),
            initiator_component_id="comp-9",
        )
    )
    drawer = inc.fragments[0].component.metadata
    assert drawer.subtitle == "Employee #100"
    assert drawer.size == "l"
    assert drawer.maximizable is True
    assert drawer.peer_nav is not None
    assert drawer.peer_nav.prev_route is None
    assert drawer.peer_nav.next_route == "/staff/2"


def test_bottom_drawer_carries_the_bottom_position_and_collapsible_flag():
    inc = handler().handle(
        RunActionRq(
            action_id="openBottomDrawer",
            route="overlays",
            server_side_type=_name(OverlayDemo),
            initiator_component_id="comp-9",
        )
    )
    drawer = inc.fragments[0].component.metadata
    assert drawer.position == "bottom"
    assert drawer.collapsible is True


def test_layout_drawer_carries_the_push_mode_flag():
    inc = handler().handle(
        RunActionRq(
            action_id="openLayoutDrawer",
            route="overlays",
            server_side_type=_name(OverlayDemo),
            initiator_component_id="comp-9",
        )
    )
    drawer = inc.fragments[0].component.metadata
    assert drawer.layout is True


def test_action_returned_dialog_is_an_add_fragment_too():
    inc = handler().handle(
        RunActionRq(action_id="openDialog", route="overlays", server_side_type=_name(OverlayDemo))
    )
    assert len(inc.fragments) == 1
    assert inc.fragments[0].action == "Add"
    j = render(inc)
    assert '"type": "Dialog"' in j
    assert '"closeButtonOnHeader": true' in j
    assert "dialog body" in j


def test_close_modal_command_carries_the_named_event_and_detail():
    inc = handler().handle(
        RunActionRq(action_id="saveAndClose", route="overlays", server_side_type=_name(OverlayDemo))
    )
    assert len(inc.commands) == 1
    assert inc.commands[0].type == "CloseModal"
    j = render(inc)
    assert '"eventName": "contact-saved"' in j
    assert '"id": 7' in j


def test_lookup_field_renders_a_remote_combobox_on_the_wire():
    inc = handler().handle(RunActionRq(route="order", consumed_route="order"))
    j = render(inc)

    assert '"stereotype": "combobox"' in j
    assert '"remoteCoordinates": {"action": "search-supplier"' in j


@ui("rest-opts")
@title("Rest options")
class RestOptsForm:
    country: Annotated[
        str,
        RestOptions(
            url="https://api.example.com/countries",
            headers=("Authorization: Bearer x",),
            items_path="data.countries",
            value_path="code",
            label_path="name.common",
        ),
    ] = ""


def test_rest_options_field_is_a_select_carrying_the_endpoint_descriptor():
    inc = handler().handle(RunActionRq(route="rest-opts", consumed_route="rest-opts"))
    j = render(inc)

    assert '"stereotype": "select"' in j
    assert '"optionsSource": {' in j
    assert '"url": "https://api.example.com/countries"' in j
    assert '"itemsPath": "data.countries"' in j
    assert '"valuePath": "code"' in j
    assert '"labelPath": "name.common"' in j
    assert '"Authorization": "Bearer x"' in j  # header parsed from "Name: Value"


class RestCountryRow:
    code: str = ""
    name: str = ""
    population: int = 0


@ui("rest-list")
@title("Rest listing")
@rest_listing(
    url="https://api.example.com/countries?q=${state.searchText}",
    headers=("Authorization: Bearer x",),
    items_path="data.countries",
)
class RestListingView(Listing[RestCountryRow]):
    def search(self, request, http=None):
        return []


def test_rest_listing_carries_the_endpoint_descriptor_and_columns_from_the_row_type():
    inc = handler().handle(RunActionRq(route="rest-list", consumed_route="rest-list"))
    j = render(inc)

    assert '"rowsSource": {' in j
    assert '"url": "https://api.example.com/countries?q=${state.searchText}"' in j
    assert '"itemsPath": "data.countries"' in j
    assert '"Authorization": "Bearer x"' in j
    assert '"type": "OnLoad"' not in j  # a first search would replace the rows of the source
    # columns come from the Row type (the frontend keys each JSON item by column id)
    assert '"id": "code"' in j
    assert '"id": "population"' in j


@ui("rest-action")
@title("Rest action")
class RestActionForm:
    zip: str = "28001"
    street: str = ""
    city: str = ""

    @button()
    @rest_action(
        url="https://api.example.com/zip/${state.zip}",
        method="GET",
        headers=("Authorization: Bearer x",),
        result_path="address",
        success_message="Address found",
    )
    def lookup(self):
        pass


def test_rest_action_button_advertises_the_endpoint_descriptor_on_its_action():
    inc = handler().handle(RunActionRq(route="rest-action", consumed_route="rest-action"))
    j = render(inc)

    assert '"restAction": {' in j
    assert '"successMessage": "Address found"' in j
    assert '"resultPath": "address"' in j
    assert '"url": "https://api.example.com/zip/${state.zip}"' in j
    assert '"Authorization": "Bearer x"' in j


@ui("rest-data")
@title("Rest data")
@rest_data(
    url="https://api.example.com/me?token=${state.token}",
    headers=("Authorization: Bearer x",),
    result_path="profile",
)
class RestDataForm:
    name: str = ""
    email: str = ""


def test_rest_data_advertises_an_onload_action_carrying_the_endpoint_descriptor():
    inc = handler().handle(RunActionRq(route="rest-data", consumed_route="rest-data"))
    j = render(inc)

    assert '"id": "__restdata__"' in j
    assert '"restAction": {' in j
    assert '"resultPath": "profile"' in j
    assert '"url": "https://api.example.com/me?token=${state.token}"' in j
    # an OnLoad trigger fires it on entry
    assert '"type": "OnLoad", "actionId": "__restdata__"' in j


# Proxy mode: a RestOptions(proxy=True) field routes the fetch through the Mateu server (the
# __restfetch__ action) instead of fetching directly — the CORS/auth-hardening flag.
@ui("rest-proxy")
@title("Rest proxy")
class RestProxyForm:
    via_server: Annotated[
        str, RestOptions(url="https://api.example.com/x?t=${secret.TOKEN}", proxy=True)
    ] = ""
    direct: Annotated[str, RestOptions(url="https://public.example.com/x")] = ""


@ui("rest-direct")
@title("Rest direct")
class RestDirectForm:
    direct: Annotated[str, RestOptions(url="https://public.example.com/x")] = ""


def test_proxy_flag_travels_on_the_options_source_and_the_view_advertises_restfetch():
    j = render(handler().handle(RunActionRq(route="rest-proxy", consumed_route="rest-proxy")))

    # the ${secret.X} template rides on the wire, proxy=true on the proxied field...
    assert '"url": "https://api.example.com/x?t=${secret.TOKEN}"' in j
    assert '"proxy": true' in j
    assert '"proxy": false' in j  # ...and the plain field stays direct
    # a proxy source makes the view advertise the reserved __restfetch__ action
    assert '"id": "__restfetch__"' in j


def test_direct_only_view_does_not_advertise_restfetch():
    j = render(handler().handle(RunActionRq(route="rest-direct", consumed_route="rest-direct")))
    assert "__restfetch__" not in j


def test_lookup_search_filters_and_pages_the_suppliers_options():
    inc = handler().handle(
        RunActionRq(
            action_id="search-supplier",
            route="order",
            server_side_type=_name(OrderForm),
            initiator_component_id="comp-1",
            parameters={"searchText": "acme", "page": 0, "size": 10},
        )
    )
    assert len(inc.fragments) == 1
    assert inc.fragments[0].target_component_id == "comp-1"
    j = render(inc)
    assert '"totalElements": 2' in j
    assert "Acme Tools" in j and "Acme Paint" in j
    assert "Bolts Inc" not in j


def test_inline_editing_marks_data_columns_editable_and_advertises_update_row():
    _STOCK_STORE.clear()
    _STOCK_STORE["s1"] = _stock_item("s1", "Bolts", 12, True, StockStatus.OK)
    inc = handler().handle(RunActionRq(route="stock", consumed_route="stock"))
    j = render(inc)

    # Data columns edit in place with the widget matching their type…
    assert (
        '"id": "name", "label": "Name", "type": "GridColumn", "dataType": "string", "stereotype": "regular", '
        '"captionPath": null, "leadingPath": null, "editable": true, "editorType": "text"'
    ) in j
    assert '"editorType": "integer"' in j
    assert '"editorType": "boolean"' in j
    assert '"editorType": "select"' in j
    # …enum editors carry their constants as options…
    assert '"editorOptions": [{"value": "OK"' in j
    # …the technical id is not a column at all (the row opens by click: W-V-TABLE-ID)…
    assert '"id": "id", "label": "Id"' not in j
    # …and the crud advertises the update-row action.
    assert '"update-row"' in j


def test_list_toolbar_button_emits_toolbar_button_and_selection_flagged_action():
    inc = handler().handle(RunActionRq(route="stock", consumed_route="stock"))
    j = render(inc)

    # The bulk method rides on the listing toolbar (label from the decorator or humanized name)…
    assert '"label": "Deactivate", "actionId": "action-on-row-deactivate"' in j
    assert '"label": "Restock everything", "actionId": "action-on-row-restockAll"' in j
    # …and its action advertises the confirmation/selection flags the frontend enforces
    # (same field names as Java's ActionDto).
    assert (
        '{"id": "action-on-row-deactivate", "validationRequired": false, '
        '"confirmationRequired": false, "rowsSelectedRequired": true, "bubble": false, '
        '"fieldsToValidate": null, "shortcut": null, "timeoutMillis": 0, "idempotent": false, "restAction": null, "commands": null, "background": false, "sse": false, "confirmationTexts": null, "href": null, "js": null, "customEvent": null, "offline": null, "busyLabel": null}'
    ) in j
    assert (
        '{"id": "action-on-row-restockAll", "validationRequired": false, '
        '"confirmationRequired": true, "rowsSelectedRequired": false, "bubble": false, '
        '"fieldsToValidate": null, "shortcut": null, "timeoutMillis": 0, "idempotent": false, "restAction": null, "commands": null, "background": false, "sse": false, "confirmationTexts": null, "href": null, "js": null, "customEvent": null, "offline": null, "busyLabel": null}'
    ) in j
    # The BUTTON carries the selection guard too, so the renderer can disable it while nothing is
    # selected without looking the advertised action up by id (Java's ButtonDto.rowsSelectedRequired).
    assert re.search(r'"actionId": "action-on-row-deactivate"[^{}]*"rowsSelectedRequired": true', j)
    assert re.search(r'"actionId": "action-on-row-restockAll"[^{}]*"rowsSelectedRequired": false', j)


def test_list_toolbar_button_dispatch_receives_typed_selected_rows_and_researches():
    _STOCK_STORE.clear()
    _STOCK_STORE["s1"] = _stock_item("s1", "Bolts", 12, True, StockStatus.OK)
    _STOCK_STORE["s2"] = _stock_item("s2", "Nuts", 5, True, StockStatus.LOW)
    inc = handler().handle(
        RunActionRq(
            action_id="action-on-row-deactivate",
            server_side_type=_name(StockCrud),
            component_state={
                "crud_selected_items": [
                    {"id": "s1", "name": "Bolts", "units": 12, "active": True, "status": "OK"},
                ],
            },
        )
    )

    # The selected rows reached the method TYPED — only s1 was deactivated.
    assert _STOCK_STORE["s1"].active is False
    assert _STOCK_STORE["s2"].active is True
    # A None result re-runs the search so the listing reflects the changes.
    assert len(inc.fragments) == 1
    assert inc.fragments[0].component is None
    assert '"totalElements": 2' in render(inc)


def test_list_toolbar_button_answering_a_message_shows_it_and_researches():
    inc = handler().handle(
        RunActionRq(
            action_id="action-on-row-restockAll",
            server_side_type=_name(StockCrud),
        )
    )
    assert len(inc.messages) == 1
    assert inc.messages[0].text == "Restocked"
    # the rows changed all the same: the listing is searched again (it used to stay stale)
    assert '"totalElements":' in render(inc)


def test_update_row_rebuilds_the_entity_and_saves_it():
    _STOCK_STORE.clear()
    _STOCK_STORE["s1"] = _stock_item("s1", "Bolts", 12, True, StockStatus.OK)
    inc = handler().handle(
        RunActionRq(
            action_id="update-row",
            server_side_type=_name(StockCrud),
            parameters={"_editedRow": {"id": "s1", "name": "Bolts XL", "units": 20, "active": False, "status": "LOW"}},
        )
    )
    assert len(inc.messages) == 1
    assert inc.messages[0].variant == "success"
    saved = _STOCK_STORE["s1"]
    assert saved.name == "Bolts XL"
    assert saved.units == 20
    assert saved.active is False
    assert saved.status == StockStatus.LOW


def test_crud_view_prefilled_readonly():
    inc = handler().handle(RunActionRq(route="/things/1", server_side_type=_name(Things)))
    j = render(inc)
    assert '"cancel-view"' in j
    assert '"edit"' in j
    assert '"Alpha"' in j
    assert '"readOnly": true' in j


def test_crud_create_navigates_back_with_message():
    inc = handler().handle(
        RunActionRq(
            route="/things/new",
            action_id="create",
            server_side_type=_name(Things),
            component_state={"name": "Gamma"},
        )
    )
    # MarkAsClean first: leaving a saved form must not ask "unsaved changes?"
    assert [c.type for c in inc.commands] == ["MarkAsClean", "NavigateTo"]
    assert inc.commands[1].data == "/things"
    assert inc.messages[0].text == "Saved"
    # the create flow offers the next record: "Add another" rides the confirmation toast
    assert inc.messages[0].undo_label == "Add another"
    assert inc.messages[0].undo_action_id == "new"


def test_the_view_of_an_existing_record_offers_edit_but_not_add_another():
    j = render(handler().handle(RunActionRq(route="/things/1", action_id="", server_side_type=_name(Things))))
    assert '"edit"' in j
    assert "Add another" not in j


def test_crud_create_missing_required_is_error():
    inc = handler().handle(
        RunActionRq(route="/things/new", action_id="create", server_side_type=_name(Things), component_state={})
    )
    assert inc.commands == []
    assert inc.messages[0].variant == "error"
    assert "Name" in inc.messages[0].text


def test_translator_translates():
    j = render(handler(UpperTranslator()).handle(RunActionRq(route="")))
    assert "SIMPLE FORM" in j
    assert '"NAME"' in j


def test_page_decorations_subtitle_and_banner():
    j = render(handler().handle(RunActionRq(server_side_type=_name(Decorated))))
    assert '"subtitle": "a subtitle"' in j
    assert '"theme": "WARNING"' in j
    assert '"Careful"' in j
    assert "be careful" in j


def test_events_emit_and_subscription():
    j = render(handler().handle(RunActionRq(server_side_type=_name(Decorated))))
    assert '"emitsName": "ev-out"' in j
    assert '"OnCustomEvent"' in j
    assert '"ev-in"' in j
    assert '"act"' in j


@ui("plain-subscriber")
@title("Plain subscriber")
@subscribe_to("lab-ping", "on_ping")
class PlainSubscriber:
    heard: str | None = None

    def on_ping(self):
        self.heard = "pinged"
        return self


def test_a_subscription_naming_a_plain_method_is_advertised():
    # the web client only sends what the component advertises: unadvertised, the subscription
    # fired, bubbled out unclaimed and was lost (the actions walkthrough, 2026-10-12)
    j = json.loads(render(handler().handle(RunActionRq(server_side_type=_name(PlainSubscriber)))))
    component = j["fragments"][0]["component"]
    assert "onPing" in [a["id"] for a in component["actions"]]
    # …and the trigger names the same id, which the server runs
    assert any(t.get("actionId") == "onPing" for t in component["triggers"])
    ran = render(handler().handle(RunActionRq(server_side_type=_name(PlainSubscriber), action_id="onPing")))
    assert "pinged" in ran


def test_wizard_renders_and_completes():
    j1 = render(handler().handle(RunActionRq(server_side_type=_name(Wiz))))
    assert '"ProgressBar"' in j1
    assert '"next"' in j1
    finish = handler().handle(
        RunActionRq(action_id="next", server_side_type=_name(Wiz), component_state={"__step": 2})
    )
    assert finish.messages[0].text == "done"


def test_tail_features():
    j = render(handler().handle(RunActionRq(server_side_type=_name(Featured))))
    assert '"TabLayout"' in j
    assert '"Tab"' in j
    assert '"One"' in j and '"Two"' in j
    assert '"stereotype": "password"' in j
    assert '"stereotype": "textarea"' in j
    assert '"multiline": true' in j
    assert '"stereotype": "money"' in j
    assert '"stereotype": "plainText"' in j
    assert '"Tickets"' in j and '"42"' in j
    assert '"icon": "plus"' in j
    assert '"actionId": "add"' in j
    assert '"shortcut": "ctrl+s"' in j
    assert '"confirmOnNavigationIfDirty": true' in j
    assert "--mateu-compact:1" in j


def test_link_to_travels_verbatim_and_absent_links_are_null():
    j = render(handler().handle(RunActionRq(server_side_type=_name(LinkedForm))))
    # The marker's href/title travel as RAW ${...} templates (interpolated client-side);
    # unset marker members travel as "" — exactly like the Java @LinkTo defaults.
    assert (
        '"link": {"href": "/customers/${state.customerId}", "icon": "", "title": "", "target": ""}'
        in j
    )
    assert (
        '"link": {"href": "https://mateu.io", "icon": "vaadin:external-link", '
        '"title": "Abrir ${state.customerName}", "target": "_blank"}' in j
    )
    # Fields without LinkTo carry "link": null (Mateu's JSON keeps nulls, like the Java wire).
    assert '"link": null' in j


def test_link_supplier_wins_over_the_marker_and_none_falls_back_to_it():
    j = render(handler().handle(RunActionRq(server_side_type=_name(SuppliedLinkForm))))
    # The supplier's link (members it leaves unset serialize as null, like Java's builder).
    assert (
        '"link": {"href": "/orders/${state.orderId}", "icon": "vaadin:cart", '
        '"title": null, "target": null}' in j
    )
    # The supplier returned None for customer_id -> the LinkTo marker applies.
    assert (
        '"link": {"href": "/annotated/${state.customerId}", "icon": "", "title": "", "target": ""}'
        in j
    )


def test_fab_action_invoked():
    inc = handler().handle(RunActionRq(action_id="add", server_side_type=_name(Featured)))
    assert inc.messages[0].text == "Added"


def test_fab_action_is_advertised_so_the_browser_sends_it():
    # the web client only SENDS an advertised action: an unadvertised page FAB was a dead click
    inc = handler().handle(RunActionRq(server_side_type=_name(Featured)))
    actions = inc.fragments[0].component.actions
    assert "add" in [a.id for a in actions]


# ── Smart-search listing filters ─────────────────────────────────────────────


def test_crud_list_metadata_carries_the_smart_search_filters():
    j = render(handler().handle(RunActionRq(route="/bookings", server_side_type=_name(Bookings))))
    assert '"filters": [' in j
    # enum → multi-select with the members as options
    assert '"fieldId": "channel"' in j
    assert '"stereotype": "multiSelect"' in j
    assert '"value": "WEB"' in j
    # temporal → date range by default; RangeFilter numeric → number range
    assert '"stereotype": "dateRange"' in j
    assert '"stereotype": "numberRange"' in j


def search_bookings(state: dict):
    state.setdefault("searchText", "")
    return handler().handle(
        RunActionRq(action_id="search", server_side_type=_name(Bookings), component_state=state)
    )


def test_crud_search_applies_the_enum_multi_select_as_in():
    j = render(search_bookings({"channel": ["WEB", "PHONE"]}))
    assert "Smith" in j and "Jones" in j and "Brown" not in j
    # comma-joined after a URL restore behaves the same
    restored = render(search_bookings({"channel": "WEB,AGENCY"}))
    assert "Smith" in restored and "Brown" in restored and "Jones" not in restored


def test_crud_search_applies_date_and_number_ranges():
    j = render(search_bookings({"created_from": "2026-01-15", "created_to": "2026-02-20"}))
    assert "Jones" in j and "Smith" not in j and "Brown" not in j
    numeric = render(search_bookings({"total_from": "200"}))
    assert "Jones" in numeric and "Brown" in numeric and "Smith" not in numeric


def test_crud_search_applies_string_containment_and_bool_equality():
    j = render(search_bookings({"guest": "mi"}))
    assert "Smith" in j and "Jones" not in j
    paid = render(search_bookings({"paid": False}))
    assert "Jones" in paid and "Smith" not in paid and "Brown" not in paid


def test_crud_search_ignores_blank_bounds_and_empty_selections():
    j = render(search_bookings({"created_from": "", "channel": [], "guest": ""}))
    assert '"totalElements": 3' in j


# ── Listing aggregates + row grouping (mirrors Java's AggregatesSyncTest) ────────


def search_sales(state: dict):
    state.setdefault("searchText", "")
    return handler().handle(
        RunActionRq(action_id="search", server_side_type=_name(Sales), component_state=state)
    )


def test_crud_columns_carry_their_aggregate_and_the_crud_its_group_by_column():
    j = render(handler().handle(RunActionRq(route="/sales", server_side_type=_name(Sales))))
    assert '"groupBy": "region"' in j
    assert '"aggregate": "sum"' in j
    assert '"aggregate": "count"' in j
    # non-aggregated columns stay null
    assert '"aggregate": null' in j


def test_crud_search_totals_cover_the_whole_filtered_set_not_just_the_page():
    j = render(search_sales({"page": 0, "size": 2}))
    # page size 2 but totals cover all four rows; count skips Nones (row 4 has no invoice)
    assert '"totalElements": 4' in j
    assert '"aggregates": {"amount": 200.0, "invoice": 3}' in j


def test_crud_search_groups_carry_count_and_per_group_aggregates_and_rows_come_group_sorted():
    j = render(search_sales({"size": 10}))
    assert (
        '"groups": [{"value": "North", "count": 2, "aggregates": {"amount": 125.0, "invoice": 2}}, '
        '{"value": "South", "count": 2, "aggregates": {"amount": 75.0, "invoice": 1}}]'
    ) in j
    # the GroupBy() column is the implicit primary sort, so groups are contiguous:
    # North (rows 1, 3) travels before South (rows 2, 4)
    assert j.index('"id": "1"') < j.index('"id": "3"') < j.index('"id": "2"') < j.index('"id": "4"')


def test_crud_search_filtering_recomputes_the_summaries_over_the_filtered_set_only():
    j = render(search_sales({"product": "Widget"}))
    assert '"aggregates": {"amount": 150.0, "invoice": 2}' in j
    assert (
        '"groups": [{"value": "North", "count": 1, "aggregates": {"amount": 100.0, "invoice": 1}}, '
        '{"value": "South", "count": 1, "aggregates": {"amount": 50.0, "invoice": 1}}]'
    ) in j


def _name(cls) -> str:
    from mateu_ui.core import type_name

    return type_name(cls)


def test_crud_search_sorts_and_paginates():
    # sort by name descending → Beta before Alpha; page 0 size 1 → only the first row + real total
    inc = handler().handle(
        RunActionRq(
            action_id="search",
            server_side_type=_name(Things),
            component_state={
                "searchText": "",
                "sort": [{"field": "name", "direction": "descending"}],
                "page": 0,
                "size": 1,
            },
        )
    )
    page = inc.fragments[0].data["crud"]["page"]
    assert page["totalElements"] == 2  # total is the full dataset, not the page
    assert page["pageSize"] == 1 and page["pageNumber"] == 0
    assert len(page["content"]) == 1
    assert page["content"][0]["name"] == "Beta"  # descending

    # page 1 → the second row
    inc2 = handler().handle(
        RunActionRq(
            action_id="search",
            server_side_type=_name(Things),
            component_state={"searchText": "", "sort": [{"field": "name", "direction": "descending"}], "page": 1, "size": 1},
        )
    )
    page2 = inc2.fragments[0].data["crud"]["page"]
    assert page2["content"][0]["name"] == "Alpha"
    assert page2["pageNumber"] == 1


def test_action_returns_page_banner():
    inc = handler().handle(
        RunActionRq(action_id="warn", server_side_type=_name(SimpleForm), component_state={"name": "Ann"})
    )
    assert len(inc.banners) == 1
    b = inc.banners[0]
    assert b.theme == "WARNING" and b.title == "Heads up" and b.has_close_button is True


def test_action_returns_route_navigates():
    inc = handler().handle(
        RunActionRq(action_id="goHome", server_side_type=_name(SimpleForm), component_state={"name": "Ann"})
    )
    assert any(c.type == "NavigateTo" and c.data == "/things" for c in inc.commands)


# ── Menu rule leaf (a @menu_item returning Rule / list[Rule]) ───────────────────


@ui("/rulemenu/catalog")
class RuleMenuCatalog:
    pass


@app("Rule Menu App")
class RuleMenuApp:
    """A menu is made of two leaf primitives: routes and rules. A @menu_item that navigates is a
    route leaf; one returning Rule / list[Rule] is a rule leaf carrying its rules on the wire."""

    @menu_item("Catalog")
    def catalog(self) -> "RuleMenuCatalog":
        return RuleMenuCatalog()

    @menu_item("Refresh")
    def refresh(self) -> Rule:
        return Rule("true", "RunAction", action_id="refreshAll")

    @menu_item("Reset both")
    def reset_both(self) -> list[Rule]:
        return [Rule.hide("a", "true"), Rule.disable("b")]

    def refresh_all(self):  # the rule leaf's RunAction "refreshAll" (ids are camelCased)
        return Message("refreshed")


def _rule_menu() -> "list":
    reg = MateuRegistry(RuleMenuApp, RuleMenuCatalog)
    inc = SyncHandler(reg).handle(RunActionRq(route="", consumed_route="_empty"))
    return inc.fragments[0].component.metadata.menu


def test_a_menu_item_returning_a_rule_becomes_a_rule_leaf_carrying_its_rules():
    by_label = {m.label: m for m in _rule_menu()}

    refresh = by_label["Refresh"]
    assert refresh.route == ""              # a rule leaf does not navigate
    assert refresh.server_side_type == ""
    assert len(refresh.rules) == 1
    assert refresh.rules[0].action == "RunAction"
    assert refresh.rules[0].action_id == "refreshAll"


def test_a_rule_leafs_action_runs_on_the_app_whatever_screen_is_below():
    # the web shell dispatches a menu rule's RunAction on the app-level rail (the app class, no
    # route of its own), like a header action — the app's method must answer it
    reg = MateuRegistry(RuleMenuApp, RuleMenuCatalog)
    inc = SyncHandler(reg).handle(
        RunActionRq(route="_no_route", server_side_type=_name(RuleMenuApp), action_id="refreshAll")
    )
    assert [m.text for m in inc.messages] == ["refreshed"]


def test_a_menu_item_returning_a_list_of_rules_carries_all_of_them():
    by_label = {m.label: m for m in _rule_menu()}
    reset = by_label["Reset both"]
    assert reset.route == ""
    assert [r.field_name for r in reset.rules] == ["a", "b"]
    assert [r.field_attribute for r in reset.rules] == ["hidden", "disabled"]


def test_a_navigating_menu_item_stays_a_route_leaf_with_no_rules():
    by_label = {m.label: m for m in _rule_menu()}
    catalog = by_label["Catalog"]
    assert catalog.route == "/rulemenu/catalog"
    assert catalog.rules == []


# ── Route seeding on the response (appState / data / appData) ───────────────────


class SeededView:
    tab: str = ""


def _seeded_handler(tmp_path):
    # Author a routes.yaml that seeds every scope, pointing `viewModel` at SeededView by its real
    # module-qualified name (robust to how pytest imports this file).
    (tmp_path / "routes.yaml").write_text(
        "routes:\n"
        "  - route: seeded\n"
        f"    viewModel: {_name(SeededView)}\n"
        "    state:\n"
        "      tab: summary\n"
        "    appState:\n"
        "      theme: dark\n"
        "    data: seed-metrics\n"
        "    appData:\n"
        "      ref: seed-catalog\n"
    )
    h = SyncHandler(MateuRegistry(MODULE))
    from mateu_ui.core.route_registry import RouteRegistry as _RR

    h.routes = _RR(str(tmp_path))
    return h


def test_a_route_seeds_component_state_and_merges_app_state_under_the_client(tmp_path):
    h = _seeded_handler(tmp_path)
    inc = h.handle(RunActionRq(route="seeded", consumed_route="seeded", app_state={"user": "u1"}))
    # appState is merged UNDER the client's app state: the route's seed is a default, the client wins.
    assert inc.app_state == {"theme": "dark", "user": "u1"}
    # a client value for a seeded appState key overrides it
    inc2 = h.handle(RunActionRq(route="seeded", consumed_route="seeded", app_state={"theme": "light"}))
    assert inc2.app_state["theme"] == "light"


def test_a_route_state_seed_binds_onto_the_view(tmp_path):
    # `state` folds into the component state at the defaults level, so it binds onto the view's
    # field — SeededView.tab arrives as "summary" (the fold precedence itself is pinned at the
    # registry level in test_route_registry).
    h = _seeded_handler(tmp_path)
    inc = h.handle(RunActionRq(route="seeded", consumed_route="seeded"))
    frag = inc.fragments[0]
    # The field itself is present; its value rides in the component initialData / fragment state
    # (Java parity — reflected fields no longer carry a per-field initialValue).
    assert _find_form_field(frag.component, "tab") is not None
    assert frag.component.initial_data.get("tab") == "summary"
    assert frag.state.get("tab") == "summary"


def _find_form_field(component, field_id):
    """Walk the component tree for the FormField metadata with the given field id (descending into
    both `children` and the `metadata.content` slot Cards/Divs nest their content under)."""
    stack = [component]
    while stack:
        node = stack.pop()
        meta = getattr(node, "metadata", None)
        if meta is not None and getattr(meta, "type", None) == "FormField" and getattr(meta, "field_id", None) == field_id:
            return node
        stack.extend(getattr(node, "children", None) or [])
        content = getattr(meta, "content", None) if meta is not None else None
        if content is not None:
            stack.append(content)
    return None


def test_a_route_data_ref_advertises_the_restdata_action_and_onload_trigger(tmp_path):
    inc = _seeded_handler(tmp_path).handle(RunActionRq(route="seeded", consumed_route="seeded"))
    comp = inc.fragments[0].component
    restdata = next((a for a in comp.actions if a.id == "__restdata__"), None)
    assert restdata is not None
    assert restdata.rest_action.source.ref == "seed-metrics"
    assert any(
        (getattr(t, "type", None) == "OnLoad" and getattr(t, "action_id", None) == "__restdata__")
        for t in comp.triggers
    )


def test_a_route_app_data_ref_is_emitted_on_the_app_metadata(tmp_path):
    # `appData` names an app-scope source; the shell fetches it once. It rides on AppDto.appDataSource
    # (the shell may not consume it yet in this port, but the wire field must be present).
    (tmp_path / "routes.yaml").write_text(
        "routes:\n"
        "  - route: \"\"\n"
        f"    viewModel: {_name(RuleMenuApp)}\n"
        "    appData:\n"
        "      ref: shop-catalog\n"
    )
    h = SyncHandler(MateuRegistry(RuleMenuApp, RuleMenuCatalog))
    from mateu_ui.core.route_registry import RouteRegistry as _RR

    h.routes = _RR(str(tmp_path))
    inc = h.handle(RunActionRq(route="", consumed_route="_empty"))
    meta = inc.fragments[0].component.metadata
    assert meta.type == "App"
    assert meta.app_data_source is not None
    assert meta.app_data_source.ref == "shop-catalog"


def test_page_banners_replace_and_append():
    # Java's PageBanners: append accumulates across actions, replace (the default) swaps them —
    # the port had no way to say "append"
    from mateu_ui.uidl import BannerTheme, PageBanner, PageBanners

    added = handler().map_result(PageBanners.append(PageBanner(BannerTheme.SUCCESS, "Saved")), None)
    assert [b.title for b in added.banners] == ["Saved"] and added.append_banners is True
    replaced = handler().map_result(PageBanners.replace(PageBanner(title="Only")), None)
    assert [b.title for b in replaced.banners] == ["Only"] and replaced.append_banners is False
    mixed = handler().map_result([Message("ok"), PageBanners.append(PageBanner(title="More"))], None)
    assert mixed.append_banners is True and [b.title for b in mixed.banners] == ["More"]


def test_an_error_message_stays_until_dismissed():
    # owner, 2026-10-12: an error toast has duration 0 (sticky) in every backend — Java mapped any
    # error to 3000 ms; a Message an action returns with a duration is no exception
    from mateu_ui.uidl import MessageVariant

    inc = handler().map_result(Message("Boom", variant=MessageVariant.ERROR, duration=4000), None)
    assert inc.messages[0].duration == 0
    ok = handler().map_result(Message("Fine", duration=4000), None)
    assert ok.messages[0].duration == 4000


def test_a_record_page_is_titled_by_the_record_as_in_java():
    # Java's CrudFormComponentBuilder titles the view/edit/new page with the ENTITY (its @title, a
    # __str__ it declares, else its class name); the port used the crud's title ("Things").
    def titles(inc):
        page = inc.fragments[0].component
        window = next((c.data for c in inc.commands if c.type == "SetWindowTitle"), None)
        return page.children[0].metadata.title, window

    h = handler()
    assert titles(h.handle(RunActionRq(route="named-things/1/edit"))) == ("Thing Alpha", "Thing Alpha")
    assert titles(h.handle(RunActionRq(route="named-things/2")))[0] == "Thing Beta"
    # a record that does not name itself: its class name, not the crud's title
    assert titles(h.handle(RunActionRq(route="things/1/edit"))) == ("Thing", "Thing")
    # @title on the class wins over everything (Java's rule)
    from mateu_ui.core.titles import record_title

    assert record_title(Things, Things()) == "Things"
