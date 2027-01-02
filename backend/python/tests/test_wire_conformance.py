"""The Python half of the shared wire conformance corpus (see ``conformance/README.md``).

This is the point of the corpus: the expectation lives in a file **outside this port**, generated
from the Java reference. Python does not assert what Python does — it asserts that Python meets the
spec. When it does not, the gap is visible here rather than discovered by whoever happens to know
all three codebases.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

CORPUS = Path(__file__).resolve().parents[3] / "conformance" / "cases"

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core.errors import error_increment, new_correlation_id  # noqa: E402
from mateu_ui.core.rest_source_registry import RestSourceRegistry  # noqa: E402
from mateu_ui.uidl import Section, Timestamp, kpi, overline, subtitle, title, ui  # noqa: E402
from mateu_ui.uidl import ColorScheme, page_size  # noqa: E402
from mateu_ui.uidl import confirm_on_navigation_if_dirty  # noqa: E402
from mateu_ui.uidl import Bar  # noqa: E402
from typing import Annotated  # noqa: E402
from datetime import date, datetime, time  # noqa: E402
from enum import Enum  # noqa: E402
from mateu_ui.dtos import Option  # noqa: E402
from mateu_ui.uidl import AppActionsSupplier, AppHeaderAction, BulletedList, ComponentTreeSupplier, Lookup, LookupLabelSupplier, Multiline, OnRowSelected, Password, Required, Stereotype, TreeSelect, app_context, compact, menu_item, toc  # noqa: E402
from mateu_ui.uidl.components import ActionPanel, ActionPanelCategory, ActionPanelItem, Notice, StatusItem, StatusList  # noqa: E402
from mateu_ui.uidl import DetailForm, Details, Help, SliderMax, SliderMin, TriggerType, ToneSupplier, subscribe_to, toolbar, trigger  # noqa: E402
from mateu_ui.uidl import AutoEditableView, Message, auto_save, view_toolbar_button  # noqa: E402
from decimal import Decimal  # noqa: E402
from mateu_ui.uidl import AuditEntry, Auditable  # noqa: E402
from mateu_ui.dtos import MenuItem  # noqa: E402
from dataclasses import dataclass  # noqa: E402
from mateu_ui.dtos import UICommand  # noqa: E402
from mateu_ui.uidl import AllowCustomValue, BannerSupplier, NotCreatable, NotDeletable, PageBanner, action, split_crud  # noqa: E402
from mateu_ui.uidl import AppShell, AppSupplier, AppVariant, BackLink, BannerTheme, Dashboard, Disabled, Hidden, Message, Money, Panel, PlainText, SeparatorBefore, Tab, app, auto_layout, banner, fab, static_view, zones  # noqa: E402
from mateu_ui.uidl.components import MetricCard, MetricTrend, Text  # noqa: E402
from mateu_ui.uidl.components import Code as FluentCode, Component as fl_component  # noqa: E402
from mateu_ui.uidl.components import Button as FluentButton  # noqa: E402
from mateu_ui.uidl.more_components import MessageInput as FluentMessageInput, MessageList as FluentMessageList, MessageListItem as FluentMessageListItem  # noqa: E402
from mateu_ui.uidl.components import Kanban as FluentKanban, KanbanColumn as FluentKanbanColumn  # noqa: E402
from mateu_ui.uidl import components as fl  # noqa: E402
from mateu_ui.uidl import Text as TextField  # noqa: E402
from mateu_ui.uidl import Length, Max, Min, Pattern, ReadOnly  # noqa: E402
from mateu_ui.uidl import read_only as read_only_view  # noqa: E402
from mateu_ui.uidl import EyesOnly, ReadOnlyUnless, button, disabled_unless  # noqa: E402


class Colour(str, Enum):
    red = "red"
    green = "green"
    blue = "blue"


@ui("/conformance/simple-form")
@title("Simple form")
@subtitle("Every basic field kind")
class SimpleForm:
    name: Annotated[str, Section("Identity")] = "Ada"
    age: int = 36
    active: bool = True
    birth_date: date = date(1815, 12, 10)
    colour: Colour = Colour.green


# The inferred column count: seven visible fields lay out in two columns (≤ 6: one).
@ui("/conformance/form-columns")
@title("Form columns")
class FormColumnsForm:
    first_name: str = "Ada"
    last_name: str = "Lovelace"
    email: str = "ada@example.com"
    phone: str = "555-0100"
    city: str = "London"
    country: str = "UK"
    notes: str = "Analyst"


@ui("/conformance/page-header")
@title("Requisition 4471")
@subtitle("Pending approval")
@overline("Requisitions")
class PageHeader:
    amount: Annotated[str, kpi("Amount")] = "1,240 €"
    updated_at: Annotated[str, Timestamp("Last updated")] = "2026-07-20 12:00"
    notes: str = ""


@ui("/conformance/tabs")
@title("Tabs")
class Tabs:
    name: Annotated[str, Tab("General")] = "Ada"
    email: Annotated[str, Tab("General")] = "ada@example.com"
    role: Annotated[str, Tab("Details")] = "Analyst"
    city: Annotated[str, Tab("Details")] = "London"


@ui("/conformance/zones")
@title("Zoned form")
@zones(("left", "64%"), ("right", "36%"))
class ZonedForm:
    name: Annotated[str, Section("Main", zone="left")] = "Ada"
    notes: Annotated[str, Section("Side", zone="right")] = "Quiet"


@ui("/conformance/zones-band")
@title("Zoned form with bands")
@zones(("left", "62%"), ("right", ""))
class ZonedBandForm:
    name: Annotated[str, Section("Contact")] = "Ada"
    account: Annotated[str, Section("Account", zone="left")] = "ACC-1"
    customer: Annotated[str, Section("Customer", zone="right")] = "Lovelace"
    notes: Annotated[str, Section("Notes")] = "Quiet"


@ui("/conformance/money-field")
@title("Money field")
class MoneyField:
    price: Annotated[Decimal, Money()] = Decimal("1250.5")
    total: Annotated[Decimal, Money(), PlainText()] = Decimal("99.5")


@ui("/conformance/banner")
@title("Banner page")
class BannerPage:
    name: str = "Ada"

    @banner(BannerTheme.INFO, "Heads up")
    def info(self) -> str:
        return "Something to note"


@ui("/conformance/fab")
@title("Fab page")
class FabPage:
    name: str = "Ada"

    @fab("vaadin:plus", "Add")
    def add(self) -> Message:
        return Message("Added")


@ui("/conformance/separator-text")
@title("Guest file")
class SeparatorText:
    """Section decorations: property-list rows, a separator above a field, a sized text."""

    documento: Annotated[str, Section("Documento", property_list=True)] = "12345678X"
    nombre: str = "María"
    telefono: Annotated[str, Section("Contacto")] = "+34 600 000 000"
    email: Annotated[str, SeparatorBefore()] = "maria@example.com"
    titular: Annotated[str, TextField(size="xl")] = "Bienvenida"


@ui("/conformance/client-rules")
@title("Client rules")
class ClientRules:
    # Declared before the Hidden field on purpose: Java emits all disabled rules before the
    # hidden ones, the ports emit per field in declaration order — this order makes them agree.
    code: Annotated[str, Disabled()] = "X-1"
    special: bool = False
    nickname: Annotated[str, Hidden("!state.special")] = ""


@ui("/conformance/static-view")
@title("About")
@static_view
class StaticAbout:
    heading: str = "This page never changes"


class Size(Enum):
    SMALL = 1
    MEDIUM = 2
    LARGE = 3


@ui("/conformance/small-enum-radio")
@title("Small enum radio")
@auto_layout
class SmallEnumRadio:
    size: Size = Size.MEDIUM


@ui("/conformance/dashboard")
@title("Ops dashboard")
class DashboardPage(Dashboard):
    revenue: MetricCard = MetricCard(
        title="Revenue", value="1.2", unit="M€", trend=MetricTrend.up, trend_label="+8%"
    )
    occupancy: MetricCard = MetricCard(title="Occupancy", value="87%")
    overdue: MetricCard = MetricCard(
        title="Overdue", value="12", trend=MetricTrend.down, lower_is_better=True
    )
    notes: Annotated[Text, Panel("Notes", subtitle="Today")] = Text(text="All systems nominal")


from mateu_ui.uidl import CollectionDetail  # noqa: E402
from mateu_ui.uidl.components import ChipItem  # noqa: E402


@ui("/conformance/collection-detail")
@title("Hotels")
class HotelCollection(CollectionDetail):
    """The CollectionDetail archetype over a FLAT dataset (Java's HotelCollection)."""

    HOTELS = [("h1", "Mirador Palace", "Palma", 350), ("h2", "Mirador Plaza", "Madrid", 500), ("h3", "Mirador Playa", "Cancún", 420)]

    def rows(self, search):
        return self.HOTELS

    def id_of(self, row):
        return row[0]

    def title_of(self, row):
        return row[1]

    def caption_of(self, row):
        return row[2]

    def badges_of(self, row):
        return [ChipItem(label=f"{row[3]} rooms", color="normal")]

    def detail(self, row):
        return Text(text=row[1])


@ui("/conformance/collection-detail-tree")
@title("Catalogue")
class CatalogueTree(CollectionDetail):
    """The CollectionDetail archetype over a HIERARCHY (Java's CatalogueTree)."""

    CATALOGUE = [
        ("rooms", "Rooms", None, [
            ("double", "Double room", None, []),
            ("suites", "Suites", None, [("junior", "Junior suite", None, []), ("royal", "Royal suite", "Sea view", [])]),
        ]),
        ("spa", "Spa", None, [("massage", "Massage", None, [])]),
    ]

    def rows(self, search):
        return self.CATALOGUE

    def children_of(self, row):
        return row[3]

    def selectable(self, row):
        return not row[3]

    def id_of(self, row):
        return row[0]

    def title_of(self, row):
        return row[1]

    def caption_of(self, row):
        return row[2]

    def detail(self, row):
        return Text(text=row[1])


from mateu_ui.uidl import GlobalSearchSupplier, NotificationsSupplier  # noqa: E402


@ui("/conformance/app-extras")
@app("Extras app", command_center=True)
class ExtrasApp(NotificationsSupplier, GlobalSearchSupplier):
    """The app-level shell extras as flags: command center, notification bell, global search."""

    @menu_item("Home")
    def home(self):
        return None

    def notifications(self, request):
        return []

    def mark_notifications_read(self, ids, request):
        return None

    def global_search(self, search_text):
        return []


from mateu_ui.uidl import welcome_banner  # noqa: E402


@ui("/conformance/welcome-banner")
@title("Onboarding")
@welcome_banner(subtitle="Three steps and you are done")
class WelcomeBannerPage:
    """The welcome banner: a centered HeroSection whose title falls back to the page title."""

    name: str = ""


@ui("/conformance/card-menu")
@app("Card menu")
class CardMenuApp(AppSupplier):
    """A card menu authored in code: a group shown as CARDS, each entry a card with its
    description, its own entries the card's actions."""

    def get_app(self) -> AppShell:
        return AppShell(
            title="Card menu",
            variant=AppVariant.HAMBURGER_MENU,
            home_route="/plain",
            menu=[
                MenuItem(
                    label="Bookings", route="/b", server_side_type="", display="cards",
                    submenus=[
                        MenuItem(
                            label="Reservations", route="/b/r", server_side_type="",
                            description="Search and modify reservations",
                        )
                    ],
                ),
                MenuItem(label="Plain", route="/plain", server_side_type=""),
            ],
        )


@ui("/conformance/app-in-code")
@app("App in code")
class AppInCode(AppSupplier):
    """An app whose shell and its whole menu are composed IN CODE via AppSupplier."""

    def get_app(self) -> AppShell:
        return AppShell(
            title="App in code",
            variant=AppVariant.HAMBURGER_MENU,
            home_route="/a",
            menu=[
                MenuItem(label="A", route="/a", server_side_type=""),
                MenuItem(
                    label="G",
                    route="/g",
                    server_side_type="",
                    submenus=[MenuItem(label="X", route="/g/x", server_side_type="")],
                ),
            ],
        )


@ui("/conformance/validation")
@title("Validated form")
class ValidatedForm:
    """Bean-validation constraints: ``Required()`` sets the wire's required flag and, like
    ``Min``/``Max``, a component-level ``validations`` entry."""

    name: Annotated[str, Required()] = "Ada"
    email: Annotated[str, Required()] = "ada@example.com"
    age: Annotated[int, Min(18), Max(99)] = 36


@ui("/conformance/validation-text")
@title("Validated text")
class ValidatedTextForm:
    """Text constraints: ``Length`` (each declared bound its own entry, an open max printed as
    Java's Integer.MAX_VALUE) and ``Pattern`` (verbatim in a JS literal), default and custom messages,
    after the required check — and a ``Hidden(expr)`` field whose constraint is relaxed while hidden."""

    code: Annotated[str, Required(), Length(min=3, max=8), Pattern(r"^[A-Z]+$")] = "ABC"
    nickname: Annotated[str, Length(min=2)] = ""
    bio: Annotated[str, Length(max=140)] = ""
    tag: Annotated[str, Length(max=10, message="Too long")] = ""
    zip: Annotated[str, Pattern(r"^[0-9]{5}$", message="Five digits"), Hidden("state['code'] === ''")] = ""


@ui("/conformance/validation-locked")
@title("Locked fields")
class LockedFieldsForm:
    """Constraints on fields the user cannot type into: Java (the reference) still sends them for a
    ReadOnly() and a PlainText() field next to an editable one."""

    name: Annotated[str, Required()] = "Ada"
    code: Annotated[str, Required(), ReadOnly()] = "A-1"
    caption: Annotated[str, Length(min=3), PlainText()] = "Hello"


@ui("/conformance/validation-unless")
@title("Locked by permission")
class LockedByPermissionForm:
    """A field locked by permission (ReadOnlyUnless, anonymous caller) still sends its constraints,
    as Java's PageFormBuilder.rendersAsInput does."""

    name: Annotated[str, Required()] = "Ada"
    notes: Annotated[str, Required(), ReadOnlyUnless(roles=("manager",))] = "n/a"


@ui("/conformance/validation-read-only-view")
@title("Read-only view")
@read_only_view
class ReadOnlyValidatedView:
    """A class-level read-only view still sends its constraints (Java's ValidationMapper)."""

    name: Annotated[str, Required()] = "Ada"
    code: Annotated[str, Length(min=3)] = "ABC"


@ui("/conformance/stereotypes")
@title("Stereotypes")
class Stereotypes:
    """The stereotype vocabulary: slider/stars on ints, password/textarea on strings."""

    volume: Annotated[int, Stereotype("slider")] = 50
    rating: Annotated[int, Stereotype("stars")] = 4
    secret: Annotated[str, Password()] = "hunter2"
    notes: Annotated[str, Stereotype("textarea")] = "Some longer text"


@ui("/conformance/multiline-field")
@title("Multiline field")
class MultilineFieldForm:
    """Multiline() on an editable string: the multiline flag AND the textarea stereotype."""

    name: str = "Ada"
    notes: Annotated[str, Multiline()] = "line 1\nline 2"


@ui("/conformance/lookup")
@title("Lookup")
class LookupForm(LookupLabelSupplier):
    """A remote reference field: Lookup() renders a combobox whose options come from the field's
    search-<fieldId> action (stereotype combobox + remoteCoordinates on the wire); the pre-set
    value's display label rides in the fragment data as <fieldId>-label, resolved through the
    view's own LookupLabelSupplier."""

    supplier: Annotated[str, Lookup()] = "a2"

    def label(self, field_name: str, id) -> str | None:
        return "Acme" if id == "a2" else None


@ui("/conformance/tree-select")
@title("Tree select")
class TreeSelectForm:
    """A TreeSelect field: stereotype treeSelect, the leavesOnly flag, and nested options."""

    zone: Annotated[str, TreeSelect(leaves_only=True)] = ""

    def options(self, field_name):
        if field_name == "zone":
            return [
                Option(
                    value="es",
                    label="Spain",
                    children=[
                        Option(value="mca", label="Mallorca"),
                        Option(value="men", label="Menorca"),
                    ],
                ),
                Option(value="pt", label="Portugal"),
            ]
        return []


@ui("/conformance/notice")
@title("Notice")
class NoticePage(ComponentTreeSupplier):
    """The fluent Notice: a compact themed inline banner, composed as a component tree — the one
    shape all three servers share (the declarative @Notice String-field marker is Java-only)."""

    def style(self) -> str | None:
        # Mirrors the Java NoticePage, which overrides style() to null: no container envelope,
        # the case is about the Notice, not the default "max-width:900px;margin: auto;".
        return None

    def component(self):
        return Notice(
            text="2 complaints pending",
            theme="warning",
            action_label="Review",
            action_id="review",
            slim=True,
        )


@ui("/conformance/button-groups")
class ButtonGroupsPage(ComponentTreeSupplier):
    """Button groups (a split button and a dropdown), fluent, in a page toolbar and in content."""

    def style(self) -> str | None:
        return None

    def component(self):
        from mateu_ui.uidl import components as fl

        return fl.Form(
            title="Button groups",
            toolbar=(
                fl.Button.split(fl.Button(label="Publish", action_id="publish", button_style="primary"),
                                fl.Button(label="Schedule", action_id="schedule")),
                fl.Button.group("More", fl.Button(label="Print", action_id="print"),
                                fl.Button(label="Duplicate", action_id="duplicate")),
            ),
            content=(
                fl.Button.split(fl.Button(label="Save", action_id="save"),
                                fl.Button(label="Save as draft", action_id="saveDraft")),
                fl.Button.group("Export", fl.Button(label="CSV", action_id="exportCsv"),
                                fl.Button(label="PDF", action_id="exportPdf")),
            ),
        )


@ui("/conformance/action-tree")
class ActionTreePage(ComponentTreeSupplier):
    """Hierarchical actions (design/backoffice-components.md §B), fluent: nested groups, a
    section, a separator, enabled_when + disabled_reason, visible_when, confirm, and a split button
    whose secondary item carries a section. Its methods answer a message with their own name."""

    def style(self) -> str | None:
        return None

    def component(self):
        from mateu_ui.uidl import components as fl

        return fl.Form(
            title="Orders",
            toolbar=(
                fl.Button.group(
                    "Documents",
                    fl.Button(label="Invoice", action_id="invoice", enabled_when="state.status == 'OPEN'",
                              disabled_reason="Only open orders can be invoiced"),
                    fl.Button.group("Print", fl.Button(label="Labels", action_id="printLabels"),
                                    fl.Button(label="Delivery note", action_id="printNote")),
                    fl.ActionSection("Export", fl.Button(label="CSV", action_id="exportCsv"),
                                     fl.Button(label="PDF", action_id="exportPdf",
                                               confirm="Export ${state.code} as PDF?")),
                    fl.MenuSeparator(),
                    fl.Button(label="Archive", action_id="archive", visible_when="appState.role === 'admin'"),
                ),
                fl.Button(label="Delete", action_id="delete", enabled_when="selectionCount >= 1",
                          disabled_reason="Select at least one row", confirm="Delete ${selectionCount} rows?"),
            ),
            content=(
                fl.Button.split(fl.Button(label="Save", action_id="save"),
                                fl.ActionSection("Close", fl.Button(label="Save and close", action_id="saveAndClose"))),
            ),
        )

    def invoice(self):
        return Message(text="invoice")

    def print_labels(self):
        return Message(text="printLabels")

    def print_note(self):
        return Message(text="printNote")

    def export_csv(self):
        return Message(text="exportCsv")

    def export_pdf(self):
        return Message(text="exportPdf")

    def archive(self):
        return Message(text="archive")

    def delete(self):
        return Message(text="delete")

    def save(self):
        return Message(text="save")

    def save_and_close(self):
        return Message(text="saveAndClose")


@ui("/conformance/generic-components")
@title("Components")
class GenericComponentsPage(ComponentTreeSupplier):
    """The generic fluent building blocks ported from Java (M-A5), in one component tree."""

    def style(self) -> str | None:
        return None

    def component(self):
        from mateu_ui.uidl import components as fl

        return fl.VerticalLayout(content=(
            fl.Breadcrumbs(
                current_item_text="Order 42",
                breadcrumbs=(fl.Breadcrumb("Home", "/"), fl.Breadcrumb("Orders", "/orders")),
            ),
            fl.Icon(icon="vaadin:plus-circle"),
            fl.Notification(title="Saved", text="The order was saved"),
            fl.Element(
                name="order-chart", attributes={"id": "chart", "kind": "bar"},
                on={"click": "drill"}, content="loading",
            ),
            fl.Tooltip(text="Total including taxes", wrapped=fl.Text(text="1250 EUR")),
            fl.Details(summary=fl.Text(text="More"), content=fl.Text(text="Delivery notes"), opened=True),
            fl.SplitLayout(
                master=fl.Text(text="Master"), detail=fl.Text(text="Detail"),
                orientation=fl.Orientation.vertical, variant=fl.SplitLayoutVariant.small,
            ),
            fl.ConfirmDialog(
                header="Delete order?", content=fl.Text(text="This cannot be undone"), can_cancel=True,
                confirm_text="Delete", confirm_action_id="deleteOrder", cancel_action_id="keepOrder",
            ),
        ))


@ui("/conformance/auto-save")
@title("Settings")
@auto_save(debounce_millis=500, action="persist")
class AutoSaveForm:
    """A class-level auto_save: the AutoSave trigger names the action and the debounce, and the
    component advertises the "*" catch-all next to the action."""

    nickname: str = "ada"
    newsletter: bool | None = None

    def persist(self):
        return Message("Saved")


@ui("/conformance/calendar-views")
@title("Restrictions")
class CalendarViewsPage(ComponentTreeSupplier):
    """The calendar's year and rolling views (3.4): a calendar on the rolling view (seven days from
    a fixed anchor, a 14-day past window, its views and the drill-down action) and a bare one on
    the year view. Fixed dates: nothing depends on today."""

    def style(self) -> str | None:
        return None

    def component(self):
        from datetime import date as _date

        from mateu_ui.uidl import components as fl
        from mateu_ui.uidl.components import CalendarDay, CalendarView

        return fl.Form(
            title="Restrictions",
            content=(
                fl.Calendar(
                    month=_date(2027, 3, 10),
                    view=CalendarView.rolling,
                    views=(CalendarView.rolling, CalendarView.past, CalendarView.year,
                           CalendarView.month),
                    events=(
                        fl.CalendarEvent(id="min-stay", title="Min stay 2", date=_date(2027, 3, 12),
                                         action_id="openRestriction"),
                    ),
                    days=(CalendarDay(_date(2027, 3, 12), "Min 2", "warning"),),
                    day_action_id="openDay",
                    rolling_days=7,
                    past_days=14,
                    view_action_id="switchCalendarView",
                ),
                fl.Calendar(month=_date(2027, 1, 1), view=CalendarView.year),
            ),
        )


@ui("/conformance/more-components")
@title("More components")
class MoreComponentsPage(ComponentTreeSupplier):
    """The last wire component types that were Java-only, in one component tree."""

    def style(self) -> str | None:
        return None

    def component(self):
        from mateu_ui.uidl import PageResult
        from mateu_ui.uidl import components as fl

        def t(text):
            return fl.Text(text=text)

        return fl.VerticalLayout(content=(
            fl.BoardLayout(id="board", rows=(fl.BoardLayoutRow(content=(
                fl.BoardLayoutItem(content=t("Sales"), board_cols=2),
                fl.BoardLayoutItem(content=t("Stock"), board_cols=1),
            )),)),
            fl.CarouselLayout(
                id="carousel", content=(t("Slide 1"), t("Slide 2")), auto=True, duration=4000,
                dots=True, loop=True,
            ),
            fl.Container(content=t("Contained")),
            fl.FullWidth(content=t("Wide")),
            fl.Scroller(content=t("Scrolled"), style="height: 10rem"),
            fl.FormItem(id="item", content=(t("Field"),)),
            fl.FormSubSection(title="Address", content=(t("Street"),)),
            fl.MasterDetailLayout(
                id="md", master=t("Master"), detail=t("Detail"),
                orientation=fl.Orientation.horizontal, variant=None,
            ),
            fl.ContextMenu(
                menu=(fl.MenuEntry(label="Orders", path="/orders"),),
                wrapped=t("Right click me"), activate_on_left_click=True,
            ),
            fl.Directory(menu=(fl.MenuEntry(
                label="Sales", path="/sales",
                submenu=(fl.MenuEntry(label="Orders", path="/sales/orders"),),
            ),)),
            fl.MenuBar(options=(
                fl.MenuEntry(label="Home", path="/home"), fl.MenuEntry(label="Help", path="/help"),
            )),
            fl.Grid(
                id="grid",
                content=(
                    fl.GridColumn(id="name", label="Name", data_type="string"),
                    fl.GridGroupColumn(id="occupancy", label="Occupancy", columns=(
                        fl.GridColumn(id="adults", label="Adults", data_type="integer"),
                        fl.GridColumn(id="children", label="Children", data_type="integer"),
                    )),
                ),
                page=PageResult(content=[{"name": "Ada", "adults": 2, "children": 1}], total_elements=1),
                row_stripes=True,
                tree=True,
                expanded=True,
            ),
            fl.Chat(sse_url="/chat/sse"),
            fl.MessageList(id="messages", items=(fl.MessageListItem(text="Hello", user_name="Ada"),)),
            fl.MessageInput(id="input", action_id="send"),
            fl.NotFound(title="Not here", message="That page does not exist", back_route="/", back_label="Home"),
            fl.VirtualList(page=PageResult(content=[t("Row 1"), t("Row 2")], total_elements=2)),
            fl.CookieConsent(message="We use cookies", dismiss="OK", position=fl.CookieConsentPosition.Bottom),
            fl.FormEditor(value="{}"),
            fl.Workflow(value="<bpmn/>"),
        ))


@ui("/conformance/triggers")
@title("Triggers")
@trigger(TriggerType.on_load, "refresh", timeout_millis=5000, times=0, background=True)
@trigger(TriggerType.on_success, "reload", called_action="save")
@trigger(TriggerType.on_error, "notify_failure", called_action="save")
@trigger(TriggerType.on_value_change, "recalculate", property_name="quantity")
@subscribe_to("order-saved", "reload")
class TriggersForm:
    """Every trigger kind a view can declare (M-A5): a periodic on_load refresh, on_success /
    on_error of another action, on_value_change of one field, and a subscription on the bus."""

    quantity: int = 1

    def refresh(self):
        pass

    def reload(self):
        pass

    def save(self):
        pass

    def notify_failure(self):
        pass

    def recalculate(self):
        pass


@ui("/conformance/field-help")
@title("Field help")
class FieldHelpForm:
    """Field help text and slider bounds on a reflected form (M-A5): Help() travels as description."""

    email: Annotated[str, Help("We never share it")] = ""
    volume: Annotated[int, SliderMin(10), SliderMax(50)] = 20


@ui("/conformance/field-hints")
@title("Field hints")
class FieldHintsPage(ComponentTreeSupplier):
    """The input hints of a fluent FormField (M-A5)."""

    def style(self) -> str | None:
        return None

    def component(self):
        from mateu_ui.uidl import components as fl

        return fl.FormField(
            field_id="amount", label="Amount", data_type="number", placeholder="0.00",
            description="Including taxes", autofocus=True, step=0.5, slider_min=10, slider_max=50,
        )


@ui("/conformance/page-toolbar")
@title("Page toolbar")
class PageToolbarForm:
    """A page toolbar action (M-A5): @toolbar → the header toolbar."""

    name: str = "Ada"

    @toolbar("Publish now", button_style="primary")
    def publish(self):
        pass


@ui("/conformance/bulleted-list")
@title("Bulleted list")
class BulletedListPage:
    """A BulletedList() collection field renders as a plain read-only <ul> (stereotype bulletedList)."""

    preferences: Annotated[list[str], BulletedList()] = ["Extra pillow", "High floor", "Sea view"]


class Hotel(str, Enum):
    palma = "palma"
    madrid = "madrid"


@ui("/conformance/app-context")
@app("Context app")
class ContextApp:
    """An @app_context member of the app class becomes a header context selector
    (contextSelectors): fieldName from the method, label from the decorator, options from the
    Enum return annotation (value = member name, label = humanized). A reflected (@menu_item-method)
    app, mirroring Java's ContextApp whose `@Menu String home` leaf makes it an app: its menu leaf's
    path derives from the method name ("/home") and its home route is "_no_home_route"."""

    @app_context("Hotel")
    def hotel(self) -> Hotel:
        return Hotel.palma

    @menu_item("Home")
    def home(self):
        return None


@ui("/conformance/app-header-actions")
@app("Header actions")
class HeaderActionsApp(AppActionsSupplier):
    """App header actions: contextActions on the app metadata — a plain button and a dropdown
    (null action_id, children) whose children are the only dispatching leaves."""

    # No return annotation on purpose: the entry maps to route "/" with label "Home", mirroring
    # Java's `@Menu String home = "/"`.
    @menu_item("Home")
    def home(self):
        return None

    def app_actions(self) -> list[AppHeaderAction]:
        return [
            AppHeaderAction("sync", "Sync now", "vaadin:refresh"),
            AppHeaderAction.menu(
                "Export",
                "vaadin:download",
                [
                    AppHeaderAction("exportPdf", "As PDF"),
                    AppHeaderAction("exportExcel", "As Excel"),
                ],
            ),
        ]

    def sync(self) -> Message:
        return Message("Synced")


@ui("/conformance/toc")
@title("Long document")
@toc
class TocPage:
    """@toc forces the sticky sections index: the page carries toc=true."""

    summary: Annotated[str, Section("Overview")] = "All good"
    detail: Annotated[str, Section("Details")] = "Everything"
    phone: Annotated[str, Section("Contact")] = "+34 600 000 000"
    history: Annotated[str, Section("History")] = "Created 2026"
    notes: Annotated[str, Section("Notes")] = "None"


class GuestRow:
    name: str = ""
    age: int = 0


@ui("/conformance/grid-field")
@title("Guest grid")
class GridField:
    """A list of nested rows becomes a grid: columns from the row type, OnRowSelected the click."""

    guests: Annotated[list[GuestRow], OnRowSelected("onSel")] = None  # type: ignore[assignment]

    def __init__(self):
        a = GuestRow()
        a.name, a.age = "Alice", 34
        b = GuestRow()
        b.name, b.age = "Bob", 29
        self.guests = [a, b]

    def on_sel(self, row: GuestRow):
        pass


from mateu_ui.uidl import Label  # noqa: E402


class DenseOrderLine:
    sku: str = ""
    product: str = ""
    quantity: int = 0

    def __init__(self, sku="", product="", quantity=0):
        self.sku, self.product, self.quantity = sku, product, quantity


@ui("/conformance/dense-header-bulk-bar")
@title("Order A-1001")
class DenseHeaderOrder:
    """A master-detail record (design/backoffice-components.md §4): a DENSE read-only header over
    a read-only grid of lines whose @button(for_grid="lines") methods form its bulk bar."""

    number: Annotated[str, Section("Order", dense=True)] = "A-1001"
    customer: str = "Northwind"
    status: str = "OPEN"
    currency: str = "EUR"
    warehouse: str = "Madrid"
    sales_rep: Annotated[str, Label("Sales rep")] = "Ana"
    lines: Annotated[list[DenseOrderLine], Section("Lines"), ReadOnly()] = None  # type: ignore[assignment]

    def __init__(self):
        self.lines = [
            DenseOrderLine("L1", "Desk", 2),
            DenseOrderLine("L2", "Chair", 4),
            DenseOrderLine("L3", "Lamp", 1),
        ]

    @button(for_grid="lines", order=1, selection="many")
    def confirm_lines(self, picked: list[DenseOrderLine]):
        return Message.success("Confirmed " + ", ".join(line.sku for line in picked))

    @button(for_grid="lines", order=2, selection="many", confirm="Cancel ${selectionCount} lines?")
    def cancel_lines(self, picked: list[DenseOrderLine]):
        return Message.success(f"Cancelled {len(picked)} lines")

    @button(for_grid="lines", group="More", order=3, selection="one")
    def split_line(self, picked: list[DenseOrderLine]):
        return Message.success("Split " + picked[0].sku)

    @button(for_grid="lines", group="More", order=4)
    def duplicate_lines(self, picked: list[DenseOrderLine]):
        return Message.success(f"Duplicated {len(picked)} lines")


@ui("/conformance/action-panel-inline")
@title("Customer")
class LinkCloudPage(ComponentTreeSupplier):
    """The action panel drawn IN a record page: an inline link cloud (mirrors Java's LinkCloudPage)."""

    def component(self):
        return fluent.ActionPanel(
            id="related",
            label="Related",
            shortcut="ctrl+i",
            inline=True,
            columns=4,
            hide_unpopulated_toggle=True,
            categories=(
                fluent.ActionPanelCategory(
                    title="Activity",
                    actions=(
                        fluent.ActionPanelItem(label="Notes", action_id="notes", count=3),
                        fluent.ActionPanelItem(label="Changes", action_id="changes"),
                    ),
                ),
                fluent.ActionPanelCategory(
                    title="Billing",
                    actions=(
                        fluent.ActionPanelItem(label="Payments", action_id="payments", populated=True),
                        fluent.ActionPanelItem(
                            label="Refunds", action_id="open", parameters={"what": "refunds"}, disabled=True
                        ),
                    ),
                ),
            ),
        )


@ui("/conformance/status-list")
@title("Status list")
class StatusListPage(ComponentTreeSupplier):
    """The StatusList front-office component: labelled status rows — a chip row and an action row."""

    def component(self):
        return StatusList(
            id="statusList",
            items=(
                StatusItem(
                    id="ses",
                    icon="✓",
                    title="Traveller report",
                    description="Sent automatically on check-in",
                    status="Automatic",
                    status_color="success",
                ),
                StatusItem(
                    id="key",
                    icon="🔑",
                    title="Encode key card",
                    description="Digital key add-on",
                    action_label="Encode",
                    action_id="encodeKey",
                ),
            ),
        )


@ui("/conformance/compact")
@title("Compact page")
@compact
class CompactPage:
    name: str = "Ada"
    email: str = "ada@example.com"


@ui("/conformance/access-annotations")
@title("Access annotations")
class AccessAnnotations:
    name: str = "Ada"
    salary: Annotated[str, EyesOnly(roles=("hr",))] = "100k"
    notes: Annotated[str, ReadOnlyUnless(roles=("manager",))] = "n/a"

    @button()
    @disabled_unless(roles=("manager",))
    def approve(self):
        return None



# ── Listings and CRUDs ──────────────────────────────────────────────────────────────────────────

from mateu_ui.uidl import Aggregate, AggregateFunction, Crud, Filterable, GroupBy, Listing, Navigable, Searchable  # noqa: E402


class ProductStatus(Enum):
    Available = "Available"
    OutOfStock = "OutOfStock"
    Discontinued = "Discontinued"


@confirm_on_navigation_if_dirty
class Product:
    """The starters' Product: an id, a text, a number and an enum — and, like the starters', a
    ``__str__`` that names the record, so its record pages are titled after it in every port."""

    id: str = ""
    name: str = ""
    price: float = 0.0
    status: ProductStatus = ProductStatus.Available

    def __init__(self, id="", name="", price=0.0, status=ProductStatus.Available):
        self.id, self.name, self.price, self.status = id, name, price, status

    def __str__(self):
        return self.name if self.name and self.name.strip() else "New product"


PRODUCTS = [
    Product("P-001", "Espresso machine", 249.0, ProductStatus.Available),
    Product("P-002", "Coffee grinder", 89.5, ProductStatus.Available),
    Product("P-003", "Milk frother", 39.9, ProductStatus.OutOfStock),
]


@ui("/conformance/crud")
@title("Products")
class ProductsCrud(Crud[Product]):
    def fetch(self, search):
        return list(PRODUCTS)

    def get(self, id):
        return next((p for p in PRODUCTS if p.id == id), None)

    def save(self, entity):
        pass

    def delete(self, id):
        pass


@ui("/conformance/view-toolbar-button")
@title("Products")
class ProductsWithViewButton(ProductsCrud):
    """The `crud` products with a record-view toolbar method (Java's @ViewToolbarButton)."""

    @view_toolbar_button(confirmation_required=True)
    def discontinue(self, product: Product):
        return Message("Discontinued")


from mateu_ui.uidl import record_page  # noqa: E402


@ui("/conformance/crud-in-place")
@title("Products")
@record_page(edit_in_place=True)
class InPlaceProductsCrud(ProductsCrud):
    """The `crud` products whose record page IS its edit form (record-edit-in-place, A1)."""


from mateu_ui.uidl import action_options, list_toolbar_button  # noqa: E402


@ui("/conformance/bulk-actions")
@title("Products")
class BulkProductsCrud(ProductsCrud):
    """The `crud` products with two BULK listing buttons: one dressed by ``@toolbar`` and
    confirmed with the ``@action_options`` texts, one needing no selection — declared in the
    reverse of their ``order`` (Java's @ListToolbarButton + @Toolbar + @Action)."""

    @list_toolbar_button("Discontinue", confirmation_required=True)
    @toolbar(button_style="secondary", button_color="error", button_size="small", order=10)
    @action_options(
        confirmation_title="Discontinue products",
        confirmation_message="The selected products leave the catalogue.",
        confirmation_text="Discontinue them",
        confirmation_denial_text="Keep them",
    )
    def discontinue(self, selection: list[Product]):
        return Message(f"{len(selection)} discontinued")

    @list_toolbar_button("Refresh prices", rows_selected_required=False)
    @toolbar(order=1)
    def refresh_prices(self):
        return Message("Prices refreshed")


class Profile:
    name: Annotated[str, Required()] = "Ada"
    city: str = "London"


@ui("/conformance/editable-view")
@title("Profile")
class ProfileView(AutoEditableView[Profile]):
    """A read view with an Edit toolbar flipping to the editor (Java's AutoEditableView)."""

    def load(self) -> Profile:
        return Profile()

    def persist(self, entity: Profile) -> None:
        pass


from mateu_ui.uidl import PanelWidth, foldout_detail  # noqa: E402


@foldout_detail(overview=["Booking", "Amounts"], folded=["Tracking"])
class FoldoutBooking:
    """The record a foldout-detail view shows: empty fields and the sections they leave empty are
    left out (Java's @FoldoutDetail)."""

    locator: Annotated[str, Section("Booking")] = "QN29HB"
    hotel: str = "MRU01"
    partner: str = ""
    holder: Annotated[str, Section("Holder")] = "Giulia Keller"
    phone: str | None = None
    payment: Annotated[str, Section("Payments")] = " "
    total: Annotated[str, Section("Amounts")] = "306.00 EUR"
    arrival: Annotated[str, Section("Stay")] = "2026-12-01"
    departure: str = "2026-12-05"
    room: str = "101"
    board: str = "BB"
    rate: str = "FLEX"
    version: Annotated[str, Section("Tracking", panel_width=PanelWidth.WIDE)] = "2"


@ui("/conformance/foldout-detail")
@title("Booking")
class FoldoutDetailView(AutoEditableView[FoldoutBooking]):
    def load(self) -> FoldoutBooking:
        return FoldoutBooking()

    def persist(self, entity: FoldoutBooking) -> None:
        pass


class Book:
    id: str = ""
    title: str = ""
    pages: int = 0

    def __init__(self, id="", title="", pages=0):
        self.id, self.title, self.pages = id, title, pages


class BookFilters:
    title: str | None = None
    classic: bool = False


BOOKS = [Book("b1", "El Quijote", 863), Book("b2", "Rayuela", 600)]


@ui("/conformance/listing-filters")
@title("Books")
@page_size(50)
class FilteredBooks(Listing[Book], Searchable, Filterable[BookFilters]):
    def search(self, request, http=None):
        return list(BOOKS)


@ui("/conformance/bulk-actions-listing")
@title("Books")
class BulkBooks(Listing[Book]):
    """A read-only listing with the dressed and confirmed bulk button."""

    def search(self, request, http=None):
        return list(BOOKS)

    @list_toolbar_button("Withdraw", confirmation_required=True)
    @toolbar(button_style="secondary", button_color="error", button_size="small", order=10)
    @action_options(
        confirmation_title="Withdraw books",
        confirmation_message="The selected books leave the shelves.",
        confirmation_text="Withdraw them",
        confirmation_denial_text="Keep them",
    )
    def withdraw(self, selection: list[Book]):
        return Message(f"{len(selection)} withdrawn")


@ui("/conformance/bulk-actions-unlabeled")
@title("Books")
class UnlabeledBulkBooks(Listing[Book]):
    """A plain listing whose bulk method has no label: Java labels it with the bare method name."""

    def search(self, request, http=None):
        return list(BOOKS)

    @list_toolbar_button
    def mark_read(self, selection: list[Book]):
        return Message(f"{len(selection)} marked")


@ui("/conformance/bulk-bar-listing")
@title("Books")
class BulkBarBooks(Listing[Book]):
    """A listing that asks for a BULK BAR: its toolbar actions that need a selection are drawn
    above the rows while some are selected, not in the toolbar."""

    def search(self, request, http=None):
        return list(BOOKS)

    def bulk_bar(self) -> bool:
        return True

    @list_toolbar_button(selection="many")
    def archive(self, selection: list[Book]):
        return Message.success(f"{len(selection)} archived")


@ui("/conformance/listing-navigable")
@title("Books")
class NavigableBooks(Listing[Book], Navigable[Book, str]):
    def search(self, request, http=None):
        return list(BOOKS)

    def view(self, id, http=None):
        return BOOKS[0]


from mateu_ui.uidl import PageBanner  # noqa: E402
from mateu_ui.uidl.suppliers import BannerSupplier, SubtitleSupplier  # noqa: E402


@ui("/conformance/listing-navigable-header")
@title("Books")
class NavigableBooksWithHeader(NavigableBooks, SubtitleSupplier, BannerSupplier):
    def subtitle(self):
        return "Two on loan"

    def banners(self):
        return [PageBanner(BannerTheme.INFO, "Stocktaking", "On Friday")]


@ui("/conformance/focus-command")
@title("Till")
class FocusTill:
    product: str = "Coffee"
    amount: int = 1

    @action()
    def add_line(self):
        return [Message("Line added", MessageVariant.SUCCESS, duration=3000, position=None), UICommand.focus("amount")]


@ui("/conformance/allow-custom-value")
@title("Mail")
class Mail:
    subject: Annotated[str, Stereotype("combobox"), AllowCustomValue()] = "Hello"
    closed: Annotated[str, Stereotype("combobox")] = "Hello"


@dataclass
class Lodger:
    name: str = ""


@ui("/conformance/fixed-rows-field")
@title("Stay")
class FixedRows:
    guests: Annotated[list[Lodger], NotCreatable(), NotDeletable()] = [Lodger("Ann")]
    visitors: list[Lodger] = [Lodger("Bob")]


class OverdueStay(BannerSupplier):
    id: str = "1"
    guest: str = "Ann"

    def banners(self):
        return [PageBanner(BannerTheme.WARNING, "Overdue", "Since May")]

    @button()
    def pay(self):
        return Message(f"paid {self.guest}")

    @toolbar()
    def send(self):
        return Message(f"sent {self.guest}")

    def __str__(self):
        return f"Stay {self.id}"


@ui("/conformance/record-page-banner-buttons")
@title("Stays")
class OverdueStays(Listing[Book], Navigable[OverdueStay, str]):
    def search(self, request, http=None):
        return books()

    def view(self, id):
        return OverdueStay()


@ui("/conformance/split-listing")
@title("Books")
@split_crud
class SplitBooks(NavigableBooks):
    pass


class Sale:
    id: str = ""
    region: Annotated[str, GroupBy()] = ""
    amount: Annotated[float, Aggregate(AggregateFunction.sum)] = 0.0
    invoice: Annotated[str | None, Aggregate(AggregateFunction.count)] = None

    def __init__(self, id="", region="", amount=0.0, invoice=None):
        self.id, self.region, self.amount, self.invoice = id, region, amount, invoice


class Tone(Enum):
    calm = "calm"
    loud = "loud"


class Measurement:
    """One column per basic type: what each becomes on a listing."""

    label: str = ""
    count: int = 0
    amount: float = 0.0
    active: bool = False
    day: date | None = None
    at: datetime | None = None
    tone: Tone = Tone.calm


@ui("/conformance/listing-columns")
@title("Measurements")
class MeasurementsListing(Listing[Measurement]):
    def search(self, request, http=None):
        return []


@ui("/conformance/crud-grouped")
@title("Sales")
class SalesCrud(Crud[Sale]):
    def fetch(self, search):
        return [Sale("1", "North", 100.0, "F-1"), Sale("2", "South", 50.0, "F-2"), Sale("3", "North", 25.0, "F-3")]

    def get(self, id):
        return None

    def save(self, entity):
        pass

    def delete(self, id):
        pass

from mateu_ui.uidl import PeerNav, PeerNavigationSupplier  # noqa: E402


@ui("/conformance/peer-nav")
@title("Record 2")
class PeerNavPage(PeerNavigationSupplier):
    """The canonical header's previous/next record links (PageMetadata.peer_nav)."""

    name: str = "Two"

    def peers(self) -> PeerNav | None:
        return PeerNav("Record 1", "/records/1", "Record 3", "/records/3")


@ui("/conformance/app-no-home")
@app("No home app")
class NoHomeApp:
    """The content slot of an app that declares only menu items (request.json: the
    "_no_home_route" sentinel loaded against the app type)."""

    @menu_item("Orders")
    def orders(self):
        return None


from mateu_ui.uidl import RestOptions, Step, Wizard, wizard_completion_action  # noqa: E402


@ui("/conformance/wizard")
@title("Sign up")
class SignUpWizard(Wizard):
    """Two data steps and the read-only result screen; the case pins the first step."""

    email: Annotated[str, Step(1), Required()] = ""
    seats: Annotated[int, Step(2)] = 1
    reference: Annotated[str, Step(3)] = ""

    @wizard_completion_action("Sign up")
    def sign_up(self):
        return None

    def step_title(self, step: int) -> str | None:
        # Java names a step after its field (account / plan / done)
        return {1: "Account", 2: "Plan", 3: "Done"}.get(step)


from mateu_ui.uidl import wizard_layout  # noqa: E402


@ui("/conformance/wizard-accordion")
@title("Sign up")
@wizard_layout("accordion")
class AccordionSignUpWizard(SignUpWizard):
    """The sign-up wizard as an accordion (Java's @WizardLayout(ACCORDION)); pins step 2."""


@ui("/conformance/wizard-accumulative")
@title("Sign up")
@wizard_layout("accumulative")
class AccumulativeSignUpWizard(SignUpWizard):
    """The sign-up wizard laid out accumulative (Java's @WizardLayout(ACCUMULATIVE)); pins step 2
    with the "Previous answers" recap of the account step."""


from mateu_ui.uidl import MessageVariant  # noqa: E402


@ui("/conformance/listing-own-actions")
@title("Books")
class OwnActionBooks(NavigableBooks):
    on_loan: Annotated[int, kpi("On loan")] = 2

    @toolbar()
    def stocktake(self):
        return Message.success("Counted")


@ui("/conformance/wizard-completed")
@title("Sign up")
class CompletedSignUpWizard(SignUpWizard):
    """A completion that says two things: done all the same."""

    @wizard_completion_action("Sign up")
    def sign_up(self):
        return [Message.success("Welcome"), Message.warning("Confirm your email")]


@ui("/conformance/wizard-completion-error")
@title("Sign up")
class RefusedSignUpWizard(SignUpWizard):
    """The sign-up wizard whose completion answers an error Message: it stays on its step."""

    @wizard_completion_action("Sign up")
    def sign_up(self):
        return Message.error("No seats left on that plan.")


@ui("/conformance/rest-source")
@title("Shipping")
class RestSourceForm:
    """Options from a REST endpoint: inline request, and a catalogue source named by ref."""

    country: Annotated[str | None, RestOptions(
        url="https://api.example.com/countries?q=${state.country}", items_path="items",
        value_path="code", label_path="name")] = None
    currency: Annotated[str | None, RestOptions(source="currencies")] = None


# ── Second requests: what an ACTION answers, not what a first load draws ──────────────────────

from mateu_ui.uidl import MessageVariant, action  # noqa: E402
from mateu_ui.uidl.components import Dialog, Drawer, DrawerPosition  # noqa: E402


@ui("/conformance/action-effects")
@title("Action effects")
class ActionEffectsPage:
    """Two messages (a success toast with an explicit duration, an error — sticky, duration 0)
    and a navigation command."""

    name: str = "Ada"

    @action
    def confirm(self):
        return [
            Message("Saved", MessageVariant.SUCCESS, title="Done", duration=4000),
            Message("Could not notify the warehouse", MessageVariant.ERROR, title="Warehouse", duration=4000),
            "/conformance/simple-form",
        ]


from mateu_ui.uidl import FieldAction, FieldActionEvent  # noqa: E402


@ui("/conformance/field-actions")
@title("Field actions")
class FieldActionsForm:
    """A field's own buttons (FieldAction()): drawn with the field, advertised by the view, and
    run with the event the request describes."""

    description: Annotated[
        str, FieldAction("review", label="Review", icon="vaadin:eye"), FieldAction("clean_up")
    ] = "Draft"
    note: str = ""

    def review(self, event: FieldActionEvent):
        return Message(
            f"{event.field_id} | {event.value} | {event.language} | {event.origin.trigger}",
            title="Review",
            duration=4000,
        )

    def clean_up(self):
        self.description = ""


from mateu_ui.uidl import Multilingual  # noqa: E402


@ui("/conformance/multilingual-field")
@title("Multilingual field")
class MultilingualFieldForm:
    """A multilingual field (Multilingual()): its languages (the main one first), how it is drawn
    and a required MAIN language; no translator registered, so no translate action."""

    description: Annotated[
        dict[str, str], Multilingual(languages=("es", "en", "de"), multiline=True), Required()
    ] = None
    slogan: Annotated[
        dict[str, str], Multilingual(languages=("en", "fr"), translatable=False, auto_translate=True)
    ] = None

    def __init__(self):
        self.description = {"es": "Mesa"}
        self.slogan = {}


@ui("/conformance/drawer")
@title("Drawer")
class DrawerPage:
    """An action that opens a drawer: an ADD fragment carrying the Drawer and its content."""

    name: str = "Ada"

    @action
    def open_details(self):
        return Drawer(
            header_title="Details", subtitle="Read only",
            content=Text("Nothing to edit here"), position=DrawerPosition.end,
        )


@ui("/conformance/action-panel-overlay")
@title("Order")
class ActionPanelOverlayPage:
    """An action answered with an ActionPanel (a record's "Actions…"): an ADD fragment carrying the
    panel with ``overlay`` set."""

    code: str = "O-1001"

    @action
    def actions(self):
        return ActionPanel(
            label="Order O-1001",
            hide_unpopulated_toggle=True,
            categories=(
                ActionPanelCategory(
                    title="View",
                    actions=(
                        ActionPanelItem(label="Notes", action_id="notes", count=3),
                        ActionPanelItem(label="Payments", action_id="payments"),
                    ),
                ),
                ActionPanelCategory(
                    title="Go to",
                    actions=(ActionPanelItem(label="Customer", action_id="customer"),),
                ),
            ),
        )


@ui("/conformance/dialog-placement")
@title("Dialog placement")
class DialogPlacementPage:
    """An action opening a modeless dialog placed at top/left, draggable and resizable."""

    name: str = "Ada"

    @action
    def open_notes(self):
        return Dialog(
            header_title="Notes", content=Text("Free text"), top="4rem", left="2rem",
            draggable=True, resizable=True, width="30rem", height="20rem", modeless=True,
            close_button_on_header=True,
        )


from mateu_ui.uidl import Crud, HiddenInCreate, HiddenInEditor, HiddenInList, HiddenInView, MainFilter, action_options  # noqa: E402


@ui("/conformance/action-extras")
@title("Action extras")
class ActionExtrasPage:
    """The rest of Java's @Action: a streamed background action, a confirmation with its texts, a
    link, a client script and a custom event."""

    name: str = "Ada"

    # ONE action carrying every knob (Java's @Action order is the JVM's, unspecified)
    @action
    @action_options(
        sse=True, background=True,
        confirmation_required=True, confirmation_title="Delete?",
        confirmation_message="It cannot be undone", confirmation_text="Delete",
        confirmation_denial_text="Keep",
        href="https://mateu.io", js="console.log('hi')", custom_event="order-picked",
        busy_label="Working…",
    )
    def act(self):
        return Message("Done")


@ui("/conformance/app-branding")
@app("Branded app", layout="SPLIT", accent_color="#00796b", ask_label="Ask Mateu", ask_icon="vaadin:question",
     default_color_scheme=ColorScheme.DARK)
class BrandedApp:
    """An app shell's presentation knobs: a split content area, an accent, the Ask button's brand."""

    @menu_item("Home")
    def home(self):
        return None


from mateu_ui.uidl import (  # noqa: E402
    AppAiChat, AppContextSelector, AppShortcutEntry, HeaderValue, Widget, WidgetSupplier,
    css_classes, drawer_closed, favicon, logo, style,
)


@ui("/conformance/app-in-code-full")
@app("Full app in code")
class AppInCodeFull(AppSupplier):
    """A code shell carrying every member a code shell can express."""

    def get_app(self) -> AppShell:
        return AppShell(
            title="Full app in code", subtitle="Every member", home_route="/a",
            home_base_url="https://orders.example.com", home_server_side_type="com.example.OrdersHome",
            home_uri_prefix="/orders", home_consumed_route="/orders", variant=AppVariant.MENU_ON_LEFT,
            layout="SPLIT", favicon="/favicon.png", logo="/logo.png", drawer_closed=True,
            style="background: white", css_classes="branded", accent_color="#00796b",
            theme_toggle=True, command_center=True, access_keys=True, mobile_qr=True, live_updates=True,
            idle_timeout_minutes=15, idle_warning_seconds=30, idle_sign_out_url="/bye",
            shortcuts=[AppShortcutEntry(key="f9", route="/a", label="Go to A")],
            header_values=[HeaderValue("businessDate", "Business date", "2026-12-06")],
            context_selectors=[AppContextSelector(
                "hotel", "Hotel", [Option(value="h1", label="Hotel One"), Option(value="h2", label="Hotel Two")]
            )],
            header_actions=[AppHeaderAction(action_id="refresh", label="Refresh", icon="vaadin:refresh")],
            ai=AppAiChat(sse="/ai/sse", follow_label="Follow", following_label="Following"),
            widgets=[Text(text="Hello widget")],
            menu=[
                MenuItem(label="A", route="/a", server_side_type=""),
                MenuItem(label="B", route="/b", server_side_type=""),
            ],
        )


@ui("/conformance/app-widgets")
@app("Widgets app")
@logo("/logo.png")
@favicon("/favicon.png")
@drawer_closed
@style("background: white")
@css_classes("branded")
class WidgetsApp:
    """Header widgets as Widget() fields + the shell's presentation on the class."""

    greeting: Annotated[Text, Widget()] = Text(text="Hello widget")

    @menu_item("Home")
    def home(self):
        return None


@ui("/conformance/app-widget-supplier")
@app("Supplied widgets app")
class WidgetSupplierApp(WidgetSupplier):
    """Header widgets computed per request."""

    def widgets(self) -> list:
        return [Text(text="First widget"), Text(text="Second widget")]

    @menu_item("Home")
    def home(self):
        return None


@ui("/conformance/page-favicon")
@title("Page with its own icon")
@favicon("/page-icon.png")
class PageFavicon:
    """A page that names the browser tab's icon."""

    name: str = "Ada"


@ui("/conformance/app-back-link")
@app("Record", back_link=BackLink.PARENT)
class BackLinkApp:
    """A record master's way back up: one "← Records" link to the screen above the app instead of
    the breadcrumb trail."""

    @menu_item("Overview")
    def overview(self):
        return None


@ui("/conformance")
@title("Records")
class BackLinkParent:
    """The screen above the back-link app: its title labels the link."""

    name: str | None = None


@ui("/conformance/section-options")
@title("Section options")
class SectionOptionsForm:
    """The first section pinned while the page scrolls, the second forced to one column with a
    style on its content."""

    lead: Annotated[str | None, Section("Guests", sticky=True)] = None
    second: str | None = None
    third: str | None = None
    fourth: str | None = None
    first: Annotated[str | None, Section("Notes", columns=1, style="gap: 0;")] = None
    other: str | None = None
    more: str | None = None
    last: str | None = None


class Employee:
    id: str = ""
    name: Annotated[str, MainFilter()] = ""
    notes: Annotated[str, HiddenInList()] = ""
    salary_band: Annotated[str, HiddenInView()] = ""
    created_by: Annotated[str, HiddenInEditor()] = ""
    code: Annotated[str, HiddenInCreate()] = ""

    def __init__(self, id="", name="", notes="", salary_band="", created_by="", code=""):
        self.id, self.name, self.notes = id, name, notes
        self.salary_band, self.created_by, self.code = salary_band, created_by, code

    def __str__(self):
        return self.name if self.name and self.name.strip() else "New employee"


EMPLOYEES = [
    Employee("E-1", "Ada", "Likes tea", "B2", "admin", "ADA"),
    Employee("E-2", "Grace", "Navy", "B3", "admin", "GRC"),
]


@ui("/conformance/crud-hidden-in")
@title("Employees")
class EmployeesCrud(Crud[Employee]):
    """A crud whose entity hides fields per surface and names its main filter."""

    def fetch(self, search):
        return list(EMPLOYEES)

    def get(self, id):
        return next((e for e in EMPLOYEES if e.id == id), None)

    def save(self, entity):
        pass

    def delete(self, id):
        pass


@ui("/conformance/rejected-save")
@title("Rejected save")
class RejectedSaveForm:
    """A save the server refuses: validation_required button, required field left empty."""

    name: Annotated[str | None, Required()] = None

    @button
    def save(self):
        return Message("Saved")


@ui("/conformance/error-boundary")
@title("Error boundary")
class FailingActionPage:
    """An action that fails unexpectedly: the error boundary's generic answer, never the exception."""

    name: str = "Ada"

    @action
    def explode(self):
        raise RuntimeError("database is down at db-01")


@ui("/conformance/chart")
@title("Chart")
class ChartPage:
    """A chart that answers: its action is told the point that was pressed."""

    by_age: fl_component = fl.Chart(
        chart_type="bar",
        chart_data=fl.ChartData(
            labels=("Not due", "Late"),
            datasets=(fl.ChartDataset(label="Owed", data=(1400.0, 300.5)),),
        ),
        action_id="open",
    )

    @action
    def open(self):
        return Message.success("ok")


@ui("/conformance/field-errors")
@title("Field errors")
class FieldErrorsPage:
    """A rule only the server knows: the message names the fields that are wrong."""

    email: str = "ada@example.com"
    code: str = "X1"

    @action
    def create(self):
        return Message.invalid("email", "That email is already used").with_field_error("code", "Unknown code")


from mateu_ui.uidl import HeroSearchListing  # noqa: E402


class Seat:
    id: str = ""
    name: str = ""
    code: Annotated[int | None, HiddenInCreate(), Min(100), Max(999)] = None
    quota: Annotated[int | None, HiddenInEditor(), Min(1), Max(9)] = None

    def __init__(self, id="", name="", code=None, quota=None):
        self.id, self.name, self.code, self.quota = id, name, code, quota

    def __str__(self):
        return self.name if self.name and self.name.strip() else "New seat"


SEATS = [Seat("S-1", "Front", 101, 2)]


@ui("/conformance/crud-hidden-constraints")
@title("Seats")
class SeatsCrud(Crud[Seat]):
    """A crud whose hidden-in fields carry constraints: a form that does not render a field sends
    no validation for it, and the server does not check it there."""

    def fetch(self, search):
        return list(SEATS)

    def get(self, id):
        return next((e for e in SEATS if e.id == id), None)

    def save(self, entity):
        pass

    def delete(self, id):
        pass


@ui("/conformance/hero-search-filters")
@title("Books")
class HeroBooks(HeroSearchListing[BookFilters, Book]):
    """A hero search page over a declarative listing with its own filters type."""

    def hero_title(self):
        return "Find a book"

    def hero_subtitle(self):
        return "Search the catalogue"

    def search(self, request, http=None):
        return list(BOOKS)


from mateu_ui.uidl import Inline, shortcut, toolbar  # noqa: E402


class SupplierInfo:
    """A nested data object: inlined into its section (its toolbar on the title row, its button
    below the content, both dispatched as ``nested-form-action-supplier-<method>``)."""

    name: str = "Acme"
    email: str = "sales@acme.test"

    @toolbar
    @action
    @shortcut("ctrl+alt+v")
    def verify(self):
        return Message.success(f"Verified {self.name}")

    @button
    def contact(self):
        return Message.success(f"Contacting {self.email}")


class DeliveryInfo:
    """A nested data object WITHOUT Inline(): a sub-form in an outlined card."""

    city: str = "Palma"
    days: int = 3


class StockAddress:
    """The town: a lookup two forms down."""

    street: str = "Main st"
    town: Annotated[str, Lookup()] = "PMI"


class StockSupplier:
    """A nested data object with a lookup and another object with one."""

    name: str = "Acme"
    city: Annotated[str, Lookup()] = "PMI"
    address: StockAddress = None  # type: ignore[assignment]

    def __init__(self):
        self.address = StockAddress()


@ui("/conformance/nested-lookup")
@title("Nested lookup")
class NestedLookupForm:
    """Lookups in nested forms (nested-lookup): the page declares the search of each under
    its whole id (``search-supplier-address-town``)."""

    reference: str = "ST-1"
    supplier: StockSupplier = None  # type: ignore[assignment]

    def __init__(self):
        self.supplier = StockSupplier()


@ui("/conformance/inline-form")
@title("Inline form")
class InlineForm:
    """Inline() nested object + a plain nested object (Java's @Inline / nested sub-form)."""

    reference: Annotated[str, Section("Order")] = "PO-1"
    supplier: Annotated[SupplierInfo, Section("Supplier"), Inline()] = None  # type: ignore[assignment]
    delivery: Annotated[DeliveryInfo, Section("Delivery")] = None  # type: ignore[assignment]

    def __init__(self):
        self.supplier = SupplierInfo()
        self.delivery = DeliveryInfo()


class ContactInfo:
    """An Inline() nested object whose fields carry client-rule markers."""

    phone: Annotated[str, Hidden("state.reference == 'internal'")] = "600 000 000"
    email: Annotated[str, Disabled()] = "buyer@acme.test"


@ui("/conformance/inline-form-rules")
@title("Inline form rules")
class InlineFormRules:
    """Client rules are the view's own fields' only (Java's RuleMapper): the nested object's get
    none."""

    reference: Annotated[str, Disabled()] = "PO-1"
    contact: Annotated[ContactInfo, Inline()] = None  # type: ignore[assignment]

    def __init__(self):
        self.contact = ContactInfo()


class PurchaseOrder:
    """A crud entity holding a plain nested data object (a ``SupplierInfo``, no Inline()): its
    record form draws it as a sub-form and ADVERTISES its ``nested-form-action-supplier-<method>``
    actions, which run on the nested object hydrated from the flattened state (Java's)."""

    id: str = ""
    reference: str = ""
    supplier: SupplierInfo = None  # type: ignore[assignment]

    def __init__(self, id="", reference=""):
        self.id, self.reference = id, reference
        self.supplier = SupplierInfo()

    def __str__(self):
        return self.reference


PURCHASE_ORDERS = [PurchaseOrder("PO-1", "Q3 restock")]


@ui("/conformance/crud-nested")
@title("Purchase orders")
class PurchaseOrdersCrud(Crud[PurchaseOrder]):
    def fetch(self, search):
        return list(PURCHASE_ORDERS)

    def get(self, id):
        return next((e for e in PURCHASE_ORDERS if e.id == id), None)

    def save(self, entity):
        pass

    def delete(self, id):
        pass


MODULE = sys.modules[__name__]

#: Values that legitimately differ between servers or between runs. Dropped on both sides rather
#: than argued about — a corpus that reports noise gets ignored. ``homeServerSideType`` is
#: ``serverSideType``'s twin on the app metadata: a server's own type name for the home class
#: (``io.mateu…WireConformanceTest$AppInCode`` vs ``test_wire_conformance.AppInCode``) — the Java
#: normaliser drops it too.
VOLATILE = {
    "id",
    "structureHash",
    "generatedAt",
    "serverSideType",
    "homeServerSideType",
    # NOT targetComponentId: the request's initiator echoed, the same in every server (dropping it
    # hid the ports' "ux_main" page-load target, which the Redwood renderer painted nowhere)
}

#: Members whose zero value is NOT their absent value: a renderer reads an absent one as a non-zero
#: default, so ``false``/``0`` must be sent explicitly and is kept here (``duration`` 0 = a sticky
#: toast; the booleans default to TRUE when absent; ``debounceMillis`` 0 = no debounce). Identical
#: in the three runners (Java's ``MEANINGFUL_ZERO``) and listed in reference/wire-specification.md.
MEANINGFUL_ZERO = {
    "duration",
    "visible",
    "opened",
    "open",
    "searchable",
    "centered",
    "asideSticky",
    "debounceMillis",
}


def _is_zero(value) -> bool:
    return isinstance(value, (bool, int, float)) and not value


#: The error boundary's per-request reference id: a log key, different on every run and in every
#: server, so it is masked — the text around it is not (Java's ``REFERENCE``).
REFERENCE = re.compile(r"Reference: [A-Za-z0-9-]+")


def _is_default(value) -> bool:
    """Whether a value carries no information.

    Servers legitimately differ on whether they SEND a member at its default or omit it — Java emits
    ``false``/``0``/``""``, the ports omit them — and a renderer cannot tell the two apart. Comparing
    them would make the corpus report dozens of differences that mean nothing.
    """
    return value is None or value == [] or value == {} or value is False or value == 0 or value == ""


#: A page's seal of what it fixes for a list it embeds (``_seal``): signed with a per-run secret and
#: an expiry, so its value is masked on every side — that it is there, and where, is pinned.
SEAL = re.compile(r"_seal=[^&\"]+")
SEAL_PLACEHOLDER = "<seal>"


def with_seal(handler, view_cls, req: dict) -> dict:
    """A request naming ``<seal>`` gets a real one: what the island's page would have sealed — the
    ``_subresource/<Host>/<field>`` it names, with the state's values of the names its ``_scope`` lists."""
    route = req.get("route", "") or ""
    if SEAL_PLACEHOLDER not in route:
        return req
    from urllib.parse import parse_qs

    from mateu_ui.core import scope_seals

    path, _, query = route.partition("?")
    parts = path.strip("/").split("/")
    names = [n for n in (parse_qs(query).get("_scope") or [""])[0].split(",") if n]
    state = req.get("componentState", {}) or {}
    seal = scope_seals.issue(handler.mapper, view_cls, f"{parts[1]}.{parts[2]}", {n: state.get(n) for n in names})
    return {**req, "route": route.replace(SEAL_PLACEHOLDER, seal)}


def normalise(node, in_actions: bool = False):
    """Mirrors the Java normaliser: drop volatile and empty members, sort keys. An ACTION's id is
    not volatile: it is the name the client sends, so a missing or renamed action is a contract
    break (the corpus used to drop it with every generated id, which is how the ports' CRUD forms
    shipped with dead Save/Edit buttons unnoticed)."""
    if isinstance(node, dict):
        out = {}
        for key in sorted(node):
            if key in VOLATILE and not (key == "id" and in_actions):
                continue
            if key == "_pageSeal":
                continue  # a token of this server's own: its tests say when a page carries one
            if key == "_seal" and isinstance(node[key], str):
                out[key] = SEAL_PLACEHOLDER
                continue
            value = normalise(node[key], key == "actions")
            if _is_default(value) and not (key in MEANINGFUL_ZERO and _is_zero(value)):
                continue  # absent and default mean the same thing to a renderer
            out[key] = value
        return out
    if isinstance(node, list):
        return [normalise(v, in_actions) for v in node]
    if isinstance(node, str) and REFERENCE.search(node):
        return REFERENCE.sub("Reference: <ref>", node)
    if isinstance(node, str) and "_seal=" in node:
        return SEAL.sub("_seal=" + SEAL_PLACEHOLDER, node)
    return node


#: Cases whose Java reference answers the first load with a MEDIATOR shell and the listing on the
#: content load (a CRUD, or a listing promoted to one). The corpus pins that content; what it
#: leaves out on every side is the mediator PROTOCOL around it — the content's ``actions`` (Java
#: lets New/View/Delete bubble to its mediator, this port answers them in place) and the mediator's
#: private routing state (``initialData``/``state``). Mirrors Java's ``MEDIATED`` and .NET's.
#: The wizard is the same story: Java's is a mediator too (it advertises a ``*`` catch-all and
#: keeps its position in its own state), the ports list next/back/skip/the completion and keep
#: ``__step`` — so its actions and state stay out as well; everything it draws is pinned.
MEDIATED = {"wizard-rules", "wizard-rules-next", "wizard-rules-veto", "wizard-step-button", "wizard-toolbar-run", "record-page-banner-buttons", "split-listing", "record-edit-in-place", "wizard-labels", "crud-generated-new", "crud-generated-edit", "crud-hidden-in", "crud-hidden-in-edit", "crud-hidden-in-new", "crud-hidden-constraints-edit", "crud-hidden-constraints-new", "crud", "crud-grouped", "listing-navigable", "listing-navigable-header", "listing-own-actions", "wizard-completed", "wizard", "wizard-step-2", "wizard-accordion", "wizard-accumulative", "crud-new", "crud-edit", "crud-view", "editable-view", "editable-view-edit", "view-toolbar-button", "bulk-actions", "crud-nested-form", "routed-tabs-crud-new", "routed-tabs-crud-listing", "subresource-listing", "foldout-detail"}


#: The CRUD's record forms: Java's mediator answers them on the CRUD's own route, the ports on the
#: record's (``/new``, ``/P-001/edit``) — the mediator protocol, left out on every side (Java's
#: ``MEDIATED_FORMS``).
MEDIATED_FORMS = {"record-page-banner-buttons", "split-listing", "record-edit-in-place", "crud-generated-new", "crud-generated-edit", "crud-hidden-in-edit", "crud-hidden-in-new", "crud-hidden-constraints-edit", "crud-hidden-constraints-new", "crud-new", "crud-edit", "crud-view", "editable-view", "editable-view-edit", "foldout-detail", "view-toolbar-button", "crud-nested-form", "routed-tabs-crud-new", "routed-tabs-crud-listing", "subresource-listing"}

#: Mediated record forms whose FORM state is pinned all the same (Java's FORM_STATE_PINNED): the
#: record's field values are the form's, only the _-prefixed routing keys are protocol.
FORM_STATE_PINNED = {"routed-tabs-crud-new", "crud-generated-new", "crud-generated-edit"}


#: Cases whose page advertises several bare action methods side by side — the CollectionDetail
#: archetype's search / view / selectCollectionItem / filterCollection. Java advertises them in the
#: JVM's method order, which is unspecified, so the page's ``actions`` stay out on every side (as
#: for the wizard); each server's own tests assert the four ids as a set. Everything else — the
#: listing, the rows, the state (``_selectedId``) — is pinned. Mirrors Java's ``ACTIONS_UNPINNED``.
ACTIONS_UNPINNED = {"collection-detail", "collection-detail-tree", "collection-detail-tree-view"}


def without_page_actions(increment: dict, case) -> dict:
    if case in ACTIONS_UNPINNED:
        for fragment in increment.get("fragments", []):
            if isinstance(fragment.get("component"), dict):
                fragment["component"].pop("actions", None)
    return increment


def without_mediated_route(increment: dict) -> dict:
    for fragment in increment.get("fragments", []):
        if isinstance(fragment.get("component"), dict):
            fragment["component"].pop("route", None)
    return increment


def _without_private_keys(state) -> None:
    if isinstance(state, dict):
        for key in [k for k in state if str(k).startswith("_")]:
            state.pop(key)


def without_mediator_protocol(increment: dict, keep_form_state: bool = False) -> dict:
    for fragment in increment.get("fragments", []):
        if keep_form_state:
            _without_private_keys(fragment.get("state"))
            if isinstance(fragment.get("component"), dict):
                _without_private_keys(fragment["component"].get("initialData"))
        else:
            fragment.pop("state", None)
        component = fragment.get("component")
        if isinstance(component, dict):
            # the mediator's own actions (create/save, their bubbling) are protocol; a nested data
            # object's actions are the FORM's — the record form advertises what its sub-forms
            # dispatch (Java's withoutMediatorProtocol)
            nested = [
                a for a in component.pop("actions", None) or []
                if str(a.get("id", "")).startswith("nested-form-action-")
            ]
            if nested:
                component["actions"] = nested
            if not keep_form_state:
                component.pop("initialData", None)
            # the mediator's own refresh subscriptions ("mateu-crud:*" events); this port
            # re-renders the listing in place
            if isinstance(component.get("triggers"), list):
                component["triggers"] = [
                    t for t in component["triggers"]
                    if not str(t.get("eventName", "")).startswith("mateu-crud:")
                ]
    return increment


class YamlCase:
    """Stands for "no fixture type": the case is a ``specs/ui/`` directory of its own."""


def _yaml_handler(specs: Path, environment: str | None = None) -> SyncHandler:
    from mateu_ui.core.route_registry import RouteRegistry
    from mateu_ui.core.yaml_spec_loader import YamlSpecLoader

    from mateu_ui.core.component_registry import ComponentRegistry

    # a YAML case is served from its own specs alone, as Java boots a Mateu for it: none of this
    # module's fixture routes may answer for it (RtSupplierMaster is an app at the root…)
    handler = SyncHandler(
        MateuRegistry(),
        rest_sources=RestSourceRegistry(directory=str(specs), environment=environment),
        components=ComponentRegistry(directory=str(specs)),
    )
    handler.routes = RouteRegistry(str(specs))
    handler.yaml_specs = YamlSpecLoader(str(specs), handler.routes)
    return handler


def actual(view_cls, case: str | None = None) -> dict:
    specs = CORPUS / case / "specs" / "ui" if case else None
    if specs is not None and specs.is_dir():
        # A YAML case: the handler reads ITS definitions, and the request names no type
        req = json.loads((CORPUS / case / "request.json").read_text())
        # a case may name the deployment's environment: set for this case alone, as a deployment
        # would (MATEU_ENVIRONMENT)
        inc = _yaml_handler(specs, req.get("environment")).handle(RunActionRq(
            route=req.get("route", ""), consumed_route=req.get("consumedRoute"),
            action_id=req.get("actionId", ""), component_state=req.get("componentState", {}),
            parameters=req.get("parameters", {}),
        ))
        return normalise(inc.model_dump(by_alias=True, mode="json"))
    handler = SyncHandler(
        MateuRegistry(MODULE), rest_sources=RestSourceRegistry(file=None)
    )
    # A case with a request.json is pinned on that (second) request to its fixture type, not on
    # the first load — identical in the three runners.
    request_file = CORPUS / case / "request.json" if case else None
    if request_file is not None and request_file.is_file():
        req = with_seal(handler, view_cls, json.loads(request_file.read_text()))
        try:
            inc = handler.handle(RunActionRq(
                route=req.get("route", ""), consumed_route=req.get("consumedRoute"),
                action_id=req.get("actionId", ""), component_state=req.get("componentState", {}),
                # a step may carry the action's parameters and where it came from
                parameters=req.get("parameters", {}),
                origin=req.get("origin"),
                # a request.json naming "serverSideType": null is a FRESH load (no type yet)
                server_side_type=(
                    req["serverSideType"] if "serverSideType" in req else type_name(view_cls)
                ),
            ))
        except Exception as error:  # noqa: BLE001 - the adapter's error boundary, as it travels
            inc = error_increment(error, new_correlation_id(), action_id=req.get("actionId"))
        out = without_page_actions(normalise(inc.model_dump(by_alias=True, mode="json")), case)
        if case in MEDIATED_FORMS:
            out = without_mediated_route(out)
        return without_mediator_protocol(out, case in FORM_STATE_PINNED) if case in MEDIATED else out
    inc = handler.handle(RunActionRq(server_side_type=type_name(view_cls)))
    out = without_page_actions(normalise(inc.model_dump(by_alias=True, mode="json")), case)
    return without_mediator_protocol(out) if case in MEDIATED else out


def expected(case: str) -> dict:
    return normalise(json.loads((CORPUS / case / "expected.json").read_text()))



class LineRow:
    product: str = ""
    notes: Annotated[str, Details()] = ""


@ui("/conformance/grid-field-detail")
@title("Order lines")
class GridFieldDetail:
    """A grid field whose row type has a Details() field and whose row editor is customised."""

    lines: Annotated[
        list[LineRow],
        DetailForm(position="bottom", columns=1, style="padding: 1rem;", theme="compact",
                   min_height_when_detail_visible="20rem"),
    ] = None  # type: ignore[assignment]

    def __init__(self):
        row = LineRow()
        row.product, row.notes = "Desk", "Oak"
        self.lines = [row]


class InvoiceLineKind(Enum):
    ROOM = "ROOM"
    MINIBAR = "MINIBAR"


class InvoiceLineRow:
    id: Annotated[str, Hidden()] = "l1"
    concept: Annotated[str, Required()] = "Double room"
    kind: InvoiceLineKind = InvoiceLineKind.ROOM
    quantity: Annotated[int, Min(1)] = 2
    invoiced: bool = True
    total: Annotated[str, ReadOnly()] = "240"


class InvoicePartyRow:
    name: Annotated[str, Required()] = "Ada"
    tax_id: str = "X1"
    street: str = "Mayor 1"
    city: str = "Palma"
    postcode: str = "07001"
    country: str = "ES"


@ui("/conformance/grid-field-in-place")
@title("Invoice lines")
class GridFieldInPlace:
    """Where a list's rows are edited when nothing is declared: in the grid when the row is small."""

    lines: list[InvoiceLineRow] = None  # type: ignore[assignment]
    parties: list[InvoicePartyRow] = None  # type: ignore[assignment]

    def __init__(self):
        self.lines = [InvoiceLineRow()]
        self.parties = [InvoicePartyRow()]


@ui("/conformance/fluent-crudl-options")
@title("Fluent listing options")
class FluentCrudlOptionsPage(ComponentTreeSupplier):
    """Every option of the fluent listing the port did not carry before 3.0 GA, on one listing."""

    def style(self) -> str | None:
        return None

    def component(self):
        from mateu_ui.uidl import components as fl

        return fl.ListingComponent(
            id="orders",
            title="Orders",
            listing_type="card",
            columns=(fl.ListingColumn(id="customer", label="Customer", data_type="string"),),
            toolbar=(fl.Button(label="Export", action_id="export"),),
            size=3,
            initial_page=2,
            header=(fl.Text(text="Head"),),
            footer=(fl.Text(text="Foot"),),
            pre_search=(fl.Text(text="Search to start"),),
            detail_path="notes",
            use_button_for_detail=True,
            lazy_column_rendering=True,
            lazy_loading=True,
            infinite_scrolling=True,
            vaadin_grid_cell_background="#fafafa",
            vaadin_grid_cell_padding="4px",
            on_row_selection_changed_action_id="rowsChanged",
            content_height="20rem",
            search_on_enter=False,
            auto_focus_on_search_text=False,
            group_by="status",
            group_actions=(fl.Button(label="Close group", action_id="closeGroup"),),
            row_status_field="status",
            drag_type="order",
            rows_selection_enabled=True,
        )


from mateu_ui.uidl import breadcrumbs, no_breadcrumbs  # noqa: E402
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier  # noqa: E402
from mateu_ui.uidl import FeatureFlags  # noqa: E402


@ui("/conformance/page-no-breadcrumbs")
@title("Welcome")
@no_breadcrumbs
class PageNoBreadcrumbs:
    """A page that turns the automatic breadcrumb trail off (page-no-breadcrumbs)."""

    name: str | None = None


@ui("/conformance/page-breadcrumbs")
@title("Order 7")
@breadcrumbs(("Home", "/"), ("Orders", "/orders"))
class PageBreadcrumbs:
    """A page that declares its own breadcrumb trail (page-breadcrumbs)."""

    name: str | None = None


@app("Back link chain master", back_link=BackLink.PARENT)
class BackLinkChainMaster:
    """A record master offering "← Parent", bound in code to conformance/bl-chain/:customerId with
    a child ``orders`` route (page-back-link-chain): the pages under it carry no trail."""

    customer_id: str | None = None


class BackLinkChainTab:
    """The master's ``orders`` tab (page-back-link-chain): its page says noBreadcrumbs."""

    note: str | None = "orders"


class BackLinkChainDeliveryTab:
    """The master's ``delivery`` tab (page-back-link-chain-nested): a plain nested object drawn as a
    sub-form in a card — its page, in the card's metadata, says noBreadcrumbs too."""

    note: str | None = "delivery"
    shipping: DeliveryInfo = None  # type: ignore[assignment]

    def __init__(self):
        self.shipping = DeliveryInfo()


class BackLinkShellMaster(AppSupplier):
    """A master whose "← Parent" link its CODE shell declares, with no @app(back_link)
    (page-back-link-code-shell): the pages under it keep their trail, as Java's."""

    customer_id: str | None = None

    def get_app(self) -> AppShell:
        return AppShell(title="Back link shell master", back_link=BackLink.PARENT)


# ── Routed tabs: a record master whose registry children are its tabs (routed-tabs-*) ─────────


@app("Customer", variant=AppVariant.TABS)
class RtCustomerMaster:
    """A record master with no menu of its own: its registry children are its tabs."""

    customer_id: str | None = None


@title("Orders")
class RtOrdersTab:
    """Labelled by its title, which its page does not repeat."""

    customer_id: str | None = None
    note: str | None = "orders"


class RtNotesTab:
    """No title: labelled by its route segment."""

    customer_id: str | None = None
    text: str | None = "notes"


@app("Supplier", variant=AppVariant.TABS)
class RtSupplierMaster:
    """A master naming its default tab (default_child="notes")."""

    supplier_id: str | None = None


@title("Network")
class RtVcnPage:
    """In-page tabs that are URLs (Tab(key=…)); a tab whose flag is off (show=…) is not offered."""

    id: str | None = None
    subnets_note: Annotated[str, Tab("Subnets", key="subnets")] = "subnets"
    gateways_note: Annotated[str, Tab("Gateways", key="gateways")] = "gateways"
    simulator_note: Annotated[str, Tab("Simulator", key="simulator", show="simulator")] = "simulator"


@app("Account", variant=AppVariant.TABS)
class RtAccountMaster:
    """A master whose tab is a CRUD of the customer's orders (routed-tabs-crud-*)."""

    customer_id: str | None = None


class RtOrder:
    """An order of one customer: its customer_id is the master's path parameter."""

    id: str = ""
    customer_id: str | None = None
    status: str | None = None

    def __init__(self, id="", customer_id=None, status=None):
        self.id, self.customer_id, self.status = id, customer_id, status

    def __str__(self):
        return f"Order {self.id}" if self.id else "New order"


RT_ORDERS = [RtOrder("7-1", "7", "OPEN"), RtOrder("7-2", "7", "SHIPPED"), RtOrder("8-1", "8", "OPEN")]


@title("Orders")
class RtAccountOrders(Crud[RtOrder]):
    """The orders of ONE customer, the one the route names."""

    customer_id: str | None = None

    def fetch(self, search):
        return [o for o in RT_ORDERS if self.customer_id is None or o.customer_id == self.customer_id]

    def get(self, id):
        return next((o for o in RT_ORDERS if o.id == id), None)

    def save(self, entity):
        pass

    def delete(self, id):
        pass


# ── Subresource(): a record's sub-listings stacked in its tabs (subresource-*) ─────────────────

from mateu_ui.uidl import Subresource  # noqa: E402


class RtNetItem:
    id: str = ""
    vcn_id: str | None = None

    def __init__(self, id="", vcn_id=None):
        self.id, self.vcn_id = id, vcn_id

    def __str__(self):
        return self.id or "New item"


class RtItemsOfVcn(Crud[RtNetItem]):
    """The listings of one VCN: the one its vcn_id names."""

    vcn_id: str | None = None

    def items(self) -> list:
        return []

    def fetch(self, search):
        return [i for i in self.items() if i.vcn_id == self.vcn_id]

    def get(self, id):
        return next((i for i in self.items() if i.id == id), None)

    def save(self, entity):
        pass

    def delete(self, id):
        pass


@title("Internet gateways")
class RtInternetGateways(RtItemsOfVcn):
    def items(self) -> list:
        return [RtNetItem("ig1", "7")]


@title("NAT gateways")
class RtNatGateways(RtItemsOfVcn):
    def items(self) -> list:
        return [RtNetItem("nat1", "7"), RtNetItem("nat2", "8")]


@title("Subnets")
class RtSubnets(RtItemsOfVcn):
    def items(self) -> list:
        return [RtNetItem("s1", "7"), RtNetItem("s2", "7"), RtNetItem("s3", "7"), RtNetItem("s4", "8")]


@title("VCN")
class RtVcnDetail:
    """Details, then Gateways (two listings stacked in their order) and Subnets (eager)."""

    id: Annotated[str | None, ReadOnly()] = None
    cidr: Annotated[str, Tab("Details", key="details")] = "10.0.0.0/16"
    nat: Annotated[RtNatGateways, Subresource(tab="gateways", order=2, context=("vcnId=id",))] = None  # type: ignore[assignment]
    internet: Annotated[
        RtInternetGateways,
        Subresource(tab="gateways", order=1, help="Gateways to the internet", context=("vcnId=id",)),
    ] = None  # type: ignore[assignment]
    subnets: Annotated[RtSubnets, Subresource(tab="subnets", load="EAGER", context=("vcnId=id",))] = None  # type: ignore[assignment]


@title("Only subnets")
class RtOnlySubnets:
    """Nothing editable but a sub-resource: still a form, rendering its island."""

    id: Annotated[str | None, ReadOnly()] = None
    subnets: Annotated[RtSubnets, Subresource()] = None  # type: ignore[assignment]


@title("Trap")
class RtInlineTrap:
    """An Inline() orchestrator with no route of its own fails where the cause is."""

    name: str | None = None
    nat: Annotated[RtNatGateways, Inline()] = None  # type: ignore[assignment]


class NtRate:
    """A rate row of the deep-nesting fixture."""

    code: str = ""
    price: int = 0

    def __init__(self, code="", price=0):
        self.code, self.price = code, price


class NtPrices:
    """The level two tabs deep: a field, a grid and its own action bar."""

    season: str = "High"
    rates: list[NtRate] = None  # type: ignore[assignment]

    def __init__(self):
        self.rates = [NtRate("BAR", 120)]

    @toolbar
    def apply_rate(self, request):
        picked = [r.code for r in request.selected_rows("rates", NtRate)]
        return Message("Applied [" + ", ".join(picked) + "] in " + self.season)


class NtConditions:
    prices: Annotated[NtPrices, Tab("Prices", key="prices")] = None  # type: ignore[assignment]
    offers: Annotated[str, Tab("Offers", key="offers")] = "none"

    def __init__(self):
        self.prices = NtPrices()


@title("Hotel")
class NtHotel:
    """Deep nesting (nested-tab-keys, nested-form-action-deep): a record whose tab holds sub-tabs
    whose level has its own action bar and a grid. /conformance/nested/hotel/42/conditions/prices
    opens Conditions AND Prices; the level's action runs on it with its own grid's selection."""

    id: str | None = None
    name: Annotated[str, Tab("General", key="general")] = "Hotel 42"
    conditions: Annotated[NtConditions, Tab("Conditions", key="conditions")] = None  # type: ignore[assignment]

    def __init__(self):
        self.conditions = NtConditions()


from mateu_ui.uidl import TabLoad  # noqa: E402
from mateu_ui.uidl.components import Dialog as FluentDialog, ModelViewComponent  # noqa: E402


class W1RoomRates:
    double_room: int = 120
    single_room: int = 90


class W1Prices:
    """A level with a nested form and an action opening it in a dialog BOUND to the host's state
    (lazy-tab, bound-dialog — design/backoffice-components.md A2)."""

    season: str = "High"
    room_rates: W1RoomRates = None  # type: ignore[assignment]

    def __init__(self):
        self.room_rates = W1RoomRates()

    @toolbar
    def edit_rates(self):
        return FluentDialog(
            header_title="Edit rates", bind="roomRates", content=ModelViewComponent(self.room_rates),
            close_button_on_header=False,
        )


class W1Allotment:
    released: int = 0


@title("Hotel")
class W1Hotel:
    """Record editing across levels (lazy-tab, bound-dialog): an eager Prices tab and an Allotment
    tab built when opened, its level an island taking part in the host's save."""

    id: str | None = None
    prices: Annotated[W1Prices, Tab("Prices", key="prices")] = None  # type: ignore[assignment]
    allotment: Annotated[W1Allotment, Tab("Allotment", key="allotment", load=TabLoad.ON_OPEN)] = None  # type: ignore[assignment]

    def __init__(self):
        self.prices = W1Prices()
        self.allotment = W1Allotment()


class RoutedTabsRoutes(RouteEntrySupplier):
    """The routed-tabs chains, authored in code (Java's RoutedTabsRoutes)."""

    def routes(self):
        master = "conformance/rt/customers/:customerId"
        suppliers = "conformance/rt/suppliers/:supplierId"
        return [
            RouteEntry(route=master, view_model=type_name(RtCustomerMaster)),
            RouteEntry(route=master + "/orders", view_model=type_name(RtOrdersTab), parent=master),
            RouteEntry(route=master + "/notes", view_model=type_name(RtNotesTab), parent=master),
            RouteEntry(route=master + "/audit", view_model=type_name(RtNotesTab), parent=master, show="audit"),
            RouteEntry(route=suppliers, view_model=type_name(RtSupplierMaster), default_child="notes"),
            RouteEntry(route=suppliers + "/orders", view_model=type_name(RtOrdersTab), parent=suppliers),
            RouteEntry(route=suppliers + "/notes", view_model=type_name(RtNotesTab), parent=suppliers),
            RouteEntry(route="conformance/rt/vcn/:id", view_model=type_name(RtVcnPage)),
            RouteEntry(route="conformance/w1/hotel/:id", view_model=type_name(W1Hotel)),
            RouteEntry(route="conformance/rt/accounts/:customerId", view_model=type_name(RtAccountMaster)),
            RouteEntry(
                route="conformance/rt/accounts/:customerId/orders",
                view_model=type_name(RtAccountOrders),
                parent="conformance/rt/accounts/:customerId",
            ),
            RouteEntry(route="conformance/rt/net/:id", view_model=type_name(RtVcnDetail)),
            RouteEntry(route="conformance/rt/only/:id", view_model=type_name(RtOnlySubnets)),
            RouteEntry(route="conformance/rt/trap", view_model=type_name(RtInlineTrap)),
            RouteEntry(route="conformance/nested/hotel/:id", view_model=type_name(NtHotel)),
        ]


class ConformanceFlags(FeatureFlags):
    """The deployment's flags: audit and simulator are off, the rest unknown (on)."""

    def is_enabled(self, flag: str) -> bool | None:
        return False if flag in ("audit", "simulator") else None


class ConformanceRoutes(RouteEntrySupplier):
    """The routes.yaml-equivalent chain of page-back-link-chain, authored in code (Java's
    ConformanceRoutes; Python's RouteEntry is flat: the child names its parent)."""

    def routes(self):
        return [
            RouteEntry(route="conformance/bl-chain/:customerId", view_model=type_name(BackLinkChainMaster)),
            RouteEntry(
                route="conformance/bl-chain/:customerId/orders",
                view_model=type_name(BackLinkChainTab),
                parent="conformance/bl-chain/:customerId",
            ),
            RouteEntry(
                route="conformance/bl-chain/:customerId/delivery",
                view_model=type_name(BackLinkChainDeliveryTab),
                parent="conformance/bl-chain/:customerId",
            ),
            RouteEntry(route="conformance/bl-shell/:customerId", view_model=type_name(BackLinkShellMaster)),
            RouteEntry(
                route="conformance/bl-shell/:customerId/orders",
                view_model=type_name(BackLinkChainTab),
                parent="conformance/bl-shell/:customerId",
            ),
        ]


# ── The parity cases of 3.0 GA (Java's ParityConformanceFixtures) ─────────────────────────────

from mateu_ui.uidl import (  # noqa: E402
    Avatar as AvatarBlock,
    AvatarSupplier,
    ColumnWidth,
    DivStyle,
    EditableOnlyWhenCreating,
    Footer,
    FooterSupplier,
    GeneratedValue,
    ListingData,
    Header,
    HeaderSupplier,
    Line,
    MappedValue,
    Notice as NoticeField,
    OptionsLayout,
    Priority,
    Status,
    Style,
    css_classes,
    rule,
    style,
    validation,
    wizard_labels,
)
from mateu_ui.uidl import Lookup, Tooltip, UseRadioButtons  # noqa: E402
from mateu_ui.uidl import components as fluent  # noqa: E402


@ui("/conformance/page-decorations")
@title("Customer")
class PageDecorationsPage:
    """The page's avatar, header and footer blocks, declared on fields — never drawn in the body."""

    avatar: Annotated[fluent.Avatar, AvatarBlock()] = fluent.Avatar(name="Ada Lovelace")
    banner: Annotated[fluent.Text, Header()] = fluent.Text(text="Gold member")
    legal: Annotated[fluent.Text, Footer()] = fluent.Text(text="Data kept for five years")
    name: str = "Ada"


@ui("/conformance/page-decorations-supplied")
@title("Customer")
class SuppliedDecorationsPage(HeaderSupplier, FooterSupplier, AvatarSupplier):
    """The same blocks, supplied in code."""

    name: str = "Ada"

    def header(self):
        return [fluent.Text(text="Gold member"), fluent.Text(text="Since 2019")]

    def footer(self):
        return [fluent.Text(text="Data kept for five years")]

    def avatar(self):
        return fluent.Avatar(name="Ada Lovelace")


@ui("/conformance/tabs-in-sections")
@title("Tabs in sections")
class TabsInSections:
    """A Tab inside a Section: the tabs group the fields of THEIR section only."""

    name: Annotated[str, Section("Customer")] = "Ada"
    email: Annotated[str, Section("Customer")] = "ada@example.com"
    street: Annotated[str, Section("Address"), Tab("Home")] = "Baker Street"
    office: Annotated[str, Section("Address"), Tab("Work")] = "Bletchley Park"


@ui("/conformance/tab-shortcuts")
@title("Tabs")
class TabShortcuts:
    """Tab(shortcut=): each tab carries the key combination that selects it."""

    name: Annotated[str, Tab("General", shortcut="alt+1")] = "Ada"
    city: Annotated[str, Tab("Details", shortcut="alt+2")] = "London"


@ui("/conformance/tones")
@title("Order")
class Tones(ToneSupplier):
    """ToneSupplier: a key figure and a tab that need attention, beside others that do not."""

    total: Annotated[str, kpi("Total")] = "1,240 €"
    pending: Annotated[str, kpi("Pending")] = "992 €"
    product: Annotated[str, Tab("Lines", key="lines")] = "Desk"
    note: Annotated[str, Tab("Notes", key="remarks")] = "None"
    last: Annotated[str, Tab("History")] = "Created"

    def tone_of(self, name):
        return {"pending": "danger", "lines": "warning", "Notes": "info", "total": "none"}.get(name)


@ui("/conformance/key-figures")
@title("Stay")
class KeyFiguresPage:
    """kpi(): a date and an amount of money say what they are; a number does not."""

    arrival: Annotated[date, kpi("Arrival")] = date(2027, 5, 3)
    balance: Annotated[Decimal, kpi("Balance"), Money()] = Decimal("1552.75")
    nights: Annotated[int, kpi("Nights")] = 7
    guest: str = "Ada"


class Shipment:
    """A row whose fields carry every reflected column option."""

    code: Annotated[str, Priority(1, identifier=True)] = ""
    carrier: Annotated[str, ColumnWidth("9rem")] = ""
    destination: Annotated[str, Line(2)] = ""
    notes: Annotated[str, Style("color: grey;")] = ""
    state: Annotated[str, Tooltip("notes")] = ""


@ui("/conformance/listing-column-options")
@title("Shipments")
class ShipmentsListing(Listing[Shipment]):
    def search(self, request, http=None):
        return []


class Ticket:
    """A row whose values are MAPPED on their way out: a status chip and a mapped label."""

    id: str = ""
    state: Annotated[str, Status({"OPEN": "WARNING", "DONE": "SUCCESS"}, default="NONE")] = ""
    urgency: Annotated[str, MappedValue({"H": "High", "L": "Low"}, default="Normal")] = ""

    def __init__(self, id="", state="", urgency=""):
        self.id, self.state, self.urgency = id, state, urgency


@ui("/conformance/listing-mapped-values")
@title("Tickets")
class TicketsListing(Listing[Ticket]):
    def search(self, request, http=None):
        # Java's ListingData.from(rows): one page holding every row
        rows = [Ticket("t1", "OPEN", "H"), Ticket("t2", "DONE", "X")]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))


