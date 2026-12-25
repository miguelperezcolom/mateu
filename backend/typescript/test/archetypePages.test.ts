// The page archetypes ported from Python (mateu_ui.uidl.archetypes / archetype_pages / views and
// core/importwizard + core/page_inference): each one driven through the same wire the browser
// uses, mirroring the Python suites test_split_crud_and_foldout_detail, test_archetype_todolist,
// test_archetype_calendarpage, test_calendar_views, test_archetypes_collection_overview,
// test_gantt_page, test_data_management, test_hero_search_listing, test_auto_page and
// test_import_wizard.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { pageTypeOf } from "../src/core/mapper/pageType.js";
import {
  autoPage,
  Button,
  CalendarPage,
  CalendarView,
  DataManagement,
  detectSeparator,
  Foldout,
  GanttPage,
  GeneralOverview,
  HeroSearch,
  ImportWizard,
  ItemOverview,
  MetricCard,
  panel,
  parseCsv,
  required,
  SmartSearchPage,
  Text,
  title,
  TodoList,
  ui,
  type CalendarEvent,
  type Chip,
  type GanttTask,
} from "../src/index.js";

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// ── fixtures ────────────────────────────────────────────────────────────────────────────────

@ui("/tests/booking-foldout")
@title("Booking QN29HB")
class BookingFoldout extends Foldout {
  overview = new Text({ text: "Overview" });
  @panel("Guests", { subtitle: "2 adults", icon: "vaadin:users" }) guests = new Text({ text: "Ana, Luis" });
  @panel("Payments", { open: false }) payments = new Text({ text: "Paid" });
  override headerBadges() {
    return ["Status: Confirmed"];
  }
  override panelSummary(name: string) {
    return name === "payments" ? new Text({ text: "1 payment" }) : undefined;
  }
  override overviewEditActionId() {
    return "editBooking";
  }
}

@ui("/tests/product-overview")
class ProductOverview extends ItemOverview {
  keyInfo = new Text({ text: "Key info" });
  @panel("Details") details = new Text({ text: "Details" });
  @panel("Stock") stock = new Text({ text: "Stock" });
}

interface Customer {
  id: string;
  name: string;
}
const CUSTOMERS: Customer[] = [
  { id: "c1", name: "Ana" },
  { id: "c2", name: "Luis" },
];

@ui("/tests/customer-overview")
class CustomerOverview extends GeneralOverview<Customer> {
  switcherOptions(): [unknown, string][] {
    return CUSTOMERS.map((c) => [c.id, c.name]);
  }
  load(id: string) {
    return CUSTOMERS.find((c) => c.id === id);
  }
  overview(row: Customer) {
    return new Text({ text: `Overview of ${row.name}` });
  }
  override recordLabel() {
    return "Customer";
  }
  override info(row: Customer) {
    return new Text({ text: `Info of ${row.name}` });
  }
}

interface Task {
  id: string;
  title: string;
  due: string;
}
const TASKS: Task[] = [
  { id: "t1", title: "Call Ana", due: "Today" },
  { id: "t2", title: "Send invoice", due: "Later" },
  { id: "t3", title: "Book room", due: "Today" },
];
let todoRows: Task[] = TASKS;

@ui("/tests/todo")
class MyTodo extends TodoList<Task> {
  rows() {
    return todoRows;
  }
  idOf(t: Task) {
    return t.id;
  }
  titleOf(t: Task) {
    return t.title;
  }
  groupOf(t: Task) {
    return t.due;
  }
  override captionOf(t: Task) {
    return `#${t.id}`;
  }
  override badgesOf(t: Task): Chip[] {
    return t.id === "t1" ? [{ label: "Urgent", color: "error" }] : [];
  }
  override groupOrder() {
    return ["Later"];
  }
  actionOn(t: Task) {
    return `/tasks/${t.id}`;
  }
}

const EVENTS: Record<string, CalendarEvent[]> = {
  "2026-12": [
    { id: "e1", title: "Check-in", date: "2026-12-03" },
    { id: "e2", title: "Audit", date: "2026-12-30", endDate: "2027-01-02" },
  ],
  "2027-01": [
    { id: "e2", title: "Audit", date: "2026-12-30", endDate: "2027-01-02" },
    { id: "e3", title: "Inventory", date: "2027-01-10" },
  ],
};
const monthsAsked: string[] = [];

/**
 * A restrictions calendar for rooms: the year at a glance, the next 30 days and the past 14 — no
 * day view, so a drill-down into a day shows its month. Two restrictions on the 12th of every month.
 */
