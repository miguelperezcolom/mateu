// The TypeScript examples of the Explorer (demo/demo-explorer/src/main/ports) are shown next to the
// Java ones: each file loads, and every page it declares answers without an error. Their types are
// checked by tsconfig.ports.json (npm run typecheck).
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { MateuTest } from "../src/testing/index.js";
import { ownMarker } from "../src/uidl/meta.js";

const PORTS = fileURLToPath(new URL("../../../demo/demo-explorer/src/main/ports/", import.meta.url));
const FILES = (readdirSync(PORTS, { recursive: true }) as string[])
  .filter((f) => f.endsWith(".ts"))
  .map((f) => join(PORTS, f))
  .sort();
const ERRORS = ["Page not found", "Route not found", "Unknown metadata type", "Something went wrong"];

describe("the Explorer's TypeScript examples", () => {
  it("are there", () => expect(FILES.length).toBeGreaterThan(0));

  it.each(FILES.map((f) => [relative(PORTS, f), f]))("%s answers", async (_, file) => {
    const module = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
    const classes = Object.values(module).filter((v): v is Function => typeof v === "function");
    const routes = classes.map((c) => ownMarker<string>(c, "ui")).filter((r) => r !== undefined);
    expect(routes, "declares no @ui page").not.toEqual([]);
    const mateu = MateuTest.start(classes.filter((c) => ownMarker(c, "ui") !== undefined));
    for (const route of routes) {
      const screen = await mateu.open("/" + route.replace(/^\/+/, "").replace(/:\w+/g, "1"));
      expect(screen.messages.filter((m) => m.isError).map(String), route).toEqual([]);
      expect(Object.keys(screen.component), `${route} drew nothing`).not.toEqual([]);
      for (const error of ERRORS) expect(screen.shows(error), `${route} shows '${error}'`).toBe(false);
    }
  });
});
