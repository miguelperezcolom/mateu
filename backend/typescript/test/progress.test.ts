// Progress reporting — the TypeScript mirror of Python's test_progress_reporting.py /
// test_progress_reattach.py and Java's ProgressReportingSyncTest: a LongTask streams `Progress`
// commands carrying the whole state of its task, cancellable by its own caller only, always ending
// done, failed or cancelled; over SSE it runs HOT and outlives its stream for the grace period.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest, type CallerIdentity, type RequestContext } from "../src/core/request.js";
import * as progress from "../src/core/progress.js";
import { button, LongTask, MateuHttp, MessageAction, UICommand, ui, UserFacingException } from "../src/index.js";

const CANCELLED: boolean[] = [];

@ui("/progress-reporting")
class Jobs {
  @button()
  importAll() {
    return LongTask.create("Importing")
      .withProgressBar()
      .done("Imported", "3 rows")
      .closeAfter(2)
      .withCommand(UICommand.navigateTo("/results"))
      .run(function* (p) {
        for (let i = 1; i <= 3; i++) yield i === 2 ? p.step("Row 2", { done: 2, total: 3 }) : p.step(`Row ${i}`);
      });
  }

  @button()
  background() {
    return LongTask.create("Syncing")
      .background()
      .cancellable()
      .retryable()
      .resultAction(MessageAction.open("Open report", "/reports/1"))
      .notifyWhenDone()
      .run(function* (p) {
        yield p.step("Row 1");
      });
  }

  @button()
  endless() {
    return LongTask.create("Endless")
      .onCancel(() => CANCELLED.push(true))
      .run(function* (p) {
        for (let i = 1; ; i++) yield p.step(`tick ${i}`, { done: i, total: 1000 });
      });
  }

  @button()
  slow() {
    return LongTask.create("Slow")
      .onCancel(() => CANCELLED.push(true))
      .run(async function* (p) {
        for (let i = 1; ; i++) {
          await new Promise((r) => setTimeout(r, 5));
          yield p.step(`tick ${i}`);
        }
      });
  }

  @button()
  broken() {
    return LongTask.create("Broken")
      .retryable()
      .run(function* (p) {
        yield p.step("Row 1");
        throw new UserFacingException("Row 2 is invalid");
      });
  }

  @button()
  crashing() {
    return LongTask.create("Crashing").run(function* (p) {
      yield p.step("Row 1");
      throw new Error("postgres://db.internal/prod password=hunter2");
    });
  }
}

const quiet = { error: () => {}, warn: () => {} };
const handler = createSyncHandler(new MateuRegistry([Jobs]), { logger: quiet });
type J = Record<string, unknown>;

function rq(actionId: string, parameters: J = {}) {
  return { route: "/progress-reporting", serverSideType: typeName(Jobs), actionId, componentState: {}, parameters };
}

function ctx(identity: CallerIdentity | null = null, streams?: AsyncGenerator<J>[]): RequestContext {
  return { identity, pendingStreams: streams };
}

function progressOf(increments: J[]): J[] {
  return increments.flatMap((i) => ((i["commands"] as J[]) ?? []).filter((c) => c["type"] === "Progress").map((c) => c["data"] as J));
}

/** The first increment and the generator of the rest, as the SSE endpoint gets them. */
async function streamed(actionId: string, identity: CallerIdentity | null = null): Promise<[J, AsyncGenerator<J>]> {
  const streams: AsyncGenerator<J>[] = [];
  const first = await withRequest(ctx(identity, streams), () => handler.handle(rq(actionId)));
  expect(streams.length).toBe(1);
  return [first, streams[0]!];
}

async function rest(gen: AsyncGenerator<J>): Promise<J[]> {
  const out: J[] = [];
  for await (const i of gen) out.push(i);
  return out;
}

beforeEach(() => {
  progress.resetProgress();
  progress.configureProgress({ graceSeconds: 60 });
  CANCELLED.length = 0;
});
afterEach(() => {
  progress.resetProgress();
  progress.configureProgress();
});

