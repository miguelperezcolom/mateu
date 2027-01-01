// The authoring surface: TC39 (stage 3) decorators. Every decorator is a factory — `@required()`,
// `@section("Identity")`, `@button()` — so the rule is the same for all of them. The names and the
// options are the other servers' (Java's annotations, .NET's attributes, Python's markers) in
// camelCase.
import { mark, marker, prependMarker, type Ctor } from "./meta.js";
import type { EnumLike } from "../core/reflection.js";

type AnyDecorator = (value: unknown, context: DecoratorContext) => void;

// ── Class: routing and page identity ──────────────────────────────────────────────────────────

/** A routed view: the class answers `route` (`""` = the mount's root). */
export function ui(route: string): AnyDecorator {
  return marker({ ui: route });
}

export interface AppOptions {
  /** A bell over the inbox the server keeps (`InboxStore`), for an app with no `notifications()` of its own. */
  inbox?: boolean;
  variant?: string;
  layout?: string;
  title?: string;
  subtitle?: string;
  homeRoute?: string;
  accentColor?: string;
  /** The width of every page that declares none (`@pageWidth`), before the renderer infers one —
   *  declared page > app default > inferred (Java's `@App(pageWidth)`, since 3.0.22). */
  pageWidth?: "fixed" | "fullWidth" | "edgeToEdge";
  /** The density of the whole app: "compact" condenses the shell, forms and listings (the
   *  per-page `@compact` app-wide); "dense" (experimental, 3.4) is denser still — Redwood draws it, the
   *  other renderers draw it compact; unset = the ordinary density. Java's `@App(density)`, 3.0.23. */
  density?: "compact" | "dense" | "default";
  /** Offers the user a "Compact view" switch next to the theme toggle (stored per browser).
   *  Java's `@App(densityToggle)`, 3.0.23. */
  densityToggle?: boolean;
  askLabel?: string;
  askIcon?: string;
  backLink?: "parent" | "none";
  themeToggle?: boolean;
  /** The scheme the app opens in until the user flips the theme toggle ("system", the default,
   *  follows the device; the user's stored choice always wins). Java's @App(defaultColorScheme). */
  defaultColorScheme?: "light" | "dark" | "system";
  commandCenter?: boolean;
  chromeless?: boolean;
  accessKeys?: boolean;
  /** @experimental The screen offers WebMCP tools to the browser's agent (wire `webMcp`). */
  webMcp?: boolean;
  logo?: string;
  favicon?: string;
  drawerClosed?: boolean;
  noBreadcrumbs?: boolean;
  style?: string;
  cssClasses?: string;
  liveUpdates?: boolean;
  /** OS-level notifications for new inbox entries; with a `pushSender`, pushes to the phone app too. */
  osNotifications?: boolean;
  presence?: boolean;
  idleTimeoutMinutes?: number;
  idleWarningSeconds?: number;
  idleSignOutUrl?: string;
  /** "Open on mobile" (experimental): a header button showing the QR of the mateu.io/add link. */
  mobileQr?: boolean;
}

/** The class is an app shell (header + menu): `@app("My app", { variant: "TABS" })`. */
export function app(titleOrOptions: string | AppOptions = {}, options: AppOptions = {}): AnyDecorator {
  const o = typeof titleOrOptions === "string" ? { ...options, title: titleOrOptions } : titleOrOptions;
  return marker({ app: o });
}

/**
 * How the Mateu mobile app and the desktop hub present this app (Java's @MobileApp): its name,
 * icon and colour in `GET <base>/mateu/v3/manifest` and the web app manifest. MATEU_MOBILE_*
 * settings win. `oidcIssuer` + `oidcClientId` declare the native-only sign-in provider `default`.
 */
export function mobileApp(options: import("../core/mobileManifest.js").MobileAppOptions): AnyDecorator {
  return marker({ mobileApp: options });
}

/** A header context selector of an app (`@AppContext`): options = an enum or what the method returns.
 *  `defaultValue` is the option taken while the user has picked none; without one the selector starts empty. */
export const appContext = (label?: string, options?: EnumLike, defaultValue?: string): AnyDecorator =>
  marker({ appContext: { label, enum: options, defaultValue } });

export const title = (value: string): AnyDecorator => marker({ title: value });
/** The browser-tab title (`pageTitle` + the SetWindowTitle command), not the heading. */
export const pageTitle = (value: string): AnyDecorator => marker({ pageTitle: value });
export const subtitle = (value: string): AnyDecorator => marker({ subtitle: value });
export const overline = (value: string): AnyDecorator => marker({ overline: value });
export const titlePlaceholder = (value: string): AnyDecorator => marker({ titlePlaceholder: value });
/** The rows of this list (a Crud or a Listing) can be dragged — the selected ones, or the one under the pointer — onto
 *  a `DropZone` accepting `type` (Java's @DragRows). */
export const dragRows = (type: string): AnyDecorator => {
  if (!type?.trim()) throw new Error("@dragRows needs the drag type a drop zone accepts");
  return marker({ dragRows: type });
};
export const compact = (): AnyDecorator => marker({ compact: true });

