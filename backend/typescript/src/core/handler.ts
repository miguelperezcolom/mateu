// Builds the sync handler with every request kind wired in.
import { AppMapper, isApp, renderApp } from "./app.js";
import { CrudHandler } from "./crud.js";
import { handleWizard } from "./wizard.js";
import { handleEditableView } from "./editableView.js";
import { isEditableView } from "../uidl/editableViews.js";
import { isWizard } from "../uidl/wizard.js";
import { crudElementType, listingTypes } from "../uidl/crud.js";
import { classMarker } from "../uidl/meta.js";
import { MateuForbiddenException } from "../uidl/messages.js";
import type { Logger } from "./errors.js";
import type { Translator } from "./mapper/mapper.js";
import { normalizeRoute, typeName, type MateuRegistry } from "./registry.js";
import { SyncHandler } from "./sync.js";
import { FeatureFlags, RouteEntrySupplier } from "../uidl/routes.js";
import { mountOf, pendingAppAncestor } from "./routedTabs.js";
import { islandCrud } from "./subresources.js";
import { definitionWindowTitle, mapYamlNode, RouteRegistry, requiredFieldValidations, YamlSpecs } from "./yaml.js";
import { currentRequest } from "./request.js";
import { stripUndefined, type Json } from "../dtos/build.js";
import { trimSlashes, trimTrailingSlashes } from "./paths.js";

export interface HandlerOptions {
  translator?: Translator;
  logger?: Logger;
  /** The `specs/ui` directory (routes.yaml, sources.yaml, YAML pages); default MATEU_SPECS_DIR. */
  specsDirectory?: string | null;
  /** The deployment environment (`specs/ui/environments/<name>.yaml`); default MATEU_ENVIRONMENT. */
  environment?: string | null;
}

function isTerminalRoute(route: string | null | undefined): boolean {
  const r = trimTrailingSlashes(route ?? "");
  return r.endsWith("_no_home_route") || r.endsWith("_page");
}

export function createSyncHandler(registry: MateuRegistry, options: HandlerOptions = {}): SyncHandler {
  const handler = new SyncHandler(registry, { translator: options.translator, logger: options.logger });
  const apps = new AppMapper(handler.mapper, registry);
  handler.ext.add({
    before(rq) {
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
        }
      }
      if (!rq.actionId) {
        const t0 = registry.resolve(rq.serverSideType, rq.route);
        if (t0 && isApp(t0)) {
          if (isTerminalRoute(rq.route)) return undefined;
          return renderApp(handler, apps, t0, rq);
        }
      }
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
  const routes = new RouteRegistry(specsDirectory, supplied);
  const specs = new YamlSpecs(specsDirectory, routes);
  handler.routes = routes;
  /** A route with no view class: a definition-only YAML page (layout + declared actions/triggers). */
  const definitionPage = (rq: import("./request.js").RunActionRq) => {
    // the type the client names is resolved where it is MOUNTED in the route — the shortest prefix
    // the authored table binds to it (Java's ActionInstanceCreator.mountOf)
    const mount = mountOf(routes, rq.route, rq.serverSideType);
    const match = routes.match(mount ?? rq.route);
    if (match?.entry.viewModel && registry.byTypeName(match.entry.viewModel)) {
      rq.componentState = RouteRegistry.params(match, rq.componentState ?? {}, currentRequest().query ?? {});
      return handler.handleView(registry.byTypeName(match.entry.viewModel)!, rq);
    }
    if (!specsDirectory) return undefined;
    if (rq.serverSideType && registry.byTypeName(rq.serverSideType)) return undefined;
    if (match && !handler.mapper.authorized(match.entry.access)) throw new MateuForbiddenException("route refused");
    const spec = specs.specFor(rq.route, (g) => handler.mapper.authorized(g));
    if (!spec) return undefined;
    if (spec.viewModel && registry.byTypeName(spec.viewModel)) return undefined;
    const query = currentRequest().query ?? {};
    const hidden = new Set(spec.hiddenFields);
    const clientState = Object.fromEntries(Object.entries(rq.componentState ?? {}).filter(([k]) => !hidden.has(k)));
    const seeded = match ? Object.fromEntries(Object.entries(RouteRegistry.params(match, clientState, query)).filter(([k]) => !hidden.has(k))) : clientState;
    const entry = match?.entry;
    const routeSeeds = Boolean(entry && (entry.data !== undefined || entry.appData !== undefined || (entry.appState && Object.keys(entry.appState).length) || (entry.state && Object.keys(entry.state).length) || (entry.defaultParams && Object.keys(entry.defaultParams).length) || (entry.fixedParams && Object.keys(entry.fixedParams).length) || Object.keys(query).length));
    const actions: Json[] = [...spec.actions];
    if (actions.some((a) => ((a["restAction"] as Json | undefined)?.["source"] as Json | undefined)?.["proxy"])) actions.push({ id: "__restfetch__", validationRequired: false });
    const wraps = routeSeeds || Boolean(spec.pageType) || actions.length > 0 || spec.triggers.length > 0;
    const state = wraps ? seeded : clientState;
    const title = definitionWindowTitle(spec.layout, state, entry?.route ?? rq.route ?? "");
    let component: Json = mapYamlNode(handler.mapper, spec.layout);
    if (wraps) {
      component = stripUndefined({
        type: "ServerSide",
        id: "page_" + trimSlashes((rq.route ?? "")).replace(/[^A-Za-z0-9_-]/g, "_"),
        serverSideType: "",
        route: rq.consumedRoute || "_empty",
        children: [component],
        initialData: { ...state },
        pageType: spec.pageType || (spec.layout["type"] === "Listing" ? "collection" : "form"),
        actions,
        triggers: spec.triggers,
        style: "max-width:900px;margin: auto;",
        validations: requiredFieldValidations(spec.layout),
        confirmOnNavigationIfDirty: spec.confirmOnNavigationIfDirty || undefined,
      });
    }
    const inc = handler.fragmentResponse(title, component, rq);
    const params = match?.pathParams ?? {};
    if (Object.keys(params).length) for (const f of (inc["fragments"] as Json[]) ?? []) f["data"] = { ...((f["data"] as Json) ?? {}), _routeParams: { ...params } };
    return inc;
  };
  handler.ext.add({
    forType(type, rq) {
      if (isWizard(type)) return handleWizard(handler, type, rq);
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
