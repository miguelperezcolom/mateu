// Live UI push (phase C): conformance/mcp/push.json — the push tools byte for byte, the error texts
// and the scripted scenario every backend runs — plus the registry's rules (the twin of Python's
// test_mcp_push.py and Java's McpPushCorpusTest).
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import * as push from "../src/core/agentPush.js";
import { AgentChannel, AgentSessions, Caller } from "../src/core/agentPush.js";
import { createSyncHandler } from "../src/core/handler.js";
import { handleJsonRpc, mcpTools, PUSH_TOOLS, TOOLS, type PushTools, type SyncFn } from "../src/core/mcp.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import type { SyncHandler } from "../src/core/sync.js";
import { app, ui, UserFacingException } from "../src/index.js";

type Json = Record<string, any>;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const CORPUS_FILE = resolve(REPO, "conformance/mcp/push.json");
const CORPUS: Json = existsSync(CORPUS_FILE) ? JSON.parse(readFileSync(CORPUS_FILE, "utf8")) : {};
const quiet = { error: () => {}, warn: () => {}, info: () => {} };

@ui("push-home")
class PushHome {}

function newHandler(options: push.AgentSessionsOptions = {}): SyncHandler {
  const handler = createSyncHandler(new MateuRegistry([PushHome]), { logger: quiet });
  handler.enableAgentPush(new AgentSessions({ logger: quiet, ...options }));
  return handler;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

/** One open UI: its channel collects what it receives (AgentPush data). */
class Ui {
  received: Json[] = [];
  code?: string;
  answers: Json[] = [];
  readonly channel: AgentChannel;

  constructor(
    readonly handler: SyncHandler,
    readonly sessionId: string,
    readonly secret: string,
    readonly principal: string | null,
    readonly route = "",
    readonly renderer = "vaadin",
  ) {
    this.channel = new AgentChannel((data) => this.deliver(data));
  }

  private deliver(data: Json): void {
    this.received.push(data);
    if (data["kind"] === "query" && this.answers.length) {
      const scripted = this.answers.shift()!;
      // answered as the tab does: the app-level action _agent-screen on the sync path
      void this.run(push.SCREEN_ACTION, this.params({ requestId: data["detail"]["requestId"], ...scripted }));
    }
  }

  params(extra: Json = {}): Json {
    return { sessionId: this.sessionId, secret: this.secret, ...extra };
  }

  async run(actionId: string, parameters: Json, channel?: AgentChannel): Promise<Json> {
    try {
      return JSON.parse(JSON.stringify(await withRequest({ identity: this.principal ? { name: this.principal } : null, agentChannel: channel }, () => this.handler.handle({ actionId, parameters }))));
    } catch (e) {
      if (e instanceof UserFacingException) return { messages: [{ text: e.message }] };
      throw e;
    }
  }

  async open(paired = true): Promise<Json> {
    const inc = await this.run(push.CHANNEL_ACTION, this.params({ route: this.route, renderer: this.renderer }), this.channel);
    this.received.push(...(inc["commands"] as Json[]).filter((c) => c["type"] === "AgentPush").map((c) => c["data"]));
    if (paired && this.principal !== null) this.handler.agentPush!.pair(Caller.of(this.principal), (await this.pair())["code"]);
    return inc;
  }

  async pair(): Promise<Json> {
    const inc = await this.run(push.PAIR_ACTION, this.params());
    const pairing = inc["fragments"][0]["data"]["_agentPairing"];
    this.code = pairing["code"];
    return pairing;
  }

  bind(agentKey: string): Promise<Json> {
    return this.run(push.BIND_ACTION, this.params({ agentKey }));
  }

  async unpair(): Promise<Json> {
    return (await this.run(push.UNPAIR_ACTION, this.params()))["fragments"][0]["data"];
  }

  disconnect(): void {
    this.handler.agentPush!.channelClosed(this.channel);
  }

  take(): Json[] {
    return this.received.splice(0);
  }
}

/** A tools/call as the caller: the result JSON, or {error: text}. */
async function call(handler: SyncHandler, principal: string | null, tool: string, args: unknown, agentKey?: string): Promise<Json> {
  const identity = principal ? { name: principal } : null;
  const syncFn: SyncFn = async (route, actionId, componentState, parameters) =>
    JSON.parse(JSON.stringify(await handler.handle({ route: route ?? "", actionId: actionId ?? "", componentState: componentState ?? {}, parameters: parameters ?? {} })));
  const caller = Caller.of(principal, agentKey);
  const tools: PushTools = { call: (name, a, validate) => push.callPushTool(handler.agentPush!, caller, name, a, validate) };
  const response = (await withRequest({ identity }, () =>
    handleJsonRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }, syncFn, { push: tools, logger: quiet }),
  )) as Json;
  const result = response["result"];
  const text: string = result["content"][0]["text"];
  if (result["isError"]) {
    expect(text.startsWith("Error: ")).toBe(true);
    return { error: text.slice("Error: ".length) };
  }
  return JSON.parse(text);
}

