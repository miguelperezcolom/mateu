"""Golden-JSON tests for the UX-pattern components (dashboard, foldout, hero, empty state,
skeleton, gantt) and the declarative archetypes — the wire shape must match the Java backend's
MetricCardDto / ScoreboardDto / DashboardPanelDto / DashboardLayoutDto / FoldoutLayoutDto /
HeroSectionDto / EmptyStateDto / SkeletonDto / GanttDto serialization."""

import sys
from datetime import date
from pathlib import Path
from typing import Annotated

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Aside,
    ComponentTreeSupplier,
    Dashboard,
    Foldout,
    ItemOverview,
    Message,
    Panel,
    Welcome,
    title,
    ui,
)
from mateu_ui.uidl.components import (  # noqa: E402
    AddOn,
    AddOnPicker,
    Anchor,
    Button,
    Calendar,
    ChipItem,
    EntityHeader,
    Fact,
    FoldoutNavigation,
    Ledger,
    LedgerLine,
    Meter,
    OfferCard,
    PaymentMethod,
    PaymentPicker,
    ProcessItem,
    ProcessMonitor,
    QueueGroup,
    QueueItem,
    ResourceGrid,
    ResourceItem,
    StatusItem,
    StatusList,
    TaskProgress,
    TaskQueue,
    CalendarEvent,
    CalloutCard,
    Comment,
    CommentThread,
    Checklist,
    ChecklistItem,
    ComparisonCard,
    EmptyState,
    Feature,
    FeatureGrid,
    Faq,
    FaqItem,
    FileItem,
    FileList,
    Funnel,
    FunnelStage,
    HeatCell,
    Heatmap,
    Gantt,
    GanttTask,
    HeroSection,
    Kanban,
    KanbanCard,
    KanbanColumn,
    MetricCard,
    OrgChart,
    OrgNode,
    PlanningBlock,
    PlanningBoard,
    PlanningResource,
    PricingPlan,
    PricingTable,
    ProgressSteps,
    Stat,
    ProgressStep,
    Timeline,
    TimelineItem,
    Testimonial,
    Testimonials,
    TrendChart,
    MetricTrend,
    Skeleton,
    SkeletonVariant,
    Text,
)


@ui("sales-dashboard")
@title("Sales dashboard")
class SalesDashboard(Dashboard):
    revenue: MetricCard = MetricCard(
        title="Revenue",
        value="1.2",
        unit="M€",
        trend=MetricTrend.up,
        trend_label="+12% vs last month",
        icon="chart",
        description="Total invoiced",
        action_id="openRevenue",
        timeframe="Last 7 days",
        lower_is_better=True,
    )
    tickets: MetricCard = MetricCard(title="Open tickets", value="42", trend=MetricTrend.down)
    plan: Annotated[Gantt, Panel("Plan", subtitle="Q3", col_span=2, row_span=1)] = Gantt(
        tasks=(
            GanttTask(
                id="t1",
                title="Design",
                start=date(2026, 7, 1),
                end=date(2026, 7, 15),
                progress=60.0,
                color="#3366cc",
            ),
        )
    )
    note: Text = Text(text="Updated hourly")

    def open_revenue(self) -> Message:
        return Message("Drilling into revenue")


@ui("reorderable-dashboard")
class ReorderableDashboard(Dashboard):
    arrivals: Annotated[Text, Panel("Arrivals")] = Text(text="12", id="arr")
    departures: Annotated[Text, Panel("Departures")] = Text(text="9", id="dep")

    def reorderable(self) -> bool:
        return True


@ui("fixed-dashboard")
class FixedDashboard(Dashboard):
    arrivals: Annotated[Text, Panel("Arrivals")] = Text(text="12", id="arr")


@ui("project-plan")
@title("Project plan")
class ProjectPlan(ComponentTreeSupplier):
    def component(self):
        return Gantt(
            id="plan",
            tasks=(
                GanttTask(id="a", title="Analysis", start=date(2026, 1, 1), end=date(2026, 2, 1)),
                GanttTask(
                    id="b",
                    title="Build",
                    start=date(2026, 2, 1),
                    end=date(2026, 5, 1),
                    progress=25.5,
                    color="#cc0000",
                ),
            ),
        )


@ui("planning")
@title("Room planning")
class PlanningPage(ComponentTreeSupplier):
    """The planning board / tape chart (Java: PlanningBoardSyncTest's fixture)."""

    def component(self):
        return PlanningBoard(
            id="tape",
            from_=date(2026, 8, 1),
            to=date(2026, 8, 21),
            resources=(
                PlanningResource(
                    id="101",
                    label="Room 101",
                    group="Floor 1",
                    attributes=("STD", "Clean"),
                    icon="vaadin:star",
                ),
                PlanningResource(id="102", label="Room 102", group="Floor 1"),
                PlanningResource(id="201", label="Room 201", group="Floor 2"),
            ),
            blocks=(
                PlanningBlock(
                    id="b1",
                    resource_id="101",
                    start=date(2026, 8, 3),
                    end=date(2026, 8, 7),
                    label="Ada Lovelace",
                    color="#3b82f6",
                    status="confirmed",
                    icon="vaadin:star",
                    summary="Ada Lovelace\n3 → 7 Aug · BAR",
                ),
                PlanningBlock(
                    id="b2",
                    resource_id="201",
                    start=date(2026, 8, 5),
                    end=date(2026, 8, 12),
                    label="Grace Hopper",
                ),
            ),
            move_action_id="moveBooking",
            select_action_id="openBooking",
            attribute_columns=("Type", "Status"),
            resize_action_id="resizeBooking",
            open_action_id="editBooking",
            range_select_action_id="newBooking",
        )

    # plain methods: the board referencing them is what advertises them
    def move_booking(self):
        return None

    def open_booking(self):
        return None


@ui("kanban-move")
@title("Tasks")
class MovableBoard(ComponentTreeSupplier):
    """A movable, live board (Java: KanbanMoveSyncTest's fixtures)."""

    def component(self):
        from mateu_ui.uidl.rest_sources import RestDataSource as UidlSource

        return Kanban(
            id="live",
            columns=(
                KanbanColumn(id="backlog", title="Backlog", color="#6b7280"),
                KanbanColumn(id="done", title="Done"),
            ),
            move_action_id="moveTask",
            rows_source=UidlSource(url="/api/tasks", items_path="content"),
            column_field="status",
            card=KanbanCard(id="${row.id}", title="${row.title}", badge="${row.priority}", color="${row.priority}"),
            card_colors={"urgent": "#dc2626"},
            card_route="tasks/${row.id}",
            order_field="rank",
        )

    # a plain method: the board naming it is what advertises it
    def move_task(self):
        return None


@ui("sprint-board")
@title("Sprint board")
class SprintBoard(ComponentTreeSupplier):
    def component(self):
        return Kanban(
            id="board",
            columns=(
                KanbanColumn(
                    id="todo",
                    title="To do",
                    color="#94a3b8",
                    cards=(KanbanCard(id="c1", title="Task A", badge="3"),),
                ),
                KanbanColumn(
                    id="doing",
                    title="Doing",
                    cards=(
                        KanbanCard(
                            id="c2", title="Task B", description="in flight", action_id="openCard"
                        ),
                    ),
                ),
            ),
        )


@ui("activity")
@title("Activity")
class ActivityFeed(ComponentTreeSupplier):
    def component(self):
        return Timeline(
            id="feed",
            items=(
                TimelineItem(id="e1", title="Order placed", timestamp="09:00", icon="cart"),
                TimelineItem(
                    id="e2",
                    title="Shipped",
                    description="Tracking #ABC",
                    timestamp="14:20",
                    color="#10b981",
                    action_id="openShipment",
                ),
            ),
        )


