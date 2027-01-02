// Fluent components: a tree a view composes in code (ComponentTreeSupplier, archetype panels,
// action results). Each component carries its WIRE type and its members under the wire's names,
// so most of them map one to one; the mapper special-cases the few whose wire shape differs.
import type * as wire from "../dtos/wire.js";
import { COMPONENT } from "../core/reflection.js";

export interface ComponentProps {
  id?: string;
  style?: string;
  cssClasses?: string;
  slot?: string;
  children?: Component[];
  [member: string]: unknown;
}

export abstract class Component {
  declare readonly [COMPONENT]: true;
  abstract readonly wireType: string;
  declare id?: string;
  declare style?: string;
  declare cssClasses?: string;
  declare slot?: string;
  declare children?: Component[];

  constructor(props: ComponentProps = {}) {
    Object.defineProperty(this, COMPONENT, { value: true, enumerable: false });
    Object.assign(this, props);
  }
}

type Ctor<P> = new (props?: P) => Component & P;

/** Declares a fluent component class for a wire type. */
export function fluent<P extends ComponentProps>(wireType: string): Ctor<P> {
  const cls = class extends Component {
    declare readonly wireType: string;
    constructor(props?: P) {
      super(props);
      Object.defineProperty(this, "wireType", { value: wireType, enumerable: false });
    }
  };
  Object.defineProperty(cls, "name", { value: wireType });
  return cls as unknown as Ctor<P>;
}

export interface TextProps extends ComponentProps {
  text?: string;
  container?: string;
  size?: string;
  noMargins?: boolean;
}
export const Text = fluent<TextProps>("Text");

export interface ButtonProps extends ComponentProps {
  label?: string;
  actionId?: string;
  icon?: string;
  color?: string;
  buttonStyle?: string;
  size?: string;
  disabled?: boolean;
  parameters?: Record<string, unknown>;
  shortcut?: string;
  route?: string;
  split?: boolean;
  /** Draws a separator before this item inside its menu (set by {@link menuSeparator} in a group). */
  separatorBefore?: boolean;
  /** The heading of the section this item belongs to inside its menu (set by {@link ActionSection}). */
  section?: string;
  /** An expression (scope `state`, `data`, `appState`, `appData`, `selection`, `selectionCount`);
   *  falsy → disabled. The server evaluates it again before the action runs and refuses it when false. */
  enabledWhen?: string;
  /** An expression; falsy → the item is not drawn. */
  visibleWhen?: string;
  /** The `${…}` text shown while disabled; also the server's refusal when `enabledWhen` is false. */
  disabledReason?: string;
  /** The `${…}` question the client asks (OK/Cancel) before dispatching. */
  confirm?: string;
}
export const Button = fluent<ButtonProps>("Button");

export const VerticalLayout = fluent<ComponentProps & { spacing?: boolean; padding?: boolean; horizontalAlignment?: string; justification?: string }>("VerticalLayout");
export const HorizontalLayout = fluent<ComponentProps & { spacing?: boolean; padding?: boolean; verticalAlignment?: string; justification?: string; wrap?: boolean }>("HorizontalLayout");
export const Div = fluent<ComponentProps>("Div");
export const Card = fluent<ComponentProps & { title?: Component | string; subtitle?: Component | string; content?: Component | string; header?: Component | string; headerPrefix?: Component | string; headerSuffix?: Component | string; footer?: Component | string; media?: Component | string; variants?: string[] }>("Card");
export const Badge = fluent<ComponentProps & { text?: string; color?: string; pill?: boolean }>("Badge");
export const Anchor = fluent<ComponentProps & { text?: string; url?: string; target?: string }>("Anchor");
export const Image = fluent<ComponentProps & { src?: string; alt?: string }>("Image");
export const Icon = fluent<ComponentProps & { icon?: string }>("Icon");
export const Separator = fluent<ComponentProps>("Separator");

export const MetricTrend = { up: "up", down: "down", flat: "flat" } as const;
export interface MetricCardProps extends ComponentProps {
  title?: string;
  value?: string;
  unit?: string;
  trend?: string;
  trendLabel?: string;
  description?: string;
  icon?: string;
  actionId?: string;
  timeframe?: string;
  /** A metric that is good when it falls (overdue invoices): the trend swaps its color. Experimental. */
  lowerIsBetter?: boolean;
}
export const MetricCard = fluent<MetricCardProps>("MetricCard");
export const Scoreboard = fluent<ComponentProps & { cards?: Component[] }>("Scoreboard");
export const HeroSection = fluent<ComponentProps & { title?: string; subtitle?: string; image?: string; centered?: boolean; tone?: string; overline?: string }>("HeroSection");
export const EmptyState = fluent<ComponentProps & { icon?: string; title?: string; description?: string; actionId?: string; actionLabel?: string }>("EmptyState");
export const Notice = fluent<ComponentProps & { text?: string; theme?: string; icon?: string; slim?: boolean; fullWidth?: boolean; actionLabel?: string; actionId?: string; content?: Component[] }>("Notice");
export const BulletedList = fluent<ComponentProps & { items?: string[] }>("BulletedList");
export interface StatusItem {
  id?: string;
  icon?: string;
  title?: string;
  description?: string;
  status?: string;
  statusColor?: string;
  actionLabel?: string;
  actionId?: string;
}
export const StatusList = fluent<ComponentProps & { items?: StatusItem[] }>("StatusList");