const PAIRING_CODE = /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;

function normalised(value: unknown, handles: Map<string, string>): unknown {
  if (Array.isArray(value)) return value.map((v) => normalised(v, handles));
  if (value && typeof value === "object") {
    const out: Json = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === "connectedAt" && typeof v === "string") out[k] = "<time>";
      else if (k === "code" && typeof v === "string" && PAIRING_CODE.test(v)) out[k] = "<code>";
      else if (k === "requestId" && typeof v === "string") out[k] = "<request>";
      else out[k] = normalised(v, handles);
    }
    return out;
  }
  if (typeof value === "string") {
    let s = value;
    for (const [handle, id] of handles) s = s.split(handle).join(`<session:${id}>`);
    return s;
  }
  return value;
}

function substituted(value: unknown, uis: Map<string, Ui>, handleOf: (id: string) => string): unknown {
  if (Array.isArray(value)) return value.map((v) => substituted(v, uis, handleOf));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, substituted(v, uis, handleOf)]));
  if (typeof value === "string" && value.startsWith("<session:") && value.endsWith(">")) return handleOf(value.slice("<session:".length, -1));
  if (typeof value === "string" && value.startsWith("<code:") && value.endsWith(">")) return uis.get(value.slice("<code:".length, -1))!.code;
  return value;
}

