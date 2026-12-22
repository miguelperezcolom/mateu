import { afterEach, describe, expect, test } from "vitest";
import { MateuHttp } from "../src/index.js";
import * as observability from "../src/core/observability.js";
import { resetRum, rumSettings, formatRate } from "../src/core/rum.js";
import { HelloForm, SYNC_BODY } from "./http/fixture.js";

const quiet = { error: () => {}, warn: () => {} };
const json = { "content-type": "application/json" };
const PATH = "/mateu/v3/client-metrics";
const REPORT = JSON.stringify({ v: 1, renderer: "vaadin", events: [{ t: "longtask", route: "/", value: 60 }] });
const TP = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

function mateu(options = {}) {
  return new MateuHttp([HelloForm], { logger: quiet, ...options });
}

afterEach(() => {
  resetRum();
  observability.setOpenTelemetry(null);
});

describe("RUM endpoint", () => {
  test("off by default: 404, and no X-Mateu-Rum on any answer", async () => {
    const http = mateu();
    const out = await http.handle({ method: "POST", path: PATH, headers: json, body: REPORT });
    expect(out.status).toBe(404);
    expect(out.headers["X-Mateu-Rum"]).toBeUndefined();
    const sync = await http.handle({ method: "POST", path: "/mateu/v3/sync/hello", headers: json, body: SYNC_BODY });
    expect(sync.headers["X-Mateu-Rum"]).toBeUndefined();
  });

  test("on: every Mateu answer carries the header, and a report is 204", async () => {
    const http = mateu({ rum: { enabled: true } });
    const sync = await http.handle({ method: "POST", path: "/mateu/v3/sync/hello", headers: json, body: SYNC_BODY });
    expect(sync.headers["X-Mateu-Rum"]).toBe("sample=0.1;traces=1");
    const out = await http.handle({ method: "POST", path: PATH, headers: json, body: REPORT });
    expect(out.status).toBe(204);
    expect(out.headers["X-Mateu-Rum"]).toBe("sample=0.1;traces=1");
    const refused = await http.handle({ method: "POST", path: PATH, headers: json, body: "{\"events\": [" });
    expect(refused.status).toBe(400);
    expect(refused.headers["X-Mateu-Rum"]).toBe("sample=0.1;traces=1");
    expect((await http.handle({ method: "POST", path: PATH, headers: json, body: "" })).status).toBe(400);
    expect((await http.handle({ method: "GET", path: PATH, headers: {} })).status).toBe(405);
  });

  test("served under any base URL, and a parsed or byte body is accepted", async () => {
    const http = mateu({ rum: { enabled: true, sampleRate: 1, tracePropagation: false } });
    for (const path of ["/shop/mateu/v3/client-metrics", "/admin/ui/mateu/v3/client-metrics"]) {
      const out = await http.handle({ method: "POST", path, headers: { "content-type": "text/plain" }, body: Buffer.from(REPORT) });
      expect(out.status, path).toBe(204);
      expect(out.headers["X-Mateu-Rum"]).toBe("sample=1;traces=0");
    }
    expect((await http.handle({ method: "POST", path: PATH, headers: json, body: JSON.parse(REPORT) })).status).toBe(204);
  });

  test("a body above 16 KiB is 413", async () => {
    const http = mateu({ rum: { enabled: true } });
    const big = JSON.stringify({ renderer: "vaadin", events: [], pad: "x".repeat(17 * 1024) });
    expect((await http.handle({ method: "POST", path: PATH, headers: json, body: big })).status).toBe(413);
    expect((await http.handle({ method: "POST", path: PATH, headers: json, body: JSON.parse(big) })).status).toBe(413);
  });

  test("past the client's measurements per minute: 429, the rest dropped; another client is unaffected; a new minute resets", async () => {
    const records: unknown[] = [];
    observability.setOpenTelemetry(fakeOtel(records, []));
    const http = mateu({ rum: { enabled: true, maxMeasurementsPerMinute: 4 } });
    let now = 1_000_000;
    http.rumClock = () => now;
    const three = JSON.stringify({ renderer: "vaadin", events: [1, 2, 3].map((v) => ({ t: "longtask", route: "/", value: v })) });
    const send = (user?: string) => http.handle({ method: "POST", path: PATH, headers: json, body: three, principal: user ? { name: user } : null, remoteAddress: "10.0.0.1" });
    expect((await send("ana")).status).toBe(204);
    expect((await send("ana")).status).toBe(429);
    expect(records).toHaveLength(4);
    expect((await send("bob")).status).toBe(204);
    expect((await send()).status).toBe(204); // anonymous: keyed on the address
    now += 60_000;
    expect((await send("ana")).status).toBe(204);
  });

  test("CORS exposes X-Mateu-Rum when on", async () => {
    const origin = "https://app.example";
    const on = await mateu({ rum: { enabled: true }, corsOrigins: [origin] }).handle({ method: "POST", path: PATH, headers: { ...json, origin }, body: REPORT });
    expect(on.headers["Access-Control-Expose-Headers"]).toBe("X-Mateu-Correlation-Id, X-Mateu-Build, X-Mateu-Rum");
    const off = await mateu({ corsOrigins: [origin] }).handle({ method: "POST", path: "/mateu/v3/sync/hello", headers: { ...json, origin }, body: SYNC_BODY });
    expect(off.headers["Access-Control-Expose-Headers"]).toBe("X-Mateu-Correlation-Id, X-Mateu-Build");
  });

  test("settings: options win over env, env over defaults; the rate is clamped and formatted", () => {
    expect(rumSettings({}, {})).toEqual({ enabled: false, sampleRate: 0.1, tracePropagation: true, spans: true, maxMeasurementsPerMinute: 600, maxSeries: 500 });
    const env = { MATEU_RUM_ENABLED: "true", MATEU_RUM_SAMPLE_RATE: "0.25", MATEU_RUM_TRACE_PROPAGATION: "false", MATEU_RUM_SPANS: "no", MATEU_RUM_MAX_MEASUREMENTS_PER_MINUTE: "50", MATEU_RUM_MAX_SERIES: "7" };
    expect(rumSettings({}, env)).toEqual({ enabled: true, sampleRate: 0.25, tracePropagation: false, spans: false, maxMeasurementsPerMinute: 50, maxSeries: 7 });
    expect(rumSettings({ enabled: false, sampleRate: 3 }, env)).toMatchObject({ enabled: false, sampleRate: 1 });
    expect(rumSettings({}, { MATEU_RUM_SAMPLE_RATE: "abc" }).sampleRate).toBe(0.1);
    expect([0.1, 1, 0, 0.0125, 0.33333].map(formatRate)).toEqual(["0.1", "1", "0", "0.0125", "0.3333"]);
  });
});

