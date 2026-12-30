// The server half of the offline send queue — the TypeScript twin of Java's
// io.mateu.core.infra.idempotency.IdempotencyKeys, .NET's Mateu.Core.IdempotencyKeys and Python's
// mateu_ui.core.idempotency_keys (same rules, same texts).
//
// A sync request carrying an `Idempotency-Key` header runs ONCE per caller, view, action and key; a
// repeat gets the first answer back, and a repeat arriving while the first run is still in flight
// waits for it (at most MATEU_IDEMPOTENCY_JOIN_SECONDS, 60 by default; then the "Too many pending
// requests" refusal, which the client keeps queued) and gets its answer.
//
// Remembered in memory, per process. Two tables: IN FLIGHT runs are never evicted (full → a NEW
// key is refused with "Too many pending requests"); FINISHED answers are LRU + TTL
// (MATEU_IDEMPOTENCY_MAX_ENTRIES 2000, MATEU_IDEMPOTENCY_TTL_SECONDS 24 h), each caller holding at
// most MATEU_IDEMPOTENCY_MAX_ENTRIES_PER_CALLER (100) of each. A run that throws or answers an
// error message is forgotten, so the key can be sent again. The same key sent with ANOTHER request
// is refused ("Idempotency key reused").
//
// The key stays PENDING while the handler runs (`guarded`) and is claimed only at a `checkpoint`:
// where the request passed every check its action would pass. A refused request is never answered
// from memory; one that never reaches a checkpoint (a load, a search) simply runs.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import type { Json } from "../dtos/build.js";
import { UserFacingException } from "../uidl/messages.js";
import type { CallerIdentity } from "./request.js";
import { trimSlashes } from "./paths.js";

export const HEADER = "Idempotency-Key";
export const BUSY_TITLE = "Too many pending requests";
export const BUSY_MESSAGE = "The server is still processing too many requests. Try again in a moment.";
export const REUSED_TITLE = "Idempotency key reused";
export const REUSED_MESSAGE = "This key was already used for a different request. Send this one with a new key.";

/** Code-point order (what the other servers sort by), never the locale's. */
function byCodePoint(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

const VALID = /^[A-Za-z0-9_\-:.]{8,128}$/;

function envNumber(name: string, fallback: number): number {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** The limits (env at load time; tests may change them). */
export const limits = {
  maxEntries: envNumber("MATEU_IDEMPOTENCY_MAX_ENTRIES", 2000),
  ttlSeconds: envNumber("MATEU_IDEMPOTENCY_TTL_SECONDS", 24 * 60 * 60),
  maxEntriesPerCaller: envNumber("MATEU_IDEMPOTENCY_MAX_ENTRIES_PER_CALLER", 100),
  joinTimeoutSeconds: envNumber("MATEU_IDEMPOTENCY_JOIN_SECONDS", 60),
};

class Entry {
  createdAt = Date.now();
  answer: Json | undefined;
  error: unknown;
  settled = false;
  readonly done: Promise<void>;
  private resolve!: () => void;

  constructor(
    readonly caller: string,
    readonly fingerprint: string | undefined,
  ) {
    this.done = new Promise<void>((r) => (this.resolve = r));
  }

  finish(answer: Json | undefined, error: unknown): void {
    this.answer = answer;
    this.error = error;
    this.settled = true;
    this.resolve();
  }
}

const inFlight = new Map<string, Entry>();
/** Finished runs, least recently used first (a Map keeps insertion order). */
const finished = new Map<string, Entry>();
const inFlightByCaller = new Map<string, number>();
const finishedByCaller = new Map<string, number>();

const count = (m: Map<string, number>, c: string) => m.get(c) ?? 0;
const recount = (m: Map<string, number>, c: string) => m.set(c, count(m, c) + 1);
function uncount(m: Map<string, number>, c: string): void {
  const left = count(m, c) - 1;
  if (left > 0) m.set(c, left);
  else m.delete(c);
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null) ?? "null";
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const keys = Object.keys(value as object).sort(byCodePoint);
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical((value as Record<string, unknown>)[k])).join(",") + "}";
}

/** What a request asks for (its state and parameters, canonical JSON) hashed. */
export function fingerprintOf(componentState: unknown, parameters: unknown): string | undefined {
  try {
    return sha256(canonical({ componentState: componentState ?? {}, parameters: parameters ?? {} }));
  } catch {
    return undefined;
  }
}

