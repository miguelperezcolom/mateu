// The acceptance criteria of server-side micro frontend resolution and content slots
// (docs/specs/microfrontend-server-resolution.md) — the TypeScript mirror of Java's
// MicroFrontendServerResolutionSyncTest and Python's test_microfrontend_server_resolution.py,
// against REAL remotes: a local HTTP server that speaks the Mateu sync endpoint and plays a fast, a
// slow, a broken, an empty and several cacheable remotes, recording every request it gets.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  ContentSlotKeyError,
  MateuHttp,
  MateuRegistry,
  MicroFrontend,
  MicroFrontendResolutionListener,
  RemoteCatalogSupplier,
  RemoteIdentityStrategy,
  VerticalLayout,
  contentSlot,
  ui,
  type Component,
  type MicroFrontendResolutionEvent,
  type RemoteDescriptor,
} from "../src/index.js";

type Json = Record<string, any>;
const quiet = { error: () => {}, warn: () => {}, info: () => {} };

const REQUESTS: Json[] = [];
const EVENTS: MicroFrontendResolutionEvent[] = [];
let BASE = "";
const IN_TIME = 5000;
const NOT_WAITED_FOR_MS = 4000;
const held: ServerResponse[] = [];
const delayed = { inFlight: 0, maxInFlight: 0, waiters: [] as (() => void)[] };

function increment(fragment: Json | null, policy?: Json): Json {
  const out: Json = {
    commands: [],
    // a remote's message never reaches the host's page
    messages: [{ variant: "info", position: "bottom", title: "", text: "remote toast", duration: 3000 }],
    fragments: fragment ? [fragment] : [],
  };
  if (policy) out["fragmentCache"] = policy;
  return out;
}

function reply(res: ServerResponse, status: number, body: string): void {
  if (status === 204) {
    res.writeHead(204).end();
    return;
  }
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) }).end(body);
}

async function remote(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = req.url ?? "/";
  const headers: Json = { path };
  for (const name of ["authorization", "x-mateu-correlation-id", "x-mateu-fragment-keys"]) if (req.headers[name] !== undefined) headers[name] = req.headers[name];
  REQUESTS.push(headers);
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const request = JSON.parse(raw || "{}") as Json;
  headers["consumedRoute"] = request["consumedRoute"];
  headers["embeddedChrome"] = request["embeddedChrome"];
  const name = path.slice(1, path.indexOf("/", 1));
  if (name === "slow" || path.endsWith("front-office.home.lento")) {
    held.push(res);
    return;
  }
  if (name === "delayed") {
    delayed.inFlight++;
    delayed.maxInFlight = Math.max(delayed.maxInFlight, delayed.inFlight);
    if (delayed.maxInFlight >= 3) for (const w of delayed.waiters.splice(0)) w();
    else await new Promise<void>((resolve) => {
      delayed.waiters.push(resolve);
      setTimeout(resolve, 3000);
    });
    delayed.inFlight--;
  }
  if (name === "broken") return reply(res, 500, "boom");
  let policy: Json | undefined;
  let text = "hello from " + name;
  if (name === "cachekey") {
    const auth = String(headers["authorization"]);
    const key = auth.includes("alice") || auth.includes("anna") ? "aud-A" : "aud-B";
    if (String(headers["x-mateu-fragment-keys"] ?? "").split(",").includes(key)) {
      return reply(res, 200, JSON.stringify(increment(null, { maxAgeSeconds: 60, varyBy: "key", key, notModified: true })));
    }
    policy = { maxAgeSeconds: 60, varyBy: "key", key };
    text = "content for " + key;
  } else if (name === "cacheuser") policy = { maxAgeSeconds: 60, varyBy: "user" };
  else if (name === "cacheshared") policy = { maxAgeSeconds: 60, varyBy: "shared" };
  else if (name === "cachenone") policy = { maxAgeSeconds: 60, varyBy: "none" };
  else if (name === "_content-hub") {
    if (path.includes("front-office.home.vacio")) return reply(res, 204, "");
    if (path.endsWith("front-office.home.caido")) return reply(res, 503, "down");
    text = "slot " + path.slice(path.lastIndexOf("/") + 1);
  }
  const fragment = {
    targetComponentId: request["initiatorComponentId"],
    component: { type: "ClientSide", id: "t", children: [], metadata: { type: "Text", text, container: "p" } },
    state: {},
    data: {},
    action: "Replace",
  };
  reply(res, 200, JSON.stringify(increment(fragment, policy)));
}

