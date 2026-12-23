// The TypeScript half of `conformance/client/enabled-when.json`: over an empty, a missing or a wrong value the
// server says of a condition what the renderers' own evaluator says.
import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { ensureEnabled } from "../src/core/actionEnablement.js";
import { button, UserFacingException } from "../src/index.js";
import { methodMarkers } from "../src/core/reflection.js";

type J = Record<string, any>;
const SPEC = JSON.parse(readFileSync(new URL("../../../conformance/client/enabled-when.json", import.meta.url), "utf8")) as J;

const pageOf = (enabledWhen: string): object => {
  class Page {
    @button("Pay", { enabledWhen }) pay(): void {}
  }
  return new Page();
};
const runs = (page: object, state: J): boolean => {
  try {
    ensureEnabled(page, methodMarkers(page.constructor, "pay"), "pay", { serverSideType: "Page", actionId: "pay", componentState: state } as never);
    return true;
  } catch (e) {
    expect(e).toBeInstanceOf(UserFacingException);
    return false;
  }
};

test.each((SPEC["cases"] as J[]).map((c) => [c["enabledWhen"], c] as [string, J]))("the server says what the renderer does: %s", (enabledWhen, c) => {
  const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const page = pageOf(enabledWhen);
  const said: J = {};
  for (const name of Object.keys(c["enabled"])) {
    warned.mockClear();
    const enabled = runs(page, { limit: 2, ...(name === "missing" ? {} : { [c["field"]]: SPEC["values"][c["field"]][name] }) });
    said[name] = warned.mock.calls.length ? "error" : enabled;
    if (warned.mock.calls.length) {
      expect(enabled).toBe(false);
      expect(String(warned.mock.calls[0]![0])).toContain(`'pay' of Page is enabled when "${enabledWhen}"`);
    }
  }
  warned.mockRestore();
  expect(said).toEqual(c["enabled"]);
});