@ui("checkout")
@title("Checkout")
class CheckoutProgress(ComponentTreeSupplier):
    def component(self):
        return ProgressSteps(
            id="progress",
            steps=(
                ProgressStep(id="s1", title="Cart", status="done"),
                ProgressStep(id="s2", title="Payment", description="in progress", status="current"),
                ProgressStep(id="s3", title="Done", status="upcoming"),
            ),
        )


@ui("kpi")
@title("KPI")
class KpiStat(ComponentTreeSupplier):
    def component(self):
        return Stat(
            id="mrr",
            label="MRR",
            value="48.2",
            unit="k",
            delta="+7.4%",
            trend="up",
            spark=(30.0, 32.0, 31.0, 35.0, 40.0, 42.0, 48.0),
            action_id="openMrr",
            lower_is_better=True,
        )


@ui("team-calendar")
@title("Team calendar")
class TeamCalendar(ComponentTreeSupplier):
    def component(self):
        return Calendar(
            id="cal",
            month=date(2026, 3, 1),
            events=(
                CalendarEvent(id="ev1", title="Kickoff", date=date(2026, 3, 4), color="#3b82f6"),
                CalendarEvent(id="ev2", title="Launch", date=date(2026, 3, 20), action_id="openEvent"),
            ),
        )


@ui("pricing")
@title("Pricing")
class PricingPlans(ComponentTreeSupplier):
    def component(self):
        return PricingTable(
            id="pricing",
            plans=(
                PricingPlan(
                    id="free", name="Free", price="0", period="/mo",
                    features=("1 project",), cta_label="Start", action_id="choosePlan",
                ),
                PricingPlan(
                    id="pro", name="Pro", price="29", period="/mo", featured=True,
                    features=("Unlimited projects", "Priority support"),
                    cta_label="Go Pro", action_id="choosePlan",
                ),
            ),
        )


@ui("onboarding")
@title("Onboarding")
class OnboardingChecklist(ComponentTreeSupplier):
    def component(self):
        return Checklist(
            id="check",
            title="Onboarding",
            items=(
                ChecklistItem(id="a", label="Create account", done=True),
                ChecklistItem(id="b", label="Invite team", action_id="toggleStep"),
            ),
        )


@ui("month-comparison")
@title("Comparison")
class MonthComparison(ComponentTreeSupplier):
    def component(self):
        return ComparisonCard(
            id="compare",
            title="This month vs last",
            left_label="Last month",
            left_value="€38k",
            right_label="This month",
            right_value="€48k",
            delta="+26%",
            trend="up",
        )


@ui("attachments")
@title("Attachments")
class Attachments(ComponentTreeSupplier):
    def component(self):
        return FileList(
            id="files",
            files=(
                FileItem(name="report.pdf", size="2.4 MB", type="pdf", url="/dl/report.pdf"),
                FileItem(name="logo.png", size="120 KB", type="image", action_id="openFile"),
            ),
        )


@ui("ticket")
@title("Ticket")
class TicketDiscussion(ComponentTreeSupplier):
    def component(self):
        return CommentThread(
            id="thread",
            comments=(
                Comment(
                    id="c1", author="Ada", text="Looks good.", timestamp="2h",
                    replies=(Comment(id="c2", author="Alan", text="Agreed."),),
                ),
            ),
        )


@ui("upgrade")
@title("Upgrade")
class UpgradeCallout(ComponentTreeSupplier):
    def component(self):
        return CalloutCard(
            id="callout",
            theme="success",
            icon="🎉",
            title="You're all set",
            description="Your workspace is ready.",
            cta_label="Open it",
            action_id="openWorkspace",
        )


@ui("help")
@title("Help")
class HelpFaq(ComponentTreeSupplier):
    def component(self):
        return Faq(
            id="faq",
            items=(
                FaqItem(question="Is it free?", answer="There is a free tier.", open=True),
                FaqItem(question="Can I self-host?", answer="Yes."),
            ),
        )


@ui("voices")
@title("Voices")
class CustomerVoices(ComponentTreeSupplier):
    def component(self):
        return Testimonials(
            id="testimonials",
            items=(
                Testimonial(quote="Shipped in a day.", author="Ada", role="CTO", avatar="👩", rating=5),
                Testimonial(quote="Solid.", author="Alan", rating=4),
            ),
        )


@ui("features")
@title("Features")
class ProductFeatures(ComponentTreeSupplier):
    def component(self):
        return FeatureGrid(
            id="features",
            columns=3,
            features=(
                Feature(icon="⚡", title="Fast", description="Blazing quick", action_id="openFeature"),
                Feature(icon="🔒", title="Secure", description="Locked down"),
            ),
        )


@ui("revenue-trend")
@title("Revenue trend")
class RevenueTrend(ComponentTreeSupplier):
    def component(self):
        return TrendChart(
            id="trend",
            title="Revenue",
            values=(10.0, 14.0, 12.0, 18.0, 22.0),
            labels=("Jan", "Feb", "Mar", "Apr", "May"),
            color="#10b981",
            area=True,
        )


@ui("conversion")
@title("Conversion")
class ConversionFunnel(ComponentTreeSupplier):
    def component(self):
        return Funnel(
            id="funnel",
            stages=(
                FunnelStage(label="Visits", value=1000),
                FunnelStage(label="Signups", value=400, color="#8b5cf6"),
                FunnelStage(label="Paid", value=120),
            ),
        )


@ui("activity")
@title("Activity")
class ActivityHeatmap(ComponentTreeSupplier):
    def component(self):
        return Heatmap(
            id="heat",
            cells=(
                HeatCell(date=date(2026, 3, 1), value=2),
                HeatCell(date=date(2026, 3, 2), value=5, label="5 commits"),
            ),
        )


@ui("org")
@title("Org")
class CompanyOrg(ComponentTreeSupplier):
    def component(self):
        return OrgChart(
            id="org",
            root=OrgNode(
                id="ceo", title="Ada", subtitle="CEO", action_id="openPerson",
                children=(
                    OrgNode(id="cto", title="Alan", subtitle="CTO"),
                    OrgNode(id="cfo", title="Grace", subtitle="CFO"),
                ),
            ),
        )


@ui("booking")
@title("Booking")
class BookingFoldout(Foldout):
    overview: Text = Text(text="Booking ABC123")
    guests: Annotated[Text, Panel("Guests", subtitle="2 adults", icon="users")] = Text(text="Ada, Alan")
    payments: Annotated[Text, Panel("Payments", open=False)] = Text(text="Paid in full")

    def header_badges(self) -> list[str]:
        return ["Confirmed", "12-19 Aug"]

    def navigation_header(self):
        return FoldoutNavigation(
            title="Booking",
            parent_label="Bookings",
            parent_action_id="goParent",
            previous_action_id="prev",
            next_action_id="next",
        )

    def overview_edit_action_id(self) -> str | None:
        return "editOverview"


@ui("booking-h")
@title("Booking H")
class BookingFoldoutHorizontal(Foldout):
    overview: Text = Text(text="Booking ABC123")
    guests: Annotated[Text, Panel("Guests")] = Text(text="Ada, Alan")

    def orientation(self) -> str:
        return "horizontal"


@ui("product")
@title("Product")
class ProductOverview(ItemOverview):
    key_info: Text = Text(text="SKU-1")
    specs: Annotated[Text, Panel("Specs")] = Text(text="Specs here")
    stock: Annotated[Text, Panel("Stock")] = Text(text="Stock here")


