// Live UI push (phase C): an MCP caller sends UI to a UI that is OPEN in a browser tab or an app
// window — the TypeScript twin of Java's io.mateu.core.application.agentpush and Python's
// core/agent_push.py. The contract is conformance/mcp/README.md ("Live UI push") and
// conformance/mcp/push.json.
//
// Two halves meet here:
// - the UI side — the app-level actions `_agent-channel` (an SSE stream: the session's status, then
//   one increment per message), `_agent-pair` (a one-time pairing code), `_agent-unpair`,
//   `_agent-bind` (the in-app chat binds its conversation) and `_agent-screen` (the tab's answer to
//   a query message), all with `parameters: {sessionId, secret}`;
// - the agent side — the MCP push tools (`callPushTool`): list/pair sessions, push a screen,
//   navigate, dispatch an event, and read/operate the screen the user has open (the server sends
//   the tab a `query` message and waits for its answer).
//
// AgentSessions is the in-memory registry both halves share: one per app, bounded and forgetful (a
// session whose stream ended is dropped, pairings included, 120 s later). Nothing is persisted.
// Every refusal is a UserFacingException — shown as written by the sync error boundary and the MCP
// tool error text.
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { Json } from "../dtos/build.js";
import { UserFacingException } from "../uidl/messages.js";
import { consoleLogger, type Logger } from "./errors.js";

export const CHANNEL_ACTION = "_agent-channel";
export const PAIR_ACTION = "_agent-pair";
export const UNPAIR_ACTION = "_agent-unpair";
export const SCREEN_ACTION = "_agent-screen";
export const BIND_ACTION = "_agent-bind";
export const AGENT_PUSH_ACTIONS: ReadonlySet<string> = new Set([CHANNEL_ACTION, PAIR_ACTION, UNPAIR_ACTION, SCREEN_ACTION, BIND_ACTION]);
export const PAIRING_KEY = "_agentPairing";
export const COMMAND_TYPE = "AgentPush";

export const DEFAULT_RATE_PER_MINUTE = 30;
export const DEFAULT_MAX_SESSIONS = 1000;
export const DEFAULT_MAX_SESSIONS_PER_OWNER = 20;
export const DEFAULT_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS = 200;
export const CODE_TTL_SECONDS = 300;
export const DISCONNECTED_TTL_SECONDS = 120;
export const MAX_FAILED_PAIRINGS = 10;
export const MAX_FAILURE_BUCKETS = 10_000;
export const WINDOW_SECONDS = 60;
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_LENGTH = 8;
const MAX_RENDERER_LENGTH = 32;
const MAX_ROUTE_LENGTH = 512;
export const MAX_DETAIL_BYTES = 65536;
/** The header a caller with no principal identifies itself with (what the sidecar sends). */
export const AGENT_KEY_HEADER = "x-mateu-agent-key";
export const MIN_AGENT_KEY_LENGTH = 16;
export const ANONYMOUS_LABEL = "an agent";
/** The stream's heartbeat and lifetime (README "Switches"). */
export const HEARTBEAT_MILLIS = 20_000;
export const MAX_STREAM_MILLIS = 300_000;

export const TARGETS = ["content", "drawer", "dialog"];
const EVENT_NAME = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/;
export const STATUS_EVENT = "mateu-agent-status";
export const RENDER_EVENT = "render-screen";
export const NAVIGATE_EVENT = "navigation-requested";
const RESERVED_EVENTS = new Set([RENDER_EVENT, NAVIGATE_EVENT, "close-requested", STATUS_EVENT]);
export const QUERY_KIND = "query";
export const DESCRIBE_SCREEN_EVENT = "describe-screen";
export const SET_FIELDS_EVENT = "set-fields";
export const RUN_ACTION_EVENT = "run-action";
export const DEFAULT_ANSWER_TIMEOUT_MS = 10_000;
export const MAX_PENDING_REQUESTS = 4;
export const MAX_SCREEN_BYTES = 262_144;
const MAX_REFUSAL_ID = 200;

export const DISABLED = "Live UI push is not enabled.";
export const CHANNEL_REFUSED = "This UI session belongs to another channel.";
export const TOO_MANY_SESSIONS = "Too many live UI sessions; try again later.";
export const RATE_LIMITED = "Too many messages to this session; try again in a minute.";
export const INVALID_CODE = "Invalid or expired pairing code.";
export const TOO_MANY_ATTEMPTS = "Too many pairing attempts; try again in a minute.";
export const DETAIL_TOO_LARGE = `The detail is larger than the ${MAX_DETAIL_BYTES}-byte limit.`;
export const HAS_ERRORS = "The definition has errors; nothing was sent.";
export const NOT_A_PAGE = "Only a page (a component, or a layout: envelope) can be pushed.";
export const UNSUPPORTED = "This client does not support reading or operating its screen.";
export const FAILED = "The UI could not complete the request.";
export const SCREEN_TOO_LARGE = `The screen the UI answered is larger than the ${MAX_SCREEN_BYTES}-byte limit.`;
export const INVALID_ROW = "Invalid row: use the 0-based index of a row in the listing's rows.";
export const INVALID_AGENT_KEY = "The agent key must be between 16 and 256 characters.";

