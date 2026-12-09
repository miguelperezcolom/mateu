// The running tasks of this process (Java's `ProgressTasks`, Python's mateu_ui.core.progress): what
// lets a user CANCEL one (`_progress-cancel`), REATTACH to one after a reload (`_progress-tasks` /
// `_progress-resume`) and what makes every task end with a terminal `Progress`.
//
// A `LongTaskRun` an action returns is turned into an async generator of increments by `stream`:
// it registers its task (owner = the caller, hashed — the identity name and every grant), forwards
// each update (stamped with the server's ETA, `EtaEstimator`), and always ends the task — `done`,
// `failed` (the error boundary's text, never a raw exception) or `cancelled` (the user's Cancel,
// the grace period running out with nobody watching, or the consumer closing the generator;
// `onCancel` runs). A cancel stops the work BETWEEN two updates.
//
// Over the SSE endpoint the generator is made HOT (`HotTask`): one pump drives the work and fans
// its increments out to every subscriber — the stream that started it and any resume stream of the
// same caller. When the last subscriber goes away the task runs on for the reattach grace period
// (`configureProgress`, default 60 s, MATEU_PROGRESS_REATTACH_GRACE_SECONDS; 0 = cancel on close),
// then it is cancelled. A finished task keeps its terminal state (and the messages of its terminal
// increment) for the same period. Bounded (`MAX_TASKS`, oldest first) and in-process. Every lookup
// is owner-scoped: a foreign task answers exactly like an unknown one (EXPERIMENTAL).
import { createHash } from "node:crypto";
import type { Json } from "../dtos/build.js";
import { LongTaskRun, ProgressUpdate, progressCommand, type ProgressState } from "../uidl/progress.js";
import type { CallerIdentity } from "./request.js";

export const CANCEL_ACTION = "_progress-cancel";
/** Lists the caller's tasks among `taskIds` (running, or finished within the grace period). */
export const TASKS_ACTION = "_progress-tasks";
/** Re-subscribes to the caller's task `taskId` (served as a stream by the SSE endpoint). */
export const RESUME_ACTION = "_progress-resume";
export const MAX_TASKS = 10_000;
/** How many ids `_progress-tasks` looks at. */
export const MAX_LISTED_IDS = 50;
export const DEFAULT_GRACE_SECONDS = 60;
export const GRACE_ENV = "MATEU_PROGRESS_REATTACH_GRACE_SECONDS";
const PAGE_LEVEL_COMMANDS = new Set(["Progress", "NotificationsChanged"]);

// ── ETA (conformance/progress/eta.json) ──────────────────────────────────────────────────────

export const ETA_ALPHA = 0.3;
export const ETA_MIN_RATE_UPDATES = 2;
export const ETA_MIN_ELAPSED_MS = 2000;

/**
 * The ETA of a running task, estimated by the SERVER from the updates it streams (Java's / .NET's /
 * Python's EtaEstimator). Determinate only (fraction, else done/total): an exponentially smoothed
 * rate (alpha 0.3) of the segments that advance; an estimate only after 2 rate updates and 2 s
 * since the first sample, while 0 < p < 1; going backwards starts over.
 */
export class EtaEstimator {
  private first?: [number, number];
  private prev?: [number, number];
  private ema?: number;
  private updates = 0;

  observe(nowMs: number, fraction?: number | null, done?: number | null, total?: number | null, state: string | null = "running"): number | undefined {
    if (state !== null && state !== undefined && state !== "running") return undefined;
    let p: number;
    if (fraction !== undefined && fraction !== null) p = Number(fraction);
    else if (total !== undefined && total !== null && total > 0) p = Number(done ?? 0) / Number(total);
    else return undefined;
    if (!Number.isFinite(p)) return undefined;
    const t = Number(nowMs);
    const prev = this.prev;
    if (!prev || p < prev[1] || t < prev[0]) {
      this.first = [t, p];
      this.prev = [t, p];
      this.ema = undefined;
      this.updates = 0;
      return undefined;
    }
    if (p > prev[1] && t > prev[0]) {
      const rate = (p - prev[1]) / (t - prev[0]);
      this.ema = this.ema === undefined ? rate : ETA_ALPHA * rate + (1 - ETA_ALPHA) * this.ema;
      this.updates++;
      this.prev = [t, p];
    }
    const ema = this.ema;
    const first = this.first;
    if (this.updates < ETA_MIN_RATE_UPDATES || !first || t - first[0] < ETA_MIN_ELAPSED_MS || ema === undefined || !(ema > 0) || !(p > 0 && p < 1)) {
      return undefined;
    }
    // a hair under an exact second is that second (floating point noise must not add one)
    return Math.ceil((1 - p) / ema / 1000 - 1e-6);
  }