/** A listing's DEFAULT page size (`@pageSize(50)`): rows per page until the user picks another
 *  size (the pager, `?size=`, a saved view — the user's pick always wins). A listing method
 *  `pageSize(): number` (PageSizeSupplier) wins over it. Java's @PageSize. */
export function pageSize(rows: number): AnyDecorator {
  if (!Number.isInteger(rows) || rows <= 0) throw new Error(`@pageSize: ${rows} is not a number of rows greater than 0`);
  return marker({ pageSize: rows });
}

/** Implemented by a listing to declare its DEFAULT page size programmatically — wins over
 *  `@pageSize`; 0 or less = no opinion. Java's PageSizeSupplier. */
export interface PageSizeSupplier {
  pageSize(): number;
}
export const toc = (value = true): AnyDecorator => marker({ toc: value });
export const staticView = (): AnyDecorator => marker({ staticView: true });
export const autoLayout = (value = true): AnyDecorator => marker({ autoLayout: value });
export const autoPage = (value = true): AnyDecorator => marker({ autoPage: value });
export const confirmOnNavigationIfDirty = (): AnyDecorator => marker({ confirmDirty: true });
export const noBreadcrumbs = (): AnyDecorator => marker({ noBreadcrumbs: true });
export const pageWidth = (value: "fixed" | "fullWidth" | "edgeToEdge"): AnyDecorator => marker({ pageWidth: value });
export const pageTemplate = (value: string): AnyDecorator => marker({ pageTemplate: value });
/** What the view model of a route is as a level of the navigation path — "collection" or "record" —
 * for the trail; a route's `kind:` wins over it (Java's @Level). EXPERIMENTAL. */
export const level = (kind: "collection" | "record"): AnyDecorator => marker({ level: kind });
/** The app shell's logo (on an `@app` class). */
export const logo = (value: string): AnyDecorator => marker({ logo: value });
/** The browser tab's icon: of the whole app on an `@app` class, of the page on a view. */
export const favicon = (value: string): AnyDecorator => marker({ favicon: value });
/** The app shell's drawer starts closed (on an `@app` class). */
export const drawerClosed = (): AnyDecorator => marker({ drawerClosed: true });
/** A component field shown in the app header's `widgets` slot (on an `@app` class). */
export const widget = (): AnyDecorator => marker({ widget: true });
export const style = (value: string): AnyDecorator => marker({ style: value });
export const cssClasses = (value: string): AnyDecorator => marker({ cssClasses: value });
export const emits = (name: string): AnyDecorator => marker({ emits: name });
export const autoSave = (options: { debounceMillis?: number; action?: string } = {}): AnyDecorator =>
  marker({ autoSave: { debounceMillis: options.debounceMillis ?? 800, action: options.action ?? "save" } });

export interface FoldoutDetailOptions {
  /** The sections the overview is made of (default: the first one with something to show). */
  overview?: string[];
  /** The sections whose panel starts closed. */
  folded?: string[];
  orientation?: "vertical" | "horizontal";
}
/**
 * The READ-ONLY view of a record of this class (a crud's view page, an editable view in view mode)
 * drawn as a foldout: an overview made of the sections named in `overview` plus one lateral panel
 * per remaining section. A field with no value is left out, and so is a section left empty; a
 * section named in `folded` starts closed. Editing and creating keep the regular form. Panel
 * widths follow `@section(…, { panelWidth })`. Java's @FoldoutDetail.
 */
export function foldoutDetail(options: FoldoutDetailOptions = {}): AnyDecorator {
  const orientation = options.orientation ?? "vertical";
  if (orientation !== "vertical" && orientation !== "horizontal") throw new Error(`@foldoutDetail(orientation): ${String(orientation)} is not vertical or horizontal`);
  return marker({ foldoutDetail: { overview: options.overview ?? [], folded: options.folded ?? [], orientation } });
}

/** `@zones(["left", "64%"], ["right", "36%"])`: sections lay out side by side. */
export function zones(...declared: [name: string, width: string][]): AnyDecorator {
  return marker({ zones: declared });
}

export interface FormLayoutOptions {
  columns?: number;
  labelsAside?: "AUTO" | "ASIDE" | "TOP";
}
export const formLayout = (options: FormLayoutOptions): AnyDecorator => marker({ formLayout: options });

export interface SubscribeToOptions {
  event: string;
  action: string;
  source?: "DOCUMENT" | "COMPONENT" | "SELF";
  from?: string;
  condition?: string;
}
export function subscribeTo(options: SubscribeToOptions): AnyDecorator {
  return (_v, context) => {
    const record = context as DecoratorContext;
    // repeatable: accumulate
    const md = (record.metadata ?? {}) as Record<symbol, unknown>;
    const key = Symbol.for("mateu.subscriptions");
    if (!Object.prototype.hasOwnProperty.call(md, key)) md[key] = [];
    (md[key] as SubscribeToOptions[]).unshift(options);
    mark(context, { subscribeTo: md[key] });
  };
}

