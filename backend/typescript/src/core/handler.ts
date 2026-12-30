// Builds the sync handler with every request kind wired in.
import { totpProvider } from "./stepUp.js";
import type { StepUpProvider, TotpSecrets } from "../uidl/stepUp.js";
import { ExpoPushSender } from "./push.js";
import type { PushSender, PushTokenStore } from "../uidl/push.js";
import { declaredSources } from "./declaredSources.js";
import { RestSourceCatalogSupplier } from "../uidl/restSources.js";
import { SAVED_VIEWS_PREFIX, savedViewsAction, savedViewsOwner } from "./savedViews.js";
import type { SavedViewStore } from "../uidl/savedViews.js";
import { Exporters } from "./export.js";
import { ListingExporter } from "../uidl/export.js";
import { appLevelAction, isAppLevel } from "./appLevel.js";
import type { InboxStore } from "../uidl/inbox.js";
import { TranslationRegistry } from "./translations.js";
import { hide, lock, mayReadField } from "./fieldAccess.js";
import { accessElsewhere, withLayoutAccess } from "./layoutAccess.js";
import { refuseUnreadable } from "./unreadable.js";
import { checked } from "./pageScope.js";
import * as scopeSeals from "./scopeSeals.js";
import { handleGeneralOverview, isGeneralOverview } from "./generalOverview.js";
import { DefaultRemoteRegistry, MicroFrontendServerResolver, RemoteIdentityStrategies, remotesFromSettings, settingsFrom, type MicroFrontendHttpClient } from "./microfrontends.js";
import { CorrelationIdProvider, FragmentCacheStore, MicroFrontendResolutionListener, RemoteCatalogSupplier, RemoteIdentityStrategy, RemoteRegistry, type RemoteDescriptor } from "../uidl/remote.js";
import { AppMapper, isApp, parentLink, renderApp } from "./app.js";
import { Uploads } from "./uploads.js";
import type { FileStorage } from "../uidl/uploads.js";
import type { PresenceStore } from "../uidl/presenceStore.js";
import { CrudHandler } from "./crud.js";
import { handleWizard } from "./wizard.js";
import { handleCollectionDetail, isCollectionDetail } from "./collectionDetail.js";
import { handleEditableView } from "./editableView.js";
import { isEditableView } from "../uidl/editableViews.js";
import { isWizard } from "../uidl/wizard.js";
import { crudElementType, listingTypes } from "../uidl/crud.js";
import { AUDIT_ISLAND_MARKER, HISTORY_ACTION, isAuditable } from "../uidl/auditTrail.js";
import { classMarker, metaOf } from "../uidl/meta.js";
import { camelCase } from "./naming.js";
import { ensureEnabled } from "./actionEnablement.js";
import { MateuForbiddenException } from "../uidl/messages.js";
import type { Logger } from "./errors.js";
import type { Translator } from "./mapper/mapper.js";
import { normalizeRoute, typeName, type MateuRegistry } from "./registry.js";
import { SyncHandler } from "./sync.js";
import { FeatureFlags, RouteEntrySupplier } from "../uidl/routes.js";
import { entryOf, mountOf, pendingAppAncestor } from "./routedTabs.js";
import { islandCrud, isOrchestrator } from "./subresources.js";
import { levelIsland } from "./recordEditing.js";
import { definitionPageType, definitionWindowTitle, mapYamlNode, mayOpen, noteClosingLocks, noteIgnoredPages, restSourceOf, RouteRegistry, requiredFieldValidations, YamlSpecs, type RouteMatch } from "./yaml.js";
import { currentRequest, withOverride } from "./request.js";
import { stripUndefined, type Json } from "../dtos/build.js";
import { trimSlashes, trimTrailingSlashes } from "./paths.js";
import { RestSourceRegistry, type RestDataSource, type RestSourceEntry } from "./restSources.js";
import { callState, RestProxy } from "./proxy.js";
import { appSourceAnswer, backLinkParent, YamlAppShell } from "./yamlAppShell.js";
import { increment, type Increment } from "./sync.js";
import { methodsWith, viewFields } from "./reflection.js";
import { AGENT_PUSH_ACTIONS, agentPushCommand, BIND_ACTION, CHANNEL_ACTION, channelAction, PAIRING_KEY, SCREEN_ACTION } from "./agentPush.js";
import { PREVIEW_ACTION, previewResponse, VALIDATE_ACTION, validateResponse } from "./authoring/service.js";