  observeProgress(nowMs: number, progress: ProgressState): number | undefined {
    return this.observe(nowMs, progress.fraction, progress.done, progress.total, progress.state);
  }
}

// ── configuration ────────────────────────────────────────────────────────────────────────────

function graceFromEnv(): number {
  const raw = process.env[GRACE_ENV];
  if (raw === undefined || !raw.trim()) return DEFAULT_GRACE_SECONDS;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, n) : DEFAULT_GRACE_SECONDS;
}

let graceSeconds = graceFromEnv();

/** The reattach grace period in seconds; undefined = the env var, else 60; 0 = cancel on close. */
export function configureProgress(options: { graceSeconds?: number } = {}): void {
  graceSeconds = options.graceSeconds === undefined ? graceFromEnv() : Math.max(0, Number(options.graceSeconds) || 0);
}

export function progressGraceSeconds(): number {
  return graceSeconds;
}

/** The server clock the ETA is computed on (ms); a test may replace it. */
let clock: () => number = () => performance.now();
export function clockMs(): number {
  return clock();
}
export function setProgressClock(replacement: (() => number) | undefined): void {
  clock = replacement ?? (() => performance.now());
}

// ── the task table ───────────────────────────────────────────────────────────────────────────

interface Entry {
  owner: string;
  cancelled: boolean;
  last: ProgressState;
  hot?: HotTask;
  terminal?: ProgressState;
  terminalMessages: Json[];
  expiresAt?: number;
}

const tasksTable = new Map<string, Entry>();

/** Forgets every task (tests). */
export function resetProgress(): void {
  for (const e of tasksTable.values()) e.hot?.dispose();
  tasksTable.clear();
}

