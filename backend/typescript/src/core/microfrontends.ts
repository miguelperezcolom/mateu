// Server-side resolution of micro frontends and content slots (EXPERIMENTAL).
//
// The TypeScript port of Java's `io.mateu.core.application.microfrontends` (the source of truth;
// see docs/specs/microfrontend-server-resolution.md) and Python's `mateu_ui.core.microfrontends`.
// While the host builds a response, the micro frontends declared `resolve: "SERVER"` (and the
// content slots) are resolved:
//
// 1. each must be under a registered remote (RemoteRegistry): if not, that is a configuration
//    error — the response fails through the error boundary and nothing is asked (no server-side
//    request forgery from a UI definition). A content slot whose remote is not registered just
//    paints its fallback;
// 2. the budget is the largest effective timeout among them (own > remote's > default), capped by
//    `maxBudgetMs`; each call waits min(own, budget), they run in PARALLEL and a call past its
//    deadline is CANCELLED (aborted);
// 3. each call carries the caller's identity as its remote's identity strategy says, and the
//    correlation id (`X-Mateu-Correlation-Id`);
// 4. a remote may declare its answer cacheable (`fragmentCache`); the host obeys;
// 5. every fragment leaves one log line and is told to the resolution listeners.
//
// Resolving is not absorbing: the embedded answer keeps the micro frontend's base url, route and
// type, and the renderer sends everything after the first paint to the remote.
import { createHash, randomUUID } from "node:crypto";
import { client, meta, type Json } from "../dtos/build.js";
import { WIRE_VERSION } from "../dtos/wire.js";
import { ownFieldMarkers, ownMarker } from "../uidl/meta.js";
import type { ContentSlotOptions } from "../uidl/decorators.js";
import {
  CorrelationIdProvider,
  FragmentCacheStore,
  RemoteIdentityStrategy,
  RemoteRegistry,
  policyOf,
  type MicroFrontendResolutionEvent,
  type MicroFrontendResolutionListener,
  type RemoteCatalogSupplier,
  type RemoteDescriptor,
  type ResolutionOutcome,
} from "../uidl/remote.js";
import { currentRequest, type RequestContext } from "./request.js";
import type { Logger } from "./errors.js";

/** The header carrying the correlation id to the remotes. */
export const CORRELATION_HEADER = "X-Mateu-Correlation-Id";
/** The header carrying the keys of a url the host holds (`varyBy: key`). */
export const FRAGMENT_KEYS_HEADER = "X-Mateu-Fragment-Keys";
/** The reserved action answering the application's content slot descriptor. */
export const CONTENT_SLOTS_ACTION = "__content_slots__";
export const CONTENT_SLOTS_KEY = "_contentSlots";
/** The commands an EMBEDDED micro frontend's server never sends: the window is the host page's. */
export const WINDOW_COMMANDS: ReadonlySet<string> = new Set(["SetWindowTitle", "SetFavicon", "PushStateToHistory"]);

const MAX_KNOWN_KEYS = 16;
const MAX_BODY = 16 * 1024 * 1024;

// ── settings ──────────────────────────────────────────────────────────────────────────────────

export interface MicroFrontendSettings {
  defaultTimeoutMs: number;
  maxBudgetMs: number;
  contentRemoteId: string;
  contentRoute: string;
  /** This server's own base url (`http://host:port`), for a remote registered as a path on it. */
  selfBaseUrl?: string;
}

export interface MicroFrontendSettingsInput {
  defaultTimeoutMs?: number | null;
  maxBudgetMs?: number | null;
  contentRemoteId?: string | null;
  contentRoute?: string | null;
  selfBaseUrl?: string | null;
}

/**
 * The settings from the options, else the environment (MATEU_MICROFRONTENDS_DEFAULT_TIMEOUT_MS,
 * MATEU_MICROFRONTENDS_MAX_BUDGET_MS, MATEU_CONTENT_SLOTS_REMOTE, MATEU_CONTENT_SLOTS_ROUTE,
 * MATEU_SELF_BASE_URL), else the defaults (500, 2000, `content`, `/content-slots/{key}`).
 */
export function settingsFrom(input: MicroFrontendSettingsInput = {}, env: Record<string, string | undefined> = process.env): MicroFrontendSettings {
  const int = (value: unknown, name: string): number | undefined => {
    const raw = value ?? (env[name] ?? "").trim();
    if (raw === "" || raw === null || raw === undefined) return undefined;
    const n = typeof raw === "number" ? raw : /^-?[0-9]+$/.test(String(raw)) ? Number.parseInt(String(raw), 10) : Number.NaN;
    return Number.isInteger(n) && n > 0 ? n : undefined;
  };
  const text = (value: unknown, name: string): string | undefined => {
    const raw = typeof value === "string" ? value.trim() : (env[name] ?? "").trim();
    return raw || undefined;
  };
  return {
    defaultTimeoutMs: int(input.defaultTimeoutMs, "MATEU_MICROFRONTENDS_DEFAULT_TIMEOUT_MS") ?? 500,
    maxBudgetMs: int(input.maxBudgetMs, "MATEU_MICROFRONTENDS_MAX_BUDGET_MS") ?? 2000,
    contentRemoteId: text(input.contentRemoteId, "MATEU_CONTENT_SLOTS_REMOTE") ?? "content",
    contentRoute: text(input.contentRoute, "MATEU_CONTENT_SLOTS_ROUTE") ?? "/content-slots/{key}",
    selfBaseUrl: saneSelfBaseUrl(text(input.selfBaseUrl, "MATEU_SELF_BASE_URL")),
  };
}

/** The text without its trailing slashes (a loop: `/\/+$/` backtracks on long runs of `/`). */
export function withoutTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end--;
  return value.slice(0, end);
}