class PriceRow:
    def __init__(self, id: str = "", product: str = ""):
        self.id, self.product = id, product

    __annotations__ = {"id": str, "product": str}


@ui("/conformance/audit-history")
@title("Prices")
class AuditedPrices(Listing[PriceRow], Auditable):
    """A read-only listing with an audit trail: the History button, its dialog and that dialog's
    own search (the entries are fixed, so the three servers answer the same rows)."""

    def search(self, request, http=None):
        rows = [PriceRow("p1", "Coffee")]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))

    def history(self, search_text, filters, pageable, http=None):
        saved = datetime(2026, 11, 2, 10, 30)
        rows = [
            AuditEntry(saved, "ada", "update", "price", "4.5", "5.0"),
            AuditEntry(saved, "ada", "update", "currency", "USD", "EUR"),
            AuditEntry(datetime(2026, 10, 1, 9, 0), "bob", "create", "price", None, "4.5"),
        ]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))


class TicketNumbers:
    """The server's ticket numbers: what a GeneratedValue field starts a creation form with."""

    def generate(self):
        return "T-100"


class Case:
    """A reference the server generates, a code only editable when creating, and a free text."""

    id: str = ""
    reference: Annotated[str, GeneratedValue(TicketNumbers)] = ""
    code: Annotated[str, EditableOnlyWhenCreating()] = ""
    title: str = ""

    def __init__(self, id="", reference="", code="", title=""):
        self.id, self.reference, self.code, self.title = id, reference, code, title

    def __str__(self):
        return self.title if self.title and self.title.strip() else "New case"


