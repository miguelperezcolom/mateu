// A plain view → its ServerSideComponent (Java's ReflectionPageMapper / Python's map_view).
import { ADVERTISED as ROW_ADVERTISED, rowLists } from "../rowButtons.js";
import { declaredSource, proxyActions, refuseRestMarker, restActionWire, sourceForClient } from "../declaredSources.js";
import { nestedLookupActions } from "../lookups.js";
import { mayReadField, readableState } from "../fieldAccess.js";
import { inferredTree } from "../pageInference.js";
import { dedupeTitle } from "../routedTabs.js";
import { client, meta, newId, stripUndefined, type ComponentDto, type Json } from "../../dtos/build.js";
import type { AccessGate } from "../../uidl/decorators.js";
import { supplier } from "../../uidl/suppliers.js";
import { classMarker } from "../../uidl/meta.js";
import { camelCase, humanize } from "../naming.js";
import { isComponent, methodsWith, viewFields, type FieldInfo, type MethodInfo } from "../reflection.js";
import { Component } from "../../uidl/components.js";
import { typeName } from "../registry.js";
import { busyLabelOf, currentRequest } from "../request.js";
import { clientValidations } from "../validation.js";
import { COMPACT_STYLE, forGridOf, groupedButtons, isNestedFormField, NESTED_ACTION_PREFIX, sortedByButtonOrder, triggeredActionIds, type Mapper } from "./mapper.js";

/** Whether the view has a method answering `actionId` (its name camelCased). */
export function hasMethod(instance: object, actionId: string): boolean {
  for (let p = Object.getPrototypeOf(instance); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    for (const n of Object.getOwnPropertyNames(p)) if (n !== "constructor" && camelCase(n) === actionId && typeof p[n] === "function") return true;
  }
  return false;
}
import { pageTypeOf } from "./pageType.js";
import { composedPageHeader } from "./composedPageHeader.js";
import { declaresTitle, recordTitle, titledByData } from "./titles.js";

/** A view supplying its own component tree (no form reflection). */
export interface ComponentTreeSupplier {
  component(): unknown;
  style?(): string | null | undefined;
}

/** The action ids an archetype answers itself (a static `mateuActions` list). */
export function builtInActionIds(cls: Function): readonly string[] {
  return (cls as unknown as { mateuActions?: readonly string[] }).mateuActions ?? [];
}

export function isTreeSupplier(instance: object): instance is ComponentTreeSupplier {
  return typeof (instance as ComponentTreeSupplier).component === "function";
}

const ACTION_MARKERS = ["action", "button", "toolbar", "fab"];

export function actionOf(id: string, cls: Function, overrides: Json = {}): Json {
  const m = methodMarkersByActionId(cls, id);
  // an async generator streams its answers (Java infers it from a Flux)
  const streams = Object.getOwnPropertyNames(cls.prototype).some((n) => camelCase(n) === id && isAsyncGeneratorMethod(cls.prototype, n));
  return withActionOptions({ id, validationRequired: true, ...(streams ? { sse: true } : {}), ...overrides }, m);
}

/** An action with the knobs its method declares (`@action` / `@actionOptions`). */
export function withActionOptions(action: Json, markers: Json | undefined): Json {
  const o = { ...((markers?.["action"] ?? {}) as Json), ...((markers?.["actionOptions"] ?? {}) as Json) } as Json;
  const texts = [o["confirmationTitle"], o["confirmationMessage"], o["confirmationText"], o["confirmationDenialText"]];
  return stripUndefined({
    ...action,
    timeoutMillis: o["timeoutMillis"] || action["timeoutMillis"] || undefined,
    idempotent: o["idempotent"] || action["idempotent"] || undefined,
    background: o["background"] || action["background"] || undefined,
    confirmationRequired: o["confirmationRequired"] || action["confirmationRequired"] || undefined,
    sse: o["sse"] || action["sse"] || undefined,
    restAction: markers?.["restAction"] ? restActionWire(markers["restAction"] as never) : action["restAction"],
    href: o["href"] || undefined,
    js: o["js"] || undefined,
    confirmationTexts: texts.some(Boolean)
      ? stripUndefined({ title: texts[0], message: texts[1], confirmationText: texts[2], denialText: texts[3] })
      : undefined,
    customEvent: o["customEvent"] || o["customEventDetail"] ? stripUndefined({ eventName: o["customEvent"] ?? "", detail: o["customEventDetail"] }) : undefined,
    offline: o["offline"] === "queue" ? "queue" : undefined,
    busyLabel: busyLabelOf(o["busyLabel"]) ?? action["busyLabel"],
    modalTitle: busyLabelOf(o["modalTitle"]) ?? action["modalTitle"],
  });
}