// ── host wiring: registry, identity, listener ─────────────────────────────────────────────────

class Remotes extends RemoteCatalogSupplier {
  remotes(): RemoteDescriptor[] {
    const out: RemoteDescriptor[] = ["fast", "slow", "broken", "delayed", "cachekey", "cacheuser", "cacheshared", "cachenone"].map((id) => ({ id, baseUrl: `${BASE}/${id}`, timeoutMs: IN_TIME }));
    out.push({ id: "anon", baseUrl: `${BASE}/anon`, timeoutMs: IN_TIME, identity: RemoteIdentityStrategy.NONE });
    out.push({ id: "exchanged", baseUrl: `${BASE}/exchanged`, timeoutMs: IN_TIME, identity: "exchange" });
    out.push({ id: "unknownid", baseUrl: `${BASE}/unknownid`, timeoutMs: IN_TIME, identity: "nobody-declared-it" });
    // a path on this server, as a content hub is deployed
    out.push({ id: "content", baseUrl: "/_content-hub", timeoutMs: IN_TIME });
    return out;
  }
}

/** A token exchange: the remote gets a token for ITS audience, not the user's own. */
class ExchangeIdentity extends RemoteIdentityStrategy {
  name() {
    return "exchange";
  }
  async headers(remote: RemoteDescriptor) {
    return { Authorization: "Bearer exchanged-for-" + remote.id };
  }
}

class Recorder extends MicroFrontendResolutionListener {
  onResolution(event: MicroFrontendResolutionEvent) {
    EVENTS.push(event);
  }
}

// ── the screens ───────────────────────────────────────────────────────────────────────────────

const mfe = (name: string, timeoutMs: number, route = "/widget") => new MicroFrontend({ baseUrl: `${BASE}/${name}`, route, serverSideType: "remote.Widget", resolve: "SERVER", timeoutMs });
const page = (parts: () => Component[]) =>
  class {
    component() {
      return new VerticalLayout({ children: parts() });
    }
  };

@ui("mfe-client") class ClientOnly extends page(() => [new MicroFrontend({ baseUrl: `${BASE}/fast`, route: "/widget" })]) {}
@ui("mfe-fast") class FastServer extends page(() => [mfe("fast", IN_TIME)]) {}
@ui("mfe-slow") class SlowServer extends page(() => [mfe("slow", 150)]) {}
@ui("mfe-broken") class BrokenServer extends page(() => [mfe("broken", IN_TIME)]) {}
@ui("mfe-unregistered") class Unregistered extends page(() => [mfe("fast", IN_TIME), new MicroFrontend({ baseUrl: "http://169.254.169.254/latest", route: "/meta-data", resolve: "SERVER" })]) {}
@ui("mfe-unknown-identity") class UnknownIdentity extends page(() => [mfe("fast", IN_TIME), mfe("unknownid", IN_TIME)]) {}
@ui("mfe-parallel") class Parallel extends page(() => [mfe("delayed", IN_TIME), mfe("delayed", IN_TIME, "/second"), mfe("delayed", IN_TIME, "/third")]) {}
@ui("mfe-cache-key") class CacheByKey extends page(() => [mfe("cachekey", IN_TIME)]) {}
@ui("mfe-cache-user") class CachePerUser extends page(() => [mfe("cacheuser", IN_TIME)]) {}
@ui("mfe-cache-shared") class CacheShared extends page(() => [mfe("cacheshared", IN_TIME)]) {}
@ui("mfe-cache-none") class CacheNone extends page(() => [mfe("cachenone", IN_TIME)]) {}
@ui("mfe-anon") class Anonymous extends page(() => [mfe("anon", IN_TIME)]) {}
@ui("mfe-exchanged") class Exchanged extends page(() => [mfe("exchanged", IN_TIME)]) {}
@ui("mfe-consumed") class ConsumedServer extends page(() => [new MicroFrontend({ baseUrl: `${BASE}/fast`, route: "/widget", consumedRoute: "/orders", resolve: "SERVER", timeoutMs: IN_TIME })]) {}
@ui("mfe-embedded") class EmbeddedServer extends page(() => [new MicroFrontend({ baseUrl: `${BASE}/fast`, route: "/widget", chrome: "COMPACT", resolve: "SERVER", timeoutMs: IN_TIME })]) {}
/** A base url under a registered remote whose query would swallow the sync suffix. */
@ui("mfe-query-base") class QueryInBase extends page(() => [new MicroFrontend({ baseUrl: `${BASE}/fast/internal/api?x=`, route: "/widget", resolve: "SERVER" })]) {}

