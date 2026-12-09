// The app event stream (`_live-updates`), the idle keep-alive and request observability — the
// TypeScript mirror of Python's test_e2_patterns (live header values / idle session) and
// test_observability.py.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import * as observability from "../src/core/observability.js";
import { action, app, button, Crud, LiveHeaderValues, MateuHttp, Message, ui, UserFacingException, type ActionAuditEvent } from "../src/index.js";
import { LIVE_UPDATES } from "../src/http/server.js";

let keptAlive = 0;

@ui("/live")
@app("Live", { liveUpdates: true, idleTimeoutMinutes: 15, idleWarningSeconds: 90 })
class LiveApp {
  keepAlive(): void {
    keptAlive++;
  }
}

@ui("/obs")
class ObservedForm {
  @button()
  ok(): Message {
    return new Message("ok");
  }
  @action()
  refuse(): never {
    throw new UserFacingException("No");
  }
  @action()
  boom(): never {
    throw new Error("db down");
  }
}

class Product {
  id = "";
  name = "";
}
const STORE = new Map<string, Product>();

@ui("/obs-products")
class Products extends Crud(Product) {
  fetch(): Product[] {
    return [...STORE.values()];
  }
  get(id: string): Product | undefined {
    return STORE.get(id);
  }
  save(p: Product): void {
    STORE.set(p.id, p);
  }
  delete(id: string): void {
    STORE.delete(id);
  }
}

const quiet = { error: () => {}, warn: () => {} };
const json = { "content-type": "application/json" };
type J = Record<string, unknown>;

function post(mateu: MateuHttp, kind: "sync" | "sse", route: string, body: J) {
  return mateu.handle({ method: "POST", path: `/mateu/v3/${kind}${route}`, headers: json, body: JSON.stringify(body) });
}

describe("live updates", () => {
  const saved = { ...LIVE_UPDATES };
  beforeEach(() => LiveHeaderValues.reset());
  afterEach(() => Object.assign(LIVE_UPDATES, saved));

  test("the app says it is live and declares its idle session", async () => {
    const out = await post(new MateuHttp([LiveApp], { logger: quiet }), "sync", "/live", { route: "/live", consumedRoute: "_empty", actionId: "", componentState: {} });
    const text = String(out.body);
    expect(text).toContain('"liveUpdates":true');
    expect(text).toContain('"idleSession":{"timeoutSeconds":900,"warningSeconds":90,"signOutUrl":"/live","keepAliveActionId":"_keep-alive"}');
  });

  test("_keep-alive answers an empty increment and calls the app's keepAlive", async () => {
    keptAlive = 0;
    const out = await post(new MateuHttp([LiveApp], { logger: quiet }), "sync", "/live", { route: "/live", actionId: "_keep-alive", serverSideType: "LiveApp" });
    expect(JSON.parse(String(out.body)).commands).toEqual([]);
    expect(keptAlive).toBe(1);
  });

  test("the stream sends the published values first, then each publish, a heartbeat, and ends", async () => {
    LIVE_UPDATES.heartbeatSeconds = 0.05;
    LIVE_UPDATES.maxSeconds = 0.3;
    LiveHeaderValues.publish("businessDate", "2026-12-08");
    const out = await post(new MateuHttp([LiveApp], { logger: quiet }), "sse", "/live", { route: "/live", actionId: "_live-updates", serverSideType: "LiveApp" });
    expect(out.headers["Content-Type"]).toContain("text/event-stream");
    const it = (out.body as AsyncIterable<string>)[Symbol.asyncIterator]();
    const event = async () => JSON.parse(((await it.next()).value as string).slice(6)) as J;
    expect((await event())["commands"]).toMatchObject([{ type: "UpdateHeaderValue", data: { id: "businessDate", value: "2026-12-08" } }]);
    setTimeout(() => LiveHeaderValues.publish("businessDate", "2026-12-09"), 5);
    expect(((await event())["commands"] as J[])[0]!["data"]).toEqual({ id: "businessDate", value: "2026-12-09" });
    expect((await event())["commands"]).toEqual([]); // heartbeat
    let rest = 0;
    for (;;) {
      const n = await it.next();
      if (n.done) break;
      rest++;
    }
    expect(rest).toBeLessThan(10);
  });

  test("a stream the client closes stops listening", async () => {
    const out = await post(new MateuHttp([LiveApp], { logger: quiet }), "sse", "/live", { route: "/live", actionId: "_live-updates", serverSideType: "LiveApp" });
    const it = (out.body as AsyncIterable<string>)[Symbol.asyncIterator]();
    await it.next();
    await it.return!();
    expect(() => LiveHeaderValues.publish("x", "y")).not.toThrow();
    expect((await it.next()).done).toBe(true);
  });
});