/** An origin (`http(s)://host[:port]`, no path, no user info), else undefined. */
export function saneSelfBaseUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(withoutTrailingSlashes(value.trim()));
  } catch {
    return undefined;
  }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) return undefined;
  if ((url.pathname && url.pathname !== "/") || url.search || url.hash) return undefined;
  return `${url.protocol}//${url.host}`;
}

// ── what the mappers leave for the resolver ───────────────────────────────────────────────────

/** Where the mappers leave what the host needs to resolve a micro frontend: never on the wire. */
export const SERVER_RESOLUTION = Symbol.for("mateu.microfrontend.serverResolution");

/** What the host needs to resolve a micro frontend while it builds the view (Java's ServerResolutionDto). */
export interface ServerResolution {
  timeoutMs?: number;
  /** The registered remote it is meant for when it names one (a content slot). */
  remoteId?: string;
  slotKey?: string;
  /** What replaces it when it is not embedded and must not degrade to the client; undefined = nothing. */
  fallback?: Json;
  degradeToClient: boolean;
}

/** Called by the mappers that emit something to resolve: a response without any is never walked. */
export function markPending(): void {
  const holder = currentRequest().microFrontends;
  if (holder) holder.pending = true;
}

/** The metadata of a micro frontend the host resolves (the resolution rides a symbol key). */
export function withServerResolution<T extends object>(metadata: T, server: ServerResolution): T {
  (metadata as Record<symbol, unknown>)[SERVER_RESOLUTION] = server;
  markPending();
  return metadata;
}

/** The id of the context a renderer hosts a micro frontend in (the web's `microFrontendUxId`). */
export function microFrontendId(baseUrl?: string | null, route?: string | null, consumedRoute?: string | null, serverSideType?: string | null): string {
  const joined = [baseUrl, route, consumedRoute, serverSideType].map((p) => (p === null || p === undefined ? "" : String(p))).join("|");
  return "mfe_" + joined.replace(/[^a-zA-Z0-9]/g, "_");
}

export function slotComponentId(key: string | null | undefined): string {
  return "slot_" + (key ?? "").replace(/[^a-zA-Z0-9]/g, "_");
}

/** A content slot as a component: a micro frontend the server resolves against the content remote. */
export function contentSlotComponent(slot: { key?: string; fallback?: string; timeoutMs?: number; degradeToClient?: boolean; style?: string; cssClasses?: string }, text: (s: string) => string = (s) => s): Json {
  const id = slotComponentId(slot.key);
  const fallback = slot.fallback && slot.fallback.trim() ? client(meta("Text", { text: text(slot.fallback), container: "div" }), { id, style: slot.style, cssClasses: slot.cssClasses }) : undefined;
  // what the renderers send for a root load: a slot degraded to the client must load too
  const md = withServerResolution(meta("MicroFrontend", { baseUrl: "", consumedRoute: "_empty", style: slot.style, cssClasses: slot.cssClasses }), {
    timeoutMs: slot.timeoutMs && slot.timeoutMs > 0 ? slot.timeoutMs : undefined,
    slotKey: slot.key ?? "",
    fallback,
    degradeToClient: slot.degradeToClient === true,
  });
  return client(md, { id, style: slot.style, cssClasses: slot.cssClasses });
}

// ── remote registry ───────────────────────────────────────────────────────────────────────────

interface ParsedUrl {
  scheme?: string;
  host?: string;
  port?: number;
  path: string;
}

/** An absolute http(s) url without user info, or a path on this server (`/x`), normalised. */
function parse(url: string | null | undefined): ParsedUrl | undefined {
  if (url === null || url === undefined || !String(url).trim()) return undefined;
  const text = String(url).trim();
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text) && !text.startsWith("//")) {
    const path = text.split(/[?#]/, 1)[0]!;
    if (path.startsWith("/") && !path.startsWith("//") && !path.includes("..")) return { path: normalisePath(path) };
    return undefined;
  }
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return undefined;
  }
  const scheme = parsed.protocol.slice(0, -1).toLowerCase();
  if (!["http", "https"].includes(scheme) || !parsed.hostname || parsed.username || parsed.password) return undefined;
  if (text.includes("..")) return undefined;
  const port = parsed.port ? Number.parseInt(parsed.port, 10) : scheme === "https" ? 443 : 80;
  return { scheme, host: parsed.hostname.toLowerCase(), port, path: normalisePath(parsed.pathname) };
}

function normalisePath(path: string): string {
  return path
    .replace(/\/{2,}/g, "/")
    .split("/")
    .filter((s) => s !== ".")
    .join("/");
}

function owns(base: ParsedUrl, target: ParsedUrl): boolean {
  if (base.scheme === undefined || target.scheme === undefined) {
    if (base.scheme !== undefined || target.scheme !== undefined) return false;
  } else if (base.scheme !== target.scheme || base.host !== target.host || base.port !== target.port) return false;
  const basePath = base.path.endsWith("/") ? base.path.slice(0, -1) : base.path;
  const targetPath = target.path.endsWith("/") ? target.path.slice(0, -1) : target.path;
  return targetPath === basePath || targetPath.startsWith(basePath + "/");
}

/** The settings key listing the configured remotes. */
export const REMOTES_KEY = "mateu.remotes";

/** The environment variable a settings key is read from (`mateu.remotes.content.base-url` → MATEU_REMOTES_CONTENT_BASE_URL). */
export function envNameOf(key: string): string {
  return key.toUpperCase().replace(/[.-]/g, "_");
}

/**
 * The remotes the settings declare: `mateu.remotes` (`content,orders`) and
 * `mateu.remotes.<id>.base-url` / `.timeout-ms` / `.identity`, read from their environment twins.
 */
