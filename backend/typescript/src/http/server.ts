// The framework-neutral HTTP core: everything the other servers do at the transport, in one
// `(request) → response` function the adapters (node, express, fastify, hono, fetch) only
// translate to and from. Routes, headers and texts are Java's / .NET's / Python's:
//
//   POST <base>/mateu/v3/sync/<route>   the sync API (JSON RunActionRq → UIIncrement)
//   POST <base>/mateu/v3/sse/<route>    the same answer as text/event-stream `data:` events: one,
//                                       or — a LongTask, `_progress-resume`, `_live-updates` — many
//   GET  <mount>, deep links, /assets/… the renderer's page and files (`ui` / MATEU_UI)
//
// Mateu never authenticates: the adapter hands over the identity the HOST authenticated
// (`principal`), anonymous otherwise. CORS is OFF unless origins are listed.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Json } from "../dtos/build.js";
import { WIRE_VERSION } from "../dtos/wire.js";
import { consoleLogger, devMode, errorIncrement, newCorrelationId, type Logger } from "../core/errors.js";
import { createSyncHandler, type HandlerOptions } from "../core/handler.js";
import { MateuRegistry, typeName } from "../core/registry.js";
import { withRequest, type CallerIdentity, type RequestContext, type RunActionRq } from "../core/request.js";
import type { SyncHandler } from "../core/sync.js";
import { classMarker } from "../uidl/meta.js";
import { MateuForbiddenException } from "../uidl/messages.js";
import * as page from "./ui-page.js";
import { trimSlashes } from "../core/paths.js";
import { colorSchemeWireValue } from "../core/colorSchemes.js";
import * as progress from "../core/progress.js";
import * as observability from "../core/observability.js";
import type { ActionAuditListener } from "../uidl/audit.js";
import { DeliveryQueue, type Delivery } from "../core/progress.js";
import { LiveHeaderValues } from "../uidl/live.js";
import { increment } from "../core/sync.js";

export const CORRELATION_HEADER = "X-Mateu-Correlation-Id";
export const BUILD_HEADER = "X-Mateu-Build";
export const RENDERER_HEADER = "X-Mateu-Renderer";
export const JSON_BODIES_ONLY_MESSAGE = "Mateu endpoints accept only application/json bodies";
export const FORBIDDEN_BODY = { messages: [{ variant: "error", position: "middle", title: "", text: "Forbidden", duration: 0 }] };
export const SSE_HEADERS: Record<string, string> = { "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" };
/** The package version (the release job stamps package.json from the release tag). */
export const PACKAGE_VERSION: string = (() => {
  try {
    const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version?: string };
    return pkg.version ?? "0.0.0-dev";
  } catch {
    return "0.0.0-dev";
  }
})();

export interface MateuHttpRequest {
  method: string;
  /** The request path, optionally with its query string (`/mateu/v3/sync/orders?x=1`). */
  path: string;
  /** Header names in any case. */
  headers: Record<string, string | string[] | undefined>;
  /** The raw body (string or bytes), or an already parsed JSON object. */
  body?: string | Uint8Array | Json | null;
  /** Who is calling, as the HOST authenticated them (null / absent = anonymous). */
  principal?: CallerIdentity | null;
}

export interface MateuHttpResponse {
  status: number;
  headers: Record<string, string>;
  /**
   * The body: whole, or — a long-running SSE stream — its events as they come. An adapter writes a
   * streamed body chunk by chunk and calls its iterator's `return()` when the client goes away.
   */
  body: string | Uint8Array | AsyncIterable<string>;
}

function flatHeadersOf(headers: MateuHttpRequest["headers"]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) if (v !== undefined) out[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
  return out;
}

/** Whether a response body is streamed (a long-running SSE answer). */
export function isStreamedBody(body: MateuHttpResponse["body"]): body is AsyncIterable<string> {
  return typeof body === "object" && body !== null && Symbol.asyncIterator in body;
}