function methodMarkersByActionId(cls: Function, id: string): Json | undefined {
  for (const name of [...ACTION_MARKERS, "actionOptions"]) for (const m of methodsWith(cls, name)) if (camelCase(m.name) === id) return m.markers;
  return undefined;
}

function offered(mapper: Mapper, m: MethodInfo, instance?: object): boolean {
  if (!mapper.authorized(m.markers["eyesOnly"] as AccessGate)) return false;
  // hidden by the view for this request (Java's PageButtonsBuilder.isVisible)
  const hidden = supplier<(n: string) => boolean>(instance, "isHidden");
  return !(hidden && hidden(m.name));
}

/** Disabled by the view for this request (Java's PageButtonsBuilder.isDisabled). */
function disabledBySupplier(button: Json, m: MethodInfo, instance: object): Json {
  const disabled = supplier<(n: string) => boolean>(instance, "isDisabled");
  return disabled && disabled(m.name) ? { ...button, disabled: true } : button;
}

/** The browser-tab title: a PageTitleSupplier, else @pageTitle, else the class name humanized. */
export function pageTitleOf(mapper: Mapper, cls: Function, instance: object): string {
  const supplied = supplier<() => string>(instance, "pageTitle");
  if (supplied) return mapper.T(supplied());
  const declared = classMarker<string>(cls, "pageTitle");
  return declared ? mapper.T(declared) : humanize(cls.name);
}

/** A SubtitleSupplier wins over @subtitle. */
export function subtitleOf(cls: Function, instance: object): string | undefined {
  const supplied = supplier<() => string | null | undefined>(instance, "subtitle");
  if (supplied) return supplied() ?? undefined;
  return classMarker<string>(cls, "subtitle");
}

/** @pageWidth on the class wins over a PageWidthSupplier (Java's PageWidthResolver). */
export function pageWidthOf(cls: Function, instance: object): string | undefined {
  const declared = classMarker<string>(cls, "pageWidth");
  if (declared) return declared;
  const supplied = supplier<() => string | null | undefined>(instance, "pageWidth");
  return supplied ? (supplied() ?? undefined) : undefined;
}

export interface MapViewOptions {
  layoutOverride?: ComponentDto;
}

export function mapView(mapper: Mapper, cls: Function, instance: object, route: string, options: MapViewOptions = {}): Json {
  const saved = mapper.hostRoute;
  mapper.hostRoute = route;
  try {
    return mapViewInner(mapper, cls, instance, route, options);
  } finally {
    mapper.hostRoute = saved;
  }
}

/** The page's @toolbar and @button methods (or what its ToolbarSupplier / ButtonsSupplier give) and
 *  the actions that run them: a page's, and a wizard's (Java's withPageBars). */
