// Observability of every Mateu request: one span, two metrics and the audit listeners — the
// TypeScript twin of Java's io.mateu.core.infra.observability, .NET's Mateu.Core.Observability and
// Python's mateu_ui.core.observability (same names, attributes and low-cardinality rules).
//
// - Tracing and metrics go through the OpenTelemetry API when `@opentelemetry/api` is installed —
//   an OPTIONAL peer dependency, imported dynamically: an app that has it (and registers an SDK)
//   gets the spans; one that does not pays nothing. MATEU_TELEMETRY_ENABLED=false switches them off.
// - Audit: every ActionAuditListener passed as `auditListeners` hears each request once it ended.
import { AsyncLocalStorage } from "node:async_hooks";
import type { ActionAuditListener, ActionOutcome } from "../uidl/audit.js";
import { UserFacingException } from "../uidl/messages.js";
import type { CallerIdentity } from "./request.js";
import type { RumMeasurement, RumSpan } from "./rum.js";

export const SCOPE = "io.mateu";
export const ENABLED_ENV = "MATEU_TELEMETRY_ENABLED";
export const OTHER = "_other";
export const LOAD = "__load__";
export const MAX_SERIES = 1000;
const MAX_RECORD_IDS = 1000;
const ROUTE_WORDS = new Set(["new", "edit", "view"]);

/* The slice of @opentelemetry/api this module uses. */
interface OtelSpan {
  setAttribute(k: string, v: unknown): void;
  setStatus(s: { code: number; message?: string }): void;
  updateName(n: string): void;
  end(endTime?: unknown): void;
  spanContext(): { traceId: string; spanId: string };
}
type OtelHistogram = { record(v: number, a?: Record<string, unknown>, ctx?: unknown): void };
interface OtelApi {
  trace: {
    getTracer(name: string): { startSpan(name: string, options?: Record<string, unknown>, ctx?: unknown): OtelSpan };
    getSpan(ctx: unknown): { spanContext(): { traceId: string } } | undefined;
    setSpan(ctx: unknown, span: OtelSpan): unknown;
    setSpanContext?(ctx: unknown, spanContext: { traceId: string; spanId: string; traceFlags: number; isRemote?: boolean }): unknown;
  };
  metrics: {
    getMeter(name: string): {
      createHistogram(n: string, o?: Record<string, unknown>): OtelHistogram;
      createCounter(n: string, o?: Record<string, unknown>): { add(v: number, a?: Record<string, unknown>): void };
    };
  };
  context: { active(): unknown };
  propagation: { extract(ctx: unknown, carrier: Record<string, string>): unknown };
  SpanKind: { SERVER: number; INTERNAL: number; CLIENT: number };
  SpanStatusCode: { ERROR: number };
  ROOT_CONTEXT?: unknown;
}

let api: OtelApi | null | undefined;
let loading: Promise<void> | undefined;

/** Loads `@opentelemetry/api` if the app has it (once; never required). */
export function loadOpenTelemetry(): Promise<void> {
  if (!loading) {
    const name = "@opentelemetry/api";
    const attempt: Promise<void> = import(name).then(
      (m: { default?: OtelApi } & OtelApi) => {
        if (loading === attempt) api = (m.trace ? m : m.default) ?? null;
      },
      () => {
        if (loading === attempt) api = null;
      },
    );
    loading = attempt;
  }
  return loading;
}

/** For tests: use this API object (or none). */
export function setOpenTelemetry(otel: unknown): void {
  api = (otel as OtelApi | null) ?? null;
  loading = Promise.resolve();
  instruments = undefined;
  rumInstruments = undefined;
}

export function enabled(): boolean {
  return !!api && (process.env[ENABLED_ENV] ?? "").trim().toLowerCase() !== "false";
}

// ── low-cardinality names (Java TelemetryNames) ──────────────────────────────────────────────────

const NUMERIC = /^-?\d+$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const HEX = /^[0-9a-fA-F]{12,}$/;
const series = new Set<string>();

function idLike(s: string): boolean {
  return NUMERIC.test(s) || UUID.test(s) || HEX.test(s) || (s.length >= 8 && /\d/.test(s)) || s.length > 64;
}