// the optional OpenTelemetry API, looked for once when the module loads (never required)
void observability.loadOpenTelemetry();

/** The open-ended live-updates stream: an empty heartbeat this often, closing after `maxSeconds`. */
export const LIVE_UPDATES = { heartbeatSeconds: 20, maxSeconds: 300 };

const CLOSE = Symbol("mateu-stream-close");

/** A stream body whose iterator's `return()` first wakes the producer (it may be waiting). */
function closableBody(source: AsyncGenerator<string>, wake: () => void): AsyncIterable<string> {
  return {
    [Symbol.asyncIterator]: () => ({
      next: () => source.next(),
      return: async () => {
        wake();
        await source.return(undefined);
        return { done: true as const, value: undefined };
      },
    }),
  };
}

export interface MateuHttpOptions extends HandlerOptions {
  /** The mount the app is served under (`""` = the root, `"/shop"`). */
  baseUrl?: string;
  /** Origins allowed to call the API cross-site; CORS is OFF otherwise (env MATEU_CORS_ALLOWED_ORIGINS). */
  corsOrigins?: string[];
  /** The id every Mateu response carries in X-Mateu-Build (env MATEU_BUILD_ID, else derived). */
  buildId?: string;
  /** A renderer jar (io.mateu:mateu-vaadin, …) or its `static/` folder to serve (env MATEU_UI). */
  ui?: string;
  /** The page title when the app declares none. */
  title?: string;
  /** Show raw exceptions in the error toast (env MATEU_ERRORS_DETAILED=true / MATEU_DEV=true). */
  dev?: boolean;
  /**
   * How long a LongTask keeps running with nobody watching its stream, so a reload can resume it
   * (seconds; env MATEU_PROGRESS_REATTACH_GRACE_SECONDS, default 60; 0 = cancel on close).
   */
  progressReattachGraceSeconds?: number;
  /** Hear every Mateu request once it has ended — the hook for an audit trail (EXPERIMENTAL). */
  auditListeners?: ActionAuditListener[];
}

function header(headers: MateuHttpRequest["headers"], name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === wanted) return Array.isArray(v) ? v.join(", ") : v;
  }
  return undefined;
}

export function isJsonContentType(contentType: string | undefined): boolean {
  if (!contentType || !contentType.trim()) return false;
  const media = contentType.split(";", 1)[0]!.trim().toLowerCase();
  return media === "application/json" || (media.startsWith("application/") && media.endsWith("+json"));
}

/** An override reduced to `[A-Za-z0-9._-]` and 64 chars; undefined when nothing usable is left. */
export function sanitizeBuildId(value: string | undefined): string | undefined {
  if (!value || !value.trim()) return undefined;
  const clean = value.trim().replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64);
  return clean || undefined;
}