const restrictionMonthsAsked: string[] = [];
@ui("/tests/room-restrictions")
class RoomRestrictions extends CalendarPage {
  override initialMonth() {
    return new Date(Date.UTC(2027, 2, 10));
  }
  override views() {
    return [CalendarView.year, CalendarView.rolling, CalendarView.past, CalendarView.month];
  }
  override pastDays() {
    return 14;
  }
  events(month: Date) {
    const key = month.toISOString().slice(0, 10);
    restrictionMonthsAsked.push(key);
    const day = `${key.slice(0, 7)}-12`;
    return [
      { id: `min-${key}`, title: "Min stay 2", date: day },
      { id: `cta-${key}`, title: "Closed to arrival", date: day },
    ];
  }
  actionOn(event: CalendarEvent) {
    return `/restrictions/${event.id}`;
  }
  override days(from: Date, to: Date) {
    const out = [];
    for (let d = from; d <= to; d = new Date(d.getTime() + 86_400_000)) out.push({ date: d, tone: d.getUTCDate() === 12 ? "warning" : undefined });
    return out;
  }
}

@ui("/tests/calendar")
class MyCalendar extends CalendarPage {
  override initialMonth() {
    return new Date(Date.UTC(2026, 11, 15));
  }
  events(month: Date) {
    const key = month.toISOString().slice(0, 7);
    monthsAsked.push(key);
    return EVENTS[key] ?? [];
  }
  actionOn(event: CalendarEvent) {
    return new Text({ text: `Opened ${event.title}` });
  }
  override showCreate() {
    return true;
  }
  override createAction() {
    return "/events/new";
  }
  override views() {
    return [CalendarView.month, CalendarView.week, CalendarView.day];
  }
  override days(from: Date) {
    return [{ date: from, label: "Holiday", tone: "danger" }];
  }
  override daysClickable() {
    return true;
  }
  override actionOnDay(day: Date) {
    return `/days/${day.toISOString().slice(0, 10)}`;
  }
}

const GANTT_TASKS: GanttTask[] = [
  { id: "g1", title: "Design", start: "2026-12-01", end: "2026-12-10", progress: 50 },
  { id: "g2", title: "Build", start: new Date(Date.UTC(2026, 11, 11)), end: "2026-12-20", progress: 0 },
];

@ui("/tests/gantt")
@title("Project plan")
class ProjectPlan extends GanttPage {
  tasks() {
    return GANTT_TASKS;
  }
  override bottomPanel() {
    return new Text({ text: "Resources" });
  }
}

@ui("/tests/data-management")
@title("Orders")
class OrdersManagement extends DataManagement {
  gridView() {
    return new Text({ id: "grid", text: "Grid" });
  }
  ganttView() {
    return new Text({ id: "gantt", text: "Gantt" });
  }
  override endPanel() {
    return { id: "filters", title: "Filters", content: new Text({ text: "Filter here" }) };
  }
  override bottomPanel() {
    return { id: "summary", title: "Summary", open: false, content: new Text({ text: "Totals" }) };
  }
}

class Hotel {
  id = "";
  name = "";
}

@ui("/tests/smart-hotels")
class SmartHotels extends SmartSearchPage(Hotel) {
  override pageSubtitle() {
    return "Find a hotel";
  }
  override preSearchContent() {
    return new Text({ text: "Recent searches" });
  }
  search() {
    return [];
  }
}

@ui("/tests/hero-hotels")
class HeroHotels extends HeroSearch(Hotel) {
  override heroTitle() {
    return "Find your stay";
  }
  override heroSubtitle() {
    return "Over 100 hotels";
  }
  fetch(): Hotel[] {
    return [];
  }
  get() {
    return undefined;
  }
  save() {}
  delete() {}
}

@ui("/tests/inferred-ops")
@title("Operations")
class InferredOps {
  revenue = new MetricCard({ title: "Revenue", value: "1.2M" });
  occupancy = new MetricCard({ title: "Occupancy", value: "84%" });
  @panel("Monthly sales") sales = new Text({ text: "chart" });
}

@ui("/tests/inferred-home")
@title("Front desk")
class InferredHome {
  start = new Button({ label: "Start check-in", actionId: "startCheckin" });
  explore = new Button({ label: "Explore rooms", actionId: "exploreRooms" });
  @panel("Today") today = new Text({ text: "42 arrivals expected" });
  startCheckin() {
    return new Text({ text: "started" });
  }
}

@ui("/tests/form-with-button")
@title("Not a landing")
class FormWithButton {
  submit = new Button({ label: "Submit", actionId: "submit" });
  name = "";
}

@ui("/tests/plain-ops")
@autoPage(false)
class PlainOps {
  revenue = new MetricCard({ title: "Revenue", value: "1.2M" });
}

class Product {
  @required() name: string | null = null;
  units = 0;
  active = false;
}
let imported: Product[] | null = null;