describe.skipIf(!existsSync(CORPUS_FILE))("conformance/mcp/push.json", () => {
  test("the push tools are the corpus byte for byte, after the base tools and before save_spec", () => {
    expect(JSON.stringify(PUSH_TOOLS)).toBe(JSON.stringify(CORPUS["pushTools"]));
    const listed = mcpTools(true, true);
    expect(listed.slice(0, TOOLS.length)).toEqual(TOOLS);
    expect(listed.slice(TOOLS.length, -1)).toEqual(CORPUS["pushTools"]);
    expect(listed[listed.length - 1]!["name"]).toBe("mateu_save_spec");
    expect(mcpTools(false).map((t) => t["name"])).toEqual(TOOLS.map((t) => t["name"]));
    expect(PUSH_TOOLS.map((t) => t["name"])).toEqual([...push.PUSH_TOOL_NAMES_IN_ORDER]);
  });

  test("the error texts are the corpus'", () => {
    const e = CORPUS["errors"];
    const f = (t: string, k: string, v: string) => t.replace(`{${k}}`, v);
    expect(push.DISABLED).toBe(e.disabled);
    expect(push.unknownSession("s")).toBe(f(e.unknownSession, "session", "s"));
    expect(push.notConnected("s")).toBe(f(e.notConnected, "session", "s"));
    expect(push.RATE_LIMITED).toBe(e.rateLimited);
    expect(push.INVALID_CODE).toBe(e.invalidCode);
    expect(push.TOO_MANY_ATTEMPTS).toBe(e.tooManyAttempts);
    expect(push.reservedEvent("x")).toBe(f(e.reservedEvent, "event", "x"));
    expect(push.invalidEvent("x")).toBe(f(e.invalidEvent, "event", "x"));
    expect(push.frameworkEvent("x")).toBe(f(e.frameworkEvent, "event", "x"));
    expect(push.DETAIL_TOO_LARGE).toBe(e.detailTooLarge);
    expect(push.invalidTarget("t")).toBe(f(e.invalidTarget, "target", "t"));
    expect(push.CHANNEL_REFUSED).toBe(e.channelRefused);
    expect(push.TOO_MANY_SESSIONS).toBe(e.tooManySessions);
    expect(push.noAnswer("s")).toBe(f(e.noAnswer, "session", "s"));
    expect(push.refusal("unknownField", "x")).toBe(f(e.unknownField, "id", "x"));
    expect(push.refusal("unknownAction", "x")).toBe(f(e.unknownAction, "id", "x"));
    expect(push.refusal("disabledAction", "x")).toBe(f(e.disabledAction, "id", "x"));
    expect(push.refusal("unknownRow", "3")).toBe(f(e.unknownRow, "id", "3"));
    expect(push.refusal("unsupported", null)).toBe(e.unsupported);
    expect(push.refusal("whatever", "x")).toBe(e.failed);
    expect(push.refusal("tooLarge", null)).toBe(e.screenTooLarge);
    expect(push.INVALID_ROW).toBe(e.invalidRow);
    expect(push.INVALID_AGENT_KEY).toBe(e.invalidAgentKey);
    expect(push.HAS_ERRORS).toBe(CORPUS["reasons"]["hasErrors"]);
    expect(push.NOT_A_PAGE).toBe(CORPUS["reasons"]["notAPage"]);
  });

  test("the scripted scenario", async () => {
    const scenario = CORPUS["scenario"];
    const handler = newHandler({ answerTimeoutMs: 300 });
    const uis = new Map<string, Ui>();
    for (const s of scenario["sessions"]) {
      const u = new Ui(handler, s.sessionId, s.secret, s.principal, s.route, s.renderer);
      await u.open(false);
      uis.set(s.sessionId, u);
    }
    const handles = new Map<string, string>();
    for (const id of uis.keys()) handles.set(handler.agentPush!.handleOf(id)!, id);
    const handleOf = (id: string) => [...handles].find(([, sid]) => sid === id)![0];
    const principals: Record<string, string | null> = { alice: "alice", bob: "bob", anon: null };
    for (const [index, step] of (scenario["steps"] as Json[]).entries()) {
      const where = `step ${index}: ${JSON.stringify(step).slice(0, 120)}`;
      if ("received" in step) {
        await flush();
        expect(normalised(uis.get(step["received"])!.take(), handles), where).toEqual(step["expect"]);
      } else if ("ui" in step) {
        const target = uis.get(step["sessionId"])!;
        if (step["ui"] === "answer") {
          target.answers.push(Object.fromEntries(["screen", "error"].filter((k) => k in step).map((k) => [k, step[k]])));
        } else if (step["ui"] === "bind") {
          const answered = await target.bind(step["agentKey"]);
          expect(answered["messages"] ?? [], where).toEqual([]);
        } else if (step["ui"] === "pair") await target.pair();
        else if (step["ui"] === "unpair") await target.unpair();
        else target.disconnect();
      } else {
        const args = substituted(step["args"], uis, handleOf);
        const who: string = step["as"];
        const actual = who.startsWith("key:") ? await call(handler, null, step["tool"], args, who.slice(4)) : await call(handler, principals[who]!, step["tool"], args);
        expect(normalised(actual, handles), where).toEqual(step["expect"]);
      }
    }
  });
});

class Clock {
  t = 1000;
  readonly fn = () => this.t;
}

const sessionsWith = (clock: Clock, options: push.AgentSessionsOptions = {}) =>
  new AgentSessions({ clock: clock.fn, now: () => new Date(Date.UTC(2026, 9, 19, 10, 0, 0)), logger: quiet, ...options });

function open(sessions: AgentSessions, sid: string, principal: string | null = "alice", secret = "s3cret", channel?: AgentChannel, paired = true): AgentChannel {
  const ch = channel ?? new AgentChannel(() => {});
  sessions.openChannel(sid, secret, principal, "/r", "vaadin", ch);
  if (paired && principal !== null) sessions.pair(Caller.of(principal), sessions.newCode(sid, secret, principal)[0]);
  return ch;
}

const ALICE = Caller.of("alice");

