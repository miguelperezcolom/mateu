// A listing's DEFAULT page size (`@pageSize(n)` / a `pageSize()` method → CrudlDto pageSize, used by
// a search that asks no size; the user's size wins) and an app's DEFAULT colour scheme
// (`@app(…, { defaultColorScheme })` → AppDto.defaultColorScheme + the served page's
// mateu-color-scheme meta) — the TypeScript mirror of Java's @PageSize / @App(defaultColorScheme).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { colorSchemeWireValue, withColorScheme } from "../src/core/colorSchemes.js";
import { MateuHttp } from "../src/http/server.js";
import { renderIndex } from "../src/http/ui-page.js";
import { Crud, Listing } from "../src/uidl/crud.js";
import { app, menuItem, pageSize, title, ui } from "../src/uidl/decorators.js";

class PsItem {
  id = "";
  name = "";
  static of(i: number): PsItem {
    const it = new PsItem();
    it.id = String(i);
    it.name = `Item ${i}`;
    return it;
  }
}

const ITEMS = Array.from({ length: 60 }, (_, i) => PsItem.of(i));

@ui("/ps-crud")
@pageSize(25)
class PsCrud extends Crud(PsItem) {
  fetch(): PsItem[] {
    return [...ITEMS];
  }
  get(): PsItem | null {
    return null;
  }
  save(): void {}
  delete(): void {}
}

// the method wins over the decorator (Java's PageSizeSupplier over @PageSize)
@ui("/ps-listing")
@title("Items")
@pageSize(7)
class PsListing extends Listing(PsItem) {
  pageSize(): number {
    return 3;
  }
  search(): PsItem[] {
    return [...ITEMS];
  }
}

@ui("/ps-plain")
@title("Items")
class PsPlain extends Listing(PsItem) {
  search(): PsItem[] {
    return [...ITEMS];
  }
}

@app("Dark by default", { defaultColorScheme: "dark" })
class DarkApp {
  @menuItem("Home")
  home(): void {}
}

@app("Device decides", { defaultColorScheme: "system" })
class SystemApp {
  @menuItem("Home")
  home(): void {}
}

const CLASSES = [PsCrud, PsListing, PsPlain, DarkApp, SystemApp];

async function handle(rq: Record<string, unknown>): Promise<any> {
  const handler = createSyncHandler(new MateuRegistry(CLASSES));
  return JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle(rq))));
}

function* walk(node: unknown): Generator<Record<string, any>> {
  if (Array.isArray(node)) for (const n of node) yield* walk(n);
  else if (node && typeof node === "object") {
    yield node as Record<string, any>;
    for (const v of Object.values(node)) yield* walk(v);
  }
}

async function crudPageSize(cls: Function, route: string): Promise<number | undefined> {
  const inc = await handle({ route, consumedRoute: route, serverSideType: typeName(cls) });
  return [...walk(inc)].find((n) => n["type"] === "Crud")?.["pageSize"];
}

async function search(cls: Function, route: string, state: Record<string, unknown>): Promise<any> {
  const inc = await handle({ route, consumedRoute: route, serverSideType: typeName(cls), actionId: "search", initiatorComponentId: "ps", componentState: state });
  return inc.fragments[0].data.crud.page;
}

async function appMeta(cls: Function): Promise<any> {
  const inc = await handle({ serverSideType: typeName(cls) });
  return inc.fragments[0].component.metadata;
}

const quiet = { error: () => {}, warn: () => {} };

describe("default page size", () => {
  test("a crud carries its declared page size", async () => {
    expect(await crudPageSize(PsCrud, "/ps-crud")).toBe(25);
  });
  test("a listing's pageSize() wins over the decorator", async () => {
    expect(await crudPageSize(PsListing, "/ps-listing")).toBe(3);
  });
  test("an undeclared listing leaves the renderer's default (absent == 10)", async () => {
    expect(await crudPageSize(PsPlain, "/ps-plain") ?? 10).toBe(10);
  });
  test("a search without a size uses the declared default", async () => {
    const page = await search(PsCrud, "/ps-crud", { page: 0 });
    expect(page.pageSize).toBe(25);
    expect(page.content).toHaveLength(25);
    const listing = await search(PsListing, "/ps-listing", { page: 1 });
    expect(listing.pageSize).toBe(3);
    expect(listing.content).toHaveLength(3);
  });
  test("the user's size wins", async () => {
    const page = await search(PsCrud, "/ps-crud", { page: 0, size: 5 });
    expect(page.pageSize).toBe(5);
    expect(page.content).toHaveLength(5);
  });
  test("@pageSize refuses a non-positive number", () => {
    expect(() => pageSize(0)).toThrow();
  });
});