@ui("welcome")
@title("Welcome")
class WelcomeDemo(Welcome):
    cta: Button = Button(label="Get started", action_id="getStarted")
    empty: Annotated[EmptyState, Panel("Inbox")] = EmptyState(
        icon="inbox",
        title="Nothing here yet",
        description="Create your first item",
        action_id="create",
        action_label="Create",
    )
    loading: Annotated[Skeleton, Panel("Loading")] = Skeleton(variant=SkeletonVariant.card, count=3)

    def hero_title(self) -> str:
        return "Welcome!"

    def hero_subtitle(self) -> str:
        return "Get going in minutes"

    def hero_image(self) -> str:
        return "https://example.com/hero.png"

    def get_started(self) -> Message:
        return Message("Off we go")


@ui("entity-header")
@title("Entity header")
class GuestHeader(ComponentTreeSupplier):
    def component(self):
        return EntityHeader(
            id="entityHeader",
            title="María Fernández",
            badges=(ChipItem(label="PLATINUM", color="contrast"),),
            subtitle="Ocean Suite · 30 Apr → 07 May · 7N · 2pax · All Inclusive",
            facts=(
                Fact(label="TOTAL RESERVA", value="€ 4.890,00"),
                Fact(label="AGENCIA", value="TUI Group · TUI Magic Life"),
            ),
            metric_label="FIDELIDAD",
            metric_value="48.500",
            metric_caption="23 estancias",
        )


@ui("stay-with-company")
@title("Stay")
class StayWithCompany(ComponentTreeSupplier):
    """A fact carrying an action (Java: EntityHeaderFactActionSyncTest): the pencil next to EMPRESA."""

    def component(self):
        return EntityHeader(
            id="stay",
            title="María Fernández",
            facts=(
                Fact(label="TOTAL RESERVA", value="€ 4.890,00"),
                Fact(
                    label="EMPRESA",
                    value="Acme Corporation Ltd",
                    action_id="changeCompany",
                    action_label="Cambiar empresa",
                    parameters={"stayId": "S-1"},
                ),
            ),
        )

    def change_company(self) -> Message:
        return Message("company drawer")


@ui("balance-meter")
@title("Balance meter")
class BalanceMeter(ComponentTreeSupplier):
    def component(self):
        return Meter(
            id="meter",
            label="BALANCE ACTUAL",
            value=1240.0,
            max=1800.0,
            unit="€",
            caption="69% de la preautorización consumido",
            warn_at=1440.0,
            danger_at=1710.0,
        )


@ui("pax-progress")
@title("Pax progress")
class PaxProgress(ComponentTreeSupplier):
    def component(self):
        return TaskProgress(
            id="taskProgress",
            label="Reserva con 4 pax. Registrar huéspedes adicionales.",
            total=4,
            done=1,
            action_label="Añadir siguiente pax",
            action_id="addPax",
        )


@ui("incidents")
@title("Incidents")
class Incidents(ComponentTreeSupplier):
    def component(self):
        return StatusList(
            id="statusList",
            items=(
                StatusItem(
                    id="ac",
                    icon="🌡",
                    title="Aire acondicionado con ruido",
                    description="Habitación 901 · Reportado 28 Apr · Mantenimiento avisado",
                    status="En curso",
                    status_color="normal",
                ),
                StatusItem(
                    id="key",
                    icon="🔑",
                    title="Grabar llave / pulsera",
                    description="Complemento de llave digital",
                    action_label="Grabar",
                    action_id="encodeKey",
                ),
                StatusItem(
                    id="ses",
                    icon="✓",
                    title="Parte viajeros (SES)",
                    description="Se enviará automáticamente al confirmar el check-in",
                    status="Automático",
                    status_color="success",
                ),
            ),
        )


@ui("departures")
@title("Departures")
class Departures(ComponentTreeSupplier):
    def component(self):
        return TaskQueue(
            id="taskQueue",
            action_id="openGuest",
            groups=(
                QueueGroup(
                    label="En hotel · late check-out primero",
                    items=(
                        QueueItem(
                            id="1108",
                            title="Carlos Mendoza",
                            caption="Hab 1108 · 7N",
                            badges=(ChipItem(label="LATE · 18:00", color="warning"),),
                            selected=True,
                        ),
                    ),
                ),
                QueueGroup(
                    label="Salida pendiente",
                    items=(
                        QueueItem(
                            id="901",
                            title="Sophie Laurent",
                            caption="Hab 901",
                            badges=(ChipItem(label="GOLD", color="contrast"),),
                            action_label="Check-out",
                            action_id="checkOut",
                        ),
                    ),
                ),
            ),
        )


@ui("room-picker")
@title("Room picker")
class RoomPicker(ComponentTreeSupplier):
    def component(self):
        return ResourceGrid(
            id="resourceGrid",
            action_id="pickRoom",
            columns=4,
            recommended_label="RECOMENDADA",
            items=(
                ResourceItem(
                    id="1201",
                    title="1201",
                    subtitle="Ocupada",
                    status_label="Sucia",
                    status_color="contrast",
                    disabled=True,
                ),
                ResourceItem(
                    id="1204",
                    title="1204",
                    subtitle="Ocean Suite",
                    status_label="Inspeccionada",
                    status_color="success",
                    recommended=True,
                    selected=True,
                ),
                ResourceItem(
                    id="1206",
                    title="1206",
                    subtitle="Libre",
                    status_label="Limpia",
                    status_color="success",
                    note="Ducha averiada",
                    note_color="error",
                ),
            ),
        )


@ui("upgrade-offer")
@title("Upgrade offer")
class UpgradeOffer(ComponentTreeSupplier):
    def component(self):
        return OfferCard(
            id="offerCard",
            tag="UPGRADE DISPONIBLE",
            title="Master Oceanfront Suite",
            subtitle="Planta 14 · Primera línea",
            image="https://example.com/suite.jpg",
            features=("68 m²", "Vista mar frontal", "Terraza + jacuzzi", "Sofá lounge"),
            price_label="+ € 65 / noche",
            action_label="Mejorar a esta habitación",
            action_id="upgrade",
            added=True,
            added_label="✓ Upgrade añadido",
        )


@ui("extras")
@title("Extras")
class Extras(ComponentTreeSupplier):
    def component(self):
        return AddOnPicker(
            id="addOnPicker",
            total_label="Añadidos",
            currency="€",
            action_id="extrasChanged",
            items=(
                AddOn(
                    id="allinc",
                    icon="🍹",
                    title="Paquete All Inclusive",
                    description="Todo incluido · 7 noches · 2 pax",
                    price=343.0,
                    unit="estancia",
                ),
                AddOn(
                    id="parking",
                    icon="🅿",
                    title="Parking",
                    description="Cubierto · Vigilancia 24h",
                    included_label="Incluido Platinum",
                ),
                AddOn(
                    id="late",
                    icon="🕕",
                    title="Late check-out",
                    description="Hasta las 18:00h",
                    price=40.0,
                    added=True,
                ),
            ),
        )


@ui("folio")
@title("Folio")
class Folio(ComponentTreeSupplier):
    def component(self):
        return Ledger(
            id="ledger",
            currency="€",
            total_label="Total",
            lines=(
                LedgerLine(concept="Alojamiento x7 noches", amount=1540.0),
                LedgerLine(
                    concept="All Inclusive Package", included=True, included_label="Incluido"
                ),
                LedgerLine(concept="Descuento Platinum -10%", amount=-154.0),
            ),
            total=1710.5,
        )