export type TriggerType = "OnLoad" | "OnSuccess" | "OnError" | "OnValueChange" | "OnCustomEvent";
export interface TriggerOptions {
  calledAction?: string;
  propertyName?: string;
  eventName?: string;
  condition?: string;
  timeoutMillis?: number;
  times?: number;
  background?: boolean;
}
/** A client-side trigger of the view (repeatable; declaration order kept). */
export function trigger(type: TriggerType, action: string, options: TriggerOptions = {}): AnyDecorator {
  return (_v, context) => {
    const md = (context.metadata ?? {}) as Record<symbol, unknown>;
    const key = Symbol.for("mateu.triggers");
    if (!Object.prototype.hasOwnProperty.call(md, key)) md[key] = [];
    (md[key] as unknown[]).unshift({ type, action, ...options });
    mark(context, { triggers: md[key] });
  };
}

export interface WelcomeBannerOptions {
  title?: string;
  subtitle?: string;
  image?: string;
  tone?: string;
  overline?: string;
}
export const welcomeBanner = (options: WelcomeBannerOptions = {}): AnyDecorator => marker({ welcomeBanner: options });

// ── Fields: type, layout, validation ──────────────────────────────────────────────────────────

/** Declares the field's type when its initial value cannot say it. */
export const type = (declared: unknown): AnyDecorator => marker({ type: declared });
export const integer = (): AnyDecorator => marker({ type: "integer" });
export const decimal = (): AnyDecorator => marker({ type: "number" });
export const date = (): AnyDecorator => marker({ type: "date" });
export const dateTime = (): AnyDecorator => marker({ type: "dateTime" });
export const time = (): AnyDecorator => marker({ type: "time" });
export const bool = (): AnyDecorator => marker({ type: "bool" });
export const text = (): AnyDecorator => marker({ type: "string" });
/** An enum field: `@enumOf(Colour) colour = Colour.green`. */
export const enumOf = (e: EnumLike): AnyDecorator => marker({ type: { kind: "enum", enum: e } });
/** A list field: `@listOf(Row)` (a grid), `@listOf(Colour)` (a multi-select), `@listOf("string")`. */
export function listOf(element: Ctor | EnumLike | "string" | "integer" | "number" | "bool"): AnyDecorator {
  const of =
    typeof element === "string"
      ? { kind: element }
      : typeof element === "function"
        ? { kind: "class", cls: element }
        : { kind: "enum", enum: element };
  return marker({ type: { kind: "list", of } });
}
/** A nested data object field (a sub-form) whose initial value is null. */
export const objectOf = (cls: Ctor): AnyDecorator => marker({ type: { kind: "class", cls } });
export const ignored = (): AnyDecorator => marker({ ignored: true });

export const label = (value: string): AnyDecorator => marker({ label: value });
export const required = (): AnyDecorator => marker({ required: true });
export const help = (value: string): AnyDecorator => marker({ help: value });
export const placeholder = (value: string): AnyDecorator => marker({ placeholder: value });
export const autocomplete = (value: string): AnyDecorator => marker({ autocomplete: value });
export const colspan = (value: number): AnyDecorator => marker({ colspan: value });
export const sliderMin = (value: number): AnyDecorator => marker({ sliderMin: value });
export const sliderMax = (value: number): AnyDecorator => marker({ sliderMax: value });
export const min = (value: number, message?: string): AnyDecorator => marker({ min: { value, message } });
export const max = (value: number, message?: string): AnyDecorator => marker({ max: { value, message } });
export const length = (options: { min?: number; max?: number; message?: string }): AnyDecorator =>
  marker({ length: options });
export const pattern = (regexp: string, message?: string): AnyDecorator => marker({ pattern: { regexp, message } });

export interface SectionOptions {
  zone?: string;
  propertyList?: boolean;
  frameless?: boolean;
  editAction?: string;
  addAction?: string;
  viewMoreAction?: string;
  sticky?: boolean;
  columns?: number;
  style?: string;
  /** A DENSE read-only header: every data field becomes a property CELL (label above the
   *  plain-text value) laid out in `columns` columns (4 when unset). Grid and component fields stay
   *  as they are. Wins over `propertyList`. */
  dense?: boolean;
  /** The section's width when drawn as a panel beside others (the foldout panels of a
   *  `@foldoutDetail` class): "AUTO" (by its content, the default), "NARROW", "MEDIUM" or "WIDE". */
  panelWidth?: PanelWidth;
}
/** How wide a section is when drawn as a panel beside others (Java's PanelWidth). */
export type PanelWidth = "AUTO" | "NARROW" | "MEDIUM" | "WIDE";
export const PanelWidth = { AUTO: "AUTO", NARROW: "NARROW", MEDIUM: "MEDIUM", WIDE: "WIDE" } as const;
export interface SectionMarker extends Required<SectionOptions> {
  caption: string;
}
export function section(caption: string, options: SectionOptions = {}): AnyDecorator {
  const s: SectionMarker = {
    caption,
    zone: options.zone ?? "",
    propertyList: options.propertyList ?? false,
    frameless: options.frameless ?? false,
    editAction: options.editAction ?? "",
    addAction: options.addAction ?? "",
    viewMoreAction: options.viewMoreAction ?? "",
    sticky: options.sticky ?? false,
    columns: options.columns ?? 0,
    style: options.style ?? "",
    dense: options.dense ?? false,
    panelWidth: options.panelWidth ?? "AUTO",
  };
  return marker({ section: s });
}