export function remotesFromSettings(setting: (key: string) => string | undefined = (key) => process.env[envNameOf(key)]?.trim() || undefined, logger?: Logger): RemoteDescriptor[] {
  const out: RemoteDescriptor[] = [];
  for (const raw of (setting(REMOTES_KEY) ?? "").split(",")) {
    const id = raw.trim();
    if (!id) continue;
    const prefix = `${REMOTES_KEY}.${id}.`;
    const timeout = setting(prefix + "timeout-ms");
    let timeoutMs: number | undefined;
    if (timeout && timeout.trim()) {
      if (/^-?[0-9]+$/.test(timeout.trim())) timeoutMs = Number.parseInt(timeout.trim(), 10);
      else logger?.warn(`Ignoring ${prefix}timeout-ms=${timeout}: not a number`);
    }
    out.push({ id, baseUrl: setting(prefix + "base-url") ?? "", timeoutMs, identity: setting(prefix + "identity") });
  }
  return out;
}

/**
 * Mateu's own registry: the remotes the RemoteCatalogSupplier subclasses return, with the explicit
 * ones on top (same id = the explicit one wins). A url belongs to a remote when it has the same
 * scheme, host and port and its path is the remote's or under it.
 */
export class DefaultRemoteRegistry extends RemoteRegistry {
  private readonly remotes = new Map<string, RemoteDescriptor>();

  constructor(suppliers: RemoteCatalogSupplier[] = [], remotes: RemoteDescriptor[] = [], private readonly logger?: Logger) {
    super();
    for (const supplier of suppliers) {
      let supplied: RemoteDescriptor[];
      try {
        supplied = supplier.remotes() ?? [];
      } catch (e) {
        logger?.warn(`A RemoteCatalogSupplier failed: ${e instanceof Error ? e.message : String(e)}`);
        continue;
      }
      for (const remote of supplied) this.register(remote);
    }
    for (const remote of remotes) this.register(remote);
  }

  private register(remote: RemoteDescriptor | undefined): void {
    if (!remote || !remote.id || !String(remote.id).trim()) return;
    if (!parse(remote.baseUrl)) {
      this.logger?.warn(`Remote ${remote.id} is not registered: its base url ${remote.baseUrl} is neither an absolute http(s) url nor a path`);
      return;
    }
    this.remotes.set(remote.id, remote);
  }

  byId(id: string | null | undefined): RemoteDescriptor | undefined {
    return id ? this.remotes.get(id) : undefined;
  }

  forUrl(url: string | null | undefined): RemoteDescriptor | undefined {
    const target = parse(url);
    if (!target) return undefined;
    let best: RemoteDescriptor | undefined;
    let bestLength = -1;
    for (const remote of this.remotes.values()) {
      const base = parse(remote.baseUrl);
      if (base && owns(base, target) && base.path.length > bestLength) {
        best = remote;
        bestLength = base.path.length;
      }
    }
    return best;
  }

  all(): RemoteDescriptor[] {
    return [...this.remotes.values()];
  }
}

// ── identity strategies ───────────────────────────────────────────────────────────────────────

/** Anonymous. */
export class NoIdentity extends RemoteIdentityStrategy {
  name(): string {
    return RemoteIdentityStrategy.NONE;
  }
  headers(): Record<string, string> {
    return {};
  }
}

/** The request's own `Authorization`, only ever to a registered remote. */
export class ForwardAuthorization extends RemoteIdentityStrategy {
  name(): string {
    return RemoteIdentityStrategy.FORWARD_AUTHORIZATION;
  }
  headers(_remote: RemoteDescriptor, request: RequestContext | undefined): Record<string, string> {
    const value = request?.headers?.["authorization"];
    return value && value.trim() ? { Authorization: value } : {};
  }
}

/** The strategies Mateu ships plus the application's, by name (the app's win). */
export class RemoteIdentityStrategies {
  private readonly byName = new Map<string, RemoteIdentityStrategy>();

  constructor(declared: RemoteIdentityStrategy[] = []) {
    for (const strategy of [new NoIdentity(), new ForwardAuthorization(), ...declared]) {
      const name = strategy?.name();
      if (name) this.byName.set(name, strategy);
    }
  }

  /** The strategy a remote names (`forward-authorization` when none); an unknown name is a configuration error. */
  of(remote: RemoteDescriptor): RemoteIdentityStrategy {
    const name = (remote.identity ?? "").trim() || RemoteIdentityStrategy.FORWARD_AUTHORIZATION;
    const strategy = this.byName.get(name);
    if (!strategy) throw new Error(`Remote ${remote.id} names the identity strategy '${name}', but no RemoteIdentityStrategy is called so`);
    return strategy;
  }
}

// ── correlation ───────────────────────────────────────────────────────────────────────────────

const SAFE_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const TRACEPARENT = /^[0-9a-f]{2}-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/;

/** The request's X-Mateu-Correlation-Id (a sane token), else the trace id of its `traceparent`, else its own id, else a fresh one. */
export class DefaultCorrelationIdProvider extends CorrelationIdProvider {
  correlationId(request: RequestContext | undefined): string {
    const declared = request?.headers?.[CORRELATION_HEADER.toLowerCase()]?.trim();
    if (declared && SAFE_ID.test(declared)) return declared;
    const traceparent = request?.headers?.["traceparent"]?.trim().toLowerCase();
    const match = traceparent ? TRACEPARENT.exec(traceparent) : null;
    if (match) return match[1]!;
    const own = request?.correlationId;
    if (own && SAFE_ID.test(own)) return own;
    return randomUUID();
  }
}

// ── cache ─────────────────────────────────────────────────────────────────────────────────────

/** Mateu's own fragment cache: in memory, bounded (least recently used out), entries expire. */
export class InMemoryFragmentCacheStore extends FragmentCacheStore {
  private readonly entries = new Map<string, [string, number]>();

