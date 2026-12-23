// The page archetypes beyond Dashboard / Welcome / CollectionDetail — Foldout, ItemOverview,
// GeneralOverview, TodoList, CalendarPage, GanttPage and DataManagement — the TypeScript port of
// Python's mateu_ui.uidl.archetypes / archetype_pages (and Java's orchestrators). Each is a
// component-tree supplier: its built-in actions are methods named like the action ids its tree
// dispatches, so the plain action path runs them; returning `this` re-renders the page in place.
import {
  Button,
  Calendar,
  CalendarView,
  Card,
  Component,
  Drawer,
  EmptyState,
  FoldoutLayout,
  FormField,
  Gantt,
  HorizontalLayout,
  ResponsiveGrid,
  Tab,
  TabLayout,
  TaskQueue,
  Text,
  VerticalLayout,
  type CalendarDay,
  type CalendarEvent,
  type Chip,
  type FoldoutNavigation,
  type FoldoutPanel,
  type GanttTask,
  type QueueGroup,
} from "./components.js";
import { componentFields, panelTitle, type PanelMarker } from "./archetypes.js";
import { pageWidth } from "./decorators.js";
import { classMarker } from "./meta.js";
import { camelCase } from "../core/naming.js";
import type { RunActionRq } from "../core/request.js";
import type { ActionRequest } from "../core/sync.js";


// ── Foldout ─────────────────────────────────────────────────────────────────────────────────

/**
 * A Redwood-style foldout page: the first component field without `@panel` is the always-visible
 * overview; `@panel(title, { subtitle, icon, open })` fields are lateral fold-out panels.
 */
export abstract class Foldout {
  static readonly mateuPageType = "detail";

  style(): string | null {
    return null;
  }
  /** The big heading of the header band above the columns; defaults to the class `@title`,
   *  undefined hides the band. */
  headerTitle(): string | undefined {
    return classMarker<string>(this.constructor, "title");
  }
  /** Label/Value chips under the header title. */
  headerBadges(): string[] {
    return [];
  }
  /** "vertical" (overview on the left, the default) or "horizontal" (overview across the top). */
  orientation(): "vertical" | "horizontal" {
    return "vertical";
  }
  /** The navigation header (prev/next + go-to-parent); undefined hides it. */
  navigationHeader(): FoldoutNavigation | undefined {
    return undefined;
  }
  /** The action the overview's Edit affordance runs; undefined hides it. */
  overviewEditActionId(): string | undefined {
    return undefined;
  }
  /** What a panel shows while FOLDED (the Redwood summary slot); undefined = title only. */
  panelSummary(_panelFieldName: string): Component | undefined {
    return undefined;
  }

  component(): Component {
    let overview: Component | undefined;
    const panels: FoldoutPanel[] = [];
    for (const [name, markers, value] of componentFields(this)) {
      const panel = markers["panel"] as PanelMarker | undefined;
      if (!panel) {
        overview ??= value;
        continue;
      }
      panels.push({
        id: camelCase(name),
        title: panelTitle(name, markers, panel),
        subtitle: panel.subtitle || undefined,
        icon: panel.icon || undefined,
        open: panel.open ?? true,
        content: value,
        summary: this.panelSummary(name),
      });
    }
    const badges = this.headerBadges();
    return new FoldoutLayout({
      overview,
      panels,
      headerTitle: this.headerTitle(),
      badges: badges.length ? badges : undefined,
      orientation: this.orientation(),
      navigation: this.navigationHeader(),
      overviewEditActionId: this.overviewEditActionId(),
    });
  }
}

// ── ItemOverview ────────────────────────────────────────────────────────────────────────────

/**
 * An item overview page: the first component field without `@panel` is the key-info panel (left,
 * sticky); `@panel(title)` fields become tabs on the right. Override `panelWidth`.
 */
export abstract class ItemOverview {
  static readonly mateuPageType = "detail";

  style(): string | null {
    return null;
  }
  panelWidth(): string {
    return "22rem";
  }