export function pageBars(mapper: Mapper, cls: Function, instance: object): { toolbar: Json[]; buttons: Json[]; actions: Json[] } {
  const toolbarMethods = methodsWith(cls, "toolbar")
    .filter((m) => offered(mapper, m, instance))
    .sort((a, b) => (((a.markers["toolbar"] as Json)?.["order"] as number) ?? 0) - (((b.markers["toolbar"] as Json)?.["order"] as number) ?? 0));
  let toolbarButtons = toolbarMethods.map((m) => disabledBySupplier(mapper.mapToolbarButton(m), m, instance));
  let toolbar = groupedButtons(toolbarMethods, toolbarButtons, "toolbar");
  // a bulk-bar button (@button({ forGrid })) is drawn above its grid, not with the page's
  const buttonMethods = methodsWith(cls, "button").filter((m) => offered(mapper, m, instance) && m.markers["toolbar"] === undefined);
  const pageButtonMethods = sortedByButtonOrder(buttonMethods.filter((m) => !forGridOf(m)));
  const pageButtons = pageButtonMethods.map((m) => disabledBySupplier(mapper.mapButton(m), m, instance));
  let buttons = groupedButtons(pageButtonMethods, pageButtons, "button");
  let actions: Json[] = [...toolbarMethods, ...pageButtonMethods].map((m, i) =>
    actionOf(String([...toolbarButtons, ...pageButtons][i]!["actionId"]), cls, { shortcut: ([...toolbarButtons, ...pageButtons][i]!["shortcut"] as string) || undefined }),
  );
  // a bulk-bar action works on its grid's selected rows: no submit of the form
  for (const m of buttonMethods.filter((x) => forGridOf(x))) {
    actions.push(actionOf(camelCase(m.name), cls, { validationRequired: false, shortcut: (m.markers["shortcut"] as string) || undefined }));
  }
  // a ToolbarSupplier / ButtonsSupplier wins over the @toolbar / @button methods; the ids its
  // buttons name are advertised when the view has a method for them (Java's TreeActionHarvester)
  const suppliedToolbar = supplier<() => Component[] | null>(instance, "toolbar");
  const suppliedButtons = supplier<() => Component[] | null>(instance, "buttons");
  if (suppliedToolbar || suppliedButtons) {
    if (suppliedToolbar) toolbarButtons = toolbar = (suppliedToolbar() ?? []).map((b) => mapper.formButton(b));
    if (suppliedButtons) buttons = (suppliedButtons() ?? []).map((b) => mapper.formButton(b));
    actions = [];
    for (const b of [...toolbarButtons, ...buttons]) {
      const id = b["actionId"] as string | undefined;
      if (id && actions.every((a) => a["id"] !== id) && hasMethod(instance, id)) actions.push(actionOf(id, cls, { validationRequired: false }));
    }
  }
  return { toolbar, buttons, actions };
}