describe("default colour scheme", () => {
  test("an app declares it; system leaves it out", async () => {
    expect((await appMeta(DarkApp)).defaultColorScheme).toBe("dark");
    expect((await appMeta(SystemApp)).defaultColorScheme).toBeUndefined();
  });
  test("the wire value is light, dark or nothing", () => {
    expect(colorSchemeWireValue(" Dark ")).toBe("dark");
    expect(colorSchemeWireValue("light")).toBe("light");
    expect(colorSchemeWireValue("system")).toBeUndefined();
    expect(colorSchemeWireValue("purple")).toBeUndefined();
  });
  test("a YAML app shell declares it too", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mateu-scheme-"));
    writeFileSync(join(dir, "app.ui.yaml"), "type: UI\nbasePath: /\nroutes:\n  - routes.yaml\n");
    writeFileSync(join(dir, "routes.yaml"), "type: Routes\nroutes:\n  - {route: '', layout: shell.yaml}\n  - {route: home, layout: page.yaml}\n");
    writeFileSync(join(dir, "page.yaml"), "layout: {type: Text, text: Page}\n");
    writeFileSync(join(dir, "shell.yaml"), "type: AppShell\ntitle: T\ndefaultColorScheme: dark\nmenu:\n  - {type: RouteLink, label: Home, route: home}\n");
    const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: dir });
    const inc = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ route: "" }))));
    expect([...walk(inc)].find((n) => n["type"] === "App")?.["defaultColorScheme"]).toBe("dark");
  });
  test("the served page carries it right after <head>", () => {
    const page = '<!doctype html><html><head lang="x"><script src="/assets/mateu-theme.js"></script></head></html>';
    expect(withColorScheme(page, "dark")).toBe(
      '<!doctype html><html><head lang="x"><meta name="mateu-color-scheme" content="dark"><script src="/assets/mateu-theme.js"></script></head></html>',
    );
    expect(withColorScheme(page, undefined)).toBe(page);
    expect(withColorScheme(page, "purple")).toBe(page);
    const once = withColorScheme(page, "light");
    expect(withColorScheme(once, "dark")).toBe(once);
    expect(withColorScheme("<p>no head</p>", "dark")).toBe("<p>no head</p>");
    expect(renderIndex("<html><head></head></html>", "", "t", false, "dark")).toContain('<head><meta name="mateu-color-scheme" content="dark">');
  });
  test("a YAML-only mount serves its shell's scheme (Java's YamlMounts)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mateu-scheme-page-"));
    writeFileSync(join(dir, "routes.yaml"), "type: Routes\nroutes:\n  - {route: '', layout: shell.yaml}\n  - {route: home, layout: page.yaml}\n");
    writeFileSync(join(dir, "page.yaml"), "layout: {type: Text, text: Page}\n");
    writeFileSync(join(dir, "shell.yaml"), "type: AppShell\ntitle: T\ndefaultColorScheme: light\nmenu:\n  - {type: RouteLink, label: Home, route: home}\n");
    const ui = mkdtempSync(join(tmpdir(), "mateu-scheme-ui-"));
    writeFileSync(
      join(ui, "_index.html"),
      "<!doctype html><html><head><title>AQUIELTITULODELAPAGINA</title></head><body>AQUIUI<mateu-ui></mateu-ui>HASTAAQUIUI</body></html>",
    );
    const http = new MateuHttp([], { specsDirectory: dir, ui, logger: quiet });
    const page = await http.handle({ method: "GET", path: "/", headers: { accept: "text/html" } });
    expect(page.status).toBe(200);
    expect(String(page.body)).toContain('<head><meta name="mateu-color-scheme" content="light">');
  });
});