  component(): Component {
    let keyInfo: Component | undefined;
    const tabs: [string, Component][] = [];
    for (const [name, markers, value] of componentFields(this)) {
      const panel = markers["panel"] as PanelMarker | undefined;
      if (!panel) {
        keyInfo ??= value;
        continue;
      }
      tabs.push([panelTitle(name, markers, panel), value]);
    }
    const tabLayout = new TabLayout({ id: "item-tabs", children: tabs.map(([label, c], i) => new Tab({ label, active: i === 0, children: [c] })) });
    if (!keyInfo) return tabLayout;
    // a "keyinfo tabs" template: the fixed-width key-info column pinned beside the tabs
    tabLayout.slot = "tabs";
    return new ResponsiveGrid({
      columns: [this.panelWidth(), "1fr"],
      stackBelow: "48rem",
      gridTemplateAreas: '"keyinfo tabs"',
      stickyAreas: ["keyinfo"],
      content: [new Card({ id: "key-info", content: keyInfo, slot: "keyinfo" }), tabLayout],
    });
  }
}

// ── GeneralOverview ─────────────────────────────────────────────────────────────────────────

/** A General Overview page's built-in affordances (Java's GeneralOverviewDisplay). */
export interface GeneralOverviewDisplay {
  /** Whether the info panel shows (default true). */
  info?: boolean;
  /** Stacked (narrow), the info panel goes ABOVE the overview (default false). */
  promoteInfoSlot?: boolean;
}

/**
 * A record overview page (the Redwood "General Overview" template): a record switcher on top jumps
 * between records without leaving the page; the selected record renders below. Implement
 * `switcherOptions`, `load` and `overview`. Switching re-renders in place (`switchRecord`) and
 * writes `?record=` into the URL.
 */
export abstract class GeneralOverview<Row = unknown> {
  static readonly mateuPageType = "detail";
  /** Any field change re-renders the page (an AutoSave trigger firing this action). */
  static readonly mateuRefresh = { actionId: "switchRecord", debounceMillis: 0 };
  /** The query parameter the selected record rides in. */
  static readonly URL_PARAMETER = "record";

  /** The selected record's id (state). */
  record: string | null = null;

  /** `[value, label]` pairs — value = record id, label = what the user reads. */
  abstract switcherOptions(): [unknown, string][];
  abstract load(recordId: string): Row | null | undefined;
  abstract overview(row: Row): Component;

  /** The switcher's label ("Customer", "Project"…); "" = unlabelled. */
  recordLabel(): string {
    return "";
  }
  emptyOverview(): Component {
    return new EmptyState({ icon: "🗂", title: "Select a record", description: "Pick a record in the switcher above." });
  }
  /** The contextual info panel beside the overview; undefined = none. */
  info(_row: Row): Component | undefined {
    return undefined;
  }
  infoWidth(): string {
    return "20rem";
  }
  display(): GeneralOverviewDisplay {
    return { info: true, promoteInfoSlot: false };
  }

  /** The switcher's pick: re-renders in place. */
  switchRecord(_rq?: ActionRequest): this {
    return this;
  }

  private overviewWithInfo(row: Row): Component {
    const main = this.overview(row);
    const display = { info: true, promoteInfoSlot: false, ...this.display() };
    const info = display.info ? this.info(row) : undefined;
    if (!info) return main;
    main.slot = "main";
    info.slot = "info";
    return new ResponsiveGrid({
      id: "general-overview",
      columns: ["minmax(0, 1fr)", this.infoWidth()],
      stackBelow: "48rem",
      gridTemplateAreas: '"main info"',
      content: display.promoteInfoSlot ? [info, main] : [main, info],
    });
  }

  component(): Component {
    const options = this.switcherOptions() ?? [];
    if (!this.record && options.length) this.record = String(options[0]![0]);
    const row = this.record ? this.load(this.record) : undefined;
    return new VerticalLayout({
      spacing: true,
      content: [
        new FormField({ fieldId: "record", label: this.recordLabel(), options: options.map(([value, label]) => ({ value, label })) }),
        row !== null && row !== undefined ? this.overviewWithInfo(row) : this.emptyOverview(),
      ],
    });
  }
}

// ── TodoList ────────────────────────────────────────────────────────────────────────────────

/**
 * A to-do list page (the Redwood "To-do list" template): pending work as a TaskQueue of counted
 * buckets whose cards ACT when clicked (`actionOn`, typically a route to navigate to). Implement
 * `rows`, `idOf`, `titleOf`, `groupOf` and `actionOn`.
 */
