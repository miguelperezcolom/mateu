// WebMCP (`@app(..., { webMcp: true })` / YAML `webMcp: true`) — the TypeScript mirror of Java's
// WebMcpSyncTest and the ports' tests: the browser offers WebMCP tools only when the app asks for
// them (wire `AppDto.webMcp`).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, menuItem, ui } from "../src/index.js";

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

@ui("/webmcp-desk")
@app("Desk", { webMcp: true })
class WebMcpDesk {
  @menuItem("Home")
  home(): void {}
}

@ui("/webmcp-off")
@app("Plain desk")
class WebMcpOffDesk {
  @menuItem("Home")
  home(): void {}
}

async function meta(cls: new () => unknown): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([WebMcpDesk, WebMcpOffDesk]));
  const inc = (await withRequest({}, () => handler.handle({ serverSideType: typeName(cls) }))) as J;
  return JSON.parse(JSON.stringify(inc))["fragments"][0]["component"]["metadata"];
}

describe("WebMCP", () => {
  test("a code app says whether WebMCP is on", async () => {
    expect((await meta(WebMcpDesk))["webMcp"]).toBe(true);
    expect((await meta(WebMcpOffDesk))["webMcp"]).toBeUndefined();
  });

  test("a YAML app shell says whether WebMCP is on", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mateu-webmcp-"));
    writeFileSync(join(dir, "app.ui.yaml"), "type: UI\nbasePath: /\nroutes:\n  - routes.yaml\n");
    writeFileSync(join(dir, "routes.yaml"), "type: Routes\nroutes:\n  - {route: '', layout: shell.yaml}\n  - {route: home, layout: page.yaml}\n");
    writeFileSync(join(dir, "page.yaml"), "layout: {type: Text, text: Page}\n");
    writeFileSync(join(dir, "shell.yaml"), "type: AppShell\ntitle: T\nwebMcp: true\nmenu:\n  - {type: RouteLink, label: Home, route: home}\n");
    const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: dir });
    const inc = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ route: "" }))));
    expect(inc["fragments"][0]["component"]["metadata"]["webMcp"]).toBe(true);
  });
});
