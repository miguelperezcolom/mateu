// Long-running tasks that report their PROGRESS (Java's `LongTask` / `ProgressReporter`, Python's
// mateu_ui.uidl.progress). An action returns `LongTask.create(...).run(work)`: over the SSE endpoint
// each update streams as a `Progress` command carrying the WHOLE current state of the task, and each
// renderer presents it its own way (a modal progress for a blocking task, the task center for a
// background one). Over the sync endpoint the task runs to the end and answers its last state
// (EXPERIMENTAL).
import { randomUUID } from "node:crypto";
import { stripUndefined, type Json } from "../dtos/build.js";
import type { MessageAction, UICommand } from "./messages.js";

/** The status line a task starts with until its first step. */
export const STARTING_TEXT = "Starting...";

function clamp(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return n === Infinity ? 1 : 0;
  return Math.max(0, Math.min(1, n));
}

/** The whole current state of one task — the data of a `Progress` command (`ProgressDto`). */
export interface ProgressState {
  taskId: string;
  title?: string;
  text?: string;
  /** 0..1; absent = indeterminate. */
  fraction?: number;
  done?: number;
  total?: number;
  /** running | done | failed | cancelled */
  state: string;
  blocking: boolean;
  backgroundable: boolean;
  cancellable: boolean;
  retryable: boolean;
  startedAt?: number;
  closeAfterSeconds?: number;
  error?: string;
  resultActions: Json[];
  /** The server's estimate of the seconds left (EXPERIMENTAL). */
  etaSeconds?: number;
}

/** One update of a task: the increment carrying its `Progress` command. What `step` returns. */
export class ProgressUpdate {
  constructor(readonly state: ProgressState) {}

  toIncrement(): Json {
    return { commands: [progressCommand(this.state)], messages: [], fragments: [] };
  }
}

export function progressCommand(state: ProgressState): Json {
  return { type: "Progress", data: stripUndefined({ ...state }) };
}

/**
 * Reports the progress of the task `LongTask.run` runs. Each `step` RETURNS the update to stream —
 * the item the work must yield, not a side effect:
 *
 *     .run(function* (p) { for (let i = 1; i <= n; i++) yield p.step(`Row ${i}`, { done: i, total: n }); })
 */
export class ProgressReporter {
  constructor(
    private state: ProgressState,
    private readonly progressBar: boolean,
  ) {}

  /** The task's current state (what the last update said). */
  get current(): ProgressState {
    return this.state;
  }

  /** @internal */
  set current(state: ProgressState) {
    this.state = state;
  }

  /**
   * Updates the status text — and the title, the progress (0..1, ignored unless the task has a
   * bar; a number in `title`'s place is the progress, like Java's `step(text, double)`) or a count
   * of the work (`done` of `total`, which makes the task determinate whether it has a bar or not).
   */
  step(text: string, title?: string | number | { title?: string; progress?: number; done?: number; total?: number }, progress?: number): ProgressUpdate {
    let options: { title?: string; progress?: number; done?: number; total?: number } = {};
    if (typeof title === "number") options = { progress: title };
    else if (typeof title === "string") options = { title, progress };
    else if (title) options = title;
    else if (progress !== undefined) options = { progress };
    const next: ProgressState = { ...this.state, text };
    if (options.title !== undefined) next.title = options.title;
    if (options.progress !== undefined && this.progressBar) next.fraction = clamp(options.progress);
    if (options.total !== undefined && options.total > 0) {
      next.done = Math.trunc(options.done ?? 0);
      next.total = Math.trunc(options.total);
      next.fraction = clamp((options.done ?? 0) / options.total);
    }
    this.state = next;
    return new ProgressUpdate(next);
  }
}

/** What a task's work is: a (sync or async) generator of its updates and of other action results. */
export type LongTaskWork = (progress: ProgressReporter) => Iterable<unknown> | AsyncIterable<unknown> | void;

/** What `LongTask.run` returns: the task and its work, run by the framework. */
export class LongTaskRun {
  constructor(
    readonly task: LongTask,
    readonly work: LongTaskWork,
  ) {}

  /** A fresh run: the reporter (holding the start state) and the work's iterator. */
  start(): [ProgressReporter, AsyncIterator<unknown> | Iterator<unknown>] {
    const t = this.task;
    const initial: ProgressState = stripUndefined({
      taskId: randomUUID(),
      title: t.titleText ?? "",
      text: t.startingTextValue ?? "",
      fraction: t.progressBar ? 0 : undefined,
      state: "running",
      blocking: t.blocking,
      backgroundable: t.blocking && t.isBackgroundable,
      cancellable: t.isCancellable,
      retryable: t.isRetryable,
      startedAt: Date.now(),
      resultActions: [],
    }) as ProgressState;
    const reporter = new ProgressReporter(initial, t.progressBar);
    const produced = this.work(reporter);
    const empty: Iterable<unknown> = [];
    const source = (produced ?? empty) as Iterable<unknown> | AsyncIterable<unknown>;
    const it = Symbol.asyncIterator in source ? (source as AsyncIterable<unknown>)[Symbol.asyncIterator]() : (source as Iterable<unknown>)[Symbol.iterator]();
    return [reporter, it];
  }