/** Something about some lines of a `Code`, drawn under the last one of them: `content` is any component (a
 * discussion, a form with its buttons), whose fields and actions are the page's. No `endLine` (or 0) is `line`
 * itself; `side` says whose numbers they are in a difference. Without `content` the lines are only marked. */
export interface CodeNote {
  line: number;
  endLine?: number;
  side?: "before" | "after";
  content?: Component;
}

/** A piece of code as it is written: monospaced, in colour, with a Copy button; a `${…}` in it is code. With
 *  `before` it shows what changed from that text to `code`; with `lineActionId` each line's number runs that action
 *  with `_line` and `_endLine`, the same line; with Shift, the range from the last line picked (and, in a
 *  difference, `_side`). `firstLine` numbers the first line (0 reads as 1). `sideBySide` puts the two texts of a
 *  difference in two columns when there is room; `notes` are drawn under their lines. Experimental. */
export const Code = fluent<ComponentProps & { code?: string; language?: string; fileName?: string; before?: string; lineNumbers?: boolean; firstLine?: number; wrapLines?: boolean; lineActionId?: string; sideBySide?: boolean; notes?: CodeNote[] }>("Code");

export interface KanbanCard {
  id?: string;
  title?: string;
  description?: string;
  badge?: string;
  color?: string;
  actionId?: string;
}
/** One column of a {@link Kanban}; `limit` is how many cards it should hold (the header says `3/5`). */
export interface KanbanColumn {
  id?: string;
  title?: string;
  color?: string;
  cards?: KanbanCard[];
  limit?: number;
}
/** A kanban board: columns of cards; with a `moveActionId` its cards move. */
export const Kanban = fluent<ComponentProps & { columns?: KanbanColumn[]; moveActionId?: string; columnField?: string; card?: KanbanCard; cardColors?: Record<string, string>; cardRoute?: string; orderField?: string; rowsSource?: object }>("Kanban");

/** An action of an {@link ActionPanel}: populated marks one with data behind it (listed first and
 *  emphasised); a count greater than zero implies it and is shown next to the label. */
export interface ActionPanelItem {
  label?: string;
  actionId?: string;
  parameters?: Record<string, unknown>;
  count?: number;
  populated?: boolean;
  disabled?: boolean;
}
/** A column (or, inline, a block) of an {@link ActionPanel}: a title and its actions. */
export interface ActionPanelCategory {
  title?: string;
  actions?: ActionPanelItem[];
}
export interface ActionPanelProps extends ComponentProps {
  label?: string;
  shortcut?: string;
  categories?: ActionPanelCategory[];
  maxPerCategory?: number;
  hideUnpopulatedToggle?: boolean;
  /** Drawn IN the page as a link cloud (a record page's related records) instead of behind a trigger. Experimental. */
  inline?: boolean;
  /** The link cloud's columns (0 = 3, fewer on narrow screens). Experimental. */
  columns?: number;
}
/** A categorised ACTION PANEL: a trigger opening the record's actions in columns, one per category;
 *  `inline: true` draws the same panel in the page as a link cloud. Returned by an ACTION it opens at
 *  once as a layer (a record's "Actions…"), built only when asked for. Experimental. */
export const ActionPanel = fluent<ActionPanelProps>("ActionPanel");

export interface FormFieldProps extends ComponentProps {
  fieldId: string;
  label?: string;
  dataType?: string;
  stereotype?: string;
  required?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  description?: string;
  autofocus?: boolean;
  step?: number;
  sliderMin?: number;
  sliderMax?: number;
  options?: { value: unknown; label: string }[];
  colspan?: number;
  initialValue?: unknown;
}
/** A form field placed by hand in a component tree (bound to the view's state by its id). */
export const FormField = fluent<FormFieldProps>("FormField");

export interface DrawerProps extends ComponentProps {
  headerTitle?: string;
  subtitle?: string;
  content?: Component;
  header?: Component;
  footer?: Component;
  position?: "start" | "end" | "bottom";
  width?: string;
  size?: "s" | "m" | "l" | "xl";
  maximizable?: boolean;
  collapsible?: boolean;
  modeless?: boolean;
  noPadding?: boolean;
  initialData?: Record<string, unknown>;
  /**
   * BINDS the drawer to the host's state under this path, relative to the level whose action
   * opened it (`roomRates` from a `prices` action edits `prices-roomRates`): Apply writes its state
   * back into the host (dirty until the host's own Save), Cancel drops it. Experimental.
   */
  bind?: string;
}
/** A panel sliding in from a viewport edge over the page (returned from an action). */
export const Drawer = fluent<DrawerProps>("Drawer");

export interface DialogProps extends ComponentProps {
  headerTitle?: string;
  content?: Component;
  header?: Component;
  footer?: Component;
  width?: string;
  height?: string;
  top?: string;
  left?: string;
  draggable?: boolean;
  resizable?: boolean;
  modeless?: boolean;
  noPadding?: boolean;
  closeButtonOnHeader?: boolean;
  /** BINDS the dialog to the host's state under this path (see `DrawerProps.bind`). Experimental. */
  bind?: string;
}
/** A modal (or modeless) dialog over the page (returned from an action). */
export const Dialog = fluent<DialogProps>("Dialog");

