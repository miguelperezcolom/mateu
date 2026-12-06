// Builds the sync handler with every request kind wired in.
import { AppMapper, isApp, renderApp } from "./app.js";
import { CrudHandler } from "./crud.js";
import { handleWizard } from "./wizard.js";
import { handleEditableView } from "./editableView.js";
import { isEditableView } from "../uidl/editableViews.js";
import { isWizard } from "../uidl/wizard.js";
import { crudElementType, listingTypes } from "../uidl/crud.js";
import { classMarker } from "../uidl/meta.js";
import type { Logger } from "./errors.js";
import type { Translator } from "./mapper/mapper.js";
import { normalizeRoute, typeName, type MateuRegistry } from "./registry.js";
import { SyncHandler } from "./sync.js";

export interface HandlerOptions {
  translator?: Translator;
  logger?: Logger;
  /** The `specs/ui` directory (routes.yaml, sources.yaml, YAML pages); default MATEU_SPECS_DIR. */
  specsDirectory?: string | null;
  /** The deployment environment (`specs/ui/environments/<name>.yaml`); default MATEU_ENVIRONMENT. */
  environment?: string | null;
}

function isTerminalRoute(route: string | null | undefined): boolean {
  const r = (route ?? "").replace(/\/+$/, "");
  return r.endsWith("_no_home_route") || r.endsWith("_page");
}

export function createSyncHandler(registry: MateuRegistry, options: HandlerOptions = {}): SyncHandler {
  const handler = new SyncHandler(registry, { translator: options.translator, logger: options.logger });
  const apps = new AppMapper(handler.mapper, registry);
  handler.ext.add({
    before(rq) {
      // a fresh deep link to a route of the root app: the shell, opening on that route
      if (!rq.actionId && !rq.serverSideType && rq.consumedRoute === "_empty") {
        const appType = registry.appType;
        const route = normalizeRoute(rq.route);
        if (appType && route && registry.resolve(undefined, rq.route) !== appType && registry.resolveByPrefix(rq.route)) {
          return renderApp(handler, apps, appType, rq, rq.route ?? undefined);
        }
      }
      // a menu leaf carries the APP's type: a route the app does not render itself loads its view
      if (!rq.actionId && rq.serverSideType) {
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
      return undefined;
    },
  });
  const cruds = new CrudHandler(handler);
  handler.ext.add({
    forType(type, rq) {
      if (isWizard(type)) return handleWizard(handler, type, rq);
      return undefined;
    },
  });
  const resolveBy = (rq: { serverSideType?: string | null; route?: string | null }, test: (c: Function) => boolean): [Function, string] | undefined => {
    if (rq.serverSideType) {
      const byName = registry.byTypeName(rq.serverSideType);
      if (byName && test(byName)) return [byName, "/" + normalizeRoute(classMarker<string>(byName, "ui"))];
    }
    const pref = registry.resolveByPrefix(rq.route);
    if (pref && test(pref[0])) return [pref[0], "/" + pref[1]];
    return undefined;
  };
  handler.appMapper = apps;
  return handler;
}