function mapViewInner(mapper: Mapper, cls: Function, instance: object, route: string, options: MapViewOptions = {}): Json {
  const title = mapper.T(recordTitle(cls, instance));
  const { toolbar, buttons, actions: barActions } = pageBars(mapper, cls, instance);
  let actions = barActions;
  const fabs = mapper.fabs(cls);
  for (const fab of fabs) {
    if (actions.every((a) => a["id"] !== fab["actionId"])) actions.push(actionOf(String(fab["actionId"]), cls, { validationRequired: false }));
  }
  let fieldActions = fieldActionsOf(mapper, cls);
  const declared = methodsWith(cls, "action")
    .filter((m) => offered(mapper, m, instance) && m.markers["button"] === undefined && m.markers["toolbar"] === undefined)
    .map((m) => actionOf(camelCase(m.name), cls, { validationRequired: false }));
  fieldActions = [...declared.filter((a) => fieldActions.every((b) => b["id"] !== a["id"])), ...fieldActions];
  const nestedActions = [...nestedFormActions(mapper, cls, instance), ...nestedLookupActions(mapper, cls, instance)];
  if (nestedActions.length) fieldActions = [...nestedActions, ...fieldActions.filter((a) => nestedActions.every((b) => b["id"] !== a["id"]))];
  actions = [...fieldActions, ...actions.filter((a) => fieldActions.every((b) => b["id"] !== a["id"]))];
  // the row buttons (ColumnAction) of the form's own lists: unadvertised, the browser drops the click
  if (rowLists(cls).length) actions.push({ id: ROW_ADVERTISED, validationRequired: false });
  if (classMarker(cls, "autoSave")) {
    actions = [...fieldActions, { id: "*", validationRequired: false }, ...actions.slice(fieldActions.length)];
  }

  // page inference: a plain class whose shape spells an archetype is composed as it
  const inferred = !options.layoutOverride && !isTreeSupplier(instance) ? inferredTree(cls, instance) : undefined;
  const treeSupplier = !options.layoutOverride && (isTreeSupplier(instance) || inferred !== undefined);
  let children: ComponentDto[];
  let tree: unknown = undefined;
  if (options.layoutOverride) {
    children = [options.layoutOverride];
  } else if (treeSupplier) {
    tree = inferred ?? (instance as ComponentTreeSupplier).component();
    children = tree ? [mapper.mapComponent(tree as never)] : [];
    const known = new Set(actions.map((a) => a["id"]));
    for (const id of collectActionIds(tree)) {
      if (known.has(id)) continue;
      const fn = (instance as unknown as Record<string, unknown>)[id];
      if (typeof fn === "function") {
        known.add(id);
        actions.push({ id, validationRequired: false });
      }
    }
  } else {
    const compact = classMarker<boolean>(cls, "compact") === true ? "7em" : undefined;
    // nothing but components: no form to lay out, each is drawn as it is (Java's FormDetector)
    children = mapper.bareComponents(cls, instance) ?? mapper.formCards(cls, instance, false, compact);
  }

  const banner = classMarker<Json>(cls, "welcomeBanner");
  if (banner) {
    children = [
      mapper.mapComponent({
        wireType: "HeroSection",
        id: "welcome-banner",
        title: banner["title"] ? mapper.T(String(banner["title"])) : title,
        subtitle: mapper.optT(banner["subtitle"] as string),
        image: banner["image"] || undefined,
        centered: true,
        tone: banner["tone"],
        overline: mapper.optT((banner["overline"] as string) || undefined),
      } as never),
      ...children,
    ];
  }

  const compact = classMarker<boolean>(cls, "compact") === true;
  const pageType = pageTypeOf(cls);
  const pageWidth = pageWidthOf(cls, instance);
  const headerSupplier = instance as { overline?: () => string; titlePlaceholder?: () => string };
  const pageMeta = meta("Page", {
    // a routed tab's own page does not repeat the tab's label (Java's RouteChains.dedupeTitle)
    // a lazy tab's level is part of its host's page: no title of its own
    title: currentRequest().levelIsland ? undefined : dedupeTitle(title),
    pageTitle: pageTitleOf(mapper, cls, instance),
    subtitle: mapper.optT(subtitleOf(cls, instance)),
    toolbar,
    buttons,
    toc: classMarker<boolean>(cls, "toc"),
    banners: mapper.banners(cls, instance),
    badges: mapper.badges(cls, instance),
    kpis: mapper.kpis(cls, instance),
    fabs,
    pageType,
    pageWidth: treeSupplier ? undefined : pageWidth,
    favicon: classMarker<string>(cls, "favicon"),
    timestamp: mapper.timestampOf(cls, instance),
    overline: mapper.optT(typeof headerSupplier.overline === "function" ? headerSupplier.overline() : classMarker<string>(cls, "overline")),
    titlePlaceholder: mapper.optT(typeof headerSupplier.titlePlaceholder === "function" ? headerSupplier.titlePlaceholder() : classMarker<string>(cls, "titlePlaceholder")),
    titleIsText: titledByData(cls, instance) || undefined,
    noBreadcrumbs: classMarker<boolean>(cls, "noBreadcrumbs") || undefined,
    breadcrumbs: declaredBreadcrumbs(cls, instance),
    avatar: pageAvatarOf(mapper, cls, instance),
    header: pageBlocksOf(mapper, cls, instance, "pageHeader", "header"),
    footer: pageBlocksOf(mapper, cls, instance, "pageFooter", "footer"),
    peerNav: typeof (instance as { peers?: () => unknown }).peers === "function" ? ((instance as { peers: () => unknown }).peers() ?? undefined) : undefined,
  });
  let serverChildren: ComponentDto[];
  let serverStyle: string | undefined;
  if (options.layoutOverride) {
    // The form template already owns the header and the layout.
    serverChildren = [options.layoutOverride];
  } else if (treeSupplier) {
    // its page bars and declared header pieces (or a title only a page would draw) wrap the tree
    const titled = pageType === "form" && !currentRequest().levelIsland && declaresTitle(cls, instance);
    const wrapper = composedPageHeader(pageMeta, children, titled);
    serverChildren = wrapper ? [client(wrapper as never, { children })] : children;
    serverStyle =
      typeof (instance as ComponentTreeSupplier).style === "function"
        ? ((instance as ComponentTreeSupplier).style!() ?? undefined)
        : inferred !== undefined
          ? (classMarker<string>(cls, "style") ?? undefined)
          : "max-width:900px;margin: auto;";
  } else {
    const declaredStyle = classMarker<string>(cls, "style");
    const pageStyle = compact ? COMPACT_STYLE + (declaredStyle ?? "") : declaredStyle;
    serverChildren = [client(pageMeta, { children, style: pageStyle || undefined, cssClasses: classMarker<string>(cls, "cssClasses") || undefined })];
  }
  refuseRestMarker(cls, "restListing", "a Listing");
  const data = classMarker<import("../../uidl/restSources.js").RestDataSpec>(cls, "restData");
  if (data) actions.push({ id: "__restdata__", validationRequired: false, restAction: stripUndefined({ source: sourceForClient(declaredSource(data, "GET")), resultPath: data.resultPath ?? "" }) });
  actions.push(...proxyActions(cls, instance));
  const { triggers, emits } = mapper.eventsOf(cls);
  if (data) triggers.push({ type: "OnLoad", actionId: "__restdata__" });
  const known = new Set(actions.map((a) => a["id"]));
  for (const id of triggeredActionIds(cls)) {
    if (!known.has(id) && hasMethod(instance, id)) {
      known.add(id);
      actions.push({ id, validationRequired: false });
    }
  }
  // an archetype re-rendered by any field change (GeneralOverview's record switcher): the AutoSave
  // trigger the renderers honour, and the action it fires advertised (Python's
  // __mateu_refresh_action__)
  const refresh = (cls as unknown as { mateuRefresh?: { actionId: string; debounceMillis: number } }).mateuRefresh;
  if (refresh) {
    triggers.push({ type: "AutoSave", actionId: refresh.actionId, debounceMillis: refresh.debounceMillis });
    if (!known.has(refresh.actionId)) {
      known.add(refresh.actionId);
      actions.push({ id: refresh.actionId, validationRequired: false });
    }
  }
  // an archetype's built-in actions, answered whatever its tree draws right now (a calendar's
  // goCalendarToDate has no control of its own)
  for (const id of builtInActionIds(cls)) {
    if (known.has(id)) continue;
    known.add(id);
    actions.push({ id, validationRequired: false });
  }
  let initialData: Json = {};
  if (tree !== undefined) {
    for (const [k, v] of Object.entries(readableState(cls, instance as Json))) {
      if (k.startsWith("_")) continue;
      // plain values, and a list of the application's own data (what a conversation said)
      if (v === null || ["string", "number", "boolean"].includes(typeof v) || isDataList(v)) initialData[k] = v;
    }
  } else {
    initialData = mapper.formInitialData(cls, instance);
  }
  return stripUndefined({
    type: "ServerSide",
    id: newId(),
    serverSideType: typeName(cls),
    route,
    children: serverChildren,
    style: serverStyle,
    initialData,
    actions,
    triggers,
    emitsName: emits,
    confirmOnNavigationIfDirty: classMarker<boolean>(cls, "confirmDirty") || undefined,
    rules: mapper.mapRules(cls, instance),
    pageWidth,
    pageType,
    staticView: classMarker<boolean>(cls, "staticView") || undefined,
    validations: treeSupplier ? [] : clientValidations(mapper, cls, instance),
  });
}