export const PUSH_TOOL_NAMES_IN_ORDER = [
  "mateu_list_sessions",
  "mateu_pair_session",
  "mateu_push_ui",
  "mateu_navigate",
  "mateu_dispatch_event",
  "mateu_get_session_screen",
  "mateu_set_session_fields",
  "mateu_run_session_action",
] as const;

const ANONYMOUS_PAIRING = "anonymous";

export const unknownSession = (handle: string) => `Unknown session "${handle}".`;
export const notConnected = (handle: string) => `Session "${handle}" is not connected.`;
export const noAnswer = (handle: string) => `Session "${handle}" did not answer in time.`;
export const invalidTarget = (target: string) => `Invalid target "${target}": use content, drawer or dialog.`;
export const invalidEvent = (event: string) => `Invalid event name "${event}".`;
export const reservedEvent = (event: string) => `Event "${event}" is reserved: use mateu_push_ui or mateu_navigate.`;
export const frameworkEvent = (event: string) =>
  `Event "${event}" is one of the framework's own events: dispatch an event a screen subscribes to (@SubscribeTo).`;

function controlFree(text: string, upTo: number): string {
  let out = "";
  for (const c of text) out += c.charCodeAt(0) < 32 || (c.charCodeAt(0) >= 127 && c.charCodeAt(0) < upTo) ? "?" : c;
  return out;
}

/** A UI-sent id as a refusal text carries it: clipped to 200 characters, control characters as `?`. */
function refusalId(value: string | null | undefined): string {
  return controlFree((value ?? "").slice(0, MAX_REFUSAL_ID), 128);
}

/** The text of a UI's refusal (README "Reading and operating the screen the user has open"). */
export function refusal(code: string | null | undefined, id: string | null | undefined): string {
  const what = refusalId(id);
  switch (code) {
    case "unknownField":
      return `Field "${what}" is not on the screen or cannot be edited.`;
    case "unknownAction":
      return `Action "${what}" is not offered by the screen.`;
    case "disabledAction":
      return `Action "${what}" is disabled.`;
    case "unknownRow":
      return `Row ${what} is not on the current page of the listing.`;
    case "unsupported":
      return UNSUPPORTED;
    case "tooLarge":
      return SCREEN_TOO_LARGE;
    default:
      return FAILED;
  }
}

/** A caller-sent string as a log argument: clipped to 256 characters, control characters as `?`. */
export function logSafe(value: string | null | undefined): string {
  if (value === null || value === undefined) return "None";
  const clipped = value.length <= 256 ? value : value.slice(0, 256) + "…";
  return controlFree(clipped, 160);
}

// The event names the renderers listen to themselves (and DOM ones): never an agent's to dispatch
// — the same list as conformance/client/agent-events.json.
const FRAMEWORK_EVENTS = new Set([
  "action-requested", "server-side-action-requested", "url-update-requested", "route-changed",
  "navigate-to-requested", "page-banners-received", "dirty", "clean", "value-changed",
  "data-changed", "app-data-updated", "close-modal-requested", "column-prefs-changed",
  "compact-changed", "history-pushed", "selected-changed", "search-requested",
  "filter-reset-requested", "picked", "pinged", "click", "dblclick", "input", "change",
  "submit", "keydown", "keyup", "keypress", "focus", "blur", "focusin", "focusout", "load",
  "error", "abort", "message", "storage", "popstate", "hashchange", "beforeunload", "pagehide",
  "online", "offline", "resize", "scroll", "wheel", "contextmenu", "pointerdown", "pointerup",
  "mousedown", "mouseup", "touchstart", "drop", "dragstart", "dragend", "unhandledrejection",
  "DOMContentLoaded", "active-item-changed", "cancel", "cell-activate", "checked-changed", "close",
  "closed", "confirm", "detail-opened-items-changed", "expanded-items-changed", "filter-changed",
  "grid-dragend", "grid-dragstart", "grid-drop", "has-value-changed", "invalid-changed", "item-click",
  "items-changed", "loading-changed", "opened", "opened-changed", "reject", "select",
  "selected-items-changed", "size-changed", "toggle", "unparsable-change", "validated",
]);
const FRAMEWORK_EVENT_PREFIXES = ["mateu-", "backend-", "vaadin-"];
const FRAMEWORK_EVENT_PATTERNS = [/^oj[A-Z-]/];