describe("a LongTask", () => {
  test("streams the whole state of its task and no dialog", async () => {
    const [first, gen] = await streamed("importAll");
    const increments = [first, ...(await rest(gen))];
    expect(increments.every((i) => ((i["fragments"] as J[]) ?? []).length === 0)).toBe(true);
    const steps = progressOf(increments);
    expect(steps.length).toBe(5);
    expect(new Set(steps.map((s) => s["taskId"])).size).toBe(1);
    const start = steps[0]!;
    expect(start).toMatchObject({ state: "running", title: "Importing", text: "Starting...", fraction: 0, blocking: true, cancellable: false });
    expect(start["startedAt"]).toBeTypeOf("number");
    const counted = steps[2]!;
    expect(counted).toMatchObject({ text: "Row 2", done: 2, total: 3 });
    expect(counted["fraction"]).toBeCloseTo(2 / 3);
    expect(steps[3]).toMatchObject({ title: "Importing", total: 3 });
    const done = steps[4]!;
    expect(done).toMatchObject({ state: "done", title: "Imported", text: "3 rows", fraction: 1, closeAfterSeconds: 2 });
    const last = increments[increments.length - 1]!;
    expect((last["commands"] as J[]).map((c) => c["type"])).toContain("NavigateTo");
    expect(progress.isRunning(done["taskId"] as string)).toBe(false);
  });

  test("a background task says so and posts its result to the inbox", async () => {
    const [first, gen] = await streamed("background");
    const increments = [first, ...(await rest(gen))];
    const steps = progressOf(increments);
    expect(steps[0]).toMatchObject({ blocking: false, backgroundable: false, cancellable: true, retryable: true });
    expect(steps[0]!["fraction"]).toBeUndefined();
    const done = steps[steps.length - 1]!;
    expect(done["resultActions"]).toEqual([{ label: "Open report", route: "/reports/1" }]);
    const messages = increments[increments.length - 1]!["messages"] as J[];
    expect(messages.length).toBe(1);
    expect(messages[0]).toMatchObject({ persistence: "inbox", key: `task-${done["taskId"]}` });
    expect((messages[0]!["actions"] as J[]).length).toBe(1);
  });

  test("the sync endpoint runs the task to the end", async () => {
    const inc = await withRequest(ctx(), () => handler.handle(rq("importAll")));
    const steps = progressOf([inc]);
    expect(steps[0]!["state"]).toBe("running");
    expect(steps[steps.length - 1]!["state"]).toBe("done");
  });

  test("the caller cancels its task and the work is disposed", async () => {
    const me = { name: "ana", roles: ["user"] };
    const [first, gen] = await streamed("endless", me);
    const taskId = progressOf([first])[0]!["taskId"] as string;
    await gen.next();
    expect(progress.isRunning(taskId)).toBe(true);
    const answer = await withRequest(ctx(me), () => handler.handle(rq("_progress-cancel", { taskId })));
    expect(progressOf([answer]).map((p) => p["state"])).toEqual(["cancelled"]);
    const remaining = await rest(gen);
    const last = progressOf(remaining).pop()!;
    expect(last).toMatchObject({ state: "cancelled", cancellable: false });
    expect(CANCELLED).toEqual([true]);
    expect(progress.isRunning(taskId)).toBe(false);
  });

  test("another caller cannot cancel it — nor an anonymous one, nor the same name with other grants", async () => {
    const me = { name: "ana", roles: ["user"] };
    const [first, gen] = await streamed("endless", me);
    const taskId = progressOf([first])[0]!["taskId"] as string;
    try {
      for (const other of [{ name: "ana", roles: ["admin"] }, null, { name: "ana", roles: ["user", "admin"] }]) {
        const answer = await withRequest(ctx(other), () => handler.handle(rq("_progress-cancel", { taskId })));
        expect(answer["commands"]).toEqual([]);
      }
      expect(progress.isRunning(taskId)).toBe(true);
      const unknown = await withRequest(ctx(me), () => handler.handle(rq("_progress-cancel", { taskId: "nope" })));
      expect(unknown["commands"]).toEqual([]);
    } finally {
      await gen.return(undefined);
    }
  });

  test("a task that fails ends failed with the message the user sees", async () => {
    const [first, gen] = await streamed("broken");
    const increments = [first, ...(await rest(gen))];
    const last = progressOf(increments).pop()!;
    expect(last).toMatchObject({ state: "failed", error: "Row 2 is invalid", retryable: true });
    expect(increments.some((i) => ((i["messages"] as J[]) ?? []).some((m) => m["text"] === "Row 2 is invalid"))).toBe(true);
    expect(progress.isRunning(last["taskId"] as string)).toBe(false);
  });

  test("a task that crashes never streams the raw exception", async () => {
    const [first, gen] = await streamed("crashing");
    const increments = [first, ...(await rest(gen))];
    const last = progressOf(increments).pop()!;
    expect(last["state"]).toBe("failed");
    expect(String(last["error"])).not.toContain("hunter2");
    expect(JSON.stringify(increments)).not.toContain("hunter2");
  });

  test("closing the stream cancels the work", async () => {
    const [first, gen] = await streamed("endless");
    const taskId = progressOf([first])[0]!["taskId"] as string;
    await gen.next();
    await gen.return(undefined);
    expect(CANCELLED).toEqual([true]);
    expect(progress.isRunning(taskId)).toBe(false);
  });

  test("steps without a bar stay indeterminate; a count makes them determinate", () => {
    const [reporter] = LongTask.create("Import").run(() => []).start();
    expect(reporter.step("one", 0.5).state.fraction).toBeUndefined();
    expect(reporter.step("two", "Importing").state.title).toBe("Importing");
    const counted = reporter.step("three", { done: 12, total: 300 }).state;
    expect(counted.fraction).toBe(0.04);
    expect(counted.done).toBe(12);
  });
});