  constructor(
    private readonly capacity = 1000,
    private readonly clock: () => number = () => performance.now() / 1000,
  ) {
    super();
  }

  get(key: string): string | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    if (entry[1] <= this.clock()) return undefined;
    this.entries.set(key, entry);
    return entry[0];
  }

  put(key: string, value: string, ttlSeconds: number): void {
    if (key === undefined || value === undefined || !(ttlSeconds > 0)) return;
    this.entries.delete(key);
    this.entries.set(key, [value, this.clock() + ttlSeconds]);
    while (this.entries.size > this.capacity) this.entries.delete(this.entries.keys().next().value!);
  }
}

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const int = (value: unknown): number => {
  const n = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/** The keys a cacheable fragment is kept under: the RULE of a url, the ENTRY, the MEMO and the KNOWN keys. All hashed. */
export const FragmentCacheKeys = {
  cacheable(policy: unknown): boolean {
    if (!policy || typeof policy !== "object") return false;
    const p = policy as Json;
    const vary = FragmentCacheKeys.normalised(p["varyBy"]);
    if (int(p["maxAgeSeconds"]) <= 0 || p["varyBy"] === undefined || p["varyBy"] === null) return false;
    const key = p["key"];
    return vary === "shared" || vary === "user" || (vary === "key" && typeof key === "string" && key.trim() !== "");
  },
  normalised: (varyBy: unknown): string => (varyBy === undefined || varyBy === null ? "" : String(varyBy).trim().toLowerCase()),
  rule: (url: string) => "mfe-rule:" + sha256(url),
  memo: (url: string, caller: string) => "mfe-memo:" + sha256(url + "\n" + caller),
  known: (url: string) => "mfe-keys:" + sha256(url),
  entry: (url: string, varying: string) => "mfe:" + sha256(url + "\n" + varying),
  varying(varyBy: unknown, caller: string, key: string | undefined): string | undefined {
    const vary = FragmentCacheKeys.normalised(varyBy);
    if (vary === "shared") return "shared";
    if (vary === "user") return "user:" + caller;
    if (vary === "key") return key === undefined ? undefined : "key:" + key;
    return undefined;
  },
  caller(identity: { name?: string } | null | undefined, authorization: string | undefined): string {
    const name = identity?.name;
    if (typeof name === "string" && name.trim()) return "user:" + name;
    if (authorization && authorization.trim()) return "token:" + sha256(authorization);
    return "anonymous";
  },
};

// ── the remote side: a view declares its cache policy on its loads ────────────────────────────

/**
 * The increment with the cache policy of the first candidate declaring one — only on a LOAD answer
 * (an action's answer is never embedded by a host). When the host already holds the declared key
 * (X-Mateu-Fragment-Keys) the answer goes without its fragments, `notModified`.
 */
export function stampFragmentCache(increment: Json, actionId: string | null | undefined, request: RequestContext | undefined, candidates: unknown[], logger?: Logger): Json {
  if (actionId && actionId !== "__load__") return increment;
  for (const candidate of candidates) {
    let policy;
    try {
      policy = policyOf(candidate, request);
    } catch (e) {
      logger?.warn(`fragmentCachePolicy failed: ${e instanceof Error ? e.message : String(e)}`);
      policy = undefined;
    }
    if (!policy) continue;
    const key = policy.key && policy.key.trim() ? policy.key : undefined;
    const vary = policy.varyBy ?? "none";
    const maxAgeSeconds = Math.max(0, int(policy.maxAgeSeconds ?? 0));
    if (key !== undefined && String(vary).toLowerCase() === "key" && heldByHost(key, request)) {
      return { ...increment, fragments: [], fragmentCache: { maxAgeSeconds, varyBy: vary, key, notModified: true } };
    }
    return { ...increment, fragmentCache: { maxAgeSeconds, varyBy: vary, key, notModified: false } };
  }
  return increment;
}

function heldByHost(key: string, request: RequestContext | undefined): boolean {
  const held = request?.headers?.[FRAGMENT_KEYS_HEADER.toLowerCase()];
  return held !== undefined && held.split(",").some((part) => part.trim() === key);
}

/** The increment without its window commands — the answer to an EMBEDDED micro frontend's request. */
export function withoutWindowCommands(increment: Json): Json {
  const commands = increment["commands"] as Json[] | undefined;
  if (!commands?.length) return increment;
  const kept = commands.filter((c) => !c || !WINDOW_COMMANDS.has(String(c["type"])));
  return kept.length === commands.length ? increment : { ...increment, commands: kept };
}

// ── the HTTP client ───────────────────────────────────────────────────────────────────────────

/** A remote answered an error, or could not be reached. */
export class RemoteCallError extends Error {}

/** How the host POSTs a load to a remote: the decoded JSON object, null for a 204/empty body; throws for a non-2xx. */
export interface MicroFrontendHttpClient {
  postJson(url: string, payload: unknown, headers: Record<string, string>, signal: AbortSignal): Promise<Json | null>;
}

/** Headers the caller never sets: the client owns them. */
const RESTRICTED = new Set(["host", "content-length", "connection", "transfer-encoding", "expect", "upgrade", "content-type", "accept", "keep-alive", "te", "trailer"]);
const TOKEN = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;

/** Mateu's own client: `fetch`, aborted at the deadline, never following a redirect. */
export class FetchMicroFrontendHttpClient implements MicroFrontendHttpClient {
  async postJson(url: string, payload: unknown, headers: Record<string, string>, signal: AbortSignal): Promise<Json | null> {
    const sent: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
    for (const [name, value] of Object.entries(headers)) {
      if (value === undefined || value === null || !String(value).trim()) continue;
      if (RESTRICTED.has(name.toLowerCase()) || !TOKEN.test(name) || /[\r\n]/.test(String(value))) continue;
      sent[name] = String(value);
    }
    const res = await fetch(url, { method: "POST", headers: sent, body: JSON.stringify(payload), signal, redirect: "manual" });
    if (res.status < 200 || res.status >= 300) {
      await res.body?.cancel().catch(() => {});
      throw new RemoteCallError(`HTTP ${res.status} from ${url}`);
    }
    const declared = Number.parseInt(res.headers.get("content-length") ?? "", 10);
    if (declared > MAX_BODY) throw new RemoteCallError(`Answer too large from ${url}`);
    const raw = res.status === 204 ? "" : await res.text();
    if (raw.length > MAX_BODY) throw new RemoteCallError(`Answer too large from ${url}`);
    if (!raw.trim()) return null;
    const decoded = JSON.parse(raw) as unknown;
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) throw new RemoteCallError(`Not a UIIncrement from ${url}`);
    return decoded as Json;
  }
}

