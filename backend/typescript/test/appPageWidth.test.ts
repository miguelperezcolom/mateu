// @app({ pageWidth }) (Java's @App(pageWidth), 3.0.22) and a code shell's own pageWidth → the App's
// `pageWidth`: the width every page that declares none takes before the renderer infers one. The
// YAML shell's `pageWidth:` is pinned in yamlAppShell.test.ts and the conformance case app-page-width.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, menuItem, ui, type AppShell, type AppSupplier } from "../src/index.js";

@ui("/pagewidth-tests/wide")
@app("Wide", { pageWidth: "fullWidth" })
class PageWidthWideApp {
  @menuItem("Overview") overview() {}
}

@ui("/pagewidth-tests/plain")
@app("Plain")
class PageWidthPlainApp {
  @menuItem("Overview") overview() {}
}

@ui("/pagewidth-tests/code")
@app("Code", { pageWidth: "fixed" })
class PageWidthCodeShellApp implements AppSupplier {
  getApp(): AppShell {
    return { title: "Code", menu: [{ label: "Overview", route: "/overview" }], pageWidth: "edgeToEdge" };
  }
}

type J = Record<string, any>;

async function appOf(cls: Function): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([PageWidthWideApp, PageWidthPlainApp, PageWidthCodeShellApp]));
  const inc = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ serverSideType: typeName(cls) })))) as J;
  return inc["fragments"][0]["component"]["metadata"];
}

describe("the app's default page width", () => {
  test("@app names it; an app that names none sends none", async () => {
    expect((await appOf(PageWidthWideApp))["pageWidth"]).toBe("fullWidth");
    expect((await appOf(PageWidthPlainApp))["pageWidth"]).toBeUndefined();
  });

  test("a code shell decides its own", async () => {
    expect((await appOf(PageWidthCodeShellApp))["pageWidth"]).toBe("edgeToEdge");
  });
});