/** First 16 hex chars of SHA-256 over the package version and the registered class names. */
export function computeBuildId(classes: Function[]): string {
  const sha = createHash("sha256");
  sha.update(`mateu-server=${PACKAGE_VERSION}\n`);
  for (const name of classes.map((c) => typeName(c)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    sha.update(`type=${name}\n`);
    const source = Function.prototype.toString.call(classes.find((c) => typeName(c) === name));
    sha.update(source);
    sha.update("\n");
  }
  return sha.digest("hex").slice(0, 16);
}

/** The first language of an Accept-Language header (`es-ES,es;q=0.9` → `es-ES`). */
export function acceptLanguage(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const first = value.split(",")[0]?.split(";")[0]?.trim();
  return first && first !== "*" ? first : undefined;
}

const warnedRenderers = new Set<string>();

export class MateuHttp {
  readonly handler: SyncHandler;
  readonly registry: MateuRegistry;
  readonly baseUrl: string;
  readonly buildId: string;
  readonly corsOrigins: string[];
  readonly renderer?: page.RendererFiles;
  readonly logger: Logger;
  private readonly options: MateuHttpOptions;

  constructor(classes: Function[] | MateuRegistry, options: MateuHttpOptions = {}) {
    this.options = options;
    this.registry = classes instanceof MateuRegistry ? classes : new MateuRegistry(classes);
    this.handler = createSyncHandler(this.registry, options);
    this.logger = options.logger ?? consoleLogger;
    const mount = trimSlashes((options.baseUrl ?? ""));
    this.baseUrl = mount ? "/" + mount : "";
    this.buildId = sanitizeBuildId(options.buildId) ?? sanitizeBuildId(process.env["MATEU_BUILD_ID"]) ?? computeBuildId(this.registry.classes());
    const fromEnv = (process.env["MATEU_CORS_ALLOWED_ORIGINS"] ?? "")
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean);
    this.corsOrigins = options.corsOrigins ?? fromEnv;
    this.renderer = page.configuredRenderer(options.ui);
    if (options.progressReattachGraceSeconds !== undefined) progress.configureProgress({ graceSeconds: options.progressReattachGraceSeconds });
  }

  /** The page title: the root app's declared title, else the option, else "Mateu". */
  title(): string {
    const app = this.registry.appType;
    const declared = app ? ((classMarker<{ title?: string }>(app, "app")?.title as string | undefined) ?? classMarker<string>(app, "title")) : undefined;
    return declared ?? this.options.title ?? "Mateu";
  }

  /**
   * The default colour scheme ("light" / "dark") of the root app, else — a YAML-only mount — of
   * its `type: AppShell` (Java's YamlMounts), else undefined (the device's).
   */
  colorScheme(): string | undefined {
    const app = this.registry.appType;
    if (app) return colorSchemeWireValue(classMarker<{ defaultColorScheme?: string }>(app, "app")?.defaultColorScheme);
    const shell = this.handler.mountShell(this.baseUrl);
    return shell ? colorSchemeWireValue(shell["defaultColorScheme"] as string | undefined) : undefined;
  }

  async handle(rq: MateuHttpRequest): Promise<MateuHttpResponse> {
    const url = new URL(rq.path, "https://mateu.local");
    const path = decodeURIComponent(url.pathname);
    const method = rq.method.toUpperCase();
    const mateuPath = path.includes("/mateu/");
    const response = await this.route(method, path, url, rq);
    if (mateuPath) {
      response.headers[BUILD_HEADER] = this.buildId;
      this.cors(rq, response);
    }
    return response;
  }

  private cors(rq: MateuHttpRequest, response: MateuHttpResponse): void {
    const origin = header(rq.headers, "origin");
    if (!origin || !this.corsOrigins.length) return;
    const any = this.corsOrigins.includes("*");
    if (!any && !this.corsOrigins.includes(origin)) return;
    // never `*` with credentials: the allowed origin is echoed
    response.headers["Access-Control-Allow-Origin"] = any ? "*" : origin;
    if (!any) {
      response.headers["Vary"] = "Origin";
      response.headers["Access-Control-Allow-Credentials"] = "true";
    }
    response.headers["Access-Control-Expose-Headers"] = `${CORRELATION_HEADER}, ${BUILD_HEADER}`;
  }

  private async route(method: string, path: string, url: URL, rq: MateuHttpRequest): Promise<MateuHttpResponse> {
    const base = this.baseUrl;
    const api = base + "/mateu/v3/";
    if (path.startsWith(api) || path.startsWith("/mateu/v3/")) {
      const rest = path.startsWith(api) ? path.slice(api.length) : path.slice("/mateu/v3/".length);
      const [kind, ...tail] = rest.split("/");
      if (kind === "sync" || kind === "sse") {
        if (method === "OPTIONS") return this.preflight(rq);
        if (method !== "POST") return { status: 405, headers: { Allow: "POST" }, body: "" };
        return this.sync(kind, tail.join("/"), url, rq);
      }
      return { status: 404, headers: {}, body: "" };
    }
    if (method === "GET" || method === "HEAD") {
      const served = this.servePage(path, rq);
      if (served) {
        if (method === "HEAD") served.body = "";
        return served;
      }
    }
    return { status: 404, headers: {}, body: "" };
  }

  private preflight(rq: MateuHttpRequest): MateuHttpResponse {
    const origin = header(rq.headers, "origin");
    if (!origin || !this.corsOrigins.length || (!this.corsOrigins.includes("*") && !this.corsOrigins.includes(origin))) {
      return { status: 403, headers: {}, body: "" };
    }
    return {
      status: 204,
      headers: {
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": header(rq.headers, "access-control-request-headers") ?? "*",
        "Access-Control-Max-Age": "600",
      },
      body: "",
    };
  }

  private body(rq: MateuHttpRequest): Json {
    const b = rq.body;
    if (b === undefined || b === null) return {};
    if (typeof b === "string") return b.trim() ? (JSON.parse(b) as Json) : {};
    if (b instanceof Uint8Array) {
      const text = Buffer.from(b).toString("utf8");
      return text.trim() ? (JSON.parse(text) as Json) : {};
    }
    return b as Json;
  }

  private async sync(kind: string, route: string, url: URL, rq: MateuHttpRequest): Promise<MateuHttpResponse> {
    if (!isJsonContentType(header(rq.headers, "content-type"))) {
      return { status: 415, headers: { "Content-Type": "text/plain; charset=utf-8" }, body: JSON_BODIES_ONLY_MESSAGE };
    }
    this.noteRenderer(header(rq.headers, RENDERER_HEADER));
    const correlationId = header(rq.headers, CORRELATION_HEADER)?.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64) || newCorrelationId();
    const headers: Record<string, string> = { [CORRELATION_HEADER]: correlationId };
    let parsed: RunActionRq | undefined;
    let payload: Json;
    let status = 200;
    // the SSE endpoint collects the stream of a LongTask the action returns (core/progress.ts)
    const streams: AsyncGenerator<Json>[] | undefined = kind === "sse" ? [] : undefined;
    let ctx: RequestContext | undefined;
    let observation: observability.RequestObservation | undefined;
    try {
      parsed = this.body(rq) as RunActionRq;
      if (!parsed.route) parsed.route = route;
      observation = observability.begin(parsed.route, parsed.actionId ?? undefined, parsed.serverSideType ?? undefined, correlationId, flatHeadersOf(rq.headers));
      const query: Record<string, string> = {};
      url.searchParams.forEach((v, k) => (query[k] = v));
      const flatHeaders = flatHeadersOf(rq.headers);
      const request = parsed;
      ctx = { identity: rq.principal ?? null, locale: acceptLanguage(header(rq.headers, "accept-language")) ?? null, headers: flatHeaders, query, pendingStreams: streams, baseUrl: this.baseUrl };
      if (kind === "sse" && request.actionId === progress.RESUME_ACTION) {
        return { status: 200, headers: { ...headers, ...SSE_HEADERS, "Content-Type": "text/event-stream; charset=utf-8" }, body: this.resumeStream(request, ctx) };
      }
      const requestContext = ctx;
      payload = await observability.within(observation, () => withRequest(requestContext, () => this.handler.handle(request)));
    } catch (error) {
      if (error instanceof MateuForbiddenException) {
        this.logger.warn(`Forbidden [ref ${correlationId}]: ${error.message}`);
        status = 403;
        payload = FORBIDDEN_BODY;
        observability.failed(observation, error, { forbidden: true });
      } else {
        payload = errorIncrement(error, correlationId, this.options.dev ?? devMode(), parsed?.actionId ?? null, this.logger);
        observability.failed(observation, error, { reference: correlationId });
      }
    }
    observability.end(observation, this.options.auditListeners ?? [], rq.principal ?? null, (m) => this.logger.warn(m));
    const json = JSON.stringify(payload);
    if (kind === "sse" && status === 200) {
      const sseHeaders = { ...headers, ...SSE_HEADERS, "Content-Type": "text/event-stream; charset=utf-8" };
      if (streams?.length && ctx) return { status, headers: sseHeaders, body: this.taskStream(payload, streams[0]!, ctx) };
      if (parsed?.actionId === "_live-updates" && ctx) return { status, headers: sseHeaders, body: this.liveStream(payload, parsed, ctx) };
      return { status, headers: sseHeaders, body: `data: ${json}\n\n` };
    }
    return { status, headers: { ...headers, "Content-Type": "application/json" }, body: json };
  }

  /**
   * A LongTask's SSE stream: its first increment, then each update as the work produces it. The
   * work runs HOT (core/progress.ts `HotTask`): this stream is its first subscriber, a resume of the
   * same caller may join; the client going away only unsubscribes — with nobody left the grace
   * period starts and, unless a resume arrives, the task is cancelled.
   */
  private taskStream(first: Json, increments: AsyncGenerator<Json>, ctx: RequestContext): AsyncIterable<string> {
    const task = progress.hot(progress.taskIdOf(first) ?? "", increments);
    const queue = new DeliveryQueue<Delivery | typeof CLOSE>();
    const subscription = task.subscribe(queue.push);
    withRequest(ctx, () => task.start());
    return closableBody(this.subscribed(`data: ${JSON.stringify(first)}\n\n`, queue, () => task.unsubscribe(subscription)), () => queue.push(CLOSE));
  }

  /** `_progress-resume {taskId}` over SSE: the caller's task streamed again, else an empty stream. */
  private resumeStream(rq: RunActionRq, ctx: RequestContext): AsyncIterable<string> {
    const queue = new DeliveryQueue<Delivery | typeof CLOSE>();
    const taskId = rq.parameters?.["taskId"];
    const [first, subscription] = progress.resume(taskId === undefined || taskId === null ? undefined : String(taskId), ctx.identity ?? null, queue.push);
    const task = progress.hotTaskOf(String(taskId ?? ""));
    if (!first) {
      return (async function* () {})();
    }
    const firstEvent = `data: ${JSON.stringify(this.handler.finishIncrement(first, rq))}\n\n`;
    if (!subscription) return (async function* () { yield firstEvent; })();
    return closableBody(this.subscribed(firstEvent, queue, () => task?.unsubscribe(subscription), rq), () => queue.push(CLOSE));
  }

  private async *subscribed(first: string, queue: DeliveryQueue<Delivery | typeof CLOSE>, unsubscribe: () => void, rq?: RunActionRq): AsyncGenerator<string> {
    try {
      yield first;
      for (;;) {
        const item = await queue.next();
        if (item === undefined || item === progress.END || item === CLOSE) break;
        yield `data: ${JSON.stringify(rq ? this.handler.finishIncrement(item, rq) : item)}\n\n`;
      }
    } finally {
      unsubscribe();
    }
  }

  /**
   * The open-ended APP EVENT STREAM of `@app({ liveUpdates: true })` (`_live-updates`): the last
   * published header values first, then one increment per `LiveHeaderValues.publish` and per
   * presence change of a record this caller has open, an empty heartbeat every
   * `LIVE_UPDATES.heartbeatSeconds`, closing after `LIVE_UPDATES.maxSeconds` or when the client goes.
   */
  private liveStream(first: Json, rq: RunActionRq, ctx: RequestContext): AsyncIterable<string> {
    const queue = new DeliveryQueue<Json | typeof CLOSE>();
    const unsubscribers: (() => void)[] = [];
    unsubscribers.push(LiveHeaderValues.subscribe((id, value) => queue.push(increment({ commands: [{ targetComponentId: "ux_main", type: "UpdateHeaderValue", data: { id, value } }] }))));
    const extra = this.handler.liveSubscriptions(rq, ctx, (inc) => queue.push(inc));
    if (extra) unsubscribers.push(extra);
    const heartbeat = this.handler.liveHeartbeat;
    async function* stream(): AsyncGenerator<string> {
      try {
        yield `data: ${JSON.stringify(first)}\n\n`;
        const deadline = Date.now() + LIVE_UPDATES.maxSeconds * 1000;
        for (;;) {
          const remaining = deadline - Date.now();
          if (remaining <= 0) break;
          const item = await queue.next(Math.min(LIVE_UPDATES.heartbeatSeconds * 1000, remaining));
          if (item === CLOSE) break;
          if (item === undefined) heartbeat?.();
          yield `data: ${JSON.stringify(item ?? increment())}\n\n`;
        }
      } finally {
        for (const u of unsubscribers) u();
      }
    }
    return closableBody(stream(), () => queue.push(CLOSE));
  }

  /** A renderer speaking another wire MAJOR is warned about once per distinct value, never refused. */
  private noteRenderer(value: string | undefined): void {
    if (!value) return;
    const m = /(?:^|\s)wire\/(\d+)/.exec(value);
    if (!m || m[1] === WIRE_VERSION.split(".")[0] || warnedRenderers.has(value) || warnedRenderers.size >= 100) return;
    warnedRenderers.add(value);
    this.logger.warn(`A renderer speaking another wire major called: ${value.slice(0, 120)} (this server speaks wire ${WIRE_VERSION})`);
  }

  // ── The renderer's page and files ───────────────────────────────────────────────────────

  private servePage(path: string, rq: MateuHttpRequest): MateuHttpResponse | undefined {
    if (path === "/" + page.DEPLOYABLE_PAGE) return { status: 404, headers: {}, body: "" };
    const accept = header(rq.headers, "accept");
    const isMount = path === (this.baseUrl || "/") || path === this.baseUrl + "/";
    if (!this.renderer) {
      if (isMount && accept && accept.includes("text/html")) {
        return { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" }, body: page.apiHintPage(this.baseUrl) };
      }
      return undefined;
    }
    if (path !== "/" && page.isAsset(path)) return this.asset(path, rq);
    if (!(isMount || (page.spaCandidate(path) && page.underMount(path, this.baseUrl)))) return undefined;
    if (!page.acceptsHtml(accept)) return undefined;
    const html = page.renderIndex(this.renderer.indexTemplate(), this.baseUrl, this.title(), false, this.colorScheme());
    return { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": page.REVALIDATE_CACHE_CONTROL }, body: html };
  }

  private asset(path: string, rq: MateuHttpRequest): MateuHttpResponse | undefined {
    const renderer = this.renderer!;
    const stamp = renderer.stamp(path);
    if (!stamp) return undefined;
    const headers: Record<string, string> = { "Content-Type": page.contentTypeOf(path) };
    const cache = page.cacheControlFor(path);
    if (cache) headers["Cache-Control"] = cache;
    const gzip = page.compressible(path) && stamp[0] >= page.GZIP_MIN_BYTES && page.acceptsGzip(header(rq.headers, "accept-encoding"));
    let etag = page.weakEtag(stamp[0], stamp[1]);
    if (gzip) etag = page.gzipEtag(etag);
    if (page.compressible(path)) headers["Vary"] = "Accept-Encoding";
    if (etag) headers["ETag"] = etag;
    headers["Last-Modified"] = page.httpDate(stamp[1]);
    if (page.notModified(header(rq.headers, "if-none-match"), header(rq.headers, "if-modified-since"), etag, stamp[1])) {
      return { status: 304, headers, body: "" };
    }
    const raw = renderer.read(path);
    if (!raw) return undefined;
    if (gzip) {
      headers["Content-Encoding"] = "gzip";
      return { status: 200, headers, body: page.gzipped(path, raw, stamp) };
    }
    return { status: 200, headers, body: raw };
  }
}

/** Builds the HTTP core for these view classes. */
export function createMateu(classes: Function[], options: MateuHttpOptions = {}): MateuHttp {
  return new MateuHttp(classes, options);
}