/** A place to DROP dragged rows (of a list marked `@dragRows(type)`): a titled area around any content. Declare the
 *  method with `@action()`. Dropping rows of
 *  the `accept`ed type runs `actionId` with its `parameters` plus `_draggedIds` and `_dragType`. The ids come from
 *  the browser: the action checks them as any other input. */
export const DropZone = fluent<ComponentProps & { accept?: string; actionId?: string; parameters?: Record<string, unknown>; title?: string; subtitle?: string; content?: Component[] }>("DropZone");

export const Avatar = fluent<ComponentProps & { name?: string; abbreviation?: string; image?: string }>("Avatar");

export const DashboardPanel = fluent<ComponentProps & { title?: string; subtitle?: string; colSpan?: number; rowSpan?: number; content?: Component }>("DashboardPanel");
/** A responsive CSS grid: `columns` are its tracks (e.g. ["1fr", "15rem"]), `content` its items. */
export const ResponsiveGrid = fluent<ComponentProps & { columns?: string[]; content?: Component[]; gap?: string; stackBelow?: string; reorderable?: boolean }>("ResponsiveGrid");

/** A fluent form: a title, a toolbar of buttons, its content. */
export const Form = fluent<ComponentProps & { title?: string; subtitle?: string; toolbar?: Component[]; buttons?: Component[]; content?: Component[] }>("Form");
export const Breadcrumbs = fluent<ComponentProps & { currentItemText?: string; breadcrumbs?: { text: string; link: string }[] }>("Breadcrumbs");
export const Notification = fluent<ComponentProps & { title?: string; text?: string; duration?: number; position?: string }>("Notification");
/** A custom element (`<name>`), its attributes, the events it raises (`on`) and its content. */
export const Element = fluent<ComponentProps & { name?: string; attributes?: Record<string, string>; on?: Record<string, string>; content?: string }>("Element");
export const Tooltip = fluent<ComponentProps & { text?: string; wrapped?: Component }>("Tooltip");
export const Details = fluent<ComponentProps & { summary?: Component; content?: Component; opened?: boolean }>("Details");
/** Two panes with a draggable splitter. `masterWidth` is the width the master starts with (`"18rem"`);
 * `masterLabel` says what the master is: with it, where there is no room for both, the master folds behind a
 * button with that name. */
export const SplitLayout = fluent<ComponentProps & { master?: Component; detail?: Component; orientation?: "horizontal" | "vertical"; variant?: string; masterWidth?: string; masterLabel?: string }>("SplitLayout");
/** A block of a {@link PlanningBoard}: `start` to `end` (ISO dates, inclusive) on a resource. In a board by hours it
 * also says `startTime` and `endTime` (`"08:10"`); without `end` it ends the day it starts. */
export type PlanningBlock = wire.PlanningBlockDto & { startTime?: string; endTime?: string };
/** Resources (rooms, vehicles, people) by days, or, with `slotMinutes`, against the hours of a day (`dayStart` to
 * `dayEnd`): the actions are then told local dates and times (`2027-01-04T08:30`). */
export const PlanningBoard = fluent<ComponentProps & Partial<Omit<wire.PlanningBoardDto, "type" | "blocks">> & { blocks?: PlanningBlock[] }>("PlanningBoard");
export const ConfirmDialog = fluent<
  ComponentProps & { header?: string; content?: Component; canCancel?: boolean; canReject?: boolean; confirmText?: string; cancelText?: string; rejectText?: string; confirmActionId?: string; cancelActionId?: string; rejectActionId?: string; openedCondition?: string }
>("ConfirmDialog");

type ButtonInstance = InstanceType<typeof Button>;

/** A named section inside a menu: its items get `section` = `label` (Java's `ActionSection`). */
export class ActionSection {
  readonly items: ActionItem[];
  constructor(
    readonly label: string,
    ...items: ActionItem[]
  ) {
    this.items = items;
  }
}

/** A separator inside a menu: the item after it draws a separator before itself (Java's `MenuSeparator`). */
export class MenuSeparator {
  static readonly INSTANCE = new MenuSeparator();
}
/** A separator between two items of a menu. */
export function menuSeparator(): MenuSeparator {
  return MenuSeparator.INSTANCE;
}

/** An item of a button group: a button (a nested group is a button with children), a section or a separator. */
export type ActionItem = ButtonInstance | ActionSection | MenuSeparator;

/** Sections into their items (carrying the section's label), separators into the `separatorBefore`
 *  of the next item; a trailing separator is dropped. */
export function flattenActionItems(items: ActionItem[]): ButtonInstance[] {
  const out: ButtonInstance[] = [];
  let separator = false;
  const add = (list: ActionItem[], section: string | undefined) => {
    for (const item of list) {
      if (item instanceof MenuSeparator) separator = true;
      else if (item instanceof ActionSection) add(item.items, item.label);
      else {
        let b = item;
        if (section !== undefined || separator) b = new Button({ ...item, ...(section !== undefined ? { section } : {}), ...(separator ? { separatorBefore: true } : {}) });
        separator = false;
        out.push(b);
      }
    }
  };
  add(items, undefined);
  return out;
}

/** A SPLIT button: `primary` runs its own action, the arrow opens the rest (which may nest groups,
 *  name sections and draw separators). */
