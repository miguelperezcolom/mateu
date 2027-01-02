// Every component of the catalogue can be written in code: the fluent exports and the catalogue say the same.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import * as mateu from "../src/index.js";

// what a definition file names but no screen builds as a component of its own
const NOT_FLUENT = new Set(["AppData", "AppState", "ButtonGroup", "CustomField", "Data", "FormRow", "FutureComponent", "KPI", "Partial", "State",
  // an interface a code shell answers with (uidl/app.ts)
  "AppShell"]);

const catalogue = JSON.parse(readFileSync(new URL("../../python/mateu_ui/core/authoring/resources/uidl-catalog.json", import.meta.url), "utf8")) as {
  components: { type: string }[];
};

describe("the fluent components", () => {
  test("cover the catalogue", () => {
    const missing = catalogue.components
      .map((c) => c.type)
      .filter((type) => !NOT_FLUENT.has(type))
      .filter((type) => {
        const exported = (mateu as unknown as Record<string, unknown>)[type];
        if (typeof exported !== "function") return true;
        const built = new (exported as new (props?: object) => { wireType?: string })({});
        return built instanceof mateu.Component && built.wireType !== type;
      });
    expect(missing).toEqual([]);
  });
});