@ui("payment")
@title("Payment")
class Payment(ComponentTreeSupplier):
    def component(self):
        return PaymentPicker(
            id="paymentPicker",
            action_id="confirmPayment",
            methods=(
                PaymentMethod(id="card", label="Tarjeta"),
                PaymentMethod(id="cash", label="Efectivo"),
                PaymentMethod(id="points", label="Puntos"),
            ),
            selected="card",
            context_label="PREAUTORIZADO",
            context_value="€ 1.800,00",
            confirm_label="Confirmar — € 1.710,50",
        )


@ui("automations")
@title("Automations")
class Automations(ComponentTreeSupplier):
    def component(self):
        return ProcessMonitor(
            id="processMonitor",
            items=(
                ProcessItem(
                    id="credit",
                    name="Facturación a Crédito",
                    systems=("OHIP", "OIC", "Voxel"),
                    ok=847,
                    warnings=6,
                    errors=0,
                    status="warning",
                    action_label="Solucionar",
                    action_id="fixCredit",
                ),
                ProcessItem(
                    id="sales",
                    name="Comercializadora",
                    systems=("OHIP", "ERP Fusion A/R"),
                    ok=418,
                    warnings=0,
                    errors=0,
                    status="ok",
                ),
            ),
        )


@ui("links")
@title("Links")
class LinksView(ComponentTreeSupplier):
    def component(self):
        return Anchor(id="docs", text="Open the docs", url="https://mateu.io/docs", target="_blank")


MODULE = sys.modules[__name__]


def handler() -> SyncHandler:
    return SyncHandler(MateuRegistry(MODULE))


def render(view_cls) -> dict:
    inc = handler().handle(RunActionRq(server_side_type=type_name(view_cls)))
    return inc.model_dump(by_alias=True, mode="json")


def page_children(doc) -> list:
    component = doc["fragments"][0]["component"]
    assert component["type"] == "ServerSide"
    first = component["children"][0]
    # A ComponentTreeSupplier view (Dashboard/Foldout/archetypes/fluent trees) renders its tree
    # DIRECTLY under the ServerSide — no Page wrapper, no SetWindowTitle (Java parity). A reflected
    # @UI form view still wraps its content in a Page. Return the content children either way.
    if first.get("metadata", {}).get("type") == "Page":
        return first["children"]
    return component["children"]


def find(children, meta_type):
    return [c for c in children if c["metadata"]["type"] == meta_type]


def test_dashboard_archetype_emits_scoreboard_panels_and_gantt():
    doc = render(SalesDashboard)
    (layout,) = page_children(doc)
    assert layout["metadata"] == {"type": "ResponsiveGrid", "gridTemplateColumns": None, "gap": None, "colSpans": None, "stackBelow": None, "gridTemplateAreas": None, "stickyAreas": None, "reorderable": False}

    scoreboard, panel, note = layout["children"]

    # Consecutive MetricCards grouped into a Scoreboard band.
    assert scoreboard["metadata"] == {"type": "Scoreboard"}
    card1, card2 = scoreboard["children"]
    assert card1["metadata"] == {
        "type": "MetricCard",
        "title": "Revenue",
        "value": "1.2",
        "unit": "M€",
        "trend": "up",
        "trendLabel": "+12% vs last month",
        "icon": "chart",
        "description": "Total invoiced",
        "actionId": "openRevenue",
        "timeframe": "Last 7 days",
        "lowerIsBetter": True,
    }
    assert card2["metadata"]["trend"] == "down"
    assert card2["metadata"]["timeframe"] is None
    assert card2["metadata"]["lowerIsBetter"] is None
    assert card2["metadata"]["actionId"] is None

    # Panel(...)-annotated field becomes a titled DashboardPanel tile wrapping its content.
    assert panel["metadata"] == {
        "type": "DashboardPanel",
        "title": "Plan",
        "subtitle": "Q3",
        "colSpan": 2,
        "rowSpan": 1,
    }
    assert panel["id"] == "plan"
    (gantt,) = panel["children"]
    assert gantt["metadata"] == {
        "type": "Gantt",
        "tasks": [
            {
                "id": "t1",
                "title": "Design",
                "start": "2026-07-01",
                "end": "2026-07-15",
                "progress": 60.0,
                "color": "#3366cc",
            }
        ],
        "onTaskSelectionActionId": None,
    }

    # Other component fields land on the grid as-is.
    assert note["metadata"]["type"] == "Text"

    # The MetricCard drill-in action (openRevenue above) has a handler method on the view, so it
    # is advertised in the ServerSide.actions list — the web client only sends what the
    # component advertises (Java: TreeActionHarvester). It is routed by reflection when dispatched.
    component = doc["fragments"][0]["component"]
    action_ids = [a["id"] for a in (component["actions"] or [])]
    assert "openRevenue" in action_ids
    inc = handler().handle(
        RunActionRq(action_id="openRevenue", server_side_type=type_name(SalesDashboard))
    )
    assert inc.messages[0].text == "Drilling into revenue"


def test_a_dashboard_can_let_the_viewer_reorder_its_tiles_keyed_by_their_ids():
    (grid,) = page_children(render(ReorderableDashboard))
    assert grid["metadata"]["reorderable"] is True
    # the tiles carry their field names as ids: the key the viewer's order is kept by
    assert [c["id"] for c in grid["children"]] == ["arrivals", "departures"]
    (fixed,) = page_children(render(FixedDashboard))
    assert fixed["metadata"]["reorderable"] is False


def test_a_kanban_carries_its_move_action_and_live_source_and_advertises_the_move():
    doc = render(MovableBoard)
    (kanban,) = page_children(doc)
    meta = kanban["metadata"]
    assert meta["moveActionId"] == "moveTask"
    assert meta["rowsSource"]["url"] == "/api/tasks"
    assert meta["rowsSource"]["itemsPath"] == "content"
    assert meta["columnField"] == "status"
    assert meta["card"]["title"] == "${row.title}"
    assert meta["cardColors"] == {"urgent": "#dc2626"}
    assert meta["cardRoute"] == "tasks/${row.id}"
    assert meta["orderField"] == "rank"
    action_ids = [a["id"] for a in (doc["fragments"][0]["component"]["actions"] or [])]
    assert "moveTask" in action_ids


def test_component_tree_supplier_emits_kanban():
    doc = render(SprintBoard)
    (kanban,) = page_children(doc)
    assert kanban["id"] == "board"
    assert kanban["metadata"]["type"] == "Kanban"
    columns = kanban["metadata"]["columns"]
    assert len(columns) == 2
    assert columns[0]["title"] == "To do"
    assert columns[0]["color"] == "#94a3b8"
    assert columns[0]["cards"] == [
        {
            "id": "c1",
            "title": "Task A",
            "description": None,
            "badge": "3",
            "color": None,
            "actionId": None,
        }
    ]
    assert columns[1]["cards"][0]["actionId"] == "openCard"


@ui("/aside-page")
@title("Aside page")
class AsidePageView:
    name: str = "Ada"
    help: Annotated[Text, Aside(width="20rem")] = Text(text="Need help?")


def test_aside_field_wraps_the_form_in_a_content_layout():
    doc = render(AsidePageView)
    (content,) = page_children(doc)
    assert content["metadata"]["type"] == "ContentLayout"
    assert content["metadata"]["asideWidth"] == "20rem"
    slots = [ch.get("slot") for ch in content["children"]]
    assert any(s and s.startswith("main-") for s in slots)
    assert any(s and s.startswith("aside-") for s in slots)


def test_component_tree_supplier_emits_checklist():
    doc = render(OnboardingChecklist)
    (check,) = page_children(doc)
    assert check["id"] == "check"
    assert check["metadata"]["type"] == "Checklist"
    m = check["metadata"]
    assert m["title"] == "Onboarding"
    assert len(m["items"]) == 2
    assert m["items"][0]["done"] is True
    assert m["items"][1]["actionId"] == "toggleStep"