export interface HandlerOptions {
  translator?: Translator;
  /** The app's pinned language for `${i18n.…}` (env MATEU_LOCALE); default: the request's `Accept-Language`. */
  locale?: string;
  logger?: Logger;
  /** The `specs/ui` directory (routes.yaml, sources.yaml, YAML pages); default MATEU_SPECS_DIR. */
  specsDirectory?: string | null;
  /** The deployment environment (`specs/ui/environments/<name>.yaml`); default MATEU_ENVIRONMENT. */
  environment?: string | null;
  /** Code-authored REST source catalogue entries (sources.yaml wins over them, by name). */
  restSources?: RestSourceEntry[];
  /** This server's origin, for a proxied call to a RELATIVE url; default MATEU_SELF_BASE_URL. */
  selfBaseUrl?: string | null;
  /** Resolves `${secret.KEY}` before the MATEU_SECRET_<KEY> environment variable. */
  secrets?: (key: string) => string | undefined;
  /** Upper bound of a proxied upstream call (default 30 s). */
  proxyTimeoutMillis?: number;
  /** Where `@fileUpload()` fields store their files (EXPERIMENTAL); none = files stay data URIs. */
  fileStorages?: FileStorage[];
  /** The upload tickets' HMAC secret (default MATEU_UPLOADS_SECRET, else random per process). */
  uploadsSecret?: string;
  /** Where record presence is kept (`@app({ presence: true })`; default: in memory, bounded). */
  presenceStore?: PresenceStore;
  /** Where the `inbox` messages of signed-in callers are kept; default: the bounded in-memory store. */
  inboxStore?: InboxStore;
  /** Remote push: what sends to the phones (none = push is off, unless `expoPush`). */
  pushSender?: PushSender;
  /** Where the phones' push tokens are kept; default: in memory, lost on restart. */
  pushTokenStore?: PushTokenStore;
  /** Mateu's Expo sender when no `pushSender` is given (env MATEU_PUSH_EXPO_ENABLED; token in
   *  MATEU_PUSH_EXPO_ACCESS_TOKEN). */
  expoPush?: boolean;
  /** Step-up authentication (`@stepUp`, a source's `stepUp:`): how the user confirms who they are. */
  stepUpProviders?: StepUpProvider[];
  /** With these, Mateu's TOTP provider is on. */
  totpSecrets?: TotpSecrets;
  /** Signs challenges and proofs (else MATEU_STEP_UP_SECRET, else a random key of this process). */
  stepUpSecret?: string;
  /** Seconds since the epoch, for step-up (tests). */
  stepUpClock?: () => number;
  /** Where signed-in users' saved listing views are kept. Default: this process's memory, lost on restart. */
  savedViewStore?: SavedViewStore;
  /** "browser" keeps saved views in the browser (default "server"; env MATEU_SAVED_VIEWS_STORAGE). */
  savedViews?: "server" | "browser";
  /** Writers of list exports (Excel, PDF, or a CSV of your own), besides the registered ListingExporter classes. */
  exporters?: ListingExporter[];
  // ── micro frontends resolved in the server and content slots (EXPERIMENTAL) ──
  /** The remotes the host may call (win over MATEU_REMOTES / RemoteCatalogSupplier classes on the same id). */
  remotes?: RemoteDescriptor[];
  /** How long the host waits for a fragment naming no timeout whose remote names none (500; MATEU_MICROFRONTENDS_DEFAULT_TIMEOUT_MS). */
  defaultTimeoutMs?: number;
  /** The most a view ever waits for its remotes (2000; MATEU_MICROFRONTENDS_MAX_BUDGET_MS). */
  maxBudgetMs?: number;
  /** The remote content slots are resolved against (`content`; MATEU_CONTENT_SLOTS_REMOTE). */
  contentRemoteId?: string;
  /** The route a slot key names on it (`/content-slots/{key}`; MATEU_CONTENT_SLOTS_ROUTE). */
  contentRoute?: string;
  /** Whether `__content_slots__` answers the slot descriptor (MATEU_CONTENT_SLOTS_DESCRIPTOR_ENABLED). */
  contentSlotsDescriptorEnabled?: boolean;
  /** Replaces Mateu's remote registry (and then `remotes`, the suppliers and the settings). */
  remoteRegistry?: RemoteRegistry;
  /** Identity strategies besides `none` and `forward-authorization` (a token exchange). */
  identityStrategies?: RemoteIdentityStrategy[];
  fragmentCacheStore?: FragmentCacheStore;
  correlationIdProvider?: CorrelationIdProvider;
  resolutionListeners?: MicroFrontendResolutionListener[];
  /** How the host calls the remotes (default: `fetch`). */
  microFrontendHttpClient?: MicroFrontendHttpClient;
}

/** The registered classes that extend `base`, built with no arguments. */
function discovered<T>(registry: MateuRegistry, base: abstract new () => T): T[] {
  return registry.classes().filter((c) => c.prototype instanceof base).map((c) => new (c as new () => T)());
}

/** The catalogue entries declared in code: `@restSource` classes, then the suppliers (they win over them). */
function declaredCatalog(registry: MateuRegistry): RestSourceEntry[] {
  const decorated = registry.classes().flatMap((c) => Object.entries(metaOf(c).markers).filter(([k]) => k.startsWith("restSource:")).map(([, v]) => v as RestSourceEntry)
    // decorators apply bottom-up: back to the order they are written in
    .reverse());
  const contributed = discovered(registry, RestSourceCatalogSupplier as unknown as abstract new () => RestSourceCatalogSupplier).flatMap((s) => s.restSources() ?? []);
  return [...decorated, ...contributed];
}