export function splitButton(primary: ButtonInstance, ...rest: ActionItem[]): ButtonInstance {
  return new Button({ ...primary, children: flattenActionItems(rest), split: true });
}
/** A dropdown button group labelled `label`; its items may nest groups (submenus), name sections
 *  ({@link ActionSection}) and draw separators ({@link menuSeparator}). */
export function buttonGroup(label: string, ...items: ActionItem[]): ButtonInstance {
  return new Button({ label, children: flattenActionItems(items) });
}

/** A view embedded in another page as an island of its own (its own state, actions and data). */
export class EmbeddedView extends Component {
  declare readonly wireType: string;
  constructor(readonly view: object) {
    super({});
    Object.defineProperty(this, "wireType", { value: "EmbeddedView", enumerable: false });
  }
}

export interface ListingColumn {
  id: string;
  label?: string;
  dataType?: string;
  stereotype?: string;
  sortable?: boolean;
  identifier?: boolean;
  width?: string;
  align?: string;
  tones?: Record<string, string>;
  priority?: number;
  actionId?: string;
  /** The icon each value is drawn as: value → {icon, tone, label} (3.0.23). */
  icons?: Record<string, { icon: string; tone?: string; label?: string }>;
  /** Cell tone rules, in order (3.0.23). */
  toneWhen?: { expression: string; tone: string }[];
}
/** A listing placed in a component tree (rows from a REST source or the view's `search`). */
export const ListingComponent = fluent<
  ComponentProps & {
    title?: string;
    subtitle?: string;
    columns?: ListingColumn[];
    searchable?: boolean;
    pageSize?: number;
    gridLayout?: string;
    /** The layouts the user may switch the results between (table | list | cards |
     *  masterDetail), `gridLayout` being the default; empty = no view switcher. */
    gridLayouts?: string[];
    listingType?: string;
    toolbar?: Component[];
    groupActions?: Component[];
    header?: Component[];
    footer?: Component[];
    preSearch?: Component[];
    rowsSource?: Record<string, unknown>;
    rowRoute?: string;
    [flag: string]: unknown;
  }
>("Crud");

// ── Archetype building blocks: tabs, foldouts, task queues, calendars, gantt charts ─────────────

export const TabLayout = fluent<ComponentProps & { orientation?: string; variant?: string; groupRelationship?: string; adaptable?: boolean }>("TabLayout");
export const Tab = fluent<ComponentProps & { label?: string; active?: boolean; badge?: string; tone?: "info" | "success" | "warning" | "danger"; shortcut?: string; routeKey?: string }>("Tab");

/** One lateral panel of a {@link FoldoutLayout}: `open` is its initial state. */
export interface FoldoutPanel {
  id?: string;
  title?: string;
  subtitle?: string;
  icon?: string;
  open?: boolean;
  /** The expanded panel's CSS width (e.g. "40rem"); unset = the renderer's default. */
  width?: string;
  content?: Component;
  /** What the panel shows while FOLDED (the Redwood foldout-panel summary slot). */
  summary?: Component;
  /** The author left `open` undecided: the renderer opens it while it fits the row. */
  autoOpen?: boolean;
}
/** A foldout's navigation header: prev/next + go-to-parent (each a method's action id). */
export interface FoldoutNavigation {
  title?: string;
  parentLabel?: string;
  parentActionId?: string;
  previousActionId?: string;
  nextActionId?: string;
}
/** An always-visible overview beside lateral fold-out panels (the Redwood foldout layout). */
export const FoldoutLayout = fluent<
  ComponentProps & { overview?: Component; panels?: FoldoutPanel[]; headerTitle?: string; badges?: string[]; orientation?: "vertical" | "horizontal"; navigation?: FoldoutNavigation; overviewEditActionId?: string }
>("FoldoutLayout");

/** A chip of a queue card (due date, priority…). */
export interface Chip {
  label: string;
  color?: string;
}
export interface QueueItem {
  id?: string;
  title?: string;
  caption?: string;
  badges?: Chip[];
  selected?: boolean;
  actionId?: string;
  actionLabel?: string;
}
export interface QueueGroup {
  label?: string;
  items?: QueueItem[];
}
/** Groups of clickable work cards (each card dispatches `actionId` with `_item` = its id). */
export const TaskQueue = fluent<ComponentProps & { actionId?: string; groups?: QueueGroup[] }>("TaskQueue");

/**
 * The views a Calendar can show. Since 3.4 (experimental): `year` (twelve mini-months, a click on a
 * day or a month drilling into it), `rolling` (the `rollingDays` days STARTING at the anchor) and
 * `past` (the `pastDays` days ENDING at it).
 */
export const CalendarView = { month: "month", week: "week", day: "day", list: "list", year: "year", rolling: "rolling", past: "past" } as const;
export type CalendarView = (typeof CalendarView)[keyof typeof CalendarView];
/** An event of a Calendar: `date` (and `endDate`) as ISO dates (`2026-12-01`) or Dates. */
export interface CalendarEvent {
  id?: string;
  title?: string;
  date?: string | Date;
  endDate?: string | Date;
  startTime?: string;
  endTime?: string;
  color?: string;
  actionId?: string;
}
/** A label and a tone for one date's cell. */
export interface CalendarDay {
  date: string | Date;
  label?: string;
  tone?: string;
}
/**
 * A calendar with events. `rollingDays` / `pastDays` size the `rolling` / `past` windows (absent:
 * 30 days each); `viewActionId`, when set, makes a drill-down (a day or a month of the year view, a
 * day's "+N more") dispatch that action with `_view` and `_date` instead of switching in place —
 * what `CalendarPage` does. The three are experimental (since 3.4).
 */