@ui("/tests/product-import")
class ProductImport extends ImportWizard<Product> {
  rowClass() {
    return Product;
  }
  importRows(rows: Product[]) {
    imported = [...rows];
  }
}

const ALL = [
  BookingFoldout,
  ProductOverview,
  CustomerOverview,
  MyTodo,
  MyCalendar,
  RoomRestrictions,
  ProjectPlan,
  OrdersManagement,
  SmartHotels,
  HeroHotels,
  InferredOps,
  InferredHome,
  FormWithButton,
  PlainOps,
  ProductImport,
];

async function sync(type: Function, rq: J = {}): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry(ALL));
  return (await withRequest({}, () => handler.handle({ serverSideType: typeName(type), ...rq }))) as J;
}

const componentOf = (inc: J): J => inc["fragments"][0]["component"];

function* walk(node: unknown): Generator<J> {
  if (!node || typeof node !== "object") return;
  const n = node as J;
  yield n;
  for (const c of (n["children"] as unknown[]) ?? []) yield* walk(c);
}
const ofType = (root: J, wire: string): J[] => [...walk(root)].filter((n) => n["metadata"]?.["type"] === wire);
const actionIds = (inc: J): string[] => (componentOf(inc)["actions"] as J[]).map((a) => a["id"]);

// ── Foldout / ItemOverview ──────────────────────────────────────────────────────────────────

describe("Foldout", () => {
  test("the first non-panel field is the overview; @panel fields are the fold-out panels", async () => {
    const component = componentOf(await sync(BookingFoldout));
    const [foldout] = ofType(component, "FoldoutLayout");
    const md = foldout!["metadata"];
    expect(md["headerTitle"]).toBe("Booking QN29HB");
    expect(md["badges"]).toEqual(["Status: Confirmed"]);
    expect(md["orientation"]).toBe("vertical");
    expect(md["overviewEditActionId"]).toBe("editBooking");
    expect(md["panels"]).toEqual([
      { title: "Guests", subtitle: "2 adults", icon: "vaadin:users", open: true },
      { title: "Payments", open: false },
    ]);
    const slots = (foldout!["children"] as J[]).map((c) => [c["slot"], c["metadata"]["text"]]);
    expect(slots).toEqual([
      ["overview", "Overview"],
      ["panel-0", "Ana, Luis"],
      ["panel-1", "Paid"],
      ["summary-1", "1 payment"],
    ]);
    expect(component["pageType"]).toBe("detail");
  });
});

describe("ItemOverview", () => {
  test("the key-info card is pinned beside one tab per @panel field", async () => {
    const component = componentOf(await sync(ProductOverview));
    const [grid] = ofType(component, "ResponsiveGrid");
    expect(grid!["metadata"]["gridTemplateColumns"]).toBe("22rem 1fr");
    expect(grid!["metadata"]["stickyAreas"]).toEqual(["keyinfo"]);
    const [card] = ofType(component, "Card");
    expect(card!["slot"]).toBe("keyinfo");
    const [tabs] = ofType(component, "TabLayout");
    expect(tabs!["id"]).toBe("item-tabs");
    expect(tabs!["slot"]).toBe("tabs");
    expect(ofType(tabs!, "Tab").map((t) => [t["metadata"]["label"], t["metadata"]["active"] ?? false])).toEqual([
      ["Details", true],
      ["Stock", false],
    ]);
    expect(component["pageType"]).toBe("detail");
  });
});

// ── GeneralOverview ─────────────────────────────────────────────────────────────────────────

describe("GeneralOverview", () => {
  test("selects the first record and renders the switcher, the overview and the info panel", async () => {
    const inc = await sync(CustomerOverview);
    const component = componentOf(inc);
    const [switcher] = ofType(component, "FormField");
    expect(switcher!["metadata"]["fieldId"]).toBe("record");
    expect(switcher!["metadata"]["label"]).toBe("Customer");
    expect(switcher!["metadata"]["options"].map((o: J) => o["value"])).toEqual(["c1", "c2"]);
    expect(component["initialData"]["record"]).toBe("c1");
    const texts = ofType(component, "Text").map((t) => t["metadata"]["text"]);
    expect(texts).toContain("Overview of Ana");
    expect(texts).toContain("Info of Ana");
    // any change re-renders through switchRecord (an AutoSave trigger, the action advertised)
    expect(component["triggers"]).toContainEqual({ type: "AutoSave", actionId: "switchRecord", debounceMillis: 0 });
    expect(actionIds(inc)).toContain("switchRecord");
  });

  test("switching the record re-renders the overview in place and writes ?record= into the URL", async () => {
    const inc = await sync(CustomerOverview, { actionId: "switchRecord", route: "/tests/customer-overview", componentState: { record: "c2" } });
    const texts = ofType(componentOf(inc), "Text").map((t) => t["metadata"]["text"]);
    expect(texts).toContain("Overview of Luis");
    expect(inc["commands"][0]).toMatchObject({ type: "PushStateToHistory", data: "/tests/customer-overview?record=c2" });
  });

  test("a load reads the record from the URL", async () => {
    const inc = await sync(CustomerOverview, { route: "/tests/customer-overview?record=c2" });
    expect(componentOf(inc)["initialData"]["record"]).toBe("c2");
  });
});