// ── the tree ──────────────────────────────────────────────────────────────────────────────────

/** What replaces a found component: REMOVE drops it. */
const REMOVE = Symbol("remove");
type Replacement = Json | typeof REMOVE;

interface Found {
  container: unknown[] | Json;
  key: number | string;
  host: Json;
  metadata: Json;
  server: ServerResolution;
}

function serverOf(metadata: unknown): ServerResolution | undefined {
  return metadata && typeof metadata === "object" ? ((metadata as Record<symbol, unknown>)[SERVER_RESOLUTION] as ServerResolution | undefined) : undefined;
}

function collect(increment: Json): Found[] {
  const found: Found[] = [];
  const seen = new Set<object>();
  const visit = (node: unknown, container: unknown[] | Json | undefined, key: number | string | undefined): void => {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach((item, i) => visit(item, node, i));
      return;
    }
    const n = node as Json;
    const md = n["metadata"] as Json | undefined;
    if (n["type"] === "ClientSide" && md?.["type"] === "MicroFrontend") {
      const server = serverOf(md);
      if (server && container !== undefined && key !== undefined) found.push({ container, key, host: n, metadata: md, server });
      return;
    }
    for (const [k, v] of Object.entries(n)) visit(v, n, k);
  };
  visit(increment["fragments"], undefined, undefined);
  return found;
}

/** Removes every resolution left on the wire (one that was never resolved: a preview). */
function forgetResolutions(increment: Json): void {
  for (const each of collect(increment)) delete (each.metadata as Record<symbol, unknown>)[SERVER_RESOLUTION];
}

function emptyIn(host: Json): Json {
  return client(meta("Div", { content: "" }), { id: host["id"] as string, style: host["style"] as string, cssClasses: host["cssClasses"] as string, slot: host["slot"] as string });
}

function apply(found: Found[], replacements: Replacement[]): void {
  const touched = new Set<unknown[]>();
  found.forEach((each, i) => {
    const replacement = replacements[i]!;
    if (Array.isArray(each.container)) {
      each.container[each.key as number] = replacement;
      if (replacement === REMOVE) touched.add(each.container);
    } else (each.container as Json)[each.key as string] = replacement === REMOVE ? emptyIn(each.host) : replacement;
  });
  for (const items of touched) {
    const kept = items.filter((item) => item !== REMOVE);
    items.length = 0;
    items.push(...kept);
  }
}

// ── the resolver ──────────────────────────────────────────────────────────────────────────────

interface Plan {
  found: Found;
  baseUrl: string;
  route: string;
  remote?: RemoteDescriptor;
  callBaseUrl?: string;
  timeoutMs: number;
  slotKey?: string;
  fallback?: Json;
  degradeToClient: boolean;
  problem?: string;
}

interface Answer {
  increment: Json | null;
  outcome: ResolutionOutcome;
  error?: string;
}

class Timeout extends Error {}

export interface MicroFrontendResolverOptions {
  registry?: RemoteRegistry;
  http?: MicroFrontendHttpClient;
  cache?: FragmentCacheStore;
  identities?: RemoteIdentityStrategies;
  correlation?: CorrelationIdProvider;
  listeners?: MicroFrontendResolutionListener[];
  settings?: MicroFrontendSettings;
  logger?: Logger;
}

/**
 * Resolves, while the host builds a response, the micro frontends declared SERVER and the content
 * slots: asks their remotes in parallel, on the user's behalf, within the view's budget, and embeds
 * what arrives in time. What does not goes out as it would have with CLIENT, or as its fallback for
 * a content slot — so it never makes a screen worse than resolving in the client.
 */
export class MicroFrontendServerResolver {
  readonly registry: RemoteRegistry;
  readonly http: MicroFrontendHttpClient;
  readonly cache: FragmentCacheStore;
  readonly identities: RemoteIdentityStrategies;
  readonly correlation: CorrelationIdProvider;
  readonly listeners: MicroFrontendResolutionListener[];
  readonly settings: MicroFrontendSettings;
  private readonly logger?: Logger;

  constructor(options: MicroFrontendResolverOptions = {}) {
    this.registry = options.registry ?? new DefaultRemoteRegistry();
    this.http = options.http ?? new FetchMicroFrontendHttpClient();
    this.cache = options.cache ?? new InMemoryFragmentCacheStore();
    this.identities = options.identities ?? new RemoteIdentityStrategies();
    this.correlation = options.correlation ?? new DefaultCorrelationIdProvider();
    this.listeners = options.listeners ?? [];
    this.settings = options.settings ?? settingsFrom({}, {});
    this.logger = options.logger;
  }

