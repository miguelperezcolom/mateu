import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { MAX_EVENTS_PER_BODY, normalizeRum, normalizeRumText, SeriesGuard, DEFAULT_MAX_SERIES } from "../src/core/rum.js";

/** The shared RUM ingestion corpus (conformance/rum/ingest.json): body → status, measurements, spans. */
const CORPUS = resolve(dirname(fileURLToPath(import.meta.url)), "../../../conformance/rum/ingest.json");

type Kase = {
  name: string;
  body?: unknown;
  bodyText?: string;
  config?: { maxSeries?: number };
  expect: {
    status: number;
    measurements: { instrument: string; value: number; attributes: Record<string, string>; traceId?: string }[];
    spans: { name: string; traceId: string; parentSpanId: string; durationMs: number }[];
  };
};

const corpus = JSON.parse(readFileSync(CORPUS, "utf8")) as { maxEventsPerBody: number; cases: Kase[] };
const NOW = 1766400000500;

describe("RUM ingestion corpus", () => {
  test("the events cap is the corpus'", () => {
    expect(MAX_EVENTS_PER_BODY).toBe(corpus.maxEventsPerBody);
  });

  for (const kase of corpus.cases) {
    test(kase.name, () => {
      const guard = new SeriesGuard(kase.config?.maxSeries ?? DEFAULT_MAX_SERIES);
      const result = kase.bodyText !== undefined ? normalizeRumText(kase.bodyText, guard, NOW) : normalizeRumText(JSON.stringify(kase.body), guard, NOW);
      expect(result.status).toBe(kase.expect.status);
      expect(result.measurements.length).toBe(kase.expect.measurements.length);
      kase.expect.measurements.forEach((want, i) => {
        const got = result.measurements[i]!;
        expect(got.instrument, `#${i} instrument`).toBe(want.instrument);
        expect(Math.abs(got.value - want.value), `#${i} value ${got.value} vs ${want.value}`).toBeLessThan(1e-9);
        expect(got.attributes, `#${i} attributes`).toEqual(want.attributes);
        expect(Object.keys(got.attributes), `#${i} attribute order`).toEqual(Object.keys(want.attributes));
        expect(got.traceId, `#${i} traceId`).toBe(want.traceId);
      });
      expect(result.spans.map((s) => ({ name: s.name, traceId: s.traceId, parentSpanId: s.parentSpanId, durationMs: s.durationMillis }))).toEqual(kase.expect.spans);
      // an already parsed body (a host body parser) comes to the same
      if (kase.bodyText === undefined) expect(normalizeRum(kase.body, new SeriesGuard(kase.config?.maxSeries ?? DEFAULT_MAX_SERIES), NOW)).toEqual(result);
    });
  }

  test("only the first 50 events of a body count", () => {
    const events = Array.from({ length: 60 }, () => ({ t: "longtask", route: "/", value: 60 }));
    expect(normalizeRum({ renderer: "vaadin", events }, new SeriesGuard(10), NOW).measurements).toHaveLength(50);
  });

  test("booleans, strings, NaN-likes and negatives are not numbers", () => {
    const events = [true, "60", -1, null, [60], { v: 60 }].map((value) => ({ t: "longtask", route: "/", value }));
    expect(normalizeRum({ renderer: "vaadin", events }, new SeriesGuard(10), NOW).measurements).toHaveLength(0);
    expect(normalizeRumText('{"events":[{"t":"longtask","value":1e400}]}', new SeriesGuard(10), NOW).measurements).toHaveLength(0);
  });

  test("a span starts at the report's start, else ends now", () => {
    const tp = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    const near = normalizeRum({ events: [{ t: "action", action: "a", total: 100.4, network: 60.6, start: NOW - 1000, traceparent: tp, outcome: "error" }] }, new SeriesGuard(10), NOW);
    expect(near.spans[0]).toMatchObject({ startEpochMillis: NOW - 1000, durationMillis: 100, attributes: { "mateu.rum.network_ms": 61, "mateu.outcome": "error", "mateu.renderer": "_other" } });
    expect(near.spans[0]!.attributes["mateu.rum.render_ms"]).toBeUndefined();
    const far = normalizeRum({ events: [{ t: "action", action: "a", total: 100, start: 0, traceparent: tp }] }, new SeriesGuard(10), NOW);
    expect(far.spans[0]!.startEpochMillis).toBe(NOW - 100);
    expect(far.measurements[0]).toMatchObject({ traceId: "4bf92f3577b34da6a3ce929d0e0e4736", parentSpanId: "00f067aa0ba902b7" });
  });
});