@ui("slot-page")
class SlotPage {
  name = "Front office";
  @contentSlot({ key: "front-office.home.destacado", fallback: "No news" }) destacado: string | null = null;
  @contentSlot({ key: "front-office.home.vacio", fallback: "Nothing yet" }) vacio: string | null = null;
  @contentSlot({ key: "front-office.home.vacio-sin-fallback" }) vacioSinFallback: string | null = null;
}

@ui("dead-slot-page")
class DeadSlotPage {
  name = "Front office";
  @contentSlot({ key: "front-office.home.caido", fallback: "Down fallback" }) caido: string | null = null;
  @contentSlot({ key: "front-office.home.lento", fallback: "Slow fallback", timeoutMs: 100 }) lento: string | null = null;
}

const SOURCES = [Remotes, ExchangeIdentity, Recorder, ClientOnly, FastServer, SlowServer, BrokenServer, Unregistered, UnknownIdentity, Parallel, CacheByKey, CachePerUser, CacheShared, CacheNone, Anonymous, Exchanged, ConsumedServer, EmbeddedServer, QueryInBase, SlotPage, DeadSlotPage];

// ── fixtures and helpers ──────────────────────────────────────────────────────────────────────

let server: Server;
let host: MateuHttp;

beforeAll(async () => {
  server = createServer((req, res) => void remote(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  host = new MateuHttp(SOURCES, { logger: quiet, selfBaseUrl: BASE, maxBudgetMs: 2 * IN_TIME });
  await load("mfe-fast"); // warm up
});

afterAll(() => {
  for (const res of held) res.destroy();
  server.closeAllConnections();
  server.close();
});

beforeEach(() => {
  REQUESTS.length = 0;
  EVENTS.length = 0;
});

async function load(route: string, headers: Record<string, string> = { authorization: "Bearer alice" }, actionId = ""): Promise<{ status: number; body: Json }> {
  const out = await host.handle({ method: "POST", path: `/mateu/v3/sync/${route}`, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ route, actionId }) });
  return { status: out.status, body: JSON.parse(String(out.body)) };
}

function* walk(node: unknown): Generator<Json> {
  if (Array.isArray(node)) for (const v of node) yield* walk(v);
  else if (node && typeof node === "object") {
    yield node as Json;
    for (const v of Object.values(node)) yield* walk(v);
  }
}
const microFrontends = (inc: Json) => [...walk(inc["fragments"])].filter((n) => n["type"] === "MicroFrontend");
function only(inc: Json): Json {
  const found = microFrontends(inc);
  expect(found.length).toBe(1);
  return found[0]!;
}
const texts = (node: unknown) => [...walk(node)].filter((n) => n["type"] === "Text").map((n) => n["text"]);
const hits = (name: string) => REQUESTS.filter((r) => String(r["path"]).startsWith(`/${name}/`)).length;

// ── acceptance criteria ───────────────────────────────────────────────────────────────────────