  /** The increment with its server-resolved micro frontends embedded, degraded or replaced. A configuration error throws before anything is asked. */
  async resolve(increment: Json, request: RequestContext | undefined = currentRequest()): Promise<Json> {
    const found = collect(increment);
    if (!found.length) return increment;
    // planned up front: a configuration error fails the response before anything is asked
    const plans = found.map((each) => this.plan(each, request));
    const budget = Math.min(Math.max(...plans.map((p) => p.timeoutMs)), this.settings.maxBudgetMs);
    const correlationId = this.correlation.correlationId(request);
    const caller = request?.identity ?? undefined;
    const replacements = await Promise.all(plans.map((plan) => this.fetch(plan, Math.min(plan.timeoutMs, budget), request, correlationId, caller)));
    apply(found, replacements);
    return increment;
  }

  /** Leaves no resolution behind on an answer that is not resolved (a preview). */
  static forget(increment: Json): Json {
    forgetResolutions(increment);
    return increment;
  }

  // -- planning --

  private plan(found: Found, request: RequestContext | undefined): Plan {
    const { metadata: md, server } = found;
    let baseUrl = (md["baseUrl"] as string) || undefined;
    let route = (md["route"] as string) ?? "";
    let remoteId = server.remoteId;
    if (server.slotKey !== undefined) {
      // a content slot: the content remote, at the route its key names
      remoteId = remoteId ?? this.settings.contentRemoteId;
      route = route || this.settings.contentRoute.replace("{key}", server.slotKey);
    }
    let remote: RemoteDescriptor | undefined;
    if (remoteId !== undefined) {
      remote = this.registry.byId(remoteId);
      // a slot names its remote: the url is built from it, the developer never writes it
      if (remote) baseUrl = remote.baseUrl;
    } else remote = this.registry.forUrl(baseUrl);
    let problem: string | undefined;
    let callBaseUrl: string | undefined;
    if (!remote) problem = remoteId !== undefined ? `no remote is registered as '${remoteId}'` : `${baseUrl} is not under any registered remote`;
    else if (baseUrl !== undefined && (baseUrl.includes("?") || baseUrl.includes("#"))) {
      // the sync suffix is APPENDED to the base url: a query or fragment would push it out of the path
      problem = `its base url ${baseUrl} carries a query or a fragment`;
    } else {
      callBaseUrl = this.absolute(baseUrl, request);
      if (!callBaseUrl) problem = `its base url ${baseUrl} is a path on this server and this server does not know its own base url: set selfBaseUrl / MATEU_SELF_BASE_URL`;
    }
    if (problem && server.slotKey === undefined) {
      // a plain micro frontend the host may not ask: a configuration error, never degraded
      throw new Error(`Micro frontend ${describe(baseUrl, route)} is resolve = SERVER but ${problem}`);
    }
    // an unknown identity strategy is a configuration error too — before anything is asked
    if (remote) this.identities.of(remote);
    const positive = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
    const timeoutMs = positive(server.timeoutMs) ? server.timeoutMs : remote && positive(remote.timeoutMs) ? remote.timeoutMs : this.settings.defaultTimeoutMs;
    return { found, baseUrl: baseUrl ?? "", route, remote, callBaseUrl, timeoutMs, slotKey: server.slotKey, fallback: server.fallback, degradeToClient: server.degradeToClient, problem };
  }

  private absolute(baseUrl: string | undefined, request: RequestContext | undefined): string | undefined {
    if (baseUrl === undefined) return undefined;
    if (baseUrl.startsWith("http://") || baseUrl.startsWith("https://")) return baseUrl;
    const own = this.settings.selfBaseUrl ?? saneSelfBaseUrl(request?.selfBaseUrl);
    if (!own) return undefined;
    return withoutTrailingSlashes(own) + (baseUrl.startsWith("/") ? baseUrl : "/" + baseUrl);
  }

  // -- one call --

