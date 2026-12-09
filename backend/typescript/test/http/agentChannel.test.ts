// The live UI push over HTTP: the `_agent-channel` SSE stream (status first, heartbeats, its end)
// through every adapter, and a push that reaches an open channel over the real endpoints.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import Fastify from "fastify";
import { Hono } from "hono";
import { afterEach, describe, expect, test } from "vitest";
import { MateuHttp } from "../../src/index.js";
import { mateuNodeServer } from "../../src/adapters/node.js";
import { mateuExpress } from "../../src/adapters/express.js";
import { mateuFastify } from "../../src/adapters/fastify.js";
import { mateuHono } from "../../src/adapters/hono.js";
import { mateuFetchHandler } from "../../src/adapters/fetch.js";
import { HelloForm } from "./fixture.js";

const quiet = { error: () => {}, warn: () => {}, info: () => {} };
const JSON_HEADERS = { "content-type": "application/json" };
const CHANNEL = (sessionId: string) =>
  JSON.stringify({ actionId: "_agent-channel", route: "", componentState: {}, parameters: { sessionId, secret: "s", route: "/home", renderer: "vaadin" } });

function mateu(options: Record<string, unknown> = { mcp: true, mcpPush: true }, short = true): MateuHttp {
  const m = new MateuHttp([HelloForm], { logger: quiet, ...options });
  if (short) {
    m.agentHeartbeatMillis = 40;
    m.agentMaxStreamMillis = 200;
  }
  return m;
}

let servers: Server[] = [];
afterEach(() => {
  for (const s of servers) s.close();
  servers = [];
});

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const events = (text: string) =>
  text
    .split("\n\n")
    .filter((c) => c.startsWith("data:"))
    .map((c) => JSON.parse(c.slice("data:".length)));

type Caller = (path: string, init: RequestInit) => Promise<Response>;

function streams(name: string, start: (m: MateuHttp) => Promise<Caller>) {
  test(`${name}: the channel streams its status, heartbeats, and ends on its own`, async () => {
    const m = mateu();
    const call = await start(m);
    const res = await call("/mateu/v3/sse/_empty", { method: "POST", headers: JSON_HEADERS, body: CHANNEL("t") });
    expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
    const all = events(await res.text());
    expect(all[0].commands[0]).toMatchObject({ type: "AgentPush", data: { kind: "status", event: "mateu-agent-status", detail: { paired: false, agents: [] } } });
    expect(all.length).toBeGreaterThanOrEqual(2);
    expect(all.slice(1).every((e: { commands: unknown[] }) => e.commands.length === 0)).toBe(true);
    expect(m.handler.agentPush!.isConnected("t")).toBe(false);
  });
}

describe("the agent channel over every adapter", () => {
  streams("node:http", async (m) => {
    const base = await listen(mateuNodeServer(m));
    return (p, i) => fetch(base + p, i);
  });
  streams("express", async (m) => {
    const app = express();
    app.use(mateuExpress(m));
    const base = await listen(createServer(app));
    return (p, i) => fetch(base + p, i);
  });
  streams("fastify", async (m) => {
    const app = Fastify();
    await app.register(mateuFastify(m) as never);
    await app.ready();
    return async (p, i) => {
      const res = await app.inject({ method: i.method as "POST", url: p, headers: i.headers as Record<string, string>, payload: i.body as string });
      return new Response(res.payload, { status: res.statusCode, headers: res.headers as Record<string, string> });
    };
  });
  streams("hono", async (m) => {
    const app = new Hono();
    app.use("*", mateuHono(m));
    return (p, i) => Promise.resolve(app.request(p, i));
  });
  streams("fetch", async (m) => {
    const handler = mateuFetchHandler(m);
    return (p, i) => handler(new Request("http://localhost" + p, i));
  });
});

