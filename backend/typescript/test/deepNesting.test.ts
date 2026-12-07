// Deep nesting (design/backoffice-components.md A4 + A6): the server-side tab path rule against the
// shared corpus (conformance/client/tab-paths.json, `selected`), and nested forms at any depth —
// single-dash field ids, actions advertised and dispatched by walking the path, a level's own grid
// selection. The .NET TabPathsCorpusTests / Python test_tab_paths.py + test_nested_forms twins.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { selectedTabIndex } from "../src/core/routedTabs.js";
import { type ActionRequest, listOf, Message, title, toolbar, ui } from "../src/index.js";

type Case = { name: string; path: string; ancestors: (string | null)[]; keys: (string | null)[]; expected: number };
const corpus = JSON.parse(readFileSync(new URL("../../../conformance/client/tab-paths.json", import.meta.url), "utf8")) as { selected: Case[] };

describe("tab paths (conformance/client/tab-paths.json)", () => {
  test("the corpus has cases", () => expect(corpus.selected.length).toBeGreaterThan(0));
  for (const c of corpus.selected) {
    test(c.name, () => expect(selectedTabIndex(c.path, c.ancestors, c.keys)).toBe(c.expected));
  }
});

class DeepRow {
  code = "";
}

class DeepLevel {
  season = "High";
  @listOf(DeepRow) rows: DeepRow[] = [];

  @toolbar()
  apply(request: ActionRequest): Message {
    const picked = request.selectedRowsOf("rows", DeepRow).map((r) => r.code);
    return new Message(`applied:${picked.join(",")}:${this.season}`);
  }

  secret(): string {
    return "no";
  }
}

class DeepMiddle {
  level = new DeepLevel();
}

@ui("/deep-nesting")
@title("Deep")
class DeepHost {
  middle = new DeepMiddle();
}

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function sync(rq: J): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([DeepHost]));
  return (await withRequest({}, () => handler.handle({ serverSideType: typeName(DeepHost), ...rq }))) as J;
}

function fieldIds(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => fieldIds(n, out));
  else if (node && typeof node === "object") {
    const n = node as J;
    if (n["type"] === "FormField" && typeof n["fieldId"] === "string") out.push(n["fieldId"]);
    Object.values(n).forEach((v) => fieldIds(v, out));
  }
  return out;
}

const texts = (inc: J) => ((inc["messages"] as J[]) ?? []).map((m) => m["text"]);

describe("nested forms at any depth", () => {
  test("a level two forms deep names its fields with single dashes and advertises its actions", async () => {
    const inc = await sync({});
    expect(fieldIds(inc)).toContain("middle-level-season");
    const ids = ((inc["fragments"][0]["component"]["actions"] as J[]) ?? []).map((a) => a["id"]);
    expect(ids).toContain("nested-form-action-middle-level-apply");
    expect(ids).toContain("nested-form-action-middle-level-rows_create");
  });

  for (const actionId of ["nested-form-action-middle-level-apply", "nested-form-action-middle--level-apply"]) {
    test(`a deep action runs on its level with its own grid's selection (${actionId})`, async () => {
      const inc = await sync({
        actionId,
        componentState: {
          "middle-level-season": "Low",
          "middle-level-rows_selected_items": [{ code: "NRF" }],
          rows_selected_items: [{ code: "WRONG" }],
        },
      });
      expect(texts(inc)).toEqual(["applied:NRF:Low"]);
    });
  }

  test("a deep action falls back to the grid's bare name", async () => {
    const inc = await sync({ actionId: "nested-form-action-middle-level-apply", componentState: { rows_selected_items: [{ code: "A" }] } });
    expect(texts(inc)).toEqual(["applied:A:High"]);
  });

  for (const actionId of ["nested-form-action-middle-nobody-apply", "nested-form-action-middle-level-secret", "nested-form-action-nobody-level-apply"]) {
    test(`a deep path naming no field (or an unadvertised method) is refused (${actionId})`, async () => {
      await expect(sync({ actionId })).rejects.toMatchObject({ name: "MateuForbiddenException" });
    });
  }
});