// ── TodoList ────────────────────────────────────────────────────────────────────────────────

describe("TodoList", () => {
  test("pending work as counted buckets in the declared order, each card opening its row", async () => {
    todoRows = TASKS;
    const inc = await sync(MyTodo);
    const component = componentOf(inc);
    const [queue] = ofType(component, "TaskQueue");
    const md = queue!["metadata"];
    expect(md["actionId"]).toBe("openTodoItem");
    expect(md["groups"].map((g: J) => g["label"])).toEqual(["Later (1)", "Today (2)"]);
    expect(md["groups"][1]["items"][0]).toEqual({ id: "t1", title: "Call Ana", caption: "#t1", badges: [{ label: "Urgent", color: "error" }] });
    expect(actionIds(inc)).toContain("openTodoItem");
    expect(component["pageType"]).toBe("collection");
  });

  test("a card click runs actionOn for the clicked row", async () => {
    const inc = await sync(MyTodo, { actionId: "openTodoItem", parameters: { _item: "t2" } });
    expect(JSON.stringify(inc["commands"])).toContain("/tasks/t2");
  });

  test("nothing pending shows the empty state", async () => {
    todoRows = [];
    const component = componentOf(await sync(MyTodo));
    expect(ofType(component, "EmptyState")[0]!["metadata"]["title"]).toBe("All caught up!");
    todoRows = TASKS;
  });
});

// ── CalendarPage ────────────────────────────────────────────────────────────────────────────