export interface TabOptions {
  open?: boolean;
  key?: string;
  show?: string;
  shortcut?: string;
  /**
   * When the tab's content is built: "EAGER" (the default) with the page, or "ON_OPEN" the first
   * time it is opened — the tab is `lazy` on the wire and its nested levels (fields holding a form
   * of their own) are islands loaded when shown, whose edits join the host's save (Java's
   * `@Tab(load = ON_OPEN)`). Experimental.
   */
  load?: "EAGER" | "ON_OPEN";
}
export const tab = (name: string, options: TabOptions = {}): AnyDecorator => marker({ tab: { name, ...options } });

export const stereotype = (value: string): AnyDecorator => marker({ stereotype: value });
export const multiline = (): AnyDecorator => marker({ multiline: true });
export const password = (): AnyDecorator => marker({ password: true });
export const money = (): AnyDecorator => marker({ money: true, type: "number" });
export const plainText = (): AnyDecorator => marker({ plainText: true });
export const readOnly = (): AnyDecorator => marker({ readOnly: true });
export const useRadioButtons = (): AnyDecorator => marker({ useRadioButtons: true });
export const bulletedList = (): AnyDecorator => marker({ bulletedList: true, type: { kind: "list", of: { kind: "string" } } });
export const separatorBefore = (): AnyDecorator => marker({ separatorBefore: true });
export const hidden = (expression = ""): AnyDecorator => marker({ hidden: expression || true });
export const disabled = (expression = ""): AnyDecorator => marker({ disabled: expression || true });
export const signature = (): AnyDecorator => marker({ signature: true });
/** The reserved storage of a file field that always keeps its file inline (a data URI). */
export const FILE_UPLOAD_INLINE = "inline";
/**
 * A file field (`@FileUpload`): with a `FileStorage` registered its value is a `mateu-file:`
 * reference, uploaded to POST /mateu/v3/upload under a caller-bound ticket; else a data URI.
 */
export const fileUpload = (options: { accept?: string; maxBytes?: number; multiple?: boolean; storage?: string } = {}): AnyDecorator => marker({ fileUpload: options });
export const photoCapture = (): AnyDecorator => marker({ photoCapture: true });
export const treeSelect = (options: { leavesOnly?: boolean } = {}): AnyDecorator =>
  marker({ treeSelect: { leavesOnly: options.leavesOnly ?? false } });
/** On a `@stereotype("combobox")` field: the options are suggestions, so what is typed is a value too; on a
 *  list of strings each text confirmed with Enter is one more element. Mirrors Java's `@AllowCustomValue`. */
export const allowCustomValue = (): AnyDecorator => marker({ allowCustomValue: true });
/** On a list field: the rows it came with are all there are (no "+", no row creation). */
export const notCreatable = (): AnyDecorator => marker({ notCreatable: true });
/** On a list field: its rows have no remove. */
export const notDeletable = (): AnyDecorator => marker({ notDeletable: true });
export const lookup = (): AnyDecorator => marker({ lookup: true });
export interface InlineOptions {
  /**
   * On an editable-view field (an island): the island takes part in the HOST's save instead of
   * owning its own — it shows its editor without Save/Cancel, its state is posted with the host's
   * validated actions (`_islands.<field>`) and saved right before the host's action runs (Java's
   * `@Inline(participatesInHostSave = true)`). Experimental.
   */
  participatesInHostSave?: boolean;
}
export const inline = (options: InlineOptions = {}): AnyDecorator =>
  marker(options.participatesInHostSave ? { inline: true, participatesInHostSave: true } : { inline: true });

export interface RecordPageOptions {
  /** The record's page is its edit form (Save / Reload), with no separate `/edit` route. */
  editInPlace?: boolean;
}
/**
 * How a crud's record page behaves (Java's `@RecordPage`): `editInPlace: true` makes the record's
 * page (`/orders/7`) its edit form — Save and Reload in its toolbar, the unsaved-changes guard on,
 * no `/edit` hop. Opt-in. Experimental.
 */
export const recordPage = (options: RecordPageOptions = {}): AnyDecorator => marker({ recordPage: { editInPlace: options.editInPlace ?? false } });
export const kpi = (title?: string): AnyDecorator => marker({ kpi: { title } });
export const timestamp = (prefix = ""): AnyDecorator => marker({ timestamp: prefix });
export const textField = (options: { container?: string; size?: string; noMargins?: boolean } = {}): AnyDecorator =>
  marker({ text: { container: options.container ?? "p", size: options.size ?? "m", noMargins: options.noMargins ?? false } });