describe("reattaching (the grace period)", () => {
  test("_progress-tasks lists the caller's tasks only and looks at fifty ids at most", async () => {
    const me = { name: "ana" };
    const [first, gen] = await streamed("endless", me);
    const taskId = progressOf([first])[0]!["taskId"] as string;
    try {
      const mine = await withRequest(ctx(me), () => handler.handle(rq("_progress-tasks", { taskIds: [taskId, taskId, "nope"] })));
      expect(progressOf([mine]).map((p) => p["taskId"])).toEqual([taskId]);
      const foreign = await withRequest(ctx({ name: "bob" }), () => handler.handle(rq("_progress-tasks", { taskIds: [taskId] })));
      expect(foreign["commands"]).toEqual([]);
      const tooMany = await withRequest(ctx(me), () => handler.handle(rq("_progress-tasks", { taskIds: [...Array(50).fill("x"), taskId] })));
      expect(tooMany["commands"]).toEqual([]);
    } finally {
      await gen.return(undefined);
    }
  });

  test("a finished task is still told for the grace period", async () => {
    const [first, gen] = await streamed("importAll");
    await rest(gen);
    const taskId = progressOf([first])[0]!["taskId"] as string;
    const snap = await withRequest(ctx(), () => handler.handle(rq("_progress-resume", { taskId })));
    expect(progressOf([snap])[0]!["state"]).toBe("done");
  });

  test("with grace 0 a finished task is forgotten at once", async () => {
    progress.configureProgress({ graceSeconds: 0 });
    const [first, gen] = await streamed("importAll");
    await rest(gen);
    const taskId = progressOf([first])[0]!["taskId"] as string;
    const snap = await withRequest(ctx(), () => handler.handle(rq("_progress-resume", { taskId })));
    expect(snap["commands"]).toEqual([]);
  });

  test("a hot task outlives its last subscriber and a resume picks it up; nobody coming back cancels it", async () => {
    progress.configureProgress({ graceSeconds: 0.05 });
    const [first, gen] = await streamed("slow");
    const taskId = progress.taskIdOf(first)!;
    const task = progress.hot(taskId, gen);
    const seen: progress.Delivery[] = [];
    const sub = task.subscribe((i) => seen.push(i));
    task.start();
    await new Promise((r) => setTimeout(r, 30));
    task.unsubscribe(sub);
    expect(progress.isRunning(taskId)).toBe(true);
    const resumed: progress.Delivery[] = [];
    const [again, subscription] = progress.resume(taskId, null, (i) => resumed.push(i));
    expect(progressOf([again!])[0]!["taskId"]).toBe(taskId);
    expect(subscription).toBeDefined();
    await new Promise((r) => setTimeout(r, 120));
    expect(progress.isRunning(taskId)).toBe(true);
    expect(resumed.length).toBeGreaterThan(0);
    // a resumed stream carries only the page-level parts
    expect((resumed[0] as J)["fragments"]).toEqual([]);
    task.unsubscribe(subscription);
    await new Promise((r) => setTimeout(r, 200));
    expect(progress.isRunning(taskId)).toBe(false);
    expect(CANCELLED).toEqual([true]);
  });
});