describe("CalendarPage", () => {
  test("the toolbar over the month, events stamped with the uniform click action", async () => {
    const inc = await sync(MyCalendar);
    const component = componentOf(inc);
    const [calendar] = ofType(component, "Calendar");
    const md = calendar!["metadata"];
    expect(md["month"]).toBe("2026-12-15");
    expect(md["view"]).toBe("month");
    expect(md["events"].map((e: J) => [e["id"], e["actionId"]])).toEqual([
      ["e1", "openCalendarEvent"],
      ["e2", "openCalendarEvent"],
    ]);
    expect(md["days"]).toEqual([{ date: "2026-12-01", label: "Holiday", tone: "danger" }]);
    expect(md["dayActionId"]).toBe("openCalendarDay");
    const labels = ofType(component, "Button").map((b) => b["metadata"]["label"]);
    expect(labels).toEqual(["‹", "Today", "›", "Month", "Week", "Day", "+ Create"]);
    for (const id of ["previousCalendarMonth", "nextCalendarMonth", "goCalendarToday", "switchCalendarView", "createCalendarEvent", "openCalendarEvent", "openCalendarDay"]) {
      expect(actionIds(inc)).toContain(id);
    }
    expect(component["pageType"]).toBe("collection");
  });

  test("› moves a month forward (clamped), and the events span every month the period touches", async () => {
    const inc = await sync(MyCalendar, { actionId: "nextCalendarMonth", componentState: { month: "2026-12-31" } });
    const md = ofType(componentOf(inc), "Calendar")[0]!["metadata"];
    expect(md["month"]).toBe("2027-01-31");
    expect(md["events"].map((e: J) => e["id"])).toEqual(["e2", "e3"]);
  });

  test("a week that crosses a month asks both months and deduplicates by id", async () => {
    monthsAsked.length = 0;
    const inc = await sync(MyCalendar, { actionId: "switchCalendarView", parameters: { _view: "week" }, componentState: { month: "2026-12-31" } });
    const md = ofType(componentOf(inc), "Calendar")[0]!["metadata"];
    expect(md["view"]).toBe("week");
    expect([...new Set(monthsAsked)]).toEqual(["2026-12", "2027-01"]);
    expect(md["events"].map((e: J) => e["id"])).toEqual(["e1", "e2", "e3"]);
    // the current view's button is the primary one
    const week = ofType(componentOf(inc), "Button").find((b) => b["metadata"]["label"] === "Week")!;
    expect(week["metadata"]["buttonStyle"]).toBe("primary");
  });

  test("an event click runs actionOn for the clicked event", async () => {
    const inc = await sync(MyCalendar, { actionId: "openCalendarEvent", parameters: { _clickedEvent: { id: "e1" } } });
    expect(JSON.stringify(inc)).toContain("Opened Check-in");
  });

  test("goCalendarToDate moves to the date's period; a day click runs actionOnDay", async () => {
    const moved = await sync(MyCalendar, { actionId: "goCalendarToDate", parameters: { _date: "2027-03-04" } });
    expect(ofType(componentOf(moved), "Calendar")[0]!["metadata"]["month"]).toBe("2027-03-04");
    const day = await sync(MyCalendar, { actionId: "openCalendarDay", parameters: { _date: "2026-12-24" } });
    expect(JSON.stringify(day["commands"])).toContain("/days/2026-12-24");
  });

  test("the period of each view", () => {
    const anchor = new Date(Date.UTC(2026, 11, 31)); // a Thursday
    const iso = ([a, b]: [Date, Date]) => [a.toISOString().slice(0, 10), b.toISOString().slice(0, 10)];
    expect(iso(CalendarPage.period("month", anchor))).toEqual(["2026-12-01", "2026-12-31"]);
    expect(iso(CalendarPage.period("week", anchor))).toEqual(["2026-12-28", "2027-01-03"]);
    expect(iso(CalendarPage.period("day", anchor))).toEqual(["2026-12-31", "2026-12-31"]);
    expect(iso(CalendarPage.period("year", anchor))).toEqual(["2026-01-01", "2026-12-31"]);
    expect(iso(CalendarPage.period("rolling", anchor))).toEqual(["2026-12-31", "2027-01-29"]);
    expect(iso(CalendarPage.period("past", anchor, { pastDays: 7 }))).toEqual(["2026-12-25", "2026-12-31"]);
  });

  test("the windows default to thirty days and a page with a switcher drills down through the server", async () => {
    const md = ofType(componentOf(await sync(MyCalendar)), "Calendar")[0]!["metadata"];
    expect(md["rollingDays"]).toBe(30);
    expect(md["pastDays"]).toBe(30);
    expect(md["viewActionId"]).toBe("switchCalendarView");
  });

  test("the year view carries the whole year and asks every month", async () => {
    restrictionMonthsAsked.length = 0;
    const inc = await sync(RoomRestrictions);
    const md = ofType(componentOf(inc), "Calendar")[0]!["metadata"];
    expect(md["view"]).toBe("year");
    expect(md["month"]).toBe("2027-03-10");
    expect(md["days"]).toHaveLength(365);
    expect(md["days"][0]["date"]).toBe("2027-01-01");
    expect(md["days"][364]["date"]).toBe("2027-12-31");
    expect(md["events"]).toHaveLength(24);
    expect(restrictionMonthsAsked).toContain("2027-01-01");
    expect(restrictionMonthsAsked).toContain("2027-12-01");
    expect(md["rollingDays"]).toBe(30);
    expect(md["pastDays"]).toBe(14);
    expect(md["viewActionId"]).toBe("switchCalendarView");
    const labels = ofType(componentOf(inc), "Button").map((b) => b["metadata"]["label"]);
    expect(labels).toEqual(["‹", "Today", "›", "Year", "Next 30 days", "Past 14 days", "Month"]);
  });

  test("the chevrons step a year in the year view", async () => {
    const md = ofType(componentOf(await sync(RoomRestrictions, { actionId: "previousCalendarMonth", componentState: { month: "2027-03-10", view: "year" } })), "Calendar")[0]!["metadata"];
    expect(md["month"]).toBe("2026-03-10");
    expect(md["days"][0]["date"]).toBe("2026-01-01");
  });

  test("the rolling view shows the next days and steps by them", async () => {
    const md = ofType(componentOf(await sync(RoomRestrictions, { actionId: "switchCalendarView", parameters: { _view: "rolling" }, componentState: { month: "2027-03-10" } })), "Calendar")[0]!["metadata"];
    expect(md["view"]).toBe("rolling");
    expect(md["days"]).toHaveLength(30);
    expect(md["days"][0]["date"]).toBe("2027-03-10");
    expect(md["days"][29]["date"]).toBe("2027-04-08");
    // the March and April restrictions: two entries on the same day each
    expect(md["events"].map((e: J) => e["date"])).toEqual(["2027-03-12", "2027-03-12", "2027-04-12", "2027-04-12"]);
    const next = ofType(componentOf(await sync(RoomRestrictions, { actionId: "nextCalendarMonth", componentState: { month: "2027-03-10", view: "rolling" } })), "Calendar")[0]!["metadata"];
    expect(next["month"]).toBe("2027-04-09");
  });

  test("the past view ends on the anchor", async () => {
    const md = ofType(componentOf(await sync(RoomRestrictions, { actionId: "switchCalendarView", parameters: { _view: "past" }, componentState: { month: "2027-03-10" } })), "Calendar")[0]!["metadata"];
    expect(md["view"]).toBe("past");
    expect(md["days"]).toHaveLength(14);
    expect(md["days"][0]["date"]).toBe("2027-02-25");
    expect(md["days"][13]["date"]).toBe("2027-03-10");
    const previous = ofType(componentOf(await sync(RoomRestrictions, { actionId: "previousCalendarMonth", componentState: { month: "2027-03-10", view: "past" } })), "Calendar")[0]!["metadata"];
    expect(previous["month"]).toBe("2027-02-24");
  });

  test("a drill-down into a day: its month without a day view, the day with one; an unknown view is ignored", async () => {
    const month = ofType(componentOf(await sync(RoomRestrictions, { actionId: "switchCalendarView", parameters: { _view: "day", _date: "2027-07-04" }, componentState: { month: "2027-03-10", view: "year" } })), "Calendar")[0]!["metadata"];
    expect(month["view"]).toBe("month");
    expect(month["month"]).toBe("2027-07-04");
    expect(month["days"]).toHaveLength(31);
    const day = ofType(componentOf(await sync(MyCalendar, { actionId: "switchCalendarView", parameters: { _view: "day", _date: "2026-12-24" }, componentState: { month: "2026-12-15" } })), "Calendar")[0]!["metadata"];
    expect(day["view"]).toBe("day");
    expect(day["month"]).toBe("2026-12-24");
    const kept = ofType(componentOf(await sync(MyCalendar, { actionId: "switchCalendarView", parameters: { _view: "decade" }, componentState: { month: "2026-12-15", view: "week" } })), "Calendar")[0]!["metadata"];
    expect(kept["view"]).toBe("week");
  });
});