describe("server-side micro frontend resolution", () => {
  test("a micro frontend without resolve is exactly as before", async () => {
    const m = only((await load("mfe-client")).body);
    expect(m).toEqual({ type: "MicroFrontend", baseUrl: `${BASE}/fast`, route: "/widget" });
    expect(REQUESTS).toEqual([]);
  });

  test("a SERVER micro frontend that answers in time is embedded, keeping its origin", async () => {
    const inc = (await load("mfe-fast")).body;
    const m = only(inc);
    expect(texts(m["resolved"])).toEqual(["hello from fast"]);
    expect(m["baseUrl"]).toBe(`${BASE}/fast`);
    expect(m["route"]).toBe("/widget");
    expect(m["serverSideType"]).toBe("remote.Widget");
    expect(m["resolve"]).toBeUndefined();
    expect(m["timeoutMs"]).toBeUndefined();
    const expected = "mfe_" + `${BASE}/fast|/widget||remote.Widget`.replace(/[^a-zA-Z0-9]/g, "_");
    expect(m["resolved"]["fragments"][0]["targetComponentId"]).toBe(expected);
    expect(m["resolved"]["messages"]).toEqual([]);
    expect(inc["messages"]).toEqual([]);
    expect(hits("fast")).toBe(1);
    expect(EVENTS.map((e) => e.outcome)).toEqual(["EMBEDDED"]);
  });

  test("an island without a consumed route is asked for its content; a declared one as declared", async () => {
    expect(only((await load("mfe-fast")).body)["consumedRoute"]).toBeUndefined();
    expect(REQUESTS.map((r) => r["consumedRoute"])).toEqual([""]);
    REQUESTS.length = 0;
    await load("mfe-consumed");
    expect(REQUESTS.map((r) => r["consumedRoute"])).toEqual(["/orders"]);
  });

  test("the host asks an embedded island as one", async () => {
    const m = only((await load("mfe-embedded")).body);
    expect(m["chrome"]).toBe("COMPACT");
    expect(REQUESTS.map((r) => r["embeddedChrome"])).toEqual(["COMPACT"]);
  });

  test("a slow remote degrades to the client at its deadline and is not waited for", async () => {
    const started = performance.now();
    const m = only((await load("mfe-slow")).body);
    expect(performance.now() - started).toBeLessThan(NOT_WAITED_FOR_MS);
    expect(m["resolved"]).toBeUndefined();
    expect(m["baseUrl"]).toBe(`${BASE}/slow`);
    expect(EVENTS.map((e) => [e.outcome, e.degradedTo, e.remoteId])).toEqual([["TIMEOUT", "client", "slow"]]);
  });

  test("a remote error degrades to the client and leaves a trace", async () => {
    const warnings: string[] = [];
    const traced = new MateuHttp(SOURCES, { logger: { ...quiet, warn: (m: string) => warnings.push(m) }, selfBaseUrl: BASE });
    const out = await traced.handle({ method: "POST", path: "/mateu/v3/sync/mfe-broken", headers: { "content-type": "application/json" }, body: JSON.stringify({ route: "mfe-broken", actionId: "" }) });
    const m = only(JSON.parse(String(out.body)));
    expect(m["resolved"]).toBeUndefined();
    expect(EVENTS).toHaveLength(1);
    expect(EVENTS[0]!.outcome).toBe("ERROR");
    expect(EVENTS[0]!.degradedTo).toBe("client");
    expect(EVENTS[0]!.error).toContain("HTTP 500");
    expect(EVENTS[0]!.correlationId).toBeTruthy();
    expect(warnings.some((w) => w.includes("outcome=ERROR"))).toBe(true);
  });

  test("a url outside the registered remotes is a configuration error and nothing is asked", async () => {
    const inc = (await load("mfe-unregistered")).body;
    expect(REQUESTS).toEqual([]);
    expect(microFrontends(inc)).toEqual([]);
    expect(inc["messages"].some((m: Json) => String(m["text"]).includes("Reference"))).toBe(true);
  });

  test("an unknown identity strategy is a configuration error and nothing is asked", async () => {
    const inc = (await load("mfe-unknown-identity")).body;
    expect(REQUESTS).toEqual([]);
    expect(inc["messages"].some((m: Json) => String(m["text"]).includes("Reference"))).toBe(true);
  });

  test("a base url carrying a query is a configuration error and nothing is asked", async () => {
    const inc = (await load("mfe-query-base")).body;
    expect(REQUESTS).toEqual([]);
    expect(microFrontends(inc)).toEqual([]);
    expect(inc["messages"].some((m: Json) => String(m["text"]).includes("Reference"))).toBe(true);
  });

  test("several fragments are asked in parallel", async () => {
    delayed.maxInFlight = 0;
    const found = microFrontends((await load("mfe-parallel")).body);
    expect(found).toHaveLength(3);
    expect(found.every((m) => m["resolved"])).toBe(true);
    expect(hits("delayed")).toBe(3);
    // proved by overlap, not by a stopwatch
    expect(delayed.maxInFlight).toBe(3);
  });

  test("the remote gets the user's identity and the correlation id", async () => {
    await load("mfe-fast", { authorization: "Bearer alice", "X-Mateu-Correlation-Id": "corr-42" });
    expect(REQUESTS).toHaveLength(1);
    expect(REQUESTS[0]!["authorization"]).toBe("Bearer alice");
    expect(REQUESTS[0]!["x-mateu-correlation-id"]).toBe("corr-42");
  });

  test("a remote gets the identity its strategy says", async () => {
    await load("mfe-anon");
    await load("mfe-exchanged");
    expect(REQUESTS).toHaveLength(2);
    expect(REQUESTS[0]!["authorization"]).toBeUndefined();
    expect(REQUESTS[0]!["x-mateu-correlation-id"]).toBeTruthy();
    expect(REQUESTS[1]!["authorization"]).toBe("Bearer exchanged-for-exchanged");
  });

  test("a fragment cached by key is shared by callers with the same key", async () => {
    expect(texts(only((await load("mfe-cache-key", { authorization: "Bearer alice" })).body)["resolved"])).toEqual(["content for aud-A"]);
    expect(hits("cachekey")).toBe(1);
    expect(texts(only((await load("mfe-cache-key", { authorization: "Bearer alice" })).body)["resolved"])).toEqual(["content for aud-A"]);
    expect(hits("cachekey")).toBe(1);
    // another caller with the SAME key: the remote is told what the host holds and answers "yours"
    expect(texts(only((await load("mfe-cache-key", { authorization: "Bearer anna" })).body)["resolved"])).toEqual(["content for aud-A"]);
    expect(REQUESTS[1]!["x-mateu-fragment-keys"]).toBe("aud-A");
    expect(EVENTS[EVENTS.length - 1]!.outcome).toBe("FROM_CACHE");
    expect(texts(only((await load("mfe-cache-key", { authorization: "Bearer bob" })).body)["resolved"])).toEqual(["content for aud-B"]);
    expect(EVENTS[EVENTS.length - 1]!.outcome).toBe("EMBEDDED");
  });

  test("per user, shared and none caching", async () => {
    await load("mfe-cache-user", { authorization: "Bearer carol" });
    await load("mfe-cache-user", { authorization: "Bearer carol" });
    expect(hits("cacheuser")).toBe(1);
    await load("mfe-cache-user", { authorization: "Bearer dave" });
    expect(hits("cacheuser")).toBe(2);
    await load("mfe-cache-shared", { authorization: "Bearer erin" });
    await load("mfe-cache-shared", { authorization: "Bearer frank" });
    expect(hits("cacheshared")).toBe(1);
    for (let i = 0; i < 3; i++) await load("mfe-cache-none");
    expect(hits("cachenone")).toBe(3);
  });
});