export const headerBadge = (options: { label?: string; color?: string } = {}): AnyDecorator =>
  marker({ headerBadge: options });
export const optionsLayout = (columns: number): AnyDecorator => marker({ optionsLayout: columns });
export const fieldStyle = (value: string): AnyDecorator => marker({ fieldStyle: value });
export const onRowSelected = (method: string, shortcut = ""): AnyDecorator => marker({ onRowSelected: { method, shortcut } });
export const version = (): AnyDecorator => marker({ version: true });
export interface GroupByOptions {
  /** "span" = parent-span grouping: no heading rows, the parent's columns are drawn once per group
   *  (Java's `GroupDisplay.SPAN`, 3.0.23); "header" (the default) = a heading row per group. */
  display?: "header" | "span";
  /** The parent's columns of a span grouping; none = the group column alone. */
  columns?: string[];
}
export const groupBy = (options: GroupByOptions = {}): AnyDecorator =>
  marker({ groupBy: true, groupDisplay: options.display === "span" ? "span" : undefined, groupColumns: options.columns?.length ? [...options.columns] : undefined });

/** A cell value drawn as an icon (repeatable, one per value): `@iconFor("AIR", "vaadin:airplane",
 *  { tone: "info", label: "Air" })`. Java's `@IconFor`, 3.0.23. */
export function iconFor(value: string, icon: string, options: { tone?: string; label?: string } = {}): AnyDecorator {
  return (_v, context) => prependMarker(context, "iconFor", { value, icon, tone: options.tone, label: options.label });
}

/** A tone by rule (repeatable, in declaration order), evaluated in the browser over the row:
 *  on a field it tones the cell, on the row class the whole row. `@toneWhen("row.amount < 0",
 *  "danger")`. Java's `@ToneWhen`, 3.0.23. */
export function toneWhen(expr: string, tone: string): AnyDecorator {
  return (_v, context) => prependMarker(context, "toneWhen", { expression: expr, tone });
}

/** The always-visible summary band of a listing (on the row class): one line per distinct value of
 *  `by` (none = one totals line), one value per `@aggregate` column. Java's `@Summary`, 3.0.23. */
export const summary = (options: { by?: string; position?: "top" | "bottom" } = {}): AnyDecorator =>
  marker({ summary: { by: options.by ?? "", position: options.position ?? "top" } });
export type AggregateFunction = "sum" | "avg" | "min" | "max" | "count";
export const aggregate = (fn: AggregateFunction): AnyDecorator => marker({ aggregate: fn });
export const hiddenInList = (): AnyDecorator => marker({ hiddenInList: true });
export const hiddenInView = (): AnyDecorator => marker({ hiddenInView: true });
export const hiddenInEditor = (): AnyDecorator => marker({ hiddenInEditor: true });
export const hiddenInCreate = (): AnyDecorator => marker({ hiddenInCreate: true });
/** A quick filter: a field above the rows. `foldsToChip`: there before a search, a chip once a search
 *  applied it (drawn by the Redwood renderer). */
export const mainFilter = (options: { foldsToChip?: boolean } = {}): AnyDecorator => marker({ mainFilter: options.foldsToChip ? { foldsToChip: true } : true });
export const rangeFilter = (): AnyDecorator => marker({ rangeFilter: true });
export const primaryColumn = (options: { caption?: string; leading?: string } = {}): AnyDecorator => marker({ primaryColumn: options });
export const columnWidth = (value: string): AnyDecorator => marker({ columnWidth: value });
/** The edge a `@frozen` listing column is kept at (Java's `FrozenEdge`, since 3.4). */
export type FrozenEdge = "start" | "end";
/** A listing column kept in view while a wide table scrolls sideways — `@frozen()` at the start
 *  edge, `@frozen("end")` at the end edge (Java's `@Frozen`, since 3.4; wire `frozen` /
 *  `frozenToEnd`). The column is MOVED to its edge: start-frozen columns first, then the rest, then
 *  the end-frozen ones, each group in declaration order. */
export const frozen = (edge: FrozenEdge = "start"): AnyDecorator => marker({ frozen: edge });
export const priority = (value: number, identifier = false): AnyDecorator => marker({ priority: { value, identifier } });
export const line = (value: number): AnyDecorator => marker({ line: value });
export const tooltip = (field: string): AnyDecorator => marker({ tooltip: field });
export const rowStatus = (): AnyDecorator => marker({ rowStatus: true });
export const details = (): AnyDecorator => marker({ details: true });
export const inlineEditing = (): AnyDecorator => marker({ inlineEditing: true });
export const generatedValue = (generate?: () => unknown): AnyDecorator => marker({ generatedValue: generate ?? true });
export const editableOnlyWhenCreating = (): AnyDecorator => marker({ editableOnlyWhenCreating: true });
/** On a `Crud`: New and a row open the create/edit form in a drawer over the list, whose Save closes it and searches
 *  again (Java's `Crud.editInDrawer()`). `display()` adds "Save and next" and turns off the error banner. */
export const editInDrawer = (): AnyDecorator => marker({ editInDrawer: true });

