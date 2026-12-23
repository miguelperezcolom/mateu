// A route's `access:` holds for what it opens: a layout, a view class it binds, and every route
// nested under it, whichever way a request names them (Java's YamlUidlLoader.guard,
// Python's _guard_yaml_access, .NET's RouteRegistry.RefusingEntry).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { button, Message, title, ui } from "../src/index.js";

const ran: string[] = [];

@ui("ra-own")
@title("BOUND-PAGE")
class Bound {
  note = "BOUND-PAGE";
  @button() go(): Message { ran.push("bound"); return new Message("went"); }
}

@ui("ra-kid")
@title("NESTED-PAGE")
class Nested {
  note = "NESTED-PAGE";
  @button() go(): Message { ran.push("nested"); return new Message("went"); }
}

@ui("ra-both")
@title("SHARED-PAGE")
class Shared {
  note = "SHARED-PAGE";
}

const root = mkdtempSync(join(tmpdir(), "mateu-route-access-"));
const specs = join(root, "specs", "ui");
mkdirSync(specs, { recursive: true });
const page = (text: string) => `type: VerticalLayout\ncontent:\n  - type: Text\n    text: ${text}\n`;
writeFileSync(join(specs, "kid.yaml"), page("KID-LAYOUT"));
writeFileSync(join(specs, "top.yaml"), page("TOP-LAYOUT"));
writeFileSync(join(specs, "home.yaml"), page("HOME-LAYOUT"));
writeFileSync(join(specs, "desk-ui.yaml"), "type: UI\nbasePath: desk\nhome: secret/home\n");
writeFileSync(join(specs, "routes.yaml"), `routes:
  - route: top
    layout: top.yaml
    access: {roles: [boss]}
    children:
      - {route: kid, layout: kid.yaml}
      - {route: page, viewModel: Nested}
      - route: deep
        layout: top.yaml
        children:
          - {route: deeper, layout: kid.yaml}
  - route: bound
    viewModel: Bound
    access: {roles: [boss]}
  - route: shared-closed
    viewModel: Shared
    access: {roles: [boss]}
  - route: shared-open
    viewModel: Shared
`);
writeFileSync(join(specs, "desk-routes.yaml"), `type: Routes
basePath: desk
routes:
  - route: secret
    layout: top.yaml
    access: {roles: [boss]}
    children:
      - {route: home, layout: home.yaml}
`);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const handler = createSyncHandler(new MateuRegistry([Bound, Nested, Shared] as never), {
  specsDirectory: specs,
  logger: { warn() {}, error() {}, info() {} } as never,
});
const call = (rq: Record<string, unknown>, identity: CallerIdentity | null = null) =>
  withRequest({ identity }, () => handler.handle({ consumedRoute: "", ...rq } as never));
const boss: CallerIdentity = { roles: ["boss"] };

const CLOSED: [string, Record<string, unknown>, string][] = [
  ["the route's own layout", { route: "/top" }, "TOP-LAYOUT"],
  ["a nested layout", { route: "/top/kid" }, "KID-LAYOUT"],
  ["a layout two levels down", { route: "/top/deep/deeper" }, "KID-LAYOUT"],
  ["a nested view class", { route: "/top/page" }, "NESTED-PAGE"],
  ["a bound view class", { route: "/bound" }, "BOUND-PAGE"],
  ["a bound class, by type", { route: "", serverSideType: "Bound" }, "BOUND-PAGE"],
  ["a bound class, by type at another route", { route: "/shared-open", serverSideType: "Bound" }, "BOUND-PAGE"],
  ["a nested class, by type", { route: "", serverSideType: "Nested" }, "NESTED-PAGE"],
  ["a bound class at its own @ui address", { route: "/ra-own" }, "BOUND-PAGE"],
  ["a restricted layout by the name of its file", { route: "/KID" }, "KID-LAYOUT"],
  ["a mount's home nested under a restricted route", { route: "/desk" }, "HOME-LAYOUT"],
];

describe("a route's access:", () => {
  test.each(CLOSED)("closes %s", async (_what, rq) => {
    await expect(call(rq)).rejects.toThrow(/refused|denied|reach/);
    await expect(call(rq, { roles: ["clerk"] })).rejects.toThrow(/refused|denied|reach/);
  });

  test.each(CLOSED.filter(([what]) => !what.includes("name of its file") && !what.includes("another route")))("lets the role through: %s", async (_what, rq, text) => {
    expect(JSON.stringify(await call(rq, boss))).toContain(text);
  });

  test("closes the actions of what it opens", async () => {
    for (const rq of [{ route: "/bound" }, { route: "/top/page" }, { route: "", serverSideType: "Bound" }, { route: "", serverSideType: "Nested" }]) {
      await expect(call({ ...rq, actionId: "go" })).rejects.toThrow();
    }
    expect(ran).toEqual([]);
    await call({ route: "/bound", actionId: "go" }, boss);
    await call({ route: "/top/page", actionId: "go" }, boss);
    expect(ran).toEqual(["bound", "nested"]);
  });

  test("a class one open route binds stays open", async () => {
    expect(JSON.stringify(await call({ route: "/shared-open" }))).toContain("SHARED-PAGE");
    expect(JSON.stringify(await call({ route: "", serverSideType: "Shared" }))).toContain("SHARED-PAGE");
    await expect(call({ route: "/shared-closed" })).rejects.toThrow();
  });
});
