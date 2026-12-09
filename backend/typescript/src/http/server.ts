// The framework-neutral HTTP core: everything the other servers do at the transport, in one
// `(request) → response` function the adapters (node, express, fastify, hono, fetch) only
// translate to and from. Routes, headers and texts are Java's / .NET's / Python's:
//
//   POST <base>/mateu/v3/sync/<route>   the sync API (JSON RunActionRq → UIIncrement)
//   POST <base>/mateu/v3/sse/<route>    the same answer as ONE text/event-stream `data:` event
//   POST <base>/mateu/mcp               the MCP endpoint (JSON-RPC 2.0), OFF unless `mcp` / MATEU_MCP_ENABLED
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
import { withRequest, type CallerIdentity, type RunActionRq } from "../core/request.js";
import type { SyncHandler } from "../core/sync.js";
import { classMarker } from "../uidl/meta.js";
import { MateuForbiddenException, UserFacingException } from "../uidl/messages.js";
import { authoringDevMode } from "../core/authoring/service.js";
import { handleJsonRpc, type McpOptions, type PushTools, type SyncFn } from "../core/mcp.js";
import { AGENT_KEY_HEADER, AgentChannel, agentPushCommand, AgentSessions, type AgentSessionsOptions, callPushTool, Caller, CHANNEL_ACTION, HEARTBEAT_MILLIS, MAX_STREAM_MILLIS } from "../core/agentPush.js";
import { increment } from "../core/sync.js";
import * as page from "./ui-page.js";
import { trimSlashes } from "../core/paths.js";
import { colorSchemeWireValue } from "../core/colorSchemes.js";
import { MANIFEST_HEADERS, MANIFEST_PATH, mobileManifestJson, type MobileAppOptions } from "../core/mobileManifest.js";
import { FORWARDED_PREFIX_HEADER, publicBaseOf, trustsForwardedPrefix } from "../core/publicBase.js";
import { configureSignIn, warnSignInOnStartup, withSignInMeta, type SignInProvider } from "../core/signInProviders.js";
import { pwaAsset, withPwa } from "./pwa.js";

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
  /** The client address (the socket peer) — live UI push caps anonymous sessions and pairing attempts by it. */
  clientAddress?: string | null;
}

export interface MateuHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string | Uint8Array;
  /**
   * A response that keeps streaming after its head (an `_agent-channel` SSE stream): the adapter
   * writes each chunk as it comes and, when the client goes away, calls the iterator's `return()`.
   * `body` is then empty.
   */
  stream?: AsyncIterable<string>;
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
   * Serve the native MCP endpoint `POST <base>/mateu/mcp` (default: MATEU_MCP_ENABLED, else OFF —
   * Java's `mateu.mcp.enabled`). It lets any caller operate the app's screens AS that caller (the
   * same identity, access rules and error boundary as the sync endpoint) and author YAML against
   * the app's catalogues; `mateu_save_spec` is offered in development mode only (MATEU_DEV=true).
   */
  mcp?: boolean;
  /**
   * Live UI push (phase C): an MCP caller sends UI to a UI that is OPEN in a tab or app window
   * (default: MATEU_MCP_PUSH_ENABLED, else OFF; effective only with `mcp` on). Bounded by
   * MATEU_MCP_PUSH_RATE_PER_MINUTE (30), MATEU_MCP_PUSH_MAX_SESSIONS (1000),
   * MATEU_MCP_PUSH_MAX_SESSIONS_PER_OWNER (20), MATEU_MCP_PUSH_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS
   * (200) and MATEU_MCP_PUSH_ANSWER_TIMEOUT_MS (10000), or these options.
   */
  mcpPush?: boolean | AgentSessionsOptions;
  /**
   * The ways to sign in the clients offer (the manifest's `auth`, the page's
   * `<meta name="mateu-auth">`). MATEU_AUTH_PROVIDERS wins when set; Mateu never validates tokens.
   */
  signIn?: SignInProvider[];
  /** Whether a client signs in before showing anything (MATEU_AUTH_LOGIN_ON_START wins; default true). */
  loginOnStart?: boolean;
  /** Where the clients go to sign out (MATEU_AUTH_LOGOUT_URL wins). */
  logoutUrl?: string;
  /** The prefix a reverse proxy strips in front of the app ("/crm"; env MATEU_PUBLIC_BASE_PATH). */
  publicBasePath?: string;
  /** Honour X-Forwarded-Prefix (env MATEU_FORWARDED_PREFIX_TRUSTED=true); off by default. */
  forwardedPrefixTrusted?: boolean;
}