/** Whether `event` is one of the framework's own event names. */
export function isFrameworkEvent(event: string): boolean {
  return FRAMEWORK_EVENTS.has(event) || FRAMEWORK_EVENT_PREFIXES.some((p) => event.startsWith(p)) || FRAMEWORK_EVENT_PATTERNS.some((p) => p.test(event));
}

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value) ?? "", "utf8");
const urlSafe = (bytes: number) => randomBytes(bytes).toString("base64url");

/** How the log names a session: `s-` + the first 12 hex digits of its handle's SHA-256. */
export function fingerprint(handle: string | null | undefined): string {
  return handle === null || handle === undefined ? "s-none" : "s-" + sha256(handle).slice(0, 12);
}

/** One channel message: the `data` of an AgentPush command. */
export function message(kind: string, event: string, detail: unknown): Json {
  return { kind, event, detail };
}

/** The AgentPush command carrying one channel message. */
export function agentPushCommand(data: Json): Json {
  return { targetComponentId: "ux_main", type: COMMAND_TYPE, data };
}

/**
 * An MCP caller: `key` — what a session is BOUND to — is `key:<sha256>` when it sends an agent key
 * (even with a principal), else `user:<name>`, else undefined (anonymous).
 */
export class Caller {
  constructor(
    readonly key?: string,
    readonly principal?: string,
  ) {}

  get label(): string {
    return this.principal ? this.principal : ANONYMOUS_LABEL;
  }

  get anonymous(): boolean {
    return this.key === undefined;
  }

  get logLabel(): string {
    return this.principal ? this.principal : this.key ? this.key.slice(0, 16) : "anonymous";
  }

  static of(principal?: string | null, agentKey?: string | null): Caller {
    const name = principal && principal.trim() ? principal : undefined;
    const key = agentKey ? agentKey.trim() : "";
    if (key.length >= MIN_AGENT_KEY_LENGTH) return new Caller(`key:${sha256(key)}`, name);
    if (name !== undefined) return new Caller(`user:${name}`, name);
    return new Caller();
  }
}

/** Where a session's messages go; its identity ties a stream to its registration. */
export class AgentChannel {
  constructor(
    private readonly deliverTo: (data: Json) => void,
    private readonly closeWith?: () => void,
  ) {}

  deliver(data: Json): void {
    try {
      this.deliverTo(data);
    } catch {
      // a stream that went away must not fail the sender
    }
  }

  close(): void {
    try {
      this.closeWith?.();
    } catch {
      // nothing to do
    }
  }
}

/** A UI's answer to a `query` message: what it shows, or why it could not do what was asked. */
export interface Answer {
  screen?: Json;
  errorCode?: string;
  errorId?: string;
}

const textOf = (value: unknown) => (typeof value === "boolean" ? (value ? "true" : "false") : typeof value === "string" ? value : String(value));
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

/** The answer an `_agent-screen` carries, read defensively. */
export function answerOf(parameters: Json | null | undefined): Answer {
  const p = parameters ?? {};
  const error = p["error"];
  if (isObj(error)) {
    const code = error["code"];
    const id = error["id"];
    return { errorCode: code === null || code === undefined ? "failed" : textOf(code), errorId: id === null || id === undefined ? undefined : textOf(id) };
  }
  const screen = p["screen"];
  if (!isObj(screen)) return { errorCode: "failed" };
  try {
    if (jsonBytes(screen) > MAX_SCREEN_BYTES) return { errorCode: "tooLarge" };
  } catch {
    return { errorCode: "failed" };
  }
  return { screen };
}

interface Waiting {
  resolve(answer: Answer): void;
  reject(error: Error): void;
}

interface Session {
  sessionId: string;
  handle: string;
  secretHash: string;
  principal: string | null;
  route: string;
  renderer: string;
  connectedAt: Date;
  owner: string;
  address: string | null;
  channel?: AgentChannel;
  disconnectedAt?: number;
  /** pairing key → label, in pairing order */
  pairings: Map<string, string>;
  capabilityPaired: boolean;
  chatKey?: string;
  code?: string;
  sent: number[];
  pending: Map<string, Waiting>;
}

export interface AgentSessionsOptions {
  ratePerMinute?: number;
  maxSessions?: number;
  maxSessionsPerOwner?: number;
  maxAnonymousSessionsPerAddress?: number;
  answerTimeoutMs?: number;
  /** Monotonic seconds (tests inject it). */
  clock?: () => number;
  now?: () => Date;
  logger?: Logger;
}