def test_component_tree_supplier_emits_comparison_card():
    doc = render(MonthComparison)
    (cc,) = page_children(doc)
    assert cc["id"] == "compare"
    assert cc["metadata"]["type"] == "ComparisonCard"
    m = cc["metadata"]
    assert m["title"] == "This month vs last"
    assert m["leftValue"] == "€38k"
    assert m["rightValue"] == "€48k"
    assert m["delta"] == "+26%"
    assert m["trend"] == "up"
    # lowerIsBetter travels only when set (3.4)
    assert not m.get("lowerIsBetter")


@ui("cost-comparison")
@title("Cost")
class CostComparison(ComponentTreeSupplier):
    def component(self):
        return ComparisonCard(id="cost", title="Cost", left_value="€12k", right_value="€10k",
                              delta="-17%", trend="down", lower_is_better=True)


def test_a_comparison_card_says_when_lower_is_better():
    (cc,) = page_children(render(CostComparison))
    assert cc["metadata"]["lowerIsBetter"] is True


def test_component_tree_supplier_emits_file_list():
    doc = render(Attachments)
    (fl,) = page_children(doc)
    assert fl["id"] == "files"
    assert fl["metadata"]["type"] == "FileList"
    files = fl["metadata"]["files"]
    assert len(files) == 2
    assert files[0]["name"] == "report.pdf"
    assert files[0]["type"] == "pdf"
    assert files[1]["actionId"] == "openFile"


def test_component_tree_supplier_emits_comment_thread():
    doc = render(TicketDiscussion)
    (thread,) = page_children(doc)
    assert thread["id"] == "thread"
    assert thread["metadata"]["type"] == "CommentThread"
    comments = thread["metadata"]["comments"]
    assert len(comments) == 1
    assert comments[0]["author"] == "Ada"
    assert len(comments[0]["replies"]) == 1
    assert comments[0]["replies"][0]["author"] == "Alan"


def test_component_tree_supplier_emits_callout_card():
    doc = render(UpgradeCallout)
    (callout,) = page_children(doc)
    assert callout["id"] == "callout"
    assert callout["metadata"]["type"] == "CalloutCard"
    m = callout["metadata"]
    assert m["theme"] == "success"
    assert m["title"] == "You're all set"
    assert m["ctaLabel"] == "Open it"
    assert m["actionId"] == "openWorkspace"


def test_component_tree_supplier_emits_faq():
    doc = render(HelpFaq)
    (faq,) = page_children(doc)
    assert faq["id"] == "faq"
    assert faq["metadata"]["type"] == "Faq"
    items = faq["metadata"]["items"]
    assert len(items) == 2
    assert items[0]["question"] == "Is it free?"
    assert items[0]["open"] is True
    assert items[1]["open"] is False


def test_component_tree_supplier_emits_testimonials():
    doc = render(CustomerVoices)
    (t,) = page_children(doc)
    assert t["id"] == "testimonials"
    assert t["metadata"]["type"] == "Testimonials"
    items = t["metadata"]["items"]
    assert len(items) == 2
    assert items[0]["quote"] == "Shipped in a day."
    assert items[0]["author"] == "Ada"
    assert items[0]["rating"] == 5


def test_component_tree_supplier_emits_feature_grid():
    doc = render(ProductFeatures)
    (grid,) = page_children(doc)
    assert grid["id"] == "features"
    assert grid["metadata"]["type"] == "FeatureGrid"
    m = grid["metadata"]
    assert m["columns"] == 3
    assert len(m["features"]) == 2
    assert m["features"][0]["title"] == "Fast"
    assert m["features"][0]["actionId"] == "openFeature"


def test_component_tree_supplier_emits_trend_chart():
    doc = render(RevenueTrend)
    (trend,) = page_children(doc)
    assert trend["id"] == "trend"
    assert trend["metadata"]["type"] == "TrendChart"
    m = trend["metadata"]
    assert m["title"] == "Revenue"
    assert m["values"] == [10.0, 14.0, 12.0, 18.0, 22.0]
    assert m["labels"] == ["Jan", "Feb", "Mar", "Apr", "May"]
    assert m["area"] is True


def test_component_tree_supplier_emits_funnel():
    doc = render(ConversionFunnel)
    (funnel,) = page_children(doc)
    assert funnel["id"] == "funnel"
    assert funnel["metadata"]["type"] == "Funnel"
    stages = funnel["metadata"]["stages"]
    assert len(stages) == 3
    assert stages[0]["label"] == "Visits"
    assert stages[0]["value"] == 1000.0
    assert stages[1]["color"] == "#8b5cf6"


def test_component_tree_supplier_emits_heatmap():
    doc = render(ActivityHeatmap)
    (heat,) = page_children(doc)
    assert heat["id"] == "heat"
    assert heat["metadata"]["type"] == "Heatmap"
    cells = heat["metadata"]["cells"]
    assert len(cells) == 2
    assert cells[0]["date"] == "2026-03-01"
    assert cells[1]["value"] == 5.0
    assert cells[1]["label"] == "5 commits"


def test_component_tree_supplier_emits_org_chart():
    doc = render(CompanyOrg)
    (org,) = page_children(doc)
    assert org["id"] == "org"
    assert org["metadata"]["type"] == "OrgChart"
    root = org["metadata"]["root"]
    assert root["title"] == "Ada"
    assert root["subtitle"] == "CEO"
    assert root["actionId"] == "openPerson"
    assert len(root["children"]) == 2
    assert root["children"][0]["title"] == "Alan"


def test_component_tree_supplier_emits_pricing_table():
    doc = render(PricingPlans)
    (pricing,) = page_children(doc)
    assert pricing["id"] == "pricing"
    assert pricing["metadata"]["type"] == "PricingTable"
    plans = pricing["metadata"]["plans"]
    assert len(plans) == 2
    assert plans[0]["name"] == "Free"
    assert plans[0]["featured"] is False
    assert plans[1]["name"] == "Pro"
    assert plans[1]["featured"] is True
    assert plans[1]["features"] == ["Unlimited projects", "Priority support"]
    assert plans[1]["ctaLabel"] == "Go Pro"


def test_component_tree_supplier_emits_calendar():
    doc = render(TeamCalendar)
    (cal,) = page_children(doc)
    assert cal["id"] == "cal"
    assert cal["metadata"]["type"] == "Calendar"
    m = cal["metadata"]
    assert m["month"] == "2026-03-01"
    assert len(m["events"]) == 2
    assert m["events"][0]["title"] == "Kickoff"
    assert m["events"][0]["date"] == "2026-03-04"
    assert m["events"][1]["actionId"] == "openEvent"


def test_component_tree_supplier_emits_stat():
    doc = render(KpiStat)
    (stat,) = page_children(doc)
    assert stat["id"] == "mrr"
    assert stat["metadata"]["type"] == "Stat"
    m = stat["metadata"]
    assert m["value"] == "48.2"
    assert m["delta"] == "+7.4%"
    assert m["trend"] == "up"
    assert m["spark"] == [30.0, 32.0, 31.0, 35.0, 40.0, 42.0, 48.0]
    assert m["actionId"] == "openMrr"
    assert m["lowerIsBetter"] is True


def test_component_tree_supplier_emits_progress_steps():
    doc = render(CheckoutProgress)
    (steps,) = page_children(doc)
    assert steps["id"] == "progress"
    assert steps["metadata"]["type"] == "ProgressSteps"
    items = steps["metadata"]["steps"]
    assert len(items) == 3
    assert items[0]["title"] == "Cart"
    assert items[0]["status"] == "done"
    assert items[1]["status"] == "current"
    assert items[2]["status"] == "upcoming"