type Recorded = { instrument: string; value: number; attributes: Record<string, unknown>; ctx: unknown };
type SpanRec = { name: string; options: Record<string, unknown>; ctx: unknown; end?: unknown; status?: number };

function fakeOtel(records: unknown[], spans: SpanRec[], histograms: Record<string, Record<string, unknown>> = {}) {
  const ROOT = { root: true };
  return {
    ROOT_CONTEXT: ROOT,
    trace: {
      getTracer: () => ({
        startSpan: (name: string, options: Record<string, unknown>, ctx: unknown) => {
          const s: SpanRec = { name, options, ctx };
          spans.push(s);
          return { setAttribute: () => {}, setStatus: (st: { code: number }) => (s.status = st.code), updateName: () => {}, end: (t: unknown) => (s.end = t), spanContext: () => ({ traceId: "t", spanId: "s" }) };
        },
      }),
      getSpan: () => undefined,
      setSpan: (c: unknown) => c,
      setSpanContext: (ctx: unknown, sc: unknown) => ({ parent: ctx, spanContext: sc }),
    },
    metrics: {
      getMeter: () => ({
        createHistogram: (instrument: string, options: Record<string, unknown>) => {
          histograms[instrument] = options;
          return { record: (value: number, attributes: Record<string, unknown>, ctx: unknown) => records.push({ instrument, value, attributes, ctx } satisfies Recorded) };
        },
        createCounter: () => ({ add: () => {} }),
      }),
    },
    context: { active: () => ({ active: true }) },
    propagation: { extract: (c: unknown) => c },
    SpanKind: { SERVER: 1, INTERNAL: 0, CLIENT: 2 },
    SpanStatusCode: { ERROR: 2 },
  };
}