/** The live UI sessions of one app (see the header). */
export class AgentSessions {
  ratePerMinute: number;
  maxSessions: number;
  maxSessionsPerOwner: number;
  maxAnonymousSessionsPerAddress: number;
  answerTimeoutMs: number;
  private readonly clock: () => number;
  private readonly now: () => Date;
  private readonly logger: Logger;
  /** sessionId → session, in REGISTRATION order (the listing reverses it) */
  private readonly sessions = new Map<string, Session>();
  private readonly byHandle = new Map<string, string>();
  /** normalised code → [sessionId, expiry] */
  private readonly codes = new Map<string, [string, number]>();
  private readonly failures = new Map<string, number[]>();

  constructor(options: AgentSessionsOptions = {}) {
    this.ratePerMinute = Math.max(1, Math.trunc(options.ratePerMinute ?? DEFAULT_RATE_PER_MINUTE));
    this.maxSessions = Math.max(1, Math.trunc(options.maxSessions ?? DEFAULT_MAX_SESSIONS));
    this.maxSessionsPerOwner = Math.max(1, Math.trunc(options.maxSessionsPerOwner ?? DEFAULT_MAX_SESSIONS_PER_OWNER));
    this.maxAnonymousSessionsPerAddress = Math.max(1, Math.trunc(options.maxAnonymousSessionsPerAddress ?? DEFAULT_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS));
    const timeout = Math.trunc(options.answerTimeoutMs ?? DEFAULT_ANSWER_TIMEOUT_MS);
    this.answerTimeoutMs = timeout > 0 ? timeout : DEFAULT_ANSWER_TIMEOUT_MS;
    this.clock = options.clock ?? (() => performance.now() / 1000);
    this.now = options.now ?? (() => new Date());
    this.logger = options.logger ?? consoleLogger;
  }

  private info(text: string): void {
    (this.logger.info ?? (() => {}))(text);
  }

  // ── UI side ──

  /**
   * Registers (first time) or reconnects the session with `channel`; answers the status message the
   * stream starts with. A previous stream of the session ends. A NEW signed-in session counts
   * against its principal, an anonymous one against its client address; at a cap the
   * longest-disconnected among those is evicted, else it is refused — then `maxSessions` over
   * everyone. A reconnect is never refused.
   */
  openChannel(sessionId: string, secret: string, principal: string | null, route: string, renderer: string, channel: AgentChannel, clientAddress?: string | null): Json {
    route = (route ?? "").slice(0, MAX_ROUTE_LENGTH);
    renderer = (renderer ?? "").trim().slice(0, MAX_RENDERER_LENGTH);
    this.purge();
    let session = this.sessions.get(sessionId);
    if (session === undefined) {
      const owner = principal ? principal : "session:" + sessionId;
      const address = principal ? null : clientAddress && clientAddress.trim() ? clientAddress.trim() : null;
      if (principal) {
        const owned = [...this.sessions.values()].filter((s) => s.owner === owner);
        if (owned.length >= this.maxSessionsPerOwner && !this.evictOne(owned)) throw new UserFacingException(TOO_MANY_SESSIONS);
      }
      if (address !== null) {
        const there = [...this.sessions.values()].filter((s) => s.address === address);
        if (there.length >= this.maxAnonymousSessionsPerAddress && !this.evictOne(there)) throw new UserFacingException(TOO_MANY_SESSIONS);
      }
      if (this.sessions.size >= this.maxSessions && !this.evictOne()) throw new UserFacingException(TOO_MANY_SESSIONS);
      session = {
        sessionId,
        handle: this.newHandle(),
        secretHash: sha256(secret),
        principal,
        route,
        renderer,
        connectedAt: this.now(),
        owner,
        address,
        pairings: new Map(),
        capabilityPaired: false,
        sent: [],
        pending: new Map(),
      };
      this.sessions.set(sessionId, session);
      this.byHandle.set(session.handle, sessionId);
    } else {
      checkOwner(session, secret, principal);
      session.route = route;
      session.renderer = renderer;
      session.connectedAt = this.now();
    }
    const previous = session.channel;
    session.channel = channel;
    session.disconnectedAt = undefined;
    const status = statusOf(session);
    if (previous !== undefined && previous !== channel) previous.close();
    return status;
  }

  /** A stream ended: its session (if this is still its channel) counts as disconnected. */
  channelClosed(channel: AgentChannel): void {
    for (const session of this.sessions.values()) {
      if (session.channel === channel) {
        session.channel = undefined;
        session.disconnectedAt = this.clock();
        // nobody is left to answer what was asked
        const gone = new UserFacingException(notConnected(session.handle));
        for (const waiting of session.pending.values()) waiting.reject(gone);
        session.pending.clear();
      }
    }
  }