/** The server-side micro frontend resolver: the options win over the discovered classes, which win over Mateu's defaults. */
function microFrontendResolver(registry: MateuRegistry, options: HandlerOptions, logger: Logger | undefined): MicroFrontendServerResolver {
  const settings = settingsFrom({ ...options, selfBaseUrl: options.selfBaseUrl });
  return new MicroFrontendServerResolver({
    registry:
      options.remoteRegistry ??
      discovered(registry, RemoteRegistry as unknown as abstract new () => RemoteRegistry)[0] ??
      new DefaultRemoteRegistry(discovered(registry, RemoteCatalogSupplier as unknown as abstract new () => RemoteCatalogSupplier), [...remotesFromSettings(undefined, logger), ...(options.remotes ?? [])], logger),
    http: options.microFrontendHttpClient,
    cache: options.fragmentCacheStore ?? discovered(registry, FragmentCacheStore as unknown as abstract new () => FragmentCacheStore)[0],
    identities: new RemoteIdentityStrategies([...discovered(registry, RemoteIdentityStrategy as unknown as abstract new () => RemoteIdentityStrategy), ...(options.identityStrategies ?? [])]),
    correlation: options.correlationIdProvider ?? discovered(registry, CorrelationIdProvider as unknown as abstract new () => CorrelationIdProvider)[0],
    listeners: [...discovered(registry, MicroFrontendResolutionListener as unknown as abstract new () => MicroFrontendResolutionListener), ...(options.resolutionListeners ?? [])],
    settings,
    logger,
  });
}

/** Whether a route is an authored one with a path parameter that shows another view than the app, deeper
 *  than the app's own route. */
function isRecordRouteUnder(match: RouteMatch | undefined, app: Function, ownRoute: string | undefined, route: string | null | undefined): boolean {
  const path = normalizeRoute(route);
  if (!match || !path || path.includes("_level") || path.includes("/_")) return false;
  const { entry, pathParams } = match;
  return Object.keys(pathParams).length > 0 && !!entry.viewModel && entry.viewModel !== typeName(app)
    && normalizeRoute(entry.route).length > normalizeRoute(ownRoute).length;
}

function isTerminalRoute(route: string | null | undefined): boolean {
  const r = trimTrailingSlashes(route ?? "");
  return r.endsWith("_no_home_route") || r.endsWith("_page");
}