def test_component_tree_supplier_emits_timeline():
    doc = render(ActivityFeed)
    (timeline,) = page_children(doc)
    assert timeline["id"] == "feed"
    assert timeline["metadata"]["type"] == "Timeline"
    items = timeline["metadata"]["items"]
    assert len(items) == 2
    assert items[0]["title"] == "Order placed"
    assert items[0]["timestamp"] == "09:00"
    assert items[1]["actionId"] == "openShipment"
    assert items[1]["color"] == "#10b981"


def test_component_tree_supplier_emits_gantt():
    doc = render(ProjectPlan)
    (gantt,) = page_children(doc)
    assert gantt["id"] == "plan"
    assert gantt["metadata"]["type"] == "Gantt"
    assert gantt["metadata"]["tasks"] == [
        {
            "id": "a",
            "title": "Analysis",
            "start": "2026-01-01",
            "end": "2026-02-01",
            "progress": 0.0,
            "color": None,
        },
        {
            "id": "b",
            "title": "Build",
            "start": "2026-02-01",
            "end": "2026-05-01",
            "progress": 25.5,
            "color": "#cc0000",
        },
    ]


def test_component_tree_supplier_emits_planning_board():
    doc = render(PlanningPage)
    (board,) = page_children(doc)
    assert board["id"] == "tape"
    # The full golden shape (mirrors Java's PlanningBoardSyncTest fixture values).
    assert board["metadata"] == {
        "type": "PlanningBoard",
        "resources": [
            {
                "id": "101",
                "label": "Room 101",
                "group": "Floor 1",
                "attributes": ["STD", "Clean"],
                "icon": "vaadin:star",
            },
            {"id": "102", "label": "Room 102", "group": "Floor 1", "attributes": [], "icon": None},
            {"id": "201", "label": "Room 201", "group": "Floor 2", "attributes": [], "icon": None},
        ],
        "blocks": [
            {
                "id": "b1",
                "resourceId": "101",
                "start": "2026-08-03",
                "end": "2026-08-07",
                "label": "Ada Lovelace",
                "color": "#3b82f6",
                "status": "confirmed",
                "icon": "vaadin:star",
                "summary": "Ada Lovelace\n3 → 7 Aug · BAR",
            },
            {
                "id": "b2",
                "resourceId": "201",
                "start": "2026-08-05",
                "end": "2026-08-12",
                "label": "Grace Hopper",
                "color": None,
                "status": None,
                "icon": None,
                "summary": None,
            },
        ],
        "from": "2026-08-01",
        "to": "2026-08-21",
        "moveActionId": "moveBooking",
        "selectActionId": "openBooking",
        "attributeColumns": ["Type", "Status"],
        "resizeActionId": "resizeBooking",
        "openActionId": "editBooking",
        "rangeSelectActionId": "newBooking",
    }
    # The board's action ids are advertised when the view has a handler method for them (the
    # web client only sends advertised actions); an id without a handler may be an ancestor's,
    # so it is left alone (Java: PlanningBoardSyncTest, .NET: same rule).
    action_ids = [a["id"] for a in (doc["fragments"][0]["component"]["actions"] or [])]
    assert "moveBooking" in action_ids
    assert "openBooking" in action_ids
    assert "resizeBooking" not in action_ids
    assert len(action_ids) == len(set(action_ids))


def test_planning_board_room_diary_extras_travel():
    # Java: PlanningBoardSyncTest.roomDiaryExtrasTravel — the OPERA Room Diary: attribute
    # columns per room, icons, a hover summary, and the resize / double-click / range actions.
    doc = render(PlanningPage)
    (board,) = page_children(doc)
    meta = board["metadata"]
    assert meta["attributeColumns"] == ["Type", "Status"]
    assert meta["resources"][0]["attributes"] == ["STD", "Clean"]
    assert meta["resources"][0]["icon"] == "vaadin:star"
    assert meta["resources"][1]["attributes"] == []
    assert meta["blocks"][0]["icon"] == "vaadin:star"
    assert meta["blocks"][0]["summary"] == "Ada Lovelace\n3 → 7 Aug · BAR"
    assert meta["resizeActionId"] == "resizeBooking"
    assert meta["openActionId"] == "editBooking"
    assert meta["rangeSelectActionId"] == "newBooking"


def test_foldout_archetype_slots_overview_and_panels():
    doc = render(BookingFoldout)
    (foldout,) = page_children(doc)
    assert foldout["metadata"]["type"] == "FoldoutLayout"
    assert foldout["metadata"]["panels"] == [
        {"title": "Guests", "subtitle": "2 adults", "icon": "users", "open": True, "width": None, "autoOpen": None},
        {"title": "Payments", "subtitle": None, "icon": None, "open": False, "width": None, "autoOpen": None},
    ]
    # Header band: title from @title, chips flattened to text.
    assert foldout["metadata"]["headerTitle"] == "Booking"
    assert foldout["metadata"]["badges"] == ["Confirmed", "12-19 Aug"]
    # Orientation defaults to vertical.
    assert foldout["metadata"]["orientation"] == "vertical"
    # Navigation Header travels on the wire and its controls' actionIds are advertised.
    assert foldout["metadata"]["navigation"]["parentActionId"] == "goParent"
    assert foldout["metadata"]["navigation"]["previousActionId"] == "prev"
    assert foldout["metadata"]["navigation"]["nextActionId"] == "next"
    # Overview edit affordance: actionId on the wire (on the FoldoutLayout's own metadata).
    assert foldout["metadata"]["overviewEditActionId"] == "editOverview"
    # These action ids live on the FoldoutLayout/navigation, NOT in the ServerSide.actions
    # envelope — a ComponentTreeSupplier does not harvest its tree's action ids (Java parity).
    action_ids = [a["id"] for a in (doc["fragments"][0]["component"]["actions"] or [])]
    assert not ({"goParent", "prev", "next", "editOverview"} & set(action_ids))
    overview, p0, p1 = foldout["children"]
    assert overview["slot"] == "overview"
    assert overview["metadata"]["text"] == "Booking ABC123"
    assert p0["slot"] == "panel-0"
    assert p0["metadata"]["text"] == "Ada, Alan"
    assert p1["slot"] == "panel-1"


def test_foldout_panel_auto_open_travels_only_when_set():
    """``auto_open`` = the author left ``open`` undecided: the renderers open the panel while it fits
    (conformance/client/foldout-auto.json). Unset, the wire carries null (Java omits it)."""
    import json

    from mateu_ui.uidl.components import FoldoutLayout, FoldoutPanel

    mapper = SyncHandler(MateuRegistry()).mapper
    wire = json.loads(
        mapper.map_component(
            FoldoutLayout(
                panels=(
                    FoldoutPanel(title="Works", open=True),
                    FoldoutPanel(title="Loans", open=False, auto_open=True),
                )
            )
        ).model_dump_json(by_alias=True)
    )
    works, loans = wire["metadata"]["panels"]
    assert works["autoOpen"] is None
    assert loans["autoOpen"] is True
    assert loans["open"] is False


def test_foldout_horizontal_orientation_travels_on_the_wire():
    doc = render(BookingFoldoutHorizontal)
    (foldout,) = page_children(doc)
    assert foldout["metadata"]["type"] == "FoldoutLayout"
    assert foldout["metadata"]["orientation"] == "horizontal"