/** On a Crud: the list and the create/edit form side by side (Java's `@SplitCrud`). The form opens in a non-modal
 *  drawer beside the list, the creation form has no Cancel and the record page no "Back to list". */
export const splitCrud = (): AnyDecorator => marker({ splitCrud: true, editInDrawer: true });

/** An icon beside the field leading to a URL or route (Java's `@LinkTo`). `href` and `title` may hold `${...}` of the
 *  form's state, filled in by the browser. A view's `link(fieldName)` wins over it. */
export const linkTo = (href: string, options: { icon?: string; title?: string; target?: string } = {}): AnyDecorator =>
  marker({ linkTo: { href, icon: options.icon ?? "", title: options.title ?? "", target: options.target ?? "" } });

/** A method of a listing or crud offered on every header row of its `@groupBy()` groups (Java's `@GroupAction`). The
 *  clicked group's value is `request.parameters._groupValue`. */
export const groupAction = (label: string): AnyDecorator => marker({ groupAction: label });

// ── Security ──────────────────────────────────────────────────────────────────────────────────

export interface AccessGate {
  roles?: string[];
  groups?: string[];
  scopes?: string[];
  permissions?: string[];
}
export const eyesOnly = (gate: AccessGate): AnyDecorator => marker({ eyesOnly: gate });
export const readOnlyUnless = (gate: AccessGate): AnyDecorator => marker({ readOnlyUnless: gate });
export const disabledUnless = (gate: AccessGate): AnyDecorator => marker({ disabledUnless: gate });

// ── Methods: actions ──────────────────────────────────────────────────────────────────────────

export interface ActionOptions {
  timeoutMillis?: number;
  idempotent?: boolean;
  confirmationRequired?: boolean;
  confirmationTitle?: string;
  confirmationMessage?: string;
  confirmationText?: string;
  confirmationDenialText?: string;
  background?: boolean;
  sse?: boolean;
  href?: string;
  js?: string;
  customEvent?: string;
  customEventDetail?: string;
  shortcut?: string;
  offline?: "queue";
  /**
   * What the pressed button says while the action runs (`"Saving…"`; Java's `@Action(busyLabel)`);
   * the client always shows a spinner inside the busy button. Unset or blank keeps the button's
   * own label; trimmed and translated like the button labels. No effect on background actions.
   * Experimental (busy button, since 3.2).
   */
  busyLabel?: string;
  /** The confirmation dialog's title when `confirmationTitle` is not set (Java's `@Action(modalTitle)`). */
  modalTitle?: string;
}

/** An action method the client may run by its name (advertised, not validated). */
export const action = (options: ActionOptions = {}): AnyDecorator => marker({ action: options });

/** Transport knobs of an action (composes with @button / @toolbar / @fab on the same method). */
export const actionOptions = (options: ActionOptions): AnyDecorator => marker({ actionOptions: options });

/** A BULK button on a listing's toolbar, run over the selected rows (`request.selectedRows`). */
export const listToolbarButton = (label?: string, options: { confirmationRequired?: boolean; rowsSelectedRequired?: boolean } & ActionLookOptions = {}): AnyDecorator =>
  marker({ listToolbarButton: { ...options, label, confirmationRequired: options.confirmationRequired ?? false, rowsSelectedRequired: options.rowsSelectedRequired ?? true } });

/**
 * A button on a crud's record VIEW page, run on the record shown. It asks first with
 * `confirmationRequired: true` or a confirmation text in `@actionOptions`; by default it runs at once.
 */
export const viewToolbarButton = (label?: string, options: { confirmationRequired?: boolean } = {}): AnyDecorator =>
  marker({ viewToolbarButton: { label, confirmationRequired: options.confirmationRequired ?? false } });

/** The hierarchical-action members of a declarative button (design/backoffice-components.md §B). */
export interface ActionLookOptions {
  /** The heading of the section the button sits under inside its menu. */
  section?: string;
  /** A client expression (`state`, `data`, `appState`, `appData`, `selection`, `selectionCount`);
   *  falsy → disabled. The server re-checks it before the method runs. */
  enabledWhen?: string;
  /** A client expression; falsy → not drawn. */
  visibleWhen?: string;
  /** The `${…}` text shown while disabled; also the server's refusal. */
  disabledReason?: string;
  /** The `${…}` question asked (OK/Cancel) before dispatching. */
  confirm?: string;
  /** The rows the button needs, compiled into `enabledWhen` by the server. */
  selection?: "any" | "none" | "one" | "many";
}

/** The options of a `@button`: the hierarchical-action members plus its place among the buttons. */
export interface ButtonOptions extends ActionLookOptions {
  /** Buttons sharing a group collapse into one menu button labelled with the group's name. */
  group?: string;
  /** Its place among its siblings (ascending). */
  order?: number;
  /** The grid field (its name, e.g. `"lines"`) whose BULK BAR this button joins instead of the
   *  page's button row: shown above that grid once rows are selected; `request.selectedRows` is
   *  that grid's selection and its expressions see that grid's selection. Not validated. */
  forGrid?: string;
}