CASES_STORE = [Case("T-001", "T-001", "INC", "Printer jam")]


@ui("/conformance/crud-generated")
@title("Cases")
class CasesCrud(Crud[Case]):
    def fetch(self, search):
        return list(CASES_STORE)

    def get(self, id):
        return next((c for c in CASES_STORE if c.id == id), None)

    def save(self, entity):
        pass

    def delete(self, id):
        pass


@ui("/conformance/wizard-labels")
@title("Join")
@wizard_labels(back="Previous", next="Continue")
class LabelledWizard(Wizard):
    """The built-in Back and Next buttons carry the wizard's own words (pinned on step 2)."""

    name: Annotated[str, Step(1)] = "Ada"
    city: Annotated[str, Step(2)] = "London"
    agree: Annotated[bool, Step(3)] = False
    reference: Annotated[str, Step(4)] = ""

    @wizard_completion_action("Join")
    def join(self):
        return None

    def step_title(self, step: int) -> str | None:
        # Java names a step after its field (who / where / confirm / thanks)
        return {1: "Who", 2: "Where", 3: "Confirm", 4: "Thanks"}.get(step)


class SupplierIsland(LookupLabelSupplier):
    """A view embedded in another page: its lookup label travels WITH the island."""

    supplier: Annotated[str, Lookup()] = "a2"

    def label(self, field_name: str, id) -> str | None:
        return "Acme" if id == "a2" else None