describe("observability", () => {
  const heard: ActionAuditEvent[] = [];
  const listener = { onAction: (e: ActionAuditEvent) => heard.push(e) };
  const mateu = () => new MateuHttp([ObservedForm, Products], { logger: quiet, auditListeners: [listener] });
  beforeEach(() => {
    heard.length = 0;
    STORE.clear();
    observability.resetSeries();
  });

  test("a listener hears each request with its outcome, never its values", async () => {
    await post(mateu(), "sync", "/obs", { route: "/obs", actionId: "ok", serverSideType: "ObservedForm", componentState: { secret: "s3cr3t" } });
    await post(mateu(), "sync", "/obs", { route: "/obs", actionId: "refuse", serverSideType: "ObservedForm" });
    await post(mateu(), "sync", "/obs", { route: "/obs", actionId: "boom", serverSideType: "ObservedForm" });
    await post(mateu(), "sync", "/obs", { route: "/obs", actionId: "nope", serverSideType: "ObservedForm" });
    await post(mateu(), "sync", "/missing", { route: "/missing", actionId: "" });
    expect(heard.map((e) => e.outcome)).toEqual(["ok", "user_error", "error", "forbidden", "not_found"]);
    expect(heard[0]).toMatchObject({ route: "/obs", actionId: "ok", view: "ObservedForm", reservedAction: false, caller: null });
    expect(heard[2]!.errorReference).toMatch(/^[0-9a-f]{12}$/);
    expect(JSON.stringify(heard)).not.toContain("s3cr3t");
  });

  test("a crud save names the record it acted on", async () => {
    STORE.set("P-002", Object.assign(new Product(), { id: "P-002", name: "Pen" }));
    await post(mateu(), "sync", "/obs-products/P-002/edit", { route: "/obs-products/P-002/edit", actionId: "save", serverSideType: "Products", componentState: { id: "P-002", name: "Pencil" } });
    const save = heard[heard.length - 1]!;
    expect(save.outcome).toBe("ok");
    expect(save.recordIds).toEqual(["P-002"]);
    expect(STORE.get("P-002")!.name).toBe("Pencil");
  });

  test("a listener that throws never fails the request", async () => {
    const out = await new MateuHttp([ObservedForm], { logger: quiet, auditListeners: [{ onAction: () => { throw new Error("x"); } }] }).handle({
      method: "POST",
      path: "/mateu/v3/sync/obs",
      headers: json,
      body: JSON.stringify({ route: "/obs", actionId: "ok", serverSideType: "ObservedForm" }),
    });
    expect(out.status).toBe(200);
  });

  test("route templates and metric keys keep cardinality low", () => {
    expect(observability.routeTemplate("/orders/12345/edit")).toBe("/orders/:id/edit");
    expect(observability.routeTemplate("/products/P-002", ["P-002"])).toBe("/products/:id");
    expect(observability.routeTemplate("_empty")).toBe("/");
    expect(observability.metricKey("/x", "save", "forbidden")).toEqual(["_other", "_other"]);
    expect(observability.metricKey("/x", "", "ok")).toEqual(["/x", "__load__"]);
    for (let i = 0; i < observability.MAX_SERIES + 5; i++) observability.metricKey(`/r${i}`, "a", "ok");
    expect(observability.metricKey("/new-one", "a", "ok")).toEqual(["_other", "_other"]);
  });

  test("with an OpenTelemetry API the request is one span named after its action and route template", async () => {
    const spans: { name: string; attributes: J; ended: boolean; status?: number }[] = [];
    const records: [number, J][] = [];
    const fake = {
      trace: {
        getTracer: () => ({
          startSpan: (name: string, options: { attributes: J }) => {
            const s = { name, attributes: { ...options.attributes }, ended: false, status: undefined as number | undefined };
            spans.push(s);
            return {
              setAttribute: (k: string, v: unknown) => (s.attributes[k] = v),
              setStatus: (st: { code: number }) => (s.status = st.code),
              updateName: (n: string) => (s.name = n),
              end: () => (s.ended = true),
              spanContext: () => ({ traceId: "t", spanId: "s" }),
            };
          },
        }),
        getSpan: () => undefined,
        setSpan: (c: unknown) => c,
      },
      metrics: { getMeter: () => ({ createHistogram: () => ({ record: (v: number, a: J) => records.push([v, a]) }), createCounter: () => ({ add: () => {} }) }) },
      context: { active: () => ({}) },
      propagation: { extract: (c: unknown) => c },
      SpanKind: { SERVER: 1, INTERNAL: 0, CLIENT: 2 },
      SpanStatusCode: { ERROR: 2 },
    };
    observability.setOpenTelemetry(fake);
    try {
      await post(mateu(), "sync", "/obs", { route: "/obs", actionId: "boom", serverSideType: "ObservedForm" });
      expect(spans[0]).toMatchObject({ name: "mateu boom /obs", ended: true, status: 2 });
      expect(spans[0]!.attributes).toMatchObject({ "mateu.route.template": "/obs", "mateu.action": "boom", "mateu.outcome": "error", "mateu.view": "ObservedForm" });
      expect(records[0]![1]).toEqual({ "mateu.route.template": "/obs", "mateu.action": "boom", "mateu.outcome": "error" });
    } finally {
      observability.setOpenTelemetry(null);
    }
  });
});
