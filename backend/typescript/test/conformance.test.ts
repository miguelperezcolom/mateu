import { writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { actual, corpusCases, expected } from "./conformance/runner.js";
import { fixtures } from "./conformance/fixtures.js";

/**
 * The cases this port does not pass YET. A listed case that starts matching fails the suite until
 * it is removed (the list may only shrink); an unlisted case must match.
 */
export const KNOWN_GAPS = new Map<string, string>([
  ["wizard-accordion", "@WizardLayout ACCORDION (past steps folded above the current one) is not in this port yet"],
  ["wizard-accumulative", "@WizardLayout ACCUMULATIVE (past steps read-only above the current one) is not in this port yet"],
  ["field-suppliers", "the field supplier interfaces (label/description/style/stereotype/disabled) are not in this port yet"],
  ["page-suppliers", "the page supplier interfaces (subtitle/banners/badges/toolbar/buttons/page width/commands) are not in this port yet"],
  ["page-title", "@pageTitle / PageTitleSupplier are not in this port yet"],
  ["app-in-code-full", "the app-shell extras (widgets, code-authored shell, favicon) are not in this port yet"],
  ["app-widget-supplier", "the app-shell extras (widgets, code-authored shell, favicon) are not in this port yet"],
  ["app-widgets", "the app-shell extras (widgets, code-authored shell, favicon) are not in this port yet"],
  ["page-favicon", "the app-shell extras (widgets, code-authored shell, favicon) are not in this port yet"],
  ["audit-history", "the auditable crud (History button + versions dialog) is not in this port yet"],
  ["audit-history-dialog", "the auditable crud (History button + versions dialog) is not in this port yet"],
  ["audit-history-search", "the auditable crud (History button + versions dialog) is not in this port yet"],
  ["foldout-detail", "the Foldout record page (overview + fold-out panels) is not in this port yet"],
]);

describe("wire conformance corpus", () => {
  const report: Record<string, string> = {};
  for (const kase of corpusCases()) {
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
    for (const gap of KNOWN_GAPS.keys()) expect(all.has(gap), gap).toBe(true);
  });
  test.sequential("summary", () => {
    if (process.env["CONFORMANCE_DUMP"]) writeFileSync(`${process.env["CONFORMANCE_DUMP"]}/summary.json`, JSON.stringify(report, null, 1));
  });
});
