// A YAML-only `type: UI` mount at a base path (basePath: gallery) whose root route is a
// `type: AppShell`: a DEEP LINK to one of its pages and the shell's menu navigation answer the page.
//
// The shell load of /gallery/badge answers the AppShell aimed at homeRoute "/badge" with
// homeConsumedRoute "/gallery"; the renderer then loads the content as told — route "/badge"
// relative to the consumed "/gallery". That content load answered "Route not found: /badge": the
// mount's pages are registered under their base path (gallery/badge) and the consumed route was
// not put back in front (Java resolves it: it serves the YAML UI at its own base url, routes
// relative). The Python and .NET twins: test_yaml_mount_deep_link.py / YamlMountDeepLinkTests.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";

const SPECS = join(dirname(fileURLToPath(import.meta.url)), "resources/gallery-mount");

async function sync(rq: Record<string, unknown>): Promise<Record<string, any>> {
  const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: SPECS });
  return JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle(rq))));
}

const errors = (inc: Record<string, any>) => ((inc["messages"] as any[]) ?? []).filter((m) => m.variant === "error");

function shellOf(inc: Record<string, any>): Record<string, any> {
  const md = inc["fragments"]?.[0]?.["component"]?.["metadata"];
  expect(md?.type).toBe("App");
  return md;
}

const shellLoad = (route: string) =>
  sync({ appState: {}, initiatorComponentId: "_ux", consumedRoute: "_empty", route, actionId: "" });
const contentLoad = (route: string, consumedRoute: string) =>
  sync({ serverSideType: "", appState: {}, initiatorComponentId: "ux__gallery_", consumedRoute, route, actionId: "" });

describe("a YAML mount at a base path", () => {
  test("a deep link: the shell, then the content load it aims at, answers the page", async () => {
    const shell = shellOf(await shellLoad("/gallery/badge"));
    expect(shell.homeRoute).toBe("/badge");
    expect(shell.homeConsumedRoute).toBe("/gallery");
    const content = await contentLoad(shell.homeRoute, shell.homeConsumedRoute);
    expect(errors(content)).toEqual([]);
    expect(content["fragments"].length).toBeGreaterThan(0);
    const text = JSON.stringify(content);
    expect(text).toContain("Active");
    expect(text).not.toContain("Overview badge");
  });

  test("the shell's menu navigation answers the page", async () => {
    const shell = shellOf(await shellLoad("/gallery"));
    const flat = (shell.menu as any[]).flatMap((m) => [m, ...(m.submenus ?? [])]);
    const badge = flat.find((m) => m.label === "Badge");
    expect(badge.route).toBe("/gallery/badge");
    expect(badge.consumedRoute).toBe("/gallery");
    const content = await contentLoad(badge.route, badge.consumedRoute);
    expect(errors(content)).toEqual([]);
    expect(JSON.stringify(content)).toContain("Active");
  });

  test("a direct load of the mount opens its home", async () => {
    const shell = shellOf(await shellLoad("/gallery"));
    const content = await contentLoad(shell.homeRoute, shell.homeConsumedRoute);
    expect(errors(content)).toEqual([]);
    expect(JSON.stringify(content)).toContain("Overview badge");
  });
});
