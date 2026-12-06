// The error boundary — the TypeScript twin of Java's ErrorBoundary, .NET's Mateu.Core.ErrorBoundary
// and Python's mateu_ui.core.error_boundary. A UserFacingException anywhere in the cause chain is
// shown as written; anything else is a bug: "Something went wrong / An unexpected error occurred.
// Reference: <id>", logged at ERROR under that id. MATEU_ERRORS_DETAILED=true shows the raw error.
// The texts are identical in the four backends — keep them so.
import { randomUUID } from "node:crypto";
import type { Json } from "../dtos/build.js";
import { WIRE_VERSION } from "../dtos/wire.js";
import { UserFacingException } from "../uidl/messages.js";

export const GENERIC_TITLE = "Something went wrong";
export const GENERIC_TEXT = "An unexpected error occurred. Reference: ";
export const DETAILED_ENV = "MATEU_ERRORS_DETAILED";

export function newCorrelationId(): string {
  return randomUUID().replace(/-/g, "").slice(0, 12);
}

function* chain(error: unknown): Generator<unknown> {
  const seen = new Set<unknown>();
  let e: unknown = error;
  while (e !== undefined && e !== null && !seen.has(e)) {
    seen.add(e);
    yield e;
    e = (e as { cause?: unknown }).cause;
  }
}

function message(title: string, text: string): Json {
  return { variant: "error", position: "middle", title, text, duration: 0, persistence: "sticky" };
}

export interface Logger {
  error(message: string, error?: unknown): void;
  warn(message: string): void;
  info?(message: string): void;
}

export const consoleLogger: Logger = {
  error: (m, e) => console.error(`[mateu] ${m}`, e ?? ""),
  warn: (m) => console.warn(`[mateu] ${m}`),
};

export function devMode(): boolean {
  return ["MATEU_DEV", DETAILED_ENV].some((n) => ["1", "true", "yes", "on"].includes((process.env[n] ?? "").trim().toLowerCase()));
}

/** The message the user reads for `error` (logging it when it is a bug). */
export function describe(error: unknown, actionId?: string | null, detailed?: boolean, reference?: string, logger: Logger = consoleLogger): Json {
  for (const e of chain(error)) {
    if (e instanceof UserFacingException) return message(e.title || "Error", e.message);
  }
  const ref = reference ?? newCorrelationId();
  logger.error(`Error handling action ${actionId ?? ""} [ref ${ref}]`, error);
  const show = detailed ?? (process.env[DETAILED_ENV] ?? "").toLowerCase() === "true";
  if (show) {
    const all = [...chain(error)];
    const source = all[all.length - 1] as { name?: string; message?: string };
    return message(source?.name ?? "Error", `${source?.message ?? String(source)} (ref ${ref})`);
  }
  return message(GENERIC_TITLE, GENERIC_TEXT + ref);
}

/** The increment answering a failed request: one error toast. */
export function errorIncrement(error: unknown, correlationId: string, detailed?: boolean, actionId?: string | null, logger?: Logger): Json {
  return { messages: [describe(error, actionId, detailed, correlationId, logger)], wireVersion: WIRE_VERSION };
}