describe("the registry", () => {
  test("a disconnected session is forgotten 120 seconds later with its pairings", () => {
    const clock = new Clock();
    const sessions = sessionsWith(clock);
    const channel = open(sessions, "ui-1", null);
    const [code, ttl] = sessions.newCode("ui-1", "s3cret", null);
    expect(ttl).toBe(300);
    expect(code).toMatch(PAIRING_CODE);
    const entry = sessions.pair(ALICE, code);
    expect(entry["paired"]).toBe(true);
    expect(entry["connectedAt"]).toBe("2026-10-19T10:00:00Z");
    sessions.channelClosed(channel);
    clock.t += 119;
    expect(sessions.list(ALICE).map((e) => e["connected"])).toEqual([false]);
    clock.t += 1;
    expect(sessions.list(ALICE)).toEqual([]);
    expect(() => sessions.send(ALICE, entry["session"] as string, push.message("event", "x", {}), "event=x")).toThrow(/Unknown session/);
  });

  test("a reconnect keeps the session; a newer channel closes the older stream", () => {
    const clock = new Clock();
    const sessions = sessionsWith(clock);
    const closed: string[] = [];
    const first = new AgentChannel(() => {}, () => closed.push("first"));
    open(sessions, "ui-1", "alice", "s3cret", first);
    const handle = sessions.list(ALICE)[0]!["session"];
    sessions.channelClosed(first);
    clock.t += 100;
    const second = new AgentChannel(() => {}, () => closed.push("second"));
    open(sessions, "ui-1", "alice", "s3cret", second);
    expect(sessions.list(ALICE).map((e) => e["session"])).toEqual([handle]);
    open(sessions, "ui-1", "alice", "s3cret", new AgentChannel(() => {}));
    expect(closed).toEqual(["second"]);
    sessions.channelClosed(second);
    expect(sessions.list(ALICE)[0]!["connected"]).toBe(true);
  });

  test("the rate limit is per session per rolling minute", () => {
    const clock = new Clock();
    const sessions = sessionsWith(clock, { ratePerMinute: 3 });
    const got: Json[] = [];
    open(sessions, "ui-1", "alice", "s3cret", new AgentChannel((d) => got.push(d)));
    open(sessions, "ui-2");
    const [two, one] = sessions.list(ALICE).map((e) => e["session"] as string);
    const data = push.message("event", "ping", {});
    for (let i = 0; i < 3; i++) sessions.send(ALICE, one!, data, "event=ping");
    expect(() => sessions.send(ALICE, one!, data, "event=ping")).toThrow(/Too many messages/);
    sessions.send(ALICE, two!, data, "event=ping");
    clock.t += 60;
    sessions.send(ALICE, one!, data, "event=ping");
    expect(got.length).toBe(5);
  });

  test("max sessions evicts a disconnected one, else refuses; the owner cap first", () => {
    const sessions = sessionsWith(new Clock(), { maxSessions: 2 });
    const first = open(sessions, "ui-1");
    open(sessions, "ui-2");
    expect(() => open(sessions, "ui-3")).toThrow(/Too many live UI sessions/);
    sessions.channelClosed(first);
    open(sessions, "ui-3");
    expect(sessions.handleOf("ui-1")).toBeUndefined();
    const owned = sessionsWith(new Clock(), { maxSessionsPerOwner: 1 });
    open(owned, "a");
    expect(() => open(owned, "b")).toThrow(/Too many live UI sessions/);
    open(owned, "c", "bob");
    open(owned, "a"); // a reconnect is never refused
  });

  test("a session answers only its secret and its principal", () => {
    const sessions = sessionsWith(new Clock());
    open(sessions, "ui-1", "alice", "right");
    for (const [secret, principal] of [["wrong", "alice"], ["right", "bob"], ["right", null]] as const) {
      expect(() => sessions.openChannel("ui-1", secret, principal, "", "", new AgentChannel(() => {}))).toThrow(/another channel/);
      expect(() => sessions.newCode("ui-1", secret, principal)).toThrow(/another channel/);
      expect(() => sessions.unpair("ui-1", secret, principal)).toThrow(/another channel/);
    }
    expect(() => sessions.newCode("never", "x", null)).toThrow(/another channel/);
    sessions.unpair("never", "x", null);
  });

  test("more than ten failed pairings a minute are refused even with the right code", () => {
    const clock = new Clock();
    const sessions = sessionsWith(clock);
    open(sessions, "ui-1", null);
    const [code] = sessions.newCode("ui-1", "s3cret", null);
    const bob = Caller.of("bob");
    for (let i = 0; i < 10; i++) expect(() => sessions.pair(bob, "ZZZZ-ZZZZ")).toThrow(/Invalid or expired/);
    expect(() => sessions.pair(bob, code)).toThrow(/Too many pairing attempts/);
    sessions.pair(ALICE, code.toLowerCase().replace("-", ""));
    clock.t += 60;
    open(sessions, "ui-2", null);
    expect(sessions.pair(bob, sessions.newCode("ui-2", "s3cret", null)[0])["paired"]).toBe(true);
  });

  test("a code works once for 300 seconds and a new one kills the previous", () => {
    const clock = new Clock();
    const sessions = sessionsWith(clock);
    open(sessions, "ui-1", null);
    const [old] = sessions.newCode("ui-1", "s3cret", null);
    const [fresh] = sessions.newCode("ui-1", "s3cret", null);
    expect(() => sessions.pair(ALICE, old)).toThrow(/Invalid or expired/);
    clock.t += 300;
    expect(() => sessions.pair(ALICE, fresh)).toThrow(/Invalid or expired/);
  });

  test("an agent key identifies a caller; handles are opaque", () => {
    expect(Caller.of(null, "too-short").anonymous).toBe(true);
    const keyed = Caller.of(null, "k".repeat(16));
    expect(keyed.key).toMatch(/^key:[0-9a-f]{64}$/);
    expect(keyed.label).toBe("an agent");
    expect(Caller.of("alice", "k".repeat(16)).key).toBe(keyed.key);
    expect(Caller.of("alice", "k".repeat(16)).label).toBe("alice");
    expect(Caller.of("alice").key).toBe("user:alice");
    const sessions = sessionsWith(new Clock());
    open(sessions, "ui-1", "carol", "s3cret", undefined, false);
    sessions.pair(keyed, sessions.newCode("ui-1", "s3cret", "carol")[0]);
    expect(sessions.list(keyed).map((e) => e["user"])).toEqual(["carol"]);
    expect(sessions.list(Caller.of(null, "x".repeat(16)))).toEqual([]);
    expect(sessions.list(new Caller())).toEqual([]);
    const handle = sessions.list(keyed)[0]!["session"] as string;
    expect(handle).not.toBe("ui-1");
    expect(handle).toMatch(/^[A-Za-z0-9_-]{22,}$/);
  });

  test("closing the channel fails a waiting request at once; four may wait", async () => {
    const sessions = sessionsWith(new Clock());
    const channel = open(sessions, "ui-1");
    const handle = sessions.list(ALICE)[0]!["session"] as string;
    const waiting = [0, 1, 2, 3].map(() => sessions.request(ALICE, handle, "describe-screen", {}, "", 5000));
    await expect(sessions.request(ALICE, handle, "describe-screen", {})).rejects.toThrow(/Too many messages/);
    sessions.channelClosed(channel);
    for (const w of waiting) await expect(w).rejects.toThrow(/is not connected/);
  });

  test("an oversized screen is too large, an answer without screen failed", () => {
    expect(push.answerOf({ screen: { x: "y".repeat(300_000) } }).errorCode).toBe("tooLarge");
    expect(push.answerOf({}).errorCode).toBe("failed");
    expect(push.answerOf({ error: { code: "unknownRow", id: 3 } })).toEqual({ errorCode: "unknownRow", errorId: "3" });
  });

  test("the framework's own events and log-safe values", () => {
    expect(push.isFrameworkEvent("route-changed")).toBe(true);
    expect(push.isFrameworkEvent("mateu-x")).toBe(true);
    expect(push.isFrameworkEvent("ojValueChanged")).toBe(true);
    expect(push.isFrameworkEvent("highlight-row")).toBe(false);
    expect(push.logSafe("a\r\nb")).toBe("a??b");
    expect(push.logSafe("x".repeat(300)).length).toBe(257);
    expect(push.fingerprint("h")).toMatch(/^s-[0-9a-f]{12}$/);
  });
});

