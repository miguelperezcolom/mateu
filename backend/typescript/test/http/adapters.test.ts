import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import Fastify from "fastify";
import { Hono } from "hono";
import { afterEach, describe, expect, test } from "vitest";
import { MateuHttp, type CallerIdentity } from "../../src/index.js";
import { createMateuRequestListener, mateuNodeServer } from "../../src/adapters/node.js";
import { mateuExpress } from "../../src/adapters/express.js";
import { mateuFastify } from "../../src/adapters/fastify.js";
import { mateuHono } from "../../src/adapters/hono.js";
import { mateuFetchHandler } from "../../src/adapters/fetch.js";
import { HelloForm, SYNC_BODY, TASK_BODY } from "./fixture.js";

const quiet = { error: () => {}, warn: () => {} };
const mateu = () => new MateuHttp([HelloForm], { logger: quiet });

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

type Caller = (path: string, init: RequestInit) => Promise<Response>;

function contract(name: string, start: () => Promise<Caller>) {
  describe(name, () => {
    test("sync answers the wire with X-Mateu-Build", async () => {
      const call = await start();
      const res = await call("/mateu/v3/sync/hello", { method: "POST", headers: { "content-type": "application/json" }, body: SYNC_BODY });
      expect(res.status).toBe(200);
      expect(res.headers.get("x-mateu-build")).toMatch(/^[0-9a-f]{16}$/);
      expect((await res.json()).wireVersion).toBe("3.0");
    });
    test("a LongTask streams its progress as many SSE events", async () => {
      const call = await start();
      const res = await call("/mateu/v3/sse/hello", { method: "POST", headers: { "content-type": "application/json" }, body: TASK_BODY });
      expect(res.headers.get("content-type")).toContain("text/event-stream");
      const events = (await res.text()).split("\n\n").filter((e) => e.startsWith("data: ")).map((e) => JSON.parse(e.slice(6)));
      const states = events.flatMap((e) => e.commands.filter((c: { type: string }) => c.type === "Progress").map((c: { data: { state: string } }) => c.data.state));
      expect(states).toEqual(["running", "running", "running", "running", "done"]);
    });
    test("CORS is off by default", async () => {
      const call = await start();
      const res = await call("/mateu/v3/sync/hello", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: SYNC_BODY });
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
    });
    test("a non-JSON body is 415", async () => {
      const call = await start();
      const res = await call("/mateu/v3/sync/hello", { method: "POST", headers: { "content-type": "text/plain" }, body: SYNC_BODY });
      expect(res.status).toBe(415);
    });
    test("an unexpected error is the generic text", async () => {
      const call = await start();
      const res = await call("/mateu/v3/sync/hello", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ route: "/hello", actionId: "explode", serverSideType: "HelloForm" }),
      });
      expect((await res.json()).messages[0].text).toMatch(/^An unexpected error occurred\. Reference: /);
    });
    test("the bff endpoints are routed and every Set-Cookie is written", async () => {
      const call = await start();
      const res = await call("/mateu/auth/bff/refresh", { method: "POST", headers: { "x-mateu-bff": "1" } });
      expect(res.status).toBe(401);
      expect(res.headers.getSetCookie()).toEqual(["mateu_bff=; Path=/mateu/auth/bff; HttpOnly; SameSite=Strict; Max-Age=0"]);
      const unknown = await call("/mateu/auth/bff/nope/login", { method: "GET" });
      expect(unknown.status).toBe(404);
    });
    test("an unknown action is 403", async () => {
      const call = await start();
      const res = await call("/mateu/v3/sync/hello", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ route: "/hello", actionId: "nope", serverSideType: "HelloForm" }),
      });
      expect(res.status).toBe(403);
    });
  });
}

const identity = (): CallerIdentity => ({ name: "ada", roles: ["admin"] });

contract("node:http", async () => {
  const base = await listen(mateuNodeServer(mateu(), { identity }));
  return (p, i) => fetch(base + p, i);
});

contract("node:http listener", async () => {
  const listener = createMateuRequestListener(mateu());
  const base = await listen(createServer((req, res) => void listener(req, res)));
  return (p, i) => fetch(base + p, i);
});

contract("express (no body parser)", async () => {
  const app = express();
  app.use(mateuExpress(mateu(), { identity }));
  const base = await listen(createServer(app));
  return (p, i) => fetch(base + p, i);
});

contract("express (after express.json())", async () => {
  const app = express();
  app.use(express.json());
  app.use(mateuExpress(mateu()));
  const base = await listen(createServer(app));
  return (p, i) => fetch(base + p, i);
});

contract("fastify", async () => {
  const app = Fastify();
  await app.register(mateuFastify(mateu(), { identity }) as never);
  await app.ready();
  return async (p, i) => {
    const res = await app.inject({ method: i.method as "POST", url: p, headers: i.headers as Record<string, string>, payload: i.body as string });
    return new Response(res.rawPayload.length ? new Uint8Array(res.rawPayload) : null, { status: res.statusCode, headers: res.headers as Record<string, string> });
  };
});

contract("hono", async () => {
  const app = new Hono();
  app.use("*", mateuHono(mateu(), { identity }));
  app.get("/other", (c) => c.text("other"));
  return (p, i) => Promise.resolve(app.request(p, i));
});

contract("fetch", async () => {
  const handler = mateuFetchHandler(mateu(), { identity });
  return (p, i) => handler(new Request("http://localhost" + p, i));
});

test("hono passes what Mateu does not answer to the next handler", async () => {
  const app = new Hono();
  app.use("*", mateuHono(mateu()));
  app.get("/other", (c) => c.text("other"));
  const res = await app.request("/other", { headers: { accept: "application/json" } });
  expect(await res.text()).toBe("other");
});