describe("the ETA", () => {
  const corpus = JSON.parse(readFileSync(new URL("../../../conformance/progress/eta.json", import.meta.url), "utf8")) as {
    cases: { name: string; samples: { t: number; fraction?: number; done?: number; total?: number; state?: string }[]; expected: (number | null)[] }[];
  };
  for (const c of corpus.cases) {
    test(`follows the conformance corpus: ${c.name}`, () => {
      const e = new progress.EtaEstimator();
      const got = c.samples.map((s) => e.observe(s.t, s.fraction, s.done, s.total, s.state ?? "running") ?? null);
      expect(got).toEqual(c.expected);
    });
  }

  test("the server stamps it on the progress it streams", async () => {
    let now = 0;
    progress.setProgressClock(() => now);
    try {
      const [first, gen] = await streamed("endless");
      const all = [first];
      for (let i = 0; i < 4; i++) {
        now += 1000;
        all.push((await gen.next()).value as J);
      }
      await gen.return(undefined);
      const etas = progressOf(all).map((p) => p["etaSeconds"]);
      expect(etas.slice(0, 3)).toEqual([undefined, undefined, undefined]);
      expect(etas[3]).toBeTypeOf("number");
    } finally {
      progress.setProgressClock(undefined);
    }
  });
});

describe("over the SSE endpoint", () => {
  const json = { "content-type": "application/json" };
  const body = (actionId: string, parameters: J = {}) => JSON.stringify({ ...rq(actionId, parameters) });

  async function events(stream: AsyncIterable<string>, max = 100): Promise<J[]> {
    const out: J[] = [];
    for await (const chunk of stream) {
      out.push(JSON.parse(chunk.replace(/^data: /, "")) as J);
      if (out.length >= max) break;
    }
    return out;
  }

  test("a LongTask streams one data event per increment", async () => {
    const out = await new MateuHttp([Jobs], { logger: quiet }).handle({ method: "POST", path: "/mateu/v3/sse/progress-reporting", headers: json, body: body("importAll") });
    expect(out.headers["Content-Type"]).toContain("text/event-stream");
    const all = await events(out.body as AsyncIterable<string>);
    expect(progressOf(all).map((p) => p["state"])).toEqual(["running", "running", "running", "running", "done"]);
    expect(all[0]!["wireVersion"]).toBe("3.0");
  });

  test("closing the response leaves the task running for the grace period, a resume streams it again", async () => {
    const mateu = new MateuHttp([Jobs], { logger: quiet });
    const out = await mateu.handle({ method: "POST", path: "/mateu/v3/sse/progress-reporting", headers: json, body: body("slow") });
    const it = (out.body as AsyncIterable<string>)[Symbol.asyncIterator]();
    const first = JSON.parse(((await it.next()).value as string).slice(6)) as J;
    const taskId = progress.taskIdOf(first)!;
    await it.next();
    await it.return!();
    expect(progress.isRunning(taskId)).toBe(true);
    const resumed = await mateu.handle({ method: "POST", path: "/mateu/v3/sse/progress-reporting", headers: json, body: body("_progress-resume", { taskId }) });
    const again = await events(resumed.body as AsyncIterable<string>, 3);
    expect(progressOf(again).every((p) => p["taskId"] === taskId)).toBe(true);
    await withRequest(ctx(), () => handler.handle(rq("_progress-cancel", { taskId })));
  });

  test("a resume of a foreign task is an empty stream", async () => {
    const mateu = new MateuHttp([Jobs], { logger: quiet });
    const resumed = await mateu.handle({ method: "POST", path: "/mateu/v3/sse/progress-reporting", headers: json, body: body("_progress-resume", { taskId: "nope" }) });
    expect(await events(resumed.body as AsyncIterable<string>)).toEqual([]);
  });
});