  /** Whether `sessionId` has an open channel (tests, diagnostics). */
  isConnected(sessionId: string): boolean {
    return this.sessions.get(sessionId)?.channel !== undefined;
  }

  /** The opaque handle of a registered session (tests). */
  handleOf(sessionId: string): string | undefined {
    return this.sessions.get(sessionId)?.handle;
  }

  /** A new one-time pairing code (`XXXX-XXXX`, seconds it lives); the previous unused one dies. */
  newCode(sessionId: string, secret: string, principal: string | null): [string, number] {
    this.purge();
    const session = this.sessions.get(sessionId);
    if (session === undefined) throw new UserFacingException(CHANNEL_REFUSED);
    checkOwner(session, secret, principal);
    this.dropCode(session);
    const code = this.freshCode();
    session.code = code;
    this.codes.set(code, [sessionId, this.clock() + CODE_TTL_SECONDS]);
    return [`${code.slice(0, 4)}-${code.slice(4)}`, CODE_TTL_SECONDS];
  }

  /** Every pairing of the session removed (and its unused code); the channel is told. */
  unpair(sessionId: string, secret: string, principal: string | null): void {
    this.purge();
    const session = this.sessions.get(sessionId);
    if (session === undefined) return;
    checkOwner(session, secret, principal);
    this.dropCode(session);
    session.pairings.clear();
    session.capabilityPaired = false;
    session.chatKey = undefined;
    tell(session, statusOf(session));
  }

  /** `_agent-bind`: the in-app chat binds its conversation (its agent key) to this tab only. */
  bindChat(sessionId: string, secret: string, principal: string | null, agentKey: string | null | undefined): void {
    this.purge();
    const session = this.sessions.get(sessionId);
    if (session === undefined) throw new UserFacingException(CHANNEL_REFUSED);
    checkOwner(session, secret, principal);
    const raw = typeof agentKey === "string" ? agentKey.trim() : "";
    if (raw.length < MIN_AGENT_KEY_LENGTH || raw.length > 256) throw new UserFacingException(INVALID_AGENT_KEY);
    const key = `key:${sha256(raw)}`;
    for (const other of this.sessions.values()) {
      if (other !== session && other.chatKey === key) {
        other.pairings.delete(key);
        other.chatKey = undefined;
        tell(other, statusOf(other));
      }
    }
    if (session.chatKey !== undefined && session.chatKey !== key) session.pairings.delete(session.chatKey);
    session.chatKey = key;
    session.pairings.set(key, ANONYMOUS_LABEL);
    tell(session, statusOf(session));
    this.info(`Mateu agent push: chat bound session=${fingerprint(session.handle)} (user=${session.principal ?? "None"})`);
  }

  // ── Agent side ──

  list(caller: Caller): Json[] {
    this.purge();
    return [...this.sessions.values()]
      .reverse()
      .filter((s) => visible(caller, s, true))
      .map((s) => this.entry(s));
  }

  /** Failed attempts count per caller AND per client address (when known). */
  pair(caller: Caller, code: string, address?: string | null): Json {
    const where = address && address.trim() ? address.trim() : null;
    const bucket = caller.key ?? (where === null ? ANONYMOUS_PAIRING : `${ANONYMOUS_PAIRING}@${where}`);
    const keys = [bucket, ...(where !== null ? [`address:${where}`] : [])];
    this.purge();
    const now = this.clock();
    const buckets = keys.map((k) => this.bucket(k));
    for (const failures of buckets) {
      while (failures.length && failures[0]! <= now - WINDOW_SECONDS) failures.shift();
      if (failures.length >= MAX_FAILED_PAIRINGS) throw new UserFacingException(TOO_MANY_ATTEMPTS);
    }
    const normalised = (code ?? "").replace(/[\s-]/g, "").toUpperCase();
    const found = this.codes.get(normalised);
    const session = found !== undefined ? this.sessions.get(found[0]) : undefined;
    if (found === undefined || found[1] <= now || session === undefined) {
      if (found !== undefined) this.codes.delete(normalised);
      for (const failures of buckets) failures.push(now);
      throw new UserFacingException(INVALID_CODE);
    }
    this.dropCode(session);
    if (caller.anonymous) {
      session.capabilityPaired = true;
      session.pairings.set(`${ANONYMOUS_PAIRING}:${urlSafe(9)}`, caller.label);
    } else if (!session.pairings.has(bucket)) session.pairings.set(bucket, caller.label);
    tell(session, statusOf(session));
    this.info(`Mateu agent push: caller=${caller.logLabel} paired session=${fingerprint(session.handle)} (user=${session.principal ?? "None"})`);
    return this.entry(session);
  }

