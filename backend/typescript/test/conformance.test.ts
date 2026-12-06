import { writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { actual, corpusCases, expected } from "./conformance/runner.js";
import { fixtures } from "./conformance/fixtures.js";

/**
 * The cases this port does not pass YET. A listed case that starts matching fails the suite until
 * it is removed (the list may only shrink); an unlisted case must match.
 */
export const KNOWN_GAPS = new Map<string, string>([
  ["app-source-no-such-role", "YAML app shells (type: AppShell) and the _appsource proxy not ported yet"],
  ["app-source-proxied", "YAML app shells (type: AppShell) and the _appsource proxy not ported yet"],
  ["collection-detail", "CollectionDetail archetype not ported yet"],
  ["collection-detail-tree", "CollectionDetail archetype not ported yet"],
  ["collection-detail-tree-view", "CollectionDetail archetype not ported yet"],
  ["definition-proxied-bulk", "the __restfetch__ proxy and sources.yaml catalogue not ported yet"],
  ["definition-proxied-listing", "the __restfetch__ proxy and sources.yaml catalogue not ported yet"],
  ["fluent-crudl-options", "the fluent Listing component not ported yet"],
  ["island-data", "embedded views (islands) not ported yet"],
  ["more-components", "the long tail of fluent components (boards, carousels, menus, grid, chat…) not ported yet"],
  ["multilingual-field", "multilingual fields not ported yet"],
  ["page-back-link-chain", "back-link chains across a route chain (RouteEntrySupplier) not ported yet"],
  ["page-back-link-chain-nested", "back-link chains across a route chain (RouteEntrySupplier) not ported yet"],
  ["page-back-link-code-shell", "back-link chains across a route chain (RouteEntrySupplier) not ported yet"],
  ["routed-tabs-crud-listing", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-crud-new", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-crud-search", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-deep-link", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-default-child", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-hidden-tab", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-key-in-url", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-keys", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-master", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-master-on-tab", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-segment-tab", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["routed-tabs-tab", "routed tabs (record masters, route chains, feature flags) not ported yet"],
  ["subresource-inline-trap", "@subresource sub-listings not ported yet"],
  ["subresource-listing", "@subresource sub-listings not ported yet"],
  ["subresource-only", "@subresource sub-listings not ported yet"],
  ["subresource-page", "@subresource sub-listings not ported yet"],
  ["subresource-search", "@subresource sub-listings not ported yet"],
  ["yaml-environment", "sources.yaml environments not ported yet"],
  ["yaml-field-types", "types.yaml field types not ported yet"],
  ["yaml-template", "page templates (template: on a Form) not ported yet"],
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