@ui("/conformance/island-data")
@title("Island")
class IslandDataPage(ComponentTreeSupplier):
    def style(self):
        return None

    def component(self):
        return fluent.EmbeddedView(SupplierIsland())


@ui("/conformance/app-fabs")
@app("Fab app")
class FabApp:
    """App-level floating buttons (fab methods of the app class), one restyled."""

    @menu_item("Home")
    def home(self):
        return None

    @fab("vaadin:plus")
    def create(self):
        return None

    @fab("vaadin:question", button_style="tertiary", order=1)
    def help(self):
        return None


@ui("/conformance/fab-style")
@title("Fab page")
class StyledFabPage:
    name: str = "Ada"

    @fab("vaadin:edit", button_style="secondary")
    def edit(self):
        return None


class FieldSize(str, Enum):
    S = "S"
    M = "M"
    L = "L"


@ui("/conformance/field-decorations")
@title("Decorations")
@style("max-width: 40rem;")
@css_classes("decorated")
class FieldDecorations:
    """Presentation declared on the class and its fields."""

    size: Annotated[FieldSize, UseRadioButtons(), OptionsLayout(columns=3)] = FieldSize.M
    styled: Annotated[str, Style("color: grey;")] = "a"
    wrapped: Annotated[str, DivStyle("padding: 1rem;")] = "c"
    complaints: Annotated[
        str, NoticeField(theme="warning", slim=True, action_label="Review", action_id="review")
    ] = "2 complaints pending"