describe("content slots", () => {
  test("a content slot with content is painted in the same response", async () => {
    const inc = (await load("slot-page")).body;
    const slots = microFrontends(inc);
    expect(slots).toHaveLength(1);
    expect(texts(slots[0]!["resolved"])).toEqual(["slot front-office.home.destacado"]);
    expect(slots[0]!["baseUrl"]).toBe("/_content-hub");
    const paths = REQUESTS.map((r) => r["path"]);
    expect(paths).toContain("/_content-hub/mateu/v3/sync/content-slots/front-office.home.destacado");
    expect(paths.every((p) => String(p).startsWith("/_content-hub/"))).toBe(true);
    expect(REQUESTS.every((r) => r["authorization"] === "Bearer alice")).toBe(true);
    const all = texts(inc["fragments"]);
    expect(all).toContain("Nothing yet");
    expect(all).not.toContain("No news");
    const ids = [...walk(inc["fragments"])].filter((n) => n["type"] === "ClientSide").map((n) => n["id"]);
    expect(ids).not.toContain("slot_front_office_home_vacio_sin_fallback");
    const outcomes = EVENTS.map((e) => `${e.slotKey}:${e.outcome}`);
    expect(outcomes).toContain("front-office.home.destacado:EMBEDDED");
    expect(outcomes).toContain("front-office.home.vacio:EMPTY");
  });

  test("a content slot that is down or slow paints its fallback and the screen stands", async () => {
    const started = performance.now();
    const inc = (await load("dead-slot-page")).body;
    expect(performance.now() - started).toBeLessThan(NOT_WAITED_FOR_MS);
    expect(microFrontends(inc)).toEqual([]);
    expect(texts(inc["fragments"])).toEqual(expect.arrayContaining(["Down fallback", "Slow fallback"]));
    expect(inc["messages"]).toEqual([]);
    expect(EVENTS.map((e) => e.outcome).sort()).toEqual(["ERROR", "TIMEOUT"]);
    expect(EVENTS.every((e) => e.degradedTo === "fallback")).toBe(true);
  });

  test("the slot descriptor is served only when enabled", async () => {
    expect((await load("slot-page", {}, "__content_slots__")).status).toBe(403);
    host.handler.contentSlotsDescriptorEnabled = true;
    let answer;
    try {
      answer = await load("slot-page", {}, "__content_slots__");
    } finally {
      host.handler.contentSlotsDescriptorEnabled = false;
    }
    expect(answer.status).toBe(200);
    const descriptor = answer.body["appData"]["_contentSlots"];
    expect(descriptor.version).toBe(1);
    expect(descriptor.duplicates).toEqual([]);
    const byKey = Object.fromEntries((descriptor.slots as Json[]).map((s) => [s["key"], s]));
    expect(Object.keys(byKey)).toEqual(expect.arrayContaining(["front-office.home.destacado", "front-office.home.caido", "front-office.home.lento"]));
    expect(byKey["front-office.home.lento"]).toEqual({
      key: "front-office.home.lento",
      application: "front-office",
      screen: "home",
      name: "lento",
      declaredIn: "DeadSlotPage",
      field: "lento",
      route: "dead-slot-page",
      fallback: "Slow fallback",
      description: "",
      timeoutMs: 100,
      degradeToClient: false,
    });
    expect(REQUESTS).toEqual([]);
  });

  test("an invalid slot key fails at registration", () => {
    class BadKey {
      @contentSlot({ key: "Front Office.home" }) slot: string | null = null;
    }
    expect(() => new MateuRegistry([BadKey])).toThrow(ContentSlotKeyError);
    expect(() => new MateuRegistry([BadKey])).toThrow(/application\.screen\.name/);
  });

  test("a duplicated slot key fails at registration; a shared base is not a duplicate", () => {
    class First {
      @contentSlot({ key: "app.screen.same" }) a: string | null = null;
    }
    class Second {
      @contentSlot({ key: "app.screen.same" }) b: string | null = null;
    }
    expect(() => new MateuRegistry([First, Second])).toThrow(/already used by/);
    class Child1 extends First {}
    class Child2 extends First {}
    expect([...new MateuRegistry([Child1, Child2]).contentSlots.keys()]).toEqual(["app.screen.same"]);
  });
});
