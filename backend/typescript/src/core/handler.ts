// Builds the sync handler with every request kind wired in.
import type { Logger } from "./errors.js";
import type { Translator } from "./mapper/mapper.js";
import type { MateuRegistry } from "./registry.js";
import { SyncHandler } from "./sync.js";

export interface HandlerOptions {
  translator?: Translator;
  logger?: Logger;
  /** The `specs/ui` directory (routes.yaml, sources.yaml, YAML pages); default MATEU_SPECS_DIR. */
  specsDirectory?: string | null;
  /** The deployment environment (`specs/ui/environments/<name>.yaml`); default MATEU_ENVIRONMENT. */
  environment?: string | null;
}

export function createSyncHandler(registry: MateuRegistry, options: HandlerOptions = {}): SyncHandler {
  const handler = new SyncHandler(registry, { translator: options.translator, logger: options.logger });
  return handler;
}