/** A button under the form (its label = the method's name humanized, unless given). */
export const button = (label?: string, options?: ButtonOptions): AnyDecorator =>
  marker({ button: options && Object.keys(options).length ? { ...options, label } : (label ?? true) });

export interface ToolbarOptions extends ActionLookOptions {
  label?: string;
  buttonStyle?: string;
  color?: string;
  size?: string;
  group?: string;
  groupPrimary?: boolean;
  separatorBefore?: boolean;
  order?: number;
}
/** A button on the page header's toolbar. */
export const toolbar = (options: ToolbarOptions | string = {}): AnyDecorator =>
  marker({ toolbar: typeof options === "string" ? { label: options } : options });

export const shortcut = (keys: string): AnyDecorator => marker({ shortcut: keys });

export interface FabOptions {
  icon: string;
  label?: string;
  order?: number;
  buttonStyle?: string;
}
export const fab = (icon: string, label?: string, options: Omit<FabOptions, "icon" | "label"> = {}): AnyDecorator =>
  marker({ fab: { icon, label, ...options } });

export interface BannerOptions {
  theme?: "INFO" | "SUCCESS" | "WARNING" | "DANGER";
  title?: string;
  closeable?: boolean;
  timeoutSeconds?: number;
}
export const banner = (theme: BannerOptions["theme"] = "INFO", titleText = "", options: Omit<BannerOptions, "theme" | "title"> = {}): AnyDecorator =>
  marker({ banner: { theme, title: titleText, ...options } });

export interface MenuItemOptions {
  /** A section of another app, in place of `route` / `view`; the method name is its path. */
  remote?: import("./app.js").RemoteMenu;
  label?: string;
  /** The view the entry opens (its route), else `route`, else "/" + the method's name. */
  view?: Function;
  route?: string;
  group?: string;
  description?: string;
  icon?: string;
  image?: string;
  order?: number;
}
/** A menu entry of an app shell: the method returns the route it opens (or a view class). */
export const menuItem = (options: MenuItemOptions | string = {}): AnyDecorator =>
  marker({ menuItem: typeof options === "string" ? { label: options } : options });

// ── Wizards ───────────────────────────────────────────────────────────────────────────────────

/** The wizard step (1-based) a field belongs to. */
export const step = (n: number): AnyDecorator => marker({ step: n });
/** The method that completes the wizard (its button replaces Next on the penultimate step). */
export const wizardCompletionAction = (label = "Finish", options: { availableFromStep?: number } = {}): AnyDecorator =>
  marker({ wizardCompletion: { label, availableFromStep: options.availableFromStep } });
/** The wording of the built-in Back / Next buttons. */
export const wizardLabels = (labels: { back?: string; next?: string }): AnyDecorator => marker({ wizardLabels: labels });
/** The progress indicator: a bar (default), step bullets, or a sticky right-hand rail. */
/** How a Wizard is laid out: one step at a time (default), the current step under a read-only
 *  "Previous answers" recap (`accumulative`), or one panel per step (`accordion`). */
export const wizardLayout = (mode: "steps" | "accumulative" | "accordion"): AnyDecorator => marker({ wizardLayout: mode });
export const wizardProgress = (style: "bar" | "steps" | "rail"): AnyDecorator => marker({ wizardProgress: style });

// ── Page pieces, listing values, class rules ─────────────────────────────────────────────────

/** A field holding the page's avatar block (a component). */
export const pageAvatar = (): AnyDecorator => marker({ pageAvatar: true, type: { kind: "component" } });
/** A field holding a block of the page header (a component). */
export const pageHeader = (): AnyDecorator => marker({ pageHeader: true, type: { kind: "component" } });
/** A field holding a block of the page footer (a component). */
export const pageFooter = (): AnyDecorator => marker({ pageFooter: true, type: { kind: "component" } });
/** The page's own breadcrumb trail. */
export const breadcrumbs = (...trail: [text: string, link: string][]): AnyDecorator => marker({ breadcrumbs: trail.map(([text, link]) => ({ text, link })) });
/** A listing row field shown as a status chip: raw value → NONE | INFO | SUCCESS | WARNING | DANGER. */
export const status = (mappings: Record<string, string>, defaultStatus = "NONE"): AnyDecorator => marker({ status: { mappings, default: defaultStatus } });
/** A listing row field shown MAPPED: raw value → text. */
export const mappedValue = (mappings: Record<string, string>, defaultText = ""): AnyDecorator => marker({ mappedValue: { mappings, default: defaultText } });
/** The div around the field gets this style. */
export const divStyle = (value: string): AnyDecorator => marker({ divStyle: value });
/** The field's VALUE shown as an inline notice (a blank value hides it). */
export const notice = (options: { theme?: string; icon?: string; slim?: boolean; fullWidth?: boolean; actionLabel?: string; actionId?: string } = {}): AnyDecorator =>
  marker({ notice: options });

