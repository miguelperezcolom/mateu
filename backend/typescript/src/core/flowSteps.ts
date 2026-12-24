import { AsyncLocalStorage } from "node:async_hooks";

type Json = Record<string, unknown>;

/**
 * Flows that wait (Mateu 3.4; mirrors Java's ActionDtoMapper): a declared flow without `when`,
 * `onSuccess` or `onError` travels as plain commands, exactly as before; one with any of them
 * travels as ONE `Flow` command carrying the authored steps ({v: 1, steps}), which a renderer that
 * does not know it ignores (its button does nothing). The browser runs it
 * (conformance/client/flow-steps.json).
 */

/** The version of the `Flow` command's data (a new step type raises it). */
export const FLOW_VERSION = 1;
/** The Mateu release whose renderers run flows that wait. */
export const FLOWS_SINCE = "3.4.0";
/** The token a renderer that runs flows adds to X-Mateu-Renderer. */
export const FLOWS_TOKEN = "flows/";

const isStep = (s: unknown): s is Json => !!s && typeof s === "object" && !Array.isArray(s);

/** Whether a step makes its flow one that waits: a condition (any value but blank text), or a branch. */
export function stepWaits(step: unknown): boolean {
  if (!isStep(step)) return false;
  const when = step["when"];
  if (when !== undefined && when !== null && !(typeof when === "string" && when.trim() === "")) return true;
  return step["onSuccess"] !== undefined && step["onSuccess"] !== null
    || step["onError"] !== undefined && step["onError"] !== null;
}

/** Whether a flow waits. */
export function flowWaits(steps: unknown): boolean {
  return Array.isArray(steps) && steps.some(stepWaits);
}

/**
 * A flow's commands on the wire: each step lowered by `lower` as before, or ONE `Flow` command
 * with the authored steps as they are (the browser checks them before it runs anything).
 */
export function flowCommands(steps: unknown[], lower: (step: Json) => Json | undefined): Json[] {
  if (!flowWaits(steps)) return steps.map((s) => lower(s as Json)).filter((c): c is Json => !!c);
  noteFlowServed();
  return [{ type: "Flow", data: { v: FLOW_VERSION, steps } }];
}

const served = new AsyncLocalStorage<{ flow: boolean }>();

/** Runs a request's handling, noting whether it served a `Flow` command. */
export function watchFlows<T>(box: { flow: boolean }, fn: () => T): T {
  return served.run(box, fn);
}

/** A `Flow` command is being served on this request. */
export function noteFlowServed(): void {
  const box = served.getStore();
  if (box) box.flow = true;
}

/** A first-party renderer (a `wire/` header) without the `flows/` token. */
export function predatesFlows(header: string | undefined | null): boolean {
  return !!header && /(?:^|\s)wire\/\d+/.test(header) && !header.includes(FLOWS_TOKEN);
}

const warned = new Set<string>();

/** The warning, once per renderer value, for a renderer that predates flows and was served one. */
export function flowWarningFor(header: string | undefined | null): string | undefined {
  if (!predatesFlows(header)) return undefined;
  const value = header!.trim().replace(/[\r\n\t]/g, " ").slice(0, 120);
  if (warned.has(value) || warned.size >= 100) return undefined;
  warned.add(value);
  return `Renderer '${value}' does not run flows that wait (steps with onSuccess, onError or when): `
    + `its buttons with such a flow do nothing. Upgrade it to Mateu ${FLOWS_SINCE} or later.`;
}

/** Forgets the renderers warned about (tests). */
export function resetFlowWarnings(): void {
  warned.clear();
}
