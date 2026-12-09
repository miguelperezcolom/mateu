// The server half of the offline send queue — the TypeScript mirror of Python's
// test_offline_queue.py (IdempotencyKeys): a keyed request runs once per caller, view, action and
// key; a repeat replays the first answer, a refused request never claims its key.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import * as keys from "../src/core/idempotency.js";
import { action, actionOptions, button, eyesOnly, MateuHttp, Message, ui, type CallerIdentity } from "../src/index.js";

let RUNS = 0;

@ui("/orders")
class Orders {
  amount = 0;

  @button()
  @actionOptions({ offline: "queue" })
  place(): Message {
    RUNS++;
    return new Message(`placed ${RUNS}`);
  }

  @action()
  @eyesOnly({ roles: ["admin"] })
  purge(): Message {
    RUNS++;
    return new Message("purged");
  }

  @action()
  async slow(): Promise<Message> {
    RUNS++;
    await new Promise((r) => setTimeout(r, 40));
    return new Message(`slow ${RUNS}`);
  }
}

const quiet = { error: () => {}, warn: () => {} };
const mateu = new MateuHttp([Orders], { logger: quiet });
type J = Record<string, unknown>;

async function send(actionId: string, key?: string, options: { principal?: CallerIdentity | null; state?: J; serverSideType?: string; route?: string } = {}): Promise<J> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (key) headers["Idempotency-Key"] = key;
  const out = await mateu.handle({
    method: "POST",
    path: `/mateu/v3/sync${options.route ?? "/orders"}`,
    headers,
    body: JSON.stringify({ route: options.route ?? "/orders", actionId, serverSideType: options.serverSideType ?? "Orders", componentState: options.state ?? {} }),
    principal: options.principal ?? null,
  });
  return { status: out.status, ...(JSON.parse(String(out.body)) as J) };
}
const text = (inc: J) => ((inc["messages"] as J[]) ?? []).map((m) => m["text"]).join("|");

beforeEach(() => {
  RUNS = 0;
  keys.clearIdempotencyKeys();
});
const saved = { ...keys.limits };
afterEach(() => Object.assign(keys.limits, saved));

