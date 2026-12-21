// Client state cannot extend the host of a configured origin in a proxied url. A template may
// start with a configured base (`${secret.API}/people/${state.id}`); only that placeholder counted
// as the origin. When the secret names a host and no path, a value right after it is still inside
// the authority, and path encoding leaves `.`, `-` and alphanumerics alone:
// `${secret.API}${state.x}` with x=.evil.example made the SERVER call
// https://api.example.com.evil.example (Java's TemplateInterpolator.authorityOpen).
import { describe, expect, test } from "vitest";
import { interpolateUrl, resolveExpression, templateText } from "../src/core/urlTemplate.js";

const SECRETS: Record<string, string> = { HOST: "https://api.example.com", BASE: "https://api.example.com/v1" };
const url = (template: string, state: Record<string, unknown>, route: Record<string, unknown> = {}) =>
  interpolateUrl(template, (expr) => templateText(resolveExpression(expr, state, (k) => SECRETS[k], route)));

describe("a value right after a configured host", () => {
  test.each([
    ["${secret.HOST}${state.x}", { x: ".evil.example" }, {}],
    ["${secret.HOST}:${state.port}", { port: "22" }, {}],
    ["${secret.HOST}.${route.tld}/x", {}, { tld: "evil" }],
    ["${secret.HOST}${encodeURIComponent(state.x)}", { x: ".evil.example" }, {}],
  ])("%s is refused: the client would pick the host", (template, state, route) => {
    expect(() => url(template, state, route)).toThrow(/cannot choose the origin/);
  });

  test("a base that carries a path keeps taking a value right after it, and a path or query after the host is fine", () => {
    expect(url("${secret.BASE}${state.x}", { x: "-beta" })).toBe("https://api.example.com/v1-beta");
    expect(url("${secret.HOST}/people/${state.id}", { id: 7 })).toBe("https://api.example.com/people/7");
    expect(url("${secret.HOST}?q=${state.q}", { q: "a b" })).toBe("https://api.example.com?q=a%20b");
  });
});