export abstract class TodoList<Row = unknown> {
  static readonly mateuPageType = "collection";
  static readonly mateuActions: readonly string[] = ["openTodoItem"];
  /** The inbound request of the current render / action. */
  protected _rq?: RunActionRq;
  mateuBindRequest(rq: RunActionRq): void {
    this._rq = rq;
  }

  abstract rows(rq: RunActionRq | undefined): Row[];
  abstract idOf(row: Row): unknown;
  abstract titleOf(row: Row): string;
  abstract groupOf(row: Row): string;
  abstract actionOn(row: Row, rq: RunActionRq | undefined): unknown;

  captionOf(_row: Row): string | undefined {
    return undefined;
  }
  badgesOf(_row: Row): Chip[] {
    return [];
  }
  groupLabel(group: string, count: number): string {
    return `${group} (${count})`;
  }
  /** Explicit bucket order (unlisted buckets go last, in first-appearance order). */
  groupOrder(): string[] {
    return [];
  }
  emptyState(): Component {
    return new EmptyState({ icon: "🎉", title: "All caught up!", description: "There is nothing pending on your plate." });
  }

  /** The card click (`_item` = the row's id): the row's `actionOn` result. */
  openTodoItem(action: ActionRequest): unknown {
    const raw = action.parameters["_item"];
    const id = raw === null || raw === undefined ? undefined : String(raw);
    for (const row of this.rows(action.rq)) if (String(this.idOf(row)) === id) return this.actionOn(row, action.rq) ?? this;
    return this;
  }

  component(): Component {
    const rows = this.rows(this._rq) ?? [];
    if (!rows.length) return this.emptyState();
    const buckets = new Map<string, QueueGroup["items"]>();
    for (const row of rows) {
      const key = this.groupOf(row);
      if (!buckets.has(key)) buckets.set(key, []);
      const badges = this.badgesOf(row) ?? [];
      buckets.get(key)!.push({ id: String(this.idOf(row)), title: this.titleOf(row), caption: this.captionOf(row), badges: badges.length ? badges : undefined });
    }
    const keys = [...buckets.keys()];
    const explicit = this.groupOrder();
    if (explicit.length) {
      const rank = (k: string) => (explicit.includes(k) ? explicit.indexOf(k) : explicit.length);
      keys.sort((a, b) => rank(a) - rank(b));
    }
    return new TaskQueue({ actionId: "openTodoItem", groups: keys.map((k) => ({ label: this.groupLabel(k, buckets.get(k)!.length), items: buckets.get(k) })) });
  }
}

// ── CalendarPage ────────────────────────────────────────────────────────────────────────────

const pad2 = (n: number) => String(n).padStart(2, "0");
/** A Date at UTC midnight from `YYYY-MM-DD` (undefined when it does not parse). */
export function parseIsoDate(value: unknown): Date | undefined {
  if (value instanceof Date) return new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  if (!m) return undefined;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]! ? d : undefined;
}
export function isoDateOf(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}
function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86_400_000);
}
/** `d` moved `delta` months, clamped to the target month's length (Java's plusMonths). */
function addMonths(d: Date, delta: number): Date {
  const m = d.getUTCMonth() + delta;
  const year = d.getUTCFullYear() + Math.floor(m / 12);
  const month = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d.getUTCDate(), last)));
}
function today(): Date {
  return parseIsoDate(new Date())!;
}

const VIEW_LABELS: Record<string, string> = { month: "Month", week: "Week", day: "Day", list: "List", year: "Year" };
/** A rolling window's length: at least one day. */
function windowOf(days: number | undefined): number {
  return Math.max(1, Math.trunc(days ?? 30));
}

/**
 * A calendar page (the Redwood "Calendar" template): the calendar toolbar (‹ / Today / ›, the view
 * switcher, an optional "+ Create") over a Calendar whose events ACT when clicked. Implement
 * `events` (once per month the displayed period touches) and `actionOn`. Since 3.4 `views` may also
 * list `year` (the chevrons step by a year; a click on a day or a month drills into it) and the
 * rolling windows `rolling` and `past`, sized by `rollingDays()` and `pastDays()` (the chevrons step
 * by the window).
 */