/** The route's template: id-like (or known record) segments as `:id`, no query, no trailing '/'. */
export function routeTemplate(route: string | null | undefined, recordSegments: Iterable<string> = []): string {
  if (!route || !route.trim() || route === "_empty") return "/";
  const known = new Set(recordSegments);
  const segments = route
    .split("?", 1)[0]!
    .split("/")
    .filter((s) => s)
    .map((s) => (idLike(s) || known.has(s) ? ":id" : s));
  return segments.length ? "/" + segments.join("/") : "/";
}

export function actionName(actionId: string | null | undefined): string {
  return actionId ? actionId : LOAD;
}

/** The (route template, action) a request is measured under: refused/not-found = `_other`; ≤ MAX_SERIES pairs. */
export function metricKey(route: string | null | undefined, actionId: string | null | undefined, outcome: ActionOutcome, recordSegments: Iterable<string> = []): [string, string] {
  if (outcome === "forbidden" || outcome === "not_found") return [OTHER, OTHER];
  const template = routeTemplate(route, recordSegments);
  let action = actionName(actionId);
  if (action.length > 128) action = OTHER;
  const key = template + " " + action;
  if (!series.has(key)) {
    if (series.size >= MAX_SERIES) return [OTHER, OTHER];
    series.add(key);
  }
  return [template, action];
}

/** For tests: forget the series seen so far. */
export function resetSeries(): void {
  series.clear();
}

// ── the request ──────────────────────────────────────────────────────────────────────────────────

/** What is known about ONE request while it runs — never any field value. */
export class RequestObservation {
  outcome: ActionOutcome = "ok";
  errorType: string | null = null;
  errorReference: string | null = null;
  readonly at = new Date();
  readonly started = performance.now();
  readonly recordIds: string[] = [];
  readonly recordSegments = new Set<string>();
  span: OtelSpan | null = null;
  ended = false;

  constructor(
    readonly route: string,
    readonly actionId: string,
    public view: string | null,
    readonly correlationId: string | null,
  ) {}
}

const storage = new AsyncLocalStorage<RequestObservation>();
const failedListeners = new Set<Function>();

export function current(): RequestObservation | undefined {
  return storage.getStore();
}

/** Starts observing a request. */
export function begin(route: string | undefined, actionId: string | undefined, serverSideType: string | undefined, correlationId: string | null, headers: Record<string, string> = {}): RequestObservation {
  const o = new RequestObservation(route ?? "", actionId ?? "", serverSideType || null, correlationId);
  if (enabled()) {
    try {
      o.span = startSpan(o, headers);
    } catch {
      /* telemetry never fails a request */
    }
  }
  return o;
}

/** Runs `fn` with `observation` as the current one. */
export function within<T>(observation: RequestObservation, fn: () => T): T {
  return storage.run(observation, fn);
}

function spanName(o: RequestObservation, template: string): string {
  const action = actionName(o.actionId);
  return "mateu " + (action.length > 64 ? OTHER : action) + " " + template;
}

function startSpan(o: RequestObservation, headers: Record<string, string>): OtelSpan {
  const otel = api!;
  let parent = otel.context.active();
  const hasServerSpan = !!otel.trace.getSpan(parent);
  // no HTTP server instrumentation: continue the caller's trace from its traceparent
  if (!hasServerSpan) parent = otel.propagation.extract(parent, headers);
  const template = routeTemplate(o.route);
  const attributes: Record<string, unknown> = { "mateu.route": o.route, "mateu.route.template": template, "mateu.action": actionName(o.actionId) };
  if (o.correlationId) attributes["mateu.correlation_id"] = o.correlationId;
  return otel.trace.getTracer(SCOPE).startSpan(spanName(o, template), { kind: hasServerSpan ? otel.SpanKind.INTERNAL : otel.SpanKind.SERVER, attributes }, parent);
}

function addRecordSegment(o: RequestObservation, segment: string): void {
  if (segment.trim() && !segment.includes("/") && !ROUTE_WORDS.has(segment) && o.recordSegments.size < MAX_RECORD_IDS) o.recordSegments.add(segment);
}

/** The route names a record by this path segment (a crud's `/P-002`): measured as `:id`. */
export function recordSegment(segment: unknown): void {
  const o = current();
  if (o && segment !== undefined && segment !== null) addRecordSegment(o, String(segment));
}

