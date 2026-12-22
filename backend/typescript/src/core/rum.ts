// Real User Monitoring (RUM): what a renderer's `POST …/mateu/v3/client-metrics` body becomes — the
// measurements to record and the `mateu.rum` spans to write — plus the endpoint's settings, its
// per-client rate limit and the series guard. The TypeScript twin of Java's RumIngest +
// ClientMetrics (design/rum.md), pinned with the other backends by conformance/rum/ingest.json.
//
// The normaliser is PURE (no OpenTelemetry, no I/O). The body is a closed schema: only known event
// types, known fields, numbers and validated identifiers survive. No text the user typed can reach
// a metric: routes are templated (the request metric's rules, observability.routeTemplate), action
// ids and routes are checked against a charset and a length, every enum against an allow-list —
// anything else is `_other`. A per-process series guard caps the (route, action) pairs RUM may
// mint, since the endpoint is open to anonymous callers.
import { LOAD, OTHER, routeTemplate } from "./observability.js";

export const ACTION_DURATION = "mateu.rum.action.duration";
export const WEB_VITAL_DURATION = "mateu.rum.web_vital.duration";
export const CLS = "mateu.rum.cls";
export const LONG_TASK_DURATION = "mateu.rum.long_task.duration";

export const ROUTE_TEMPLATE = "mateu.route.template";
export const ACTION = "mateu.action";
export const RENDERER = "mateu.renderer";
export const PHASE = "mateu.rum.phase";
export const OUTCOME = "mateu.outcome";
export const VITAL = "mateu.rum.vital";

/** Events beyond this many in one body are ignored. */
export const MAX_EVENTS_PER_BODY = 50;
/** A duration above ten minutes is not a measurement, it is a bug or a forgery: dropped. */
export const MAX_DURATION_MS = 600_000;
export const MAX_CLS = 100;
/** The series key part for page-level events (vitals, long tasks), which have no action. */
const PAGE = "__page__";