export abstract class CalendarPage<Event extends CalendarEvent = CalendarEvent> {
  static readonly mateuPageType = "collection";
  static readonly mateuActions: readonly string[] = [
    "previousCalendarMonth",
    "nextCalendarMonth",
    "goCalendarToday",
    "goCalendarToDate",
    "switchCalendarView",
    "openCalendarEvent",
    "openCalendarDay",
    "createCalendarEvent",
  ];
  /** The inbound request of the current render / action. */
  protected _rq?: RunActionRq;
  mateuBindRequest(rq: RunActionRq): void {
    this._rq = rq;
  }

  /** The displayed anchor date (ISO; state). */
  month: string | null = null;
  /** The last clicked event's id (state). */
  eventId: string | null = null;
  /** The current view (state). */
  view: string | null = null;

  /** The events of a month (any day of it). */
  abstract events(month: Date, rq: RunActionRq | undefined): Event[];
  /** What clicking an event does (a route, a Message, a Drawer…); undefined re-renders. */
  abstract actionOn(event: Event, rq: RunActionRq | undefined): unknown;

  initialMonth(): Date {
    return today();
  }
  showCreate(): boolean {
    return false;
  }
  createAction(_rq: RunActionRq | undefined): unknown {
    return undefined;
  }
  /** The views the user may switch between; the first is the initial one. */
  views(): CalendarView[] {
    return [CalendarView.month];
  }
  /** A label and a tone for each date's cell from `from` to `to` (inclusive). */
  days(_from: Date, _to: Date, _rq: RunActionRq | undefined): CalendarDay[] {
    return [];
  }
  daysClickable(): boolean {
    return false;
  }
  actionOnDay(_day: Date, _rq: RunActionRq | undefined): unknown {
    return undefined;
  }
  /** How many days the `rolling` view shows, starting at the anchor date. Default: 30 (since 3.4). */
  rollingDays(): number {
    return 30;
  }
  /** How many days the `past` view shows, ending at the anchor date. Default: 30 (since 3.4). */
  pastDays(): number {
    return 30;
  }