export const Calendar = fluent<ComponentProps & { month?: string | Date; events?: CalendarEvent[]; view?: string; views?: string[]; days?: CalendarDay[]; dayActionId?: string; rollingDays?: number; pastDays?: number; viewActionId?: string }>("Calendar");

/** A bar of a Gantt chart: `start`/`end` as ISO dates or Dates, `progress` 0–100. */
export interface GanttTask {
  id?: string;
  title?: string;
  start?: string | Date;
  end?: string | Date;
  progress?: number;
  color?: string;
}
export const Gantt = fluent<ComponentProps & { tasks?: GanttTask[]; onTaskSelectionActionId?: string }>("Gantt");

// ── The long tail: layouts, navigation pieces, grids, chat and editors ──────────────────────────

export const Container = fluent<ComponentProps & { content?: Component }>("Container");
export const FullWidth = fluent<ComponentProps & { content?: Component }>("FullWidth");
export const Scroller = fluent<ComponentProps & { content?: Component }>("Scroller");
export const FormItem = fluent<ComponentProps & { content?: Component[] }>("FormItem");
export const FormSubSection = fluent<ComponentProps & { title?: string; content?: Component[] }>("FormSubSection");
export const MasterDetailLayout = fluent<ComponentProps & { master?: Component; detail?: Component; orientation?: "horizontal" | "vertical"; variant?: string }>("MasterDetailLayout");
export const CarouselLayout = fluent<ComponentProps & { content?: Component[]; auto?: boolean; duration?: number; dots?: boolean; loop?: boolean }>("CarouselLayout");
export const BoardLayoutItem = fluent<ComponentProps & { content?: Component; boardCols?: number }>("BoardLayoutItem");
export const BoardLayoutRow = fluent<ComponentProps & { content?: Component[] }>("BoardLayoutRow");
export const BoardLayout = fluent<ComponentProps & { rows?: Component[] }>("BoardLayout");

/** An entry of a ContextMenu, Directory or MenuBar: a route (`path`) or a group (`submenu`). */
export interface MenuOption {
  label: string;
  path?: string;
  submenu?: MenuOption[];
}
export const ContextMenu = fluent<ComponentProps & { menu?: MenuOption[]; wrapped?: Component; activateOnLeftClick?: boolean }>("ContextMenu");
export const Directory = fluent<ComponentProps & { menu?: MenuOption[] }>("Directory");
export const MenuBar = fluent<ComponentProps & { options?: MenuOption[] }>("MenuBar");

/** A page of rows (or components) a Grid or VirtualList shows. */
export interface PageOf<T> {
  content: T[];
  totalElements: number;
}
export const GridColumn = fluent<ComponentProps & { label?: string; dataType?: string; stereotype?: string; width?: string; align?: string; sortable?: boolean; frozen?: boolean }>("GridColumn");
export const GridGroupColumn = fluent<ComponentProps & { label?: string; columns?: Component[] }>("GridGroupColumn");
/** A fluent grid: its columns (`content`, GridColumn / GridGroupColumn) over a page of rows. */
export const Grid = fluent<ComponentProps & { content?: Component[]; page?: PageOf<Record<string, unknown>>; tree?: boolean; expanded?: boolean; rowStripes?: boolean; compact?: boolean; noBorder?: boolean; wrapCellContent?: boolean }>("Grid");
export const VirtualList = fluent<ComponentProps & { page?: PageOf<Component> }>("VirtualList");

export const Chat = fluent<ComponentProps & { sseUrl?: string }>("Chat");
/** One message of a MessageList; `text` is Markdown. `mine` puts it on the side of whoever is reading; `content`
 * holds components under the text and `actions` small buttons below it; `writing` says it is still being written:
 * its `text` takes the page's values (`${state.answer}`). */
export interface MessageListItem {
  id?: string;
  text?: string;
  userName?: string;
  time?: string;
  userImg?: string;
  userAbbr?: string;
  userColorIndex?: number;
  mine?: boolean;
  content?: Component[];
  actions?: Component[];
  writing?: boolean;
}
/** A conversation. With an `input` it is a whole conversation panel: it takes the height left on the page, the
 * messages scroll inside it and the box is always at the bottom; `emptyText` is what it says before the first. */
export const MessageList = fluent<ComponentProps & { items?: MessageListItem[]; input?: Component; emptyText?: string }>("MessageList");
/** Where a message is written: sending runs `actionId` with the text as the `message` parameter. With
 * `attachments` files can be picked (they travel as `files`); while `busy`, Stop (`stopActionId`) replaces Send.
 * Each new `text` replaces what is written in the box, for the person to go on from. */