/** The records the action acted on (their ids, as text); nulls are skipped. */
export function recordIds(ids: Iterable<unknown>): void {
  const o = current();
  if (!o) return;
  for (const i of ids) {
    if (i === undefined || i === null) continue;
    const text = String(i);
    if (!o.recordIds.includes(text) && o.recordIds.length < MAX_RECORD_IDS) o.recordIds.push(text);
    addRecordSegment(o, text);
  }
}

export function recordId(id: unknown): void {
  if (id !== undefined && id !== null) recordIds([id]);
}

export function setView(view: string | null | undefined): void {
  const o = current();
  if (o && view) o.view = view;
}

/** The route (or the record it names) does not exist. */
export function notFound(): void {
  const o = current();
  if (o) o.outcome = "not_found";
}

function userFacing(error: unknown): boolean {
  const seen = new Set<unknown>();
  for (let e = error; e && !seen.has(e); e = (e as { cause?: unknown }).cause) {
    seen.add(e);
    if (e instanceof UserFacingException) return true;
  }
  return false;
}

/** How the request ended, from what the error boundary caught. */
export function failed(o: RequestObservation | undefined, error: unknown, options: { forbidden?: boolean; reference?: string } = {}): void {
  if (!o) return;
  o.outcome = options.forbidden ? "forbidden" : userFacing(error) ? "user_error" : "error";
  if (error && typeof error === "object") o.errorType = (error as object).constructor?.name ?? null;
  if (o.outcome === "error") o.errorReference = options.reference ?? null;
}

type Instruments = {
  duration: { record(v: number, a?: Record<string, unknown>): void };
  errors: { add(v: number, a?: Record<string, unknown>): void };
};
let instruments: Instruments | undefined;

function meterInstruments(): Instruments {
  if (!instruments) {
    const meter = api!.metrics.getMeter(SCOPE);
    instruments = {
      duration: meter.createHistogram("mateu.request.duration", { unit: "s", description: "Duration of Mateu requests (sync and sse)" }),
      errors: meter.createCounter("mateu.request.errors", { description: "Mateu requests that ended in an unexpected error" }),
    };
  }
  return instruments;
}