/** Code-point order (Python's `sorted`), never the locale's: the hash must not depend on it. */
function byCodePoint(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The caller, hashed: the name and every grant (null = the anonymous caller). */
export function ownerOf(identity: CallerIdentity | null | undefined): string {
  const parts = identity
    ? [String(identity.name ?? "None"), ...(["roles", "groups", "scopes", "permissions"] as const).map((d) => [...(identity[d] ?? [])].sort(byCodePoint).join(","))]
    : ["None", "", "", "", ""];
  return createHash("sha256").update(parts.join("\u0001"), "utf8").digest("hex");
}

function purge(): void {
  const now = Date.now();
  for (const [k, e] of tasksTable) if (e.expiresAt !== undefined && e.expiresAt <= now) tasksTable.delete(k);
}

export function isRunning(taskId: string): boolean {
  purge();
  const e = tasksTable.get(taskId);
  return !!e && e.terminal === undefined;
}

function register(taskId: string, owner: string, last: ProgressState): Entry {
  purge();
  let e = tasksTable.get(taskId);
  if (!e) {
    e = { owner, cancelled: false, last, terminalMessages: [] };
    tasksTable.set(taskId, e);
    while (tasksTable.size > MAX_TASKS) tasksTable.delete(tasksTable.keys().next().value as string);
  } else e.last = last;
  return e;
}

function finish(taskId: string, terminal: ProgressState | undefined, messages: Json[]): void {
  const e = tasksTable.get(taskId);
  if (!e) return;
  if (graceSeconds > 0 && terminal) {
    e.terminal = terminal;
    e.terminalMessages = [...messages];
    e.expiresAt = Date.now() + graceSeconds * 1000;
  } else tasksTable.delete(taskId);
}

function ownEntry(taskId: string | undefined | null, identity: CallerIdentity | null | undefined): Entry | undefined {
  if (!taskId) return undefined;
  purge();
  const e = tasksTable.get(taskId);
  if (!e || e.owner !== ownerOf(identity)) return undefined;
  return e;
}

function inc(commands: Json[] = [], messages: Json[] = []): Json {
  return { commands, messages, fragments: [] };
}

function progressIncrement(state: ProgressState): Json {
  return inc([progressCommand(state)]);
}

function terminalOf(last: ProgressState, state: string, error?: string): ProgressState {
  const out: ProgressState = { ...last, state, backgroundable: false, cancellable: false, retryable: state === "failed" && last.retryable };
  if (error !== undefined) out.error = error;
  else delete out.error;
  delete out.etaSeconds;
  return out;
}

/** Cancels the caller's task; answers its cancelled state, else an empty increment. */
export function cancel(taskId: string | undefined | null, identity: CallerIdentity | null | undefined): Json {
  const e = ownEntry(taskId, identity);
  if (!e || e.terminal) return inc();
  e.cancelled = true;
  e.hot?.wake();
  return progressIncrement(terminalOf(e.last, "cancelled"));
}

/** `_progress-tasks`: one Progress per listed id that is a task of the caller (≤ 50 ids looked at). */
export function listTasks(taskIds: unknown, identity: CallerIdentity | null | undefined): Json {
  const ids = Array.isArray(taskIds) ? taskIds : taskIds === undefined || taskIds === null ? [] : [taskIds];
  const commands: Json[] = [];
  const seen = new Set<string>();
  for (const raw of ids.slice(0, MAX_LISTED_IDS)) {
    const taskId = String(raw);
    if (seen.has(taskId)) continue;
    seen.add(taskId);
    const e = ownEntry(taskId, identity);
    if (!e) continue;
    commands.push(progressCommand(e.terminal ?? e.last));
  }
  return inc(commands);
}

/** What of an increment still means something to a client without the screen that started it. */
export function pageLevel(increment: Json): Json {
  return inc(((increment["commands"] as Json[]) ?? []).filter((c) => PAGE_LEVEL_COMMANDS.has(c["type"] as string)), [...((increment["messages"] as Json[]) ?? [])]);
}

/** What a subscriber receives after the last increment. */
export const END = Symbol("mateu-progress-end");
export type Delivery = Json | typeof END;

/**
 * `_progress-resume`: subscribes `deliver` to the caller's task. Answers `[first, subscription]` —
 * the increment to send at once and the live subscription (undefined once the task finished).
 * `[undefined, undefined]` for an unknown or foreign task.
 */
export function resume(taskId: string | undefined | null, identity: CallerIdentity | null | undefined, deliver: (item: Delivery) => void): [Json | undefined, Subscription | undefined] {
  const e = ownEntry(taskId, identity);
  if (!e) return [undefined, undefined];
  if (!e.terminal && e.hot) {
    const subscription = e.hot.subscribe(deliver, true);
    if (subscription) return [progressIncrement(e.last), subscription];
  }
  if (!e.terminal) return [progressIncrement(e.last), undefined];
  return [inc([progressCommand(e.terminal)], e.terminalMessages), undefined];
}

/** `_progress-resume` over the sync endpoint: the task's current (or terminal) state. */
export function snapshot(taskId: string | undefined | null, identity: CallerIdentity | null | undefined): Json {
  const e = ownEntry(taskId, identity);
  if (!e) return inc();
  if (e.terminal) return inc([progressCommand(e.terminal)], e.terminalMessages);
  return progressIncrement(e.last);
}

function stamped(increment: Json, taskId: string, estimator: EtaEstimator, entry: Entry): Json {
  let changed = false;
  const commands = ((increment["commands"] as Json[]) ?? []).map((command) => {
    const data = command["data"] as ProgressState | undefined;
    if (!data || command["type"] !== "Progress" || data.taskId !== taskId) return command;
    const eta = estimator.observeProgress(clockMs(), data);
    let out = command;
    let state = data;
    if (eta !== data.etaSeconds) {
      state = { ...data };
      if (eta === undefined) delete state.etaSeconds;
      else state.etaSeconds = eta;
      out = { ...command, data: state };
      changed = true;
    }
    if (state.state === "running") entry.last = state;
    return out;
  });
  return changed ? { ...increment, commands } : increment;
}

function terminalIn(increment: Json, taskId: string): ProgressState | undefined {
  for (const c of (increment["commands"] as Json[]) ?? []) {
    const d = c["data"] as ProgressState | undefined;
    if (d && c["type"] === "Progress" && d.taskId === taskId && d.state !== "running") return d;
  }
  return undefined;
}

async function closeWork(work: Iterator<unknown> | AsyncIterator<unknown>, run: LongTaskRun): Promise<void> {
  try {
    await work.return?.();
  } catch {
    /* a work that fails to stop must not fail the stream */
  }
  run.task.cancelHook?.();
}

/**
 * The increments of `run`, its task registered while it runs and always closed. `mapItem` maps
 * what the work yields that is not an update; `describeError` is the error boundary (the toast for
 * an exception). The first increment is the task, running.
 */
export async function* stream(
  run: LongTaskRun,
  identity: CallerIdentity | null | undefined,
  mapItem: (item: unknown) => Promise<Json>,
  describeError: (error: unknown) => Json,
): AsyncGenerator<Json, void, undefined> {
  const [reporter, work] = run.start();
  const first = reporter.current;
  const taskId = first.taskId;
  const entry = register(taskId, ownerOf(identity), first);
  const estimator = new EtaEstimator();
  let finished = false;
  const ending: { terminal?: ProgressState; messages: Json[] } = { messages: [] };
  const emit = (increment: Json): Json => {
    const out = stamped(increment, taskId, estimator, entry);
    const terminal = terminalIn(out, taskId);
    if (terminal) {
      ending.terminal = terminal;
      ending.messages = [...((out["messages"] as Json[]) ?? [])];
    }
    return out;
  };
  try {
    yield emit(progressIncrement(first));
    for (;;) {
      if (entry.cancelled) break;
      let next: IteratorResult<unknown>;
      try {
        next = await work.next();
      } catch (error) {
        const message = describeError(error);
        finished = true;
        yield emit(inc([progressCommand(terminalOf(entry.last ?? reporter.current, "failed", message["text"] as string))], [message]));
        return;
      }
      if (next.done) break;
      if (entry.cancelled) break;
      const item = next.value;
      yield emit(item instanceof ProgressUpdate ? item.toIncrement() : await mapItem(item));
    }
    if (entry.cancelled) {
      finished = true;
      await closeWork(work, run);
      yield emit(progressIncrement(terminalOf(entry.last ?? reporter.current, "cancelled")));
      return;
    }
    finished = true;
    yield emit(run.end(reporter.current));
  } finally {
    if (!finished) {
      // the consumer went away (nobody streams it any more): the task is cancelled
      await closeWork(work, run);
      ending.terminal = terminalOf(entry.last ?? reporter.current, "cancelled");
      ending.messages = [];
    }
    finish(taskId, ending.terminal, ending.messages);
  }
}

/**
 * `increments`, then — once they are over and none carried an error message (a failed task carries
 * one too) — the answer of `continuation`. Closing this generator closes the task's stream.
 */
export async function* followedBy(increments: AsyncGenerator<Json>, continuation: () => Promise<Json>): AsyncGenerator<Json> {
  let failed = false;
  try {
    for await (const increment of increments) {
      if (((increment["messages"] as Json[]) ?? []).some((m) => m["variant"] === "error")) failed = true;
      yield increment;
    }
  } finally {
    await increments.return(undefined);
  }
  if (!failed) yield await continuation();
}

/** The sync endpoint's answer for a task: run it to the end and merge what it streamed, in order. */
export async function drain(increments: AsyncIterable<Json>): Promise<Json> {
  const commands: Json[] = [];
  const messages: Json[] = [];
  const fragments: Json[] = [];
  for await (const i of increments) {
    commands.push(...((i["commands"] as Json[]) ?? []));
    messages.push(...((i["messages"] as Json[]) ?? []));
    fragments.push(...((i["fragments"] as Json[]) ?? []));
  }
  return { commands, messages, fragments };
}

/** The task an increment reports progress for (its first Progress command). */
export function taskIdOf(increment: Json | undefined): string | undefined {
  for (const c of (increment?.["commands"] as Json[]) ?? []) {
    const d = c["data"] as ProgressState | undefined;
    if (d && c["type"] === "Progress" && d.taskId) return d.taskId;
  }
  return undefined;
}

// ── hot runs (the SSE endpoint): one work, many subscribers, a grace period ───────────────────

export interface Subscription {
  deliver: (item: Delivery) => void;
  reduce: boolean;
}

/**
 * A task stream run ONCE by its own pump and fanned out to its subscribers. `increments` is the rest
 * of `stream` (its first increment already answered); the optional `transform` post-processes each
 * full increment once. Create it with `hot`, subscribe the starting stream, then `start`.
 */
export class HotTask {
  private readonly subscribers: Subscription[] = [];
  private endedFlag = false;
  private timer?: NodeJS.Timeout;

  constructor(
    readonly taskId: string,
    private readonly increments: AsyncGenerator<Json>,
    private readonly transform?: (increment: Json) => Json,
  ) {}

  get ended(): boolean {
    return this.endedFlag;
  }

  start(): void {
    void this.pump();
  }

  /** A cancel arrived: the work checks between two updates. */
  wake(): void {
    // nothing to wake: the pump checks `cancelled` between two updates of the work
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Adds a subscriber (undefined once the task ended); a pending grace cancel is called off. */
  subscribe(deliver: (item: Delivery) => void, reduce = false): Subscription | undefined {
    if (this.endedFlag) return undefined;
    const s: Subscription = { deliver, reduce };
    this.subscribers.push(s);
    this.dispose();
    return s;
  }

  /** Removes a subscriber; the last one leaving a running task starts the grace period. */
  unsubscribe(subscription: Subscription | undefined): void {
    if (!subscription) return;
    const i = this.subscribers.indexOf(subscription);
    if (i >= 0) this.subscribers.splice(i, 1);
    if (this.subscribers.length || this.endedFlag) return;
    if (graceSeconds > 0) {
      this.timer = setTimeout(() => this.expire(), graceSeconds * 1000);
      this.timer.unref?.();
      return;
    }
    this.expire();
  }

  private expire(): void {
    this.timer = undefined;
    if (this.subscribers.length || this.endedFlag) return;
    const e = tasksTable.get(this.taskId);
    // nobody came back for it: cancelled as if its stream had just closed
    if (e && !e.terminal) e.cancelled = true;
  }

  private broadcast(item: Delivery): void {
    const subscribers = [...this.subscribers];
    if (item === END) {
      this.endedFlag = true;
      this.dispose();
    }
    let reduced: Json | undefined;
    for (const s of subscribers) {
      let payload: Delivery = item;
      if (item !== END && s.reduce) payload = reduced ??= pageLevel(item);
      try {
        s.deliver(payload);
      } catch {
        /* one broken subscriber must not stop the task */
      }
    }
  }

  private async pump(): Promise<void> {
    try {
      for await (const increment of this.increments) {
        this.broadcast(this.transform ? this.transform(increment) : increment);
        // a work that never awaits must still let the event loop breathe (a cancel, the writes)
        await new Promise<void>((r) => setImmediate(r));
      }
    } catch {
      /* the stream already ended its task (error boundary) */
    } finally {
      this.broadcast(END);
    }
  }
}

/** Makes the task stream hot and registers it so a resume of the same caller can subscribe. */
export function hot(taskId: string, increments: AsyncGenerator<Json>, transform?: (increment: Json) => Json): HotTask {
  const task = new HotTask(taskId, increments, transform);
  const e = tasksTable.get(taskId);
  if (e) e.hot = task;
  return task;
}

export function hotTaskOf(taskId: string): HotTask | undefined {
  return tasksTable.get(taskId)?.hot;
}

/** An async queue a subscription delivers into and an SSE body reads from. */
export class DeliveryQueue<T> {
  private readonly items: T[] = [];
  private waiting?: (item: T | undefined) => void;

  push = (item: T): void => {
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = undefined;
      w(item);
    } else this.items.push(item);
  };

  /** The next item, or undefined after `timeoutMs`. */
  next(timeoutMs?: number): Promise<T | undefined> {
    if (this.items.length) return Promise.resolve(this.items.shift());
    return new Promise((resolve) => {
      let timer: NodeJS.Timeout | undefined;
      this.waiting = (item) => {
        if (timer) clearTimeout(timer);
        resolve(item);
      };
      if (timeoutMs !== undefined) {
        timer = setTimeout(() => {
          this.waiting = undefined;
          resolve(undefined);
        }, timeoutMs);
      }
    });
  }
}

export { LongTaskRun };