describe("RUM recording", () => {
  const report = JSON.stringify({
    v: 1,
    renderer: "vaadin",
    events: [
      { t: "action", route: "/orders/42", action: "save", total: 412, network: 288, render: 124, outcome: "error", start: 1766400000123, traceparent: TP },
      { t: "vital", name: "CLS", value: 0.04, route: "/orders" },
    ],
  });

  test("histograms in the remote trace's context, with bucket advice; a CLIENT span child of the browser span", async () => {
    const records: Recorded[] = [];
    const spans: SpanRec[] = [];
    const histograms: Record<string, Record<string, unknown>> = {};
    observability.setOpenTelemetry(fakeOtel(records, spans, histograms));
    const http = mateu({ rum: { enabled: true } });
    http.rumClock = () => 1766400000500;
    expect((await http.handle({ method: "POST", path: PATH, headers: json, body: report })).status).toBe(204);
    expect(records.map((r) => [r.instrument, r.value])).toEqual([
      ["mateu.rum.action.duration", 0.412],
      ["mateu.rum.action.duration", 0.288],
      ["mateu.rum.action.duration", 0.124],
      ["mateu.rum.cls", 0.04],
    ]);
    const remote = { parent: { root: true }, spanContext: { traceId: "4bf92f3577b34da6a3ce929d0e0e4736", spanId: "00f067aa0ba902b7", traceFlags: 1, isRemote: true } };
    expect(records[0]!.ctx).toEqual(remote);
    expect(records[0]!.attributes).toEqual({ "mateu.route.template": "/orders/:id", "mateu.action": "save", "mateu.renderer": "vaadin", "mateu.rum.phase": "total", "mateu.outcome": "error" });
    expect(records[3]!.ctx).toEqual({ root: true });
    expect(histograms["mateu.rum.action.duration"]).toMatchObject({ unit: "s", advice: { explicitBucketBoundaries: observability.RUM_SECONDS_BUCKETS } });
    expect(histograms["mateu.rum.cls"]).toMatchObject({ unit: "1", advice: { explicitBucketBoundaries: observability.RUM_CLS_BUCKETS } });
    expect(spans).toHaveLength(1);
    expect(spans[0]!.name).toBe("mateu.rum save /orders/:id");
    expect(spans[0]!.ctx).toEqual(remote);
    expect(spans[0]!.options).toMatchObject({ kind: 2, startTime: new Date(1766400000123), attributes: { "mateu.rum.network_ms": 288, "mateu.rum.render_ms": 124, "mateu.renderer": "vaadin", "mateu.outcome": "error" } });
    expect(spans[0]!.end).toEqual(new Date(1766400000123 + 412));
    expect(spans[0]!.status).toBe(2);
  });

  test("spans: false records the histograms only; MATEU_TELEMETRY_ENABLED=false records nothing but still answers 204", async () => {
    const records: Recorded[] = [];
    const spans: SpanRec[] = [];
    observability.setOpenTelemetry(fakeOtel(records, spans));
    expect((await mateu({ rum: { enabled: true, spans: false } }).handle({ method: "POST", path: PATH, headers: json, body: report })).status).toBe(204);
    expect(records).toHaveLength(4);
    expect(spans).toHaveLength(0);
    const before = process.env["MATEU_TELEMETRY_ENABLED"];
    process.env["MATEU_TELEMETRY_ENABLED"] = "false";
    try {
      resetRum();
      expect((await mateu({ rum: { enabled: true } }).handle({ method: "POST", path: PATH, headers: json, body: report })).status).toBe(204);
      expect(records).toHaveLength(4);
    } finally {
      if (before === undefined) delete process.env["MATEU_TELEMETRY_ENABLED"];
      else process.env["MATEU_TELEMETRY_ENABLED"] = before;
    }
  });

  test("without OpenTelemetry the endpoint still answers 204", async () => {
    observability.setOpenTelemetry(null);
    expect((await mateu({ rum: { enabled: true } }).handle({ method: "POST", path: PATH, headers: json, body: report })).status).toBe(204);
  });
});