  currentMonth(): Date {
    return (this.month ? parseIsoDate(this.month) : undefined) ?? parseIsoDate(this.initialMonth())!;
  }
  private allowedViews(): CalendarView[] {
    return this.views().length ? this.views() : [CalendarView.month];
  }
  currentView(): CalendarView {
    const allowed = this.allowedViews();
    return allowed.find((v) => v === this.view) ?? allowed[0]!;
  }
  /**
   * The first and last date the view shows around `anchor`; `windows` sizes the rolling views
   * (default 30 days each).
   */
  static period(view: CalendarView, anchor: Date, windows: { rollingDays?: number; pastDays?: number } = {}): [Date, Date] {
    if (view === "day") return [anchor, anchor];
    if (view === "week") {
      const monday = addDays(anchor, -((anchor.getUTCDay() + 6) % 7));
      return [monday, addDays(monday, 6)];
    }
    if (view === "year") return [new Date(Date.UTC(anchor.getUTCFullYear(), 0, 1)), new Date(Date.UTC(anchor.getUTCFullYear(), 11, 31))];
    if (view === "rolling") return [anchor, addDays(anchor, windowOf(windows.rollingDays) - 1)];
    if (view === "past") return [addDays(anchor, -(windowOf(windows.pastDays) - 1)), anchor];
    const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
    return [first, addDays(addMonths(first, 1), -1)];
  }
  /** The events of a period: one `events` call per month it touches, deduplicated by id. */
  eventsOf(from: Date, to: Date): Event[] {
    const byKey = new Map<string, Event>();
    for (let month = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)); month <= to; month = addMonths(month, 1)) {
      for (const e of this.events(month, this._rq) ?? []) {
        const key = e.id !== undefined && e.id !== null ? String(e.id) : `${e.title}@${String(e.date)}`;
        if (!byKey.has(key)) byKey.set(key, e);
      }
    }
    return [...byKey.values()];
  }
  private step(anchor: Date, direction: number): Date {
    const view = this.currentView();
    if (view === "week") return addDays(anchor, 7 * direction);
    if (view === "day") return addDays(anchor, direction);
    if (view === "year") return addMonths(anchor, 12 * direction);
    if (view === "rolling") return addDays(anchor, direction * windowOf(this.rollingDays()));
    if (view === "past") return addDays(anchor, direction * windowOf(this.pastDays()));
    return addMonths(anchor, direction);
  }

  previousCalendarMonth(): this {
    this.month = isoDateOf(this.step(this.currentMonth(), -1));
    return this;
  }
  nextCalendarMonth(): this {
    this.month = isoDateOf(this.step(this.currentMonth(), 1));
    return this;
  }
  goCalendarToday(): this {
    this.month = isoDateOf(today());
    return this;
  }
  /** `_date` (an ISO date a date picker sends): moves to the period holding it. */
  goCalendarToDate(action: ActionRequest): this {
    const d = parseIsoDate(action.parameters["_date"]);
    if (d) this.month = isoDateOf(d);
    return this;
  }
  /**
   * `_view`: switches to it when it is one of `views()` — a requested `day` the page lacks shows the
   * month instead (a drill-down from the year view), any other unknown view is ignored; `_date` (an
   * ISO date, optional — what a drill-down sends): moves there.
   */
  switchCalendarView(action: ActionRequest): this {
    const requested = action.parameters["_view"];
    if (requested !== null && requested !== undefined) {
      const allowed: string[] = this.allowedViews();
      let name = String(requested);
      if (!allowed.includes(name) && name === "day") name = "month";
      if (allowed.includes(name)) this.view = name;
    }
    const d = parseIsoDate(action.parameters["_date"]);
    if (d) this.month = isoDateOf(d);
    return this;
  }
  private windows(): { rollingDays: number; pastDays: number } {
    return { rollingDays: windowOf(this.rollingDays()), pastDays: windowOf(this.pastDays()) };
  }
  /** An event click (`_clickedEvent` = {id, …}): the event's `actionOn` result. */
  openCalendarEvent(action: ActionRequest): unknown {
    const clicked = action.parameters["_clickedEvent"];
    const raw = clicked && typeof clicked === "object" ? (clicked as Record<string, unknown>)["id"] : action.parameters["_eventId"];
    this.eventId = raw === null || raw === undefined ? null : String(raw);
    const [from, to] = CalendarPage.period(this.currentView(), this.currentMonth(), this.windows());
    for (const e of this.eventsOf(from, to)) if (e.id !== undefined && String(e.id) === this.eventId) return this.actionOn(e, action.rq) ?? this;
    return this;
  }
  openCalendarDay(action: ActionRequest): unknown {
    const d = parseIsoDate(action.parameters["_date"]);
    return d ? (this.actionOnDay(d, action.rq) ?? this) : this;
  }
  createCalendarEvent(action: ActionRequest): unknown {
    return this.createAction(action.rq) ?? this;
  }

  component(): Component {
    const anchor = this.currentMonth();
    const view = this.currentView();
    const windows = this.windows();
    const [from, to] = CalendarPage.period(view, anchor, windows);
    // every event chip dispatches one uniform action; the clicked event rides in _clickedEvent
    const events = this.eventsOf(from, to).map((e) => ({ ...e, actionId: "openCalendarEvent" }));
    const buttons: Component[] = [
      new Button({ label: "‹", actionId: "previousCalendarMonth" }),
      new Button({ label: "Today", actionId: "goCalendarToday" }),
      new Button({ label: "›", actionId: "nextCalendarMonth" }),
    ];
    const views = this.views();
    if (views.length > 1) {
      for (const option of views) {
        const label = option === "rolling" ? `Next ${windows.rollingDays} days` : option === "past" ? `Past ${windows.pastDays} days` : (VIEW_LABELS[option] ?? option);
        buttons.push(new Button({ label, actionId: "switchCalendarView", parameters: { _view: option }, buttonStyle: option === view ? "primary" : undefined }));
      }
    }
    if (this.showCreate()) buttons.push(new Button({ label: "+ Create", actionId: "createCalendarEvent", buttonStyle: "primary" }));
    const days = this.days(from, to, this._rq) ?? [];
    return new VerticalLayout({
      spacing: true,
      content: [
        new HorizontalLayout({ spacing: true, wrap: true, style: "align-items: center;", content: buttons }),
        new Calendar({ month: isoDateOf(anchor), events, view, days: days.length ? days.map((d) => ({ ...d, date: isoDateOf(parseIsoDate(d.date) ?? anchor) })) : undefined, dayActionId: this.daysClickable() ? "openCalendarDay" : undefined, rollingDays: windows.rollingDays, pastDays: windows.pastDays, viewActionId: views.length > 1 ? "switchCalendarView" : undefined }),
      ],
    });
  }
}