/** Ends the request: its span, its metrics and the audit listeners (each failing one logged once). */
export function end(o: RequestObservation | undefined, listeners: readonly ActionAuditListener[] = [], caller: CallerIdentity | null = null, warn: (m: string) => void = () => {}): void {
  if (!o || o.ended) return;
  o.ended = true;
  const elapsedMs = performance.now() - o.started;
  const span = o.span;
  if (span) {
    try {
      const template = routeTemplate(o.route, o.recordSegments);
      if (template !== routeTemplate(o.route)) {
        span.setAttribute("mateu.route.template", template);
        span.updateName(spanName(o, template));
      }
      if (o.view) span.setAttribute("mateu.view", o.view);
      span.setAttribute("mateu.outcome", o.outcome);
      if (o.recordIds.length) span.setAttribute("mateu.record.count", o.recordIds.length);
      if (o.errorType) span.setAttribute("error.type", o.errorType);
      if (o.errorReference) span.setAttribute("mateu.error.reference", o.errorReference);
      if (o.outcome === "error") span.setStatus({ code: api!.SpanStatusCode.ERROR });
      span.end();
    } catch {
      /* never fails the request */
    }
  }
  if (enabled()) {
    try {
      const { duration, errors } = meterInstruments();
      const [route, action] = metricKey(o.route, o.actionId, o.outcome, o.recordSegments);
      duration.record(elapsedMs / 1000, { "mateu.route.template": route, "mateu.action": action, "mateu.outcome": o.outcome });
      if (o.outcome === "error") errors.add(1, { "mateu.route.template": route, "mateu.action": action, "error.type": o.errorType ?? "_unknown" });
    } catch {
      /* never fails the request */
    }
  }
  if (!listeners.length) return;
  const event = {
    caller,
    route: o.route,
    actionId: o.actionId,
    view: o.view,
    recordIds: [...o.recordIds],
    at: o.at,
    durationMillis: Math.trunc(elapsedMs),
    outcome: o.outcome,
    correlationId: o.correlationId,
    errorReference: o.errorReference,
    reservedAction: o.actionId.startsWith("_"),
  };
  for (const listener of listeners) {
    try {
      listener.onAction(event);
    } catch (e) {
      const cls = (listener as object).constructor;
      if (!failedListeners.has(cls)) {
        failedListeners.add(cls);
        warn(`ActionAuditListener ${cls?.name ?? "?"} failed (logged once): ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
}

/** A child span of the request's around `fn` (a no-op without OpenTelemetry). */
export async function child<T>(name: string, attributes: Record<string, unknown>, fn: () => Promise<T>): Promise<T> {
  if (!enabled()) return fn();
  let span: OtelSpan | undefined;
  try {
    const o = current();
    const parent = o?.span ? api!.trace.setSpan(api!.context.active(), o.span) : undefined;
    const attrs = Object.fromEntries(Object.entries(attributes).filter(([, v]) => v !== undefined && v !== null));
    span = api!.trace.getTracer(SCOPE).startSpan(name, { kind: api!.SpanKind.CLIENT, attributes: attrs }, parent);
  } catch {
    return fn();
  }
  try {
    return await fn();
  } catch (e) {
    span.setStatus({ code: api!.SpanStatusCode.ERROR, message: e instanceof Error ? e.message : undefined });
    throw e;
  } finally {
    span.end();
  }
}

// ── Real User Monitoring (core/rum.ts) ───────────────────────────────────────────────────────────

/** Seconds buckets for what a user waits: 25 ms … 30 s (Java's RUM_SECONDS). */
export const RUM_SECONDS_BUCKETS = [0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1, 1.5, 2, 2.5, 4, 6, 10, 30];
/** CLS buckets around Google's 0.1 (good) and 0.25 (poor) thresholds. */
export const RUM_CLS_BUCKETS = [0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1];

let rumInstruments: Map<string, OtelHistogram> | undefined;

function rumHistograms(): Map<string, OtelHistogram> {
  if (!rumInstruments) {
    const meter = api!.metrics.getMeter(SCOPE);
    const seconds = (name: string, description: string) => meter.createHistogram(name, { unit: "s", description, advice: { explicitBucketBoundaries: RUM_SECONDS_BUCKETS } });
    rumInstruments = new Map([
      ["mateu.rum.action.duration", seconds("mateu.rum.action.duration", "What a user waited for an action or a route load, measured in the browser: total (input to paint), network and render")],
      ["mateu.rum.web_vital.duration", seconds("mateu.rum.web_vital.duration", "Core Web Vitals in seconds: LCP, INP, TTFB, FCP")],
      ["mateu.rum.long_task.duration", seconds("mateu.rum.long_task.duration", "Main-thread long tasks (50 ms or more)")],
      ["mateu.rum.cls", meter.createHistogram("mateu.rum.cls", { unit: "1", description: "Cumulative Layout Shift per page view, measured in the browser", advice: { explicitBucketBoundaries: RUM_CLS_BUCKETS } })],
    ]);
  }
  return rumInstruments;
}

/** The root context, carrying the browser's span as a remote, sampled parent when there is one. */
function remoteContext(traceId: string | undefined, spanId: string | undefined): unknown {
  const otel = api!;
  const root = otel.ROOT_CONTEXT ?? otel.context.active();
  if (!traceId || !spanId || !otel.trace.setSpanContext) return root;
  return otel.trace.setSpanContext(root, { traceId, spanId, traceFlags: 1, isRemote: true });
}

/**
 * Records RUM measurements (each in its remote trace's context, so exemplars link the bucket to the
 * trace) and — with `withSpans` — the `mateu.rum` CLIENT spans, child of the browser span. A no-op
 * without OpenTelemetry (or with MATEU_TELEMETRY_ENABLED=false); never throws.
 */
export function recordRum(measurements: readonly RumMeasurement[], spans: readonly RumSpan[], withSpans: boolean): void {
  if (!enabled()) return;
  try {
    const histograms = rumHistograms();
    for (const m of measurements) histograms.get(m.instrument)?.record(m.value, { ...m.attributes }, remoteContext(m.traceId, m.parentSpanId));
    if (!withSpans) return;
    const tracer = api!.trace.getTracer(SCOPE);
    for (const s of spans) {
      const span = tracer.startSpan(s.name, { kind: api!.SpanKind.CLIENT, startTime: new Date(s.startEpochMillis), attributes: { ...s.attributes } }, remoteContext(s.traceId, s.parentSpanId));
      if (s.attributes["mateu.outcome"] === "error") span.setStatus({ code: api!.SpanStatusCode.ERROR });
      span.end(new Date(s.startEpochMillis + s.durationMillis));
    }
  } catch {
    /* RUM recording never fails the endpoint */
  }
}
