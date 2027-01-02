// CRUDs and capability listings: the listing page, its search, and the record forms (new / view /
// edit) — Java's ListRouteResolver / PageListingBuilder / CrudFormComponentBuilder, the ports'
// map_crud / map_listing / map_entity_form and handle_crud / handle_listing.
import type { GroupActionVisibility } from "../uidl/crud.js";
import { declaredSource, proxyActions, refuseRestMarker, sourceForClient } from "./declaredSources.js";
import { ensureEnabled, lookMembers, lookOf } from "./actionEnablement.js";
import * as observability from "./observability.js";
import { aboutToRun } from "./stepUp.js";
import { client, meta, newId, stripUndefined, type ComponentDto, type Json } from "../dtos/build.js";
import { Button, Component, Dialog, HorizontalLayout, Notice, Text, VerticalLayout } from "../uidl/components.js";
import type { AccessGate } from "../uidl/decorators.js";
import { classMarker, ownMarker } from "../uidl/meta.js";
import { MateuForbiddenException, Message, RecordNotFound, UICommand, UserFacingException } from "../uidl/messages.js";
import { Bar, capabilities, crudElementType, CrudBase, ListingBase, ListingData, listingTypes, type Pageable, type SearchRequest } from "../uidl/crud.js";
import { isTechnicalId, NESTED_ACTION_PREFIX, type Mapper } from "./mapper/mapper.js";
import { defaultGridLayout, offeredGridLayouts } from "./gridLayouts.js";
import { pageTypeOf } from "./mapper/pageType.js";
import { recordTitle, titledByData } from "./mapper/titles.js";
import { answerLookup, isLookupSearch, nestedLookupActions } from "./lookups.js";
import { collectActionIds, fieldActionsOf, hasMethod, isTreeSupplier, nestedFormActions, subtitleOf, withActionOptions } from "./mapper/view.js";
import { ADVERTISED as ROW_ADVERTISED, offeringList, rowLists } from "./rowButtons.js";
import { camelCase, humanize, humanizeConstant } from "./naming.js";
import { enumMembers, methodMarkers, methodsWith, viewFields, type FieldInfo, type FieldType } from "./reflection.js";
import { normalizeRoute, typeName } from "./registry.js";
import { currentRequest, withOverride, type RunActionRq } from "./request.js";
import { describe } from "./errors.js";
import { flattenState } from "./nestedState.js";
import { sealed } from "./pageScope.js";
import { increment, type Increment, type SyncHandler } from "./sync.js";
import { clientValidations, editable, rowViolations, violations } from "./validation.js";
import { isoDate, rowCell, toWire } from "./values.js";
import { EXPORTS, MAX_EXPORTED_ROWS } from "./export.js";
import { ColumnAction, ColumnActionGroup } from "../uidl/rowActions.js";
import type { ExportColumn } from "../uidl/export.js";
import { mayReadIn } from "./fieldAccess.js";
import { fixed, readable } from "./heldValues.js";
import { enumName } from "./reflection.js";
import { trimSlashes, trimTrailingSlashes } from "./paths.js";
import { dedupeTitle, hidesListingTitle, routeScope, scopeValuesFor } from "./routedTabs.js";
import { insideIsland, ofNoParent, isEmbeddedList } from "./islandLists.js";
import { bindList, drawnRecord, fromServer, notStored, ofNew, ofRecord, onScreen } from "./pageScope.js";
import * as scopeSeals from "./scopeSeals.js";
import { EMBEDDED_MARKER } from "./subresources.js";
import { AUDIT_ISLAND_MARKER, AuditEntry, AuditFilters, HISTORY_ACTION, historyLabel, isAuditable, type Auditable } from "../uidl/auditTrail.js";
import { Listing } from "../uidl/crud.js";
import { EditableView } from "../uidl/editableViews.js";
import { supplier } from "../uidl/suppliers.js";
import { fieldsKeptFrom, KeptFields, visibleTrail } from "./auditedFields.js";

/** The data-type weights of a filter (Java's WeightEstimator.base by wire type). */
const DATA_TYPE_WEIGHTS: Record<string, number> = { bool: 1.0, boolean: 1.0, status: 1.5, integer: 1.5, number: 2.0, date: 2.0, money: 2.0, dateTime: 2.5, dateRange: 2.5 };

/** Java's FilterLayoutSelector.filterWeight: the base weight of the filter's type, ×1.5 for a date
 *  range (two pickers) or a list box. */
/** A quick filter declared `mainFilter({ foldsToChip: true })`: a chip once a search applied it. */
function foldsToChip(f: FieldInfo): true | undefined {
  const marker = f.markers["mainFilter"];
  return typeof marker === "object" && (marker as { foldsToChip?: boolean }).foldsToChip ? true : undefined;
}

function filterWeight(f: Json): number {
  const stereotype = (f["stereotype"] as string) ?? "";
  const dataType = (f["dataType"] as string) ?? "";
  const base = STEREOTYPE_WEIGHTS[stereotype] ?? DATA_TYPE_WEIGHTS[dataType] ?? 3.0;
  return dataType === "dateRange" || stereotype === "listBox" ? base * 1.5 : base;
}

/** Java's FilterLayoutSelector.selectLayout: no filters or a light set (≤ 4u) inline, 6+ filters
 *  or a heavy set (> 8u) in a drawer, else a popover. */
export function selectFiltersLayout(filters: Json[]): string {
  if (!filters.length) return "inline";
  const total = filters.reduce((a, f) => a + filterWeight(f), 0);
  if (total <= 4.0) return "inline";
  if (filters.length >= 6 || total > 8.0) return "drawer";
  return "popover";
}

/** Java's LocalDateTime.toString: `2026-11-02T10:30`, seconds only when not zero. */
function localDateTime(d: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  let out = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  if (d.getSeconds() || d.getMilliseconds()) {
    out += `:${p(d.getSeconds())}`;
    if (d.getMilliseconds()) out += `.${p(d.getMilliseconds(), 3)}`;
  }
  return out;
}

/** The text a `@groupBy` group is keyed and labelled by (Java's String.valueOf). */
/** One summary per `@groupBy` value over the returned rows, in order of appearance — for a listing
 *  that computed none (Java's ListingData.withSynthesizedGroups). */
function synthesizedGroups(items: unknown[], rowType: Function, mayRead: MayRead): Json[] | undefined {
  const group = groupByOf(rowType, mayRead);
  if (!group || !items.length) return undefined;
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = groupValue((item as Json)[group]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([value, count]) => ({ value, count }));
}

/** `GroupActionVisibility`: the buttons a group does not offer travel as its `hiddenActions`. */
function visibleGroups(view: object, groups: Json[]): Json[] {
  const visibility = view as Partial<GroupActionVisibility>;
  if (typeof visibility.groupActionVisible !== "function") return groups;
  return groups.map((group) => {
    const hidden = methodsWith(view.constructor, "groupAction").filter((m) => !visibility.groupActionVisible!(m.name, String(group["value"]))).map((m) => camelCase(m.name));
    return hidden.length ? { ...group, hiddenActions: hidden } : group;
  });
}

export function groupValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (value instanceof Date) return localDateTime(value);
  return String(value);
}

/** The history dialog's listing: searchable, filterable by AuditFilters, over the audited view's
 *  `history(...)` (Java's AuditHistoryListing). */
export class AuditHistory extends Listing(AuditEntry, { searchable: true, filters: AuditFilters }) {
  /** `kept`: the fields the caller may not see; the entries about them are not theirs either. */
  constructor(readonly auditable?: Auditable, private readonly kept: KeptFields = new KeptFields(), private readonly warn: (text: string) => void = () => {}) {
    super();
  }
  search(request: SearchRequest<AuditFilters>) {
    return visibleTrail((...asked) => this.auditable!.history(...asked), this.kept, request.searchText, request.filters ?? new AuditFilters(), request.pageable, this.warn);
  }
}

// The create/edit drawer of `@editInDrawer` (Java's CrudDrawerBuilder): the form of the /new and /:id/edit pages in a
// Drawer over the list. Its save closes it emitting this event, which the list subscribes to and searches again.
const SAVED_IN_DRAWER_EVENT = "mateu-crud:saved-in-drawer";
const DRAWER_ID = "crud-edit-drawer";
const DRAWER_FORM_ID = "crud-edit-drawer-form";
/** In the state of the drawer's form: what tells its Save and Cancel from those of the routed pages. */
const DRAWER_MARKER = "_drawer";
const SAVE_AND_NEXT = "save-and-next";
const CANCELS = ["cancel-new", "cancel-edit", "cancel-view"];
const savedInDrawerTrigger = { type: "OnCustomEvent", eventName: SAVED_IN_DRAWER_EVENT, actionId: "search", source: "DOCUMENT" };

/** What makes the list search again with its own filters. */
const LISTING_CHANGED_EVENT = "mateu-crud:listing-changed";
const listingChangedTrigger = { type: "OnCustomEvent", eventName: LISTING_CHANGED_EVENT, actionId: "search", source: "DOCUMENT" };
/** The listings already told what of theirs is not drawn: once per class. */
const warnedAbout = new WeakSet<Function>();

/** Said once per class: what a page draws and a list with records does not. */
function warnOfWhatIsNotDrawn(cls: Function, logger: { warn: (text: string) => void }): void {
  if (warnedAbout.has(cls)) return;
  warnedAbout.add(cls);
  for (const m of methodsWith(cls, "button"))
    if (!["toolbar", "listToolbarButton", "viewToolbarButton"].some((k) => m.markers[k] !== undefined))
      logger.warn(`${cls.name}.${m.name} is a @button and a listing with capabilities draws none: use @toolbar, or @listToolbarButton when it works on the selected rows`);
  for (const f of viewFields(cls))
    if (f.has("headerBadge")) logger.warn(`${cls.name}.${f.name} is a @headerBadge and a listing with capabilities draws none: use @kpi, or implement SubtitleSupplier`);
}

/** `runAction("search")` with no target answered by one of its actions means the listing's search: run by the
 *  component that sent the action, which is the page around the listing, the rows stayed as they were. */
function searchingTheListing(answer: unknown): unknown {
  const isSearch = (a: unknown): a is UICommand => {
    if (!(a instanceof UICommand) || a.type !== "RunAction") return false;
    const data = a.data as { actionId?: string; targetComponentId?: string } | undefined;
    return data?.actionId === "search" && !data.targetComponentId;
  };
  const searching = (a: unknown) => (isSearch(a) ? new UICommand("DispatchEvent", { eventName: LISTING_CHANGED_EVENT }, a.targetComponentId) : a);
  return Array.isArray(answer) && answer.some(isSearch) ? answer.map(searching) : searching(answer);
}

/** A listing's records are edited in a drawer when it edits them and has no page to view one (Java's
 *  CapabilityCrud.editInDrawer). `@editInDrawer` on any other listing would do nothing: said. */
function listingDrawer(cls: Function): boolean {
  const caps = capabilities(cls);
  // @splitCrud: the record and its forms open in a modeless drawer beside the list
  if (classMarker<boolean>(cls, "splitCrud")) return true;
  const drawer = caps.editable && !caps.navigable;
  if (!drawer && classMarker<boolean>(cls, "editInDrawer")) throw new Error(`@editInDrawer on ${cls.name}: a listing edits in a drawer when it has edit() and save() and no view(); use a Crud otherwise`);
  return drawer;
}

export const LISTING_BOX_STYLE = "min-width: min(30rem, 100%); display: block;";
const FULL_WIDTH = "width: 100%;";

/** A toolbar button asks before running if its flag is set or its question is written (Java's
 *  ToolbarButtons.toolbarAction). */
const asksWhatItWrites = (action: Json): Json => (action["confirmationTexts"] ? { ...action, confirmationRequired: true } : action);


const STEREOTYPE_WEIGHTS: Record<string, number> = {
  icon: 1.0,
  combobox: 2.0,
  select: 2.0,
  link: 2.5,
  image: 4.0,
  html: 5.0,
  richText: 5.0,
  markdown: 5.0,
  textarea: 5.0,
};

function columnWeight(t: FieldType, stereotype: string | undefined): number {
  if (stereotype && STEREOTYPE_WEIGHTS[stereotype] !== undefined) return STEREOTYPE_WEIGHTS[stereotype]!;
  switch (t.kind) {
    case "bool":
      return 1.0;
    case "integer":
      return 1.5;
    case "dateTime":
      return 2.5;
    case "number":
    case "date":
      return 2.0;
    default:
      return 3.0;
  }
}

function sortableType(t: FieldType): boolean {
  return ["string", "integer", "number", "bool", "date", "dateTime", "time", "enum"].includes(t.kind);
}

function parsePx(value: string): number {
  const n = Number(value.trim().toLowerCase().replace("px", "").trim());
  return Number.isFinite(n) ? n / 76.0 : 3.0;
}

export function listingDataType(t: FieldType): string {
  switch (t.kind) {
    case "bool":
      return "bool";
    case "integer":
      return "integer";
    case "number":
      return "number";
    case "dateTime":
      return "dateTime";
    case "date":
      return "date";
    case "time":
      return "time";
    // a Bar is drawn as a block on its scale (Java's ColumnTypeMapper)
    case "class":
      if (t.cls === ColumnAction) return "action";
      if (t.cls === ColumnActionGroup) return "actionGroup";
      return t.cls === Bar ? "bar" : "string";
    default:
      return "string";
  }
}

function withoutTechnicalId(fields: FieldInfo[], rowsClickable: boolean): FieldInfo[] {
  if (!rowsClickable || fields.length < 2) return fields;
  return fields.filter((f) => !(f.name === "id" && !f.has("label")));
}

/** Each `@frozen` column moved to its edge (Java's ListingColumnBuilder.frozenAtTheirEdges): the
 *  start-frozen columns first, then the rest, then the end-frozen ones — each group in declaration
 *  order. A grid only freezes from its edges: a frozen column left in the middle of the row would
 *  overlap its neighbours. */
function frozenAtTheirEdges(fields: FieldInfo[]): FieldInfo[] {
  const edge = (f: FieldInfo) => f.marker<string>("frozen");
  if (fields.every((f) => edge(f) === undefined)) return fields;
  return [
    ...fields.filter((f) => edge(f) === "start"),
    ...fields.filter((f) => edge(f) === undefined),
    ...fields.filter((f) => edge(f) === "end"),
  ];
}

/** Whether the caller may read a row field (the mapper's `permitted`). */
type MayRead = (f: FieldInfo) => boolean;

/** The `@groupBy` column of a row class — none for a caller who may not read it: a listing is not
 *  grouped by a column that is not theirs, and its metadata does not name it. */
function groupByOf(rowType: Function, mayRead: MayRead): string | undefined {
  const f = viewFields(rowType).find((x) => x.has("groupBy"));
  return f && mayRead(f) ? f.name : undefined;
}

function rowStatusFieldOf(rowType: Function): string | undefined {
  return viewFields(rowType).find((f) => f.has("rowStatus"))?.name;
}

interface ToneRule {
  expression?: string;
  tone?: string;
}

/** Tone rules on the wire: undefined when none, blank expressions/tones dropped (GridColumnMapper.mapToneRules). */
export function toneRulesWire(rules: ToneRule[] | undefined): Json[] | undefined {
  const out = (rules ?? [])
    .filter((r) => r && (r.expression ?? "").trim() && (r.tone ?? "").trim())
    .map((r) => ({ expression: r.expression!.trim(), tone: r.tone!.trim() }));
  return out.length ? out : undefined;
}

export function iconsWire(icons: { value: string; icon: string; tone?: string; label?: string }[] | undefined): Json | undefined {
  if (!icons?.length) return undefined;
  const out: Json = {};
  for (const i of icons) out[i.value] = stripUndefined({ icon: i.icon, tone: (i.tone ?? "").trim() || undefined, label: (i.label ?? "").trim() || undefined });
  return out;
}