export const LIST_FIELD_ACTION_SUFFIXES = [
  "_create",
  "_create-and-stay",
  "_add",
  "_select",
  "_selected",
  "_prev",
  "_next",
  "_save",
  "_remove",
  "_move-up",
  "_move-down",
  "_cancel",
];
const VALIDATING_SUFFIXES = new Set(["_create", "_create-and-stay", "_save"]);

/** Whether a list field offers the row action of this suffix (@notCreatable / @notDeletable, Java's RowsOfField). */
export function rowsAllow(f: FieldInfo, suffix: string): boolean {
  if (suffix === "_add" || suffix === "_create" || suffix === "_create-and-stay") return !f.has("notCreatable");
  return suffix !== "_remove" || !f.has("notDeletable");
}

function isListField(f: FieldInfo): boolean {
  return f.type.kind === "list" && !(f.type.of.kind === "class" && isComponentClass(f.type.of.cls)) && f.type.of.kind !== "component";
}

function isComponentClass(cls: Function): boolean {
  return cls === Component || cls.prototype instanceof Component;
}

/** The actions a view's FIELDS declare, in Java's FieldActionCollector order. */
export function fieldActionsOf(mapper: Mapper, cls: Function, only?: FieldInfo[]): Json[] {
  const fields = (only ?? viewFields(cls)).filter((f) => mapper.visible(f));
  const out: Json[] = [];
  const add = (a: Json) => {
    if (out.every((b) => b["id"] !== a["id"])) out.push(a);
  };
  for (const f of fields) {
    if (!isListField(f)) continue;
    const rowType = mapper.gridRowType(f);
    const constrained = rowType
      ? viewFields(rowType)
          .filter((c) => ["required", "min", "max", "length", "pattern"].some((m) => c.has(m)))
          .map((c) => c.name)
          .join(",")
      : "";
    for (const suffix of LIST_FIELD_ACTION_SUFFIXES) {
      if (!rowsAllow(f, suffix)) continue;
      const validating = VALIDATING_SUFFIXES.has(suffix);
      add(stripUndefined({ id: f.name + suffix, validationRequired: validating, fieldsToValidate: validating ? constrained || undefined : undefined }));
    }
  }
  for (const f of fields) {
    const sel = f.marker<{ method: string }>("onRowSelected");
    if (sel) add({ id: camelCase(sel.method), validationRequired: false });
  }
  for (const f of fields) {
    for (const a of f.marker<{ method: string }[]>("fieldActions") ?? []) add({ id: `fieldaction-${f.name}-${camelCase(a.method)}`, validationRequired: false });
  }
  for (const f of fields) if (isListField(f) && f.has("inlineEditing")) add({ id: `search-${f.name}-*`, validationRequired: false });
  for (const f of fields) if (f.has("lookup")) add({ id: `search-${f.name}`, validationRequired: false });
  for (const f of fields) if (f.has("searchable")) add({ id: `code-${f.name}`, validationRequired: false });
  for (const f of fields) if (f.has("searchable")) add({ id: `codesearch-${f.name}`, validationRequired: false });
  return out;
}

