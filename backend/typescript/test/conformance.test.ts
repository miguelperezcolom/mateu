import { writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { actual, corpusCases, expected } from "./conformance/runner.js";
import { fixtures } from "./conformance/fixtures.js";

/**
 * The cases this port does not pass YET. A listed case that starts matching fails the suite until
 * it is removed (the list may only shrink); an unlisted case must match.
 */
export const KNOWN_GAPS = new Map<string, string>([
]);

/** The cases of a feature this port does not have yet (parts and columns that load after the page: not ported yet): each is reported as todo. */
const PENDING = new Set([
  // row buttons (ColumnAction) in a list's rows: not ported yet
  "form-grid-row-action",
  "deferred-card",
  "deferred-column",
  "deferred-column-batch",
  "deferred-column-stale",
  "deferred-hidden",
  "deferred-yaml-page",
]);

describe("wire conformance corpus", () => {
  const report: Record<string, string> = {};
  for (const kase of corpusCases()) {
    if (PENDING.has(kase)) {
      report[kase] = "pending";
      test.todo(kase);
      continue;
    }
    test(kase, async () => {
      let ok = false;
      let mine: unknown = undefined;
      try {
        if (kase in fixtures.cases) {
          mine = await actual(fixtures, kase);
          ok = JSON.stringify(mine) === JSON.stringify(expected(kase));
        }
      } catch (e) {
        mine = { error: String(e), stack: (e as Error).stack };
      }
      report[kase] = ok ? "pass" : "fail";
      if (process.env["CONFORMANCE_DUMP"] && !ok && mine !== undefined) {
        writeFileSync(`${process.env["CONFORMANCE_DUMP"]}/${kase}.actual.json`, JSON.stringify(mine, null, 2));
        writeFileSync(`${process.env["CONFORMANCE_DUMP"]}/${kase}.expected.json`, JSON.stringify(expected(kase), null, 2));
      }
      if (KNOWN_GAPS.has(kase)) expect(ok, `'${kase}' now matches: remove it from KNOWN_GAPS`).toBe(false);
      else expect(mine).toEqual(expected(kase));
    });
  }
  test("the gap list names only real cases", () => {
    const all = new Set(corpusCases());
    for (const kase of PENDING) {
      expect(all.has(kase), kase).toBe(true);
      expect(kase in fixtures.cases, `'${kase}' is ported: take it out of PENDING`).toBe(false);
    }
    for (const gap of KNOWN_GAPS.keys()) expect(all.has(gap), gap).toBe(true);
  });
  test.sequential("summary", () => {
    if (process.env["CONFORMANCE_DUMP"]) writeFileSync(`${process.env["CONFORMANCE_DUMP"]}/summary.json`, JSON.stringify(report, null, 1));
  });
});
