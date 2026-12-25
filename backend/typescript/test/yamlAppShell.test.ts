// `type: AppShell` definitions bound to a mount route (the TypeScript mirror of Java's
// AppShellFlowSyncTest / YamlCardMenusSyncTest / AppShellExtrasSyncTest and the ports'
// test_yaml_app_shell / YamlAppShellTests): the Java fixtures (backend/shared/core/src/test/
// resources/mount-home/<case>/specs/ui) served by the TypeScript YAML loader must equal the Java
// golden the browser expander is pinned by, normalised like the conformance corpus.
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { normalise } from "./conformance/normalise.js";

const here = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(here, "../../..");
const MOUNT_HOME = join(REPO, "backend/shared/core/src/test/resources/mount-home");
const GOLDENS = join(REPO, "frontend/web/monorepo/libs/mateu/src/mateu/ui/infra/expander/__fixtures__");

function fixture(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), "mateu-shell-"));
  cpSync(join(MOUNT_HOME, name, "specs/ui"), dir, { recursive: true });
  return dir;
}

async function load(dir: string, rq: Record<string, unknown> = { route: "" }, identity?: CallerIdentity) {
  const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: dir });
  return JSON.parse(JSON.stringify(await withRequest({ identity }, () => handler.handle(rq))));
}

function writeMount(shell: string, descriptorExtra = ""): string {
  const dir = mkdtempSync(join(tmpdir(), "mateu-shell-"));
  writeFileSync(join(dir, "app.ui.yaml"), `type: UI\nbasePath: /\nroutes:\n  - routes.yaml\n${descriptorExtra}`);
  writeFileSync(join(dir, "routes.yaml"), "type: Routes\nroutes:\n  - {route: '', layout: shell.yaml}\n  - {route: home, layout: page.yaml}\n  - {route: about, layout: page.yaml}\n");
  writeFileSync(join(dir, "page.yaml"), "layout: {type: Text, text: Page}\n");
  writeFileSync(join(dir, "shell.yaml"), shell);
  return dir;
}

const app = (inc: Record<string, any>) => inc["fragments"][0]["component"]["metadata"];

describe("YAML app shells", () => {
  for (const [name, golden] of [
    ["shell-flows", "app-shell"],
    ["card-menus", "app-shell-card-menus"],
    ["shell-extras", "app-shell-extras"],
    ["shell-back-link", "app-shell-back-link"],
  ] as const) {
    test(`${name} matches the Java golden`, async () => {
      const expected = JSON.parse(readFileSync(join(GOLDENS, `${golden}.golden.json`), "utf8"));
      expect(normalise(await load(fixture(name)))).toEqual(normalise(expected));
    });
  }

  test("the shell's pageWidth travels on the App as its wire name (3.0.22)", async () => {
    for (const [written, expected] of [["FULL_WIDTH", "fullWidth"], ["fixed", "fixed"], ["AUTO", undefined]] as const) {
      const dir = writeMount(`type: AppShell\ntitle: T\npageWidth: ${written}\nmenu:\n  - {type: RouteLink, label: Home, route: home}\n`);
      expect(app(await load(dir)).pageWidth).toBe(expected);
    }
  });

  test("the shell's density travels as \"compact\" (any case) and its switch as densityToggle (3.0.23)", async () => {
    for (const [written, expected] of [["COMPACT", "compact"], ["compact", "compact"], ["DENSE", "dense"], ["Dense", "dense"], ["DEFAULT", undefined]] as const) {
      const dir = writeMount(`type: AppShell\ntitle: T\ndensity: ${written}\ndensityToggle: true\nmenu:\n  - {type: RouteLink, label: Home, route: home}\n`);
      const md = app(await load(dir));
      expect(md.density).toBe(expected);
      expect(md.densityToggle).toBe(true);
    }
  });

  test("a menu item the caller may not reach is gone", async () => {
    const dir = writeMount("type: AppShell\ntitle: T\nmenu:\n  - {type: RouteLink, label: Home, route: home}\n  - {type: RouteLink, label: Admin, route: about, access: {roles: [admin]}}\n");
    expect(app(await load(dir)).menu.map((m: any) => m.label)).toEqual(["Home"]);
    expect(app(await load(dir, { route: "" }, { roles: ["admin"] })).menu.map((m: any) => m.label)).toEqual(["Home", "Admin"]);
  });

  test("the home is the shell's own, then the mount's, then the first leaf", async () => {
    const menu = "menu:\n  - {type: RouteLink, label: Home, route: home}\n  - {type: RouteLink, label: About, route: about}\n";
    expect(app(await load(writeMount("type: AppShell\nhomeRoute: about\n" + menu))).homeRoute).toBe("about");
    expect(app(await load(writeMount("type: AppShell\n" + menu, "home: about\n"))).homeRoute).toBe("about");
    expect(app(await load(writeMount("type: AppShell\n" + menu))).homeRoute).toBe("home");
  });

  test("a shell emits no window title of its own, and a fresh deep link answers the shell aimed at the route", async () => {
    const dir = writeMount("type: AppShell\ntitle: T\nmenu:\n  - {type: RouteLink, label: Home, route: home}\n");
    expect((await load(dir)).commands).toEqual([]);
    const deep = await load(dir, { route: "about", consumedRoute: "_empty" });
    expect(app(deep).type).toBe("App");
    expect(app(deep).homeRoute).toBe("/about");
  });

  test("_appsource answers only what the shell declares", async () => {
    const dir = writeMount("type: AppShell\ntitle: T\nnotifications:\n  source: {url: 'https://api.example/inbox'}\nmenu:\n  - {type: RouteLink, label: Home, route: home}\n");
    await expect(load(dir, { route: "", actionId: "_appsource", parameters: { _appSource: "notifications" } })).rejects.toThrow(/not a proxied source/);
    const none = await load(dir, { route: "", actionId: "_appsource", parameters: { _appSource: "globalSearch" } });
    expect(none.appData._restfetchError.status).toBe(404);
  });
});