@ui("/conformance/class-rules")
@title("Order")
@rule("state.total > 100", "SetDataValue", field_name="discount", field_attribute="hidden", expression="false")
@validation("state.total >= 0", "total", "Cannot be negative")
class ClassRulesForm:
    total: int = 10
    discount: str = ""


@ui("/conformance/banner-options")
@title("Banners")
class BannerOptionsPage:
    name: str = "Ada"

    @banner(BannerTheme.WARNING, "Maintenance", closeable=True, timeout_seconds=10)
    def maintenance(self) -> str:
        return "Tonight at 22:00"



#: Cases pinning the proxy's answer: data on appData, no page.
PROXY_ANSWERS = {"definition-proxied-bulk", "app-source-proxied", "app-source-no-such-role"}


# ── page-suppliers / page-title / field-suppliers: the supplier interfaces ──────
from mateu_ui.dtos import UICommand as _WireCommand  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    BannerSupplier, ButtonsSupplier, ColspanSupplier, CommandSupplier, DescriptionSupplier,
    DisabledSupplier, HeaderBadgesSupplier, LabelSupplier, PageBanner, PageTitleSupplier,
    PageWidth, PageWidthSupplier, ReadOnlySupplier, RequiredSupplier, StereotypeSupplier,
    StyleSupplier, SubtitleSupplier, TitleSupplier, ToolbarSupplier, VisibilitySupplier,
    page_title, page_width,
)
from mateu_ui.uidl.components import Badge as _Badge, Button as _Button  # noqa: E402