def test_item_overview_archetype_is_a_keyinfo_tabs_template_with_a_sticky_keyinfo_slot():
    # coherence-plan #7/#9: a "keyinfo tabs" named-slot template on the one responsive grid, the
    # key-info column pinned as a sticky slot beside the tabs — not the bespoke HorizontalLayout.
    doc = render(ProductOverview)
    (grid,) = page_children(doc)
    assert grid["metadata"]["type"] == "ResponsiveGrid"
    assert grid["metadata"]["gridTemplateAreas"] == '"keyinfo tabs"'
    assert grid["metadata"]["gridTemplateColumns"] == "22rem 1fr"
    assert grid["metadata"]["stickyAreas"] == ["keyinfo"]
    card, tab_layout = grid["children"]
    assert card["metadata"]["type"] == "Card"
    assert card["id"] == "key-info"
    assert card["slot"] == "keyinfo"
    assert tab_layout["metadata"]["type"] == "TabLayout"
    assert tab_layout["id"] == "item-tabs"
    assert tab_layout["slot"] == "tabs"
    tabs = tab_layout["children"]
    assert [t["metadata"]["label"] for t in tabs] == ["Specs", "Stock"]
    assert tabs[0]["metadata"]["active"] is True
    assert tabs[0]["children"][0]["metadata"]["text"] == "Specs here"


def test_welcome_archetype_hero_ctas_and_highlight_tiles():
    doc = render(WelcomeDemo)
    (vlayout,) = page_children(doc)
    assert vlayout["metadata"]["type"] == "VerticalLayout"
    hero, highlights = vlayout["children"]
    assert hero["metadata"] == {
        "type": "HeroSection",
        "title": "Welcome!",
        "subtitle": "Get going in minutes",
        "image": "https://example.com/hero.png",
        "height": None,
        "centered": True,
        # the hero tone (HeroSectionDto.tone): None = the default look
        "tone": None,
        "overline": None,
    }
    assert hero["id"] == "hero"
    (cta,) = hero["children"]
    assert cta["metadata"]["type"] == "Button"
    assert cta["metadata"]["label"] == "Get started"
    assert cta["metadata"]["actionId"] == "getStarted"

    # coherence-plan #9: the highlight tiles land on the one responsive grid, retiring DashboardLayout.
    assert highlights["metadata"]["type"] == "ResponsiveGrid"
    assert highlights["id"] == "highlights"
    empty_tile, loading_tile = highlights["children"]
    assert empty_tile["metadata"]["title"] == "Inbox"
    (empty,) = empty_tile["children"]
    assert empty["metadata"] == {
        "type": "EmptyState",
        "icon": "inbox",
        "title": "Nothing here yet",
        "description": "Create your first item",
        "actionId": "create",
        "actionLabel": "Create",
    }
    (skeleton,) = loading_tile["children"]
    assert skeleton["metadata"] == {"type": "Skeleton", "variant": "card", "count": 3}

    # The CTA has a handler method (get_started), so it is advertised; the EmptyState's "create"
    # has none on this view — it may be an ancestor's — so it is not captured here.
    component = doc["fragments"][0]["component"]
    action_ids = [a["id"] for a in (component["actions"] or [])]
    assert "getStarted" in action_ids and "create" not in action_ids
    inc = handler().handle(
        RunActionRq(action_id="getStarted", server_side_type=type_name(WelcomeDemo))
    )
    assert inc.messages[0].text == "Off we go"


def test_component_tree_supplier_emits_entity_header():
    doc = render(GuestHeader)
    (header,) = page_children(doc)
    assert header["id"] == "entityHeader"
    assert header["metadata"]["type"] == "EntityHeader"
    assert header["metadata"]["title"] == "María Fernández"
    assert header["metadata"]["badges"] == [{"label": "PLATINUM", "color": "contrast"}]
    assert header["metadata"]["facts"][0] == {"label": "TOTAL RESERVA", "value": "€ 4.890,00"}
    assert header["metadata"]["metricLabel"] == "FIDELIDAD"
    assert header["metadata"]["metricValue"] == "48.500"
    assert header["metadata"]["metricCaption"] == "23 estancias"


def test_an_entity_header_fact_carries_its_action_and_a_display_only_one_keeps_its_wire():
    doc = render(StayWithCompany)
    (header,) = page_children(doc)
    plain, company = header["metadata"]["facts"]
    assert plain == {"label": "TOTAL RESERVA", "value": "€ 4.890,00"}
    assert company == {
        "label": "EMPRESA",
        "value": "Acme Corporation Ltd",
        "actionId": "changeCompany",
        "icon": "vaadin:pencil",
        "actionLabel": "Cambiar empresa",
        "parameters": {"stayId": "S-1"},
    }
    # advertised (the web client only sends advertised actions) and routed by reflection
    action_ids = [a["id"] for a in (doc["fragments"][0]["component"]["actions"] or [])]
    assert "changeCompany" in action_ids
    inc = handler().handle(
        RunActionRq(action_id="changeCompany", server_side_type=type_name(StayWithCompany))
    )
    assert inc.messages[0].text == "company drawer"


def test_a_fact_without_action_id_has_no_button():
    from mateu_ui.core.mapper import ReflectionMapper

    record = ReflectionMapper()._fact_record(Fact(label="A", value="B", icon="vaadin:cog"))
    assert record.model_dump(by_alias=True) == {"label": "A", "value": "B"}
    with_action = ReflectionMapper()._fact_record(Fact(label="A", value="B", action_id="go"))
    assert with_action.model_dump(by_alias=True) == {
        "label": "A",
        "value": "B",
        "actionId": "go",
        "icon": "vaadin:pencil",
    }


def test_component_tree_supplier_emits_meter():
    doc = render(BalanceMeter)
    (meter,) = page_children(doc)
    assert meter["id"] == "meter"
    assert meter["metadata"]["type"] == "Meter"
    assert meter["metadata"]["label"] == "BALANCE ACTUAL"
    assert meter["metadata"]["value"] == 1240.0
    assert meter["metadata"]["max"] == 1800.0
    assert meter["metadata"]["unit"] == "€"
    assert meter["metadata"]["warnAt"] == 1440.0
    assert meter["metadata"]["dangerAt"] == 1710.0


def test_component_tree_supplier_emits_task_progress():
    doc = render(PaxProgress)
    (progress,) = page_children(doc)
    assert progress["id"] == "taskProgress"
    assert progress["metadata"]["type"] == "TaskProgress"
    assert progress["metadata"]["total"] == 4
    assert progress["metadata"]["done"] == 1
    assert progress["metadata"]["actionLabel"] == "Añadir siguiente pax"
    assert progress["metadata"]["actionId"] == "addPax"


def test_component_tree_supplier_emits_status_list():
    doc = render(Incidents)
    (status_list,) = page_children(doc)
    assert status_list["id"] == "statusList"
    assert status_list["metadata"]["type"] == "StatusList"
    items = status_list["metadata"]["items"]
    assert len(items) == 3
    assert items[0]["title"] == "Aire acondicionado con ruido"
    assert items[0]["status"] == "En curso"
    assert items[0]["statusColor"] == "normal"
    assert items[1]["actionLabel"] == "Grabar"
    assert items[1]["actionId"] == "encodeKey"
    assert items[2]["statusColor"] == "success"