// ── GanttPage / DataManagement ──────────────────────────────────────────────────────────────

describe("GanttPage", () => {
  test("heading, the full-bleed gantt and the bottom drawer; edge-to-edge", async () => {
    const inc = await sync(ProjectPlan);
    const component = componentOf(inc);
    expect(ofType(component, "Text")[0]!["metadata"]["text"]).toBe("Project plan");
    const md = ofType(component, "Gantt")[0]!["metadata"];
    expect(md["onTaskSelectionActionId"]).toBe("selectGanttTask");
    expect(md["tasks"].map((t: J) => [t["id"], t["start"], t["end"]])).toEqual([
      ["g1", "2026-12-01", "2026-12-10"],
      ["g2", "2026-12-11", "2026-12-20"],
    ]);
    const [drawer] = ofType(component, "Drawer");
    expect(drawer!["metadata"]).toMatchObject({ headerTitle: "Details", position: "bottom", collapsible: true, modeless: true });
    expect(component["pageWidth"]).toBe("edgeToEdge");
    expect(component["pageType"]).toBe("detail");
    expect(actionIds(inc)).toContain("selectGanttTask");
  });

  test("a bar click opens the task's drawer", async () => {
    const inc = await sync(ProjectPlan, { actionId: "selectGanttTask", parameters: { _clickedTaskId: "g1" } });
    const text = JSON.stringify(inc);
    expect(text).toContain("gantt-task-drawer");
    expect(text).toContain("2026-12-01 → 2026-12-10 · 50% completado");
  });
});

describe("DataManagement", () => {
  test("grid by default, the switcher and the panel toggles; full width", async () => {
    const inc = await sync(OrdersManagement);
    const component = componentOf(inc);
    const texts = ofType(component, "Text").map((t) => t["id"] ?? t["metadata"]["text"]);
    expect(texts).toContain("grid");
    expect(texts).not.toContain("gantt");
    const buttons = ofType(component, "Button").map((b) => [b["metadata"]["label"], b["metadata"]["buttonStyle"]]);
    expect(buttons.slice(0, 4)).toEqual([
      ["Grid", "primary"],
      ["Gantt", "tertiary"],
      ["Filters", "primary"],
      ["Summary", "tertiary"],
    ]);
    // the end panel is open, docked beside the content; the bottom one starts closed
    expect(ofType(component, "ResponsiveGrid")[0]!["id"]).toBe("data-management-body");
    expect([...walk(component)].some((n) => n["id"] === "summary")).toBe(false);
    expect(component["pageWidth"]).toBe("fullWidth");
    expect(component["pageType"]).toBe("collection");
    expect(component["initialData"]["view"]).toBe("grid");
  });

  test("switchToGantt flips the view; the toggles open and close the panels", async () => {
    const gantt = componentOf(await sync(OrdersManagement, { actionId: "switchToGantt", componentState: { view: "grid" } }));
    expect(gantt["initialData"]["view"]).toBe("gantt");
    expect(ofType(gantt, "Text").map((t) => t["id"])).toContain("gantt");
    const toggled = componentOf(await sync(OrdersManagement, { actionId: "toggleBottomPanel" }));
    expect([...walk(toggled)].some((n) => n["id"] === "summary")).toBe(true);
    const closed = componentOf(await sync(OrdersManagement, { actionId: "toggleEndPanel" }));
    expect(ofType(closed, "ResponsiveGrid")).toEqual([]);
  });
});