@ui("/conformance/page-suppliers")
@title("Declared title")
@page_title("Declared tab title")
@subtitle("Declared subtitle")
class PageSuppliersPage(
    PageTitleSupplier, TitleSupplier, SubtitleSupplier, BannerSupplier, HeaderBadgesSupplier,
    ToolbarSupplier, ButtonsSupplier, PageWidthSupplier, CommandSupplier,
):
    name: str = "Ada"

    def refresh(self) -> None:
        pass

    def save(self) -> None:
        pass

    def page_title(self):
        return "Booking 42 — Hotel"

    def title(self):
        return "Booking 42"

    def subtitle(self):
        return "Arrives today"

    def banners(self):
        return [PageBanner(theme=BannerTheme.WARNING, title="Overbooked", description="Two rooms short",
                           closeable=True, timeout_seconds=30)]

    def header_badges(self):
        return [_Badge(text="VIP"), _Badge(text=" ")]

    def toolbar(self):
        return [_Button(label="Refresh", action_id="refresh", button_style="primary")]

    def buttons(self):
        return [_Button(label="Save", action_id="save")]

    def page_width(self):
        return PageWidth.FULL_WIDTH

    def commands(self):
        return [_WireCommand.announce("Booking loaded")]


@ui("/conformance/page-title")
@page_title("Reports — Hotel")
@page_width(PageWidth.EDGE_TO_EDGE)
class PageTitlePage:
    name: str = "Ada"


@ui("/conformance/field-suppliers")
@title("Field suppliers")
class FieldSuppliersForm(
    LabelSupplier, DescriptionSupplier, StyleSupplier, StereotypeSupplier, ColspanSupplier,
    DisabledSupplier, RequiredSupplier, ReadOnlySupplier, VisibilitySupplier,
):
    name: str = "Ada"
    notes: str = "Quiet room"
    code: str = "X1"
    secret: str = "s"
    email: str = "ada@example.com"
    phone: str = "555"
    city: str = "Palma"

    def label(self, field_name):
        return "Guest name" if field_name == "name" else None

    def description(self, field_name):
        return "Shown to housekeeping" if field_name == "notes" else None

    def style(self, field_name):
        return "color: red;" if field_name == "code" else None

    def stereotype(self, field_name):
        return "textarea" if field_name == "notes" else None

    def colspan(self, field_name):
        return 2 if field_name == "city" else 0

    def is_disabled(self, member_name):
        return member_name == "phone"

    def is_required(self, field_name):
        return field_name == "email"

    def is_read_only(self, field_name):
        return field_name == "code"

    def is_hidden(self, field_name):
        return field_name == "secret"


# ── matrix wave 2: selection, batch editing, spreadsheet (Java's MatrixConformanceFixtures) ─────
from datetime import date as _mdate  # noqa: E402
from mateu_ui.uidl import ActionRequest, action as _matrix_action  # noqa: E402
from mateu_ui.uidl import components as _mx  # noqa: E402


def _strip_cell(day: _mdate) -> _mx.MatrixCell:
    """A cell of the strip: past before 4 May, closed 10–14 May, on request 20 May, an event 1 June."""
    if day < _mdate(2026, 5, 4):
        return _mx.MatrixCell("", past=True)
    tone = tooltip = mark = icon = None
    if _mdate(2026, 5, 10) <= day <= _mdate(2026, 5, 14):
        tone, tooltip = "danger", "Closed"
    elif day.weekday() >= 5:
        tone = "neutral"
    if day == _mdate(2026, 5, 20):
        mark, tooltip = "warning", "On request"
    if day == _mdate(2026, 6, 1):
        icon, tooltip = "star", "Trade fair"
    # the strip declares no layers: these values must not travel
    return _mx.MatrixCell("", tone=tone, mark=mark, icon=icon, tooltip=tooltip, values={"cost": "LEAK"})