  /** The increment ending the run well: the task done, the done commands, an inbox message. */
  end(last: ProgressState): Json {
    const t = this.task;
    const done: ProgressState = stripUndefined({
      ...last,
      state: "done",
      title: t.doneTitle !== undefined ? t.doneTitle : last.title,
      text: t.doneText !== undefined ? t.doneText : last.text,
      fraction: t.progressBar || last.fraction !== undefined ? 1 : undefined,
      done: last.total !== undefined ? last.total : last.done,
      closeAfterSeconds: t.closeAfterSeconds > 0 ? t.closeAfterSeconds : undefined,
      resultActions: t.resultActions.map((a) => a.toWire()),
    }) as ProgressState;
    const commands: Json[] = [progressCommand(done)];
    for (const c of t.commands) commands.push(stripUndefined({ type: c.type, data: c.data }));
    const messages: Json[] = [];
    if (t.notifies) {
      messages.push({
        variant: "success",
        position: "middle",
        title: done.title ?? "",
        text: done.text ?? "",
        duration: 5000,
        persistence: "inbox",
        actions: [...done.resultActions],
        key: `task-${done.taskId}`,
      });
    }
    return { commands, messages, fragments: [] };
  }
}

/**
 * Fluent builder for a long-running operation that reports its PROGRESS (EXPERIMENTAL):
 *
 *     @button() async importAll() {
 *       return LongTask.create("Importing").background().cancellable()
 *         .done("Imported", "3 rows")
 *         .run(function* (p) { for (let i = 1; i <= 3; i++) yield p.step(`Row ${i}`, { done: i, total: 3 }); });
 *     }
 *
 * The work receives a `ProgressReporter` and returns a (sync or async) generator of its updates.
 * Cancelling (the user's Cancel, or nobody watching after the reattach grace period) stops it
 * between two updates: the generator is closed, `onCancel` runs.
 */
export class LongTask {
  doneTitle?: string;
  doneText?: string;
  progressBar = false;
  closeAfterSeconds = 0;
  startingTextValue: string | undefined = STARTING_TEXT;
  readonly commands: UICommand[] = [];
  blocking = true;
  isBackgroundable = false;
  isCancellable = false;
  isRetryable = false;
  notifies = false;
  cancelHook?: () => void;
  readonly resultActions: MessageAction[] = [];

  constructor(readonly titleText?: string) {}

  /** A task titled `title`. */
  static create(title: string): LongTask {
    return new LongTask(title);
  }
  /** The title and text the task shows once done. */
  done(doneTitle?: string, doneText?: string): this {
    this.doneTitle = doneTitle;
    this.doneText = doneText;
    return this;
  }
  /** A determinate task: `step(text, fraction)` advances it (it starts at 0). */
  withProgressBar(): this {
    this.progressBar = true;
    return this;
  }
  /** A finished blocking surface closes on its own after `seconds`. */
  closeAfter(seconds: number): this {
    this.closeAfterSeconds = seconds;
    return this;
  }
  /** Commands run once the task is done (navigate to the results…). */
  withCommand(...commands: UICommand[]): this {
    this.commands.push(...commands);
    return this;
  }
  /** The status line until the first step (default "Starting..."). */
  startingText(text: string): this {
    this.startingTextValue = text;
    return this;
  }
  /** A BACKGROUND task: the user keeps working while it runs. */
  background(): this {
    this.blocking = false;
    return this;
  }
  /** A blocking task the user may move to the background. */
  backgroundable(): this {
    this.isBackgroundable = true;
    return this;
  }
  /** The user may cancel it. */
  cancellable(): this {
    this.isCancellable = true;
    return this;
  }
  /** Runs `hook` when the task is cancelled; implies `cancellable`. */
  onCancel(hook: () => void): this {
    this.isCancellable = true;
    this.cancelHook = hook;
    return this;
  }
  /** A failed run offers Retry (the renderer re-runs the same action). */
  retryable(): this {
    this.isRetryable = true;
    return this;
  }
  /** What the user can do with the result (a `MessageAction`: "Open report"). */
  resultAction(action: MessageAction): this {
    this.resultActions.push(action);
    return this;
  }
  /** Once done the task also posts an entry to the user's inbox (an `inbox` message). */
  notifyWhenDone(): this {
    this.notifies = true;
    return this;
  }
  /** The task with its work — return it from the action. */
  run(work: LongTaskWork): LongTaskRun {
    return new LongTaskRun(this, work);
  }
}

/** What an action answers to set the page's STATE from an object — typically `new State(this)` after changing the
 * view's fields — without drawing the page again (Java's `io.mateu.uidl.data.State`). Yielded by an action that is
 * an async generator, which the SSE endpoint streams as Java's `Flux`. */
export class State {
  constructor(readonly state: object) {}
}