export interface RuleOptions {
  fieldName?: string;
  fieldAttribute?: string;
  value?: unknown;
  expression?: string;
  result?: string;
  actionId?: string;
}
/** A client-side rule of the view (repeatable, declaration order kept). */
export function rule(filter: string, actionName: string, options: RuleOptions = {}): AnyDecorator {
  return accumulate("rules", { filter, action: actionName, result: options.result ?? "Continue", ...options });
}
/** A client-side validation of the view (repeatable). */
export function validation(condition: string, fieldId: string, message: string): AnyDecorator {
  return accumulate("validations", { condition, fieldId, message });
}

function accumulate(name: string, item: unknown): AnyDecorator {
  return (_v, context) => {
    const md = (context.metadata ?? {}) as Record<symbol, unknown>;
    const key = Symbol.for("mateu." + name);
    if (!Object.prototype.hasOwnProperty.call(md, key)) md[key] = [];
    (md[key] as unknown[]).unshift(item);
    mark(context, { [name]: md[key] });
  };
}

/** A component field shown as a titled panel / tile / tab of an archetype (Dashboard, Welcome…). */
export const panel = (title?: string, options: { subtitle?: string; colSpan?: number; rowSpan?: number; icon?: string; open?: boolean } = {}): AnyDecorator =>
  marker({ panel: { title, ...options } });
/** A Lookup()-style field: a combobox whose options come from the view's `options(field, search)`. */

/** A button drawn with the field that runs `method` with the field's event (repeatable). */
export function fieldAction(method: string, options: { label?: string; icon?: string } = {}): AnyDecorator {
  return (_v, context) => {
    const md = (context.metadata ?? {}) as Record<symbol, unknown>;
    const key = Symbol.for("mateu.fieldActions." + String((context as { name: string | symbol }).name));
    if (!Object.prototype.hasOwnProperty.call(md, key)) md[key] = [];
    (md[key] as unknown[]).unshift({ method, ...options });
    mark(context, { fieldActions: md[key] });
  };
}
/** The row editor of a grid field: where it opens, its columns, CSS, theme and min height. */
export const detailForm = (options: { position?: string; columns?: number; style?: string; theme?: string; minHeightWhenDetailVisible?: string }): AnyDecorator =>
  marker({ detailForm: options });

export interface RestOptionsSpec {
  /** A catalogue source by name (sources.yaml / the code catalogue). */
  source?: string;
  url?: string;
  method?: string;
  itemsPath?: string;
  valuePath?: string;
  labelPath?: string;
  headers?: Record<string, string>;
  proxy?: boolean;
}
/** Options fetched from a REST endpoint (client-side, or proxied by the server). */
export const restOptions = (spec: RestOptionsSpec): AnyDecorator => marker({ restOptions: spec });

/** A text in several languages (value: language → text); the first language is the main one. */
export const multilingual = (options: { languages?: string[]; multiline?: boolean; autoTranslate?: boolean; translatable?: boolean } = {}): AnyDecorator =>
  marker({ multilingual: { translatable: true, ...options }, type: { kind: "map" } });

export interface SubresourceOptions {
  /** The tab it goes to: a declared tab's key or label, else a new tab (kebab-cased key). */
  tab?: string;
  /** Its place among the sub-resources of the same tab. */
  order?: number;
  /** A line under its title. */
  help?: string;
  /** "ON_OPEN" (fetched when its tab opens, the default) or "EAGER" (row count on the tab). */
  load?: "ON_OPEN" | "EAGER";
  /** A feature flag (optionally negated with `!`). */
  show?: string;
  /** Whether it draws its title (dropped anyway when it repeats the tab or the page). */
  showTitle?: boolean;
  /** Explicit bindings `"listingField=hostField"`. */
  context?: string[];
}

/** A field holding a listing or crud of `type` rendered as one of the record's SUB-RESOURCES:
 * an embedded listing in one of the page's tabs, given the parent as context (Java's @Subresource). */
export const subresource = (type: Ctor, options: SubresourceOptions = {}): AnyDecorator =>
  marker({ subresource: { tab: "", order: 0, help: "", load: "ON_OPEN", showTitle: true, context: [], ...options }, type: { kind: "class", cls: type } });

export interface ContentSlotOptions {
  /** `application.screen.name` (lower case letters, digits and dashes, dot-separated, ≥ 3 segments), unique in the app. */
  key: string;
  fallback?: string;
  /** How long the host waits for the content; 0 = the content remote's default. */
  timeoutMs?: number;
  /** For the content editors (the backoffice). */
  description?: string;
  degradeToClient?: boolean;
}

/**
 * A hole for managed content (help texts, notices, editorial blocks) filled by the content service
 * (EXPERIMENTAL): the field — whose value is irrelevant — renders as a micro frontend the HOST
 * resolves while it builds the view, against the registered content remote, at the route the key
 * names. It never blocks the screen: an empty slot or a content service that is down, slow or
 * failing paints `fallback` (nothing when blank). The key is checked when the view is registered.
 */
export const contentSlot = (options: ContentSlotOptions): AnyDecorator => marker({ contentSlot: options });