  private bucket(key: string): number[] {
    let failures = this.failures.get(key);
    if (failures === undefined) {
      if (this.failures.size >= MAX_FAILURE_BUCKETS) this.failures.delete(this.failures.keys().next().value!);
      failures = [];
      this.failures.set(key, failures);
    }
    return failures;
  }

  /** Visibility, then connection — or the refusal. */
  addressable(caller: Caller, handle: string): void {
    this.purge();
    this.reachable(caller, handle);
  }

  /** Delivers `data`: visibility, connection, the rate limit, then the channel. Logged at INFO. */
  send(caller: Caller, handle: string, data: Json, logDetail: string): void {
    this.purge();
    const session = this.reachable(caller, handle);
    this.spend(session, false);
    tell(session, data);
    this.info(`Mateu agent push: caller=${caller.logLabel} session=${fingerprint(handle)} kind=${String(data["kind"])} ${logSafe(logDetail)} bytes=${jsonBytes(data)}`);
  }

  /**
   * Sends a `query` message and waits for the UI's answer (`_agent-screen`): visibility,
   * connection, the rate limit (each request counts; more than MAX_PENDING_REQUESTS waiting is
   * refused too), then at most the answer timeout. A stream that closes fails the wait at once.
   */
  async request(caller: Caller, handle: string, event: string, detail: Json, what = "", timeoutMs?: number): Promise<Answer> {
    this.purge();
    const session = this.reachable(caller, handle);
    this.spend(session, true);
    let requestId: string;
    do requestId = urlSafe(18);
    while (session.pending.has(requestId));
    const size = jsonBytes(detail);
    const wait = Math.max(1, timeoutMs ?? this.answerTimeoutMs);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const answered = new Promise<Answer>((resolve, reject) => {
      session.pending.set(requestId, { resolve, reject });
      timer = setTimeout(() => reject(new UserFacingException(noAnswer(handle))), wait);
    });
    this.info(`Mateu agent push: caller=${caller.logLabel} session=${fingerprint(handle)} kind=${QUERY_KIND} event=${event}${what ? " " + logSafe(what) : ""} bytes=${size}`);
    tell(session, message(QUERY_KIND, event, { requestId, ...(detail ?? {}) }));
    try {
      return await answered;
    } finally {
      clearTimeout(timer);
      session.pending.delete(requestId);
    }
  }

  /** The UI's answer to one of its session's waiting requests (an unknown request id is ignored). */
  answer(sessionId: string, secret: string, principal: string | null, requestId: string | null | undefined, answer: Answer): void {
    this.purge();
    const session = this.sessions.get(sessionId);
    if (session === undefined) throw new UserFacingException(CHANNEL_REFUSED);
    checkOwner(session, secret, principal);
    if (requestId === null || requestId === undefined) return;
    const waiting = session.pending.get(requestId);
    session.pending.delete(requestId);
    waiting?.resolve(answer);
  }

  // ── internals ──

  private spend(session: Session, query: boolean): void {
    const now = this.clock();
    while (session.sent.length && session.sent[0]! <= now - WINDOW_SECONDS) session.sent.shift();
    if (session.sent.length >= this.ratePerMinute || (query && session.pending.size >= MAX_PENDING_REQUESTS)) throw new UserFacingException(RATE_LIMITED);
    session.sent.push(now);
  }

  private reachable(caller: Caller, handle: string): Session {
    const id = this.byHandle.get(handle);
    const session = id !== undefined ? this.sessions.get(id) : undefined;
    if (session === undefined || !visible(caller, session, false)) throw new UserFacingException(unknownSession(handle));
    if (session.channel === undefined) throw new UserFacingException(notConnected(handle));
    return session;
  }

  private entry(session: Session): Json {
    return {
      session: session.handle,
      user: session.principal,
      route: session.route,
      renderer: session.renderer,
      connectedAt: session.connectedAt.toISOString().replace(/\.\d{3}Z$/, "Z"),
      connected: session.channel !== undefined,
      paired: session.pairings.size > 0,
    };
  }

  private dropCode(session: Session): void {
    if (session.code !== undefined) {
      this.codes.delete(session.code);
      session.code = undefined;
    }
  }

  private forget(session: Session): void {
    this.dropCode(session);
    this.sessions.delete(session.sessionId);
    this.byHandle.delete(session.handle);
  }