const RENDERERS = new Set(["vaadin", "vaadin-aura", "redwood", "primer", "ui5", "slds", "react-native", "intellij", "vscode"]);
const OUTCOMES = new Set(["ok", "error", "cancelled"]);
const DURATION_VITALS = new Set(["lcp", "inp", "ttfb", "fcp"]);
const ROUTE_CHARS = /^[A-Za-z0-9_\-./:~]{1,200}$/;
const ACTION_CHARS = /^[A-Za-z0-9_\-.:/#@]{1,128}$/;
const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;
const ZEROS = /^0+$/;

/** One recording: instrument, value in its unit (seconds, or unitless for CLS), attributes. */
export interface RumMeasurement {
  instrument: string;
  value: number;
  attributes: Record<string, string>;
  /** The trace the recording is made in (a valid, sampled traceparent of an action), else absent. */
  traceId?: string;
  parentSpanId?: string;
}

/** A `mateu.rum` span standing for the browser's wait, child of the browser span. */
export interface RumSpan {
  name: string;
  traceId: string;
  parentSpanId: string;
  startEpochMillis: number;
  durationMillis: number;
  attributes: Record<string, string | number>;
}

/** What a body comes to: the status to answer and what to record. */
export interface RumResult {
  status: 204 | 400;
  measurements: RumMeasurement[];
  spans: RumSpan[];
}

const badRequest = (): RumResult => ({ status: 400, measurements: [], spans: [] });

/** The (route template, action) pairs RUM has minted, capped. */
export class SeriesGuard {
  readonly cap: number;
  private readonly keys = new Set<string>();

  constructor(cap: number) {
    this.cap = Math.max(0, Math.trunc(cap));
  }

  /** [route, action] as measured: both `_other` past the cap. */
  admit(route: string, action: string): [string, string] {
    const key = route + " " + action;
    if (!this.keys.has(key)) {
      if (this.keys.size >= this.cap) return [OTHER, OTHER];
      this.keys.add(key);
    }
    return [route, action];
  }

  reset(): void {
    this.keys.clear();
  }
}

type Obj = Record<string, unknown>;

const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
/** A finite, non-negative JSON number, else undefined (a string "1200" or a boolean is not a number). */
const number = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

/** The body text, normalised (malformed JSON = 400). `now` is the server's clock (epoch ms). */
export function normalizeRumText(body: string, guard: SeriesGuard, now: number): RumResult {
  let root: unknown;
  try {
    root = JSON.parse(body);
  } catch {
    return badRequest();
  }
  return normalizeRum(root, guard, now);
}

/** An already parsed body, normalised. `now` is the server's clock (epoch ms), for the spans' start. */
export function normalizeRum(root: unknown, guard: SeriesGuard, now: number): RumResult {
  if (!isObject(root)) return badRequest();
  const events = root["events"];
  if (!Array.isArray(events)) return badRequest();
  const renderer = rendererOf(root["renderer"]);
  const measurements: RumMeasurement[] = [];
  const spans: RumSpan[] = [];
  for (const event of events.slice(0, MAX_EVENTS_PER_BODY)) {
    if (!isObject(event)) continue;
    const type = text(event["t"]);
    if (type === "vital") vital(event, renderer, guard, measurements);
    else if (type === "action") action(event, renderer, guard, now, measurements, spans);
    else if (type === "longtask") longTask(event, renderer, guard, measurements);
  }
  return { status: 204, measurements, spans };
}

function page(route: string, renderer: string, vital?: string): Record<string, string> {
  const attributes: Record<string, string> = { [ROUTE_TEMPLATE]: route, [RENDERER]: renderer };
  if (vital) attributes[VITAL] = vital;
  return attributes;
}

function vital(event: Obj, renderer: string, guard: SeriesGuard, out: RumMeasurement[]): void {
  const raw = text(event["name"]);
  if (raw === undefined) return;
  const name = raw.toLowerCase();
  const value = number(event["value"]);
  if (value === undefined) return;
  const cls = name === "cls";
  if (cls ? value > MAX_CLS : !DURATION_VITALS.has(name) || value > MAX_DURATION_MS) return;
  const route = guard.admit(routeOf(event["route"]), PAGE)[0];
  if (cls) out.push({ instrument: CLS, value, attributes: page(route, renderer) });
  else out.push({ instrument: WEB_VITAL_DURATION, value: value / 1000, attributes: page(route, renderer, name) });
}

function longTask(event: Obj, renderer: string, guard: SeriesGuard, out: RumMeasurement[]): void {
  const value = number(event["value"]);
  if (value === undefined || value > MAX_DURATION_MS) return;
  const route = guard.admit(routeOf(event["route"]), PAGE)[0];
  out.push({ instrument: LONG_TASK_DURATION, value: value / 1000, attributes: page(route, renderer) });
}

function action(event: Obj, renderer: string, guard: SeriesGuard, now: number, out: RumMeasurement[], spans: RumSpan[]): void {
  const total = number(event["total"]);
  if (total === undefined || total > MAX_DURATION_MS) return;
  const [route, actionId] = guard.admit(routeOf(event["route"]), actionOf(event["action"]));
  const outcome = outcomeOf(event["outcome"]);
  const trace = traceOf(text(event["traceparent"]));
  const phases: [string, number][] = [["total", total]];
  for (const phase of ["network", "render"]) {
    const value = number(event[phase]);
    if (value !== undefined && value <= MAX_DURATION_MS) phases.push([phase, value]);
  }
  for (const [phase, value] of phases) {
    const m: RumMeasurement = {
      instrument: ACTION_DURATION,
      value: value / 1000,
      attributes: { [ROUTE_TEMPLATE]: route, [ACTION]: actionId, [RENDERER]: renderer, [PHASE]: phase, [OUTCOME]: outcome },
    };
    if (trace) {
      m.traceId = trace.traceId;
      m.parentSpanId = trace.spanId;
    }
    out.push(m);
  }
  if (!trace) return;
  const duration = Math.round(total);
  const start = number(event["start"]);
  const startAt = start !== undefined && Math.abs(start - now) <= MAX_DURATION_MS ? Math.round(start) : now - duration;
  const attributes: Record<string, string | number> = { [ROUTE_TEMPLATE]: route, [ACTION]: actionId, [RENDERER]: renderer, [OUTCOME]: outcome };
  for (const [phase, value] of phases) if (phase !== "total") attributes[`mateu.rum.${phase}_ms`] = Math.round(value);
  spans.push({ name: spanName(actionId, route), traceId: trace.traceId, parentSpanId: trace.spanId, startEpochMillis: startAt, durationMillis: duration, attributes });
}

/**
 * The trace and span id of a valid, SAMPLED W3C traceparent (version 00), else undefined — an
 * unsampled trace is not one the backend keeps, so nothing links to it.
 */
export function traceOf(traceparent: string | undefined | null): { traceId: string; spanId: string } | undefined {
  if (!traceparent) return undefined;
  const m = TRACEPARENT.exec(traceparent);
  if (!m || ZEROS.test(m[1]!) || ZEROS.test(m[2]!) || (Number.parseInt(m[3]!, 16) & 1) !== 1) return undefined;
  return { traceId: m[1]!, spanId: m[2]! };
}

export function spanName(action: string, route: string): string {
  return "mateu.rum " + action + " " + route;
}

export function routeOf(v: unknown): string {
  const template = routeTemplate(text(v) ?? "");
  return ROUTE_CHARS.test(template) ? template : OTHER;
}

export function actionOf(v: unknown): string {
  const raw = text(v);
  if (!raw) return LOAD;
  return ACTION_CHARS.test(raw) ? raw : OTHER;
}

export function rendererOf(v: unknown): string {
  const raw = text(v);
  if (raw === undefined) return OTHER;
  const name = raw.toLowerCase();
  return RENDERERS.has(name) ? name : OTHER;
}

export function outcomeOf(v: unknown): string {
  const raw = text(v);
  if (raw === undefined) return "ok";
  return OUTCOMES.has(raw) ? raw : OTHER;
}

// ── the endpoint's settings, rate limit and series guard (Java ClientMetrics) ────────────────────

/** Every UI's base URL followed by this is the endpoint. */
export const PATH_SUFFIX = "/mateu/v3/client-metrics";
/** The response header that tells a renderer RUM is on, and how. */
export const HEADER = "X-Mateu-Rum";
export const MAX_BODY_BYTES = 16 * 1024;
export const DEFAULT_SAMPLE_RATE = 0.1;
export const DEFAULT_MAX_MEASUREMENTS_PER_MINUTE = 600;
export const DEFAULT_MAX_SERIES = 500;
const MAX_TRACKED_CLIENTS = 10_000;

/** Real User Monitoring of a `MateuHttp` (OFF by default). Each option wins over its env variable. */
export interface RumOptions {
  /** Serve `POST <base>/mateu/v3/client-metrics` and stamp `X-Mateu-Rum` (env MATEU_RUM_ENABLED; default false). */
  enabled?: boolean;
  /** The fraction of browser tabs that report, clamped to [0, 1] (env MATEU_RUM_SAMPLE_RATE; default 0.1). */
  sampleRate?: number;
  /** Sampled tabs send a W3C traceparent with every Mateu request (env MATEU_RUM_TRACE_PROPAGATION; default true). */
  tracePropagation?: boolean;
  /** Write a `mateu.rum <action> <route>` span per traced action (env MATEU_RUM_SPANS; default true). */
  spans?: boolean;
  /** Measurements one client (principal, else address) may record per minute; past it 429 (env MATEU_RUM_MAX_MEASUREMENTS_PER_MINUTE; default 600). */
  maxMeasurementsPerMinute?: number;
  /** Distinct (route template, action) pairs RUM may mint per process (env MATEU_RUM_MAX_SERIES; default 500). */
  maxSeries?: number;
}

export type RumSettings = Required<RumOptions>;

type Env = Record<string, string | undefined>;

const envText = (env: Env, name: string) => (env[name] ?? "").trim().toLowerCase();

function envFlag(env: Env, name: string, fallback: boolean): boolean {
  const v = envText(env, name);
  if (["1", "true", "yes"].includes(v)) return true;
  if (["0", "false", "no"].includes(v)) return false;
  return fallback;
}

function envInt(env: Env, name: string): number | undefined {
  const raw = (env[name] ?? "").trim();
  return /^[0-9]+$/.test(raw) ? Number.parseInt(raw, 10) : undefined;
}

function envNumber(env: Env, name: string): number | undefined {
  const raw = (env[name] ?? "").trim();
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

const nonNegativeInt = (v: number | undefined, fallback: number) => (v !== undefined && Number.isFinite(v) ? Math.max(0, Math.trunc(v)) : fallback);

/** The effective settings: each option, else its env variable, else the default. */
export function rumSettings(options: RumOptions = {}, env: Env = process.env): RumSettings {
  const rate = options.sampleRate ?? envNumber(env, "MATEU_RUM_SAMPLE_RATE");
  return {
    enabled: options.enabled ?? envFlag(env, "MATEU_RUM_ENABLED", false),
    sampleRate: rate !== undefined && Number.isFinite(rate) ? Math.max(0, Math.min(1, rate)) : DEFAULT_SAMPLE_RATE,
    tracePropagation: options.tracePropagation ?? envFlag(env, "MATEU_RUM_TRACE_PROPAGATION", true),
    spans: options.spans ?? envFlag(env, "MATEU_RUM_SPANS", true),
    maxMeasurementsPerMinute: nonNegativeInt(options.maxMeasurementsPerMinute ?? envInt(env, "MATEU_RUM_MAX_MEASUREMENTS_PER_MINUTE"), DEFAULT_MAX_MEASUREMENTS_PER_MINUTE),
    maxSeries: nonNegativeInt(options.maxSeries ?? envInt(env, "MATEU_RUM_MAX_SERIES"), DEFAULT_MAX_SERIES),
  };
}

/** A rate as the header writes it: at most 4 decimals, no trailing zeros (0.1, 1, 0.0125). */
export function formatRate(rate: number): string {
  const t = rate.toFixed(4).replace(/0+$/, "");
  return t.endsWith(".") ? t.slice(0, -1) : t;
}

/** The value of `X-Mateu-Rum`, or undefined when RUM is off. */
export function rumHeader(settings: RumSettings): string | undefined {
  if (!settings.enabled) return undefined;
  return `sample=${formatRate(settings.sampleRate)};traces=${settings.tracePropagation ? 1 : 0}`;
}

/** Whether a request path (no query) is a client-metrics endpoint: any base, the suffix not inside another Mateu path. */
export function isRumEndpoint(path: string): boolean {
  return path.endsWith(PATH_SUFFIX) && path.indexOf("/mateu/v3/") === path.length - PATH_SUFFIX.length;
}

let guard: SeriesGuard | undefined;
const windows = new Map<string, { used: number }>();
let windowStartedAt = 0;

/** The process' series guard (renewed when the cap changes). */
export function seriesGuard(cap: number): SeriesGuard {
  if (!guard || guard.cap !== Math.max(0, Math.trunc(cap))) guard = new SeriesGuard(cap);
  return guard;
}

/** The rate-limit key: the principal, else the client address — never recorded anywhere. */
export function clientKey(user: string | null | undefined, address: string | null | undefined): string {
  if (user && user.trim()) return "user:" + user;
  return address && address.trim() ? "addr:" + address : "anonymous";
}

/** How many of `wanted` measurements `key` may still record this minute (and counts them). */
export function admit(key: string, wanted: number, cap: number, now: number): number {
  if (now - windowStartedAt >= 60_000 || windows.size > MAX_TRACKED_CLIENTS) {
    windows.clear();
    windowStartedAt = now;
  }
  let used = windows.get(key);
  if (!used) windows.set(key, (used = { used: 0 }));
  const granted = Math.max(0, Math.min(wanted, cap - used.used));
  used.used += granted;
  return granted;
}

/** For tests: forget the rate-limit windows and the series minted. */
export function resetRum(): void {
  windows.clear();
  windowStartedAt = 0;
  guard?.reset();
}