/** The key, or undefined when the header is missing or does not look like a key. */
export function keyOf(header: string | null | undefined): string | undefined {
  const trimmed = header?.trim();
  return trimmed && VALID.test(trimmed) ? trimmed : undefined;
}

/** A stable, complete text naming the caller: every dimension an access check may read, sorted. */
export function callerOf(identity: CallerIdentity | null | undefined): string {
  const joined = (values: string[] | undefined) => [...new Set((values ?? []).filter((v) => v !== null && v !== undefined).map(String))].sort(byCodePoint).join("\u0003");
  return [
    "name=" + (identity?.name ?? ""),
    "roles=" + joined(identity?.roles),
    "groups=" + joined(identity?.groups),
    "scopes=" + joined(identity?.scopes),
    "permissions=" + joined(identity?.permissions),
  ].join("\u0001");
}

/** Whose SHARE of the tables a request counts against: the caller, plus the address when anonymous. */
export function shareOf(caller: string, identity: CallerIdentity | null | undefined, address: string | null | undefined): string {
  if ((identity?.name && identity.name.trim()) || !(address ?? "").trim()) return caller;
  return `${caller}\u0004address=${address}`;
}

/** The view a key belongs to: server side type (trimmed) and route (trimmed, no surrounding '/'). */
export function viewOf(serverSideType: string | null | undefined, route: string | null | undefined): string {
  const type = (serverSideType ?? "").trim();
  const path = trimSlashes((route ?? "").trim());
  return `type=${type}\u0001route=${path}`;
}

function scopedOf(caller: string, actionId: string | null | undefined, key: string, view?: string | null, route?: string | null): string {
  return sha256(`${caller}\u0002${viewOf(view, route)}\u0002${actionId ?? ""}\u0002${key}`);
}

/** Whether an answer refused the request: nothing to remember. */
export function refused(increment: Json | undefined): boolean {
  return (((increment?.["messages"] as Json[] | undefined) ?? []) as Json[]).some((m) => m?.["variant"] === "error") || (((increment?.["commands"] as Json[] | undefined) ?? []) as Json[]).some((c) => c?.["type"] === "StepUpRequired");
}

function refuseAnotherRequest(entry: Entry, fingerprint: string | undefined): void {
  if (entry.fingerprint !== undefined && fingerprint !== undefined && entry.fingerprint !== fingerprint) throw new UserFacingException(REUSED_MESSAGE, REUSED_TITLE);
}

function removeFinished(scoped: string, entry: Entry): void {
  if (finished.get(scoped) === entry) {
    finished.delete(scoped);
    uncount(finishedByCaller, entry.caller);
  }
}

function claim(scoped: string, caller: string, fingerprint: string | undefined): [Entry | undefined, Entry | undefined] {
  let known = finished.get(scoped);
  if (known && Date.now() - known.createdAt > limits.ttlSeconds * 1000) {
    removeFinished(scoped, known);
    known = undefined;
  }
  if (known) {
    refuseAnotherRequest(known, fingerprint);
    finished.delete(scoped);
    finished.set(scoped, known);
    return [known, undefined];
  }
  const running = inFlight.get(scoped);
  if (running) {
    refuseAnotherRequest(running, fingerprint);
    return [running, undefined];
  }
  if (inFlight.size >= Math.max(1, limits.maxEntries) || count(inFlightByCaller, caller) >= Math.max(1, limits.maxEntriesPerCaller)) {
    throw new UserFacingException(BUSY_MESSAGE, BUSY_TITLE);
  }
  const mine = new Entry(caller, fingerprint);
  inFlight.set(scoped, mine);
  recount(inFlightByCaller, caller);
  return [undefined, mine];
}

function settle(scoped: string, entry: Entry, remember: boolean): void {
  if (inFlight.get(scoped) !== entry) return;
  inFlight.delete(scoped);
  uncount(inFlightByCaller, entry.caller);
  if (!remember) return;
  if (count(finishedByCaller, entry.caller) >= Math.max(1, limits.maxEntriesPerCaller)) {
    for (const [k, e] of finished) {
      if (e.caller === entry.caller) {
        removeFinished(k, e);
        break;
      }
    }
  }
  const previous = finished.get(scoped);
  if (previous) removeFinished(scoped, previous);
  entry.createdAt = Date.now();
  finished.set(scoped, entry);
  recount(finishedByCaller, entry.caller);
  while (finished.size > Math.max(1, limits.maxEntries)) {
    const [k, e] = finished.entries().next().value as [string, Entry];
    finished.delete(k);
    uncount(finishedByCaller, e.caller);
  }
}