  private purge(): void {
    const now = this.clock();
    for (const session of [...this.sessions.values()]) {
      if (session.disconnectedAt !== undefined && now - session.disconnectedAt >= DISCONNECTED_TTL_SECONDS) this.forget(session);
    }
    for (const [code, [ownerId, expiry]] of [...this.codes]) {
      if (expiry <= now) {
        this.codes.delete(code);
        const owner = this.sessions.get(ownerId);
        if (owner !== undefined && owner.code === code) owner.code = undefined;
      }
    }
    for (const [bucket, times] of [...this.failures]) {
      if (!times.length || times[times.length - 1]! <= now - WINDOW_SECONDS) this.failures.delete(bucket);
    }
  }

  private evictOne(among?: Session[]): boolean {
    const candidates = (among ?? [...this.sessions.values()]).filter((s) => s.disconnectedAt !== undefined);
    const [first, ...rest] = candidates;
    if (!first) return false;
    this.forget(rest.reduce((a, b) => (b.disconnectedAt! < a.disconnectedAt! ? b : a), first));
    return true;
  }

  private newHandle(): string {
    for (;;) {
      const handle = urlSafe(24);
      if (!this.byHandle.has(handle)) return handle;
    }
  }

  private freshCode(): string {
    for (;;) {
      let code = "";
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.codes.has(code)) return code;
    }
  }
}

function visible(caller: Caller, session: Session, listing: boolean): boolean {
  // only a caller the session is BOUND to (pairing, the chat): being signed in as the session's
  // user is not enough — an agent acts on the session that launched it
  if (caller.key !== undefined && session.pairings.has(caller.key)) return true;
  // the capability rule: a session an ANONYMOUS caller paired is reachable by an anonymous caller
  // that knows its handle — never listed
  return !listing && caller.anonymous && session.capabilityPaired;
}

function checkOwner(session: Session, secret: string, principal: string | null): void {
  const a = Buffer.from(session.secretHash);
  const b = Buffer.from(sha256(secret));
  if (!timingSafeEqual(a, b) || session.principal !== principal) throw new UserFacingException(CHANNEL_REFUSED);
}

function statusOf(session: Session): Json {
  return message("status", STATUS_EVENT, { paired: session.pairings.size > 0, agents: [...session.pairings.values()] });
}

function tell(session: Session, data: Json): void {
  session.channel?.deliver(data);
}

// ── The UI-side actions ───────────────────────────────────────────────────────────────────────

function parameter(parameters: Json, name: string, limit: number): string {
  const value = parameters[name];
  if (value === null || value === undefined) throw new UserFacingException(CHANNEL_REFUSED);
  const text = typeof value === "string" ? value : String(value);
  if (!text.trim() || text.length > limit) throw new UserFacingException(CHANNEL_REFUSED);
  return text;
}

/**
 * Runs one of AGENT_PUSH_ACTIONS. `_agent-channel` answers its status message (the first command of
 * the stream) and needs `channel` (only the SSE endpoint has one); `_agent-pair` / `_agent-unpair`
 * answer `{pairing}`; `_agent-screen` / `_agent-bind` answer `{answered: true}`.
 */
export function channelAction(
  sessions: AgentSessions | undefined,
  actionId: string,
  parameters: Json | null | undefined,
  principal: string | null,
  channel?: AgentChannel,
  clientAddress?: string | null,
): Json {
  if (sessions === undefined) throw new UserFacingException(DISABLED);
  const p = parameters ?? {};
  const sessionId = parameter(p, "sessionId", 128);
  const secret = parameter(p, "secret", 256);
  if (actionId === CHANNEL_ACTION) {
    if (channel === undefined) throw new UserFacingException("The agent channel is served by the SSE endpoint (/mateu/v3/sse).");
    const route = p["route"];
    const renderer = p["renderer"];
    return sessions.openChannel(sessionId, secret, principal, typeof route === "string" ? route : "", typeof renderer === "string" ? renderer.slice(0, MAX_RENDERER_LENGTH) : "", channel, clientAddress);
  }
  if (actionId === SCREEN_ACTION) {
    const requestId = p["requestId"];
    sessions.answer(sessionId, secret, principal, requestId === null || requestId === undefined ? null : textOf(requestId), answerOf(p));
    return { answered: true };
  }
  if (actionId === BIND_ACTION) {
    const key = p["agentKey"];
    sessions.bindChat(sessionId, secret, principal, typeof key === "string" ? key : null);
    return { answered: true };
  }
  if (actionId === PAIR_ACTION) {
    const [code, ttl] = sessions.newCode(sessionId, secret, principal);
    return { pairing: { code, expiresInSeconds: ttl } };
  }
  sessions.unpair(sessionId, secret, principal);
  return { pairing: null };
}

// ── The MCP tools ─────────────────────────────────────────────────────────────────────────────

function required(args: Json, name: string): string {
  const value = args[name];
  if (typeof value !== "string") throw new UserFacingException(`Missing argument "${name}".`);
  return value;
}