export const MessageInput = fluent<ComponentProps & { actionId?: string; placeholder?: string; attachments?: boolean; busy?: boolean; stopActionId?: string; text?: string }>("MessageInput");
export const NotFound = fluent<ComponentProps & { title?: string; message?: string; backRoute?: string; backLabel?: string }>("NotFound");
export const CookieConsent = fluent<ComponentProps & { message?: string; dismiss?: string; learnMore?: string; learnMoreLink?: string; position?: "Top" | "Bottom" | "TopLeft" | "TopRight" | "BottomLeft" | "BottomRight"; cookieName?: string }>("CookieConsent");
export const FormEditor = fluent<ComponentProps & { value?: string }>("FormEditor");
export const Workflow = fluent<ComponentProps & { value?: string }>("Workflow");

/** Where a MicroFrontend is resolved for its first paint: the renderer (`CLIENT`) or the host (`SERVER`). */
export type Resolve = "CLIENT" | "SERVER";
/** How much of its own page chrome an EMBEDDED MicroFrontend keeps (any value makes it embedded). */
export type EmbeddedChrome = "NONE" | "COMPACT" | "PAGE";

export interface MicroFrontendProps extends ComponentProps {
  baseUrl?: string;
  route?: string;
  /** Extra app state seeded into the island's requests. */
  appState?: Record<string, unknown>;
  /**
   * Who asks the remote for the first paint: the renderer (`CLIENT`, the default — the wire is
   * exactly as before) or the host while it builds the view (`SERVER`: the base url must be under a
   * registered remote; slow, failing or down → as CLIENT). EXPERIMENTAL.
   */
  resolve?: Resolve;
  /** How long the host waits for it when SERVER-resolved; undefined = the remote's default. */
  timeoutMs?: number;
  serverSideType?: string;
  consumedRoute?: string;
  actionId?: string;
  /**
   * Set = EMBEDDED in this page, a block rather than a page of its own: it never names the window,
   * touches the address bar or the favicon, and draws no breadcrumb; NONE also drops its page
   * header, COMPACT keeps only the header actions, PAGE the header as is. EXPERIMENTAL.
   */
  chrome?: EmbeddedChrome;
}
/** A remote Mateu UI embedded as an island inside this page (it runs its own sync loop). */
export const MicroFrontend = fluent<MicroFrontendProps>("MicroFrontend");

export interface ContentSlotProps extends ComponentProps {
  /** `application.screen.name`: lower case words, dot-separated, at least three segments. */
  key?: string;
  fallback?: string;
  /** How long the host waits for the content; undefined = the content remote's default. */
  timeoutMs?: number;
  /** For the content editors (the backoffice). */
  description?: string;
  /** Lets the renderer ask when the content does not arrive in time. */
  degradeToClient?: boolean;
}
/**
 * A hole for managed content filled by the content service, resolved by the host while it builds
 * the view and replaced by its `fallback` (nothing when blank) when there is none. EXPERIMENTAL; the
 * fluent twin of the `@contentSlot` field decorator.
 */
export const ContentSlot = fluent<ContentSlotProps>("ContentSlot");

/** The link of a field, for a view that computes it: `link(fieldName)` returns one, or nothing (Java's LinkSupplier). */
export interface NavLink {
  href: string;
  icon?: string;
  title?: string;
  target?: string;
}
export interface LinkSupplier {
  link(fieldName: string): NavLink | null | undefined;
}