function intFromEnv(name: string): number | undefined {
  const raw = (process.env[name] ?? "").trim();
  if (!/^-?[0-9]+$/.test(raw)) return undefined;
  return Number.parseInt(raw, 10);
}

const truthyEnv = (name: string) => ["1", "true", "yes"].includes((process.env[name] ?? "").trim().toLowerCase());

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
  /** Whether the MCP endpoint is served. */
  readonly mcp: boolean;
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
    this.mcp = options.mcp ?? truthyEnv("MATEU_MCP_ENABLED");
    // the sidecar's authoring tools call __validate__ over the sync endpoint of an MCP-enabled app
    this.handler.authoringOpen = this.mcp;
    this.specsDirectory = options.specsDirectory ?? process.env["MATEU_SPECS_DIR"] ?? null;
    const pushOn = options.mcpPush !== undefined ? options.mcpPush !== false : truthyEnv("MATEU_MCP_PUSH_ENABLED");
    if (pushOn && !this.mcp) this.logger.warn("Live UI push needs the MCP endpoint (mcp: true / MATEU_MCP_ENABLED); it stays off");
    if (pushOn && this.mcp) {
      const given = typeof options.mcpPush === "object" ? options.mcpPush : {};
      this.handler.enableAgentPush(
        new AgentSessions({
          ratePerMinute: intFromEnv("MATEU_MCP_PUSH_RATE_PER_MINUTE"),
          maxSessions: intFromEnv("MATEU_MCP_PUSH_MAX_SESSIONS"),
          maxSessionsPerOwner: intFromEnv("MATEU_MCP_PUSH_MAX_SESSIONS_PER_OWNER"),
          maxAnonymousSessionsPerAddress: intFromEnv("MATEU_MCP_PUSH_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS"),
          answerTimeoutMs: intFromEnv("MATEU_MCP_PUSH_ANSWER_TIMEOUT_MS"),
          logger: this.logger,
          ...given,
        }),
      );
    }
    configureSignIn({ providers: options.signIn, loginOnStart: options.loginOnStart, logoutUrl: options.logoutUrl });
    warnSignInOnStartup();
  }

  /** The public base path a request's page is served under ("" at the root of a host). */
  publicBase(rq: MateuHttpRequest): string {
    return publicBaseOf(this.options.publicBasePath, header(rq.headers, FORWARDED_PREFIX_HEADER), trustsForwardedPrefix(this.options.forwardedPrefixTrusted));
  }

  /** How often an idle agent channel sends an empty increment, and when it ends (tests shorten them). */
  agentHeartbeatMillis = HEARTBEAT_MILLIS;
  agentMaxStreamMillis = MAX_STREAM_MILLIS;

  private readonly specsDirectory: string | null;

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
    if (this.mcp && (path === base + "/mateu/mcp" || path === "/mateu/mcp")) {
      if (method === "OPTIONS") return this.preflight(rq);
      if (method !== "POST") return { status: 405, headers: { Allow: "POST" }, body: "" };
      return this.mcpCall(rq);
    }
    if (path.startsWith(api) || path.startsWith("/mateu/v3/")) {
      const rest = path.startsWith(api) ? path.slice(api.length) : path.slice("/mateu/v3/".length);
      const [kind, ...tail] = rest.split("/");
      if (kind === "sync" || kind === "sse") {
        if (method === "OPTIONS") return this.preflight(rq);
        if (method !== "POST") return { status: 405, headers: { Allow: "POST" }, body: "" };
        return this.sync(kind, tail.join("/"), url, rq);
      }
      if ("/" + rest === MANIFEST_PATH.slice("/mateu/v3".length) && (method === "GET" || method === "HEAD")) {
        // the UI manifest the hub apps read: public and cacheable
        const body = method === "HEAD" ? "" : mobileManifestJson(this.registry.appType, PACKAGE_VERSION);
        return { status: 200, headers: { ...MANIFEST_HEADERS }, body };
      }
      if (kind === "pwa" && tail.length === 1 && (method === "GET" || method === "HEAD")) {
        // the scope and the worker's allowed scope are the PUBLIC ones
        const served = pwaAsset(tail[0], this.publicBase(rq) + this.baseUrl, this.registry.appType);
        if (served) return { status: 200, headers: served.headers, body: method === "HEAD" ? "" : served.body };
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
    if (kind === "sse") {
      const channel = this.agentChannelRequest(rq, url, correlationId);
      if (channel) return channel;
    }
    let parsed: RunActionRq | undefined;
    let payload: Json;
    let status = 200;
    try {
      parsed = this.body(rq) as RunActionRq;
      if (!parsed.route) parsed.route = route;
      const query: Record<string, string> = {};
      url.searchParams.forEach((v, k) => (query[k] = v));
      const flatHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(rq.headers)) if (v !== undefined) flatHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
      const request = parsed;
      payload = await withRequest(
        { identity: rq.principal ?? null, locale: acceptLanguage(header(rq.headers, "accept-language")) ?? null, headers: flatHeaders, query, clientAddress: rq.clientAddress ?? null },
        () => this.handler.handle(request),
      );
    } catch (error) {
      if (error instanceof MateuForbiddenException) {
        this.logger.warn(`Forbidden [ref ${correlationId}]: ${error.message}`);
        status = 403;
        payload = FORBIDDEN_BODY;
      } else {
        payload = errorIncrement(error, correlationId, this.options.dev ?? devMode(), parsed?.actionId ?? null, this.logger);
      }
    }
    const json = JSON.stringify(payload);
    if (kind === "sse" && status === 200) {
      return { status, headers: { ...headers, ...SSE_HEADERS, "Content-Type": "text/event-stream; charset=utf-8" }, body: `data: ${json}\n\n` };
    }
    return { status, headers: { ...headers, "Content-Type": "application/json" }, body: json };
  }

  /**
   * One JSON-RPC message of the MCP endpoint: the tools run the SyncHandler as the caller (so the
   * route and action access rules apply as on sync) behind the same error boundary — a tool call
   * that fails shows the generic text + reference, never the raw exception.
   */
  private async mcpCall(rq: MateuHttpRequest): Promise<MateuHttpResponse> {
    if (!isJsonContentType(header(rq.headers, "content-type"))) {
      return { status: 415, headers: { "Content-Type": "text/plain; charset=utf-8" }, body: JSON_BODIES_ONLY_MESSAGE };
    }
    const json = (value: unknown, status = 200): MateuHttpResponse => ({ status, headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
    let message: unknown;
    try {
      const b = rq.body;
      message = typeof b === "string" ? JSON.parse(b) : b instanceof Uint8Array ? JSON.parse(Buffer.from(b).toString("utf8")) : b;
    } catch {
      return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
    const correlationId = header(rq.headers, CORRELATION_HEADER)?.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64) || newCorrelationId();
    const flatHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(rq.headers)) if (v !== undefined) flatHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
    const context = { identity: rq.principal ?? null, locale: acceptLanguage(header(rq.headers, "accept-language")) ?? null, headers: flatHeaders, query: {}, clientAddress: rq.clientAddress ?? null };
    const detailed = this.options.dev ?? devMode();
    const syncFn: SyncFn = async (route, actionId, componentState, parameters) => {
      const request: RunActionRq = { route: route ?? "", actionId: actionId ?? "", componentState: componentState ?? {}, parameters: parameters ?? {} };
      try {
        return (await this.handler.handle(request)) as Json;
      } catch (error) {
        // a refused request is the tool error "Forbidden" (never the guard's own wording, which
        // names roles and annotations); a FAILING action stays a screen message
        if (error instanceof MateuForbiddenException) throw new UserFacingException("Forbidden");
        return errorIncrement(error, correlationId, detailed, request.actionId ?? null, this.logger);
      }
    };
    const options: McpOptions = { devMode: authoringDevMode(), specsDirectory: this.specsDirectory, detailed, logger: this.logger, push: this.pushTools?.(rq) };
    const response = await withRequest(context, () => handleJsonRpc(message, syncFn, options));
    if (response === null) return { status: 202, headers: {}, body: "" };
    return json(response);
  }

  /** The live UI push tools for one MCP caller, when push is on: who is calling is its agent key, else its principal. */
  private pushTools(rq: MateuHttpRequest): PushTools | undefined {
    const sessions = this.handler.agentPush;
    if (!sessions) return undefined;
    const caller = Caller.of(rq.principal?.name ?? null, header(rq.headers, AGENT_KEY_HEADER) ?? null);
    return { call: (name, args, validate) => callPushTool(sessions, caller, name, args, validate, rq.clientAddress ?? null) };
  }

  /**
   * An `_agent-channel` request on the SSE endpoint: the session's status first, then one increment
   * per message (an AgentPush command), an empty heartbeat every 20 s; it ends after 5 minutes,
   * when a newer channel of the session replaced it or when the UI goes away. Whatever ends it, the
   * session counts as disconnected from then on. Undefined for any other request.
   */
  private agentChannelRequest(rq: MateuHttpRequest, url: URL, correlationId: string): MateuHttpResponse | Promise<MateuHttpResponse> | undefined {
    let parsed: RunActionRq;
    try {
      parsed = this.body(rq) as RunActionRq;
    } catch {
      return undefined;
    }
    if (parsed?.actionId !== CHANNEL_ACTION) return undefined;
    const queue: (Json | "close")[] = [];
    let wake: (() => void) | undefined;
    const push = (item: Json | "close") => {
      queue.push(item);
      wake?.();
    };
    const channel = new AgentChannel(
      (data) => push(data),
      () => push("close"),
    );
    const headers: Record<string, string> = { [CORRELATION_HEADER]: correlationId, ...SSE_HEADERS, "Content-Type": "text/event-stream; charset=utf-8" };
    const query: Record<string, string> = {};
    url.searchParams.forEach((v, k) => (query[k] = v));
    const context = { identity: rq.principal ?? null, headers: {}, query, clientAddress: rq.clientAddress ?? null, agentChannel: channel };
    const event = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
    return (async () => {
      let first: Json;
      try {
        first = await withRequest(context, () => this.handler.handle(parsed));
      } catch (error) {
        // a refused channel streams its error, like any other SSE answer
        const payload = error instanceof MateuForbiddenException ? FORBIDDEN_BODY : errorIncrement(error, correlationId, this.options.dev ?? devMode(), parsed.actionId ?? null, this.logger);
        return { status: 200, headers, body: event(payload) };
      }
      const sessions = this.handler.agentPush;
      const heartbeat = this.agentHeartbeatMillis;
      const deadline = Date.now() + this.agentMaxStreamMillis;
      let started = false;
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        sessions?.channelClosed(channel);
        wake?.();
      };
      const done = (): IteratorResult<string> => ({ done: true, value: undefined });
      // a hand-written iterator, not a generator: `return()` (the client went away) must end the
      // stream AT ONCE, while a generator's return waits for the pending heartbeat wait to settle
      const iterator: AsyncIterator<string> = {
        async next() {
          if (ended) return done();
          if (!started) {
            started = true;
            return { done: false, value: event(first) };
          }
          const remaining = deadline - Date.now();
          if (remaining <= 0) return (end(), done());
          if (!queue.length) {
            await new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, Math.min(heartbeat, remaining));
              wake = () => {
                clearTimeout(timer);
                resolve();
              };
            });
            wake = undefined;
          }
          if (ended) return done();
          const item = queue.shift();
          if (item === "close") return (end(), done());
          return { done: false, value: event(item === undefined ? increment({}) : increment({ commands: [agentPushCommand(item)] })) };
        },
        async return() {
          end();
          return done();
        },
      };
      const stream: AsyncIterable<string> = { [Symbol.asyncIterator]: () => iterator };
      return { status: 200, headers, body: "", stream };
    })();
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
    const base = this.publicBase(rq);
    let html = page.renderIndex(this.renderer.indexTemplate(), this.baseUrl, this.title(), false, this.colorScheme(), base);
    // the ways to sign in the web clients offer, then — LAST — the Progressive Web App's head
    const app = this.registry.appType;
    html = withSignInMeta(html, app ? classMarker<MobileAppOptions>(app, "mobileApp") : undefined);
    html = withPwa(html, base + this.baseUrl, app, this.buildId, PACKAGE_VERSION, base);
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