// ── GanttPage ───────────────────────────────────────────────────────────────────────────────

/**
 * A gantt page (the Redwood "Gantt page" template): a full-bleed Gantt of `tasks`, an optional
 * `detail` docked below, an optional persistent bottom drawer, and a side drawer on a bar click.
 */
@pageWidth("edgeToEdge")
export abstract class GanttPage {
  static readonly mateuPageType = "detail";
  static readonly mateuActions: readonly string[] = ["selectGanttTask"];
  /** The inbound request of the current render / action. */
  protected _rq?: RunActionRq;
  mateuBindRequest(rq: RunActionRq): void {
    this._rq = rq;
  }

  style(): string | null {
    return null;
  }
  abstract tasks(rq: RunActionRq | undefined): GanttTask[];
  detail(_rq: RunActionRq | undefined): Component | undefined {
    return undefined;
  }
  /** A persistent, collapsible bottom drawer of supporting data; undefined = none. */
  bottomPanel(_rq: RunActionRq | undefined): Component | undefined {
    return undefined;
  }
  bottomPanelTitle(): string {
    return "Details";
  }
  /** The heading above the canvas; defaults to the class `@title`, blank hides it. */
  heading(): string | undefined {
    return classMarker<string>(this.constructor, "title");
  }
  /** The drawer a bar click opens. */
  taskDrawer(task: GanttTask): Component {
    return new Drawer({ id: "gantt-task-drawer", headerTitle: task.title, size: "m", content: this.taskDetail(task) });
  }
  taskDetail(task: GanttTask): Component {
    const date = (v: unknown) => (v === undefined || v === null ? "" : String(v instanceof Date ? isoDateOf(parseIsoDate(v)!) : v).slice(0, 10));
    return new Text({ text: `${date(task.start)} → ${date(task.end)} · ${Math.round(task.progress ?? 0)}% completado` });
  }

  /** A bar click (`_clickedTaskId`): the task's drawer; an unknown task re-renders. */
  selectGanttTask(action: ActionRequest): unknown {
    const clicked = action.parameters["_clickedTaskId"];
    const id = clicked === null || clicked === undefined ? undefined : String(clicked);
    const task = (this.tasks(action.rq) ?? []).find((t) => t.id !== undefined && String(t.id) === id);
    return task ? this.taskDrawer(task) : this;
  }

  component(): Component {
    const rq = this._rq;
    const content: Component[] = [];
    const heading = this.heading();
    if (heading) content.push(new Text({ id: "gantt-page-title", text: heading, size: "xl", noMargins: true, style: "font-weight: 600;" }));
    content.push(new Gantt({ id: "gantt", tasks: this.tasks(rq) ?? [], onTaskSelectionActionId: "selectGanttTask" }));
    const d = this.detail(rq);
    if (d) content.push(d);
    const bottom = this.bottomPanel(rq);
    if (bottom) content.push(new Drawer({ id: "gantt-bottom-drawer", headerTitle: this.bottomPanelTitle(), position: "bottom", collapsible: true, modeless: true, content: bottom }));
    return new VerticalLayout({ id: "gantt-page", spacing: true, content });
  }
}

// ── DataManagement ──────────────────────────────────────────────────────────────────────────

/** A panel docked at the end of (or under) a DataManagement page's content. */
export interface DockedPanel {
  id?: string;
  title?: string;
  content?: Component;
  /** Its initial state (default true). */
  open?: boolean;
  /** Its width (end) or maximum height (bottom). */
  size?: string;
}

const DIVIDER = "var(--lumo-contrast-10pct, rgba(0,0,0,.1))";

/**
 * A data management page (the Redwood "Data management" template): the same data as a grid and as a
 * gantt, a toolbar switcher between them (`view`, state), optional docked end / bottom panels.
 * Implement `gridView` and `ganttView`.
 */
@pageWidth("fullWidth")
export abstract class DataManagement {
  static readonly mateuPageType = "collection";
  static readonly mateuActions: readonly string[] = ["switchToGrid", "switchToGantt", "toggleEndPanel", "toggleBottomPanel"];