// ── SmartSearchPage / HeroSearch ────────────────────────────────────────────────────────────

describe("SmartSearchPage", () => {
  test("the intro line over the smart search bar, starting empty, with the pre-search content", async () => {
    const component = componentOf(await sync(SmartHotels));
    expect(ofType(component, "Text")[0]).toMatchObject({ id: "page-subtitle", metadata: { text: "Find a hotel" } });
    const [crud] = ofType(component, "Crud");
    expect(crud!["metadata"]["searchable"]).toBe(true);
    expect(crud!["metadata"]["preSearch"][0]["metadata"]["text"]).toBe("Recent searches");
    expect((component["triggers"] as J[]).some((t) => t["type"] === "OnLoad")).toBe(false);
    expect(component["pageType"]).toBe("collection");
  });
});

describe("HeroSearch", () => {
  test("a centered hero over the crud's listing as cards, starting empty", async () => {
    const component = componentOf(await sync(HeroHotels));
    const [hero] = ofType(component, "HeroSection");
    expect(hero!["metadata"]).toMatchObject({ title: "Find your stay", subtitle: "Over 100 hotels", centered: true });
    expect(ofType(component, "Crud")[0]!["metadata"]["crudlType"]).toBe("cards");
    expect((component["triggers"] as J[]).some((t) => t["type"] === "OnLoad")).toBe(false);
    expect(component["pageType"]).toBe("landing");
  });
});

// ── Page inference ──────────────────────────────────────────────────────────────────────────

describe("page inference", () => {
  test("a plain class with MetricCard fields composes the Dashboard archetype", async () => {
    const component = componentOf(await sync(InferredOps));
    expect(ofType(component, "ResponsiveGrid").length).toBeGreaterThan(0);
    const [scoreboard] = ofType(component, "Scoreboard");
    expect((scoreboard!["children"] as J[]).map((m) => m["metadata"]["title"])).toEqual(["Revenue", "Occupancy"]);
    expect(ofType(component, "DashboardPanel")[0]!["metadata"]["title"]).toBe("Monthly sales");
    expect(component["pageType"]).toBe("dashboard");
  });

  test("a class with only buttons and panels composes the Welcome landing; its CTAs run", async () => {
    const inc = await sync(InferredHome);
    const component = componentOf(inc);
    const [hero] = ofType(component, "HeroSection");
    expect(hero!["metadata"]).toMatchObject({ title: "Front desk", centered: true });
    const ctas = (hero!["children"] as J[]).filter((c) => c["metadata"]["type"] === "Button").map((c) => c["metadata"]);
    expect(ctas.map((c) => c["label"])).toEqual(["Start check-in", "Explore rooms"]);
    expect(ctas[0]!["actionId"]).toBe("startCheckin");
    expect(ofType(component, "DashboardPanel")[0]!["metadata"]["title"]).toBe("Today");
    expect(component["pageType"]).toBe("landing");
    expect(pageTypeOf(InferredHome)).toBe("landing");
    expect(actionIds(inc)).toContain("startCheckin");
    const ran = await sync(InferredHome, { actionId: "startCheckin" });
    expect(JSON.stringify(ran)).toContain("started");
  });

  test("a data field keeps a class with buttons a plain form", async () => {
    const component = componentOf(await sync(FormWithButton));
    expect(ofType(component, "HeroSection")).toEqual([]);
    expect(component["pageType"]).toBe("form");
  });

  test("@autoPage(false) opts out", async () => {
    const component = componentOf(await sync(PlainOps));
    expect(ofType(component, "Scoreboard")).toEqual([]);
    expect(ofType(component, "ResponsiveGrid")).toEqual([]);
  });
});

// ── ImportWizard ────────────────────────────────────────────────────────────────────────────

const CSV = "Name,Units,Active\nKeyboard,10,true\nMouse,25,false\n,5,true\nScreen,abc,true\nCable,3,false\n";
const stateOf = (inc: J): J => componentOf(inc)["initialData"];

