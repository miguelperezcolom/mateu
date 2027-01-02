// Handles one POST …/mateu/v3/sync/{route} → a UIIncrement. The TypeScript port of the ports'
// SyncHandler: resolve the view (app shell, crud, listing, wizard, plain view), bind the client's
// state, run the action, map the result.
import { isRowActionType, offeringList, ROW_ACTION_PREFIX, rowLists } from "./rowButtons.js";
import { aboutToRun, COMMAND, REQUIRED_TEXT, REQUIRED_TITLE, StepUpRequired, VERIFY_ACTION, verifyStepUp, withStepUp, type StepUpSettings } from "./stepUp.js";
import { deliverPush, PUSH_ACTIONS, pushAction, pushOwner } from "./push.js";
import { InMemoryPushTokenStore, PushNotifications, type PushMessage, type PushSender, type PushTokenStore } from "../uidl/push.js";
import { toFileDownload } from "./documents.js";
import { Document } from "../uidl/documents.js";
import { inherit, mayWriteField, openedByItsClass, readableState } from "./fieldAccess.js";
import { bindEach, copyOf, fixedIn, keeps, laid, laidRows, made, ofOtherClass, readable, refuseHalf, refusePart, ROW_CLASS, saidOf, saysNothing, whetherChosen } from "./heldValues.js";
import { refuseUnreadable } from "./unreadable.js";
import { answerLookup, isLookupSearch, nestedLookupValues } from "./lookups.js";
import { flattenState, nestedStateOf } from "./nestedState.js";
import { bind, bindingOf, built, declaresNothing, fromServer, later, noParent, sealed, vouched, type Writer } from "./pageScope.js";
import { entryOf, scopeValuesFor } from "./routedTabs.js";
import { fixedScope, issue, SEAL_MARKER, sealed as sealedScope, simpleOwnFields } from "./scopeSeals.js";
import { EMBEDDED_MARKER, fieldClass, isOrchestrator, isSubresource } from "./subresources.js";
import { isEditableView } from "../uidl/editableViews.js";
import { inferredTree } from "./pageInference.js";
import { builtInActionIds, rowsAllow } from "./mapper/view.js";
import { stripUndefined, type ComponentDto, type Json } from "../dtos/build.js";
import { WIRE_VERSION } from "../dtos/wire.js";
import type { AccessGate, MenuItemOptions } from "../uidl/decorators.js";
import { crudElementType, ListingBase, listingTypes } from "../uidl/crud.js";
import { classMarker, ownMarker } from "../uidl/meta.js";
import { MateuForbiddenException, Message, PageBanner, PageBanners, RecordNotFound, UICommand, UserFacingException } from "../uidl/messages.js";
import { ActionPanel, Component, NotFound } from "../uidl/components.js";
import { ensureEnabled } from "./actionEnablement.js";
import { consoleLogger, type Logger } from "./errors.js";
import { isNestedFormField, Mapper, NESTED_ACTION_PREFIX, triggeredActionIds, type Translator } from "./mapper/mapper.js";
import { isTreeSupplier, mapView, type MapViewOptions } from "./mapper/view.js";
import { recordTitle } from "./mapper/titles.js";
import { camelCase, humanize } from "./naming.js";
import { methodMarkers, methodsWith, viewFields, type FieldInfo, type FieldType } from "./reflection.js";
import { MateuRegistry, normalizeRoute, typeName } from "./registry.js";
import { currentRequest, withOverride, type RunActionRq } from "./request.js";
import { levelIsland, mergeLevels } from "./recordEditing.js";
import { holdIslands, hostSaveIslands, saveHostSaveIslands } from "./editableView.js";
import { CONTENT_SLOTS_ACTION, CONTENT_SLOTS_KEY, contentSlotDescriptor, MicroFrontendServerResolver, stampFragmentCache, withoutWindowCommands } from "./microfrontends.js";
import * as progress from "./progress.js";
import * as observability from "./observability.js";
import * as presence from "./presence.js";
import { keepInboxMessages } from "./appLevel.js";
import { InMemoryInboxStore, type InboxStore } from "../uidl/inbox.js";
import type { PresenceStore } from "../uidl/presenceStore.js";
import { LongTaskRun, State } from "../uidl/progress.js";
import { LiveHeaderValues, type KeepAliveHandler } from "../uidl/live.js";
import { describe as describeError } from "./errors.js";
import type { FeatureFlags } from "../uidl/routes.js";
import { withBackLinkBreadcrumbs, withRouteParams } from "./routedTabs.js";
import { finalAddress, trimSlashes } from "./paths.js";
import { editedInPlace, isBlankRow, newRow } from "./rowEditing.js";
import { describeViolations, formViolations, VALIDATION_TITLE } from "./validation.js";
import { fromWire } from "./values.js";
import { SyncExtensions } from "./extensions.js";
import { supplier } from "../uidl/suppliers.js";
import { hasUnsafeSegments, type RouteEntry } from "./yaml.js";
import { referencedSourceNames } from "./restSources.js";

export type Increment = Json;

export function increment(parts: Json = {}): Increment {
  return { commands: [], messages: [], fragments: [], wireVersion: WIRE_VERSION, ...parts };
}

export function merge(first: Increment, second: Increment): Increment {
  const cat = (k: string) => [...((first[k] as unknown[]) ?? []), ...((second[k] as unknown[]) ?? [])];
  const out: Increment = {
    ...first,
    commands: cat("commands"),
    messages: cat("messages"),
    fragments: cat("fragments"),
    banners: cat("banners"),
    appendBanners: Boolean(first["appendBanners"] || second["appendBanners"]) || undefined,
  };
  if (first["appState"] === undefined && second["appState"] !== undefined) out["appState"] = second["appState"];
  if (first["appData"] === undefined && second["appData"] !== undefined) out["appData"] = second["appData"];
  return stripUndefined(out);
}

/** What an action method receives: the request, its parameters and the client's state. */
export interface ActionRequest {
  readonly rq: RunActionRq;
  readonly actionId: string;
  readonly parameters: Record<string, unknown>;
  readonly componentState: Record<string, unknown>;
  readonly appState: Record<string, unknown>;
  /** The row a row action / row click carries (`_clickedRow`), as the client sent it. */
  readonly clickedRow?: Record<string, unknown>;
  /** A field action's event: the field, its value, the UI language and how it was set off. */
  readonly event?: FieldActionEvent;
  /** The rows selected in the listing (bulk actions). */
  readonly selectedRows?: unknown[];
  /**
   * The rows selected in the grid field `field` (Java's `HttpRequest.getSelectedRows`). A nested
   * form's action reads its OWN grid's selection by the grid's own name: under the level's path
   * first (`conditions-prices-rates_selected_items`), then under the bare name. With `rowType`
   * each row is rebuilt as that class (its fields named like the row's keys).
   */
  selectedRowsOf<T extends object = Record<string, unknown>>(field: string, rowType?: new () => T): T[];
}

/** The grid a `@button({ forGrid })` method acts on (its bulk bar); undefined for any other. */
function bulkBarGridOf(markers: Record<string, unknown>): string | undefined {
  const b = markers["button"];
  const grid = b && typeof b === "object" ? ((b as Record<string, unknown>)["forGrid"] as string | undefined) : undefined;
  return grid && grid.trim() ? grid.trim() : undefined;
}

/** Whether running the method submits (validates) the form: a @button / @toolbar does, a grid's
 *  bulk-bar button (`forGrid`, acting on its selected rows) does not unless it is also a @toolbar. */
function validates(markers: Record<string, unknown>): boolean {
  if (markers["toolbar"] !== undefined) return true;
  return markers["button"] !== undefined && !bulkBarGridOf(markers);
}

/** The selection of the grid `field` the client sent: under `path` first, then the bare name. */
export function selectedRowsState(state: Record<string, unknown>, field: string, path = ""): unknown {
  if (path) {
    const found = state[`${path}${field}_selected_items`];
    if (found !== undefined && found !== null) return found;
  }
  return state[`${field}_selected_items`];
}

function selectedRowsOf<T extends object>(state: Record<string, unknown>, path: string, field: string, rowType?: new () => T): T[] {
  const raw = selectedRowsState(state, field, path);
  const rows = Array.isArray(raw) ? raw.filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r)) : [];
  if (!rowType) return rows as T[];
  return rows.map((r) => {
    const row = new rowType() as Record<string, unknown>;
    for (const key of Object.keys(row)) if (key in r) row[key] = r[key];
    return row as T;
  });
}

export interface FieldActionEvent {
  fieldId?: string;
  value?: unknown;
  language?: string;
  origin: { trigger: string; controlId?: string; fieldId?: string };
}

export interface SyncHandlerOptions {
  translator?: Translator;
  logger?: Logger;
}

/** Whether a page, or a record of a list, shows the list, in that field when it is named. */
function shows(page: Function, list: Function, field: string | undefined, depth = 4): boolean {
  if (!depth) return false;
  const named = (name: string) => !field || field.replace(/-/g, "").toLowerCase() === name.toLowerCase();
  // the menu of an app shows it too
  for (const m of methodsWith(page, "menuItem")) {
    const { view } = m.markers["menuItem"] as MenuItemOptions;
    if (view && ((view === list && named(m.name)) || shows(view, list, field, depth - 1))) return true;
  }
  const listing = listingTypes(page);
  const records = [crudElementType(page), listing?.row].filter((c) => c !== undefined);
  if (records.length) return field !== undefined && records.some((r) => shows(r, list, field, depth - 1));
  return viewFields(page).some((f) =>
    classesIn(f.type).some((cls) => (cls === list && named(f.name)) || shows(cls, list, field, depth - 1)));
}

/** What a class shows: the classes of its fields, the views of its menu, and the records and filters of a list. A member `asks`
 *  leaves out is not looked at, nor are the records when they are not wanted. */
function shownBy(cls: Function, asks: (member: { name: string; markers: Record<string, unknown> }) => boolean = () => true, records = true): Function[] {
  const items = methodsWith(cls, "menuItem").filter(asks).map((m) => (m.markers["menuItem"] as MenuItemOptions).view);
  const fields = viewFields(cls).filter(asks).flatMap((f) => classesIn(f.type));
  const ofIt = records ? [crudElementType(cls), listingTypes(cls)?.row] : [];
  return [...items, ...ofIt, listingTypes(cls)?.options.filters, ...fields].filter((c) => c !== undefined);
}

const isList = (cls: Function): boolean => crudElementType(cls) !== undefined || listingTypes(cls) !== undefined;

const recordsOf = (list: Function): Function[] => [crudElementType(list), listingTypes(list)?.row].filter((c) => c !== undefined);

/** Those classes and what they show, at any depth, going into the ones `into` says. */
function reachedFrom(classes: Function[], into: (cls: Function) => boolean): Set<Function> {
  const all = new Set<Function>();
  const pending = [...classes];
  for (let next = pending.pop(); next; next = pending.pop()) {
    if (all.has(next)) continue;
    all.add(next);
    if (into(next)) pending.push(...shownBy(next));
  }
  return all;
}

