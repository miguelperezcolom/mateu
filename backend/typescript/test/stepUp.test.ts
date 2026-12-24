// `stepUp:` on an entry of the source catalogue: its calls wait for the user to confirm who they are. The
// TypeScript backend cannot ask for it yet, so it makes none of them, from whatever names the source, and says
// why in its log. There is no @stepUp decorator here, so the catalogue (YAML or code) is every place it can be
// declared in; Java, .NET and Python ask for the confirmation (StepUpGate, StepUp.cs, step_up.py).
import { createServer, type Server } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { restOptions, ui } from "../src/index.js";

@ui("su-class")
class Picker { @restOptions({ source: "held" }) one = ""; @restOptions({ source: "free" }) two = ""; }

let server: Server;
let base = "";
let calls = 0;
const made: string[] = [];
beforeAll(async () => {
  server = createServer((_req, res) => {
    calls++;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify([{ id: 1, name: "ANSWERED" }]));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
  await new Promise<void>((r) => server.close(() => r()));
});
beforeEach(() => void (calls = 0));

function handlerOf(stepUp: string, proxy = true, inCode = false) {
  const dir = mkdtempSync(join(tmpdir(), "mateu-step-up-"));
  made.push(dir);
  mkdirSync(join(dir, "environments"));
  const files: Record<string, string> = {
    "sources.yaml": `sources:\n  - {name: free, source: {url: "${base}/free", proxy: true}}\n${inCode ? "" : `  - {name: held, ${stepUp ? stepUp + ", " : ""}source: {url: "${base}/held", proxy: ${proxy}}}\n`}`,
    "environments/other.yaml": "type: Environment\nsources:\n  held: {proxy: false}\n",
    "routes.yaml": `routes:
  - {route: page, layout: page.yaml}
  - {route: data-held, layout: page.yaml, data: {ref: held}}
  - {route: data-free, layout: page.yaml, data: {ref: free}}
  - {route: shell, layout: shell.yaml}
`,
    "page.yaml": `layout:
  type: VerticalLayout
  content:
    - {type: FormField, id: pick-held, label: A, optionsSource: {ref: held}}
    - {type: FormField, id: pick-free, label: B, optionsSource: {ref: free}}
    - {type: Crudl, id: list-held, rowsSource: {ref: held}}
actions:
  - {id: held, restAction: {source: {ref: held}}}
  - {id: free, restAction: {source: {ref: free}}}
  - {id: each-held, restAction: {forEachSelectedRow: true, source: {ref: held}}}
`,
    "shell-ui.yaml": "type: UI\nbasePath: shell\n",
    "shell.yaml": `layout:
  type: AppShell
  title: Shell
  notifications: {source: {ref: held}, markRead: {ref: held}}
  globalSearch: {source: {ref: held}}
  contextSelectors:
    - {fieldName: held, label: Held, optionsSource: {ref: held}}
    - {fieldName: free, label: Free, optionsSource: {ref: free}}
`,
  };
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return (environment?: string) =>
    createSyncHandler(new MateuRegistry([Picker] as never), {
      specsDirectory: dir,
      environment,
      restSources: inCode ? [{ name: "held", source: { url: base + "/held", proxy }, stepUp: { maxAge: "PT5M" } } as never] : [],
    });
}
const call = async (handler: ReturnType<typeof createSyncHandler>, rq: Record<string, unknown>): Promise<string> =>
  JSON.stringify(await withRequest({ identity: { name: "ann", roles: [] } }, () => handler.handle({ consumedRoute: "", componentState: {}, ...rq } as never)));
const fetchOf = (route: string, kind: string, id: string, more = {}, type?: string) => ({ route, serverSideType: type, actionId: "__restfetch__", parameters: { _sourceKind: kind, _sourceId: id, ...more } });

/** What names the source, and the same thing naming one that asks for nothing. */
const SURFACES: [string, Record<string, unknown>, Record<string, unknown>?][] = [
  ["a page's action", fetchOf("/page", "action", "held"), fetchOf("/page", "action", "free")],
  ["a page's action, once per selected row", fetchOf("/page", "action", "each-held", { _forEachSelectedRow: true, crud_selected_items: [{ id: 1 }] })],
  ["the options of a field", fetchOf("/page", "options", "pick-held"), fetchOf("/page", "options", "pick-free")],
  ["the options of a class's field", fetchOf("/su-class", "options", "one", {}, "Picker"), fetchOf("/su-class", "options", "two", {}, "Picker")],
  ["a route's data", fetchOf("/data-held", "data", "data"), fetchOf("/data-free", "data", "data")],
  ...([["selector", "contextOptions", "held", "free"], ["notifications", "notifications"], ["reading of a notification", "notificationsRead"], ["search", "globalSearch"]] as const).map(
    ([what, role, held, free]): [string, Record<string, unknown>, Record<string, unknown>?] => [
      `a shell's ${what}`,
      { route: "/shell", actionId: "_appsource", parameters: { _appSource: role, _field: held } },
      free && { route: "/shell", actionId: "_appsource", parameters: { _appSource: role, _field: free } },
    ],
  ),
];

describe("a source with stepUp:", () => {
  test.each(SURFACES)("is not called for %s", async (_what, held, free) => {
    const handler = handlerOf("stepUp: true")();
    await expect(call(handler, held)).rejects.toThrow(/'held' declares stepUp.*confirmation/); // what the server logs
    expect(calls).toBe(0);
    if (free) {
      expect(await call(handler, free)).toContain("ANSWERED");
      expect(calls).toBe(1);
    }
  });

  test.each(["stepUp: true", "stepUp: {}", "stepUp: {maxAge: PT1M}", "stepUp: {method: totp}", "step_up: true"])("however it is written: %s", async (form) => {
    await expect(call(handlerOf(form)(), SURFACES[0]![1])).rejects.toThrow(/confirmation/);
    expect(calls).toBe(0);
  });

  test("declared in code", async () => {
    await expect(call(handlerOf("", true, true)(), SURFACES[0]![1])).rejects.toThrow(/confirmation/);
    expect(calls).toBe(0);
  });

  test.each([["its entry", undefined], ["the environment", "other"]])("is never the browser's to call, whatever %s says", async (_who, environment) => {
    const handler = handlerOf("stepUp: true", environment !== undefined)(environment);
    expect(await call(handler, { route: "/page" })).toMatch(/"name":"held","source":\{[^}]*"proxy":true/);
    await expect(call(handler, SURFACES[0]![1])).rejects.toThrow(/confirmation/);
    expect(calls).toBe(0);
  });

  test.each(["", "stepUp: false"])("one that declares none is called (%s)", async (form) => {
    expect(await call(handlerOf(form)(), SURFACES[0]![1])).toContain("ANSWERED");
  });
});