// ── Every other component of the catalogue: its members under the wire names ───────────────────
/** A stack of collapsible panels where one or more can be expanded at a time. */
export const AccordionLayout = fluent<ComponentProps & { panels?: Component[]; variant?: unknown }>("AccordionLayout");
/** One collapsible panel of an accordion, with a label and its content. */
export const AccordionPanel = fluent<ComponentProps & { label?: string; content?: Component; active?: boolean; disabled?: boolean }>("AccordionPanel");
/** Priced extras with a live running total (e.g. upsell packages at check-in): a responsive grid of AddOn cards, each with a +/✓ toggle, and a header-right total (`totalLabel` + `currency` + sum of added prices, computed client-side). */
export const AddOnPicker = fluent<ComponentProps & { totalLabel?: string; currency?: string; actionId?: string; items?: unknown[] }>("AddOnPicker");
/** A compact row of overlapping avatars that collapses extras into a +N chip. */
export const AvatarGroup = fluent<ComponentProps & { avatars?: Component[]; maxItemsVisible?: number }>("AvatarGroup");
/** A BPMN diagram rendered from BPMN 2.0 XML. */
export const Bpmn = fluent<ComponentProps & { xml?: string }>("Bpmn");
/** A highlighted call-to-action block: an icon, a title, a description and an optional CTA button (`ctaLabel` + `actionId`). `theme` tints it — one of `"info"`, `"success"`, `"warning"` or `"danger"` (default info). */
export const CalloutCard = fluent<ComponentProps & { title?: string; description?: string; icon?: string; ctaLabel?: string; actionId?: string; theme?: string }>("CalloutCard");
/** A chart (bar, line, pie and others) drawn from labelled datasets. */
export const Chart = fluent<ComponentProps & { chartType?: unknown; chartData?: unknown; chartOptions?: unknown; /** Runs when a point, a bar or a slice is pressed, told `_label`, `_dataset`, `_index` and `_value`. */ actionId?: string }>("Chart");
/** A checklist with a progress bar: a list of ChecklistItems (done/undone) and a header showing how many are complete. */
export const Checklist = fluent<ComponentProps & { title?: string; items?: unknown[] }>("Checklist");
/** A read-only discussion thread: a list of Comments, each with an author, text, timestamp and nested `replies`. */
export const CommentThread = fluent<ComponentProps & { comments?: unknown[] }>("CommentThread");
/** A side-by-side comparison of two values (e.g. two periods, plans or options): a `title`, a left and right label+value, and a `delta` with a `trend` (`"up"` / `"down"` / `"flat"`) between them. */
export const ComparisonCard = fluent<ComponentProps & { title?: string; leftLabel?: string; leftValue?: string; rightLabel?: string; rightValue?: string; delta?: string; trend?: string; lowerIsBetter?: boolean }>("ComparisonCard");
/** A reference to a named business component in the ComponentCatalog: drop `new ComponentRef("AgencySelector")` anywhere a component goes and it stands for that catalogue entry's bound composition. */
export const ComponentRef = fluent<ComponentProps & { ref?: string }>("ComponentRef");
/** A genuinely NEW component type the platform does not ship: the explicit, relegated per-renderer escape hatch. */
export const CustomComponent = fluent<ComponentProps & { name?: string; props?: unknown; content?: Component[] }>("CustomComponent");
/** A responsive grid of dashboard tiles (Scoreboard, DashboardPanel, MetricCard or any other component). `columns` fixes the number of grid columns; 0 (the default) lets the renderer pick a responsive column count. */
export const DashboardLayout = fluent<ComponentProps & { columns?: number; items?: Component[] }>("DashboardLayout");
/** A persistent context banner for the entity a flow operates on (e.g. the guest of a check-in wizard): the `title` with its `badges` (Chips), a `subtitle`, key `facts` (Fact label-over-value pairs) and one highlighted metric on the right (`metricLabel`, big accent-colored `metricValue`, `metricCaption`). */
export const EntityHeader = fluent<ComponentProps & { title?: string; badges?: unknown[]; subtitle?: string; facts?: unknown[]; metricLabel?: string; metricValue?: string; metricCaption?: string }>("EntityHeader");
/** A read-only FAQ list: collapsible question/answer rows. */
export const Faq = fluent<ComponentProps & { items?: unknown[] }>("Faq");
/** A responsive grid of feature cards (icon + title + description), for landing/marketing pages. */
export const FeatureGrid = fluent<ComponentProps & { features?: unknown[]; columns?: number }>("FeatureGrid");
/** A read-only list of attached files, each shown with a type icon, name and size. */
export const FileList = fluent<ComponentProps & { files?: unknown[] }>("FileList");
/** One lateral panel of a FoldoutLayout: a category of information associated to the record shown in the overview. */
export const FoldoutPanel = fluent<ComponentProps & { title?: string; subtitle?: string; icon?: string; open?: boolean; width?: string; content?: Component; summary?: Component; autoOpen?: boolean }>("FoldoutPanel");
/** A responsive form grid: its `content` (fields, rows) flows into up to `maxColumns` columns, with labels on top or, with `labelsAside`, to the left of each field. */
export const FormLayout = fluent<ComponentProps & { content?: Component[]; autoResponsive?: boolean; labelsAside?: boolean; maxColumns?: number; columnWidth?: string; expandColumns?: boolean; expandFields?: boolean; responsiveSteps?: unknown; itemLabelWidth?: string; columnSpacing?: string; itemRowSpacing?: string; itemLabelSpacing?: string }>("FormLayout");
/** A titled section of a form that groups fields, with an optional toolbar. */
export const FormSection = fluent<ComponentProps & { title?: string; toolbar?: unknown[]; content?: Component[] }>("FormSection");
/** A read-only conversion funnel: stacked horizontal bars, each narrower than the last, showing how a value drops through stages with the conversion percentage between them. */
export const Funnel = fluent<ComponentProps & { stages?: unknown[] }>("Funnel");
/** A read-only calendar heatmap (GitHub-contributions style): one square per day, laid out in week-columns, colored by intensity from 0 to the maximum value. */
export const Heatmap = fluent<ComponentProps & { cells?: unknown[] }>("Heatmap");
/** A folio/invoice breakdown with a total: `lines` (LedgerLine) rendered as concept-left, monospace-amount-right rows (negative amounts in error red, included lines show their label instead of an amount), then a divider and the `totalLabel` with the big `total` (`null` → the client computes the sum of non-included amounts). */
export const Ledger = fluent<ComponentProps & { currency?: string; totalLabel?: string; lines?: unknown[]; total?: number }>("Ledger");
/** A street map: tiles centred on `position` ("lat, lon") at `zoom`, with optional `markers`. */
const MapComponent = fluent<ComponentProps & { position?: string; zoom?: string; markers?: unknown[]; markerActionId?: string; tileUrl?: string; attribution?: string }>("Map");
export { MapComponent as Map };
/** A block of text rendered from Markdown. */
export const Markdown = fluent<ComponentProps & { markdown?: string }>("Markdown");
/** Consumption against a limit (e.g. balance vs preauthorization): a small-caps `label`, the formatted `value` big with the `unit` symbol appended, a progress track filled to `value/max`, and a muted `caption` (absent → the computed fill percent). */
export const Meter = fluent<ComponentProps & { label?: string; value?: number; max?: number; unit?: string; caption?: string; warnAt?: number; dangerAt?: number }>("Meter");
/** A current-vs-upgrade offer card: an optional `image` header, a floating `tag` chip, `title` + `subtitle`, `features` as outline chips and a footer. */
export const OfferCard = fluent<ComponentProps & { tag?: string; title?: string; subtitle?: string; image?: string; features?: unknown[]; priceLabel?: string; actionLabel?: string; actionId?: string; current?: boolean; currentLabel?: string; added?: boolean; addedLabel?: string }>("OfferCard");
/** A read-only hierarchy chart (org chart, category tree) of a single `root` OrgNode. */
export const OrgChart = fluent<ComponentProps & { root?: unknown; display?: unknown; focus?: string }>("OrgChart");
/** A payment method picker with context and confirm CTA: a row of segmented buttons (PaymentMethod, initial selection seeded from `selected`, toggled client-side), an optional success-tinted context chip (`contextLabel` over `contextValue`) and a primary `confirmLabel` button dispatching `actionId` with `{ "_method": selectedId }`. */
export const PaymentPicker = fluent<ComponentProps & { actionId?: string; methodActionId?: string; methods?: unknown[]; selected?: string; contextLabel?: string; contextValue?: string; confirmLabel?: string }>("PaymentPicker");
/** A popover: the `wrapped` component, and the `content` shown in a small floating panel next to it — on click by default, or on hover/focus with `trigger = hover` (read-only details: a rate breakdown, a reservation summary). */
export const Popover = fluent<ComponentProps & { content?: Component; wrapped?: Component; trigger?: unknown }>("Popover");
/** A pricing / plan-comparison table: a row of PricingPlan cards side by side, one optionally marked `featured` (highlighted). */
export const PricingTable = fluent<ComponentProps & { plans?: unknown[] }>("PricingTable");
/** A monitored-automations health board: a bordered list of ProcessItem rows, each with a colored status dot, the process name and involved systems, OK/warning/error counters and an optional fix button dispatching the item's `actionId` with no parameters. */
export const ProcessMonitor = fluent<ComponentProps & { items?: unknown[] }>("ProcessMonitor");
/** A progress bar showing a value between a minimum and maximum, or an indeterminate wait. */
export const ProgressBar = fluent<ComponentProps & { indeterminate?: boolean; min?: number; max?: number; value?: number; valueKey?: string; text?: string; theme?: string }>("ProgressBar");
/** A read-only horizontal progress indicator: a row of numbered Steps connected by a line, showing where a multi-step process stands. */
export const ProgressSteps = fluent<ComponentProps & { steps?: unknown[]; vertical?: boolean; resultTitle?: string }>("ProgressSteps");
/** COMPARE AND MERGE: two (or more) records of the same type side by side, one column per record and one row per field, with the rows whose values differ highlighted and a pick per row ("use the value from A") — plus a free edit where a field is editable. */
export const RecordMerge = fluent<ComponentProps & { title?: string; records?: unknown[]; fields?: unknown[]; mergeActionId?: string; mergeLabel?: string; parameters?: unknown; differencesOnly?: boolean }>("RecordMerge");
/** An availability/selection grid (e.g. a room picker): a CSS grid of ResourceItem cards with a fixed `columns` count (0/absent → responsive auto-fill). */
export const ResourceGrid = fluent<ComponentProps & { actionId?: string; columns?: number; recommendedLabel?: string; items?: unknown[] }>("ResourceGrid");
/** A shimmering placeholder shown while real content loads. */
export const Skeleton = fluent<ComponentProps & { variant?: unknown; count?: number }>("Skeleton");
/** Places a component into a named slot of a template. */
export const Slotted = fluent<ComponentProps & { content?: Component }>("Slotted");
/** A compact KPI stat: a label, a big value (with optional unit), a delta with a trend direction (`"up"` / `"down"` / `"flat"`) and an inline sparkline drawn from `spark`. */
export const Stat = fluent<ComponentProps & { label?: string; value?: string; unit?: string; delta?: string; trend?: string; spark?: unknown[]; actionId?: string; lowerIsBetter?: boolean }>("Stat");
/** A subtask completion banner (e.g. "pax 1/4 registered"): a `label`, `done`/`total` pills (filled up to `done`) and a right-aligned button (`actionLabel` + `actionId`, dispatched with no parameters; hidden when absent). */
export const TaskProgress = fluent<ComponentProps & { label?: string; total?: number; done?: number; actionLabel?: string; actionId?: string }>("TaskProgress");
/** A responsive grid of testimonial / quote cards (a quote, an author with role and avatar, an optional star rating), for landing/marketing pages. */
export const Testimonials = fluent<ComponentProps & { items?: unknown[] }>("Testimonials");
/** A read-only vertical timeline / activity feed: a chronological list of TimelineItems, each a dot on a vertical rail with a title, optional description, timestamp label and icon. */
export const Timeline = fluent<ComponentProps & { items?: unknown[] }>("Timeline");
/** A read-only lightweight line/area chart: a single series of `values` plotted as an SVG line (optionally area-filled), with optional x-axis `labels`, min/max markers and a hover tooltip. */
export const TrendChart = fluent<ComponentProps & { title?: string; values?: unknown[]; labels?: unknown[]; color?: string; area?: boolean }>("TrendChart");