  /** The active view: "grid" (default) or "gantt" (state). */
  view = "grid";
  /** Whether the end panel is open; null = its own `open`. */
  endOpen: boolean | null = null;
  /** Whether the bottom panel is open; null = its own `open`. */
  bottomOpen: boolean | null = null;

  abstract gridView(): Component;
  abstract ganttView(): Component;

  style(): string | null {
    return null;
  }
  endPanel(): DockedPanel | undefined {
    return undefined;
  }
  bottomPanel(): DockedPanel | undefined {
    return undefined;
  }
  gridLabel(): string {
    return "Grid";
  }
  ganttLabel(): string {
    return "Gantt";
  }
  heading(): string | undefined {
    return classMarker<string>(this.constructor, "title");
  }

  private isOpen(panel: DockedPanel | undefined, state: boolean | null): boolean {
    return !!panel && (state !== null && state !== undefined ? toBool(state) : panel.open !== false);
  }
  switchToGrid(): this {
    this.view = "grid";
    return this;
  }
  switchToGantt(): this {
    this.view = "gantt";
    return this;
  }
  toggleEndPanel(): this {
    this.endOpen = !this.isOpen(this.endPanel(), this.endOpen);
    return this;
  }
  toggleBottomPanel(): this {
    this.bottomOpen = !this.isOpen(this.bottomPanel(), this.bottomOpen);
    return this;
  }

  private static toggle(panel: DockedPanel, actionId: string, open: boolean): Component {
    return new Button({ id: panel.id ? `${panel.id}-toggle` : actionId, label: panel.title ?? "", actionId, buttonStyle: open ? "primary" : "tertiary" });
  }
  private static docked(panel: DockedPanel, closeActionId: string, style: string): Component {
    const header = new HorizontalLayout({
      style: "align-items: center; width: 100%;",
      content: [new Text({ text: panel.title ?? "", size: "m", noMargins: true, style: "font-weight: 600; flex: 1;" }), new Button({ label: "✕", actionId: closeActionId, buttonStyle: "tertiary" })],
    });
    return new VerticalLayout({ id: panel.id, cssClasses: "mateu-docked-panel", style, content: panel.content ? [header, panel.content] : [header] });
  }

  component(): Component {
    const gantt = this.view === "gantt";
    const content: Component[] = [];
    const heading = this.heading();
    if (heading) content.push(new Text({ id: "data-management-title", text: heading, size: "xl", noMargins: true, style: "font-weight: 600;" }));
    const end = this.endPanel();
    const bottom = this.bottomPanel();
    const endOpen = this.isOpen(end, this.endOpen);
    const bottomOpen = this.isOpen(bottom, this.bottomOpen);
    const toolbar: Component[] = [
      new Button({ label: this.gridLabel(), actionId: "switchToGrid", buttonStyle: gantt ? "tertiary" : "primary" }),
      new Button({ label: this.ganttLabel(), actionId: "switchToGantt", buttonStyle: gantt ? "primary" : "tertiary" }),
    ];
    if (end) toolbar.push(DataManagement.toggle(end, "toggleEndPanel", endOpen));
    if (bottom) toolbar.push(DataManagement.toggle(bottom, "toggleBottomPanel", bottomOpen));
    content.push(new HorizontalLayout({ id: "data-management-toolbar", spacing: true, style: "align-items: center;", content: toolbar }));
    let main = gantt ? this.ganttView() : this.gridView();
    if (end && endOpen) {
      // the end panel REFLOWS the content (a fill track + a fixed one), stacking below 48rem
      main = new ResponsiveGrid({
        id: "data-management-body",
        columns: ["minmax(0, 1fr)", end.size || "22rem"],
        stackBelow: "48rem",
        content: [main, DataManagement.docked(end, "toggleEndPanel", `border-left: 1px solid ${DIVIDER}; padding-left: var(--lumo-space-m, 1rem);`)],
      });
    }
    content.push(main);
    if (bottom && bottomOpen) {
      content.push(
        DataManagement.docked(bottom, "toggleBottomPanel", `border-top: 1px solid ${DIVIDER}; padding-top: var(--lumo-space-s, .5rem); max-height: ${bottom.size || "16rem"}; overflow: auto;`),
      );
    }
    return new VerticalLayout({ id: "data-management", spacing: true, content });
  }
}

function toBool(v: unknown): boolean {
  return v === true || v === "true";
}