function finish(scoped: string, mine: Entry, answer: Json | undefined, error: unknown): void {
  mine.finish(answer, error);
  settle(scoped, mine, error === undefined && !refused(answer));
}

async function replay(known: Entry): Promise<Json> {
  if (!known.settled) {
    let timer: NodeJS.Timeout | undefined;
    const timedOut = await Promise.race([
      known.done.then(() => false),
      new Promise<boolean>((r) => {
        timer = setTimeout(() => r(true), limits.joinTimeoutSeconds * 1000);
        timer.unref?.();
      }),
    ]);
    clearTimeout(timer);
    if (timedOut) throw new UserFacingException(BUSY_MESSAGE, BUSY_TITLE);
  }
  if (known.error !== undefined) throw known.error;
  return known.answer as Json;
}

/** Runs `run` unless the caller already sent `key` for this action and view (then the first answer). */
export async function once(caller: string, actionId: string | null | undefined, key: string | null | undefined, run: () => Promise<Json>, options: { view?: string | null; route?: string | null; fingerprint?: string; share?: string } = {}): Promise<Json> {
  const valid = keyOf(key);
  if (!valid) return run();
  const scoped = scopedOf(caller, actionId, valid, options.view, options.route);
  const [known, mine] = claim(scoped, sha256(options.share ?? caller), options.fingerprint);
  if (!mine) return replay(known!);
  try {
    const answer = await run();
    finish(scoped, mine, answer, undefined);
    return answer;
  } catch (error) {
    finish(scoped, mine, undefined, error ?? new Error("failed"));
    throw error;
  }
}

class Pending {
  claimed = false;
  mine: Entry | undefined;
  constructor(
    readonly scoped: string,
    readonly caller: string,
    readonly fingerprint: string | undefined,
  ) {}
}

/**
 * Unwinds the handler to the endpoint, which answers with the remembered run. NOT an Error, so an
 * error boundary on the way does not turn it into an answer of its own.
 */
export class IdempotencyReplay {
  /** @internal */
  readonly entry: object;
  constructor(entry: object) {
    this.entry = entry;
  }
}

const pendingStore = new AsyncLocalStorage<Pending>();

/**
 * Runs `run` (the sync handler) with the request's key PENDING: claimed only at `checkpoint`. A
 * keyed run is DETACHED from the caller: it settles its key on its real outcome whatever the
 * client does, so a retry joins it.
 */
export async function guarded(caller: string, actionId: string | null | undefined, key: string | null | undefined, run: () => Promise<Json>, options: { view?: string | null; route?: string | null; fingerprint?: string; share?: string } = {}): Promise<Json> {
  const valid = keyOf(key);
  if (!valid) return run();
  const pending = new Pending(scopedOf(caller, actionId, valid, options.view, options.route), sha256(options.share ?? caller), options.fingerprint);
  let answer: Json;
  try {
    answer = await pendingStore.run(pending, run);
  } catch (error) {
    if (error instanceof IdempotencyReplay) return replay(error.entry as Entry);
    if (pending.mine) finish(pending.scoped, pending.mine, undefined, error ?? new Error("failed"));
    throw error;
  }
  if (pending.mine) finish(pending.scoped, pending.mine, answer, undefined);
  return answer;
}

/** What is asked right where an action is about to run (core/stepUp.ts). */
export const beforeRun: { check?: () => void } = {};

/**
 * The request passed its checks and its action is about to run: claim the pending key. Throws an
 * `IdempotencyReplay` when the key is known, the admission refusal when too many keyed runs are in
 * flight. A no-op without a pending key, or once claimed.
 */
export function checkpoint(): void {
  // a held action (step-up) never claims its key
  beforeRun.check?.();
  const pending = pendingStore.getStore();
  if (!pending || pending.claimed) return;
  pending.claimed = true;
  const [known, mine] = claim(pending.scoped, pending.caller, pending.fingerprint);
  if (!mine) throw new IdempotencyReplay(known!);
  pending.mine = mine;
}

/** How many keyed runs are in flight (tests). */
export function inFlightCount(): number {
  return inFlight.size;
}

/** Forgets every key (tests). */
export function clearIdempotencyKeys(): void {
  inFlight.clear();
  finished.clear();
  inFlightByCaller.clear();
  finishedByCaller.clear();
}