const isNestedIn = (classes: Function[], form: Function): boolean => reachedFrom(classes, (cls) => !isList(cls)).has(form);

const isOfTheRecords = (list: Function, form: Function): boolean => isNestedIn(recordsOf(list), form);

/** The filters of a list are for whoever may open it, whatever closes its records. */
const isOfTheFilters = (list: Function, form: Function): boolean => isNestedIn(filtersOf(list), form);

/** None when they are of the class of its records. */
function filtersOf(list: Function): Function[] {
  const filters = listingTypes(list)?.options.filters;
  return filters === undefined || recordsOf(list).includes(filters) ? [] : [filters];
}

/** The class a field declares, or the one of what it holds. */
function classesIn(type: FieldType): Function[] {
  return type.kind === "class" ? [type.cls] : type.kind === "list" ? classesIn(type.of) : [];
}

/** An id is one segment of an address, whatever is written in it. */
const asSegment = (id: string): string => (/^\.+$/.test(id) ? "|" : id.replace(/[/?#%\\]/g, "|"));

/** Whether the two addresses may be the same one, whatever their parameters are. */
function alike(one: string, other: string): boolean {
  const a = trimSlashes(one).split("/");
  const b = trimSlashes(other).split("/");
  return a.length === b.length && a.every((x, i) => x.startsWith(":") || b[i]!.startsWith(":") || x === b[i]);
}

export class SyncHandler {
  readonly registry: MateuRegistry;
  readonly mapper: Mapper;
  readonly logger: Logger;
  readonly ext: SyncExtensions;
  appMapper?: import("./app.js").AppMapper;
  routes?: import("./yaml.js").RouteRegistry;
  restSources?: import("./restSources.js").RestSourceRegistry;
  /** The deployment's feature flags (FeatureFlags classes in the registry). */
  featureFlags: FeatureFlags[] = [];
  /**
   * The `type: AppShell` definition bound to the root of the mount at `baseUrl` (else the root
   * `""`), or undefined — what presents a YAML-only mount (Java's YamlMounts).
   */
  mountShell: (baseUrl: string) => Json | undefined = () => undefined;
  /** What the authoring plane (`__validate__`, `__preview__`, MCP) reads: the specs and the source catalogue. */
  authoring: import("./authoring/service.js").AuthoringCatalogues = {};
  /** Whether the app exposes its authoring plane (the MCP endpoint is on): `__validate__` is served on sync too. */
  authoringOpen = false;
  /** The live UI sessions, when push is on (`enableAgentPush`). */
  agentPush?: import("./agentPush.js").AgentSessions;

  /** Switches live UI push on: the App says `agentPush: true` and the `_agent-*` actions answer. */
  enableAgentPush(sessions: import("./agentPush.js").AgentSessions): import("./agentPush.js").AgentSessions {
    this.agentPush = sessions;
    this.mapper.agentPushEnabled = true;
    return sessions;
  }

  constructor(registry: MateuRegistry, options: SyncHandlerOptions = {}) {
    this.registry = registry;
    this.mapper = new Mapper({ translator: options.translator });
    this.logger = options.logger ?? consoleLogger;
    this.ext = new SyncExtensions(this);
    this.mapper.embed = (view, hostRoute) => {
      const cls = view.constructor as Function;
      built(view);
      const seeds = isOrchestrator(cls) ? Object.fromEntries([...simpleOwnFields(cls)].map((n) => [n, (view as Json)[n]]).filter(([, v]) => (v ?? "") !== "")) : {};
      if (Object.keys(seeds).length && isEditableView(cls) && classMarker<string>(cls, "ui") !== undefined) {
        // an editable view a page built: an island of its own, that keeps what the page made it about (as a
        // field that holds it does; Java's EmbeddedView)
        const holder = { embedded: view };
        if (vouched(view)) fromServer(holder);
        const field = { name: "embedded", type: { kind: "class", cls }, has: () => false, marker: () => undefined } as unknown as FieldInfo;
        return ((this.mapper.mapOrchestratorField(field, holder, 1) as unknown as Json)["metadata"] as Json)["content"] as Json;
      }
      const island = mapView(this.mapper, cls, view, hostRoute);
      // its page gives it an empty parent: it says so, or the list would be one of its own
      const orphan = isOrchestrator(cls) && !isEditableView(cls) && !!noParent(view, cls, seeds);
      if (Object.keys(seeds).length || orphan) {
        // a list a page built (in a dialog, a composed page) keeps what the page made it about: it travels,
        // sealed, in the list's own state — as a list in a tab has it
        const seal = issue(this.mapper.uploads, cls, `${cls.name}.embedded`, seeds, false, view);
        island["initialData"] = { ...((island["initialData"] as Json | undefined) ?? {}), ...readableState(cls, seeds), [EMBEDDED_MARKER]: true, ...(seal ? { [SEAL_MARKER]: seal } : {}) };
      }
      const page = ((island["children"] as Json[]) ?? [])[0];
      if (page && (page["metadata"] as Json | undefined)?.["type"] === "Page") (page["metadata"] as Json)["noBreadcrumbs"] = true;
      const data = this.lookupLabels(cls, view);
      if (data) island["data"] = data;
      return sealed(this.mapper.uploads, cls, island, undefined, (island["route"] as string | undefined) ?? hostRoute);
    };
  }

  /** The component the request came from: its id ECHOED (empty for a page load = the page). */
  target(rq: RunActionRq | undefined): string {
    return rq?.initiatorComponentId ?? "";
  }

  /** Resolves the micro frontends declared SERVER and the content slots (core/microfrontends.ts). */
  microFrontends?: MicroFrontendServerResolver;
  /** Whether the reserved `__content_slots__` action answers the content slot descriptor. */
  contentSlotsDescriptorEnabled = false;

  /** Development mode: reads again what was read from `specsDirectory`. */
  reloadSpecs: () => void = () => {};
  specsDirectory: string | null = null;
  /** Step-up authentication (`stepUpProviders`, `totpSecrets`, `stepUpSecret`). */
  stepUp: StepUpSettings = { providers: [] };

  async handle(rq: RunActionRq): Promise<Increment> {
    if (rq.actionId === VERIFY_ACTION) {
      const data = { _stepUp: await verifyStepUp(rq, this.stepUp) };
      return increment({ fragments: [{ targetComponentId: rq.initiatorComponentId ?? "", data, action: "Replace" }] });
    }
    try {
      return await withStepUp(rq, this.stepUp, () => this.answer(rq));
    } catch (held) {
      // any other route that loads what does not exist (a view's hydrate)
      if (held instanceof RecordNotFound && (!rq.actionId || rq.actionId === "__load__"))
        return this.notFoundPage(held, trimSlashes(String(rq.route ?? "").split("?")[0]!).split("/").slice(0, -1).join("/"), rq);
      if (!(held instanceof StepUpRequired)) throw held;
      // a held action did not run: the renderer asks the user (the message is for one that cannot)
      return increment({
        commands: [{ targetComponentId: rq.initiatorComponentId ?? "", type: COMMAND, data: held.challenge }],
        messages: [wireMessage({ variant: "warning", position: "middle", title: REQUIRED_TITLE, text: REQUIRED_TEXT, duration: 0 })],
      });
    }
  }

  /** The page for a record that is not there (Java's NotFoundPage), with the way back. */
  notFoundPage(missing: RecordNotFound, baseRoute: string, rq: RunActionRq): Increment {
    const title = missing.heading ?? `${this.mapper.T("Not found")}: ${missing.recordId}`;
    const page = new NotFound({
      id: "not-found",
      title,
      message: this.mapper.T("It may have been deleted, or the link is wrong."),
      backRoute: `/${trimSlashes(baseRoute)}`,
      backLabel: this.mapper.T("Go back"),
    });
    return this.fragmentResponse(title, this.mapper.mapComponent(page) as unknown as Json, rq);
  }

  /** The parameters of the `@ui` route answering the request, when they are the state of the view it is for:
   *  not a list's, nor those of the page around an island. */
  private declaredForTheView(rq: RunActionRq): Record<string, string> {
    const declared = this.registry.pathParams(rq.route);
    const found = Object.keys(declared).length ? this.registry.resolveByPrefix(rq.route) : undefined;
    if (!found || isList(found[0])) return {};
    const named = this.registry.byTypeName(rq.serverSideType);
    return !named || named === found[0] || classMarker(named, "app") !== undefined ? declared : {};
  }

  /** Puts those parameters in the request's state; what the client already holds wins. */
  private addDeclaredParams(rq: RunActionRq): void {
    const state = rq.componentState ?? {};
    const missing = Object.entries(this.declaredForTheView(rq)).filter(([n]) => state[n] === undefined || state[n] === null);
    if (missing.length) rq.componentState = { ...state, ...Object.fromEntries(missing) };
  }

  private async answer(rq: RunActionRq): Promise<Increment> {
    if (rq.actionId === CONTENT_SLOTS_ACTION) return this.contentSlotsResponse();
    // the addresses in their final form, before anything reads them
    rq = { ...rq, route: finalAddress(rq.route), consumedRoute: finalAddress(rq.consumedRoute), serverSideComponentRoute: finalAddress(rq.serverSideComponentRoute) };
    // /hello/../admin, /./admin: a spelling the authored table never matches (so none of the
    // route's access: applies) that the file system resolves all the same — refused, as in Java
    if (hasUnsafeSegments(rq.route)) {
      throw new MateuForbiddenException(`route not allowed for caller: '${String(rq.route).slice(0, 200)}' carries a dot segment or a backslash`);
    }
    // the islands taking part in the host's save: a lazy level's posted state joins the host's
    // under its path before the host is built (Java's HostSaveIslands.mergeLevels)
    rq = mergeLevels(rq, this.registry.byTypeName(rq.serverSideType));
    // a content load relative to the type: UI mount it consumed (route /badge, consumedRoute
    // /gallery) resolves the mount's own route (gallery/badge) — RouteRegistry.mountRelativeRoute
    const absolute = this.routes?.mountRelativeRoute(rq.route, rq.consumedRoute);
    if (absolute !== undefined) rq = { ...rq, route: absolute };
    this.ensureRouteAccess(rq);
    await this.ensureRecordOfAnOpenList(rq);
    const route = rq.route;
    const routing = { route, flags: this.featureFlags, routes: this.routes, registry: this.registry };
    const microFrontends = { pending: false };
    // busy labels are translated like the button labels, through this request's translator
    const translate = (text: string) => this.mapper.T(text);
    const hiddenOf = new Map<Function, Set<string>>();
    const lockedOf = new Map<Function, Set<string>>();
    const known = new Set<Function>(this.typesThatMayRun(rq));
    rq = withOverride({ hiddenOf, lockedOf }, () => this.layoutAccess(rq, known));
    const seen = new Set<Function>();
    const opened = (cls: Function): void => {
      if (seen.has(cls)) return;
      seen.add(cls);
      if (!known.has(cls)) this.openedElsewhere(cls, route);
      // what a class inherits is still kept from the caller: its own files only add to it
      const parent = Object.getPrototypeOf(cls) as Function | null;
      if (parent && parent !== Function.prototype && parent.name) inherit(cls, parent);
    };
    let answer = await withOverride({ restSources: this.restSources, routing, microFrontends, translate, hiddenOf, lockedOf, opened, binding: bindingOf(this.mapper, rq, (at, type) => this.addressAt(at, type)) }, async () => {
      const inc = withBackLinkBreadcrumbs(await keepInboxMessages(this.inboxStore, await this.handleInner(rq), this.push), this.routes, this.registry, route);
      return withRouteParams(inc, this.routes, route, this.registry);
    });
    const messages = answer["messages"] as Json[] | undefined;
    if (messages) answer["messages"] = messages.map(wireMessage);
    this.withReferencedRestSources(answer);
    const request = currentRequest();
    // the REMOTE side: a view other hosts embed declares on its loads whether they may cache it
    if (!rq.actionId || rq.actionId === "__load__") answer = stampFragmentCache(answer, rq.actionId, request, this.fragmentCacheCandidates(rq), this.logger) as Increment;
    // the HOST side: what this server resolves (resolve SERVER, content slots) — never for a
    // PREVIEW, whose tree comes from the request (a previewed island stays client-resolved)
    if (microFrontends.pending) {
      if (this.microFrontends && rq.actionId !== "__preview__") answer = (await this.microFrontends.resolve(answer, request)) as Increment;
      else MicroFrontendServerResolver.forget(answer);
    }
    // an EMBEDDED micro frontend is a block of another page: the window is that page's
    if (rq.embeddedChrome && rq.embeddedChrome.trim()) answer = withoutWindowCommands(answer) as Increment;
    return aimedAtTheInitiator(this.asTheCallerReads(answer), rq.initiatorComponentId ?? "");
  }

  /** The routed view declaring a fragment cache policy: an instance for a method, the class for the decorator. */
  private fragmentCacheCandidates(rq: RunActionRq): unknown[] {
    const cls = this.registry.resolve(rq.serverSideType, rq.route);
    if (!cls) return [];
    if (typeof (cls.prototype as Record<string, unknown>)?.["fragmentCachePolicy"] === "function") {
      try {
        return [new (cls as new () => object)()];
      } catch {
        return [];
      }
    }
    return [cls];
  }

  /** `__content_slots__`: every content slot of the application, served only when enabled. */
  private contentSlotsResponse(): Increment {
    if (!this.contentSlotsDescriptorEnabled) {
      throw new MateuForbiddenException(`${CONTENT_SLOTS_ACTION} is served only with contentSlotsDescriptorEnabled (MATEU_CONTENT_SLOTS_DESCRIPTOR_ENABLED)`);
    }
    return increment({ appData: { [CONTENT_SLOTS_KEY]: contentSlotDescriptor(this.registry.contentSlots.values()) } });
  }

  private async handleInner(rq: RunActionRq): Promise<Increment> {
    // the running tasks of this caller (LongTask): cancel, list, the state of one (sync endpoint)
    const identity = currentRequest().identity ?? null;
    if (rq.actionId === progress.CANCEL_ACTION) return progress.cancel(stringOrUndefined(rq.parameters?.["taskId"]), identity);
    if (rq.actionId === progress.TASKS_ACTION) return progress.listTasks(rq.parameters?.["taskIds"], identity);
    if (rq.actionId === progress.RESUME_ACTION) return progress.snapshot(stringOrUndefined(rq.parameters?.["taskId"]), identity);
    // the idle warning's keep-alive and the live-updates stream are app-level (Java's
    // KeepAliveActionRunner / LiveUpdatesActionRunner; the stream itself is the SSE endpoint's)
    if (rq.actionId === "_keep-alive") {
      const app = this.registry.resolve(rq.serverSideType, undefined) ?? this.registry.appType;
      const proto = (app as { prototype?: { keepAlive?: unknown } } | undefined)?.prototype;
      if (app && typeof proto?.keepAlive === "function") (new (app as new () => KeepAliveHandler)()).keepAlive();
      return increment();
    }
    if (rq.actionId === presence.ACTION_ID) return this.presenceAction(rq);
    // remote push: the phone registers or forgets its token, whatever the type and route
    if (rq.actionId && PUSH_ACTIONS.includes(rq.actionId)) {
      const headers = Object.entries(currentRequest().headers ?? {});
      const session = headers.find(([name]) => name.toLowerCase() === "x-session-id")?.[1];
      const owner = pushOwner(currentRequest().identity?.name, session);
      return pushAction(rq.actionId, rq.parameters ?? {}, this.target(rq), this.pushSender !== undefined, this.pushTokenStore, owner);
    }
    if (rq.actionId === "_live-updates") {
      return increment({ commands: Object.entries(LiveHeaderValues.current()).map(([id, value]) => ({ targetComponentId: "ux_main", type: "UpdateHeaderValue", data: { id, value } })) });
    }
    this.addDeclaredParams(rq);
    const routed = await this.ext.before(rq);
    if (routed) return routed;
    const type = this.registry.resolve(rq.serverSideType, rq.route);
    if (!type) {
      observability.notFound();
      return this.error(`Route not found: ${rq.route ?? ""}`);
    }
    return this.handleView(type, rq);
  }

  async handleView(type: Function, rq: RunActionRq, options: MapViewOptions = {}): Promise<Increment> {
    this.ensureClassAccess(type);
    const special = await this.ext.forType(type, rq);
    if (special) return special;
    const instance = this.newInstance(type);
    this.bindState(instance, rq.componentState);
    // an archetype whose data depends on the inbound request (Python's `http_request`)
    const bind = (instance as { mateuBindRequest?: (rq: RunActionRq) => void }).mateuBindRequest;
    if (typeof bind === "function") bind.call(instance, rq);
    if (!rq.actionId) return this.render(type, instance, rq, options);
    return this.runAction(type, instance, rq, options);
  }

  /**
   * The catalogue entries a response names by `ref`: a page served with NO app shell never gets the
   * app's catalogue (it rides the App), so a by-ref call could not be resolved in the browser.
   */
  private withReferencedRestSources(answer: Increment): void {
    if (!this.restSources) return;
    const { refs, carries } = referencedSourceNames(answer);
    if (carries || !refs.size) return;
    const entries = this.restSources.wire(refs);
    if (entries.length) answer["restSources"] = entries;
  }

  newInstance(type: Function): object {
    return new (type as new () => object)();
  }

  /**
   * A route's `access:` (its own and its ancestors') refuses the request, and a view class bound by
   * routes is reachable only when one of THEM is, whatever route the request names it at (Java's
   * `YamlUidlLoader.guard`, Python's `_guard_yaml_access`).
   */
  private ensureRouteAccess(rq: RunActionRq): void {
    const routes = this.routes;
    if (!routes) return;
    if (routes.problem) refuseUnreadable(routes.problem, this.logger);
    const authorized = (g: AccessGate | undefined) => this.mapper.authorized(g);
    const refusing = rq.route === null || rq.route === undefined ? undefined : routes.refusingEntry(rq.route, authorized) ?? routes.refusingByDefinition(rq.route, authorized);
    if (refusing) this.refuseRoute(`route '${refusing.route}' declares access: the caller does not satisfy`);
    for (const type of this.typesThatMayRun(rq)) {
      const bound = routes.foreignBindingsOf((viewModel) => this.registry.byTypeName(viewModel) === type, rq.route, authorized, this.registry.routesOf(type), this.hasDefinition);
      if (bound && !bound.some((at) => !routes.refusingEntry(at, authorized))) {
        this.refuseRoute(`${typeName(type)} is bound by routes the caller may not reach (${bound.join(", ")})`);
      }
    }
  }

  /** Whether the caller may open record `id` of a list. Only the addresses the application gives the list
   *  count, never the one a request says: the ones the routes file or its `@ui` gives it, and one of them has
   *  to open the record. When it has none, no closed address may hang from the page that shows it.
   *  `baseRoute` only fills the parameters of an address. */
  recordReachable(list: Function, baseRoute: string, id: string, edits = false): boolean {
    const routes = this.routes;
    if (!routes) return true;
    const reachable = (at: string) => !routes.refusingEntry(at, (g) => this.mapper.authorized(g));
    const closed = this.closedRoutes();
    if (!closed.length) return true;
    const opens = (at: string, id: string): boolean => {
      const pattern = trimSlashes(at);
      if (pattern.includes(":")) {
        const here = trimSlashes(baseRoute).split("/").slice(0, pattern.split("/").length).join("/");
        if (alike(pattern, here)) return reachable(`${here}/${id}`);
        if (closed.some((e) => alike(e.route, `${pattern}/${id}`))) return false;
      }
      return reachable(`${pattern}/${id}`);
    };
    const own = this.addressesOf(list);
    const names = [...new Set([id, asSegment(id)])].flatMap((name) => (edits ? [name, `${name}/edit`] : [name]));
    if (own.length) return own.some((at) => names.every((name) => opens(at, name)));
    return !closed.some((e) => names.some((name) => this.isOf(e, list, name)));
  }

  /** The addresses the routes file and its `@ui` give a list. Where an app serves it is not one of them. */
  private addressesOf(list: Function): string[] {
    const own = (this.routes?.entries ?? []).filter((e) => e.viewModel === typeName(list)).map((e) => e.route);
    return [...own, ...this.registry.routesOf(list).slice(0, 1)];
  }

  /** Whether the caller may open one of its records: any other, or one with an address of its own. */
  private opensSomeRecord(list: Function): boolean {
    const named = (this.routes?.entries ?? []).flatMap((e) => trimSlashes(e.route ?? "").split("/")).filter((id) => id && !id.startsWith(":") && id !== "new" && id !== "edit");
    return [...new Set(["any-other", ...named])].some((id) => this.recordReachable(list, "", id));
  }

  /** Refuses the caller a create when the address for it (`recs/new`) is closed to them. */
  ensureMayCreate(list: Function, baseRoute: string): void {
    const closed = this.closedRoutes().filter((e) => trimSlashes(e.route).split("/").pop() === "new");
    const opens = (at: string): boolean => {
      const pattern = trimSlashes(at);
      const here = trimSlashes(baseRoute).split("/").slice(0, pattern.split("/").length).join("/");
      return !closed.some((e) => alike(e.route, `${alike(pattern, here) ? here : pattern}/new`));
    };
    const own = this.addressesOf(list);
    const open = own.length ? own.some(opens) : !closed.some((e) => this.isOf(e, list, "new"));
    if (!open) this.refuseRoute(`creating in ${typeName(list)} declares access: the caller does not satisfy`);
  }

  /** The entries of the routes file whose address is closed to the caller. */
  private closedRoutes(): RouteEntry[] {
    const routes = this.routes;
    return routes ? routes.entries.filter((e) => e.route && routes.refusingEntry(e.route, (g) => this.mapper.authorized(g))) : [];
  }

  /** Whether a closed address is the one of record `id` of a list nobody gives an address: it hangs from the page
   *  that shows the list (`guests/:guest/rooms/:id`, where the guest's page shows `rooms`) and opens no page of
   *  its own. */
  private isOf(entry: RouteEntry, list: Function, id: string): boolean {
    const segments = trimSlashes(entry.route).split("/");
    const length = id.split("/").length;
    if (entry.viewModel || entry.layout || !alike(segments.slice(-length).join("/"), id) || this.registry.resolve(null, entry.route)) return false;
    const at = segments.slice(0, -length);
    for (let n = at.length; n >= 0; n--) {
      const prefix = at.slice(0, n).join("/");
      const page = this.registry.resolve(null, prefix) ?? this.registry.byTypeName(this.routes?.match(prefix)?.entry.viewModel);
      if (page && shows(page, list, n < at.length ? at[at.length - 1] : undefined)) return true;
    }
    return false;
  }

  /** Whether an address closed to the caller says something of the records of a list. */
  private closesRecordsOf(list: Function): boolean {
    const lists = this.addressesOf(list).map((at) => trimSlashes(at).split("/"));
    return this.closedRoutes().some((e) => {
      const segments = trimSlashes(e.route).split("/");
      return lists.length
        ? lists.some((at) => alike(segments.slice(0, at.length).join("/"), at.slice(0, segments.length).join("/")))
        : [1, 2].some((n) => this.isOf(e, list, segments.slice(-n).join("/")));
    });
  }

  /** `find` gives the record the list has under an id, `idOf` its own: a store may find record 7 under 07.
   *  `stored`: only a record that is there counts. */
  async ensureRecordReachable(
    list: Function, baseRoute: string, ids: (string | undefined)[], how: { edits?: boolean; stored?: boolean; find?: (id: string) => unknown; idOf?: (record: object) => unknown } = {},
  ): Promise<void> {
    if (!this.closesRecordsOf(list)) return;
    const refuse = () => this.refuseRoute(`a record of ${typeName(list)} declares access: the caller does not satisfy`);
    for (const id of ids) {
      if (!id) continue;
      if (!how.stored && !this.recordReachable(list, baseRoute, id, how.edits)) refuse();
      let real: unknown;
      try {
        const record = await how.find?.(id);
        if (record && !this.recordReachable(list, baseRoute, id, how.edits)) refuse();
        real = record && typeof record === "object" ? (how.idOf ?? ((r) => (r as Record<string, unknown>)["id"]))(record) : undefined;
      } catch (failure) {
        if (failure instanceof MateuForbiddenException) throw failure;
        real = undefined; // the same call, or the write, fails next
      }
      if (real !== undefined && real !== null && real !== "" && !this.recordReachable(list, baseRoute, String(real), how.edits)) refuse();
    }
  }

  /** A record's page runs a method of the application: every id the request names has to be of a record the
   *  caller may open. One that names none is a new record's form (`ofAForm`), or nobody knows which it is. */
  async ensurePageReachable(
    list: Function, baseRoute: string, id: string | undefined, isNew: boolean, ofAForm: boolean, rq: RunActionRq,
    how: { find: (id: string) => unknown; idOf?: (record: object) => unknown },
  ): Promise<void> {
    if (!this.closesRecordsOf(list)) return;
    const initiator = rq.parameters?.["initiatorState"] as Record<string, unknown> | undefined;
    const named = [id, rq.parameters?.["id"], rq.componentState?.["id"], rq.componentState?.["_recordId"], initiator?.["id"], initiator?.["_recordId"]];
    const ids = named.filter((i) => i !== undefined && i !== null && String(i).trim() !== "").map(String);
    if (!isNew && !ids.length && !ofAForm) this.refuseRoute(`nothing says which record of ${typeName(list)} it is`);
    if (isNew || !ids.length) this.ensureMayCreate(list, baseRoute);
    // the id a new one is going to have
    await this.ensureRecordReachable(list, baseRoute, ids, { ...how, stored: isNew });
  }

  /** A request may name a class that some list declares as a part of itself (its records', its filters', or one nested
   *  in them) when it is registered: having no page of its own, it is judged by those lists. When one of them is closed
   *  to the caller, by an address or by a role on its class, another has to open the record to them, or be open to them
   *  when it is of its filters; or, unless an address closes the very class of the records, a page they may open has to
   *  show the class.
   *  A list is judged too, when it is only within others (inside a record, at any depth): with nothing of those open to
   *  the caller, something else open to them has to show it.
   *  What a method returns has no type here: a form that only a method returns needs a role on its own class. */
  private async ensureRecordOfAnOpenList(rq: RunActionRq): Promise<void> {
    const registered = this.registry.byTypeName(rq.serverSideType ?? "");
    // the form of a lazy tab goes by the page that holds it, registered or not
    const form = registered ?? levelIsland(this.registry, rq.route, rq.serverSideType);
    if (!form || this.isAPage(form)) return;
    const known = this.knownLists();
    const lists = isList(form) ? [] : known.filter((list) => isOfTheRecords(list, form) || isOfTheFilters(list, form));
    const granted = (cls: Function) => this.mapper.authorized(classMarker<AccessGate>(cls, "eyesOnly"));
    const closes = (list: Function) => !granted(list) || (isOfTheRecords(list, form) && this.closesRecordsOf(list)) || (isOfTheFilters(list, form) && !this.mayOpen(list));
    const isWhollyClosed = (list: Function) => !granted(list) || !this.mayOpen(list);
    const opensNone = (list: Function) => isWhollyClosed(list) || !this.opensSomeRecord(list);
    const pages = () => this.registry.classes().filter((cls) => this.isAPage(cls));
    const within = (!registered && !isList(form) && pages().some((page) => this.within(page).has(form))) || known.some((list) => list !== form && ((reachedFrom(recordsOf(list), () => true).has(form) && opensNone(list))
      || (reachedFrom(filtersOf(list), () => true).has(form) && isWhollyClosed(list))));
    if (!within && !lists.some(closes)) return;
    const asks = (member: { markers: Record<string, unknown> }) => this.mapper.authorized(member.markers["eyesOnly"] as AccessGate | undefined);
    // what the pages they may open show: classes, also when it is a record of a list, and what is in no list
    const theirs = new Set<Function>();
    const shown = new Set<Function>();
    const look = (cls: Function, ofAList: boolean): void => {
      const seen = ofAList || isList(cls) ? theirs : shown;
      if (seen.has(cls) || !granted(cls)) return;
      seen.add(cls);
      const kept = this.keptFromTheCaller(cls, rq.route);
      shownBy(cls, (member) => asks(member) && !kept.includes(member.name), !isList(cls) || !opensNone(cls)).forEach((next) => look(next, ofAList || isList(cls)));
    };
    pages().filter((page) => this.mayOpen(page)).forEach((page) => look(page, false));
    const seen = theirs.has(form) || shown.has(form);
    if (within && !seen) this.refuseRoute(`nothing open to the caller shows ${typeName(form)}`);
    if (isList(form)) return;
    const byAddress = lists.some((list) => recordsOf(list).includes(form) && this.closesRecordsOf(list));
    if (!byAddress && shown.has(form)) return;
    const opens = async (list: Function): Promise<boolean> => {
      const crud = crudElementType(list) ? (new (list as new () => { get(id: string): unknown; idOf(record: object): unknown })()) : undefined;
      try {
        await this.ensurePageReachable(list, "", undefined, false, (rq.actionId ?? "").startsWith(NESTED_ACTION_PREFIX), rq, { find: (id) => crud?.get(id), idOf: crud && ((record) => crud.idOf(record)) });
        return true;
      } catch (failure) {
        if (!(failure instanceof MateuForbiddenException)) throw failure;
        return false;
      }
    };
    for (const list of lists.filter((one) => theirs.has(one))) {
      if (isOfTheFilters(list, form) && this.mayOpen(list)) return;
      if (!isOfTheRecords(list, form)) continue;
      if (await opens(list)) return;
    }
    this.refuseRoute(`no list opens this ${typeName(form)} to the caller`);
  }

  private isAPage(cls: Function): boolean {
    return this.addressesThatOpen(cls).length > 0;
  }

  /** Whether one of the addresses of a class is open to the caller, or it has none. */
  private mayOpen(cls: Function): boolean {
    const own = this.addressesThatOpen(cls);
    return !own.length || own.some((at) => !this.routes?.refusingEntry(at, (g) => this.mapper.authorized(g)));
  }

  /** The addresses of a class. Where an app serves it is not one of them: it is closed there too. */
  private addressesThatOpen(cls: Function): string[] {
    const own = this.registry.routesOf(cls).slice(0, 1);
    return this.routes?.bindingsOf((viewModel) => this.registry.byTypeName(viewModel) === cls, own) ?? own;
  }

  private readonly holds = new Map<Function, Set<Function>>();

  /** Everything a class shows, at any depth. */
  private within(cls: Function): Set<Function> {
    let all = this.holds.get(cls);
    if (!all) this.holds.set(cls, (all = reachedFrom(shownBy(cls), () => true)));
    return all;
  }

  private knownLists(): Function[] {
    return [...new Set(this.registry.classes().flatMap((cls) => [cls, ...this.within(cls)]))].filter(isList);
  }

  /** Whether a route has a definition of its own (set by `createSyncHandler`). */
  hasDefinition: (route: string) => boolean = () => false;

  /** Notes what the YAML of a class another page shows keeps from the caller (set by `createSyncHandler`). */
  openedElsewhere: (cls: Function, route: string | null | undefined) => void = () => undefined;
  /** The members of a page that its files, and those of what it extends, hide from the caller or refuse them to run. */
  keptFromTheCaller: (page: Function, route: string | null | undefined) => string[] = () => [];

  /** What the YAML layouts of the classes a request may run say of its caller (set by `createSyncHandler`). */
  layoutAccess: (rq: RunActionRq, types: Set<Function>) => RunActionRq = (rq) => rq;

  private refuseRoute(why: string): never {
    throw new MateuForbiddenException(`route refused: ${why}`);
  }

  /** The view classes a request may run: the one it names, and the one its route answers with. */
  private typesThatMayRun(rq: RunActionRq): Set<Function> {
    const out = new Set<Function>();
    const named = this.registry.byTypeName(rq.serverSideType ?? "");
    if (named) out.add(named);
    const answers = entryOf(this.routes, rq.route, rq.serverSideType, !!named && isOrchestrator(named))?.entry.viewModel;
    const routed = answers ? this.registry.byTypeName(answers) : named ? undefined : this.registry.resolve(undefined, rq.route) ?? this.registry.resolveByPrefix(rq.route)?.[0];
    if (routed) out.add(routed);
    return out;
  }

  ensureClassAccess(type: Function): void {
    if (!this.mapper.authorized(classMarker<AccessGate>(type, "eyesOnly"))) {
      throw new MateuForbiddenException(`view ${typeName(type)} denied by class-level eyesOnly`);
    }
  }

  // ── State ─────────────────────────────────────────────────────────────────────────────────

  mayWrite(f: FieldInfo, owner: Function): boolean {
    return mayWriteField(f, owner);
  }

  /** Binds the request's state to `instance`: through `pageScope.bind`, where what a page says its lists
   *  are about is decided. `record`, `fixed`: see there. `saves`: it is what a save stores. */
  bindState(instance: object, state: Record<string, unknown> | null | undefined, how: { record?: boolean; saves?: "new" | "edit"; fixed?: Json } = {}): void {
    withOverride({ bindsPage: !how.record, saves: how.saves, logger: this.logger }, () => bind(this.writer, instance, state, how));
  }

  private readonly writer: Writer = {
    values: (instance, state, put) => this.bindValues(instance, state, put),
    hook: (instance) => this.hydrated(instance),
  };

  /** `record`, about to be saved, under the parent the list `cls` is of: what its page sealed, or its route
   *  says (`cust/:bookingId/orders`), whatever the record's form does. */
  underParent(cls: Function, record: object, rq: RunActionRq, stored: boolean): void {
    const own = new Set(viewFields(cls).map((f) => f.name));
    const address = Object.fromEntries(Object.entries(currentRequest().binding?.address ?? {}).filter(([n]) => own.has(n)));
    const parent: Json = { ...address, ...scopeValuesFor(cls), ...sealedScope(fixedScope(this.mapper.uploads, cls, rq)) };
    // the parent's id (`cust/:id/orders`) is never the record's own
    delete parent["id"];
    // the parent of one that has it already is not to be changed by opening it under another; a zero or an empty text
    // is one too, but in a record that is new
    const has = record as Json;
    const put = new Set(viewFields(record.constructor).map((f) => f.name).filter((name) => (stored ? has[name] === null || has[name] === undefined : declaresNothing(has[name]))));
    if (Object.keys(parent).length) this.bindValues(record, parent, put);
  }

  /** The page's own hook, once its state is bound. */
  private hydrated(instance: object): void {
    const hook = (instance as { onHydrated?: () => void }).onHydrated;
    if (typeof hook === "function") hook.call(instance);
  }

  /** The values of ONE object: only for `bindState` and what it nests. */
  private bindValues(instance: object, state: Record<string, unknown>, put: Set<string> = new Set(), shut: Set<string> = new Set()): void {
    const cls = instance.constructor as Function;
    const target = instance as Record<string, unknown>;
    const into = (one: object, raw: Json, kept: Set<string>): void => {
      this.bindValues(one, raw, undefined, kept);
      this.hydrated(one);
    };
    const nameOf = (f: FieldInfo): string => this.mapper.T(f.marker<string>("label") ?? humanize(f.name));
    bindEach(viewFields(cls), (f, within) => {
      // what the server itself put in the state is written whatever a definition file says of it
      if (shut.has(f.name) || !(this.mayWrite(f, cls) || (put.has(f.name) && openedByItsClass(f, cls)))) return;
      if (f.type.kind === "component") return;
      // a list (or an editable view) the page embeds is an island: the page says what it is about, and
      // the island posts its own requests — nothing of it comes from the page's
      if (isSubresource(f) || isOrchestrator(fieldClass(f))) return;
      if (f.type.kind === "class") {
        const current = target[f.name] as object | null | undefined;
        const [incoming, which] = saidOf(this.mapper, f, current, state, nestedStateOf(state, f.name));
        const another = which === "another" ? made(f.type.cls) : null;
        if (which === "only its id")
          throw new UserFacingException(`${nameOf(f)} can't be changed by its id alone: what the form shows of it is of another one.`);
        if (which === "half") refuseHalf(this.mapper, f, current, nameOf(f));
        if (which === "none") target[f.name] = null;
        else if (another && incoming) {
          refuseHalf(this.mapper, f, current, nameOf(f));
          refusePart(this.mapper, f, current, incoming, nameOf(f));
          whetherChosen(true, () => into(another, incoming, new Set()));
          target[f.name] = another;
        } else if (incoming) {
          // the empty form of an object that is not there: it is still not there
          if (!current && saysNothing(this.mapper, incoming, f.type.cls)) return;
          const copy = current ? copyOf(current) : made(f.type.cls);
          if (copy) {
            whetherChosen(within, () => into(copy, incoming, fixedIn(copy.constructor, !current, true)));
            target[f.name] = copy;
          }
        }
        return;
      }
      if (!(f.name in state) || isRowActionType(f.type)) return; // a row's buttons are the server's
      const raw = state[f.name];
      const rowType = this.mapper.gridRowType(f);
      if (rowType) {
        if (Array.isArray(raw)) {
          const inPlace = editedInPlace(this.mapper, f);
          // a row added to a grid edited in place and left as it came is not a row
          const posted = raw.filter((r): r is Json => r && typeof r === "object" && !(inPlace && isBlankRow(r)));
          target[f.name] = laidRows(this.mapper, posted, target[f.name], f.type, rowType, nameOf(f), into);
        }
        return;
      }
      if (raw === null || (typeof raw === "string" && raw.trim() === "" && f.type.kind !== "string")) {
        target[f.name] = null;
        return;
      }
      const listsOfObjects = f.type.kind === "list" && f.type.of.kind === "list";
      if (typeof raw === "object" && (listsOfObjects || keeps(this.mapper, f.type, target[f.name]) || ofOtherClass(f.type, target[f.name]))) {
        target[f.name] = laid(this.mapper, raw, f.type, target[f.name], nameOf(f), into);
        return;
      }
      const value = fromWire(f.type, raw, target[f.name]);
      if (value !== undefined) target[f.name] = value;
    });
  }

  // ── Rendering ─────────────────────────────────────────────────────────────────────────────

  async render(type: Function, instance: object, rq: RunActionRq, options: MapViewOptions = {}): Promise<Increment> {
    const route = rq.consumedRoute !== undefined && rq.consumedRoute !== null ? rq.consumedRoute : "_empty";
    const composed = !options.layoutOverride && (isTreeSupplier(instance) || inferredTree(type, instance) !== undefined);
    const view = mapView(this.mapper, type, instance, route, options);
    // a lazy tab's level island is a block of the host page: it does not name the window
    const namesWindow = !currentRequest().levelIsland && (!composed || ownMarker(type, "title") !== undefined);
    const out = this.fragmentResponse(this.mapper.T(recordTitle(type, instance)), view, rq, this.lookupLabels(type, instance), namesWindow);
    // the commands the page answers with every render, after its window title (Java's
    // CommandMapper: CommandSupplier.commands)
    const commands = supplier<() => UICommand[] | null>(instance, "commands");
    if (commands) {
      const t = this.target(rq);
      out["commands"] = [...((out["commands"] as Json[]) ?? []), ...(commands() ?? []).map((c) => c.toWire(t))];
    }
    return out;
  }

  /** The path parameters of the request's route, where the type it names is mounted. */
  addressOf(rq: RunActionRq | undefined): Json {
    return this.addressAt(rq?.route, rq?.serverSideType);
  }

  private addressAt(route: string | null | undefined, type: string | null | undefined): Json {
    const cls = this.registry.byTypeName(type ?? "");
    const match = entryOf(this.routes, route, type, !!cls && isOrchestrator(cls));
    return match ? { ...match.pathParams, ...((match.entry.fixedParams as Json | undefined) ?? {}) } : this.registry.pathParams(route);
  }

  fragmentResponse(title: string, component: Json, rq: RunActionRq | undefined, data?: Json, withTitleCommand = true, flatten = true): Increment {
    const t = this.target(rq);
    // a page with the seal of what the server says its lists are about (`pageScope`)
    const cls = component["type"] === "ServerSide" && component["initialData"] ? this.registry.byTypeName(component["serverSideType"] as string) : undefined;
    component = sealed(this.mapper.uploads, cls, component, this.addressOf(rq), rq?.route);
    const initial = component["initialData"] as Json | undefined;
    const state = component["type"] === "ServerSide" && initial && Object.keys(initial).length ? (flatten ? flattenState({ ...initial }) : { ...initial }) : undefined;
    return increment({
      commands: withTitleCommand ? [{ targetComponentId: t, type: "SetWindowTitle", data: title }] : [],
      fragments: [stripUndefined({ targetComponentId: t, component, state, data, action: "Replace" })],
    });
  }

  /** The display labels of reference fields whose value is set (LookupLabelSupplier), nested forms' too. */
  lookupLabels(cls: Function, instance: object): Json | undefined {
    type Host = { label?: (field: string, id: unknown) => string | null | undefined; options?: (field: string) => unknown[] | null };
    let data: Json | undefined;
    const view = instance as Host;
    const all = [...viewFields(cls).map((field) => ({ prefix: "", owner: instance, field })), ...nestedLookupValues(this.mapper, cls, instance)];
    for (const { prefix, owner, field: f } of all) {
      // what the caller may not read has neither a value nor a label here, as in the state
      if (!this.mapper.permitted(f)) continue;
      const value = (owner as Json)[f.name];
      if (value === null || value === undefined || value === "" || !f.has("lookup")) continue;
      const id = prefix + f.name;
      const many = Array.isArray(value);
      const options: Json[] = [];
      // as with the search: what the object holding the field says, or else the view for its whole id
      const askers = [{ host: owner as Host, name: f.name }, ...(prefix ? [{ host: view, name: id }] : [])];
      const labelled = askers.some(({ host }) => typeof host.label === "function");
      for (const one of many ? (value as unknown[]) : [value]) {
        let label: string | null | undefined;
        for (const [i, { host, name }] of askers.entries()) {
          if (label !== null && label !== undefined) break;
          label = typeof host.label === "function" ? host.label(name, one) : undefined;
          if (label !== null && label !== undefined) break;
          const offered = i === 0 ? this.mapper.fieldOptions(f, owner) : (host.options?.(name) ?? []).map((o) => this.mapper.asOption(o));
          label = offered.find((x) => x["value"] === String(one))?.["label"] as string | undefined;
        }
        // a nested field with nothing to call it by gets no data: the control shows the id as it is
        if ((label === null || label === undefined) && !labelled && !prefix) label = String(one);
        if (label !== null && label !== undefined) options.push({ value: String(one), label });
      }
      if (!options.length) continue;
      data = data ?? {};
      const label = options.map((o) => o["label"]).join(", ");
      data[id] = { searchSignature: many ? "xxxx" : label, pageSize: 1, pageNumber: 0, totalElements: 1, content: options };
      data[id + "-label"] = label;
    }
    return data;
  }

  error(text: string): Increment {
    return increment({ messages: [Message.error(text).toWire()] });
  }

  // ── Actions ───────────────────────────────────────────────────────────────────────────────

  /** `nestedPath`: the path of the nested form whose action runs (`conditions-prices-`), or "".
   *  `grid`: a bulk-bar action's grid, whose selected rows become `selectedRows`. */
  actionRequest(rq: RunActionRq, nestedPath = "", grid?: string): ActionRequest {
    const parameters = rq.parameters ?? {};
    const clicked = parameters["_clickedRow"];
    const componentState = rq.componentState ?? {};
    return {
      rq,
      selectedRows: grid ? selectedRowsOf(componentState, nestedPath, grid) : undefined,
      actionId: rq.actionId ?? "",
      parameters,
      componentState,
      selectedRowsOf: (field, rowType) => selectedRowsOf(componentState, nestedPath, field, rowType),
      appState: rq.appState ?? {},
      clickedRow: clicked && typeof clicked === "object" ? (clicked as Record<string, unknown>) : undefined,
      event: {
        fieldId: typeof parameters["_fieldId"] === "string" ? (parameters["_fieldId"] as string) : undefined,
        value: parameters["_value"],
        language: typeof parameters["_language"] === "string" ? (parameters["_language"] as string) : undefined,
        origin: {
          trigger: ["click", "shortcut", "trigger", "event", "agent", "system"].includes(rq.origin?.kind ?? "") ? rq.origin!.kind! : "unknown",
          controlId: rq.origin?.controlId,
          fieldId: rq.origin?.fieldId,
        },
      },
    };
  }

  /** The method an action id may invoke: marked as an action, or advertised by the view. */
  resolveAction(type: Function, actionId: string, advertised: () => Set<string>): ((...a: unknown[]) => unknown) | undefined {
    if (!actionId || actionId.startsWith("_")) return undefined;
    const proto = (type as unknown as { prototype: Record<string, unknown> }).prototype;
    for (let p: Record<string, unknown> | null = proto; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
      for (const name of Object.getOwnPropertyNames(p)) {
        if (name === "constructor" || camelCase(name) !== actionId) continue;
        const fn = p[name];
        if (typeof fn !== "function") continue;
        const markers = methodMarkers(type, name) ?? {};
        if (["action", "button", "toolbar", "fab"].some((m) => markers[m] !== undefined)) return fn as (...a: unknown[]) => unknown;
        if (advertised().has(actionId)) return fn as (...a: unknown[]) => unknown;
        return undefined;
      }
    }
    return undefined;
  }

  /**
   * Refuses the call when the caller does not satisfy the method's `@eyesOnly` or
   * `@disabledUnless` — every path that runs a method the wire names checks it right before
   * running it (Java's ActionMethods.checkAccess), whatever the client drew.
   */
  ensureMayInvoke(markers: Record<string, unknown> | undefined, actionId: string): void {
    if (!this.mapper.authorized(markers?.["eyesOnly"] as AccessGate) || !this.mapper.authorized(markers?.["disabledUnless"] as AccessGate)) {
      throw new MateuForbiddenException(`action '${actionId}' denied`);
    }
  }

  advertisedIds(type: Function, instance: object): Set<string> {
    const ids = new Set<string>();
    for (const f of viewFields(type)) {
      const sel = f.marker<{ method: string }>("onRowSelected");
      if (sel) ids.add(camelCase(sel.method));
    }
    for (const id of triggeredActionIds(type)) ids.add(id);
    const refresh = (type as unknown as { mateuRefresh?: { actionId: string } }).mateuRefresh;
    if (refresh) ids.add(refresh.actionId);
    for (const id of builtInActionIds(type)) ids.add(id);
    // the buttons a listing supplies for its toolbar may name its methods
    if (instance instanceof ListingBase) {
      const supplied = (instance as { toolbar?: () => Component[] }).toolbar?.() ?? [];
      for (const b of supplied) ids.add(String(this.mapper.formButton(b)["actionId"]));
    }
    const appActions = (instance as { appActions?: () => { actionId: string | null; children?: unknown[] }[] }).appActions;
    if (typeof appActions === "function") {
      const walk = (list: { actionId: string | null; children?: unknown[] }[]) => {
        for (const a of list ?? []) {
          if (a.actionId) ids.add(a.actionId);
          if (a.children) walk(a.children as { actionId: string | null; children?: unknown[] }[]);
        }
      };
      walk(appActions.call(instance));
    }
    const inferred = isTreeSupplier(instance) ? undefined : inferredTree(type, instance);
    if (isTreeSupplier(instance) || inferred) {
      try {
        walkIds(inferred ?? (instance as { component(): unknown }).component(), ids);
      } catch {
        /* a tree that cannot be built advertises nothing */
      }
    }
    return ids;
  }

  async runAction(type: Function, instance: object, rq: RunActionRq, options: MapViewOptions = {}, rewrite?: (result: unknown) => Promise<Increment | undefined>): Promise<Increment> {
    const actionId = rq.actionId ?? "";
    const rowsAnswer = this.runRowAction(type, rq);
    if (rowsAnswer) return rowsAnswer;
    if (actionId.startsWith(NESTED_ACTION_PREFIX)) return this.runNestedAction(type, instance, rq, options);
    if (actionId.startsWith("fieldaction-")) return this.runFieldAction(type, instance, instance, actionId, rq, options);
    const ext = await this.ext.action(type, instance, rq, options);
    if (ext) return ext;
    if (isLookupSearch(actionId)) return answerLookup(this, rq, instance);
    if (actionId.startsWith(ROW_ACTION_PREFIX) && rowLists(type).length) return this.runFormRowAction(type, instance, rq, options);
    const fn = this.resolveAction(type, actionId, () => this.advertisedIds(type, instance));
    if (!fn) {
      this.logger.warn(`Unknown action '${actionId.slice(0, 120)}' on ${typeName(type)}`);
      throw new MateuForbiddenException(`no such action '${actionId}' on ${typeName(type)}`);
    }
    const name = Object.getOwnPropertyNames(Object.getPrototypeOf(instance)).find((n) => camelCase(n) === actionId) ?? actionId;
    const markers = methodMarkers(type, name) ?? {};
    this.ensureMayInvoke(markers, actionId);
    const grid = bulkBarGridOf(markers);
    ensureEnabled(instance, markers, actionId, rq, grid);
    const islands = validates(markers) ? hostSaveIslands(type, rq) : [];
    holdIslands(islands);
    // the action passed every check it is subject to
    aboutToRun(type, markers, actionId);
    if (validates(markers)) {
      const broken = formViolations(this.mapper, type, instance);
      if (broken.length) throw new UserFacingException(describeViolations(broken), VALIDATION_TITLE);
      // the islands taking part in the host's save save first, each with the state it posted; a
      // refusal stops the host's action here
      await saveHostSaveIslands(this, islands, rq);
    }
    const result = await fn.call(instance, this.actionRequest(rq, "", grid));
    const rewritten = await rewrite?.(result);
    if (rewritten) return rewritten;
    return this.afterAction(type, instance, rq, result, options);
  }

  /** A row button of one of the form's own lists: the method the rows, as the server builds them, have a
   *  button for (or one declared as an action), run with the clicked row. */
  async runFormRowAction(type: Function, instance: object, rq: RunActionRq, options: MapViewOptions): Promise<Increment> {
    const name = rq.actionId!.slice(ROW_ACTION_PREFIX.length);
    const fresh = this.newInstance(type as never) as object;
    this.hydrated(fresh);
    const rowType = offeringList(fresh, name) ?? rowLists(type)[0]!.rowType;
    const fn = this.resolveAction(type, name, () => (offeringList(fresh, name) ? new Set([name]) : new Set()));
    if (!fn) throw new MateuForbiddenException(`no such action '${rq.actionId!.slice(0, 120)}' on ${typeName(type)}`);
    const markers = methodMarkers(type, fn.name) ?? {};
    this.ensureMayInvoke(markers, rq.actionId!);
    ensureEnabled(instance, markers, rq.actionId!, rq);
    aboutToRun(type, markers, rq.actionId!);
    const row = new (rowType as new () => object)();
    const clicked = rq.parameters?.["_clickedRow"];
    if (clicked && typeof clicked === "object") this.bindState(row, clicked as Json, { record: true });
    const result = await fn.call(instance, row, this.actionRequest(rq));
    return this.afterAction(type, instance, rq, result, options);
  }

  /**
   * The row actions of a grid edited in place: `<field>_add` appends an empty row, `<field>_remove`
   * takes one (or the selected ones) out, `_move-up` / `_move-down` move it, and a click on a row (`<field>_selected`) does nothing. The
   * rows live in the form's state and are saved with it. Undefined when the action is none of them.
   */
  runRowAction(type: Function, rq: RunActionRq): Increment | undefined {
    const named = /^(.+)(_add|_remove|_move-up|_move-down|_selected)$/.exec((rq.actionId ?? "").replace(NESTED_ACTION_PREFIX, ""));
    if (!named) return undefined;
    const [, fieldId, suffix] = named as unknown as [string, string, string];
    let cls: Function = type;
    let field: FieldInfo | undefined;
    for (const segment of fieldId.split("-")) {
      field = viewFields(cls).find((f) => f.name === segment);
      if (!field || !this.mapper.visible(field)) return undefined;
      if (field.type.kind === "class") cls = field.type.cls;
    }
    if (!field || field.has("readOnly") || !editedInPlace(this.mapper, field) || !this.mayWrite(field, cls)) return undefined;
    if (!rowsAllow(field, suffix)) return increment({ messages: [{ variant: "error", position: "middle", title: "", text: "The rows of this list are fixed.", duration: 5000 }] });
    if (suffix === "_selected") return increment();
    const posted = rq.componentState?.[fieldId];
    // what holds the list draws it, so its state names it: a state that doesn't is another's, and an answer built on it
    // would empty the list
    if (posted === undefined) {
      console.warn(`[mateu] A list action came without its list (${fieldId}): nothing was changed`);
      return increment({ messages: [{ variant: "error", position: "middle", title: "", text: "The list did not come with the request, so nothing was changed. Reload the page and try again.", duration: 5000 }] });
    }
    let rows = (Array.isArray(posted) ? (posted as Json[]) : []).map((r, i) => (r["_rowNumber"] === undefined ? { ...r, _rowNumber: i } : r));
    if (suffix === "_add") {
      const rowType = this.mapper.gridRowType(field)!;
      rows = [...rows, newRow(this.mapper.rowMap(rowType, safeNew(rowType)))];
    } else {
      const number = rq.parameters?.["_rowNumber"];
      const chosen = number !== undefined ? [number] : ((rq.componentState?.[`${fieldId}_selected_items`] as Json[] | undefined) ?? []).map((r) => r["_rowNumber"]);
      const isChosen = (r: Json) => chosen.some((n) => String(n) === String(r["_rowNumber"]));
      if (suffix === "_remove") rows = rows.filter((r) => !isChosen(r));
      else {
        const at = rows.findIndex(isChosen);
        const to = suffix === "_move-up" ? at - 1 : at + 1;
        if (at >= 0 && to >= 0 && to < rows.length) [rows[at], rows[to]] = [rows[to]!, rows[at]!];
      }
    }
    return increment({
      fragments: [{ targetComponentId: this.target(rq), state: { ...rq.componentState, [fieldId]: rows, [fieldId + ROW_CLASS]: typeName(this.mapper.gridRowType(field)!), [`${fieldId}_selected_items`]: suffix.startsWith("_move") ? rq.componentState?.[`${fieldId}_selected_items`] : [] }, action: "Replace" }],
    });
  }

  /** `fieldaction-<field>-<method>`: a field's own button, run with the field's event. */
  async runFieldAction(type: Function, target: object, instance: object, actionId: string, rq: RunActionRq, options: MapViewOptions): Promise<Increment> {
    const targetType = target.constructor as Function;
    let method: string | undefined;
    for (const f of viewFields(targetType)) {
      for (const a of f.marker<{ method: string }[]>("fieldActions") ?? []) if (`fieldaction-${f.name}-${camelCase(a.method)}` === actionId && this.mapper.visible(f)) method = a.method;
    }
    const fn = method && !method.startsWith("_") ? (target as Record<string, unknown>)[method] : undefined;
    if (typeof fn !== "function") throw new MateuForbiddenException(`no such action '${actionId}' on ${typeName(type)}`);
    // declared on a field the caller sees — and still the method's own gates (Java resolves it
    // through ActionMethods.resolve like any other action)
    this.ensureMayInvoke(methodMarkers(targetType, method!), actionId);
    ensureEnabled(target, methodMarkers(targetType, method!), actionId, rq);
    aboutToRun(targetType, methodMarkers(targetType, method!), actionId, camelCase(method!));
    const result = await (fn as (rq: ActionRequest) => unknown).call(target, this.actionRequest(rq));
    if (result === undefined || result === null || result === target || result === instance) return this.render(type, instance, rq, options);
    return this.mapResult(result, rq);
  }

  /**
   * `nested-form-action-<field>(-<field>)*-<method>`: a method of the nested data object a path of
   * the view's fields holds (at any depth), run ON that object — already rehydrated from the
   * request's state (Java's RunMethodActionRunner). Each segment is a field while another one
   * follows; what is left is the method. Every field on the path must be a nested-form field the
   * caller can see.
   */
  async runNestedAction(type: Function, instance: object, rq: RunActionRq, options: MapViewOptions = {}): Promise<Increment> {
    const rest = (rq.actionId ?? "").slice(NESTED_ACTION_PREFIX.length);
    // empty segments dropped, so the old `conditions--prices-x` spelling reads the same
    const segments = rest.split("-").filter((x) => x.length > 0);
    if (segments.length < 2) throw new MateuForbiddenException("not a nested form action");
    const fieldOf = (cls: Function, id: string) => viewFields(cls).find((f) => f.name === id);
    const namesMethod = (target: object, id: string) => {
      for (let p = Object.getPrototypeOf(target); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
        if (Object.getOwnPropertyNames(p).some((n) => n !== "constructor" && camelCase(n) === id && typeof (target as Record<string, unknown>)[n] === "function")) return true;
      }
      return false;
    };
    let nested: object = instance;
    let consumed = 0;
    for (;;) {
      const field = fieldOf(nested.constructor as Function, segments[consumed]!);
      if (!field) {
        // a prefixed id naming no field of the view is a crafted request
        if (consumed === 0) throw new MateuForbiddenException("nested form field not allowed");
        break;
      }
      if (!isNestedFormField(field) || !this.mapper.visible(field)) throw new MateuForbiddenException("nested form field not allowed");
      const next = this.mapper.nestedValue(nested, field);
      if (!next) throw new MateuForbiddenException("nested form field not allowed");
      nested = next;
      consumed++;
      if (consumed >= segments.length - 1 || !fieldOf(nested.constructor as Function, segments[consumed]!) || namesMethod(nested, segments.slice(consumed).join("-"))) break;
    }
    const methodId = segments.slice(consumed).join("-");
    const nestedPath = segments.slice(0, consumed).join("-") + "-";
    const nestedType = nested.constructor as Function;
    const fn = this.resolveAction(nestedType, methodId, () => this.advertisedIds(nestedType, nested));
    if (!fn) throw new MateuForbiddenException(`no such action '${rq.actionId}' on ${typeName(type)}`);
    const name = Object.getOwnPropertyNames(Object.getPrototypeOf(nested)).find((n) => camelCase(n) === methodId) ?? methodId;
    const markers = methodMarkers(nestedType, name) ?? {};
    this.ensureMayInvoke(markers, rq.actionId ?? methodId);
    const grid = bulkBarGridOf(markers);
    ensureEnabled(nested, markers, methodId, rq, grid ? nestedPath + grid : undefined);
    const islands = validates(markers) ? hostSaveIslands(type, rq) : [];
    holdIslands(islands);
    aboutToRun(nestedType, markers, rq.actionId ?? methodId, methodId);
    if (validates(markers)) {
      const broken = formViolations(this.mapper, type, instance);
      if (broken.length) throw new UserFacingException(describeViolations(broken), VALIDATION_TITLE);
      await saveHostSaveIslands(this, islands, rq);
    }
    // the overlays it answers are bound relative to this level (Java's NESTED_FORM_PATH)
    return withOverride({ nestedFormPath: nestedPath }, () => this.afterNestedAction(fn, type, instance, nested, rq, nestedPath, options, grid));
  }

  private async afterNestedAction(
    fn: (...a: unknown[]) => unknown,
    type: Function,
    instance: object,
    nested: object,
    rq: RunActionRq,
    nestedPath: string,
    options: MapViewOptions,
    grid?: string,
  ): Promise<Increment> {
    const result = await fn.call(nested, this.actionRequest(rq, nestedPath, grid));
    if (result === nested || result === instance) return this.render(type, instance, rq, options);
    if (Array.isArray(result) && (result.includes(nested) || result.includes(instance))) {
      const restItems = result.filter((r) => r !== nested && r !== instance);
      const rendered = await this.render(type, instance, rq, options);
      return restItems.length ? merge(rendered, await this.mapResult(restItems, rq)) : rendered;
    }
    return this.mapResult(result, rq);
  }

  async afterAction(type: Function, instance: object, rq: RunActionRq, result: unknown, options: MapViewOptions = {}): Promise<Increment> {
    if (isAsyncGenerator(result)) return this.answers(type, instance, rq, result, options);
    if (result === instance) return this.render(type, instance, rq, options);
    if (result instanceof State) return this.stateOnly(type, instance, rq, result.state, options);
    built(result); // what the application's own code answered, from its page
    if (Array.isArray(result) && (result.includes(instance) || result.some((r) => r instanceof State))) {
      let merged = increment();
      for (const item of result) merged = merge(merged, await this.afterAction(type, instance, rq, item, options));
      return merged;
    }
    return this.mapResult(result, rq);
  }

  /** `new State(x)`: only the state travels. The view's is the one a render of it would carry, so it holds nothing
   * the caller may not read. */
  private async stateOnly(type: Function, instance: object, rq: RunActionRq, state: object, options: MapViewOptions): Promise<Increment> {
    let carried: unknown = state;
    if (state === instance) {
      const rendered = await this.render(type, instance, rq, options);
      carried = ((rendered["fragments"] as Json[]) ?? []).find((f) => f["state"] !== undefined)?.["state"] ?? {};
    }
    return increment({ fragments: [{ targetComponentId: this.target(rq), state: carried as Json, action: "ReplaceKeepData" }] });
  }

  /**
   * An action that is an async generator (Java's `Flux`): each item it yields is an answer of its own. The SSE
   * endpoint streams them; the sync one runs it to the end.
   */
  private async answers(type: Function, instance: object, rq: RunActionRq, items: AsyncGenerator<unknown>, options: MapViewOptions): Promise<Increment> {
    const ctx = currentRequest();
    const next = later(() => items.next());
    const draw = later((item: unknown) => this.afterAction(type, instance, rq, item, options));
    const finish = async (inc: Increment) => this.finishIncrement(await keepInboxMessages(this.inboxStore, inc, this.push), rq);
    async function* increments(): AsyncGenerator<Json> {
      try {
        for (let n = await next(); !n.done; n = await next()) yield (await draw(n.value)) as Json;
      } finally {
        await items.return(undefined);
      }
    }
    const stream = increments();
    const holder = ctx.pendingStreams;
    if (!holder) return finish(await progress.drain(stream));
    const first = await stream.next();
    const logger = this.logger;
    const rest = (async function* () {
      try {
        for (let n = await stream.next(); !n.done; n = await stream.next()) yield await finish(n.value);
      } catch (error) {
        yield increment({ messages: [describeError(error, rq.actionId ?? null, undefined, undefined, logger)] });
      } finally {
        await stream.return(undefined);
      }
    })();
    answerStreams.add(rest);
    holder.push(rest);
    return first.done ? increment() : finish(first.value as Increment);
  }

  /**
   * A LongTask an action returned: the first increment (the task, running) when the SSE endpoint is
   * collecting the rest of the stream, else the whole task run to the end. `thenAnswer` is what the
   * stream leads to once the task is over (unless it reported an error).
   */
  async longTask(run: LongTaskRun, rq?: RunActionRq, thenAnswer?: () => Promise<Increment>): Promise<Increment> {
    const ctx = currentRequest();
    let increments = progress.stream(
      run,
      ctx.identity ?? null,
      later((item) => this.mapResult(item, rq)),
      (error) => describeError(error, rq?.actionId ?? null, undefined, undefined, this.logger),
    );
    if (thenAnswer) increments = progress.followedBy(increments, later(thenAnswer));
    const finish = async (inc: Increment) => this.finishIncrement(await keepInboxMessages(this.inboxStore, inc, this.push), rq);
    const holder = ctx.pendingStreams;
    if (!holder) return finish(await progress.drain(increments));
    const first = await increments.next();
    holder.push(
      (async function* () {
        try {
          for (;;) {
            const n = await increments.next();
            if (n.done) return;
            yield await finish(n.value);
          }
        } finally {
          await increments.return(undefined);
        }
      })(),
    );
    return first.done ? increment() : finish(first.value as Increment);
  }

  /**
   * What else a `_live-updates` stream of this request listens to (record presence): pushes its
   * increments through `push`; answers the unsubscribe.
   */
  liveSubscriptions(rq: RunActionRq, ctx: import("./request.js").RequestContext, push: (inc: Increment) => void): (() => void) | undefined {
    // record presence: a change of a record THIS caller has open (any tab) — never another's
    const caller = ctx.identity?.name;
    const app = rq.serverSideType ? this.registry.byTypeName(rq.serverSideType) : undefined;
    const store = this.presenceStore;
    if (!caller || !this.presenceEnabledFor(app) || !store.onChange) return undefined;
    const scope = presence.scopeOf(ctx.baseUrl ?? "", rq.serverSideType);
    return store.onChange.call(store, (s, record) => {
      if (s === scope && presence.isOn(store, s, record, caller)) push(increment({ commands: [presence.command(presence.snapshot(store, s, record, caller))] }));
    });
  }
  /** Run on every heartbeat of a `_live-updates` stream (presence sweeps silent tabs). */
  liveHeartbeat?: () => void = () => presence.sweep(this.presenceStore);
  /** Where record presence is kept (`presenceStore`; default: the bounded in-memory store). */
  presenceStore: PresenceStore = presence.DEFAULT_STORE;
  savedViews: import("./savedViews.js").SavedViewsSettings = { server: true };
  /** Remote push: on with a sender (`pushSender`, `expoPush`); `PushNotifications.send` then reaches it. */
  pushSender?: PushSender;
  pushTokenStore: PushTokenStore = new InMemoryPushTokenStore();
  private push?: (principal: string, message: PushMessage) => void;

  enablePush(sender: PushSender): void {
    if (this.pushTokenStore instanceof InMemoryPushTokenStore)
      this.logger.warn("Push tokens are kept in memory (no pushTokenStore): they are lost on restart and not shared across processes.");
    this.pushSender = sender;
    this.mapper.pushEnabled = true;
    this.push = (principal, message) => void deliverPush(principal, message, sender, this.pushTokenStore, this.logger);
    PushNotifications.subscribe(this.push);
  }

  /** Where `inbox` messages are kept (`inboxStore`). */
  inboxStore: InboxStore = new InMemoryInboxStore();

  /** Whether presence is on for `type`: an `@app` class must say so; a data-authored shell decides on the client. */
  presenceEnabledFor(type: Function | undefined): boolean {
    const app = type ? classMarker<{ presence?: boolean }>(type, "app") : undefined;
    if (app !== undefined) return app.presence === true;
    return !this.registry.appType;
  }

  /**
   * `_presence {route, view, tab, state}`: records this tab on the record (viewing | editing |
   * leave) and answers a PresenceChanged command with the OTHER people. Nothing for an anonymous
   * caller, an app without presence or a page that is no record the caller may open.
   */
  presenceAction(rq: RunActionRq): Increment {
    const type = this.registry.resolve(rq.serverSideType, undefined) ?? this.registry.appType;
    const principal = currentRequest().identity?.name;
    if (!principal || !this.presenceEnabledFor(type)) return increment();
    const params = rq.parameters ?? {};
    const text = (k: string) => (params[k] === undefined || params[k] === null ? null : String(params[k]));
    const page = finalAddress(text("route"));
    const record = presence.recordOf(page, text("view"));
    // a record the caller cannot open: who is on it is none of their business — judged at the address
    // it is kept under as well as at the page's
    if (!record || ![page, record.slice(0, record.lastIndexOf("|"))].every((at) => this.mayReachRecord(at, text("view")))) return increment();
    const store = this.presenceStore;
    const scope = presence.scopeOf(currentRequest().baseUrl ?? "", rq.serverSideType || (type ? typeName(type) : ""));
    presence.sweep(store);
    if (text("state") === "leave") {
      presence.leave(store, scope, record, principal, text("tab"));
      return increment();
    }
    presence.touch(store, scope, record, principal, text("tab"), text("state") === "editing");
    return increment({ commands: [presence.command(presence.snapshot(store, scope, record, principal))] });
  }

  /** Whether the caller may open the record: its route is not refused and `view` names a type they may see. */
  private mayReachRecord(route: string | null, view: string | null): boolean {
    const path = (route ?? "").split("?", 1)[0]!.split("#", 1)[0]!;
    if (this.routes?.refusingEntry(path, (g) => this.mapper.authorized(g))) return false;
    const owner = this.registry.resolve(undefined, path) ?? this.registry.resolveByPrefix(path)?.[0];
    let named: Function | undefined;
    if (view && view.trim()) {
      named = this.registry.byTypeName(view.trim());
      if (!named && !(this.routes?.entries ?? []).some((e) => e.viewModel === view.trim())) return false;
    }
    return [owner, named].every((t) => !t || this.mapper.authorized(classMarker<AccessGate>(t, "eyesOnly")));
  }

  /** What the application's own code answers to be sent as it is (the data of a command, of a fragment, of the app),
   *  without what is not for the caller to read. */
  private asTheCallerReads(answer: Increment): Increment {
    const shown = (of: Json, ...names: string[]): Json => ({ ...of, ...Object.fromEntries(names.filter((n) => of[n]).map((n) => [n, readable(this.mapper, undefined, of[n], (same) => same)])) });
    const out = shown(answer, "appData", "appState");
    if (Array.isArray(out["commands"])) out["commands"] = (out["commands"] as Json[]).map((c) => shown(c, "data"));
    if (Array.isArray(out["fragments"])) out["fragments"] = (out["fragments"] as Json[]).map((f) => shown(f, "state", "data"));
    return out;
  }

  /** What `handle` does to every answer (wire messages, the initiator) — for streamed ones too. */
  finishIncrement(answer: Increment, rq?: RunActionRq): Increment {
    const out = { ...increment(), ...answer };
    const messages = out["messages"] as Json[] | undefined;
    if (messages) out["messages"] = messages.map(wireMessage);
    return aimedAtTheInitiator(this.asTheCallerReads(out), rq?.initiatorComponentId ?? "");
  }

  async mapResult(result: unknown, rq?: RunActionRq): Promise<Increment> {
    if (result === null || result === undefined) return increment();
    const target = this.target(rq);
    const ext = await this.ext.result(result, rq);
    if (ext) return ext;
    if (result instanceof Message) return increment({ messages: [result.toWire()] });
    if (result instanceof LongTaskRun) return this.longTask(result, rq);
    if (result instanceof PageBanners) {
      const inc = result.banners.length ? await this.mapResult(result.banners, rq) : increment();
      return { ...inc, appendBanners: result.appending || undefined };
    }
    if (result instanceof PageBanner || (Array.isArray(result) && result.length && result.every((b) => b instanceof PageBanner))) {
      const banners = (Array.isArray(result) ? result : [result]) as PageBanner[];
      return increment({
        banners: banners.map((b) =>
          stripUndefined({ theme: b.theme, title: b.title, description: b.description, hasIcon: true, hasCloseButton: b.closeable || undefined, timeoutSeconds: b.timeoutSeconds || undefined }),
        ),
      });
    }
    if (typeof result === "string") {
      if (result.startsWith("/")) return increment({ commands: [{ targetComponentId: target, type: "NavigateTo", data: result }] });
      return this.mapResult(new Message(result), rq);
    }
    if (result instanceof UICommand) return increment({ commands: [result.toWire(target)] });
    if (result instanceof Document) {
      const context = currentRequest();
      return increment({ commands: [{ targetComponentId: target, type: "DownloadFile", data: toFileDownload(result, context.publicBaseUrl ?? context.baseUrl ?? "") }] });
    }
    if (result instanceof Component) {
      // an ActionPanel opens at once as an overlay, bound to the clicked row when a row action asked for it
      if (result.wireType === "ActionPanel") {
        // one that an action opens is a layer, however it is declared
        const wire = overlayActionPanel(this.mapper.mapComponent(new ActionPanel({ ...result, inline: false })), rq?.actionId, rq?.parameters);
        return increment({ fragments: [{ targetComponentId: target, component: wire, action: "Add" }] });
      }
      const wire = this.mapper.mapComponent(result);
      const overlay = ["Drawer", "Dialog", "ConfirmDialog"].includes(result.wireType);
      return increment({ fragments: [{ targetComponentId: target, component: wire, action: overlay ? "Add" : "Replace" }] });
    }
    if (Array.isArray(result)) {
      let merged = increment();
      for (const item of result) merged = merge(merged, await this.mapResult(item, rq));
      return merged;
    }
    return increment();
  }
}

/** The streams of async generator actions: not tasks, sent as they come. */
export const answerStreams = new WeakSet<object>();

function isAsyncGenerator(value: unknown): value is AsyncGenerator<unknown> {
  return typeof value === "object" && value !== null && typeof (value as AsyncGenerator)[Symbol.asyncIterator] === "function" && typeof (value as AsyncGenerator).next === "function";
}

function stringOrUndefined(v: unknown): string | undefined {
  return v === undefined || v === null ? undefined : String(v);
}

/** A message as the wire carries it (Java's MessageMapper): an error is sticky, the rest a toast;
 * a sticky message stays (duration 0); the undo is listed among its actions. */
export function wireMessage(m: Json): Json {
  const out = { ...m };
  if (!out["persistence"]) out["persistence"] = out["variant"] === "error" ? "sticky" : "toast";
  if (out["persistence"] === "sticky") out["duration"] = 0;
  const actions = [...((out["actions"] as Json[]) ?? [])];
  if (out["undoActionId"] && !actions.some((a) => a["actionId"] === out["undoActionId"])) {
    actions.push(stripUndefined({ label: out["undoLabel"], actionId: out["undoActionId"], parameters: out["undoParameters"], style: "undo" }));
  }
  if (actions.length) out["actions"] = actions;
  return stripUndefined(out);
}

// ── helpers ───────────────────────────────────────────────────────────────────────────────────

export function aimedAtTheInitiator(inc: Increment, initiator: string): Increment {
  if (initiator === "ux_main") return inc;
  for (const key of ["fragments", "commands"]) {
    const list = inc[key] as Json[] | undefined;
    if (!list) continue;
    for (const item of list) if (item && item["targetComponentId"] === "ux_main") item["targetComponentId"] = initiator;
  }
  return inc;
}

function safeNew(cls: Function): object | null {
  try {
    return new (cls as new () => object)();
  } catch {
    return null;
  }
}

function walkIds(node: unknown, ids: Set<string>, depth = 0): void {
  if (node === null || typeof node !== "object" || depth > 64) return;
  if (Array.isArray(node)) {
    for (const x of node) walkIds(x, ids, depth + 1);
    return;
  }
  for (const [k, v] of Object.entries(node)) {
    if (typeof v === "string" && v && (k === "actionId" || k.endsWith("ActionId"))) ids.add(v);
    else walkIds(v, ids, depth + 1);
  }
}

export { normalizeRoute };


/**
 * An ActionPanel an ACTION answered with: it opens at once as a layer (`overlay`, no trigger).
 * Answered by a row action (`action-on-row-<method>` with a `_clickedRow`), each of its actions runs
 * as a row action of that row: `action-on-row-<actionId>` with the row as `_clickedRow` besides the
 * item's own parameters (mirrors Java's ActionPanelMapper.mapOpenedActionPanelToDto).
 */
export function overlayActionPanel(wire: ComponentDto, actionId: string | null | undefined, parameters: Record<string, unknown> | null | undefined): ComponentDto {
  const w = wire as unknown as { metadata: Record<string, unknown> };
  const row = actionId?.startsWith(ROW_ACTION_PREFIX) ? parameters?.["_clickedRow"] : undefined;
  const categories = ((w.metadata["categories"] as Record<string, unknown>[]) ?? []).map((c) => ({
    ...c,
    actions: ((c["actions"] as Record<string, unknown>[]) ?? []).map((i) => {
      const id = i["actionId"];
      if (row == null || typeof id !== "string" || !id.trim()) return i;
      return {
        ...i,
        actionId: id.startsWith(ROW_ACTION_PREFIX) ? id : ROW_ACTION_PREFIX + id,
        parameters: { ...((i["parameters"] as Record<string, unknown>) ?? {}), _clickedRow: row },
      };
    }),
  }));
  return { ...w, metadata: { ...w.metadata, categories, overlay: true } } as unknown as ComponentDto;
}