/**
 * Runs push tool `name` for `caller`. `validate(yaml)` is the app's `__validate__` report for the
 * YAML, run AS THE CALLER; `address` the caller's client address (pairing attempts count per it).
 */
export async function callPushTool(sessions: AgentSessions, caller: Caller, name: string, args: Json, validate: (yaml: string) => Promise<Json>, address?: string | null): Promise<Json> {
  switch (name) {
    case "mateu_list_sessions":
      return { sessions: sessions.list(caller) };
    case "mateu_pair_session":
      return sessions.pair(caller, required(args, "code"), address);
    case "mateu_push_ui": {
      const handle = required(args, "session");
      const yaml = required(args, "yaml");
      const raw = args["target"];
      const target = raw === undefined || raw === null ? "content" : raw;
      if (typeof target !== "string" || !TARGETS.includes(target)) throw new UserFacingException(invalidTarget(typeof target === "string" ? target : JSON.stringify(target)));
      const title = args["title"];
      sessions.addressable(caller, handle);
      const validation = await validate(yaml);
      if (!validation["valid"]) return { delivered: false, reason: HAS_ERRORS, validation };
      if (validation["kind"] !== "component" && validation["kind"] !== "envelope") return { delivered: false, reason: NOT_A_PAGE, validation };
      const detail: Json = { yaml, target };
      if (typeof title === "string") detail["title"] = title;
      sessions.send(caller, handle, message("render", RENDER_EVENT, detail), `target=${target}`);
      return { delivered: true, session: handle, target, validation };
    }
    case "mateu_navigate": {
      const handle = required(args, "session");
      const route = required(args, "route");
      const consumed = args["consumedRoute"];
      const detail: Json = { route, consumedRoute: typeof consumed === "string" ? consumed : "" };
      for (const key of ["actionId", "baseUrl", "serverSideType", "uriPrefix"]) if (typeof args[key] === "string") detail[key] = args[key];
      sessions.send(caller, handle, message("navigate", NAVIGATE_EVENT, detail), `route=${route}`);
      return { delivered: true, session: handle };
    }
    case "mateu_dispatch_event": {
      const handle = required(args, "session");
      const event = required(args, "event");
      if (!EVENT_NAME.test(event)) throw new UserFacingException(invalidEvent(event));
      if (RESERVED_EVENTS.has(event)) throw new UserFacingException(reservedEvent(event));
      if (isFrameworkEvent(event)) throw new UserFacingException(frameworkEvent(event));
      const raw = args["detail"];
      const detail = raw === undefined || raw === null ? {} : raw;
      if (jsonBytes(detail) > MAX_DETAIL_BYTES) throw new UserFacingException(DETAIL_TOO_LARGE);
      sessions.send(caller, handle, message("event", event, detail), `event=${event}`);
      return { delivered: true, session: handle };
    }
    case "mateu_get_session_screen":
      return ask(sessions, caller, required(args, "session"), DESCRIBE_SCREEN_EVENT, {}, "");
    case "mateu_set_session_fields": {
      const handle = required(args, "session");
      const values = args["values"];
      if (!isObj(values)) throw new UserFacingException('Missing argument "values".');
      const detail = { values };
      if (jsonBytes(detail) > MAX_DETAIL_BYTES) throw new UserFacingException(DETAIL_TOO_LARGE);
      return ask(sessions, caller, handle, SET_FIELDS_EVENT, detail, `fields=${Object.keys(values).length}`);
    }
    case "mateu_run_session_action": {
      const handle = required(args, "session");
      const actionId = required(args, "actionId");
      const detail: Json = { actionId };
      if (isObj(args["parameters"])) detail["parameters"] = args["parameters"];
      const row = args["row"];
      if (row !== undefined && row !== null) {
        if (typeof row !== "number" || !Number.isInteger(row) || row < 0 || row > 2 ** 31 - 1) throw new UserFacingException(INVALID_ROW);
        detail["row"] = row;
      }
      if (typeof args["listing"] === "string") detail["listing"] = args["listing"];
      if (jsonBytes(detail) > MAX_DETAIL_BYTES) throw new UserFacingException(DETAIL_TOO_LARGE);
      return ask(sessions, caller, handle, RUN_ACTION_EVENT, detail, `action=${actionId}`);
    }
    default:
      throw new UserFacingException(`Unknown tool: ${name}`);
  }
}

async function ask(sessions: AgentSessions, caller: Caller, handle: string, event: string, detail: Json, what: string): Promise<Json> {
  const answer = await sessions.request(caller, handle, event, detail, what);
  if (answer.errorCode !== undefined) throw new UserFacingException(refusal(answer.errorCode, answer.errorId));
  return { session: handle, screen: answer.screen };
}