describe("live UI push over the real endpoints", () => {
  test("a refused channel streams its error; with push off the channel is refused", async () => {
    const off = mateu({ mcp: true });
    const out = await off.handle({ method: "POST", path: "/mateu/v3/sse/_empty", headers: JSON_HEADERS, body: CHANNEL("t") });
    expect(events(String(out.body))[0].messages[0].text).toBe("Live UI push is not enabled.");
    expect(mateu({ mcp: false, mcpPush: true }).handler.agentPush).toBeUndefined();
  });

  test("push follows its switch and the MCP one, and its limits come from the environment", () => {
    const env = { ...process.env };
    try {
      process.env["MATEU_MCP_PUSH_ENABLED"] = "true";
      process.env["MATEU_MCP_PUSH_RATE_PER_MINUTE"] = "7";
      process.env["MATEU_MCP_PUSH_MAX_SESSIONS"] = "nope";
      const m = mateu({ mcp: true }, false);
      expect(m.handler.agentPush!.ratePerMinute).toBe(7);
      expect(m.handler.agentPush!.maxSessions).toBe(1000);
    } finally {
      process.env = env;
    }
  });

  test("a pushed screen reaches the open tab; pairing by code over sync; another principal cannot take it", async () => {
    const m = mateu({ mcp: true, mcpPush: true }, false);
    m.agentHeartbeatMillis = 20_000;
    m.agentMaxStreamMillis = 2_000;
    const base = await listen(mateuNodeServer(m, { identity: (req) => (req.headers["x-test-user"] ? { name: String(req.headers["x-test-user"]) } : null) }));
    const KEY = "the-chats-conversation-key-1";
    const rpc = async (tool: string, args: unknown, user?: string, key?: string) => {
      const headers: Record<string, string> = { ...JSON_HEADERS };
      if (user) headers["x-test-user"] = user;
      if (key) headers["X-Mateu-Agent-Key"] = key;
      const r = await fetch(base + "/mateu/mcp", { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }) });
      const result = (await r.json()).result;
      return result.isError ? { error: result.content[0].text } : JSON.parse(result.content[0].text);
    };
    const sync = (body: unknown, user: string) => fetch(base + "/mateu/v3/sync/_empty", { method: "POST", headers: { ...JSON_HEADERS, "x-test-user": user }, body: JSON.stringify(body) });

    const res = await fetch(base + "/mateu/v3/sse/_empty", { method: "POST", headers: { ...JSON_HEADERS, "x-test-user": "alice" }, body: CHANNEL("tab-1") });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffered = "";
    const messages: unknown[] = [];
    const readUntil = async (n: number) => {
      while (messages.length < n) {
        const { value, done } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream: true });
        const chunks = buffered.split("\n\n");
        buffered = chunks.pop()!;
        for (const c of chunks) {
          if (!c.startsWith("data:")) continue;
          for (const cmd of JSON.parse(c.slice(5)).commands) if (cmd.type === "AgentPush") messages.push(cmd.data);
        }
      }
    };
    await readUntil(1);
    expect((await (await sync({ actionId: "_agent-bind", parameters: { sessionId: "tab-1", secret: "s", agentKey: KEY } }, "alice")).json()).messages).toEqual([]);
    // alice herself is not bound to it: her own tab is an unknown session to her
    expect(await rpc("mateu_list_sessions", {}, "alice")).toEqual({ sessions: [] });
    const listed = await rpc("mateu_list_sessions", {}, "alice", KEY);
    const handle = listed.sessions[0].session;
    const pushed = await rpc("mateu_push_ui", { session: handle, yaml: "type: Text\ntext: Hi\n", target: "dialog" }, "alice", KEY);
    expect(pushed.delivered).toBe(true);
    await readUntil(3);
    expect(messages).toEqual([
      { kind: "status", event: "mateu-agent-status", detail: { paired: false, agents: [] } },
      { kind: "status", event: "mateu-agent-status", detail: { paired: true, agents: ["an agent"] } },
      { kind: "render", event: "render-screen", detail: { yaml: "type: Text\ntext: Hi\n", target: "dialog" } },
    ]);
    const code = (await (await sync({ actionId: "_agent-pair", parameters: { sessionId: "tab-1", secret: "s" } }, "alice")).json()).fragments[0].data._agentPairing.code;
    const paired = await rpc("mateu_pair_session", { code }, undefined, "sidecar-key-0123456789");
    expect(paired.paired).toBe(true);
    expect(paired.user).toBe("alice");
    expect(await rpc("mateu_list_sessions", {}, "bob")).toEqual({ sessions: [] });
    const taken = await (await sync({ actionId: "_agent-pair", parameters: { sessionId: "tab-1", secret: "s" } }, "bob")).json();
    expect(taken.messages[0].text).toBe("This UI session belongs to another channel.");
    // the tab answers a query over the sync endpoint while the tool call waits
    const asked = rpc("mateu_get_session_screen", { session: handle }, "alice", KEY);
    await readUntil(5);
    const query = messages[messages.length - 1] as { detail: { requestId: string } };
    expect((query as unknown as { event: string }).event).toBe("describe-screen");
    await sync({ actionId: "_agent-screen", parameters: { sessionId: "tab-1", secret: "s", requestId: query.detail.requestId, screen: { route: "/home", fields: [] } } }, "alice");
    expect(await asked).toEqual({ session: handle, screen: { route: "/home", fields: [] } });
    await reader.cancel();
    await new Promise((r) => setTimeout(r, 50));
    expect(m.handler.agentPush!.isConnected("tab-1")).toBe(false);
  });
});