function declaredBreadcrumbs(cls: Function, instance: object): Json[] | undefined {
  const supplier = instance as { breadcrumbs?: () => { text: string; link: string }[] | null };
  if (typeof supplier.breadcrumbs === "function") {
    const b = supplier.breadcrumbs();
    return b ? b.map((x) => ({ text: x.text, link: x.link })) : undefined;
  }
  return classMarker<Json[]>(cls, "breadcrumbs");
}

/** A component, also one written as it travels; any other object is none to draw. */
const isDrawn = (value: unknown): boolean => isComponent(value) || typeof (value as { wireType?: unknown } | null | undefined)?.wireType === "string";

function blocksOf(cls: Function, instance: object, marker: string): unknown[] {
  return viewFields(cls)
    .filter((f) => f.has(marker) && mayReadField(f))
    .map((f) => (instance as Record<string, unknown>)[f.name])
    .filter(isDrawn);
}

function pageAvatarOf(mapper: Mapper, cls: Function, instance: object): Json | undefined {
  const supplier = instance as { avatar?: () => unknown };
  const value = typeof supplier.avatar === "function" ? supplier.avatar() : blocksOf(cls, instance, "pageAvatar")[0];
  if (!isDrawn(value)) return undefined;
  const mapped = mapper.mapComponent(value as never);
  return { ...mapped, style: `${(mapped["style"] as string) ?? ""};width: 4rem;height: 4rem;` };
}

function pageBlocksOf(mapper: Mapper, cls: Function, instance: object, marker: string, supplierMethod: string): Json[] | undefined {
  const supplier = (instance as Record<string, unknown>)[supplierMethod];
  const blocks = typeof supplier === "function" ? (((supplier as () => unknown[]).call(instance) ?? []) as unknown[]) : blocksOf(cls, instance, marker);
  const out = blocks.filter(isDrawn).map((b) => mapper.mapComponent(b as never));
  return out.length ? out : undefined;
}

