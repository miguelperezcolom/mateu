// Builds the sync handler with every request kind wired in.
import { AppMapper, isApp, renderApp } from "./app.js";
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
      return undefined;
    },
  });
  handler.appMapper = apps;
  return handler;
}