/** The parent-span grouping members of a listing (groupDisplay "span" + groupColumns, declared else [groupBy]). */
function groupSpanOf(rowType: Function, mayRead: MayRead): Json {
  const f = viewFields(rowType).find((x) => x.has("groupBy"));
  if (!f || !mayRead(f) || f.marker("groupDisplay") !== "span") return {};
  const hidden = new Set(viewFields(rowType).filter((x) => !mayRead(x)).map((x) => x.name));
  const declared = f.marker<string[]>("groupColumns")?.filter((c) => !hidden.has(c));
  return { groupDisplay: "span", groupColumns: declared?.length ? declared : [f.name] };
}

/** The listing-level wave-1 members of a row class (row tones, span grouping, summary position). */
function rowClassListingMembers(rowType: Function, mayRead: MayRead): Json {
  return {
    rowToneWhen: toneRulesWire(classMarker<ToneRule[]>(rowType, "toneWhen")),
    ...groupSpanOf(rowType, mayRead),
    summaryPosition: classMarker<{ position?: string }>(rowType, "summary")?.position === "bottom" ? "bottom" : undefined,
  };
}

function compareIgnoreCase(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/** The summary band (`@summary` on the row class) over the given rows — Java's SummaryBands.fromRows:
 *  one line per distinct `by` value (case-insensitive order), one value per `@aggregate` column in
 *  declaration order. Undefined when the row class declares no band. */
/** Whether the `@summary` band of a row class may be sent to this caller: it totals every
 *  `@aggregate` column, one line per value of its key — so when the caller may not read one of
 *  them it is left out whole, the listing's own band too (Java's DataMapper.withoutHiddenSummaries). */
export function bandIsTheCallers(rowType: Function, mayRead: MayRead): boolean {
  const by = classMarker<{ by?: string }>(rowType, "summary")?.by;
  return viewFields(rowType).every((f) => mayRead(f) || !(f.has("aggregate") || f.name === by));
}

export function summaryBandOf(rowType: Function, rows: unknown[], mayRead: MayRead = () => true): Json | undefined {
  const declared = classMarker<{ by?: string }>(rowType, "summary");
  if (!declared || !bandIsTheCallers(rowType, mayRead)) return undefined;
  const aggregates = viewFields(rowType).filter((f) => f.has("aggregate"));
  const lineOf = (label: string | undefined, members: unknown[]): Json =>
    stripUndefined({
      label,
      values: aggregates.map((f) => {
        const fn = f.marker<string>("aggregate")!;
        const values = members.map((r) => (r as Json)?.[f.name]).filter((v) => v !== null && v !== undefined);
        let value: number | undefined;
        if (fn === "count") value = values.length;
        else {
          const numbers = values.filter((v): v is number => typeof v === "number");
          if (numbers.length) {
            if (fn === "sum") value = numbers.reduce((a, b) => a + b, 0);
            else if (fn === "avg") value = numbers.reduce((a, b) => a + b, 0) / numbers.length;
            else if (fn === "min") value = Math.min(...numbers);
            else if (fn === "max") value = Math.max(...numbers);
          }
        }
        let dataType = "number";
        if (fn === "count") dataType = "integer";
        else if (f.has("money")) dataType = "money";
        else if (f.type.kind === "integer") dataType = fn === "avg" ? "number" : "integer";
        return stripUndefined({ label: f.marker<string>("label") ?? humanize(f.name), value, dataType });
      }),
    });
  const by = (declared.by ?? "").trim();
  if (!by) return { lines: [lineOf(undefined, rows)] };
  const groups = new Map<string, unknown[]>();
  for (const row of rows) {
    const v = (row as Json)?.[by];
    const key = v === null || v === undefined ? "null" : String(v);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const keys = [...groups.keys()].sort(compareIgnoreCase);
  return { lines: keys.map((k) => lineOf(k, groups.get(k)!)) };
}

export class CrudMapper {
  constructor(
    readonly mapper: Mapper,
    private readonly logger: { warn: (text: string) => void } = console,
  ) {}

  /** One listing column (ListingColumnBuilder + GridColumnMapper). */
  column(f: FieldInfo, actionId: string | undefined, grouped: boolean): ComponentDto {
    const m = this.mapper;
    const md: Json = {
      id: f.name,
      label: f.marker<string>("label") ?? humanize(f.name),
      dataType: listingDataType(f.type),
      aggregate: f.marker<string>("aggregate"),
      stereotype: m.columnStereotypeOf(f),
      captionPath: f.marker<{ caption?: string }>("primaryColumn")?.caption || undefined,
      leadingPath: f.marker<{ leading?: string }>("primaryColumn")?.leading || undefined,
      tooltipPath: f.marker<string>("tooltip") || undefined,
      valueLabels: m.valueLabelsOf(f.type),
      actionId,
      // @iconFor: the icon each value is drawn as; @toneWhen: cell tones by rule (3.0.23)
      icons: iconsWire(f.marker("iconFor")),
      toneWhen: toneRulesWire(f.marker<ToneRule[]>("toneWhen")),
      // a @lookup column draws its label (the row's <field>-label); the id stays the value (3.4)
      labelPath: f.has("lookup") ? f.name + "-label" : undefined,
    };
    if (f.has("status")) md["dataType"] = "status";
    const priority = f.marker<{ value: number; identifier: boolean }>("priority");
    if (priority) {
      md["priority"] = priority.value;
      md["identifier"] = priority.identifier || undefined;
    }
    const width = f.marker<string>("columnWidth");
    if (width) {
      md["width"] = width;
      md["flexGrow"] = "0";
      if (!md["tooltipPath"]) md["tooltipPath"] = f.name;
    }
    if (f.marker("line") !== undefined) md["line"] = f.marker("line");
    // @frozen: the column stays in view at its edge while the table scrolls sideways (3.4)
    const frozenEdge = f.marker<string>("frozen");
    if (frozenEdge === "start") md["frozen"] = true;
    if (frozenEdge === "end") md["frozenToEnd"] = true;
    const colStyle = f.marker<string>("fieldStyle") ?? f.marker<string>("style");
    if (colStyle) md["style"] = colStyle;
    const stereotype = (md["stereotype"] as string) || "regular";
    let align: string | undefined;
    if (["integer", "number", "money"].includes(md["dataType"] as string) || stereotype === "money") align = "end";
    else if (md["dataType"] === "bool") align = "center";
    Object.assign(md, {
      stereotype,
      resizable: true,
      sortable: !grouped && sortableType(f.type),
      autoWidth: md["autoWidth"] || md["width"] === undefined,
      align,
      weight: md["width"] ? parsePx(md["width"] as string) : columnWeight(f.type, f.marker<string>("stereotype") ?? (m.columnStereotypeOf(f) || undefined)),
    });
    return client(meta("GridColumn", md), { id: f.name, style: (md["style"] as string) || undefined });
  }

  crudFilters(element: Function): Json[] {
    const out: Json[] = [];
    for (const f of viewFields(element)) {
      if (!this.mapper.permitted(f)) continue;
      const t = f.type;
      if (!["enum", "string", "bool", "integer", "number", "date", "dateTime"].includes(t.kind)) continue;
      const label = f.marker<string>("label") ?? humanize(f.name);
      let stereotype = "regular";
      let options: Json[] = [];
      if (t.kind === "enum") {
        stereotype = "multiSelect";
        options = this.mapper.fieldOptions(f, null);
      } else if (t.kind === "date" || t.kind === "dateTime") stereotype = "dateRange";
      else if ((t.kind === "integer" || t.kind === "number") && f.has("rangeFilter")) stereotype = "numberRange";
      out.push(meta("FormField", { fieldId: f.name, dataType: this.mapper.inferDataType(t, f), label, stereotype, options, optionsColumns: 0, mainFilter: f.has("mainFilter") || undefined, foldsToChip: foldsToChip(f) }));
    }
    // a filter named like a path parameter of the route's chain is fixed by where the listing is
    // mounted, not chosen by the user (Java's CrudlMapper.routeScope)
    const scope = routeScope();
    for (const f of out) if (scope.has(f["fieldId"] as string)) f["readOnly"] = true;
    return out;
  }

  listingFilters(filtersType: Function): Json[] {
    const out: Json[] = [];
    for (const f of viewFields(filtersType)) {
      if (!this.mapper.permitted(f)) continue;
      const label = f.marker<string>("label") ?? humanize(f.name);
      const kind = f.marker<string>("filterKind");
      let field: Json;
      if (kind === "dateRange") field = meta("FormField", { fieldId: f.name, dataType: "date", label, stereotype: "dateRange" });
      else if (kind === "numberRange") field = meta("FormField", { fieldId: f.name, dataType: "number", label, stereotype: "numberRange" });
      else if (f.type.kind === "list" && f.type.of.kind === "enum")
        field = meta("FormField", { fieldId: f.name, dataType: "string", label, stereotype: "multiSelect", options: this.mapper.fieldOptions(f, null) });
      else if (f.type.kind === "enum") field = meta("FormField", { fieldId: f.name, dataType: "string", label, stereotype: "select", options: this.mapper.fieldOptions(f, null) });
      else field = meta("FormField", { fieldId: f.name, dataType: this.mapper.inferDataType(f.type, f), label });
      field["optionsColumns"] = 0;
      if (f.has("mainFilter")) field["mainFilter"] = true;
      if (foldsToChip(f)) field["foldsToChip"] = true;
      out.push(field);
    }
    return out;
  }

  /** The @groupAction methods this caller may invoke. */
  private groupMethods(cls: Function) {
    return methodsWith(cls, "groupAction").filter((m) => this.mapper.authorized(m.markers["eyesOnly"] as AccessGate));
  }

  private groupButtons(cls: Function): Json[] | undefined {
    const buttons = this.groupMethods(cls).map((m) => ({ type: "Button", label: this.mapper.T(String(m.markers["groupAction"])), actionId: camelCase(m.name) }));
    return buttons.length ? buttons : undefined;
  }

  private groupRowActions(cls: Function): Json[] {
    return this.groupMethods(cls).map((m) => asksWhatItWrites(withActionOptions({ id: `action-on-row-${camelCase(m.name)}`, validationRequired: false }, m.markers)));
  }

  /** The @listToolbarButton methods as toolbar buttons + their advertised actions, which the list itself
   *  claims: no mediator above it takes them, as Java's does, so they must not bubble. */
  bulkToolbar(cls: Function, prefix: string): [Json[], Json[]] {
    const methods = methodsWith(cls, "listToolbarButton")
      .filter((m) => this.mapper.authorized(m.markers["eyesOnly"] as AccessGate))
      .sort((a, b) => (((a.markers["toolbar"] as Json)?.["order"] as number) ?? 0) - (((b.markers["toolbar"] as Json)?.["order"] as number) ?? 0));
    const buttons: Json[] = [];
    const actions: Json[] = [];
    for (const m of methods) {
      const marker = m.markers["listToolbarButton"] as { label?: string; confirmationRequired: boolean; rowsSelectedRequired: boolean };
      const look = (m.markers["toolbar"] ?? {}) as Json;
      const actionId = prefix + camelCase(m.name);
      const label = this.mapper.T(marker.label || humanize(m.name));
      const style = look["buttonStyle"] as string | undefined;
      buttons.push(
        stripUndefined({
          type: "Button",
          label,
          actionId,
          buttonStyle: style && style !== "none" ? style : undefined,
          color: look["color"] && look["color"] !== "none" ? look["color"] : undefined,
          size: look["size"] && look["size"] !== "none" ? look["size"] : undefined,
          separatorBefore: look["separatorBefore"] || undefined,
          ...lookMembers(lookOf(m.markers)),
          rowsSelectedRequired: marker.rowsSelectedRequired || lookMembers(lookOf(m.markers))["rowsSelectedRequired"] || undefined,
          shortcut: m.markers["shortcut"] as string | undefined,
        }),
      );
      actions.push(
        asksWhatItWrites(
          withActionOptions(
            stripUndefined({ id: actionId, validationRequired: false, confirmationRequired: marker.confirmationRequired || undefined, rowsSelectedRequired: marker.rowsSelectedRequired || undefined, shortcut: m.markers["shortcut"] as string | undefined }),
            m.markers,
          ),
        ),
      );
    }
    return [buttons, actions];
  }

  private readonly mayRead: MayRead = (f) => this.mapper.permitted(f);

  mapCrud(cls: Function, element: Function, route: string, instance: CrudBase<unknown>): Json {
    const title = this.mapper.T(classMarker<string>(cls, "title") ?? humanize(cls.name));
    // HeroSearch: a centered hero header over the listing, results as cards, no auto-search
    const hero = (cls as unknown as { heroSearch?: boolean }).heroSearch === true ? (instance as unknown as { heroTitle(): string | undefined; heroSubtitle(): string | undefined; heroImage(): string | undefined }) : undefined;
    const grouped = groupByOf(element, this.mayRead) !== undefined;
    const columns: ComponentDto[] = [];
    for (const f of frozenAtTheirEdges(withoutTechnicalId(viewFields(element).filter((f) => this.mapper.visible(f) && !f.has("hiddenInList")), true))) {
      columns.push(this.column(f, columns.length ? undefined : "view", grouped));
    }
    const display = instance.display();
    const createShown = display.create !== "off" && instance.canCreate();
    const deleteShown = display.delete !== "off" && instance.canDelete();
    let toolbar: Json[] = [];
    if (createShown) toolbar.push(stripUndefined({ type: "Button", label: "New", actionId: "new", disabled: display.create === "disabled" || undefined }));
    if (deleteShown) toolbar.push(stripUndefined({ type: "Button", label: "Delete", actionId: "delete", color: "error", disabled: display.delete === "disabled" || undefined }));
    const [bulkButtons, bulkActions] = this.bulkToolbar(cls, "action-on-row-");
    toolbar = [...bulkButtons, ...this.mapper.exporters.buttons(instance), ...toolbar];
    // Auditable: History, at the head of the toolbar (Java's ListRouteResolver; Crud.historyLabel)
    if (isAuditable(cls)) toolbar.unshift({ type: "Button", label: historyLabel(instance), actionId: HISTORY_ACTION });
    const compact = classMarker<boolean>(cls, "compact") === true;
    // what the crud says over its rows (subtitle, banners): its title goes up with them
    const island = hidesListingTitle();
    const subtitle = island ? undefined : this.mapper.optT(subtitleOf(cls, instance));
    const banners = island ? [] : this.mapper.banners(cls, instance);
    const titleOnPage = !!subtitle?.trim() || banners.length > 0;
    const crud = client(
      meta("Crud", {
        title: island || titleOnPage ? undefined : dedupeTitle(title),
        columns,
        toolbar,
        filters: this.crudFilters(element),
        crudlType: hero ? "cards" : "table",
        groupBy: groupByOf(element, this.mayRead),
        rowStatusField: rowStatusFieldOf(element),
        ...rowClassListingMembers(element, this.mayRead),
        compact: compact || undefined,
        rowsSelectionEnabled: true,
        bulkBar: instance.bulkBar() === true || undefined,
        infiniteScrolling: instance.infiniteScrolling() === true || undefined,
        dragType: classMarker<string>(cls, "dragRows"),
        groupActions: this.groupButtons(cls),
        // CrudBase.gridLayouts(): the layouts the user may switch between (Java's Crud.gridLayouts)
        gridLayout: defaultGridLayout(undefined, instance.gridLayouts?.()),
        gridLayouts: offeredGridLayouts(undefined, instance.gridLayouts?.()),
        // @pageSize / PageSizeSupplier: the listing's DEFAULT page size (undefined = 10)
        pageSize: declaredPageSize(instance) || undefined,
      }),
      { id: "crud", sizing: "fill", style: LISTING_BOX_STYLE },
    );
    const heroSection = hero ? client(meta("HeroSection", { title: this.mapper.optT(hero.heroTitle()), subtitle: this.mapper.optT(hero.heroSubtitle()), image: hero.heroImage(), centered: true })) : undefined;
    const page = client(meta("Page", { title: titleOnPage ? dedupeTitle(title) : undefined, subtitle, banners: banners.length ? banners : undefined }), { children: heroSection ? [heroSection, crud] : [crud], style: compact ? undefined : FULL_WIDTH });
    const actions: Json[] = [
      { id: "search", validationRequired: false },
      { id: "new", validationRequired: false },
      { id: "delete", validationRequired: false, confirmationRequired: true, rowsSelectedRequired: true },
      { id: "view", validationRequired: false },
      ...bulkActions,
      ...this.groupRowActions(cls),
      ...this.mapper.exporters.actions(instance).map((id) => ({ id, validationRequired: false })),
      ...proxyActions(cls, instance),
    ];
    refuseRestMarker(cls, "restListing", "a Listing: a Crud reads its rows with fetch()");
    refuseRestMarker(cls, "restData", "a form view");
    if (isAuditable(cls)) actions.push({ id: HISTORY_ACTION, validationRequired: false });
    const triggers: Json[] = [...(hero ? [] : [{ type: "OnLoad", actionId: "search", times: 1 }]), ...this.mapper.eventsOf(cls).triggers];
    if (classMarker<boolean>(cls, "editInDrawer")) triggers.push(savedInDrawerTrigger);
    return stripUndefined({
      type: "ServerSide",
      id: newId(),
      serverSideType: typeName(cls),
      route,
      children: [page],
      initialData: {},
      actions,
      triggers,
      pageWidth: classMarker<string>(cls, "pageWidth"),
      pageType: pageTypeOf(cls),
      style: FULL_WIDTH,
    });
  }

  mapListing(cls: Function, route: string): Json {
    const lt = listingTypes(cls)!;
    const rowType = lt.row;
    let title = this.mapper.T(classMarker<string>(cls, "title") ?? humanize(cls.name));
    const caps = capabilities(cls);
    const rowsClickable = caps.navigable || caps.editable;
    const grouped = groupByOf(rowType, this.mayRead) !== undefined;
    const columns: ComponentDto[] = [];
    const rowFields = viewFields(rowType).filter((f) => this.mapper.gridRowType(f) === null && this.mapper.visible(f));
    for (const f of frozenAtTheirEdges(withoutTechnicalId(rowFields, rowsClickable))) {
      columns.push(this.column(f, rowsClickable && !columns.length ? "view" : undefined, grouped));
    }
    const bridged = caps.navigable || caps.editable || caps.creatable || caps.deletable;
    const actions: Json[] = [{ id: "search", validationRequired: false }];
    if (!bridged) {
      actions.push({ id: "action-on-row-*", validationRequired: false });
      actions.push({ id: "action-on-view-*", validationRequired: false });
    }
    if (rowsClickable) actions.push({ id: "view", validationRequired: false });
    if (caps.editable) actions.push({ id: "edit", validationRequired: false }, { id: "save", validationRequired: true }, { id: "cancel-edit", validationRequired: false });
    if (caps.creatable) actions.push({ id: "new", validationRequired: false }, { id: "create", validationRequired: true }, { id: "cancel-new", validationRequired: false });
    if (caps.deletable) actions.push({ id: "delete", validationRequired: false, confirmationRequired: true, rowsSelectedRequired: true });
    let toolbar: Json[] = [];
    if (caps.creatable) toolbar.push({ type: "Button", label: "New", actionId: "new" });
    if (caps.deletable) toolbar.push({ type: "Button", label: "Delete", actionId: "delete", color: "error" });
    const [bulkButtons, bulkActions] = this.bulkToolbar(cls, bridged ? "action-on-row-" : "");
    toolbar = [...bulkButtons, ...toolbar];
    actions.splice(1, 0, ...bulkActions, ...(bridged ? this.groupRowActions(cls) : []));
    const instance = new (cls as new () => ListingBase<unknown>)();
    let titleButtons = bulkButtons;
    if (isAuditable(cls)) {
      // the History button: on the listing's toolbar and, for a plain listing, beside the title
      const history = { type: "Button", label: historyLabel(instance), actionId: HISTORY_ACTION };
      toolbar.push(history);
      titleButtons = [...bulkButtons, history];
      actions.push({ id: HISTORY_ACTION, validationRequired: false });
    }
    // the listing's own @toolbar methods are its page's buttons, as Java's (a @listToolbarButton
    // wears its @toolbar only as a look)
    const own = methodsWith(cls, "toolbar").filter((m) => m.markers["listToolbarButton"] === undefined && this.mapper.authorized(m.markers["eyesOnly"] as AccessGate));
    let ownButtons: Json[] = own.map((m) => this.mapper.mapToolbarButton(m));
    if (bridged) {
      // a listing with capabilities runs them as it runs its list buttons; what it supplies wins over them
      ownButtons = ownButtons.map((b) => ({ ...b, actionId: "action-on-row-" + String(b["actionId"]) }));
      const supplied = supplier<() => Component[] | null>(instance, "toolbar");
      // (a button naming a method of it runs it)
      if (supplied) ownButtons = (supplied() ?? []).map((b) => this.mapper.formButton(b)).map((b) => (hasMethod(instance, String(b["actionId"])) ? { ...b, actionId: "action-on-row-" + String(b["actionId"]) } : b));
    }
    for (const b of ownButtons) actions.push(stripUndefined({ id: b["actionId"], validationRequired: false, shortcut: b["shortcut"] }) as Json);
    if (bridged) {
      // its @action methods, run by their own name (none bubbles: nothing above the list claims it here)
      for (const m of methodsWith(cls, "action")) {
        const id = camelCase(m.name);
        if (["toolbar", "listToolbarButton", "viewToolbarButton", "groupAction"].some((k) => m.markers[k] !== undefined) || actions.some((a) => a["id"] === id)) continue;
        actions.push(stripUndefined({ id, validationRequired: false, shortcut: m.markers["shortcut"] as string | undefined }) as Json);
      }
      warnOfWhatIsNotDrawn(cls, this.logger);
    }
    titleButtons = [...titleButtons, ...ownButtons];
    // what the listing says over its rows: its own title, subtitle and banners (an island's
    // host draws its header itself)
    const titled = supplier<() => unknown>(instance, "title");
    if (titled) title = this.mapper.T(String(titled() ?? ""));
    const island = hidesListingTitle();
    const subtitle = island ? undefined : this.mapper.optT(subtitleOf(cls, instance));
    const banners = island ? [] : this.mapper.banners(cls, instance);
    const kpis = island ? [] : this.mapper.kpis(cls, instance);
    // a crud's title goes up with them (a subtitle reads under its title)
    const titleOnPage = bridged && (!!subtitle?.trim() || banners.length > 0 || kpis.length > 0);
    const exportButtons = this.mapper.exporters.buttons(instance);
    // between the list's own buttons and New / Delete
    toolbar.splice(bulkButtons.length, 0, ...exportButtons);
    titleButtons = [...titleButtons, ...exportButtons];
    // in the listing's own toolbar, after its list buttons, as Java draws them
    if (bridged) toolbar.splice(bulkButtons.length, 0, ...ownButtons);
    for (const id of this.mapper.exporters.actions(instance)) actions.push({ id, validationRequired: false });
    refuseRestMarker(cls, "restData", "a form view");
    const restRows = classMarker<import("../uidl/restSources.js").RestListingSpec>(cls, "restListing");
    actions.push(...proxyActions(cls, instance));
    const listingFilters = lt.options.filters ? this.listingFilters(lt.options.filters) : [];
    const compact = classMarker<boolean>(cls, "compact") === true;
    const crud = client(
      meta("Crud", {
        title: bridged && !titleOnPage ? dedupeTitle(title) : undefined,
        columns,
        toolbar,
        filtersLayout: bridged ? "auto" : selectFiltersLayout(listingFilters),
        searchable: lt.options.searchable === true,
        canEdit: caps.editable || undefined,
        // a selection only when something uses it (Java's Crud.selectionEnabled)
        // a bulk button works on the checked rows: it brings the boxes
        rowsSelectionEnabled: caps.deletable || !!classMarker(cls, "dragRows") || bulkActions.some((a) => a["rowsSelectedRequired"] === true) || undefined,
        dragType: classMarker<string>(cls, "dragRows"),
        groupActions: this.groupButtons(cls),
        bulkBar: instance.bulkBar() === true || undefined,
        infiniteScrolling: instance.infiniteScrolling() === true || undefined,
        filters: listingFilters,
        gridLayout: defaultGridLayout(lt.options.gridLayout ?? instance.gridLayout(), lt.options.gridLayouts ?? instance.gridLayouts()),
        gridLayouts: offeredGridLayouts(lt.options.gridLayout ?? instance.gridLayout(), lt.options.gridLayouts ?? instance.gridLayouts()),
        groupBy: groupByOf(rowType, this.mayRead),
        rowStatusField: rowStatusFieldOf(rowType),
        ...rowClassListingMembers(rowType, this.mayRead),
        compact: compact || undefined,
        // @pageSize / PageSizeSupplier: the listing's DEFAULT page size (undefined = 10)
        pageSize: declaredPageSize(instance) || undefined,
        rowsSource: restRows ? sourceForClient(declaredSource(restRows, "GET")) : undefined,
        rowRoute: restRows?.rowRoute || undefined,
      }),
      { id: "crud", sizing: "fill", style: LISTING_BOX_STYLE },
    );
    const pageChildren: ComponentDto[] = [];
    const smartSearch = (cls as unknown as { smartSearch?: boolean }).smartSearch === true;
    if (smartSearch) {
      const smart = instance as unknown as { pageSubtitle(): string | undefined; preSearchContent(): Component | undefined };
      const subtitle = smart.pageSubtitle();
      if (subtitle !== undefined && subtitle !== null) pageChildren.push(client(meta("Text", { text: subtitle, container: "div" }), { id: "page-subtitle" }));
      const preSearch = smart.preSearchContent();
      if (preSearch) ((crud as Json)["metadata"] as Json)["preSearch"] = [this.mapper.mapComponent(preSearch)];
    }
    pageChildren.push(crud);
    let page: ComponentDto;
    const hero = (cls as unknown as { heroSearch?: boolean }).heroSearch === true;
    const heroView = instance as unknown as { heroTitle?: () => string; heroSubtitle?: () => string; heroImage?: () => string };
    if (hero) {
      const heroSection = client(meta("HeroSection", { title: this.mapper.optT(heroView.heroTitle?.()), subtitle: this.mapper.optT(heroView.heroSubtitle?.()), image: heroView.heroImage?.(), centered: true }), { id: "hero" });
      page = client(meta("VerticalLayout", { spacing: true, horizontalAlignment: "STRETCH", fullWidth: true }), { children: [heroSection, ...pageChildren] });
    } else if (bridged) page = client(meta("Page", { title: titleOnPage ? dedupeTitle(title) : undefined, subtitle, banners: banners.length ? banners : undefined, kpis: kpis.length ? kpis : undefined }), { children: pageChildren, style: FULL_WIDTH });
    else page = client(meta("Page", { title, pageTitle: humanize(cls.name), pageType: pageTypeOf(cls), toolbar: titleButtons, subtitle, banners: banners.length ? banners : undefined, kpis: kpis.length ? kpis : undefined }), { children: pageChildren });
    return stripUndefined({
      type: "ServerSide",
      id: newId(),
      serverSideType: typeName(cls),
      route,
      children: [page],
      initialData: {},
      actions,
      // the browser reads a @restListing's rows by itself: a search would put none in their place (Java's TriggerMapper)
      triggers: [...(hero || smartSearch || restRows || instance.searchesOnOpening() === false ? [] : [{ type: "OnLoad", actionId: "search", times: 1 }]), ...(listingDrawer(cls) ? [savedInDrawerTrigger] : []), ...(bridged ? [listingChangedTrigger] : []), ...this.mapper.eventsOf(cls).triggers],
      pageWidth: classMarker<string>(cls, "pageWidth"),
      pageType: pageTypeOf(cls),
      style: bridged ? FULL_WIDTH : undefined,
    });
  }

  /** The `@toolbar` and `@button` methods of the record a Navigable listing shows, as Java's
   *  ViewToolbarBuilder and the page's button row draw them. */
  private recordButtons(entity: object, canEdit: boolean): { toolbar: Json[]; buttons: Json[]; actions: Json[] } {
    const m = this.mapper;
    const cls = entity.constructor as Function;
    const own = entity as { isHidden?: (n: string) => boolean; isDisabled?: (n: string) => boolean };
    const offered = (marker: string) => methodsWith(cls, marker).filter((x) => m.authorized(x.markers["eyesOnly"] as AccessGate) && !own.isHidden?.(x.name));
    const built = (button: Json, name: string): Json => (own.isDisabled?.(name) ? { ...button, disabled: true } : button);
    const out = { toolbar: [] as Json[], buttons: [] as Json[], actions: [] as Json[] };
    const advertise = (id: string, markers: Record<string, unknown>) => out.actions.push(withActionOptions({ id, validationRequired: false }, markers as Json));
    // what the record supplies wins over its @toolbar methods; a button naming a method of it runs it
    const supplied = (entity as { toolbar?: () => Component[] }).toolbar;
    if (typeof supplied === "function") {
      for (const b of (supplied.call(entity) ?? []).map((c) => m.formButton(c))) {
        const id = String(b["actionId"]);
        const actionId = hasMethod(entity, id) ? "action-on-view-" + id : id;
        out.toolbar.push({ ...b, actionId });
        advertise(actionId, {});
      }
    }
    for (const x of typeof supplied === "function" ? [] : offered("toolbar")) {
      const actionId = "action-on-view-" + camelCase(x.name);
      out.toolbar.push(built({ ...m.mapToolbarButton(x), actionId }, x.name));
      advertise(actionId, x.markers);
    }
    for (const x of offered("button")) {
      if (x.markers["toolbar"] !== undefined || (x.markers["button"] as { forGrid?: string }).forGrid) continue;
      // with no edit form this page is the only one the button has: it runs on the record
      const actionId = canEdit ? camelCase(x.name) : "action-on-view-" + camelCase(x.name);
      out.buttons.push(built({ ...m.mapButton(x), actionId }, x.name));
      advertise(actionId, x.markers);
    }
    return out;
  }

  /** The new / view / edit form of a record (CrudFormComponentBuilder). */
  mapEntityForm(crudType: Function, element: Function, entity: object, mode: "new" | "view" | "edit", route: string, opts: { canEdit?: boolean; saveActionId?: string; cancelLabel?: string; recordActions?: boolean; drawer?: { saveAndNext?: { label: string; disabled: boolean } } } = {}): Json {
    return withOverride({ crudMode: mode }, () => {
      const m = this.mapper;
      if (mode === "new") {
        for (const f of viewFields(element)) {
          const g = f.marker("generatedValue");
          if (typeof g === "function") (entity as Json)[f.name] = (g as () => unknown)();
        }
      }
      const title = m.T(recordTitle(element, entity));
      const viewActions: Json[] = [];
      let saveActionId = opts.saveActionId ?? "create";
      let toolbar: Json[];
      let footer: Json[] = [];
      if (mode === "view") {
        toolbar = [];
        for (const vm of methodsWith(crudType, "viewToolbarButton")) {
          if (!m.authorized(vm.markers["eyesOnly"] as AccessGate)) continue;
          const marker = vm.markers["viewToolbarButton"] as { label?: string; confirmationRequired: boolean };
          const actionId = "action-on-view-" + camelCase(vm.name);
          toolbar.push({ type: "Button", label: m.T(marker.label || humanize(vm.name)), actionId });
          viewActions.push(asksWhatItWrites(withActionOptions(stripUndefined({ id: actionId, validationRequired: false, confirmationRequired: marker.confirmationRequired || undefined }), vm.markers)));
        }
        if (opts.recordActions) {
          const own = this.recordButtons(entity, opts.canEdit !== false);
          toolbar.push(...own.toolbar);
          footer = own.buttons;
          viewActions.push(...own.actions);
        }
        // beside the list already (@splitCrud): no way back to it to offer
        if (!classMarker(crudType, "splitCrud")) toolbar.push({ type: "Button", label: "Back to list", actionId: "cancel-view", buttonStyle: "tertiary" });
        if (opts.canEdit !== false) toolbar.push({ type: "Button", label: "Edit", actionId: "edit" });
      } else if (mode === "edit") {
        if (saveActionId === "create") saveActionId = "save";
        toolbar = [
          // edit in place: no view page to go back to — "cancel" reloads the record (Reload)
          { type: "Button", label: opts.cancelLabel ?? "Cancel", actionId: "cancel-edit", buttonStyle: "tertiary" },
          { type: "Button", label: "Save", actionId: saveActionId, buttonStyle: "primary" },
        ];
      } else {
        toolbar = [
          { type: "Button", label: "Cancel", actionId: "cancel-new", buttonStyle: "tertiary" },
          { type: "Button", label: "Save", actionId: saveActionId, buttonStyle: "primary" },
        ];
        if (classMarker(crudType, "splitCrud")) toolbar.shift();
      }
      const next = opts.drawer?.saveAndNext;
      if (next) toolbar.splice(toolbar.length - 1, 0, stripUndefined({ type: "Button", label: m.T(next.label), actionId: SAVE_AND_NEXT, disabled: next.disabled || undefined }) as Json);
      // the record's own @toc, else the crud's: @toc(false) on a record opened from a row turns its
      // index off (Java's DeclaredPageMetadata, 3.0.22)
      const toc = classMarker<boolean>(element, "toc") ?? classMarker<boolean>(crudType, "toc");
      // in a drawer the buttons are the bottom row (Java)
      // what the record declares for its page (banners() or @banner)
      const pageBanners = m.banners(element, entity);
      // a record made of components is drawn as they are (its forms stay forms), and what they name runs on it
      const tree = mode === "view" && opts.recordActions && isTreeSupplier(entity) ? entity.component() : undefined;
      if (opts.recordActions) {
        const said = new Set([...viewActions, ...fieldActionsOf(m, element)].map((a) => a["id"]));
        if (rowLists(element).length) viewActions.push({ id: ROW_ADVERTISED, validationRequired: false });
        for (const id of tree ? collectActionIds(tree) : [])
          if (!said.has(id) && hasMethod(entity, id)) viewActions.push({ id, validationRequired: false });
      }
      const page = client(meta("Page", { title, banners: pageBanners.length ? pageBanners : undefined, ...(opts.drawer ? { buttons: [...footer, ...toolbar] } : { toolbar, buttons: footer.length ? footer : undefined }), titleIsText: titledByData(element, entity) || undefined, toc }), {
        children: tree ? [m.mapComponent(tree as never)] : m.formCards(element, entity, mode === "view"),
        style: "max-width:900px;margin: auto;",
      });
      return stripUndefined({
        type: "ServerSide",
        id: newId(),
        serverSideType: typeName(crudType),
        route,
        children: [page],
        style: FULL_WIDTH,
        initialData: m.formInitialData(element, entity),
        actions: [
          ...nestedFormActions(m, element, entity),
          ...nestedLookupActions(m, element, entity),
          ...fieldActionsOf(m, element),
          ...viewActions,
          ...toolbar.filter((b) => viewActions.every((a) => a["id"] !== b["actionId"])).map((b) => ({ id: b["actionId"], validationRequired: b["actionId"] === saveActionId || b["actionId"] === SAVE_AND_NEXT })),
        ],
        triggers: [],
        rules: m.mapRules(element, entity),
        pageWidth: classMarker<string>(element, "pageWidth") ?? classMarker<string>(crudType, "pageWidth"),
        pageType: mode === "view" ? "detail" : "form",
        confirmOnNavigationIfDirty: mode !== "view" || classMarker<boolean>(element, "confirmDirty") || undefined,
        validations: clientValidations(m, element, entity, mode === "view"),
      });
    });
  }
}

// ── Handling ─────────────────────────────────────────────────────────────────────────────────

export function parseCrudRoute(baseRoute: string, route: string | null | undefined): ["list" | "new" | "view" | "edit", string | undefined] {
  // an island's route carries its markers as a query string (`?_embeddedMediator=1…`)
  const r = "/" + normalizeRoute((route ?? "").split("?")[0]);
  const bp = trimTrailingSlashes(baseRoute);
  const suffix = r.startsWith(bp + "/") ? trimSlashes(r.slice(bp.length)) : "";
  if (suffix === "") return ["list", undefined];
  if (suffix === "new") return ["new", undefined];
  const parts = suffix.split("/");
  if (parts.length >= 2 && parts[1] === "edit") return ["edit", parts[0]];
  return ["view", parts[0]];
}

function sortKey(value: unknown): [number, number, string] {
  if (value === null || value === undefined) return [0, 0, ""];
  if (typeof value === "boolean" || typeof value === "number") return [1, Number(value), ""];
  if (value instanceof Date) return [1, value.getTime(), ""];
  return [1, 0, String(value).toLowerCase()];
}

function compare(a: unknown, b: unknown): number {
  const ka = sortKey(a);
  const kb = sortKey(b);
  for (let i = 0; i < 3; i++) {
    if (ka[i]! < kb[i]!) return -1;
    if (ka[i]! > kb[i]!) return 1;
  }
  return 0;
}

function multiValues(raw: unknown): string[] {
  if (raw === null || raw === undefined) return [];
  if (Array.isArray(raw)) return raw.map(String).filter((v) => v !== "");
  return String(raw)
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function blank(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

function inRange(value: unknown, t: FieldType, from: unknown, to: unknown): boolean {
  if (blank(from) && blank(to)) return true;
  if (value === null || value === undefined) return false;
  if (t.kind === "date" || t.kind === "dateTime") {
    // the day the row SHOWS (rowCell / toWire write a Date's local day): its UTC day is the day
    // before for a local midnight east of Greenwich, and the row fell out of its own date
    const day = value instanceof Date ? isoDate(value) : String(value).slice(0, 10);
    if (!blank(from) && day < String(from).trim().slice(0, 10)) return false;
    if (!blank(to) && day > String(to).trim().slice(0, 10)) return false;
    return true;
  }
  if (t.kind === "integer" || t.kind === "number") {
    const n = Number(value);
    if (!blank(from) && Number.isFinite(Number(from)) && n < Number(from)) return false;
    if (!blank(to) && Number.isFinite(Number(to)) && n > Number(to)) return false;
  }
  return true;
}

export function matchesFilters(item: Json, props: FieldInfo[], state: Json): boolean {
  for (const p of props) {
    const key = p.name;
    const t = p.type;
    // nobody finds a row by what it does not show them
    const value = mayReadIn(item.constructor, p) ? item[p.name] : undefined;
    if (!inRange(value, t, state[key + "_from"], state[key + "_to"])) return false;
    if (!(key in state)) continue;
    const raw = state[key];
    if (t.kind === "enum") {
      const wanted = multiValues(raw);
      const current = value === null || value === undefined ? "" : (enumName(t.enum, value) ?? String(value));
      if (wanted.length && !wanted.includes(current)) return false;
      continue;
    }
    if (blank(raw)) continue;
    if (t.kind === "string") {
      if (!String(value ?? "").toLowerCase().includes(String(raw).toLowerCase())) return false;
    } else if (t.kind === "bool") {
      const wanted = typeof raw === "boolean" ? raw : String(raw).toLowerCase() === "true";
      if (value !== wanted) return false;
    } else if (t.kind === "integer" || t.kind === "number") {
      if (Number.isFinite(Number(raw)) && (value === null || value === undefined || Number(value) !== Number(raw))) return false;
    } else if (String(value).toLowerCase() !== String(raw).toLowerCase()) return false;
  }
  return true;
}

/** Every whitespace-separated word of the search text, in some field (case-insensitive). */
function matchesText(item: Json, props: FieldInfo[], text: string): boolean {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = props.filter((p) => mayReadIn(item.constructor, p)).map((p) => String(rowCell(p.type, item[p.name]) ?? "").toLowerCase()).join(" ");
  return words.every((w) => haystack.includes(w));
}

const RECORD_NO_LONGER_EXISTS = "This record no longer exists. Reload the list to see the current records.";

/** What a Navigable listing answers itself, never a method of the record. */
const BUILT_IN = ["view", "edit", "new", "search", "create", "delete", "cancel-new", "cancel-edit", "cancel-view"];

/** The most rows one bulk action reads again — the bound an export has (Java's StoredSelection). */
const MAX_SELECTED_ROWS = 10_000;

export class CrudHandler {
  readonly crudMapper: CrudMapper;

  constructor(readonly handler: SyncHandler) {
    this.crudMapper = new CrudMapper(handler.mapper, handler.logger);
  }

  private get mapper(): Mapper {
    return this.handler.mapper;
  }

  private readonly mayRead: MayRead = (f) => this.mapper.permitted(f);

  /** Whether a sort field — a column, or a PATH into the row (badge.code, what a search backed by
   *  a database sorts by) — goes through or ends in a field the caller may not read (Java's
   *  ListingQueryGuard.namesWhatTheCallerMayNotRead). A segment naming no field ends the walk. */
  private namesWhatTheCallerMayNotRead(rowType: Function, path: string): boolean {
    let current: Function | undefined = rowType;
    for (const segment of path.split(".")) {
      if (!current) return false;
      const f: FieldInfo | undefined = viewFields(current).find((p) => p.name === segment);
      if (!f) return false;
      if (!this.mapper.permitted(f)) return true;
      const type: FieldInfo["type"] = f.type.kind === "list" ? f.type.of : f.type;
      current = type.kind === "class" ? type.cls : undefined;
    }
    return false;
  }

  rowProps(rowType: Function): FieldInfo[] {
    return viewFields(rowType).filter((p) => this.mapper.permitted(p));
  }

  /**
   * A listing row with its @lookup fields' LABELS beside their ids (`<field>-label`): the column
   * reads it (GridColumn.labelPath), so "t-3" is drawn "Platform", and the id stays the row's value.
   * The label is the listing's (`label(field, id)`, a LookupLabelSupplier), as on a form; with none,
   * nothing is added. (Java's DataMapper.withLookupLabels.)
   */
  withLookupLabels(row: Json, item: unknown, props: FieldInfo[], host: unknown): Json {
    const labels = host as { label?: (field: string, id: unknown) => string | null | undefined } | null;
    if (!labels || typeof labels.label !== "function") return row;
    for (const p of props) {
      if (!mayReadIn((item as object | null)?.constructor, p)) continue;
      const value = (item as Json | null)?.[p.name];
      if (!p.has("lookup") || value === null || value === undefined || value === "") continue;
      const label = Array.isArray(value)
        ? value.map((one) => labels.label!(p.name, one)).filter((l) => l !== null && l !== undefined).join(", ")
        : labels.label(p.name, value);
      if (label !== null && label !== undefined) row[p.name + "-label"] = label;
    }
    return row;
  }

  rowDict(item: unknown, props: FieldInfo[]): Json {
    const row: Json = {};
    for (const p of props) {
      if (!mayReadIn((item as object | null)?.constructor, p)) continue;
      const value = (item as Json | null)?.[p.name];
      const child = this.mapper.gridRowType(p);
      if (child) row[p.name] = ((value as unknown[]) ?? []).map((c) => this.rowDict(c, this.rowProps(child)));
      else if (p.type.kind === "class" && value) row[p.name] = this.mapper.formInitialData(p.type.cls, value as object);
      else row[p.name] = mappedValue(p, readable(this.mapper, p.type, value, (v) => rowCell(p.type, v, p.marker("type") === "dateTime")));
    }
    return row;
  }

  guardedState(state: Json, rowType: Function | undefined): Json {
    const out = { ...state };
    if (rowType) {
      const hidden = new Set(viewFields(rowType).filter((p) => !this.mapper.permitted(p)).map((p) => p.name));
      if (Array.isArray(out["sort"]))
        out["sort"] = (out["sort"] as Json[]).filter((s) => !(s && typeof s === "object" && this.namesWhatTheCallerMayNotRead(rowType, String(s["fieldId"] ?? s["field"] ?? ""))));
      if (hidden.size) {
        for (const key of Object.keys(out)) {
          const base = key.endsWith("_from") ? key.slice(0, -5) : key.endsWith("_to") ? key.slice(0, -3) : key;
          if (hidden.has(key) || hidden.has(base)) delete out[key];
        }
      }
    }
    const page = Number(out["page"]);
    if (Number.isFinite(page) && page < 0) out["page"] = 0;
    const size = out["size"] === undefined ? undefined : Number(out["size"]);
    const cap = Number(process.env["MATEU_LISTING_MAX_PAGE_SIZE"] ?? 500) || 500;
    if (size !== undefined && Number.isFinite(size) && (size <= 0 || size > cap)) out["size"] = cap;
    return out;
  }

  pageable(state: Json): Pageable {
    return {
      page: Number(state["page"] ?? 0) || 0,
      size: Number(state["size"] ?? 10) || 10,
      sort: ((state["sort"] as Json[]) ?? [])
        .filter((s) => s && typeof s === "object")
        .map((s) => ({ field: String(s["field"] ?? s["fieldId"] ?? ""), direction: s["direction"] === "descending" ? "descending" : "ascending" })),
    };
  }

  pageRows(items: unknown[], props: FieldInfo[], state: Json, rq: RunActionRq, sort?: Pageable["sort"], summary?: Json, host?: unknown): Increment {
    const byName = new Set(props.map((p) => p.name));
    const sorted = [...items];
    for (const spec of [...(sort ?? this.pageable(state).sort)].reverse()) {
      if (!byName.has(spec.field)) continue;
      const desc = spec.direction === "descending";
      sorted.sort((a, b) => compare((a as Json)[spec.field], (b as Json)[spec.field]) * (desc ? -1 : 1));
    }
    const total = sorted.length;
    const page = Number(state["page"] ?? 0) || 0;
    let size = Number(state["size"] ?? 10) || 10;
    if (size <= 0) size = total || 1;
    const window = sorted.slice(page * size, page * size + size);
    const rows = window.map((item, i) => ({ ...this.withLookupLabels(this.rowDict(item, props), item, props, host), _rowNumber: page * size + i }));
    return increment({
      fragments: [{ targetComponentId: this.handler.target(rq), data: { crud: stripUndefined({ page: { content: rows, pageSize: size, pageNumber: page, totalElements: total }, summary }) }, action: "Replace" }],
    });
  }

  async crudSearch(crud: CrudBase<unknown>, element: Function, rq: RunActionRq): Promise<Increment> {
    const state = this.guardedState(withDeclaredPageSize(rq.componentState ?? {}, crud), element);
    const props = this.rowProps(element);
    const text = typeof state["searchText"] === "string" ? (state["searchText"] as string) : "";
    const group = groupByOf(element, this.mayRead);
    let sort = this.pageable(state).sort;
    if (group && !(sort.length && sort[0]!.field === group)) sort = [{ field: group, direction: "ascending" }, ...sort.filter((s) => s.field !== group)];
    const items = ((await crud.fetch(text)) ?? []).filter((i) => matchesText(i as Json, props, text) && matchesFilters(i as Json, props, state));
    // @summary: the band over the WHOLE filtered set, so it follows the filters (3.0.23)
    return this.pageRows(items, props, state, rq, sort, summaryBandOf(element, items, this.mayRead), crud);
  }

  async listingSearch(view: ListingBase<unknown>, rq: RunActionRq): Promise<Increment> {
    const lt = listingTypes(view.constructor)!;
    const state = this.guardedState(withDeclaredPageSize(rq.componentState ?? {}, view), lt.row);
    const request: SearchRequest = {
      searchText: lt.options.searchable && typeof state["searchText"] === "string" ? (state["searchText"] as string) : "",
      filters: lt.options.filters ? this.assembleFilters(lt.options.filters, state) : null,
      pageable: this.pageable(state),
    };
    const found = await view.search(request);
    const props = this.rowProps(lt.row);
    if (found instanceof ListingData && found.totalElements !== undefined) {
      const rows = found.rows.map((item, i) => ({ ...this.withLookupLabels(this.rowDict(item, props), item, props, view), _rowNumber: request.pageable.page * request.pageable.size + i }));
      const crudData: Json = stripUndefined({
        page: { content: rows, pageSize: found.pageSize ?? request.pageable.size, pageNumber: request.pageable.page, totalElements: found.totalElements },
        // @summary: the listing's own band, else one from the rows it returned (3.0.23)
        summary: bandIsTheCallers(lt.row, this.mayRead) ? (found.summary ?? summaryBandOf(lt.row, found.rows)) : undefined,
      });
      const groups = synthesizedGroups(found.rows, lt.row, this.mayRead);
      if (groups) crudData["groups"] = visibleGroups(view, groups);
      return increment({ fragments: [{ targetComponentId: this.handler.target(rq), data: { crud: crudData }, action: "Replace" }] });
    }
    const items = found instanceof ListingData ? found.rows : (found ?? []);
    const own = found instanceof ListingData && bandIsTheCallers(lt.row, this.mayRead) ? (found.summary as Json | undefined) : undefined;
    const answer = this.pageRows(items, props, state, rq, undefined, own ?? summaryBandOf(lt.row, items, this.mayRead), view);
    const groups = synthesizedGroups(items, lt.row, this.mayRead);
    if (groups) (((answer["fragments"] as Json[])[0]!["data"] as Json)["crud"] as Json)["groups"] = visibleGroups(view, groups);
    return answer;
  }

  /** export-csv / export-excel / export-pdf: the WHOLE filtered result (the search text and filters of the list on
   *  screen, not its page), one column per visible field, written by the format's exporter and sent as a DownloadFile
   *  (Java's ExportActionRunner). */
  private async exportList(list: CrudBase<unknown> | ListingBase<unknown>, cls: Function, rowType: Function, rq: RunActionRq): Promise<Increment> {
    const aid = rq.actionId!;
    const spec = EXPORTS[aid]!;
    const exporter = this.mapper.exporters.for(spec.format);
    if (!exporter) throw new UserFacingException("This application has no exporter for that format.", "Export not available");
    // the button is only drawn when the list offers it: a request naming it anyway is refused
    if (!this.mapper.exporters.optedIn(list, aid)) throw new MateuForbiddenException(`${aid}: ${cls.name} does not offer this export`);
    const state = this.guardedState(rq.componentState ?? {}, rowType);
    const props = this.rowProps(rowType);
    let rows: unknown[];
    let searchText = typeof state["searchText"] === "string" ? (state["searchText"] as string) : "";
    if (list instanceof CrudBase) {
      rows = ((await list.fetch(searchText)) ?? []).filter((i) => matchesText(i as Json, props, searchText) && matchesFilters(i as Json, props, state));
    } else {
      const { options } = listingTypes(cls)!;
      if (!options.searchable) searchText = "";
      const found = await list.search({
        searchText,
        filters: options.filters ? this.assembleFilters(options.filters, state) : null,
        pageable: { page: 0, size: MAX_EXPORTED_ROWS, sort: [] },
      });
      rows = found instanceof ListingData ? found.rows : (found ?? []);
    }
    const file = await exporter.export({
      format: spec.format,
      title: this.mapper.T(classMarker<string>(cls, "title") ?? humanize(cls.name)),
      columns: this.exportColumns(rowType),
      rows: rows.slice(0, MAX_EXPORTED_ROWS),
      searchText,
    });
    if (!file?.content) throw new Error(`${exporter.constructor.name} returned no file for ${spec.format}`);
    const data = { filename: file.filename ?? spec.filename, mimeType: file.mediaType ?? spec.mediaType, base64Content: Buffer.from(file.content).toString("base64") };
    return increment({ commands: [{ targetComponentId: this.handler.target(rq), type: "DownloadFile", data }] });
  }

  /** The columns of an export: the visible fields of the row, the ones the caller may not read left out. */
  private exportColumns(rowType: Function): ExportColumn[] {
    return viewFields(rowType)
      .filter((f) => this.mapper.visible(f) && !f.has("hidden") && !f.has("hiddenInList"))
      .map((f) => {
        const value = (row: unknown): unknown => (mayReadIn((row as object | null)?.constructor, f) ? ((row as Json | null)?.[f.name] ?? null) : null);
        return {
          id: f.name,
          label: this.mapper.T(f.marker<string>("label") ?? humanizeConstant(f.name)),
          value,
          text: (row: unknown) => this.cellText(f.type, value(row), f.marker("type") === "dateTime"),
        };
      });
  }

  private cellText(type: FieldType | undefined, value: unknown, declaredDateTime = false): string {
    if (value === null || value === undefined) return "";
    if (type?.kind === "enum") return enumName(type.enum, value) ?? "";
    // as the grid shows it: a date, unless the field is declared a date and time
    if (value instanceof Date) return type?.kind === "time" ? String(toWire(type, value)) : declaredDateTime ? localDateTime(value) : isoDate(value);
    if (Array.isArray(value)) return `[${value.map((v) => this.cellText(type?.kind === "list" ? type.of : undefined, v)).join(", ")}]`;
    if (typeof value !== "object") return String(value);
    // a text its author wrote is what they want said; else only what the caller may read of it
    if (value.toString !== Object.prototype.toString) return String(value);
    return JSON.stringify(readable(this.mapper, type, value, (v) => toWire(type, v))) ?? "";
  }

  /** An Auditable view's History: the dialog listing its trail, and that dialog's own search
   *  (Java's AuditActionRunner + AuditHistoryListing). */
  async auditAction(cls: Function, rq: RunActionRq): Promise<Increment> {
    this.handler.ensureClassAccess(cls);
    const audited = new (cls as new () => Auditable)();
    const records: (Function | undefined)[] = [crudElementType(cls), listingTypes(cls)?.row];
    // an editable view says of what it is only by what it answers
    if (audited instanceof EditableView) for (const record of [await audited.view(), await audited.editor()]) records.push((record as object | undefined)?.constructor);
    const kept = fieldsKeptFrom([cls, ...records.filter((c) => c !== undefined)], (f) => this.labelsOf(f));
    const listing = new AuditHistory(audited, kept, (text) => this.handler.logger.warn(`${typeName(cls)}: ${text}`));
    if (rq.actionId !== HISTORY_ACTION) return this.listingSearch(listing, rq);
    const mapped = this.crudMapper.mapListing(AuditHistory, rq.consumedRoute ?? rq.route ?? "");
    // the listing itself, without the page frame around it (Java's island holds the listing)
    const page = (mapped["children"] as Json[])[0]!;
    const children = page["children"] as Json[];
    const island = stripUndefined({
      type: "ServerSide",
      id: newId(),
      // the AUDITED view's type: the client sends it back with every action of the dialog, and
      // the listing is rebuilt over the audited view each time
      serverSideType: typeName(cls),
      route: rq.consumedRoute ?? undefined,
      initialData: { [AUDIT_ISLAND_MARKER]: true },
      style: FULL_WIDTH,
      actions: mapped["actions"],
      triggers: mapped["triggers"],
      children: [children[children.length - 1]],
    });
    // Java's Dialog builder: no close button in the header (the dialog closes on Esc)
    const dialog = client(meta("Dialog", { headerTitle: "History", width: "80vw", height: "70vh", resizable: true, closeButtonOnHeader: false, content: island }), { id: newId() });
    return increment({ fragments: [{ targetComponentId: this.handler.target(rq), component: dialog, action: "Add" }] });
  }

  private readonly noted = new Set<Function>();

  /** A listing says only the class of its rows: what the History keeps of the fields of another is the application's. */
  private noteUnknownToTheHistory(cls: Function, record: unknown): void {
    const type = (record as object | null | undefined)?.constructor;
    if (!type || type === listingTypes(cls)?.row || this.noted.has(cls) || !isAuditable(cls)) return;
    const own = viewFields(type).filter((f) => f.has("eyesOnly")).map((f) => f.name);
    if (!own.length) return;
    this.noted.add(cls);
    this.handler.logger.warn(`${typeName(cls)}: its history cannot tell the entries about ${own.join(", ")} of ${typeName(type)}, which the listing does not declare: leave them out in history()`);
  }

  /** What a field of the audited view may be called on a screen. */
  private labelsOf(f: FieldInfo): string[] {
    const own = f.marker<string>("label") ?? humanize(f.name);
    return [own, this.mapper.T(own), ...(this.mapper.translations?.inEveryLanguage(own) ?? [])];
  }

  assembleFilters(filtersType: Function, state: Json): unknown {
    const filters = new (filtersType as new () => object)();
    this.handler.bindState(filters, state, { record: true });
    return filters;
  }

  navigate(route: string, successText: string | undefined, rq: RunActionRq): Increment {
    const t = this.handler.target(rq);
    return increment({
      commands: [
        { targetComponentId: t, type: "MarkAsClean", data: null },
        { targetComponentId: t, type: "NavigateTo", data: route },
      ],
      messages: successText ? [{ variant: "success", position: "middle", title: "", text: successText, duration: 3000 }] : [],
    });
  }

  navigateAfterCreate(route: string, rq: RunActionRq): Increment {
    return {
      ...this.navigate(route, undefined, rq),
      messages: [{ variant: "success", position: "middle", title: "", text: "Saved", duration: 10000, undoLabel: "Add another", undoActionId: "new", undoParameters: {} }],
    };
  }

  private rowId(rq: RunActionRq): string | undefined {
    const raw = rq.parameters?.["id"] ?? rq.componentState?.["id"];
    return raw === undefined || raw === null ? undefined : String(raw);
  }

  private async getOrNew(crud: CrudBase<unknown>, element: Function, id: string | undefined): Promise<object> {
    if (id === undefined) return notStored(new (element as new () => object)());
    const found = (await crud.get(id)) as object | null | undefined;
    if (!found) throw new RecordNotFound(id);
    return drawnRecord(found);
  }

  private renderEntity(crudType: Function, element: Function, entity: object, mode: "new" | "view" | "edit", route: string, rq: RunActionRq, opts: { canEdit?: boolean; saveActionId?: string; cancelLabel?: string } = {}): Increment {
    const form = this.crudMapper.mapEntityForm(crudType, element, entity, mode, route, opts);
    return this.handler.fragmentResponse(this.mapper.T(recordTitle(element, entity)), form, rq);
  }

  /** `draw()`, or the not-found page when it opens a record that does not exist. */
  private async orNotFound(draw: () => Promise<Increment>, baseRoute: string, rq: RunActionRq): Promise<Increment> {
    try {
      return await draw();
    } catch (e) {
      if (!(e instanceof RecordNotFound) || (rq.actionId && rq.actionId !== "__load__")) throw e;
      return this.handler.notFoundPage(e, baseRoute, rq);
    }
  }

  /** `options`: what the server fetches for a field of the record's form, asked with `__restfetch__`. */
  async handleCrud(crudType: Function, element: Function, baseRoute: string, rq: RunActionRq, options?: () => Promise<Increment>): Promise<Increment> {
    const nothing = ofNoParent(this.mapper.uploads, crudType, baseRoute, rq);
    if (nothing) return nothing;
    // a list in a tab moves inside its tab
    if (isEmbeddedList(rq)) return insideIsland(this.mapper.uploads, crudType, baseRoute, rq, (r) => this.orNotFound(() => this.runCrud(crudType, element, baseRoute, r, options), baseRoute, r), [element]);
    const answer = await this.orNotFound(() => this.runCrud(crudType, element, baseRoute, rq, options), baseRoute, rq);
    return this.closingTheConflict(answer, rq);
  }

  private async runCrud(crudType: Function, element: Function, baseRoute: string, rq: RunActionRq, options?: (record: object) => Promise<Increment>): Promise<Increment> {
    this.handler.ensureClassAccess(crudType);
    const crud = new (crudType as new () => CrudBase<unknown>)();
    // a crud inside a record master's tab gets the chain's path parameters (its customerId), and
    // the request state hydrates its own fields (a sub-resource's parent context, its vcnId)
    const chain = scopeValuesFor(crudType);
    Object.assign(crud, chain);
    // what a page fixes for a crud it embeds (a sub-resource's parent context, its vcnId) comes from
    // the page's seal, never from the request (refused before the store is called)
    const fixed = scopeSeals.fixedScope(this.mapper.uploads, crudType, rq);
    if (fixed) scopeSeals.apply(crud, fixed, chain);
    // the fields that are no page's context: the address names them, else the request state
    bindList(crudType, crud, rq.componentState, fixed);
    const [mode, routed] = parseCrudRoute(baseRoute, rq.route);
    let id = routed;
    const aid = rq.actionId ?? "";
    const inDrawer = classMarker<boolean>(crudType, "editInDrawer") === true;
    // sent by the list or by the drawer's form; a routed /new or /:id/edit page of the same crud navigates as ever
    const fromDrawer = inDrawer && (mode === "list" || rq.componentState?.[DRAWER_MARKER] === true);
    // the conflict dialog's Reload, pressed in a drawer
    const reloading = fromDrawer && aid === "cancel-edit" && fromConflictDialog(rq);
    if (fromDrawer && (aid === "save" || aid === SAVE_AND_NEXT || reloading) && id === undefined) {
      // the drawer's save names its record in the form's state: with none it must not become a new record
      id = this.rowId(rq);
      if (id === undefined) throw new UserFacingException(RECORD_NO_LONGER_EXISTS);
    }
    // the row the drawer opens
    const opening = fromDrawer && (aid === "view" || aid === "edit") ? this.rowId(rq) : undefined;
    if (isLookupSearch(aid)) options = async (record) => answerLookup(this.handler, rq, record, [crud]);
    // the record this action opens or writes, wherever the request names it
    const writes = aid === "create" || aid === "save" || aid === SAVE_AND_NEXT;
    const stored = { find: (known: string) => crud.get(known), idOf: (record: object) => crud.idOf(record) };
    await this.handler.ensureRecordReachable(crudType, baseRoute, [id ?? opening], { ...stored, edits: writes || aid === "edit" || opening !== undefined || (aid === "" && mode === "edit") });
    const ofAForm = aid.startsWith(NESTED_ACTION_PREFIX) || options !== undefined;
    if (ofAForm || aid.startsWith("action-on-view-")) await this.handler.ensurePageReachable(crudType, baseRoute, id, mode === "new", ofAForm, rq, stored);
    if (aid === "new" || mode === "new" || (writes && id === undefined)) this.handler.ensureMayCreate(crudType, baseRoute);
    if (options) {
      // what the user cannot change of the record is the stored one's to say, as in any other call its form makes
      const named = id ?? (mode === "new" ? undefined : this.rowId(rq)); // a drawer's form: its address is the list's
      const stored = id !== undefined ? await this.getOrNew(crud, element, id) : named === undefined ? undefined : await crud.get(named);
      if (stored) ofRecord(stored);
      const record = structuredCloneObject((stored as object | null | undefined) ?? newChild(element));
      onScreen(record, !stored);
      const form = stored ? "edit" : "new";
      this.handler.bindState(record, withoutHiddenInputs(element, rq.componentState ?? {}, form), { record: true });
      if (!stored) ofNew(record);
      return withOverride({ crudMode: form }, () => options(record));
    }
    if (aid === "search") return this.crudSearch(crud, element, rq);
    if (EXPORTS[aid]) return this.exportList(crud, crudType, element, rq);
    const display = crud.display();
    const readOnlyCrud = classMarker<boolean>(crudType, "readOnly") === true;
    const mayCreate = !readOnlyCrud && display.create !== "off" && display.create !== "disabled" && crud.canCreate();
    const mayEdit = !readOnlyCrud && crud.canEdit();
    const mayDelete = !readOnlyCrud && display.delete !== "off" && display.delete !== "disabled" && crud.canDelete();
    const persists = writes;
    const refused =
      (aid === "new" && !mayCreate) ||
      (persists && id === undefined && !mayCreate) ||
      (persists && id !== undefined && !mayEdit) ||
      (aid === "update-row" && !mayEdit) ||
      (aid === "delete" && !mayDelete) ||
      (aid === "edit" && !mayEdit) ||
      (aid === SAVE_AND_NEXT && (!fromDrawer || display.saveAndNext !== "on")) ||
      (aid === "" && mode === "new" && !mayCreate) ||
      (aid === "" && mode === "edit" && !mayEdit);
    if (refused) throw new MateuForbiddenException(`Forbidden: ${aid || mode} on ${crudType.name}`);
    // the row editing of a list field of the record's form, as in any other page's: it changes the rows in the form's
    // state and stores nothing, and is only for a list the form lets this caller edit
    if (id === undefined ? mayCreate : mayEdit) {
      const rows = withOverride({ crudMode: id === undefined ? "new" : "edit" }, () => this.handler.runRowAction(element, rq));
      if (rows) return rows;
    }
    // the record the route names: measured as ":id" (observability), whatever it looks like
    if (id !== undefined) observability.recordSegment(id);
    // a BUILT-IN write passed the crud's write gates: a repeated Idempotency-Key may now be answered
    // from memory (a custom action claims it later, when it is about to run)
    // (what it is, for a step-up, is what it really writes: a "create" of a stored record is a save)
    if (persists) aboutToRun(crudType, methodMarkers(crudType, "save"), aid, id === undefined ? "create" : "save");
    else if (aid === "update-row") aboutToRun(crudType, methodMarkers(crudType, "save"), aid, "save");
    else if (aid === "delete") aboutToRun(crudType, methodMarkers(crudType, "delete"), aid);
    if (persists) return this.crudSave(crud, element, id, rq, baseRoute, fromDrawer);
    if (fromDrawer) {
      if (reloading && mayEdit) {
        // the drawer shows the stored record
        const reloaded = await this.drawer(crudType, element, await this.getOrNew(crud, element, id!), "edit", baseRoute, id, rq, crud);
        return { ...reloaded, commands: [...((reloaded.commands ?? []) as Json[]), ...this.commandsFor(rq, UICommand.markAsClean())] };
      }
      if (CANCELS.includes(aid)) return this.closeDrawer(rq);
      if (aid === "new") return this.drawer(crudType, element, notStored(newChild(element)), "new", baseRoute, undefined, rq, crud);
      // there is no view page in between: a row opens the edit drawer (a crud that does not edit shows its view page)
      if (opening !== undefined && mayEdit) return this.drawer(crudType, element, await this.getOrNew(crud, element, opening), "edit", baseRoute, opening, rq, crud);
    }
    if (aid === "delete" && id === undefined) {
      const selected = ((rq.componentState?.["crud_selected_items"] as Json[]) ?? []).filter((i) => i && i["id"] !== undefined).map((i) => String(i["id"]));
      // all of them or none
      await this.handler.ensureRecordReachable(crudType, baseRoute, selected, stored);
      observability.recordIds(selected);
      for (const rowId of selected) await crud.delete(rowId);
      const refreshed = await this.crudSearch(crud, element, rq);
      return { ...refreshed, messages: [{ variant: "success", position: "middle", title: "", text: "Deleted", duration: 3000 }] };
    }
    if (aid === "delete") {
      observability.recordId(id);
      await crud.delete(id!);
      return this.navigate(baseRoute, "Deleted", rq);
    }
    if (aid === "view") {
      const rowId = this.rowId(rq);
      if (rowId !== undefined) return this.navigate(`${baseRoute}/${rowId}`, undefined, rq);
    }
    const base = trimTrailingSlashes(baseRoute);
    if (aid === "new") return this.navigate(`${base}/new`, undefined, rq);
    if (aid === "edit" && id !== undefined) return this.navigate(`${base}/${id}/edit`, undefined, rq);
    if (aid === "cancel-new" || aid === "cancel-view") return this.navigate(baseRoute, undefined, rq);
    if (aid === "cancel-edit") return this.navigate(id === undefined ? baseRoute : `${base}/${id}`, undefined, rq);
    if (aid === "") {
      const canEdit = crud.canEdit() && !readOnlyCrud;
      if (mode === "new") return this.renderEntity(crudType, element, notStored(newChild(element)), "new", `${baseRoute}/new`, rq);
      // edit in place (@recordPage({ editInPlace })): the record's page IS its edit form — Save /
      // Reload, the unsaved-changes guard on, no /edit hop
      if (mode === "view" && canEdit && crud.editInPlace() && !inDrawer)
        return this.renderEntity(crudType, element, await this.getOrNew(crud, element, id), "edit", `${baseRoute}/${id}`, rq, { cancelLabel: crud.reloadLabel() });
      if (mode === "view") return this.renderEntity(crudType, element, await this.getOrNew(crud, element, id), "view", `${baseRoute}/${id}`, rq, { canEdit });
      if (mode === "edit") return this.renderEntity(crudType, element, await this.getOrNew(crud, element, id), "edit", `${baseRoute}/${id}/edit`, rq);
      // an island's listing is a block of the host page: it does not name the window
      const island = (rq.route ?? "").includes(EMBEDDED_MARKER);
      return this.handler.fragmentResponse(this.mapper.T(classMarker<string>(crudType, "title") ?? humanize(crudType.name)), this.crudMapper.mapCrud(crudType, element, baseRoute, crud), rq, undefined, !island);
    }
    if (aid.startsWith(NESTED_ACTION_PREFIX)) {
      const stored = id !== undefined ? await this.getOrNew(crud, element, id) : newChild(element);
      if (id !== undefined) ofRecord(stored);
      const entity = structuredCloneObject(stored);
      onScreen(entity, id === undefined);
      const mode = id === undefined ? "new" : "edit";
      this.handler.bindState(entity, withoutHiddenInputs(element, rq.componentState ?? {}, mode), { record: true });
      return withOverride({ crudMode: mode }, () => this.handler.runNestedAction(element, entity, rq));
    }
    if (aid.startsWith("action-on-row-")) return this.actionOnRows(crud, crudType, element, rq, aid.slice("action-on-row-".length), () => this.crudSearch(crud, element, rq));
    if (aid.startsWith("action-on-view-")) return this.actionOnView(crud, crudType, element, id, rq, aid.slice("action-on-view-".length));
    throw new MateuForbiddenException(`no such action '${aid}' on ${crudType.name}`);
  }

  /** `rq` with its selection read again from the crud (Java's StoredSelection). The browser posts
   *  the selected rows whole (`crud_selected_items`); the `enabledWhen` re-check over `selection`
   *  and the rows handed to the method both read them, so a row with a real id and values of the
   *  caller's choosing satisfied the rule and reached the method as the record. Each row is read
   *  again with `get(id)` and the stored one takes its place, as the caller may read it (the shape
   *  a listing sends). A row the crud does not have is not selected, a row named twice counts once,
   *  more than MAX_SELECTED_ROWS are refused before the crud is asked, and a failure of `get`
   *  stops the action.
   *
   *  The limit: a view with no `get` (a plain Listing) has no store to ask and keeps the posted
   *  rows; its action must use only their ids and load what it acts on. */
  private async withStoredSelection(view: object, element: Function, rq: RunActionRq): Promise<RunActionRq> {
    const get = (view as { get?: (id: string) => unknown }).get;
    if (typeof get !== "function") return rq;
    const reread = async (state: unknown): Promise<Json | undefined> => {
      const posted = (state as Json | null | undefined)?.["crud_selected_items"];
      if (!Array.isArray(posted) || !posted.length) return undefined;
      const byId = new Map<string, Json>();
      for (const row of posted as Json[]) {
        const id = row && typeof row === "object" ? row["id"] : undefined;
        if (id !== undefined && id !== null && !byId.has(String(id))) byId.set(String(id), row);
      }
      if (byId.size > MAX_SELECTED_ROWS) throw new UserFacingException(`Too many rows selected: at most ${MAX_SELECTED_ROWS} at a time.`);
      const props = this.rowProps(element);
      const stored: Json[] = [];
      for (const [id, row] of byId) {
        const found = await get.call(view, id);
        if (found === null || found === undefined) continue;
        const wire = this.rowDict(found, props);
        // what the client keeps beside the row's own values (its position, its marks)
        for (const [key, value] of Object.entries(row)) if (key.startsWith("_") && !(key in wire)) wire[key] = value;
        stored.push(wire);
      }
      return { ...(state as Json), crud_selected_items: stored };
    };
    const state = await reread(rq.componentState);
    const initiator = await reread((rq.parameters as Json | undefined)?.["initiatorState"]);
    if (!state && !initiator) return rq;
    return {
      ...rq,
      ...(state ? { componentState: state } : {}),
      ...(initiator ? { parameters: { ...(rq.parameters as Json), initiatorState: initiator } } : {}),
    };
  }

  private selectedRows(element: Function, rq: RunActionRq): object[] {
    const raw = (rq.componentState?.["crud_selected_items"] as Json[]) ?? [];
    return raw
      .filter((r) => r && typeof r === "object")
      .map((r) => {
        const row = new (element as new () => object)();
        this.handler.bindState(row, r, { record: true });
        return row;
      });
  }

  /** A listing's save or create sent by the drawer: checked here too, then the drawer closes and the list searches
   *  again; refused or failed, the drawer stays with why. */
  private async saveInDrawer(cls: Function, form: object, mode: "new" | "edit", baseRoute: string, id: string | undefined, rq: RunActionRq, write: () => unknown): Promise<Increment> {
    const element = form.constructor as Function;
    const wrong = this.refusedInput(element, form, mode);
    if (wrong) return this.drawer(cls, element, form, mode, baseRoute, id, rq, undefined, { message: wrong.text, errors: wrong.errors });
    const writes = mode === "new" ? "create" : "save";
    aboutToRun(cls, methodMarkers(cls, writes), writes);
    try {
      await write();
    } catch (e) {
      if (e instanceof MateuForbiddenException) throw e;
      return this.drawer(cls, element, form, mode, baseRoute, id, rq, undefined, { message: this.failureText(e, rq) });
    }
    return increment({
      messages: [{ variant: "success", position: "middle", title: "", text: "Saved", duration: 3000 }],
      commands: this.commandsFor(rq, UICommand.markAsClean(), UICommand.closeModal(SAVED_IN_DRAWER_EVENT)),
    });
  }

  /** A list's own button, run over its selected rows. A method that answers nothing, or only messages, changed the
   *  rows all the same: the list is searched again and the messages ride along (as in the other backends). */
  private async actionOnRows(view: object, cls: Function, element: Function, rq: RunActionRq, name: string, search: () => Promise<Increment>): Promise<Increment> {
    const grouped = methodsWith(cls, "groupAction").find((x) => camelCase(x.name) === name);
    const m = grouped ?? methodsWith(cls, "listToolbarButton").find((x) => camelCase(x.name) === name);
    if (!m) throw new MateuForbiddenException(`no such action 'action-on-row-${name}' on ${cls.name}`);
    this.handler.ensureMayInvoke(m.markers, `action-on-row-${name}`);
    // the selection is the STORED rows it names, for the rule's re-check and for the method alike
    const posted = rq;
    rq = await this.withStoredSelection(view, element, rq);
    ensureEnabled(view, m.markers, `action-on-row-${name}`, rq, undefined, posted === rq ? undefined : posted);
    const rq2 = { ...this.handler.actionRequest(rq), selectedRows: this.selectedRows(element, rq) };
    const group = String(rq2.parameters["_groupValue"]);
    if (grouped && (view as Partial<GroupActionVisibility>).groupActionVisible?.(grouped.name, group) === false)
      throw new MateuForbiddenException(`'${name}' is not offered on the group '${group}'`);
    aboutToRun(cls, m.markers, rq.actionId ?? name, name);
    const result = await m.fn.call(view, rq2);
    if (result === undefined || result === null) return search();
    const told = await this.handler.mapResult(result, rq);
    const messagesOnly = result instanceof Message || (Array.isArray(result) && result.length > 0 && result.every((r) => r instanceof Message));
    return messagesOnly ? { ...(await search()), messages: told.messages } : told;
  }

  private async actionOnView(crud: CrudBase<unknown>, cls: Function, element: Function, id: string | undefined, rq: RunActionRq, name: string): Promise<Increment> {
    const m = methodsWith(cls, "viewToolbarButton").find((x) => camelCase(x.name) === name);
    if (!m) throw new MateuForbiddenException(`no such action 'action-on-view-${name}' on ${cls.name}`);
    this.handler.ensureMayInvoke(m.markers, `action-on-view-${name}`);
    // (a record named by the state alone is read only for a condition to check)
    const recordId = id ?? (lookOf(m.markers)?.enabledWhen ? ((rq.componentState?.["id"] as string | undefined) ?? undefined) : undefined);
    const stored = recordId === undefined ? undefined : ((await crud.get(String(recordId))) as object | null | undefined);
    // whether the button is enabled is the stored record's to say; the record page edits nothing unless the
    // crud edits in place
    if (recordId !== undefined) ofRecord(stored, !(crud.canEdit() && !classMarker<boolean>(cls, "readOnly") && crud.editInPlace()));
    ensureEnabled(crud, m.markers, `action-on-view-${name}`, rq);
    aboutToRun(cls, m.markers, `action-on-view-${name}`, name);
    // the record as the page shows it — on a detached copy: an in-memory get() may hand out the
    // stored instance, and an action persists nothing by itself
    const entity = structuredCloneObject(id !== undefined && stored ? fromServer(stored) : fromServer(new (element as new () => object)()));
    this.handler.bindState(entity, rq.componentState ?? {}, { record: true });
    onScreen(entity);
    const result = await m.fn.call(crud, entity, this.handler.actionRequest(rq));
    return this.handler.mapResult(result, rq);
  }

  private async crudSave(crud: CrudBase<unknown>, element: Function, id: string | undefined, rq: RunActionRq, baseRoute: string, fromDrawer = false): Promise<Increment> {
    const stored = id !== undefined ? ((await crud.get(id)) as object | null | undefined) : undefined;
    // a save at a route naming a record that is not stored edits nothing: refused, never inserted —
    // a crud whose canCreate() is false created records this way (Java's
    // FilteredAutoCrud.toEditedEntity, .NET's CrudSave: the same text)
    if (id !== undefined && !stored) throw new UserFacingException(RECORD_NO_LONGER_EXISTS);
    // the edit binds onto a DETACHED copy: an in-memory get() hands out the stored instance itself,
    // and a refused save (a missing field, a broken constraint) must persist NOTHING (.NET's CopyOf)
    const entity = stored ? structuredCloneObject(stored) : newChild(element);
    const mode = id === undefined ? "new" : "edit";
    const state = { ...withoutHiddenInputs(element, rq.componentState ?? {}, mode) };
    // optimistic locking: what the browser posts as the @version only says whether the user saw the latest. The
    // record is saved from the STORED one, and the crud moves it forward
    const version = viewFields(element).find((f) => f.has("version"))?.name;
    const was = version && stored ? (stored as Json)[version] : undefined;
    if (version) {
      const posted = state[version];
      delete state[version];
      const forced = String(rq.parameters?.["_forceOverwrite"]) === "true";
      if (was !== undefined && was !== null && posted !== undefined && posted !== null && !forced && isPostedStale(was, posted)) return this.conflictDialog(rq);
    }
    await withOverride({ crudMode: mode }, async () => this.handler.bindState(entity, state, { record: true, saves: mode === "new" ? "new" : "edit" }));
    if (id !== undefined) (entity as Json)["id"] = id;
    else {
      const chosen = crud.idOf(entity);
      if (chosen && chosen.trim() && (await crud.get(chosen))) {
        await this.handler.ensureRecordReachable(crud.constructor, baseRoute, [chosen], { find: (known) => crud.get(known), idOf: (record) => crud.idOf(record) });
        if (!crud.canEdit()) throw new MateuForbiddenException("Forbidden");
        throw new UserFacingException("A record with that id already exists. Open it to change it, or give this one another id.");
      }
    }
    const crudType = crud.constructor;
    const display = crud.display();
    const banner = fromDrawer && display.errorBanner !== "off";
    // drawn again, the form still says the version it was opened with
    const opened = version ? (rq.componentState?.[version] ?? was) : undefined;
    const refused = (text: string, errors?: Json) => {
      if (version) (entity as Json)[version] = opened;
      return banner ? this.drawer(crudType, element, entity, mode, baseRoute, id, rq, crud, { message: text, errors }) : this.handler.error(text);
    };
    const wrong = this.refusedInput(element, entity, mode);
    if (wrong) return refused(wrong.text, wrong.errors);
    this.handler.underParent(crudType, entity, rq, id !== undefined);
    if (version && typeof was === "number") (entity as Json)[version] = was + 1;
    try {
      await crud.save(entity);
    } catch (e) {
      // a failed save keeps the drawer open and says why in it; a refusal stays a refusal
      if (!banner || e instanceof MateuForbiddenException) throw e;
      return refused(this.failureText(e, rq));
    }
    observability.recordId(id ?? crud.idOf(entity));
    if (fromDrawer) {
      const saved: Json = { variant: "success", position: "middle", title: "", text: "Saved", duration: 3000 };
      const next = rq.actionId === SAVE_AND_NEXT && id !== undefined ? await this.nextDrawer(crud, element, id, rq, baseRoute) : undefined;
      if (next) return { ...next, messages: [saved], commands: this.commandsFor(rq, UICommand.markAsClean(), UICommand.dispatchEvent(SAVED_IN_DRAWER_EVENT)) };
      return increment({ messages: [saved], commands: this.commandsFor(rq, UICommand.markAsClean(), UICommand.closeModal(SAVED_IN_DRAWER_EVENT)) });
    }
    if (id === undefined && display.create !== "off" && display.create !== "disabled") return this.navigateAfterCreate(baseRoute, rq);
    return this.navigate(baseRoute, "Saved", rq);
  }

  /** What the server refuses of a form's input: the text to show, and the fields it is about. */
  private refusedInput(element: Function, entity: object, mode: "new" | "edit"): { text: string; errors: Json } | undefined {
    return withOverride({ crudMode: mode }, () => {
      const fields = viewFields(element).filter((f) => !hiddenInMode(f, mode) && editable(this.mapper, element, f));
      const label = (f: FieldInfo) => f.marker<string>("label") ?? humanize(f.name);
      const missing = fields.filter((f) => {
        const v = (entity as Json)[f.name];
        return f.has("required") && (v === null || v === undefined || (typeof v === "string" && v.trim() === ""));
      });
      const errors: Json = Object.fromEntries(missing.map((f) => [f.name, ["Please fill: " + label(f)]]));
      if (missing.length) return { text: "Please fill: " + missing.map(label).join(", "), errors };
      const found = violations(entity, element, fields).filter(([, msg]) => msg !== "Cannot be empty");
      for (const [l, msg] of found) {
        const f = fields.find((x) => label(x) === l);
        if (f) errors[f.name] = [msg];
      }
      // the rows of the grids edited in place are this form's input too
      const broken = found.map(([l, msg]) => `${l}: ${msg}`).concat(fields.flatMap((f) => rowViolations(this.mapper, f, (entity as Json)[f.name])));
      return broken.length ? { text: broken.join("; "), errors } : undefined;
    });
  }

  /** What the user reads of a save that failed, through the error boundary (which logs what is a bug). */
  private failureText(e: unknown, rq: RunActionRq): string {
    const said = describe(e, rq.actionId, undefined, currentRequest().correlationId ?? undefined, this.handler.logger)["text"] as string | undefined;
    return said || "The record could not be saved";
  }

  private commandsFor(rq: RunActionRq, ...commands: UICommand[]): Json[] {
    return commands.map((c) => c.toWire(this.handler.target(rq)) as Json);
  }

  private closeDrawer(rq: RunActionRq): Increment {
    return increment({ commands: this.commandsFor(rq, UICommand.closeModal(), UICommand.markAsClean()) });
  }

  private async nextDrawer(crud: CrudBase<unknown>, element: Function, id: string, rq: RunActionRq, baseRoute: string): Promise<Increment | undefined> {
    const next = await crud.nextIdAfter(id);
    if (next === undefined || next === null) return undefined;
    try {
      await this.handler.ensureRecordReachable(crud.constructor, baseRoute, [next], { find: (known) => crud.get(known), idOf: (record) => crud.idOf(record), edits: true });
    } catch (e) {
      if (e instanceof MateuForbiddenException) return undefined; // not this caller's: closed, as after the last one
      throw e;
    }
    return this.drawer(crud.constructor, element, await this.getOrNew(crud, element, next), "edit", baseRoute, next, rq, crud);
  }

  /** The create/edit form in the drawer over the list; re-sent with the same id, the open drawer is redrawn. */
  private drawer(
    cls: Function, element: Function, entity: object, mode: "new" | "view" | "edit", baseRoute: string, id: string | undefined, rq: RunActionRq,
    crud?: CrudBase<unknown>, failed?: { message: string; errors?: Json },
  ): Increment {
    const base = trimTrailingSlashes(baseRoute);
    const next = crud && mode === "edit" ? crud.display().saveAndNext : undefined;
    let form = this.crudMapper.mapEntityForm(cls, element, entity, mode, mode === "new" ? `${base}/new` : `${base}/${id}/edit`, {
      saveActionId: mode === "new" ? "create" : "save",
      drawer: { saveAndNext: next && next !== "off" ? { label: crud!.saveAndNextLabel(), disabled: next === "disabled" } : undefined },
    });
    form = sealed(this.mapper.uploads, cls, form, this.handler.addressOf(rq), rq.route) as Json;
    const notice = failed ? [this.mapper.mapComponent(new Notice({ id: "crud-drawer-error", text: failed.message, theme: "danger", fullWidth: true }))] : [];
    form = { ...form, id: DRAWER_FORM_ID, initialData: { ...flattenState({ ...(form["initialData"] as Json) }), [DRAWER_MARKER]: true }, children: [...notice, ...(form["children"] as unknown[])] };
    const drawer = client(meta("Drawer", { headerTitle: this.mapper.T(mode === "new" ? "New" : "Edit"), width: crud?.editDrawerWidth() ?? "36rem", modeless: classMarker<boolean>(cls, "splitCrud"), content: form }), { id: DRAWER_ID });
    const t = this.handler.target(rq);
    const fragments: Json[] = [stripUndefined({ targetComponentId: t, component: drawer, data: this.handler.lookupLabels(element, entity), action: "Add" }) as Json];
    if (failed?.errors && Object.keys(failed.errors).length) fragments.push({ targetComponentId: DRAWER_FORM_ID, data: { errors: failed.errors, _valid: false }, action: "Replace" });
    // nothing takes focus: tell a screen reader too
    const commands = failed ? this.commandsFor(rq, new UICommand("Announce", { text: failed.message, assertive: true })) : [];
    return increment({ fragments, commands });
  }

  async handleListing(cls: Function, baseRoute: string, rq: RunActionRq): Promise<Increment> {
    const answer = await this.listingAnswer(cls, baseRoute, rq);
    return this.closingTheConflict(answer, rq);
  }

  /** A conflict-dialog button: whatever it answers, the dialog it was pressed in closes. */
  private closingTheConflict(answer: Increment, rq: RunActionRq): Increment {
    return fromConflictDialog(rq) ? { ...answer, commands: [...this.commandsFor(rq, UICommand.closeModal()), ...((answer.commands ?? []) as Json[])] } : answer;
  }

  private async listingAnswer(cls: Function, baseRoute: string, rq: RunActionRq): Promise<Increment> {
    const nothing = ofNoParent(this.mapper.uploads, cls, baseRoute, rq);
    if (nothing) return nothing;
    if (isEmbeddedList(rq)) {
      const { row, options } = listingTypes(cls)!;
      return insideIsland(this.mapper.uploads, cls, baseRoute, rq, (r) => this.orNotFound(() => this.runListing(cls, baseRoute, r), baseRoute, r), [row, options.filters]);
    }
    return this.orNotFound(() => this.runListing(cls, baseRoute, rq), baseRoute, rq);
  }

  /** Reload (discard my changes) or Overwrite (mine win): Java's OptimisticLock.conflictDialog. */
  private conflictDialog(rq: RunActionRq, overwrite = rq.actionId ?? "save"): Promise<Increment> {
    const T = (text: string) => this.mapper.T(text);
    const reload = { [FROM_CONFLICT_DIALOG]: true };
    return this.handler.mapResult(
      new Dialog({
        headerTitle: T("Modified by another user"),
        width: "30rem",
        content: new VerticalLayout({
          content: [
            new Text({ text: T("This record changed while you were editing it. Reload to see the changes (losing yours) or overwrite them with your version.") }),
            new HorizontalLayout({
              style: "justify-content: flex-end; gap: 0.5rem;",
              content: [
                new Button({ label: T("Reload"), actionId: "cancel-edit", parameters: reload }),
                new Button({ label: T("Overwrite"), actionId: overwrite, buttonStyle: "primary", parameters: { ...reload, _forceOverwrite: true } }),
              ],
            }),
          ],
        }),
      }),
      rq,
    );
  }

  /** Said once per editor: a @version its own save does not move forward guards nothing. */
  private async warnOfAVersionThatStays(cls: Function, editor: Function, field: string, was: unknown, edit: () => unknown): Promise<void> {
    if (versionsLookedAt.has(editor)) return;
    versionsLookedAt.add(editor);
    try {
      const after = (await edit()) as Json | null;
      if (after && sameValue(after[field], was))
        this.handler.logger.warn(
          `${typeName(cls)} saved a ${editor.name} and its @version '${field}' is still ${String(was)}: move it forward in save(), or two people editing the same record overwrite each other`,
        );
    } catch {
      // only a warning
    }
  }

  private recordPage(cls: Function, detail: object, baseRoute: string, id: string, rq: RunActionRq): Increment {
    // view() answered the page for it itself
    if (detail instanceof Component && detail.wireType === "NotFound")
      return this.handler.fragmentResponse(String((detail as unknown as Json)["title"] ?? ""), this.mapper.mapComponent(detail) as unknown as Json, rq);
    const dt = detail.constructor as Function;
    const form = this.crudMapper.mapEntityForm(cls, dt, detail, "view", `${baseRoute}/${id}`, { canEdit: capabilities(cls).editable, recordActions: true });
    return this.handler.fragmentResponse(this.mapper.T(recordTitle(dt, detail)), form, rq);
  }

  /** A `@toolbar` (`action-on-view-x`) or `@button` (`x`) of the record on its page, run on the record
   *  `view` answers (never on what the request carries). Undefined: not one of the record's. */
  private async recordAction(view: Record<string, (...a: unknown[]) => unknown>, cls: Function, baseRoute: string, id: string, rq: RunActionRq): Promise<Increment | undefined> {
    const aid = rq.actionId!;
    const onRow = aid.startsWith("action-on-row-");
    const onToolbar = aid.startsWith("action-on-view-");
    const name = onRow ? aid.slice("action-on-row-".length) : onToolbar ? aid.slice("action-on-view-".length) : aid;
    let detail = drawnRecord(await view["view"]!(id)) as object | null;
    if (!detail) throw new RecordNotFound(id);
    const plainButton = (x: { name: string; markers: Record<string, unknown> }) =>
      camelCase(x.name) === name && x.markers["toolbar"] === undefined && !(x.markers["button"] as { forGrid?: string }).forGrid;
    const type = detail.constructor as Function;
    const named = (advertised: () => Set<string>) => {
      const fn = this.handler.resolveAction(type, name, advertised);
      return fn ? { name: fn.name, markers: methodMarkers(type, fn.name) ?? {}, fn } : undefined;
    };
    let found: { name: string; markers: Record<string, unknown>; fn: (...a: unknown[]) => unknown } | undefined;
    // whether it is one of the page's own buttons, whose answer shows the record again
    let button = false;
    if (onRow) {
      // a row button of a list the record holds, as the server builds it
      if (!rowLists(type).length) return undefined;
      const drawn = detail;
      found = named(() => (offeringList(drawn, name) ? new Set([name]) : new Set()));
    } else {
      found = onToolbar
        ? (methodsWith(type, "toolbar").find((x) => camelCase(x.name) === name) ??
          // a @button of a record with no edit form is pressed on this page
          (capabilities(cls).editable ? undefined : methodsWith(type, "button").find(plainButton)))
        : methodsWith(type, "button").find(plainButton);
      const supplied = (detail as { toolbar?: () => Component[] }).toolbar;
      if (!found && onToolbar && typeof supplied === "function" && supplied.call(detail).some((c) => this.mapper.formButton(c)["actionId"] === name)) found = named(() => new Set([name]));
      button = !!found;
      // a row selected in one of its lists, a button of its components (only what is drawn names it: a
      // method nothing on the page offers is not run)
      if (!found && !onToolbar) {
        const drawn = this.handler.advertisedIds(type, detail);
        if (drawn.has(name)) found = named(() => drawn);
      }
    }
    if (!found) {
      if (onToolbar) throw new MateuForbiddenException(`no such action '${aid.slice(0, 120)}' on ${cls.name}`);
      return undefined;
    }
    if ((detail as { isHidden?: (n: string) => boolean }).isHidden?.(found.name)) throw new MateuForbiddenException(`action '${aid}' denied`);
    this.handler.ensureMayInvoke(found.markers, aid);
    ensureEnabled(detail, found.markers, aid, rq);
    aboutToRun(type, found.markers, aid, found.name);
    let args: unknown[] = [this.handler.actionRequest(rq)];
    if (onRow) {
      const row = new ((offeringList(detail, name) ?? rowLists(type)[0]!.rowType) as new () => object)();
      const clicked = rq.parameters?.["_clickedRow"];
      if (clicked && typeof clicked === "object") this.handler.bindState(row, clicked as Json, { record: true });
      args = [row, ...args];
    }
    const result = searchingTheListing(await found.fn.call(detail, ...args));
    const items = Array.isArray(result) ? result : [result];
    const messages = items.filter((r) => r instanceof Message);
    // the record answered again (a fresh one of its class) is shown as this one is
    const shown = items.find((r) => !!r && (r as object).constructor === type) as object | undefined;
    if (items.some((r) => r !== undefined && r !== null && r !== shown && !(r instanceof Message))) return this.handler.mapResult(result, rq);
    if (shown) detail = shown;
    // a button of its content that only says something leaves the page as it is
    else if (result !== undefined && !onRow && !button && !onToolbar) return this.handler.mapResult(result, rq);
    // it only has something to say: the record is shown again, reloaded
    else if (result !== undefined) detail = drawnRecord(await view["view"]!(id)) as object;
    const page = this.recordPage(cls, detail!, baseRoute, id, rq);
    if (!messages.length) return page;
    const told = await this.handler.mapResult(messages, rq);
    return { ...page, messages: [...((page.messages ?? []) as Json[]), ...((told.messages ?? []) as Json[])] };
  }

  /** An action of the listing itself: `nothing` is what is answered when it answers nothing. */
  private ownAction(cls: Function, view: object, rq: RunActionRq, nothing: () => Promise<Increment>): Promise<Increment> {
    return this.handler.runAction(cls, view, rq, {}, async (result) => {
      if (result === undefined || result === null) return nothing();
      const searching = searchingTheListing(result);
      return searching === result ? undefined : this.handler.mapResult(searching, rq);
    });
  }

  private async runListing(cls: Function, baseRoute: string, rq: RunActionRq): Promise<Increment> {
    this.handler.ensureClassAccess(cls);
    const view = new (cls as new () => ListingBase<unknown> & Record<string, (...a: unknown[]) => unknown>)();
    // what the page it is embedded in fixes (its booking): whose rows it lists
    // from the page's seal, never from the request (refused before the listing is searched)
    const fixed = scopeSeals.fixedScope(this.mapper.uploads, cls, rq);
    if (fixed) scopeSeals.apply(view, fixed);
    bindList(cls, view, isEmbeddedList(rq) ? rq.componentState : undefined, fixed);
    const lt = listingTypes(cls)!;
    const caps = capabilities(cls);
    const aid = rq.actionId ?? "";
    if (aid === "search") return this.listingSearch(view, rq);
    if (EXPORTS[aid]) return this.exportList(view, cls, lt.row, rq);
    const bridgedList = caps.navigable || caps.editable || caps.creatable || caps.deletable;
    // a @toolbar method, or a method a supplied button names, as a listing with capabilities sends it
    const ownToolbar = (name: string) =>
      bridgedList && ![...methodsWith(cls, "listToolbarButton"), ...methodsWith(cls, "groupAction")].some((x) => camelCase(x.name) === name) &&
      (methodsWith(cls, "toolbar").some((x) => camelCase(x.name) === name) ||
        !!(view as { toolbar?: () => Component[] }).toolbar?.().some((c) => this.mapper.formButton(c)["actionId"] === name));
    if (aid.startsWith("action-on-row-")) {
      const name = aid.slice("action-on-row-".length);
      // a row button of a list the record holds, pressed on its page
      const [on, record] = parseCrudRoute(baseRoute, rq.route);
      if (caps.navigable && on === "view" && record !== undefined) {
        const answer = await this.recordAction(view, cls, baseRoute, record, rq);
        if (answer) return answer;
      }
      if (ownToolbar(name)) return this.ownAction(cls, view, { ...rq, actionId: name }, () => this.listingSearch(view, rq));
      return this.actionOnRows(view, cls, lt.row, rq, name, () => this.listingSearch(view, rq));
    }
    const bulk = methodsWith(cls, "listToolbarButton").find((m) => camelCase(m.name) === aid);
    if (bulk) return this.actionOnRows(view, cls, lt.row, rq, aid, () => this.listingSearch(view, rq));
    const base = trimTrailingSlashes(baseRoute);
    const [mode, id] = parseCrudRoute(baseRoute, rq.route);
    const split = classMarker<boolean>(cls, "splitCrud") === true;
    const fromDrawer = listingDrawer(cls) && (mode === "list" || rq.componentState?.[DRAWER_MARKER] === true);
    const opening = fromDrawer && (aid === "view" || aid === "edit") ? this.rowId(rq) : undefined;
    const find = caps.navigable ? view["view"] : caps.editable ? view["edit"] : undefined;
    const stored = { find: (known: string) => find?.call(view, known) };
    await this.handler.ensureRecordReachable(cls, baseRoute, [id ?? (caps.editable && (aid === "save" || isLookupSearch(aid)) ? this.rowId(rq) : opening)], {
      ...stored, edits: aid === "save" || aid === "edit" || opening !== undefined || (aid === "" && mode === "edit"),
    });
    if (caps.creatable && (aid === "new" || aid === "create" || mode === "new")) this.handler.ensureMayCreate(cls, baseRoute);
    if (isLookupSearch(aid)) {
      const named = id ?? this.rowId(rq); // a drawer's form: its address is the list's
      const form = (mode === "new" ? caps.creatable && notStored((await view["creationForm"]!()) as object) : caps.editable && named !== undefined && fromServer(await view["edit"]!(named))) as object | null | false;
      if (!form) throw new MateuForbiddenException(`no such action '${aid.slice(0, 120)}' on ${cls.name}`);
      const crudMode = mode === "new" ? "new" : "edit";
      const shown = structuredCloneObject(form); // what is typed is not saved yet
      return withOverride({ crudMode }, async () => {
        this.handler.bindState(shown, withoutHiddenInputs(form.constructor as Function, rq.componentState ?? {}, crudMode), { record: true });
        return answerLookup(this.handler, rq, shown, [view]);
      });
    }
    if (caps.navigable && mode === "view" && id !== undefined && aid && !BUILT_IN.includes(aid)) {
      const answer = await this.recordAction(view, cls, baseRoute, id, rq);
      if (answer) return answer;
    }
    if (split && caps.navigable && aid === "view" && opening !== undefined) {
      const detail = drawnRecord(await view["view"]!(opening)) as object | null;
      if (!detail) throw new RecordNotFound(opening);
      return this.drawer(cls, detail.constructor as Function, detail, "view", baseRoute, opening, rq);
    }
    if (caps.navigable && aid === "view") {
      const rowId = this.rowId(rq);
      if (rowId !== undefined) return this.navigate(`${baseRoute}/${rowId}`, undefined, rq);
    }
    if (fromDrawer) {
      // the conflict dialog's Reload: the drawer shows the stored record, as a crud's does
      if (aid === "cancel-edit" && caps.editable && fromConflictDialog(rq)) {
        const reloadId = id ?? this.rowId(rq);
        if (reloadId !== undefined) {
          const editor = drawnRecord(await view["edit"]!(reloadId)) as object | null;
          if (!editor) throw new UserFacingException(RECORD_NO_LONGER_EXISTS);
          const reloaded = await this.drawer(cls, editor.constructor as Function, editor, "edit", baseRoute, reloadId, rq);
          return { ...reloaded, commands: [...((reloaded.commands ?? []) as Json[]), ...this.commandsFor(rq, UICommand.markAsClean())] };
        }
      }
      if (CANCELS.includes(aid)) return this.closeDrawer(rq);
      // from the record beside the list, Edit opens its form in the same drawer
      if (split && aid === "edit" && id !== undefined) {
        const editor = drawnRecord(await view["edit"]!(id)) as object | null;
        if (!editor) throw new UserFacingException(RECORD_NO_LONGER_EXISTS);
        return this.drawer(cls, editor.constructor as Function, editor, "edit", baseRoute, id, rq);
      }
      if (aid === "new" && caps.creatable) {
        const form = notStored((await view["creationForm"]!()) as object);
        return this.drawer(cls, form.constructor as Function, form, "new", baseRoute, undefined, rq);
      }
      if (opening !== undefined && caps.editable) {
        const editor = drawnRecord(await view["edit"]!(opening)) as object | null;
        if (!editor) throw new UserFacingException(RECORD_NO_LONGER_EXISTS);
        return this.drawer(cls, editor.constructor as Function, editor, "edit", baseRoute, opening, rq);
      }
    }
    if (aid === "new" && caps.creatable) return this.navigate(`${base}/new`, undefined, rq);
    if (aid === "edit" && caps.editable && id !== undefined) return this.navigate(`${base}/${id}/edit`, undefined, rq);
    if (aid === "cancel-new" || aid === "cancel-view") return this.navigate(baseRoute, undefined, rq);
    if (aid === "cancel-edit") return this.navigate(caps.navigable && id !== undefined ? `${base}/${id}` : baseRoute, undefined, rq);
    if (caps.editable && aid === "save") {
      const rowId = id ?? this.rowId(rq);
      const editor = rowId !== undefined ? (fromServer(await view["edit"]!(rowId)) as object | null) : null;
      if (!editor) throw new UserFacingException(RECORD_NO_LONGER_EXISTS);
      const state = { ...(rq.componentState ?? {}) };
      delete state["id"];
      // somebody saved it since the form was opened: the conflict dialog. The posted version answers only that:
      // the app is handed the STORED one, and moves it itself
      const version = viewFields(editor.constructor as Function).find((f) => f.has("version"));
      const was = version && (editor as Json)[version.name];
      if (version) {
        const opened = state[version.name];
        delete state[version.name];
        const forced = String(rq.parameters?.["_forceOverwrite"]) === "true";
        if (was !== undefined && was !== null && opened !== undefined && opened !== null && !forced && isPostedStale(was, opened)) return this.conflictDialog(rq);
      }
      await withOverride({ crudMode: "edit" }, async () => this.handler.bindState(editor, withoutHiddenInputs(editor.constructor as Function, state, "edit"), { record: true, saves: "edit" }));
      const save = async () => {
        const saved = await view["save"]!(editor);
        if (version) await this.warnOfAVersionThatStays(cls, editor.constructor as Function, version.name, was, () => view["edit"]!(rowId!));
        return saved;
      };
      if (fromDrawer) return this.saveInDrawer(cls, editor, "edit", baseRoute, rowId, rq, save);
      aboutToRun(cls, methodMarkers(cls, "save"), aid); // the capability is declared: the write may replay
      const savedId = await save();
      return this.navigate(savedId !== undefined && savedId !== null ? `${baseRoute}/${savedId}` : baseRoute, "Saved", rq);
    }
    if (caps.creatable && aid === "create") {
      const form = fromServer(await view["creationForm"]!()) as object;
      await withOverride({ crudMode: "new" }, async () => this.handler.bindState(form, withoutHiddenInputs(form.constructor as Function, rq.componentState ?? {}, "new"), { record: true, saves: "new" }));
      const chosen = (form as Json)["id"];
      if (chosen !== undefined && chosen !== null) await this.handler.ensureRecordReachable(cls, baseRoute, [String(chosen)], { ...stored, stored: true });
      if (fromDrawer) return this.saveInDrawer(cls, form, "new", baseRoute, undefined, rq, () => view["create"]!(form));
      aboutToRun(cls, methodMarkers(cls, "create"), aid); // the capability is declared: the write may replay
      await view["create"]!(form);
      return this.navigateAfterCreate(baseRoute, rq);
    }
    if (caps.deletable && aid === "delete") {
      const ids = ((rq.componentState?.["crud_selected_items"] as Json[]) ?? []).filter((i) => i && i["id"] !== undefined).map((i) => String(i["id"]));
      // all of them or none
      await this.handler.ensureRecordReachable(cls, baseRoute, ids, stored);
      aboutToRun(cls, methodMarkers(cls, "deleteAllById"), aid); // the capability is declared: the write may replay
      await view["deleteAllById"]!(ids);
      const refreshed = await this.listingSearch(view, rq);
      return { ...refreshed, messages: [{ variant: "success", position: "middle", title: "", text: "Deleted", duration: 3000 }] };
    }
    if (aid === "") {
      if (mode === "new" && caps.creatable) {
        const form = notStored((await view["creationForm"]!()) as object);
        const ft = form.constructor as Function;
        return this.handler.fragmentResponse(this.mapper.T(recordTitle(ft, form)), this.crudMapper.mapEntityForm(cls, ft, form, "new", `${baseRoute}/new`, { canEdit: caps.editable }), rq);
      }
      if (mode === "view" && caps.navigable && caps.editable && id !== undefined && classMarker<{ editInPlace?: boolean }>(cls, "recordPage")?.editInPlace) {
        // edit in place on a capability listing: the record's page is its editor (Save / Reload)
        const editor = drawnRecord(await view["edit"]!(id)) as object;
        this.noteUnknownToTheHistory(cls, editor);
        if (!editor) throw new RecordNotFound(id);
        const et = editor.constructor as Function;
        return this.handler.fragmentResponse(
          this.mapper.T(recordTitle(et, editor)),
          this.crudMapper.mapEntityForm(cls, et, editor, "edit", `${baseRoute}/${id}`, { canEdit: true, saveActionId: "save", cancelLabel: "Reload" }),
          rq,
        );
      }
      if (mode === "view" && caps.navigable && id !== undefined) {
        const detail = drawnRecord(await view["view"]!(id));
        this.noteUnknownToTheHistory(cls, detail);
        if (detail === null || detail === undefined) throw new RecordNotFound(id);
        if (typeof detail === "string" && (detail.startsWith("/") || detail.includes("://"))) return this.navigate(detail, undefined, rq);
        return this.recordPage(cls, detail as object, baseRoute, id, rq);
      }
      if (mode === "edit" && caps.editable && id !== undefined) {
        const editor = drawnRecord(await view["edit"]!(id)) as object;
        this.noteUnknownToTheHistory(cls, editor);
        if (!editor) throw new RecordNotFound(id);
        const et = editor.constructor as Function;
        return this.handler.fragmentResponse(this.mapper.T(recordTitle(et, editor)), this.crudMapper.mapEntityForm(cls, et, editor, "edit", `${baseRoute}/${id}/edit`, { canEdit: caps.editable, saveActionId: "save" }), rq);
      }
      const bridged = caps.navigable || caps.editable || caps.creatable || caps.deletable;
      const route = bridged ? baseRoute : (rq.consumedRoute ?? "_empty");
      return this.handler.fragmentResponse(this.mapper.T(supplier<() => string>(view, "title")?.() ?? classMarker<string>(cls, "title") ?? humanize(cls.name)), this.crudMapper.mapListing(cls, route), rq);
    }
    if (bridgedList) {
      const changed = new UICommand("DispatchEvent", { eventName: LISTING_CHANGED_EVENT }, this.handler.target(rq));
      return this.ownAction(cls, view, rq, async () => increment({ commands: [changed] }));
    }
    return this.handler.runAction(cls, view, rq);
  }
}

/** Stamped on both conflict-dialog buttons: what they re-dispatch closes the dialog too (Java's FROM_CONFLICT_DIALOG). */
const FROM_CONFLICT_DIALOG = "_conflictDialog";
const fromConflictDialog = (rq: RunActionRq): boolean => String(rq.parameters?.[FROM_CONFLICT_DIALOG]) === "true";
const versionsLookedAt = new WeakSet<Function>();
const versionText = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const sameValue = (a: unknown, b: unknown): boolean => versionText(a) === versionText(b);

/** A number may come back as text; any other version is the one that was sent, or it is not. */
function isPostedStale(current: unknown, posted: unknown): boolean {
  const [now, then] = [Number(versionText(current)), Number(String(posted))];
  return Number.isFinite(now) && Number.isFinite(then) ? now > then : versionText(current) !== String(posted);
}

/** A detached deep copy of a record (an in-memory store may hand out the stored instance). */
export function structuredCloneObject<T extends object>(o: T): T {
  const copy = Object.create(Object.getPrototypeOf(o)) as T;
  for (const [k, v] of Object.entries(o)) {
    (copy as Record<string, unknown>)[k] = Array.isArray(v) ? v.map((x) => (isDataObject(x) ? structuredCloneObject(x) : x)) : isDataObject(v) ? structuredCloneObject(v) : v;
  }
  return copy;
}

/** A nested data object or a row: an object whose state is its own enumerable fields — not a
 *  Date, a Map, a Set, a buffer… (their state is internal: they are shared, as before). */
function isDataObject(v: unknown): v is object {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  return !(v instanceof Date || v instanceof Map || v instanceof Set || v instanceof RegExp || v instanceof Promise || ArrayBuffer.isView(v) || v instanceof ArrayBuffer);
}

/** A row value as it travels: a status chip, a mapped text, or the value (Java's StatusFieldMapper / MappedValueFieldMapper). */
function mappedValue(p: FieldInfo, value: unknown): unknown {
  const st = p.marker<{ mappings: Record<string, string>; default: string }>("status");
  if (st) {
    if (value === null || value === undefined) return null;
    const text = String(value);
    return { type: String(st.mappings[text] ?? st.default), message: humanizeConstant(text), value: text };
  }
  const mv = p.marker<{ mappings: Record<string, string>; default: string }>("mappedValue");
  if (mv) return mv.mappings[String(value)] ?? mv.default;
  return value;
}

export function hiddenInMode(f: FieldInfo, mode: string): boolean {
  return (mode === "new" && (f.has("hiddenInCreate") || isTechnicalId(f))) || (mode === "edit" && f.has("hiddenInEditor")) || (mode === "view" && f.has("hiddenInView"));
}

/** The state minus what the form did not let the user write (Java's ClientWritableFields). */
export function withoutHiddenInputs(element: Function, state: Json, mode: string): Json {
  const creating = mode === "new";
  const owned = new Set(viewFields(element).filter((f) => fixed(f, element, creating) || (creating && isTechnicalId(f))).map((f) => f.name));
  if (!owned.size) return state;
  return Object.fromEntries(Object.entries(state).filter(([k]) => !owned.has(k.split("-", 1)[0]!)));
}

export { crudElementType, listingTypes, ownMarker, currentRequest, enumMembers };

/** A fresh record — under a record master, with its fields named like the chain's path parameters
 * filled in (Java's FilteredAutoCrud.buildCreationForm + RouteChains.scopeValuesFor). */
function newChild(element: Function): object {
  return Object.assign(new (element as new () => object)(), scopeValuesFor(element));
}

/** The DEFAULT page size a listing declares: its `pageSize()` method (PageSizeSupplier, when above
 *  0), else its class's `@pageSize`, else 0 — none declared (Java's PageSizeSupplier.of). */
export function declaredPageSize(listing: object | null | undefined): number {
  if (!listing) return 0;
  const supplier = (listing as { pageSize?: unknown }).pageSize;
  if (typeof supplier === "function") {
    const supplied = Number(supplier.call(listing));
    if (Number.isFinite(supplied) && supplied > 0) return Math.floor(supplied);
  }
  const declared = classMarker<number>(listing.constructor, "pageSize");
  return typeof declared === "number" && declared > 0 ? declared : 0;
}

/** A search that asks no page size (`size` absent, or 0 and below) gets the listing's DECLARED
 *  default; the user's own size always wins (Java's SearchRequestBuilder.withDeclaredSize). */
export function withDeclaredPageSize(state: Json, listing: object): Json {
  const declared = declaredPageSize(listing);
  if (declared <= 0) return state;
  const asked = Number(state["size"]);
  if (state["size"] !== undefined && state["size"] !== null && Number.isFinite(asked) && asked > 0) return state;
  return { ...state, size: declared };
}