/** How deep nested forms are walked for their actions (Java's ActionMapper). */
const MAX_NESTED_FORM_DEPTH = 6;

/**
 * The actions of the view's nested data objects, at any depth: each nested class's actions in
 * Java's FieldActionCollector order (its @action methods, its fields' actions, its @button /
 * @toolbar methods, its FABs), then its own nested forms' ones, each id prefixed with the path of
 * fields down to it (`nested-form-action-conditions-prices-applyRate`).
 */
export function nestedFormActions(mapper: Mapper, cls: Function, instance: object | null): Json[] {
  return nestedFormActionsAt(mapper, cls, instance, 0, [cls]).map((a) => ({ ...a, id: NESTED_ACTION_PREFIX + a["id"] }));
}

function nestedFormActionsAt(mapper: Mapper, cls: Function, instance: object | null, depth: number, visiting: Function[]): Json[] {
  const out: Json[] = [];
  for (const f of viewFields(cls)) {
    if (!isNestedFormField(f)) continue;
    const value = instance ? ((instance as Record<string, unknown>)[f.name] as object | null) : null;
    const nestedCls = value ? (value.constructor as Function) : (f.type as { cls: Function }).cls;
    const own: Json[] = [];
    const add = (a: Json) => {
      if (own.every((b) => b["id"] !== a["id"])) own.push(a);
    };
    for (const m of methodsWith(nestedCls, "action")) {
      add(withActionOptions(stripUndefined({ id: camelCase(m.name), validationRequired: false, shortcut: (m.markers["shortcut"] as string) ?? ((m.markers["action"] as Json)?.["shortcut"] as string) }), m.markers));
    }
    for (const a of fieldActionsOf(mapper, nestedCls)) add(a);
    for (const m of [...methodsWith(nestedCls, "toolbar"), ...methodsWith(nestedCls, "button")]) {
      if (m.markers["action"] === undefined) add(withActionOptions(stripUndefined({ id: camelCase(m.name), validationRequired: true, shortcut: (m.markers["shortcut"] as string) || undefined }), m.markers));
    }
    for (const m of methodsWith(nestedCls, "fab")) {
      if (!["action", "button", "toolbar"].some((k) => m.markers[k] !== undefined)) add({ id: camelCase(m.name), validationRequired: false });
    }
    // the nested form's own nested forms, at any depth: a sub-tab's action bar is advertised like a
    // first-level one (a class nested in itself stops the walk)
    if (depth < MAX_NESTED_FORM_DEPTH && nestedCls && !visiting.includes(nestedCls)) {
      for (const a of nestedFormActionsAt(mapper, nestedCls, value, depth + 1, [...visiting, nestedCls])) add(a);
    }
    const prefix = f.name + "-";
    out.push(...own.map((a) => ({ ...a, id: prefix + a["id"] })));
  }
  return out;
}

function isAsyncGeneratorMethod(prototype: object, name: string): boolean {
  const fn = Object.getOwnPropertyDescriptor(prototype, name)?.value as { constructor?: { name?: string } } | undefined;
  return fn?.constructor?.name === "AsyncGeneratorFunction";
}

function isDataList(v: unknown): boolean {
  return Array.isArray(v) && v.every((x) => x !== null && (["string", "number", "boolean"].includes(typeof x) || (typeof x === "object" && !isComponent(x))));
}

/** Every actionId / *ActionId a fluent tree references. */
export function collectActionIds(tree: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<unknown>();
  const walk = (n: unknown, depth: number) => {
    if (n === null || typeof n !== "object" || seen.has(n) || depth > 64) return;
    seen.add(n);
    if (Array.isArray(n)) {
      for (const x of n) walk(x, depth + 1);
      return;
    }
    for (const [k, v] of Object.entries(n)) {
      if (typeof v === "string" && v && (k === "actionId" || k.endsWith("ActionId")) && !out.includes(v)) out.push(v);
      else walk(v, depth + 1);
    }
  };
  walk(tree, 0);
  return out;
}