  private async fetch(plan: Plan, timeoutMs: number, request: RequestContext | undefined, correlationId: string, caller: { name?: string } | undefined): Promise<Replacement> {
    const started = performance.now();
    // only a content slot gets here with a problem: its remote is not configured, the screen stands
    if (plan.problem) return this.fallbackOf(plan, started, "ERROR", correlationId, plan.problem);
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Timeout());
      }, timeoutMs);
    });
    let answer: Answer;
    try {
      answer = await Promise.race([this.attempt(plan, request, correlationId, caller, controller.signal), deadline]);
    } catch (error) {
      if (error instanceof Timeout) return this.degrade(plan, started, "TIMEOUT", correlationId, undefined);
      // a failing remote degrades, never fails the page
      return this.degrade(plan, started, "ERROR", correlationId, messageOf(error));
    } finally {
      clearTimeout(timer);
    }
    if (answer.outcome === "ERROR") return this.degrade(plan, started, "ERROR", correlationId, answer.error);
    if (plan.slotKey !== undefined && isEmpty(answer.increment)) return this.degrade(plan, started, "EMPTY", correlationId, undefined);
    this.trace(plan, started, answer.outcome, undefined, correlationId, undefined);
    return this.withMetadata(plan, embeddable(answer.increment));
  }

  private async attempt(plan: Plan, request: RequestContext | undefined, correlationId: string, caller: { name?: string } | undefined, signal: AbortSignal): Promise<Answer> {
    const remote = plan.remote!;
    const identityHeaders: Record<string, string> = { ...((await this.identities.of(remote).headers(remote, request)) ?? {}) };
    const authorization = Object.entries(identityHeaders).find(([k]) => k.toLowerCase() === "authorization")?.[1];
    const callerKey = FragmentCacheKeys.caller(caller, authorization);
    const url = this.urlOf(plan);
    const cached = this.cached(url, callerKey);
    if (cached) return { increment: cached, outcome: "FROM_CACHE" };
    const headers: Record<string, string> = { ...identityHeaders, [CORRELATION_HEADER]: correlationId };
    const known = this.cache.get(FragmentCacheKeys.known(url));
    if (known && known.trim()) headers[FRAGMENT_KEYS_HEADER] = known;
    const endpoint = withoutTrailingSlashes(plan.callBaseUrl!) + "/mateu/v3/sync" + routePath(plan.route);
    const answer = await this.http.postJson(endpoint, this.requestFor(plan), headers, signal);
    return this.received(url, callerKey, answer ?? emptyIncrement());
  }

  /** The load the host sends to the remote AS the island the renderer will host it in. */
  requestFor(plan: { found: { metadata: Json }; route: string; baseUrl: string }): Json {
    const md = plan.found.metadata;
    const appState = md["appState"] && typeof md["appState"] === "object" && !Array.isArray(md["appState"]) ? (md["appState"] as Json) : {};
    return {
      actionId: (md["actionId"] as string) || "",
      route: plan.route || "",
      // what the renderer sends for an island it loads itself: no consumed route is "" — a CONTENT
      // load ("_empty" is a FRESH load: an app would answer its shell)
      consumedRoute: (md["consumedRoute"] as string) || "",
      serverSideType: md["serverSideType"] ?? null,
      appState: { ...appState },
      componentState: {},
      parameters: {},
      initiatorComponentId: microFrontendId(plan.baseUrl, plan.route, md["consumedRoute"] as string, md["serverSideType"] as string),
      // an EMBEDDED island asks as one: its server then sends no window commands
      ...(md["chrome"] ? { embeddedChrome: md["chrome"] } : {}),
    };
  }

  // -- cache --

  private cached(url: string, callerKey: string): Json | undefined {
    const rule = this.cache.get(FragmentCacheKeys.rule(url));
    if (rule === undefined) return undefined;
    let key: string | undefined;
    if (rule === "key") {
      key = this.cache.get(FragmentCacheKeys.memo(url, callerKey));
      if (key === undefined) return undefined;
    }
    const varying = FragmentCacheKeys.varying(rule, callerKey, key);
    return varying === undefined ? undefined : read(this.cache.get(FragmentCacheKeys.entry(url, varying)));
  }

  private received(url: string, callerKey: string, answer: Json): Answer {
    const policy = answer["fragmentCache"] as Json | undefined;
    if (policy && typeof policy === "object" && policy["notModified"]) {
      // "use yours": the host offered this key, the entry must still be there
      const key = policy["key"];
      const mine = key === undefined || key === null ? undefined : read(this.cache.get(FragmentCacheKeys.entry(url, "key:" + String(key))));
      if (!mine) return { increment: null, outcome: "ERROR", error: "remote answered not-modified for a key not held" };
      this.remember(url, callerKey, policy, undefined);
      return { increment: mine, outcome: "FROM_CACHE" };
    }
    const fragment = embeddable(answer);
    if (FragmentCacheKeys.cacheable(policy)) this.remember(url, callerKey, policy!, fragment ?? undefined);
    return { increment: fragment, outcome: "EMBEDDED" };
  }

  private remember(url: string, callerKey: string, policy: Json, fragment: Json | undefined): void {
    const ttl = int(policy["maxAgeSeconds"]);
    const vary = FragmentCacheKeys.normalised(policy["varyBy"]);
    const key = policy["key"] === undefined || policy["key"] === null ? undefined : String(policy["key"]);
    this.cache.put(FragmentCacheKeys.rule(url), vary, ttl);
    if (vary === "key" && key !== undefined) {
      this.cache.put(FragmentCacheKeys.memo(url, callerKey), key, ttl);
      const known = [key];
      for (const raw of (this.cache.get(FragmentCacheKeys.known(url)) ?? "").split(",")) {
        const each = raw.trim();
        if (each && !known.includes(each) && known.length < MAX_KNOWN_KEYS) known.push(each);
      }
      this.cache.put(FragmentCacheKeys.known(url), known.join(","), ttl);
    }
    if (fragment) {
      const varying = FragmentCacheKeys.varying(vary, callerKey, key);
      if (varying !== undefined) this.cache.put(FragmentCacheKeys.entry(url, varying), JSON.stringify(fragment), ttl);
    }
  }

  /** What identifies the fragment for caching: everything the load sends. */
  private urlOf(plan: Plan): string {
    const md = plan.found.metadata;
    const base = plan.callBaseUrl ?? plan.baseUrl ?? "";
    const parts: string[] = [];
    if (md["serverSideType"]) parts.push("type=" + String(md["serverSideType"]));
    if (md["consumedRoute"]) parts.push("consumed=" + String(md["consumedRoute"]));
    if (typeof md["actionId"] === "string" && md["actionId"].trim()) parts.push("action=" + md["actionId"]);
    if (md["appState"] !== undefined && md["appState"] !== null) parts.push("appState=" + stableJson(md["appState"]));
    return withoutTrailingSlashes(base) + routePath(plan.route) + (parts.length ? "#" + parts.join("&") : "");
  }

  // -- outcomes --

  private withMetadata(plan: Plan, resolved: Json | null): Json {
    const md: Json = { ...plan.found.metadata, baseUrl: plan.baseUrl, route: plan.route };
    delete (md as Record<symbol, unknown>)[SERVER_RESOLUTION];
    if (resolved) md["resolved"] = resolved;
    else delete md["resolved"];
    return { ...plan.found.host, metadata: md };
  }

  private degrade(plan: Plan, started: number, outcome: ResolutionOutcome, correlationId: string, error: string | undefined): Replacement {
    if (plan.degradeToClient) {
      this.trace(plan, started, outcome, "client", correlationId, error);
      return this.withMetadata(plan, null);
    }
    return this.fallbackOf(plan, started, outcome, correlationId, error);
  }

  private fallbackOf(plan: Plan, started: number, outcome: ResolutionOutcome, correlationId: string, error: string | undefined): Replacement {
    if (plan.fallback) {
      this.trace(plan, started, outcome, "fallback", correlationId, error);
      return plan.fallback;
    }
    this.trace(plan, started, outcome, "nothing", correlationId, error);
    return REMOVE;
  }

  private trace(plan: Plan, started: number, outcome: ResolutionOutcome, degradedTo: MicroFrontendResolutionEvent["degradedTo"], correlationId: string, error: string | undefined): void {
    const event: MicroFrontendResolutionEvent = {
      remoteId: plan.remote?.id,
      url: plan.callBaseUrl !== undefined ? this.urlOf(plan) : describe(plan.baseUrl, plan.route),
      slotKey: plan.slotKey,
      durationMillis: Math.trunc(performance.now() - started),
      outcome,
      degradedTo,
      correlationId,
      error,
    };
    const line = `micro frontend remote=${event.remoteId} url=${event.url} slot=${event.slotKey} outcome=${outcome} degradedTo=${degradedTo} ms=${event.durationMillis} correlationId=${correlationId}`;
    if (outcome === "ERROR") this.logger?.warn(`${line} error=${error}`);
    else this.logger?.info?.(line);
    for (const listener of this.listeners) {
      try {
        listener.onResolution(event);
      } catch (e) {
        this.logger?.warn(`A MicroFrontendResolutionListener failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
}

function emptyIncrement(): Json {
  return { commands: [], messages: [], fragments: [] };
}

/**
 * The remote's answer as embedded: its fragments (and the REST sources they name), nothing that
 * would act on the HOST's page — commands, messages, banners and app state/data are the host's.
 */
function embeddable(answer: Json | null): Json | null {
  if (!answer) return null;
  const out: Json = {
    commands: [],
    messages: [],
    fragments: [...((answer["fragments"] as unknown[]) ?? [])],
    banners: [],
    appendBanners: false,
    wireVersion: answer["wireVersion"] ?? WIRE_VERSION,
  };
  if (Array.isArray(answer["restSources"]) && answer["restSources"].length) out["restSources"] = answer["restSources"];
  return out;
}

function isEmpty(increment: Json | null): boolean {
  if (!increment) return true;
  return !((increment["fragments"] as unknown[]) ?? []).some((f) => !!f && typeof f === "object" && (f as Json)["component"] !== undefined && (f as Json)["component"] !== null);
}

function read(text: string | undefined): Json | undefined {
  if (text === undefined) return undefined;
  try {
    const value = JSON.parse(text) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : undefined;
  } catch {
    return undefined;
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort((a, b) => Number(a > b) - Number(a < b)).map((k) => JSON.stringify(k) + ":" + stableJson((value as Json)[k])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

function routePath(route: string | undefined): string {
  const r = route ?? "";
  return r.startsWith("/") || r === "" ? r : "/" + r;
}

function describe(baseUrl: string | undefined, route: string | undefined): string {
  return (baseUrl ?? "") + (route ?? "");
}

function messageOf(error: unknown): string {
  let cause = error;
  while (cause instanceof Error && cause.cause && cause.cause !== cause) cause = cause.cause;
  if (cause instanceof Error) return cause.name + (cause.message ? ": " + cause.message : "");
  return String(cause);
}

// ── content slots: key validation and the descriptor ──────────────────────────────────────────

/** `application.screen.name` (more segments allowed): lower case words, dot-separated, ≥ 3 segments. */
export const CONTENT_SLOT_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*){2,}$/;

/** A content slot key that is malformed or used twice: raised when the view is registered. */
export class ContentSlotKeyError extends Error {}

export interface ContentSlotDeclaration {
  key: string;
  declaredIn: string;
  field: string;
  route?: string;
  fallback: string;
  description: string;
  timeoutMs: number;
  degradeToClient: boolean;
}

/** The `@contentSlot` fields DECLARED by `cls` itself; throws ContentSlotKeyError for a malformed key. */
export function contentSlotsOf(cls: Function): ContentSlotDeclaration[] {
  const out: ContentSlotDeclaration[] = [];
  for (const [field, markers] of ownFieldMarkers(cls)) {
    const slot = markers["contentSlot"] as ContentSlotOptions | undefined;
    if (!slot) continue;
    if (typeof slot.key !== "string" || !CONTENT_SLOT_KEY.test(slot.key)) {
      throw new ContentSlotKeyError(
        `ContentSlot key '${slot.key}' on ${cls.name}.${field} is not application.screen.name (lower case letters, digits and dashes, dot-separated, at least three segments)`,
      );
    }
    const route = ownMarker<string>(cls, "ui");
    out.push({
      key: slot.key,
      declaredIn: cls.name,
      field,
      route: typeof route === "string" ? route : undefined,
      fallback: slot.fallback ?? "",
      description: slot.description ?? "",
      timeoutMs: Math.trunc(slot.timeoutMs ?? 0),
      degradeToClient: slot.degradeToClient === true,
    });
  }
  return out;
}

/** One slot as the content service reads it. */
export function slotDescriptor(slot: ContentSlotDeclaration): Json {
  const segments = slot.key.split(".");
  const out: Json = {
    key: slot.key,
    application: segments[0],
    screen: segments.slice(1, -1).join("."),
    name: segments[segments.length - 1],
    declaredIn: slot.declaredIn,
    field: slot.field,
  };
  if (slot.route !== undefined) out["route"] = slot.route;
  return { ...out, fallback: slot.fallback, description: slot.description, timeoutMs: slot.timeoutMs, degradeToClient: slot.degradeToClient };
}

/** `{version: 1, slots, duplicates: []}` — a repeated key fails at registration, so none reach it. */
export function contentSlotDescriptor(slots: Iterable<ContentSlotDeclaration>): Json {
  return { version: 1, slots: [...slots].map(slotDescriptor), duplicates: [] };
}