describe("ImportWizard", () => {
  test("parses, maps, validates and imports only the valid rows", async () => {
    imported = null;
    const first = stateOf(await sync(ProductImport));
    expect(first["__step"]).toBe(1);

    const second = stateOf(await sync(ProductImport, { actionId: "next", componentState: { ...first, pasted: CSV } }));
    expect(second["__step"]).toBe(2);
    const mappings = second["mappings"] as J[];
    expect(mappings.map((m) => m["csvColumn"])).toEqual(["Name", "Units", "Active"]);
    expect(mappings.map((m) => m["targetField"])).toEqual(["name", "units", "active"]);
    expect(mappings[0]!["sample"]).toBe("Keyboard");

    const thirdInc = await sync(ProductImport, { actionId: "next", componentState: second });
    const third = stateOf(thirdInc);
    expect(third["__step"]).toBe(3);
    expect(third["validRows"]).toBe(3);
    expect(third["invalidRows"]).toBe(2);
    const problems = (third["issues"] as J[]).map((i) => i["problem"]);
    expect(problems.some((p) => p.includes("Must not be empty"))).toBe(true);
    expect(problems.some((p) => p.includes("Cannot convert"))).toBe(true);
    expect(JSON.stringify(thirdInc)).toContain("doImport");
    // Next cannot skip the import
    expect(stateOf(await sync(ProductImport, { actionId: "next", componentState: third }))["__step"]).toBe(3);
    expect(imported).toBeNull();

    const done = await sync(ProductImport, { actionId: "doImport", componentState: third });
    expect(imported!.map((p) => p.name)).toEqual(["Keyboard", "Mouse", "Cable"]);
    expect(imported![0]!.units).toBe(10);
    expect(imported![0]!.active).toBe(true);
    const doneState = stateOf(done);
    expect(doneState["__step"]).toBe(4);
    expect(doneState["imported"]).toBe(3);
    expect(doneState["skipped"]).toBe(2);
    expect((done["messages"] as J[]).map((m) => m["text"])).toEqual(["Imported 3 rows (2 skipped)"]);
  });

  test("the target-field cell is an inline select fed by the row class's field names", async () => {
    const first = stateOf(await sync(ProductImport));
    const second = await sync(ProductImport, { actionId: "next", componentState: { ...first, pasted: CSV } });
    const columns: J[] = [];
    const deep = (node: unknown): void => {
      if (Array.isArray(node)) node.forEach(deep);
      else if (node && typeof node === "object") {
        const n = node as J;
        if (n["type"] === "GridColumn") columns.push(n);
        Object.values(n).forEach(deep);
      }
    };
    deep(componentOf(second));
    const target = columns.find((c) => c["id"] === "targetField")!;
    expect(target["editable"]).toBe(true);
    expect(target["editorType"]).toBe("select");
    expect(target["editorOptions"].map((o: J) => o["value"])).toEqual(["", "name", "units", "active"]);
    expect(target["editorOptions"][0]["label"]).toBe("— skip —");
    expect(columns.find((c) => c["id"] === "csvColumn")!["editable"]).toBeFalsy();
  });

  test("edited mappings and semicolon-separated uploads are honoured", async () => {
    imported = null;
    const csv = "Producto;Cantidad\nTeclado;4\nRaton;7\n";
    const dataUri = "data:text/csv;name=productos.csv;base64," + Buffer.from(csv, "utf-8").toString("base64");
    const first = stateOf(await sync(ProductImport));
    const second = stateOf(await sync(ProductImport, { actionId: "next", componentState: { ...first, file: dataUri } }));
    const mappings = second["mappings"] as J[];
    expect(mappings.length).toBe(2);
    expect(mappings.every((m) => m["targetField"] === "")).toBe(true);
    mappings[0]!["targetField"] = "name";
    mappings[1]!["targetField"] = "units";
    const third = stateOf(await sync(ProductImport, { actionId: "next", componentState: second }));
    expect(third["validRows"]).toBe(2);
    expect(third["invalidRows"]).toBe(0);
    await sync(ProductImport, { actionId: "doImport", componentState: third });
    expect(imported!.map((p) => p.name)).toEqual(["Teclado", "Raton"]);
    expect(imported!.map((p) => p.units)).toEqual([4, 7]);
  });

  test("the CSV parser: quotes, doubled quotes, embedded newlines, blank lines, separators", () => {
    expect(parseCsv('a,b\n"1,5","say ""hi"""\r\n\n"multi\nline",x\r')).toEqual([
      ["a", "b"],
      ["1,5", 'say "hi"'],
      ["multi\nline", "x"],
    ]);
    expect(detectSeparator("a;b;c\n1,2;3\n")).toBe(";");
    expect(detectSeparator("a,b,c\n")).toBe(",");
    expect(detectSeparator('"a;b",c\n')).toBe(",");
  });
});
