// The proxied leg of the source-template corpus (conformance/client/source-templates.json): the
// TypeScript server must send the URL the browser would — the corpus Java, .NET, Python, libs/mateu
// and Redwood run. The evaluator IS the browser's (src/core/expression.ts, a pinned copy).
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { interpolateUrl, resolveExpression, templateText } from "../src/core/urlTemplate.js";

const here = dirname(fileURLToPath(import.meta.url));
const corpus = JSON.parse(readFileSync(resolve(here, "../../../conformance/client/source-templates.json"), "utf8")) as {
  cases: { name: string; template: string; state: Record<string, unknown>; route?: Record<string, unknown>; expected: string }[];
};

const url = (template: string, state: Record<string, unknown>, route: Record<string, unknown> = {}) =>
  interpolateUrl(template, (expr) => templateText(resolveExpression(expr, state, () => undefined, route)));

describe("source templates (proxied leg)", () => {
  for (const c of corpus.cases) test(c.name, () => expect(url(c.template, c.state, c.route)).toBe(c.expected));

  test("secrets only through the secret root; data is browser-only", () => {
    expect(templateText(resolveExpression("secret.API_KEY ?? 'none'", {}, (k) => "s3cret" + k))).toBe("s3cretAPI_KEY");
    expect(templateText(resolveExpression("data.id", { id: 1 }, () => undefined))).toBe("");
  });

  test("a client state value never chooses the origin, a dot segment is refused", () => {
    expect(() => url("${state.host}/x", { host: "https://evil" })).toThrow();
    expect(() => url("https://api.example/people/${state.id}", { id: ".." })).toThrow();
    expect(url("https://api.example/people/${state.id}", { id: "1/../admin" })).toBe("https://api.example/people/1%2F..%2Fadmin");
  });

  test("the evaluator is the browser's own (byte-equal copy of libs/mateu's expression.ts)", () => {
    const mine = readFileSync(resolve(here, "../src/core/expression.ts"), "utf8");
    const theirs = readFileSync(resolve(here, "../../../frontend/web/monorepo/libs/mateu/src/mateu/ui/infra/ui/expression.ts"), "utf8");
    expect(mine).toBe(theirs);
  });
});