def test_component_tree_supplier_emits_task_queue():
    doc = render(Departures)
    (queue,) = page_children(doc)
    assert queue["id"] == "taskQueue"
    assert queue["metadata"]["type"] == "TaskQueue"
    assert queue["metadata"]["actionId"] == "openGuest"
    groups = queue["metadata"]["groups"]
    assert len(groups) == 2
    assert groups[0]["label"] == "En hotel · late check-out primero"
    assert groups[0]["items"][0]["id"] == "1108"
    assert groups[0]["items"][0]["badges"] == [{"label": "LATE · 18:00", "color": "warning"}]
    assert groups[0]["items"][0]["selected"] is True
    assert groups[1]["items"][0]["selected"] is False
    # the card's own button (QueueItemDto.actionLabel/actionId), absent when not declared
    assert groups[1]["items"][0]["actionLabel"] == "Check-out"
    assert groups[1]["items"][0]["actionId"] == "checkOut"
    assert groups[0]["items"][0].get("actionId") is None


def test_component_tree_supplier_emits_resource_grid():
    doc = render(RoomPicker)
    (grid,) = page_children(doc)
    assert grid["id"] == "resourceGrid"
    assert grid["metadata"]["type"] == "ResourceGrid"
    assert grid["metadata"]["actionId"] == "pickRoom"
    assert grid["metadata"]["columns"] == 4
    assert grid["metadata"]["recommendedLabel"] == "RECOMENDADA"
    items = grid["metadata"]["items"]
    assert len(items) == 3
    assert items[0]["disabled"] is True
    assert items[0]["statusLabel"] == "Sucia"
    assert items[1]["recommended"] is True
    assert items[1]["selected"] is True
    assert items[2]["note"] == "Ducha averiada"
    assert items[2]["noteColor"] == "error"


def test_component_tree_supplier_emits_offer_card():
    doc = render(UpgradeOffer)
    (offer,) = page_children(doc)
    assert offer["id"] == "offerCard"
    assert offer["metadata"]["type"] == "OfferCard"
    assert offer["metadata"]["tag"] == "UPGRADE DISPONIBLE"
    assert offer["metadata"]["title"] == "Master Oceanfront Suite"
    assert offer["metadata"]["features"] == [
        "68 m²",
        "Vista mar frontal",
        "Terraza + jacuzzi",
        "Sofá lounge",
    ]
    assert offer["metadata"]["priceLabel"] == "+ € 65 / noche"
    assert offer["metadata"]["actionId"] == "upgrade"
    assert offer["metadata"]["added"] is True
    assert offer["metadata"]["addedLabel"] == "✓ Upgrade añadido"
    assert offer["metadata"]["current"] is False
    assert offer["metadata"]["currentLabel"] is None


def test_component_tree_supplier_emits_add_on_picker():
    doc = render(Extras)
    (picker,) = page_children(doc)
    assert picker["id"] == "addOnPicker"
    assert picker["metadata"]["type"] == "AddOnPicker"
    assert picker["metadata"]["totalLabel"] == "Añadidos"
    assert picker["metadata"]["currency"] == "€"
    assert picker["metadata"]["actionId"] == "extrasChanged"
    items = picker["metadata"]["items"]
    assert len(items) == 3
    assert items[0]["price"] == 343.0
    assert items[0]["unit"] == "estancia"
    assert items[1]["includedLabel"] == "Incluido Platinum"
    assert items[1]["price"] is None
    assert items[2]["added"] is True


def test_component_tree_supplier_emits_ledger():
    doc = render(Folio)
    (ledger,) = page_children(doc)
    assert ledger["id"] == "ledger"
    assert ledger["metadata"]["type"] == "Ledger"
    assert ledger["metadata"]["currency"] == "€"
    assert ledger["metadata"]["totalLabel"] == "Total"
    lines = ledger["metadata"]["lines"]
    assert len(lines) == 3
    assert lines[0]["concept"] == "Alojamiento x7 noches"
    assert lines[0]["amount"] == 1540.0
    assert lines[1]["included"] is True
    assert lines[1]["includedLabel"] == "Incluido"
    assert lines[2]["amount"] == -154.0
    assert ledger["metadata"]["total"] == 1710.5


def test_component_tree_supplier_emits_payment_picker():
    doc = render(Payment)
    (picker,) = page_children(doc)
    assert picker["id"] == "paymentPicker"
    assert picker["metadata"]["type"] == "PaymentPicker"
    assert picker["metadata"]["actionId"] == "confirmPayment"
    methods = picker["metadata"]["methods"]
    assert [m["id"] for m in methods] == ["card", "cash", "points"]
    assert methods[0]["label"] == "Tarjeta"
    assert picker["metadata"]["selected"] == "card"
    assert picker["metadata"]["contextLabel"] == "PREAUTORIZADO"
    assert picker["metadata"]["contextValue"] == "€ 1.800,00"
    assert picker["metadata"]["confirmLabel"] == "Confirmar — € 1.710,50"


def test_component_tree_supplier_emits_process_monitor():
    doc = render(Automations)
    (monitor,) = page_children(doc)
    assert monitor["id"] == "processMonitor"
    assert monitor["metadata"]["type"] == "ProcessMonitor"
    items = monitor["metadata"]["items"]
    assert len(items) == 2
    assert items[0]["name"] == "Facturación a Crédito"
    assert items[0]["systems"] == ["OHIP", "OIC", "Voxel"]
    assert items[0]["ok"] == 847
    assert items[0]["warnings"] == 6
    assert items[0]["errors"] == 0
    assert items[0]["status"] == "warning"
    assert items[0]["actionLabel"] == "Solucionar"
    assert items[0]["actionId"] == "fixCredit"
    assert items[1]["status"] == "ok"


def test_component_tree_supplier_emits_anchor():
    doc = render(LinksView)
    (anchor,) = page_children(doc)
    assert anchor["id"] == "docs"
    assert anchor["metadata"] == {
        "type": "Anchor",
        "text": "Open the docs",
        "url": "https://mateu.io/docs",
        "target": "_blank",
    }


def test_org_chart_in_focus_carries_display_and_focus_on_the_wire():
    """``display`` travels as the OrgChartDisplay name and ``focus`` as the node id (3.0-beta.38,
    Java's ``OrgChartDto(root, display, focus)``); a plain chart leaves both null."""
    import json

    from mateu_ui.uidl.components import OrgChartDisplay

    mapper = SyncHandler(MateuRegistry()).mapper
    root = OrgNode(id="ceo", title="Ada", children=(OrgNode(id="cto", title="Alan"),))
    focused = json.loads(
        mapper.map_component(
            OrgChart(id="org", root=root, display=OrgChartDisplay.focus, focus="cto")
        ).model_dump_json(by_alias=True)
    )
    assert focused["metadata"]["type"] == "OrgChart"
    assert focused["metadata"]["display"] == "focus"
    assert focused["metadata"]["focus"] == "cto"
    assert focused["metadata"]["root"]["children"][0]["id"] == "cto"

    plain = json.loads(mapper.map_component(OrgChart(root=root)).model_dump_json(by_alias=True))
    assert plain["metadata"]["display"] is None
    assert plain["metadata"]["focus"] is None


@ui("element-on-actions")
class ElementOnActions(ComponentTreeSupplier):
    """An Element whose `on:` names a handler of the view (Java: ElementOnActionsSyncTest)."""

    def component(self):
        from mateu_ui.uidl.components import Element, VerticalLayout

        return VerticalLayout(
            content=(
                Element(
                    name="button",
                    on={"click": "elementClicked", "dblclick": "notHandledHere"},
                    content="click me",
                ),
            )
        )

    def element_clicked(self):
        return None


def test_an_element_on_handler_with_a_method_is_advertised_and_one_without_is_not():
    doc = render(ElementOnActions)
    action_ids = [a["id"] for a in (doc["fragments"][0]["component"]["actions"] or [])]
    assert "elementClicked" in action_ids
    assert "notHandledHere" not in action_ids
