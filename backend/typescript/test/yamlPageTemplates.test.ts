// Page templates in YAML — `template:` on a `type: Form`: each fixture of Java's PageTemplateSyncTest
// (backend/shared/core/src/test/resources/specs/ui) served by the TypeScript YAML loader must equal
// the Java golden the browser expander is pinned by, normalised like the conformance corpus (the
// .NET and Python ports run the same), plus the other definition goldens of the expander the YAML
// loader shares (display-gallery and page-header-switcher-source pin Java-only behaviours). The
// layout code is the expander's own (a pinned copy).
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { normalise } from "./conformance/normalise.js";

const here = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(here, "../../..");
const SPECS = join(REPO, "backend/shared/core/src/test/resources/specs/ui");
const EXPANDER = join(REPO, "frontend/web/monorepo/libs/mateu/src/mateu/ui/infra/expander");
const FIXTURES = [
  "item-overview-page", "item-overview-photo", "welcome-page", "dashboard-page", "general-overview-page", "collection-detail-page",
  "collection-detail-empty", "foldout-page", "multimedia-page", "create-edit-page", "guided-process-page", "data-management-page",
  "hero-search-page", "message-page", "about", "card", "page-header-extras", "read-listing",
  "template-card-title", "template-foldout", "template-form-header", "template-scoreboard", "template-tabs",
];

async function served(name: string): Promise<Record<string, unknown>> {
  const dir = mkdtempSync(join(tmpdir(), "mateu-tpl-"));
  copyFileSync(join(SPECS, `${name}.yaml`), join(dir, `${name}.yaml`));
  const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: dir });
  const inc = await withRequest({}, () => handler.handle({ route: name }));
  return JSON.parse(JSON.stringify(((inc["fragments"] as Record<string, unknown>[])[0]!)["component"]));
}

describe("YAML definitions vs the Java goldens", () => {
  for (const name of FIXTURES) {
    test(name, async () => {
      const golden = JSON.parse(readFileSync(join(EXPANDER, "__fixtures__", `${name}.golden.json`), "utf8"));
      const mine = normalise(await served(name));
      const theirs = normalise(golden.fragments[0].component);
      if (process.env["TPL_DUMP"]) {
        writeFileSync(join(process.env["TPL_DUMP"], `${name}.actual.json`), JSON.stringify(mine, null, 1));
        writeFileSync(join(process.env["TPL_DUMP"], `${name}.expected.json`), JSON.stringify(theirs, null, 1));
      }
      expect(mine).toEqual(theirs);
    });
  }

  test("the page header is the expander's own (pageHeader.ts, byte-equal)", () => {
    expect(readFileSync(join(here, "../src/core/pageHeader.ts"), "utf8")).toBe(readFileSync(join(EXPANDER, "pageHeader.ts"), "utf8"));
  });

  test("the layout is the expander's own (pageTemplates.ts copied but for its import)", () => {
    const strip = (s: string) => s.split("\n").filter((l) => !l.includes("FluentNode = ") && !l.startsWith("import type { FluentNode }")).join("\n");
    expect(strip(readFileSync(join(here, "../src/core/pageTemplates.ts"), "utf8"))).toBe(strip(readFileSync(join(EXPANDER, "pageTemplates.ts"), "utf8")));
  });
});