@ui("/conformance/matrix-selection")
@title("Inventory")
class InventoryStripPage(ComponentTreeSupplier):
    def style(self) -> str | None:
        return None

    def component(self):
        import dataclasses

        strip = dataclasses.replace(
            _mx.MatrixGrid.month_day_strip("inventory", "2026-05", "2026-06", _strip_cell),
            row_header_label="Month",
            legend=(
                _mx.MatrixLegendItem.fill("Closed", "danger"),
                _mx.MatrixLegendItem.fill("Weekend", "neutral"),
                _mx.MatrixLegendItem.mark("On request", "warning"),
            ),
            selection_actions=(
                _mx.MatrixSelectionAction(
                    "stopSell", "Stop sell", "lock",
                    confirmation=_mx.ConfirmationTexts(
                        message="Close sales on {count} days?", confirmation_text="Stop sell"
                    ),
                ),
                _mx.MatrixSelectionAction("openSell", "Open sell"),
                _mx.MatrixSelectionAction(
                    "moveToSeason", "High season", parameters={"season": "high"}, group="Season"
                ),
                _mx.MatrixSelectionAction(
                    "moveToSeason", "Low season", parameters={"season": "low"}, group="Season"
                ),
            ),
        )
        return _mx.Form(title="Inventory", content=(strip,))

    @_matrix_action
    def stop_sell(self, request: ActionRequest) -> Message:
        days = _mx.MatrixSelection.dates(request, "inventory")
        if not days:
            return Message("Nothing selected")
        return Message(f"Stop sell: {len(days)} days, {days[0].isoformat()} to {days[-1].isoformat()}")

    @_matrix_action
    def open_sell(self, request: ActionRequest) -> Message:
        return Message(f"Open sell: {len(_mx.MatrixSelection.from_request(request, 'inventory'))}")

    @_matrix_action
    def move_to_season(self, request: ActionRequest) -> Message:
        season = _mx.MatrixSelection.parameter(request, "season")
        return Message(f"Season {season}: {len(_mx.MatrixSelection.dates(request, 'inventory'))} days")


def _sub_row(id, label, editable, editor, cells):
    return _mx.MatrixRow(id=id, label=label, editable=editable, editor=editor, cells=cells)


@ui("/conformance/matrix-editor")
@title("Allotment")
class AllotmentPage(ComponentTreeSupplier):
    def style(self) -> str | None:
        return None

    def component(self):
        of = _mx.MatrixCell.of
        grid = _mx.MatrixGrid(
            id="allotment",
            row_header_label="Room type",
            edit_mode=_mx.MatrixEditMode.batch,
            selection=_mx.MatrixSelectionMode.range,
            selection_actions=(_mx.MatrixSelectionAction("closeSales", "Close sales"),),
            tone_rules=(
                _mx.MatrixToneRule("value < 0", "danger"),
                _mx.MatrixToneRule("value === 0", "warning"),
            ),
            legend=(
                _mx.MatrixLegendItem.fill("Overbooked", "danger"),
                _mx.MatrixLegendItem.mark("Changed by the hotel", "info"),
            ),
            columns=(
                _mx.MatrixColumn("2026-05-11", "Mon 11", "May 2026", past=True),
                _mx.MatrixColumn("2026-05-12", "Tue 12", "May 2026"),
                _mx.MatrixColumn("2026-05-13", "Wed 13", "May 2026"),
                _mx.MatrixColumn("2026-05-14", "Thu 14", "May 2026"),
            ),
            sections=(
                _mx.MatrixSection(
                    id="rooms",
                    title="Rooms",
                    header="Contract 2026 · net rates",
                    rows=(
                        _mx.MatrixRow(
                            id="dbl",
                            label="Double room",
                            emphasis=True,
                            cells=(of(10), of(10), of(8), of(8)),
                            children=(
                                _sub_row("dbl-allot", "Allotment", True, _mx.MatrixEditor.integer(0, None), (
                                    of(10), of(10),
                                    _mx.MatrixCell("8", mark="info", tooltip="Changed by the hotel on 2 May"),
                                    of(8),
                                )),
                                _sub_row("dbl-release", "Release (days)", True, _mx.MatrixEditor.integer(0, 30),
                                         (of(7), of(7), of(7), of(3))),
                                _sub_row("dbl-free", "Free", False, None, (
                                    of(2), of(0),
                                    _mx.MatrixCell("-1", tone="danger", tooltip="One room overbooked"),
                                    of(3),
                                )),
                            ),
                        ),
                    ),
                ),
            ),
        )
        return _mx.Form(
            title="Allotment",
            toolbar=(_mx.Button(label="Save", action_id="save"),),
            content=(grid,),
        )

    @_matrix_action
    def save(self, request: ActionRequest) -> Message:
        edits = _mx.MatrixEdits.from_request(request, "allotment")
        return Message(
            f"Saved {len(edits)}: " + ", ".join(f"{e.row_id}@{e.column_id}={e.value}" for e in edits)
        )

    @_matrix_action
    def close_sales(self, request: ActionRequest) -> Message:
        return Message(f"Closed {len(_mx.MatrixSelection.from_request(request, 'allotment'))}")


def _rate_row(id, label, code, board, bar):
    return _mx.MatrixRow(
        id=id, label=label, editable=True, attributes={"code": code, "board": board},
        cells=(_mx.MatrixCell.of(bar), _mx.MatrixCell.of("")),
    )


@ui("/conformance/matrix-spreadsheet")
@title("Rates")
class RatesSheetPage(ComponentTreeSupplier):
    def style(self) -> str | None:
        return None

    def component(self):
        grid = _mx.MatrixGrid(
            id="rates",
            row_header_label="Room",
            edit_mode=_mx.MatrixEditMode.batch,
            selection=_mx.MatrixSelectionMode.range,
            row_filter=True,
            add_column_action_id="addRatePlan",
            add_column_label="Add rate plan",
            attribute_columns=(_mx.MatrixColumn("code", "Code"), _mx.MatrixColumn("board", "Board")),
            columns=(
                _mx.MatrixColumn("bar", "BAR", editor=_mx.MatrixEditor("number", min=0.0, step=0.5)),
                _mx.MatrixColumn("note", "Note", editor=_mx.MatrixEditor.text()),
            ),
            sections=(
                _mx.MatrixSection(rows=(
                    _rate_row("dbl-bb", "Double", "DBL", "BB", "120.00"),
                    _rate_row("dbl-hb", "Double", "DBL", "HB", "150.00"),
                    _rate_row("sgl-bb", "Single", "SGL", "BB", "90.00"),
                )),
            ),
        )
        return _mx.Form(
            title="Rates",
            toolbar=(_mx.Button(label="Save", action_id="save"),),
            content=(grid,),
        )

    @_matrix_action
    def save(self, request: ActionRequest) -> Message:
        return Message(f"Saved {len(_mx.MatrixEdits.from_request(request, 'rates'))}")

    @_matrix_action
    def add_rate_plan(self, request: ActionRequest) -> Message:
        return Message("Add rate plan")


def _stock_cell(allotment: int, sold: int, rate: str) -> _mx.MatrixCell:
    return _mx.MatrixCell.of_layers(
        {"allotment": allotment, "sold": sold, "available": allotment - sold, "rate": rate,
         "cost": "LEAK"}  # no layer declares it: it must not travel
    )


@ui("/conformance/matrix-layers")
@title("Stock")
class StockLayersPage(ComponentTreeSupplier):
    """Layers and window paging (3.4): every cell holds four values; the user picks the layers
    shown. Allotment and Rate are editable, Available and Rate start hidden; « / » page the window."""

    def style(self) -> str | None:
        return None

    def component(self):
        grid = _mx.MatrixGrid(
            id="stock",
            row_header_label="Room type",
            edit_mode=_mx.MatrixEditMode.batch,
            layers=(
                _mx.MatrixLayer("allotment", "Allotment", editable=True, editor=_mx.MatrixEditor.integer(0, None)),
                _mx.MatrixLayer("sold", "Sold"),
                _mx.MatrixLayer("available", "Available", hidden=True),
                _mx.MatrixLayer("rate", "Rate", editable=True, hidden=True, editor=_mx.MatrixEditor("number", min=0.0)),
            ),
            window_action_id="moveWindow",
            window_start="2026-05-11",
            window_label="11–13 May 2026",
            columns=(
                _mx.MatrixColumn("2026-05-11", "Mon 11", "May 2026"),
                _mx.MatrixColumn("2026-05-12", "Tue 12", "May 2026"),
                _mx.MatrixColumn("2026-05-13", "Wed 13", "May 2026"),
            ),
            sections=(
                _mx.MatrixSection(rows=(
                    _mx.MatrixRow(id="dbl", label="Double room", editable=True, cells=(
                        _stock_cell(10, 6, "120.00"), _stock_cell(10, 8, "120.00"), _stock_cell(8, 8, "135.00"),
                    )),
                    _mx.MatrixRow(id="sgl", label="Single room", editable=True, cells=(
                        # the plain value is the first layer's (allotment)
                        _mx.MatrixCell("4", values={"sold": "2", "available": "2", "rate": "80.00"}),
                        _stock_cell(4, 1, "80.00"),
                        _stock_cell(4, 0, "80.00"),
                    )),
                )),
            ),
        )
        return _mx.Form(
            title="Stock",
            toolbar=(_mx.Button(label="Save", action_id="save"),),
            content=(grid,),
        )

    @staticmethod
    def _edits(edits) -> str:
        return ", ".join(f"{e.row_id}@{e.column_id}={e.value}" for e in edits)

    @_matrix_action
    def save(self, request: ActionRequest) -> Message:
        allotment = self._edits(_mx.MatrixEdits.from_request(request, "stock", "allotment"))
        rate = self._edits(_mx.MatrixEdits.from_request(request, "stock", "rate"))
        return Message(f"Saved allotment: {allotment}; rate: {rate}")

    @_matrix_action
    def move_window(self, request: ActionRequest) -> Message:
        start = _mx.MatrixWindow.start(request)
        return Message(f"Window {_mx.MatrixWindow.step(request)} from {'null' if start is None else start}")


# ── wave 1 back-office (§2 cell rendering, §3 summary band — Java's BackofficeConformanceFixtures) ─
from mateu_ui.uidl import GroupDisplay, IconFor, ToneWhen, summary, tone_when  # noqa: E402


@tone_when("row.amount < 0", "danger")
class WaveShipment:
    ref: str = ""
    mode: Annotated[str, IconFor("AIR", "vaadin:airplane", label="Air"), IconFor("SEA", "vaadin:boat", tone="info")] = ""
    amount: Annotated[float, ToneWhen("row.amount < 0", "danger"), ToneWhen("row.amount > 1000", "success")] = 0.0

    def __init__(self, ref="", mode="", amount=0.0):
        self.ref, self.mode, self.amount = ref, mode, amount


@ui("/conformance/cell-icons-tones")
@title("Shipments")
class WaveShipmentsListing(Listing[WaveShipment]):
    def search(self, request, http=None):
        rows = [WaveShipment("S-1", "AIR", 1200.0)]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))


# Java's fixture is called ShipmentsListing (the page title is the humanized class name); that name
# is taken here by listing-column-options' fixture — __qualname__ (the server-side type) stays unique
WaveShipmentsListing.__name__ = "ShipmentsListing"


class OrderItem:
    order_ref: Annotated[str, GroupBy(display=GroupDisplay.SPAN, columns=("order_ref", "customer"))] = ""
    customer: str = ""
    item: str = ""
    qty: int = 0

    def __init__(self, order_ref="", customer="", item="", qty=0):
        self.order_ref, self.customer, self.item, self.qty = order_ref, customer, item, qty


@ui("/conformance/group-span")
@title("Order items")
class OrderItemsListing(Listing[OrderItem]):
    def search(self, request, http=None):
        rows = [OrderItem("A-1", "Ann", "Room", 1)]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))


@summary(by="currency")
class Payment:
    ref: str = ""
    currency: str = ""
    amount: Annotated[float, Money(), Aggregate(AggregateFunction.sum)] = 0.0
    invoice: Annotated[str | None, Aggregate(AggregateFunction.count)] = None

    def __init__(self, ref="", currency="", amount=0.0, invoice=None):
        self.ref, self.currency, self.amount, self.invoice = ref, currency, amount, invoice


@ui("/conformance/summary-band")
@title("Payments")
class PaymentsListing(Listing[Payment]):
    def search(self, request, http=None):
        rows = [Payment("P-1", "EUR", 10.5, "F-1"), Payment("P-2", "USD", 4.0, None), Payment("P-3", "EUR", 2.0, "F-3")]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))


# ── status-field (3.4): a read-only Status() field reads as its badge ─────────────────────────


class ShipmentState(Enum):
    OPEN = "OPEN"
    SHIPPED = "SHIPPED"
    LOST = "LOST"


_SHIPMENT_TONES = Status({"SHIPPED": "SUCCESS", "LOST": "DANGER"}, default="WARNING")


@ui("/conformance/status-field")
@title("Shipment")
class ShipmentStatusForm:
    ref: str = "S-1"
    state: Annotated[ShipmentState, ReadOnly(), _SHIPMENT_TONES] = ShipmentState.SHIPPED
    next: Annotated[ShipmentState, _SHIPMENT_TONES] = ShipmentState.OPEN


# ── lookup-column (3.4): a Lookup() column draws its label, the id stays the value ─────────────


class Member:
    name: str = ""
    team_id: Annotated[str, Lookup()] = ""

    def __init__(self, name="", team_id=""):
        self.name, self.team_id = name, team_id


@ui("/conformance/lookup-column")
@title("Members")
class MembersListing(Listing[Member]):
    """The listing is the lookup's label supplier, as a form's view is: "t-2" is drawn "Billing"."""

    def search(self, request, http=None):
        rows = [Member("Ana", "t-2"), Member("Bo", "t-9")]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))

    def label(self, field_name, id):
        return "Billing" if id == "t-2" else None


class TraceSpan:
    span: str = ""
    timeline: Bar | None = None

    def __init__(self, span="", timeline=None):
        self.span, self.timeline = span, timeline


@ui("/conformance/bar-cells")
@title("Trace")
class TraceListing(Listing[TraceSpan]):
    def search(self, request, http=None):
        rows = [
            TraceSpan("checkout", Bar(0, 6300, 6300)),
            TraceSpan("charge-payment", Bar(2593, 3717, 6300, "danger", "+2593 ms · 3.7 s")),
            TraceSpan("progress", Bar.percent(40)),
        ]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))


from mateu_ui.uidl import Frozen, FrozenEdge  # noqa: E402


class WideOrder:
    ref: str = ""
    customer: Annotated[str, Frozen()] = ""
    city: str = ""
    total: Annotated[float, Frozen(FrozenEdge.END)] = 0.0
    status: str = ""

    def __init__(self, ref="", customer="", city="", total=0.0, status=""):
        self.ref, self.customer, self.city, self.total, self.status = ref, customer, city, total, status


@ui("/conformance/listing-frozen-columns")
@title("Wide orders")
class WideOrdersListing(Listing[WideOrder]):
    def search(self, request, http=None):
        rows = [WideOrder("O-1", "Ann", "Lyon", 120.0, "OPEN")]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))


# User-switchable result views (Java's BackofficeConformanceFixtures.SwitchableProductsListing):
# the listing offers table, list and cards (gridLayouts), the first one being the default.
class SwitchableProduct:
    name: str = ""
    category: str = ""
    price: float = 0.0

    def __init__(self, name="", category="", price=0.0):
        self.name, self.category, self.price = name, category, price


@ui("/conformance/grid-layouts")
@title("Products")
class SwitchableProductsListing(Listing[SwitchableProduct]):
    def search(self, request, http=None):
        rows = [SwitchableProduct("Desk", "Furniture", 199.0), SwitchableProduct("Lamp", "Lighting", 39.0)]
        return ListingData(rows, total_elements=len(rows), page_size=len(rows))

    def grid_layouts(self):
        return ["table", "list", "cards"]


@ui("/conformance/tree-title")
@title("Stock room")
class TreeTitlePage(ComponentTreeSupplier):
    """A tree that declares nothing but its title: the title is not dropped."""

    def component(self):
        return Text(id="note", text="Counted on Monday.")


@ui("/conformance/code")
@title("Code")
class CodePage:
    """Code as it is written, and the difference between two versions of it."""

    file: fl_component = FluentCode(
        id="file",
        file_name="src/rates.json",
        code='{\n  "hotel": "${state.hotel} <b>"\n}\n',
        line_numbers=True,
        first_line=41,
        line_action_id="comment",
    )
    change: fl_component = FluentCode(
        id="change", language="yaml", before="rooms: 120\n", code="rooms: 125\n", wrap_lines=True
    )

    @action()
    def comment(self):
        return Message.success("ok")


class City(str, Enum):
    palma = "palma"
    madrid = "madrid"


@ui("/conformance/code-review")
@title("Code review")
class CodeReviewPage(ComponentTreeSupplier):
    """A change under review: side by side, with a discussion and a form under the lines they are of."""

    comment: str = "Why?"

    def component(self):
        from mateu_ui.uidl import components as c

        return c.Code(
            id="change",
            before="rooms: 120\nbar: true\n",
            code="rooms: 125\nbar: true\nspa: true\n",
            side_by_side=True,
            line_action_id="note",
            notes=(
                c.CodeNote(line=2, end_line=3, side="after", content=c.CommentThread(
                    id="thread", comments=(c.Comment(author="Ana", text="Since when?"),))),
                c.CodeNote(line=1, end_line=1, side="before", content=c.VerticalLayout(id="draft", content=(
                    c.FormField(id="comment", field_id="comment", label="Comment", data_type="string", stereotype="textarea",
                                options_columns=0, slider_max=0),  # Java's builder says neither
                    c.Button(label="Add", action_id="add", color="normal"),
                ))),
                c.CodeNote(line=1),
            ),
        )

    @action
    def note(self):
        return self

    @action
    def add(self):
        return self


@ui("/conformance/app-context-default")
@app("Context default")
class ContextDefaultApp:
    """The option an application context selector starts with."""

    @app_context("City", default_value="madrid")
    def city(self) -> City:
        return City.madrid

    @menu_item("Home")
    def home(self):
        return None


@ui("/conformance/kanban-column-limit")
@title("Board")
class LimitedBoard:
    """A board whose column says how many cards it should hold."""

    board: fl_component = FluentKanban(
        id="board",
        columns=[FluentKanbanColumn(id="doing", title="Doing", limit=1), FluentKanbanColumn(id="done", title="Done")],
    )


@ui("/conformance/conversation")
@title("Conversation")
class ConversationPage:
    """A conversation: whose each message is, what it holds, and the box to write the next one."""

    talk: fl_component = FluentMessageList(
        id="talk",
        empty_text="Ask me",
        items=(
            FluentMessageListItem(id="q1", text="Plan my week", user_name="You", mine=True,
                                  actions=(FluentButton(label="Edit", action_id="edit", id="edit", color="normal"),)),
            FluentMessageListItem(text="${state.answer}", user_name="Assistant",
                                  content=(Text(text="A chart"),), writing=True),
        ),
        input=FluentMessageInput(action_id="send", placeholder="Ask", attachments=True, busy=True,
                                 stop_action_id="stop"),
    )

    @action
    def send(self):
        return Message("ok")

    @action
    def stop(self):
        return Message("ok")

    @action
    def edit(self):
        return Message("ok")


