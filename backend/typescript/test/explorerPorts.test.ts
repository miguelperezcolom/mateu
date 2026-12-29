// The TypeScript examples of the Explorer (demo/demo-explorer/src/main/ports) are shown next to the
// Java ones: each file loads, and every page it declares answers without an error. Their types are
// checked by tsconfig.ports.json (npm run typecheck). The checks they bring of their own (check(), of the
// screens written in YAML) run too; the servers are only type-checked.
import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MateuTest } from "../src/testing/index.js";
import { RouteEntrySupplier } from "../src/index.js";
import { ownMarker } from "../src/uidl/meta.js";

const DEMO = fileURLToPath(new URL("../../../demo/demo-explorer/", import.meta.url));
const PORTS = join(DEMO, "src/main/ports/");
const FILES = (readdirSync(PORTS, { recursive: true }) as string[])
  .filter((f) => f.endsWith(".ts"))
  .map((f) => join(PORTS, f))
  .filter((f) => !dirname(f).endsWith("server")) // they listen as soon as they load
  .sort();
// a page that a route entry puts under an app: the app opens itself instead, again and again (Java opens the page)
const KNOWN = ["menus-in-code/hotels/:code"];
const ERRORS = ["Page not found", "Route not found", "Unknown metadata type", "Something went wrong"];

describe("the Explorer's TypeScript examples", () => {
  it("are there", () => expect(FILES.length).toBeGreaterThan(0));

  // they are written to be run from the demo's folder
  const before = process.cwd();
  beforeAll(() => process.chdir(DEMO));
  afterAll(() => process.chdir(before));

  const opened = new Set<string>();
  it.each(FILES.map((f) => [relative(PORTS, f), f]))("%s answers", async (_, file) => {
    const module = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
    if (typeof module.check === "function") {
      opened.add(dirname(file));
      return void (await module.check());
    }
    const classes = Object.values(module).filter((v): v is Function => typeof v === "function");
    const suppliers = classes.filter((c) => c.prototype instanceof RouteEntrySupplier);
    const entries = await Promise.all(suppliers.map((c) => (new (c as new () => RouteEntrySupplier)()).routes()));
    const routes = classes.map((c) => ownMarker<string>(c, "ui")).filter((r) => r !== undefined)
      .concat(entries.flat().map((entry) => entry.route));
    if (routes.length > 0) opened.add(dirname(file));
    const mateu = MateuTest.start(classes);
    for (const route of routes) {
      const at = "/" + route.replace(/^\/+/, "").replace(":date", "2026-12-24").replace(/:\w+/g, "1");
      const errors = (shown: string) => ERRORS.filter((e) => shown.includes(e));
      if (classes.some((c) => ownMarker(c, "app") !== undefined && ownMarker<string>(c, "ui") === route)) {
        const shell = JSON.stringify(await mateu.exchange({ route: at, consumedRoute: "" }));
        expect(shell, route).toContain('"type":"App"');
        expect(errors(shell), route).toEqual([]);
        continue;
      }
      if (KNOWN.includes(route)) {
        await expect(mateu.open(at), route).rejects.toThrow("keeps redirecting");
        continue;
      }
      const screen = await mateu.open(at);
      expect(screen.messages.filter((m) => m.isError).map(String), route).toEqual([]);
      expect(Object.keys(screen.component), `${route} drew nothing`).not.toEqual([]);
      expect(ERRORS.filter((e) => screen.shows(e)), route).toEqual([]);
    }
  });

  it("have something to open in every folder", () =>
    expect([...new Set(FILES.map(dirname))].filter((f) => !opened.has(f))).toEqual([]));
});