export function createSyncHandler(registry: MateuRegistry, options: HandlerOptions = {}): SyncHandler {
  const handler = new SyncHandler(registry, { translator: options.translator, logger: options.logger });
  handler.microFrontends = microFrontendResolver(registry, options, handler.logger);
  handler.contentSlotsDescriptorEnabled = options.contentSlotsDescriptorEnabled ?? ["1", "true", "yes", "on"].includes((process.env["MATEU_CONTENT_SLOTS_DESCRIPTOR_ENABLED"] ?? "").trim().toLowerCase());
  if (options.presenceStore) handler.presenceStore = options.presenceStore;
  if (options.inboxStore) handler.inboxStore = options.inboxStore;
  const providers = [...(options.stepUpProviders ?? [])];
  if (options.totpSecrets && !providers.some((p) => p.method === "totp")) providers.push(totpProvider(options.totpSecrets, options.stepUpClock));
  handler.stepUp = { providers, secret: options.stepUpSecret, clock: options.stepUpClock };
  if (options.pushTokenStore) handler.pushTokenStore = options.pushTokenStore;
  const expo = options.expoPush ?? /^(true|1|yes)$/i.test(process.env["MATEU_PUSH_EXPO_ENABLED"] ?? "");
  const pushSender = options.pushSender ?? (expo ? new ExpoPushSender({ url: process.env["MATEU_PUSH_EXPO_URL"], accessToken: process.env["MATEU_PUSH_EXPO_ACCESS_TOKEN"] }) : undefined);
  if (pushSender) handler.enablePush(pushSender);
  handler.savedViews = { server: (options.savedViews ?? process.env["MATEU_SAVED_VIEWS_STORAGE"] ?? "server").trim().toLowerCase() !== "browser", store: options.savedViewStore };
  handler.mapper.savedViewsOnServer = () => handler.savedViews.server && savedViewsOwner() !== undefined;
  handler.mapper.exporters = new Exporters([...(options.exporters ?? []), ...discovered(registry, ListingExporter as unknown as abstract new () => ListingExporter)]);
  handler.mapper.uploads = new Uploads(options.fileStorages ?? [], { secret: options.uploadsSecret });
  const apps = new AppMapper(handler.mapper, registry);
  /** The classes a request names: by its server-side type, by its route, or by a sub-route of theirs. */
  const namedBy = (rq: import("./request.js").RunActionRq): Function[] =>
    [
      rq.serverSideType ? registry.resolve(rq.serverSideType, null) : undefined,
      rq.route ? registry.resolve(null, rq.route) : undefined,
      rq.route ? registry.resolveByPrefix(rq.route)?.[0] : undefined,
    ].filter((c): c is Function => c !== undefined && c !== null);
  handler.ext.add({
    before(rq) {
      // an app for others is refused whichever way the request names it, whatever it asks of it (Java,
      // .NET and Python; every other class is checked where it is drawn)
      for (const named of namedBy(rq)) if (isApp(named)) handler.ensureClassAccess(named);
      // the inbox and the global search belong to the app: its type, whatever the route
      if (isAppLevel(rq.actionId)) return appLevelAction(handler, rq, apps);
      // saved listing views: app-level too, the caller's own
      if (rq.actionId?.startsWith(SAVED_VIEWS_PREFIX)) return savedViewsAction(handler, rq);
      // live UI push: the UI side of the agent channel — app-level, whatever the type and route
      if (rq.actionId && AGENT_PUSH_ACTIONS.has(rq.actionId)) return agentPushAction(handler, rq);
      // the authoring plane's reserved actions: a YAML page rendered from text, and its validator
      if (rq.actionId === PREVIEW_ACTION || rq.actionId === VALIDATE_ACTION) {
        // a class-level eyesOnly view / a refused YAML route is for the authorized only, whichever
        // way the request names it — its server-side type, its route or a sub-route of it
        for (const named of namedBy(rq)) handler.ensureClassAccess(named);
        const match = rq.route ? routes.match(rq.route) : undefined;
        if (match && !mayOpen(match.entry, (g) => handler.mapper.authorized(g))) throw new MateuForbiddenException("route refused");
        return rq.actionId === PREVIEW_ACTION ? previewResponse(handler, rq) : validateResponse(handler, rq);
      }
      if (rq.actionId === "__restfetch__") return restFetch(rq);
      if (rq.actionId === "_appsource") {
        const mount = routes.mountOf(rq.route);
        const spec = specs.specFor(mount.basePath, (g) => handler.mapper.authorized(g));
        const shell = spec && spec.layout["type"] === "AppShell" ? spec.layout : undefined;
        return appSourceAnswer(shell, rq.parameters ?? {}, restSources, proxyFor(rq), (m) => new MateuForbiddenException(m));
      }
      // a FRESH deep link to a route of a mount whose root is a `type: AppShell`: the SHELL answers,
      // opening on that route — the page is its content load (Java's wrapsInAppShell)
      if (specsDirectory && !rq.actionId && !rq.serverSideType && rq.consumedRoute === "_empty" && !isTerminalRoute(rq.route)) {
        const mount = routes.mountOf(rq.route);
        const relativeRoute = trimSlashes(normalizeRoute(rq.route).slice(mount.basePath.length));
        if (relativeRoute) {
          const root = specs.specFor(mount.basePath, (g) => handler.mapper.authorized(g));
          if (root && root.layout["type"] === "AppShell") return shellResponse(root.layout, mount, rq, "/" + relativeRoute);
        }
      }
      // a load naming no type (a fresh deep link, a reload) of a TAB of a record master not on
      // screen yet: the master renders it in its slot (Java's RouteChains.pendingAppAncestor)
      if (!rq.actionId && !rq.serverSideType) {
        const ancestor = pendingAppAncestor(routes, registry, rq.route, rq.consumedRoute);
        if (ancestor) return renderApp(handler, apps, ancestor[0], rq, undefined, ancestor[1]);
      }
      // an APP the client names by type that the authored table binds under the request route (a
      // record master, a deep link to one of its tabs) renders ITSELF (Java's mountOf)
      const routedMount = !rq.actionId && rq.serverSideType ? mountOf(routes, rq.route, rq.serverSideType) : undefined;
      if (routedMount !== undefined) {
        const master = registry.byTypeName(rq.serverSideType);
        if (master && isApp(master)) return renderApp(handler, apps, master, rq, undefined, routedMount);
      }
      // a fresh deep link to a route of the root app: the shell, opening on that route
      if (!rq.actionId && !rq.serverSideType && rq.consumedRoute === "_empty") {
        const appType = registry.appType;
        const route = normalizeRoute(rq.route);
        if (appType && route && registry.resolve(undefined, rq.route) !== appType && registry.resolveByPrefix(rq.route)) {
          return renderApp(handler, apps, appType, rq, rq.route ?? undefined);
        }
      }
      // a menu leaf carries the APP's type: a route the app does not render itself loads its view
      if (!rq.actionId && rq.serverSideType && routedMount === undefined) {
        const appType = registry.resolve(rq.serverSideType, undefined);
        if (appType && isApp(appType)) {
          const owner = registry.resolveByPrefix(rq.route);
          if (owner && owner[0] !== appType) rq.serverSideType = typeName(owner[0]);
          // a RECORD route an author registered under the app (hotels/:code): the record's page, not
          // the app inside itself (Java's authoredRecordRouteUnderTheApp). The app keeps its own gate.
          else if (isRecordRouteUnder(routes.match(rq.route), appType, registry.routeOf(appType), rq.route)) {
            handler.ensureClassAccess(appType);
            rq.serverSideType = undefined;
          }
        }
      }
      if (!rq.actionId) {
        const t0 = registry.resolve(rq.serverSideType, rq.route);
        if (t0 && isApp(t0)) {
          if (isTerminalRoute(rq.route)) return undefined;
          return renderApp(handler, apps, t0, rq);
        }
      }
      // an Auditable view's History (and its dialog's own search): answered before the view's own
      // handlers — a crud would answer `history` with "no such action" and the dialog's `search`
      // with the crud's rows (Java's AuditActionRunner)
      if (rq.actionId === HISTORY_ACTION || (rq.actionId === "search" && rq.componentState?.[AUDIT_ISLAND_MARKER] === true)) {
        const audited = resolveBy(rq, isAuditable);
        if (audited) return cruds.auditAction(audited[0], rq);
      }
      // a lazy tab's level island (/_level/<Host>/<key>): the nested form, drawn as a form of its
      // own without a page title (Java's EmbeddedOrchestratorFieldBuilder.lazyLevel)
      const level = levelIsland(registry, rq.route, rq.serverSideType);
      if (level) return withOverride({ levelIsland: true }, () => handler.handleView(level, rq));
      // a CRUD (by type, or by the route prefix of its /new, /:id, /:id/edit sub-routes)
      const crud = resolveBy(rq, (c) => crudElementType(c) !== undefined);
      if (crud) return cruds.handleCrud(crud[0], crudElementType(crud[0])!, crud[1], rq);
      const listing = resolveBy(rq, (c) => listingTypes(c) !== undefined);
      if (listing) return cruds.handleListing(listing[0], listing[1], rq);
      const editableView = resolveBy(rq, isEditableView);
      if (editableView) return handleEditableView(handler, editableView[0], editableView[1], rq);
      return definitionPage(rq);
    },
  });
  const cruds = new CrudHandler(handler);
  const specsDirectory = options.specsDirectory ?? process.env["MATEU_SPECS_DIR"] ?? null;
  const supplied = registry.classes().filter((c) => c.prototype instanceof RouteEntrySupplier).flatMap((c) => new (c as new () => RouteEntrySupplier)().routes() ?? []);
  handler.featureFlags = registry.classes().filter((c) => c.prototype instanceof FeatureFlags).map((c) => new (c as new () => FeatureFlags)());
  // everything read from the specs directory: read again on a change in development mode
  let routes!: RouteRegistry;
  let specs!: YamlSpecs;
  let restSources!: RestSourceRegistry;
  let shells!: YamlAppShell;
  const readSpecs = () => {
    routes = new RouteRegistry(specsDirectory, supplied);
    const translations = new TranslationRegistry({ directory: specsDirectory, classes: registry.classes(), locale: options.locale ?? process.env["MATEU_LOCALE"], logger: handler.logger });
    handler.mapper.translations = translations;
    specs = new YamlSpecs(specsDirectory, routes, translations);
    noteClosingLocks(specsDirectory, (text) => handler.logger.warn(text));
    noteIgnoredPages(specsDirectory, (text) => handler.logger.warn(text));
    handler.routes = routes;
    handler.hasDefinition = (route) => specs.deepest(route) === route;
    const extendedBy = (type: Function): Function[] => {
      const above = Object.getPrototypeOf(type) as Function | null;
      return above && above !== Function.prototype && above.name ? [above, ...extendedBy(above)] : [];
    };
    handler.layoutAccess = (rq, types) => {
      const each = [...types].map((type) => ({ type, routes: registry.routesOf(type), above: extendedBy(type).map((above) => ({ type: above, routes: registry.routesOf(above) })), rows: [crudElementType(type), listingTypes(type)?.row].filter((c) => c !== undefined) }));
      return withLayoutAccess(rq, each, (viewModel) => registry.byTypeName(viewModel), routes, specs, (g) => handler.mapper.authorized(g), { sources: restSources.problem, refuse: (problem) => refuseUnreadable(problem, handler.logger) });
    };
    const said = new Set<Function>();
    const keptByFiles = (cls: Function, route: string | null | undefined) =>
      accessElsewhere(cls, registry.routesOf(cls), route, (viewModel) => registry.byTypeName(viewModel), routes, specs, (g) => handler.mapper.authorized(g), { sources: restSources.problem, refuse: (problem) => refuseUnreadable(problem, handler.logger) });
    handler.keptFromTheCaller = (page, route) => [page, ...extendedBy(page)].flatMap((cls) => {
      const kept = keptByFiles(cls, route);
      return kept ? [...kept.hidden, ...kept.refused] : [];
    });
    handler.openedElsewhere = (cls, route) => {
      const kept = keptByFiles(cls, route);
      if (!kept) return;
      hide(cls, kept.hidden);
      lock(cls, kept.locked);
      if (!kept.hidden.length || said.has(cls)) return;
      said.add(cls);
      handler.logger.warn(`${typeName(cls)}: another page shows it, without ${kept.hidden.join(", ")}: the file of ${kept.routes.map((at) => `'${at}'`).join(", ")} hides it from this caller. (Said once per class.)`);
    };
    handler.mountShell = (baseUrl) => {
      for (const route of new Set([trimSlashes(baseUrl ?? ""), ""])) {
        try {
          const spec = specs.specFor(route, () => true);
          if (spec && spec.layout["type"] === "AppShell") return spec.layout;
        } catch {
          // an unreadable definition never fails the page; it just presents nothing
          return undefined;
        }
      }
      return undefined;
    };
    restSources = new RestSourceRegistry(specsDirectory, options.environment ?? currentRequest().environment ?? null, [...declaredCatalog(registry), ...(options.restSources ?? [])]);
    handler.restSources = restSources;
    handler.authoring = { specs, restSources };
    apps.restSources = restSources;
    shells = new YamlAppShell(handler.mapper, restSources, (n) => mapYamlNode(handler.mapper, n));
  };
  readSpecs();
  handler.reloadSpecs = readSpecs;
  handler.specsDirectory = specsDirectory;
  const proxyFor = (rq: import("./request.js").RunActionRq) =>
    new RestProxy({ selfBaseUrl: options.selfBaseUrl, secrets: options.secrets, timeoutMillis: options.proxyTimeoutMillis, route: routes.match(rq.route)?.pathParams ?? {} });
  /** A `type: AppShell` answer: no window title of its own, as an @app class emits none; its "← Parent" link when it asks. */
  const shellResponse = (shell: Json, mount: { basePath: string; home?: string }, rq: import("./request.js").RunActionRq, homeRoute?: string) => {
    const component = shells.component(shell, mount.basePath, mount.home, homeRoute);
    const md = component["metadata"] as Json;
    if (backLinkParent(shell)) {
      const [route, label] = parentLink(registry, md["rootRoute"] as string);
      md["backRoute"] = route;
      md["backLabel"] = handler.mapper.optT(label);
    }
    return handler.fragmentResponse("", component, rq, undefined, false);
  };
  /** The sources a definition-only page declares, each resolved against the catalogue. */
  const definitionSources = (spec: import("./yaml.js").YamlSpec) => spec.sources.map((d) => ({ ...d, source: restSources.resolve(d.source) ?? d.source }));
  /** What a field of `cls` takes its options from, for a caller who may see both. */
  const optionsOf = (cls: Function, id: string): RestDataSource | undefined => {
    handler.ensureClassAccess(cls);
    const f = viewFields(cls).find((x) => x.name === id && x.has("restOptions"));
    if (!f) return undefined;
    if (!mayReadField(f)) throw new MateuForbiddenException(`field ${id} denied`);
    const declared = handler.mapper.restOptionsOf(f) as RestDataSource | undefined;
    const spec = f.marker<Json>("restOptions") ?? {};
    const full = declared?.ref ? declared : ({ ...declared, headers: spec["headers"], proxy: spec["proxy"] === true } as RestDataSource);
    return restSources.resolve(full);
  };
  /**
   * `__restfetch__`: the server makes a call the page declares with `proxy: true` — a definition-only
   * page's action / listing rows / select options, a class view's `@restOptions`, a route's `data:` —
   * resolved from a table the SERVER holds, never from the request (Java's RestProxyCalls).
   */
  const restFetch = async (rq: import("./request.js").RunActionRq) => {
    const params = rq.parameters ?? {};
    const kind = String(params["_sourceKind"] ?? "");
    const id = String(params["_sourceId"] ?? "");
    const match = routes.match(rq.route);
    let fixed = (match?.entry.fixedParams ?? {}) as Json;
    let state = callState(rq.componentState, params);
    const each = String(params["_forEachSelectedRow"]).toLowerCase() === "true";
    // the page declares that the call runs once per row: `${state.id}` is then the row's
    let rowIds = false;
    // what a definition's access keys hide or lock for the caller is what the server says of it
    let own: Json = {};
    const answer = (source: RestDataSource) => {
      if (!source.proxy && source.url) throw new MateuForbiddenException(`Forbidden: __restfetch__ ${kind}/${id} is not a proxied source`);
      return proxyFor(rq).answer(source, state, fixed, each, (s) => ({ ...checked(s, rowIds ? ["id"] : []), ...own }));
    };
    const cls = registry.resolve(rq.serverSideType, rq.route);
    if (cls && !isOrchestrator(cls)) handler.bindState(new (cls as new () => object)(), rq.componentState);
    if (cls && isOrchestrator(cls)) {
      // the list of a record not stored yet: no rows, and nobody to ask for them
      if (scopeSeals.noParent(handler.mapper.uploads, cls, rq)) return increment({ appData: { _restfetch: [] } });
      // what the page a list is embedded in fixes (its parent) is the page's, as in its search: neither
      // the state, the parameters nor the selected rows of the request say it
      const scope = scopeSeals.fixedScope(handler.mapper.uploads, cls, rq);
      state = scopeSeals.trustedState(state, scope);
      fixed = { ...scopeSeals.sealed(scope), ...fixed };
    }
    if (!cls && specsDirectory) {
      if (match && !mayOpen(match.entry, (g) => handler.mapper.authorized(g))) throw new MateuForbiddenException("route refused");
      const spec = specs.specFor(rq.route, (g) => handler.mapper.authorized(g));
      if (spec && !(spec.viewModel && registry.byTypeName(spec.viewModel)) && !(kind === "action" && spec.refusedActions.includes(id))) {
        const seeds: Json = match ? RouteRegistry.params(match, {}) : {};
        own = Object.fromEntries(spec.lockedFields.map((name) => [name, seeds[name]]));
        const declared = definitionSources(spec).find((d) => d.kind === kind && d.id === id);
        const action = spec.actions.find((a) => a["id"] === id)?.["restAction"] as Json | undefined;
        rowIds = kind === "action" && action?.["forEachSelectedRow"] === true;
        if (declared) return answer(declared.source);
      }
    }
    if (cls && kind === "options") {
      const own = optionsOf(cls, id);
      if (own) return answer(own);
      const crud = resolveBy(rq, (c) => crudElementType(c) !== undefined);
      // a field of its record's form, which names the list's class
      if (crud?.[0] === cls) {
        const element = crudElementType(cls)!;
        return cruds.handleCrud(cls, element, crud[1], rq, async () => {
          const source = optionsOf(element, id);
          return source ? answer(source) : increment({ appData: { _restfetch: {} } });
        });
      }
    }
    // what a view declares in code: `@restListing`, `@restData`, `@restAction`, a RestSourceSupplier
    if (cls) {
      handler.ensureClassAccess(cls);
      const instance = new (cls as new () => object)();
      if (!isOrchestrator(cls)) handler.bindState(instance, rq.componentState);
      const declared = declaredSources(cls, instance).filter((d) => d.kind === kind);
      // the one named first; a page has one source of rows and one of data, whatever the id
      const found = declared.find((d) => d.id === id) ?? (kind === "rows" || kind === "data" ? declared[0] : undefined);
      if (found) {
        if (kind === "action") {
          const method = methodsWith(cls, "restAction").find((m) => camelCase(m.name) === id);
          if (method) {
            handler.ensureMayInvoke(method.markers, id);
            ensureEnabled(instance, method.markers, id, rq);
            rowIds = (method.markers["restAction"] as Json)["forEachSelectedRow"] === true;
          }
        }
        const resolved = restSources.resolve(found.source);
        if (resolved) return answer(resolved);
      }
    }
    if (kind === "data" && match?.entry.data !== undefined) {
      const declared = restSourceOf(match.entry.data);
      const resolved = declared ? restSources.resolve(declared) : undefined;
      if (resolved) return answer(resolved);
    }
    return increment({ appData: { _restfetch: {} } });
  };
  /** A route with no view class: a definition-only YAML page (layout + declared actions/triggers). */
  const definitionPage = (rq: import("./request.js").RunActionRq) => {
    // the type the client names is resolved where it is MOUNTED in the route — the shortest prefix
    // the authored table binds to it (Java's ActionInstanceCreator.mountOf)
    const named = registry.byTypeName(rq.serverSideType ?? "");
    const match = entryOf(routes, rq.route, rq.serverSideType, !!named && isOrchestrator(named));
    if (match?.entry.viewModel && registry.byTypeName(match.entry.viewModel)) {
      rq.componentState = RouteRegistry.params(match, rq.componentState ?? {}, currentRequest().query ?? {});
      const model = registry.byTypeName(match.entry.viewModel)!;
      // Use the caller's expanded layout only for this exact binding, never a parent mount.
      if (match.entry.layout && routes.match(rq.route)?.entry === match.entry) {
        const bound = specs.specFor(rq.route, (gate) => handler.mapper.authorized(gate));
        if (bound?.viewModel === match.entry.viewModel && bound.layout["type"] === "Form" && bound.layout["template"]) {
          return handler.handleView(model, rq, { layoutOverride: mapYamlNode(handler.mapper, bound.layout) });
        }
      }
      return handler.handleView(model, rq);
    }
    if (!specsDirectory) return undefined;
    if (rq.serverSideType && registry.byTypeName(rq.serverSideType)) return undefined;
    if (match && !mayOpen(match.entry, (g) => handler.mapper.authorized(g))) throw new MateuForbiddenException("route refused");
    const spec = specs.specFor(rq.route, (g) => handler.mapper.authorized(g));
    if (!spec?.layout["type"]) return undefined;
    if (spec.viewModel && registry.byTypeName(spec.viewModel)) return undefined;
    // a `type: AppShell` definition: the App of the mount, named by no class (Java's YamlAppLoader)
    if (spec.layout["type"] === "AppShell") return shellResponse(spec.layout, routes.mountOf(rq.route), rq);
    const query = currentRequest().query ?? {};
    const hidden = new Set(spec.hiddenFields);
    const clientState = Object.fromEntries(Object.entries(rq.componentState ?? {}).filter(([k]) => !hidden.has(k)));
    const seeded = match ? Object.fromEntries(Object.entries(RouteRegistry.params(match, clientState, query)).filter(([k]) => !hidden.has(k))) : clientState;
    const entry = match?.entry;
    const routeSeeds = Boolean(entry && (entry.data !== undefined || entry.appData !== undefined || (entry.appState && Object.keys(entry.appState).length) || (entry.state && Object.keys(entry.state).length) || (entry.defaultParams && Object.keys(entry.defaultParams).length) || (entry.fixedParams && Object.keys(entry.fixedParams).length) || Object.keys(query).length));
    const actions: Json[] = [...spec.actions];
    // a proxied call — a declared action's, or a listing's rows / a select's options read off a
    // catalogue entry — is the server's to make through __restfetch__ (Java's SeededYamlPage)
    if (definitionSources(spec).some((d) => d.source.proxy)) actions.push({ id: "__restfetch__", validationRequired: false });
    const wraps = routeSeeds || Boolean(spec.pageType) || actions.length > 0 || spec.triggers.length > 0;
    const state = wraps ? seeded : clientState;
    const title = definitionWindowTitle(spec.layout, state, entry?.route ?? rq.route ?? "");
    let component: Json = mapYamlNode(handler.mapper, spec.layout);
    if (wraps) {
      component = stripUndefined({
        type: "ServerSide",
        id: "page_" + trimSlashes((rq.route ?? "")).replace(/[^A-Za-z0-9_-]/g, "_"),
        serverSideType: "",
        // the consumed route as the request names it (Java's SeededYamlPage): "" on a content load
        route: rq.consumedRoute ?? "_empty",
        // a message page owns the viewport (Java's SeededYamlPage.pageWidth)
        pageWidth: spec.layout["type"] === "Form" && (spec.layout["template"] as Json | undefined)?.["type"] === "MessagePage" ? "edgeToEdge" : undefined,
        children: [component],
        initialData: { ...state },
        pageType: spec.pageType || definitionPageType(spec.layout),
        actions,
        triggers: spec.triggers,
        style: "max-width:900px;margin: auto;",
        validations: requiredFieldValidations(spec.layout),
        confirmOnNavigationIfDirty: spec.confirmOnNavigationIfDirty || undefined,
      });
    }
    // a definition's state is its seeds as authored: no nested map is repeated flattened (that is a
    // view model's nested form — Java's FormViewSerializer — and a definition has none)
    const inc = handler.fragmentResponse(title, component, rq, undefined, true, false);
    const params = match?.pathParams ?? {};
    if (Object.keys(params).length) for (const f of (inc["fragments"] as Json[]) ?? []) f["data"] = { ...((f["data"] as Json) ?? {}), _routeParams: { ...params } };
    return inc;
  };
  handler.ext.add({
    forType(type, rq) {
      if (isWizard(type)) return handleWizard(handler, type, rq);
      if (isCollectionDetail(type)) return handleCollectionDetail(handler, type, rq);
      if (isGeneralOverview(type)) return handleGeneralOverview(handler, type, rq);
      return undefined;
    },
  });
  const resolveBy = (rq: { serverSideType?: string | null; route?: string | null }, test: (c: Function) => boolean): [Function, string] | undefined => {
    if (rq.serverSideType) {
      const byName = registry.byTypeName(rq.serverSideType);
      if (byName && test(byName)) {
        // bound in the authored route table (a record master's tab): mounted at the shortest
        // prefix of the route bound to it (Java's ActionInstanceCreator.mountOf)
        const mount = mountOf(routes, rq.route, rq.serverSideType);
        if (mount !== undefined) return [byName, mount];
        // a sub-resource island (/_subresource/<Host>/<field>): addressed by its type
        const island = islandCrud(registry, rq.route, rq.serverSideType);
        if (island && island[0] === byName) return island;
        return [byName, "/" + normalizeRoute(classMarker<string>(byName, "ui"))];
      }
    }
    const pref = registry.resolveByPrefix(rq.route);
    if (pref && test(pref[0])) return [pref[0], "/" + pref[1]];
    return undefined;
  };
  handler.appMapper = apps;
  return handler;
}

/** `_agent-channel` (the stream's first increment: the session's status), `_agent-pair`
 *  (`{_agentPairing: {code, expiresInSeconds}}`), `_agent-unpair` (`{_agentPairing: null}`),
 *  `_agent-screen` / `_agent-bind` (`{}`). The session's owner is the caller's principal NAME. */
function agentPushAction(handler: SyncHandler, rq: import("./request.js").RunActionRq): Increment {
  const ctx = currentRequest();
  const principal = ctx.identity?.name || null;
  const answer = channelAction(handler.agentPush, rq.actionId ?? "", rq.parameters as Json | undefined, principal, ctx.agentChannel, ctx.clientAddress);
  if (rq.actionId === CHANNEL_ACTION) return increment({ commands: [agentPushCommand(answer)] });
  const target = handler.target(rq);
  if (rq.actionId === SCREEN_ACTION || rq.actionId === BIND_ACTION) return increment({ fragments: [{ targetComponentId: target, data: {}, action: "Replace" }] });
  return increment({ fragments: [{ targetComponentId: target, data: { [PAIRING_KEY]: answer["pairing"] ?? null }, action: "Replace" }] });
}