@ui("/conformance/side-panel")
@title("Side panel")
class SidePanelPage:
    """A side panel beside a page: its width, and the name that folds it where there is no room."""

    split: fl_component = fl.SplitLayout(
        id="split",
        master_width="18rem",
        master_label="Conversations",
        master=Text(text="Trip to Rome"),
        detail=FluentMessageInput(id="box", action_id="ask", text="Where is it?"),
    )

    @action
    def ask(self):
        return Message("ok")


@ui("/conformance/planning-hours")
@title("Planning by hours")
class PlanningHoursPage:
    """A planning board by hours: what is assigned to each vehicle, against the clock of a day."""

    board: fl_component = fl.PlanningBoard(
        id="board",
        from_=date(2027, 1, 4),
        slot_minutes=30,
        day_start=time(6, 0),
        day_end=time(22, 0),
        resources=(fl.PlanningResource("v1", "Van 1", "Vans"),),
        blocks=(fl.PlanningBlock(id="t1", resource_id="v1", start=date(2027, 1, 4),
                                 start_time=time(8, 10), end_time=time(8, 55), label="Transfer"),),
        move_action_id="move",
    )

    @action
    def move(self):
        return Message("ok")



from mateu_ui.uidl import toolbar as _toolbar  # noqa: E402
from mateu_ui.uidl.components import Button as _Button  # noqa: E402


@ui("/conformance/wizard-rules")
@title("Rules")
class RulesWizard(Wizard):
    """What a step declares (Java's RulesWizard): rules, a veto, a button of its own and one of the page."""

    kind: Annotated[str, Step(1)] = ""
    reason: Annotated[str, Step(1), Required(), Hidden("state.kind != 'x'")] = ""
    code: Annotated[str, Step(1), Disabled("state.kind == 'x'")] = ""
    check: Annotated[_Button, Step(1)] = _Button(label="Check it", action_id="checkIt")
    city: Annotated[str, Step(2)] = ""
    reference: Annotated[str, Step(3)] = ""

    def step_title(self, step):
        return {1: "First", 2: "Where"}.get(step, "Thanks")

    def check_it(self):
        return Message.success(f"Checked {self.kind}")

    @_toolbar("Help")
    def help(self):
        return Message.success("Help is on the way")

    def before_step_navigate(self, current, target):
        return self if self.kind == "stay" else None

    @wizard_completion_action("Join")
    def join(self):
        return None


CASES = [("wizard-rules", RulesWizard), ("wizard-rules-next", RulesWizard), ("wizard-rules-veto", RulesWizard), ("wizard-step-button", RulesWizard), ("wizard-toolbar-run", RulesWizard), ("chart", ChartPage), ("field-errors", FieldErrorsPage), ("side-panel", SidePanelPage), ("planning-hours", PlanningHoursPage), ("conversation", ConversationPage), ("code", CodePage), ("code-review", CodeReviewPage), ("tree-title", TreeTitlePage), ("app-context-default", ContextDefaultApp), ("kanban-column-limit", LimitedBoard), ("focus-command", FocusTill), ("allow-custom-value", Mail), ("fixed-rows-field", FixedRows), ("record-page-banner-buttons", OverdueStays), ("split-listing", SplitBooks), ("simple-form", SimpleForm), ("page-header", PageHeader), ("tabs", Tabs), ("zones", ZonedForm), ("zones-band", ZonedBandForm), ("money-field", MoneyField), ("banner", BannerPage), ("fab", FabPage), ("separator-text", SeparatorText), ("client-rules", ClientRules), ("static-view", StaticAbout), ("small-enum-radio", SmallEnumRadio), ("dashboard", DashboardPage), ("collection-detail", HotelCollection), ("collection-detail-tree", CatalogueTree), ("collection-detail-tree-view", CatalogueTree), ("app-in-code", AppInCode), ("app-in-code-full", AppInCodeFull), ("app-widgets", WidgetsApp), ("app-widget-supplier", WidgetSupplierApp), ("page-favicon", PageFavicon), ("validation", ValidatedForm), ("validation-text", ValidatedTextForm), ("validation-locked", LockedFieldsForm), ("validation-unless", LockedByPermissionForm), ("validation-read-only-view", ReadOnlyValidatedView), ("stereotypes", Stereotypes), ("multiline-field", MultilineFieldForm), ("lookup", LookupForm), ("tree-select", TreeSelectForm), ("notice", NoticePage), ("bulleted-list", BulletedListPage), ("app-context", ContextApp), ("app-header-actions", HeaderActionsApp), ("toc", TocPage), ("grid-field", GridField), ("status-list", StatusListPage), ("compact", CompactPage), ("page-suppliers", PageSuppliersPage), ("page-title", PageTitlePage), ("field-suppliers", FieldSuppliersForm), ("access-annotations", AccessAnnotations), ("crud", ProductsCrud), ("listing-filters", FilteredBooks), ("listing-navigable", NavigableBooks), ("listing-navigable-header", NavigableBooksWithHeader), ("listing-own-actions", OwnActionBooks), ("wizard-completed", CompletedSignUpWizard), ("crud-grouped", SalesCrud), ("listing-columns", MeasurementsListing), ("peer-nav", PeerNavPage), ("app-no-home-content", NoHomeApp), ("card-menu", CardMenuApp), ("app-extras", ExtrasApp), ("welcome-banner", WelcomeBannerPage), ("crud-search", ProductsCrud), ("wizard", SignUpWizard), ("rest-source", RestSourceForm), ("action-effects", ActionEffectsPage), ("drawer", DrawerPage), ("field-actions", FieldActionsForm), ("field-action-run", FieldActionsForm), ("multilingual-field", MultilingualFieldForm), ("dialog-placement", DialogPlacementPage), ("action-extras", ActionExtrasPage), ("app-branding", BrandedApp), ("app-back-link", BackLinkApp), ("section-options", SectionOptionsForm), ("crud-hidden-in", EmployeesCrud), ("crud-hidden-in-edit", EmployeesCrud), ("crud-hidden-in-new", EmployeesCrud), ("rejected-save", RejectedSaveForm), ("error-boundary", FailingActionPage), ("wizard-step-2", SignUpWizard), ("wizard-accordion", AccordionSignUpWizard), ("wizard-accumulative", AccumulativeSignUpWizard), ("crud-new", ProductsCrud), ("crud-edit", ProductsCrud), ("crud-view", ProductsCrud), ("generic-components", GenericComponentsPage), ("button-groups", ButtonGroupsPage), ("more-components", MoreComponentsPage), ("triggers", TriggersForm), ("field-help", FieldHelpForm), ("field-hints", FieldHintsPage), ("page-toolbar", PageToolbarForm), ("form-columns", FormColumnsForm), ("auto-save", AutoSaveForm), ("editable-view", ProfileView), ("editable-view-edit", ProfileView), ("foldout-detail", FoldoutDetailView), ("view-toolbar-button", ProductsWithViewButton), ("grid-field-detail", GridFieldDetail), ("grid-field-in-place", GridFieldInPlace), ("fluent-crudl-options", FluentCrudlOptionsPage), ("crud-hidden-constraints-edit", SeatsCrud), ("crud-hidden-constraints-new", SeatsCrud), ("hero-search-filters", HeroBooks), ("inline-form", InlineForm), ("inline-form-action", InlineForm), ("nested-lookup", NestedLookupForm), ("page-no-breadcrumbs", PageNoBreadcrumbs), ("page-breadcrumbs", PageBreadcrumbs), ("page-back-link-chain", BackLinkChainTab), ("definition-actions", YamlCase), ("definition-triggers", YamlCase), ("definition-proxied-listing", YamlCase), ("definition-proxied-bulk", YamlCase), ("app-source-proxied", YamlCase), ("app-source-no-such-role", YamlCase), ("bulk-actions", BulkProductsCrud), ("bulk-actions-listing", BulkBooks), ("audit-history", AuditedPrices), ("audit-history-dialog", AuditedPrices), ("audit-history-search", AuditedPrices), ("bulk-actions-unlabeled", UnlabeledBulkBooks), ("wizard-completion-error", RefusedSignUpWizard), ("definition-path-params", YamlCase), ("definition-path-params-seeded", YamlCase), ("crud-nested-form", PurchaseOrdersCrud), ("crud-nested-form-action", PurchaseOrder), ("inline-form-rules", InlineFormRules), ("page-back-link-chain-nested", BackLinkChainDeliveryTab), ("page-back-link-code-shell", BackLinkChainTab), ("routed-tabs-master", RtCustomerMaster), ("routed-tabs-master-on-tab", RtCustomerMaster), ("routed-tabs-hidden-tab", RtCustomerMaster), ("routed-tabs-default-child", RtSupplierMaster), ("routed-tabs-tab", RtOrdersTab), ("routed-tabs-segment-tab", RtNotesTab), ("routed-tabs-keys", RtVcnPage), ("routed-tabs-key-in-url", RtVcnPage), ("routed-tabs-deep-link", RtCustomerMaster), ("routed-tabs-crud-listing", RtAccountOrders), ("routed-tabs-crud-search", RtAccountOrders), ("routed-tabs-crud-new", RtAccountOrders), ("subresource-page", RtVcnDetail), ("subresource-only", RtOnlySubnets), ("subresource-inline-trap", RtInlineTrap), ("subresource-listing", RtSubnets), ("subresource-search", RtSubnets), ("page-decorations", PageDecorationsPage), ("page-decorations-supplied", SuppliedDecorationsPage), ("tab-shortcuts", TabShortcuts), ("tones", Tones), ("key-figures", KeyFiguresPage), ("tabs-in-sections", TabsInSections), ("listing-column-options", ShipmentsListing), ("listing-mapped-values", TicketsListing), ("crud-generated-new", CasesCrud), ("crud-generated-edit", CasesCrud), ("wizard-labels", LabelledWizard), ("island-data", IslandDataPage), ("app-fabs", FabApp), ("fab-style", StyledFabPage), ("field-decorations", FieldDecorations), ("class-rules", ClassRulesForm), ("banner-options", BannerOptionsPage), ("yaml-partial", YamlCase), ("yaml-component-ref", YamlCase), ("yaml-field-types", YamlCase), ("yaml-template", YamlCase), ("yaml-eyes-only", YamlCase), ("yaml-environment", YamlCase), ("yaml-menus-buttons", YamlCase), ("yaml-slot-layouts", YamlCase), ("yaml-layout-attributes", YamlCase), ("yaml-display-components", YamlCase), ("yaml-form-field-attributes", YamlCase), ("trail-deep-path", YamlCase), ("app-page-width", YamlCase), ("action-tree", ActionTreePage), ("action-tree-refused", ActionTreePage), ("nested-tab-keys", NtHotel), ("nested-form-action-deep", NtHotel), ("matrix-selection", InventoryStripPage), ("matrix-selection-action", InventoryStripPage), ("matrix-editor", AllotmentPage), ("matrix-editor-save", AllotmentPage), ("matrix-spreadsheet", RatesSheetPage), ("dense-header-bulk-bar", DenseHeaderOrder), ("dense-header-bulk-bar-action", DenseHeaderOrder), ("dense-header-bulk-bar-refused", DenseHeaderOrder), ("bulk-bar-listing", BulkBarBooks), ("lazy-tab", W1Hotel), ("bound-dialog", W1Hotel), ("record-edit-in-place", InPlaceProductsCrud), ("density-app", YamlCase), ("cell-icons-tones", WaveShipmentsListing), ("group-span", OrderItemsListing), ("summary-band", PaymentsListing), ("status-field", ShipmentStatusForm), ("lookup-column", MembersListing), ("lookup-column-search", MembersListing), ("bar-cells", TraceListing), ("bar-cells-search", TraceListing), ("listing-frozen-columns", WideOrdersListing), ("grid-layouts", SwitchableProductsListing), ("matrix-layers", StockLayersPage), ("matrix-layers-save", StockLayersPage), ("matrix-layers-window", StockLayersPage), ("matrix-selection-action-parameters", InventoryStripPage), ("action-panel-inline", LinkCloudPage), ("action-panel-overlay", ActionPanelOverlayPage), ("calendar-views", CalendarViewsPage)]


@ui("/conformance/side-panel")
@title("Side panel")
class SidePanelPage:
    """A side panel beside a page: its width, and the name that folds it where there is no room."""

    split: fl_component = fl.SplitLayout(
        id="split",
        master_width="18rem",
        master_label="Conversations",
        master=Text(text="Trip to Rome"),
        detail=FluentMessageInput(id="box", action_id="ask", text="Where is it?"),
    )

    @action
    def ask(self):
        return Message("ok")


@ui("/conformance/planning-hours")
@title("Planning by hours")
class PlanningHoursPage:
    """A planning board by hours: what is assigned to each vehicle, against the clock of a day."""

    board: fl_component = fl.PlanningBoard(
        id="board",
        from_=date(2027, 1, 4),
        slot_minutes=30,
        day_start=time(6, 0),
        day_end=time(22, 0),
        resources=(fl.PlanningResource("v1", "Van 1", "Vans"),),
        blocks=(fl.PlanningBlock(id="t1", resource_id="v1", start=date(2027, 1, 4),
                                 start_time=time(8, 10), end_time=time(8, 55), label="Transfer"),),
        move_action_id="move",
    )

    @action
    def move(self):
        return Message("ok")


_LOADS = "parts and columns that load after the page: not ported yet"

#: The cases of a feature this port does not have yet, each reported as skipped with its reason.
PENDING: dict[str, str] = {
    "form-grid-row-action": "row buttons (ColumnAction) in a list's rows: not ported yet",
    "deferred-card": _LOADS,
    "deferred-column": _LOADS,
    "deferred-column-batch": _LOADS,
    "deferred-column-stale": _LOADS,
    "deferred-hidden": _LOADS,
    "deferred-yaml-page": _LOADS,
}


@pytest.mark.parametrize("case", [pytest.param(c, marks=pytest.mark.skip(reason=f"pending: {why}")) for c, why in PENDING.items()])
def test_pending_case(case):
    raise AssertionError(case)


def test_every_case_of_the_corpus_is_wired():
    # a case directory missing here would be a spec this port silently never checks
    wired = {case for case, _ in CASES}
    assert not wired & PENDING.keys(), "ported: take it out of PENDING"
    assert {d.name for d in CORPUS.iterdir() if d.is_dir()} == wired | PENDING.keys()


@pytest.mark.parametrize("case,view", CASES)
def test_the_corpus_exists_for_every_case(case, view):
    assert (CORPUS / case / "expected.json").is_file(), (
        f"no golden for '{case}' — generate it from the Java reference "
        f"(see conformance/README.md)"
    )


@pytest.mark.parametrize("case,view", CASES)
def test_python_renders_a_page_for_every_case(case, view):
    # The floor: whatever the shape differences, the port must answer each case with a page.
    rendered = actual(view, case if view is YamlCase else None)
    assert rendered.get("appData" if case in PROXY_ANSWERS else "fragments"), f"'{case}' produced no answer"


#: The ONLY cases allowed to differ from the corpus, each with the precise reason. A case listed
#: here is xfail(strict=True): the day it starts matching, the suite fails until it is removed from
#: this list — so the list can only shrink. Any case NOT listed must match, or the suite fails.
#: Every reason here is a defect of the Java GOLDEN, not of the port (the goldens are regenerated
#: from Java by another stream; this port does not edit them).
KNOWN_DIVERGENCES: dict[str, str] = {}


def _cases_with_known_divergences():
    out = []
    for case, view in CASES:
        reason = KNOWN_DIVERGENCES.get(case)
        marks = [pytest.mark.xfail(strict=True, reason=reason)] if reason else []
        out.append(pytest.param(case, view, marks=marks, id=case))
    return out


def test_the_allow_list_names_only_real_cases():
    assert set(KNOWN_DIVERGENCES) <= {case for case, _ in CASES}


@pytest.mark.parametrize("case,view", _cases_with_known_divergences())
def test_python_matches_the_corpus(case, view):
    mine, theirs = actual(view, case), expected(case)
    assert mine == theirs, (
        f"'{case}': the Python wire differs from the corpus (conformance/cases/{case}). Close the "
        f"divergence in the port — or, if the Java golden itself is wrong, add the case to "
        f"KNOWN_DIVERGENCES with the precise reason. Never regenerate a golden to match a port."
    )


@pytest.mark.parametrize("stale_first", [True, False])
def test_the_flattened_keys_win_over_the_stale_nested_copies_a_client_sends_beside_them(stale_first):
    """The web client sends, for a 3-level record, stale NESTED copies at every prefix beside the
    flattened key the user edited: the edited key wins whatever the key order (Java's
    DeepNestingSyncTest.theFlattenedKeysWinOverTheStaleNestedCopiesAClientSendsBesideThem)."""
    stale = {
        "conditions": {"prices-season": "", "prices": {"season": ""}, "offers": "none"},
        "conditions-prices": {"season": ""},
    }
    edited = {
        "id": "42",
        "name": "Hotel 42",
        "conditions-offers": "none",
        "conditions-prices-season": "Low",
        "conditions-prices-rates": [{"code": "BAR", "price": 120}, {"code": "NRF", "price": 99}],
        "conditions-prices-rates_selected_items": [{"code": "NRF", "price": 99}],
    }
    state = {**stale, **edited} if stale_first else {**edited, **stale}
    inc = SyncHandler(MateuRegistry(MODULE), rest_sources=RestSourceRegistry(file=None)).handle(
        RunActionRq(
            route="/conformance/nested/hotel/42",
            action_id="nested-form-action-conditions-prices-applyRate",
            component_state=state,
            server_side_type=type_name(NtHotel),
        )
    )
    assert [m.text for m in inc.messages] == ["Applied [NRF] in Low"]