describe("idempotency keys", () => {
  test("the offline policy travels on the action dto", async () => {
    const out = await send("");
    expect(JSON.stringify(out)).toContain('"offline":"queue"');
  });

  test("a key runs once per caller, action and key; a repeat replays the first answer", async () => {
    const first = await send("place", "key-00000001");
    const again = await send("place", "key-00000001");
    expect(text(first)).toBe("placed 1");
    expect(text(again)).toBe("placed 1");
    expect(RUNS).toBe(1);
    expect(text(await send("place", "key-00000002"))).toBe("placed 2");
    expect(text(await send("place"))).toBe("placed 3"); // no key, no memory
    expect(text(await send("place", "short"))).toBe("placed 4"); // not a key
  });

  test("the key is scoped to the caller and to the view", async () => {
    await send("place", "key-00000001", { principal: { name: "ana" } });
    expect(text(await send("place", "key-00000001", { principal: { name: "bob" } }))).toBe("placed 2");
    expect(text(await send("place", "key-00000001", { principal: { name: "ana", roles: ["x"] } }))).toBe("placed 3");
    expect(text(await send("place", "key-00000001", { principal: { name: "ana" }, route: "/orders/" }))).toBe("placed 1");
    expect(RUNS).toBe(3);
  });

  test("a repeat while the first run is in flight waits for it", async () => {
    const [a, b] = await Promise.all([send("slow", "key-00000009"), send("slow", "key-00000009")]);
    expect(text(a)).toBe("slow 1");
    expect(text(b)).toBe("slow 1");
    expect(RUNS).toBe(1);
    expect(keys.inFlightCount()).toBe(0);
  });

  test("a repeat waits for a stuck run only a bounded time", async () => {
    keys.limits.joinTimeoutSeconds = 0.01;
    const [, b] = await Promise.all([send("slow", "key-0000000a"), send("slow", "key-0000000a")]);
    expect(b["messages"]).toMatchObject([{ variant: "error", title: keys.BUSY_TITLE, text: keys.BUSY_MESSAGE }]);
  });

  test("a full in-flight table refuses a new key; a run in flight is never evicted", async () => {
    keys.limits.maxEntries = 1;
    const running = send("slow", "key-0000000b");
    const refused = await send("slow", "key-0000000c");
    expect(refused["messages"]).toMatchObject([{ title: keys.BUSY_TITLE }]);
    expect(text(await running)).toBe("slow 1");
    expect(text(await send("slow", "key-0000000b"))).toBe("slow 1");
  });

  test("a request refused before its checkpoint never claims the key", async () => {
    const refused = await send("purge", "key-0000000d");
    expect(refused["status"]).toBe(403);
    expect(keys.inFlightCount()).toBe(0);
    const admin = await send("purge", "key-0000000d", { principal: { name: "root", roles: ["admin"] } });
    expect(text(admin)).toBe("purged");
    expect(RUNS).toBe(1);
  });

  test("a revoked permission is refused, not served from memory", async () => {
    const admin = { name: "root", roles: ["admin"] };
    await send("purge", "key-0000000e", { principal: admin });
    const revoked = await send("purge", "key-0000000e", { principal: { name: "root" } });
    expect(revoked["status"]).toBe(403);
  });

  test("a key resent with another request is refused and the first is kept", async () => {
    await send("place", "key-0000000f", { state: { amount: 1 } });
    const other = await send("place", "key-0000000f", { state: { amount: 2 } });
    expect(other["messages"]).toMatchObject([{ variant: "error", title: keys.REUSED_TITLE, text: keys.REUSED_MESSAGE }]);
    expect(text(await send("place", "key-0000000f", { state: { amount: 1 } }))).toBe("placed 1");
  });

  test("each caller has its own share; a full finished share evicts the caller's own oldest answer", async () => {
    keys.limits.maxEntriesPerCaller = 1;
    await send("place", "key-00000101", { principal: { name: "ana" } });
    await send("place", "key-00000201", { principal: { name: "bob" } });
    await send("place", "key-00000102", { principal: { name: "ana" } }); // evicts ana's first
    expect(text(await send("place", "key-00000201", { principal: { name: "bob" } }))).toBe("placed 2");
    expect(text(await send("place", "key-00000101", { principal: { name: "ana" } }))).toBe("placed 4");
  });

  test("the caller scope is complete and canonical", () => {
    expect(keys.callerOf({ name: "a", roles: ["b", "a", "a"] })).toBe(keys.callerOf({ name: "a", roles: ["a", "b"] }));
    expect(keys.callerOf({ name: "a", roles: ["a"] })).not.toBe(keys.callerOf({ name: "a", scopes: ["a"] }));
    expect(keys.viewOf(" X ", "/a/b/")).toBe("type=X\u0001route=a/b");
    expect(keys.shareOf("c", null, "10.0.0.1")).toBe("c\u0004address=10.0.0.1");
    expect(keys.shareOf("c", { name: "ana" }, "10.0.0.1")).toBe("c");
  });

  test("once: an error answer or a throw is forgotten", async () => {
    let n = 0;
    const failing = async () => {
      n++;
      throw new Error("x");
    };
    await expect(keys.once("c", "a", "key-00000301", failing)).rejects.toThrow("x");
    await expect(keys.once("c", "a", "key-00000301", failing)).rejects.toThrow("x");
    expect(n).toBe(2);
    const refusal = async () => ({ messages: [{ variant: "error", text: "no" }] });
    await keys.once("c", "a", "key-00000302", refusal);
    await keys.once("c", "a", "key-00000302", async () => ({ messages: [], n: ++n }));
    expect(n).toBe(3);
  });
});