describe("through the sync handler", () => {
  test("dispatch event checks its detail; navigate keeps the string fields only", async () => {
    const handler = newHandler();
    const a = new Ui(handler, "ui-1", "s", "alice", "/orders");
    await a.open();
    a.take();
    const handle = handler.agentPush!.list(ALICE)[0]!["session"];
    expect(await call(handler, "alice", "mateu_dispatch_event", { session: handle, event: "e", detail: { x: "y".repeat(70_000) } })).toEqual({ error: "The detail is larger than the 65536-byte limit." });
    expect(await call(handler, "alice", "mateu_dispatch_event", { session: handle })).toEqual({ error: 'Missing argument "event".' });
    expect(await call(handler, "alice", "mateu_push_ui", { session: handle })).toEqual({ error: 'Missing argument "yaml".' });
    expect(await call(handler, "alice", "mateu_dispatch_event", { session: handle, event: "ping" })).toEqual({ delivered: true, session: handle });
    await call(handler, "alice", "mateu_navigate", { session: handle, route: "/x", uriPrefix: "", serverSideType: "T", actionId: 7 });
    expect(a.take()).toEqual([
      { kind: "event", event: "ping", detail: {} },
      { kind: "navigate", event: "navigation-requested", detail: { route: "/x", consumedRoute: "", serverSideType: "T", uriPrefix: "" } },
    ]);
  });

  test("a non-page is not pushed", async () => {
    const handler = newHandler();
    await new Ui(handler, "ui-1", "s", "alice").open();
    const handle = handler.agentPush!.list(ALICE)[0]!["session"];
    const out = await call(handler, "alice", "mateu_push_ui", { session: handle, yaml: "type: Routes\nroutes: []\n" });
    expect(out["delivered"]).toBe(false);
    expect(out["reason"]).toBe(push.NOT_A_PAGE);
  });

  test("the UI actions need their parameters and the channel needs the SSE endpoint", async () => {
    const handler = newHandler();
    const a = new Ui(handler, "ui-1", "s", "alice");
    expect((await a.run(push.CHANNEL_ACTION, a.params()))["messages"][0]["text"]).toContain("SSE endpoint");
    expect((await a.run(push.PAIR_ACTION, { sessionId: "ui-1" }))["messages"][0]["text"]).toBe(push.CHANNEL_REFUSED);
    await a.open();
    expect(await a.unpair()).toEqual({ _agentPairing: null });
  });

  test("with push off the actions refuse and the tools are neither listed nor callable", async () => {
    const handler = createSyncHandler(new MateuRegistry([PushHome]), { logger: quiet });
    const a = new Ui(handler, "ui-1", "s", null);
    for (const action of push.AGENT_PUSH_ACTIONS) expect((await a.run(action, a.params(), a.channel))["messages"][0]["text"]).toBe(push.DISABLED);
    const none: SyncFn = async () => ({});
    const listed = (await handleJsonRpc({ id: 1, method: "tools/list" }, none)) as Json;
    expect(listed["result"]["tools"].map((t: Json) => t["name"])).not.toContain("mateu_list_sessions");
    const called = (await handleJsonRpc({ id: 1, method: "tools/call", params: { name: "mateu_list_sessions" } }, none)) as Json;
    expect(called["result"]["content"][0]["text"]).toBe("Error: Unknown tool: mateu_list_sessions");
  });

  test("the app says whether push is on", async () => {
    @app({ title: "Push app" })
    @ui("")
    class PushApp {}
    const meta = async (h: SyncHandler) => ((await h.handle({ serverSideType: "PushApp", route: "" }))["fragments"] as Json[])[0]!["component"]["metadata"];
    const off = createSyncHandler(new MateuRegistry([PushApp]), { logger: quiet });
    expect((await meta(off))["agentPush"]).toBeUndefined();
    const on = createSyncHandler(new MateuRegistry([PushApp]), { logger: quiet });
    on.enableAgentPush(new AgentSessions({ logger: quiet }));
    expect((await meta(on))["agentPush"]).toBe(true);
  });
});
