import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { button, Message, ui } from "../src/index.js";
import { MateuHttp } from "../src/http/server.js";

// A definition that cannot be read may have been closing something: what depends on it is refused, the rest works.

class UnPage {
  open = "OPENVAL";
  own = "HUSH-own";
  @button() act() {
    return new Message("HUSH-acted");
  }
}
@ui("/p-ui")
class UnUi {
  own = "HUSH-ui";
}

@ui("/un-shown")
class UnShown {
  @button() act() {
    return new Message("ACTED");
  }
}

const FILES: Record<string, string> = {
  "routes.yaml": `type: Routes
routes:
  - {route: p-layout, viewModel: UnPage, layout: lay.yaml}
  - {route: p-only, layout: only.yaml}
  - {route: p-part, viewModel: UnPage, layout: part.yaml}
  - {route: p-act, viewModel: UnPage, layout: act.yaml}
  - {route: p-src, layout: src.yaml}
  - {route: p-ui, viewModel: UnUi, access: {roles: [boss]}}
  - {route: p-fine, layout: fine.yaml}
`,
  "lay.yaml": "layout: {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}\n",
  "only.yaml": "layout: {type: Text, text: HUSH-only, eyesOnly: {roles: [boss]}}\n",
  "part.yaml": "layout: {type: VerticalLayout, content: [{type: Partial, ref: bit}]}\n",
  "partials/bit.yaml": "type: Partial\ncontent:\n  - {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}\n",
  "act.yaml": "layout: {type: VerticalLayout, content: [{type: Button, label: Act, actionId: act}, {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}]}\n",
  "actions.yaml": "type: Actions\nactions:\n  - {id: act, access: {roles: [boss]}, steps: [{type: Navigate, route: p-only}]}\n",
  "src.yaml": "layout: {type: FormField, id: pick, dataType: string, optionsSource: {ref: src}}\n",
  "sources.yaml": "type: Sources\nsources:\n  - {name: src, stepUp: true, source: {url: 'http://127.0.0.1:9/x', proxy: true}}\n",
  "fine.yaml": "layout: {type: Text, text: FINE}\n",
};
const PAGES = ["/p-layout", "/p-only", "/p-part", "/p-act", "/p-src", "/p-ui", "/p-fine"];
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

/** An app whose `file` has a syntax error, or is missing. */
function app(file: string, how: "syntax" | "missing", changed: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "unreadable-"));
  dirs.push(dir);
  for (const [name, text] of Object.entries({ ...FILES, ...changed })) {
    if (name === file && how === "missing") continue;
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), name === file ? `${text}\n  : [unclosed {\n` : text);
  }
  const log: string[] = [];
  const http = new MateuHttp([UnPage, UnUi, UnShown] as never, {
    uploadsSecret: "s3cret",
    specsDirectory: dir,
    logger: { error: (m: string) => void log.push(m), warn: () => {} },
  } as never);
  const ask = async (route: string, type = "", actionId = "") => {
    const r = await http.handle({
      method: "POST",
      path: `/mateu/v3/sync${route}`,
      headers: { "content-type": "application/json" },
      body: Buffer.from(JSON.stringify({ route, consumedRoute: "", serverSideType: type, actionId, componentState: {}, appState: {}, parameters: {}, initiatorComponentId: "x" })),
      identity: { name: "staff", roles: ["staff"] },
    } as never);
    return Buffer.from((r as { body: Uint8Array }).body).toString();
  };
  return { ask, log };
}

const refused = async (a: ReturnType<typeof app>) => {
  const out: string[] = [];
  for (const p of PAGES) {
    const answer = await a.ask(p);
    expect(answer).not.toContain("HUSH");
    if (answer.includes("This page is not available.")) out.push(p);
  }
  return out;
};

test.each([
  ["lay.yaml", "syntax", ["/p-layout"]],
  ["lay.yaml", "missing", ["/p-layout"]],
  ["only.yaml", "syntax", ["/p-only"]],
  ["only.yaml", "missing", ["/p-only"]],
  ["partials/bit.yaml", "syntax", ["/p-part"]],
  ["partials/bit.yaml", "missing", ["/p-part"]],
  ["actions.yaml", "syntax", ["/p-act"]],
  ["sources.yaml", "syntax", ["/p-src"]],
  ["routes.yaml", "syntax", PAGES],
] as const)("%s (%s): what depends on it is refused, and only that", async (file, how, pages) => {
  const a = app(file, how);
  expect(await refused(a)).toEqual(pages);
  expect(a.log.length).toBeGreaterThan(0);
  for (const line of a.log) expect(line).toContain(how === "syntax" ? `${file}, line ` : file);
});

test("the actions of those pages do not run either", async () => {
  expect(await app("actions.yaml", "syntax").ask("/p-act", "UnPage", "act")).not.toContain("HUSH");
  expect(await app("lay.yaml", "syntax").ask("/p-fine", "UnPage", "act")).not.toContain("HUSH");
  expect(await app("routes.yaml", "syntax").ask("/p-ui", "UnUi", "act")).not.toContain("HUSH");
});

test("the answer names the file only in development mode", async () => {
  expect(await app("lay.yaml", "syntax").ask("/p-layout")).not.toContain("lay.yaml");
  vi.stubEnv("MATEU_DEV", "true");
  const answer = await app("lay.yaml", "syntax").ask("/p-layout");
  expect(answer).toContain("lay.yaml, line ");
  expect(answer).not.toContain("HUSH");
});

test("one that is YAML but no page is no different", async () => {
  expect(await app("", "syntax", { "lay.yaml": "layout: {type: NoSuchThing, id: own, eyesOnly: {roles: [boss]}}\n" }).ask("/p-layout")).not.toContain("HUSH");
});

test.each(['"type": Routes', "type : Routes", "type: !!str Routes", "{type: Routes, routes: [", "  type: Routes", "\ufefftype: Routes", "'type': 'UI'", "- one"])("a file of routes is one however its type is written: %s", async (head) => {
  expect(await app("more.yaml", "syntax", { "more.yaml": head }).ask("/p-fine")).toContain("This page is not available.");
});

test("a file known by its name not to be one of routes closes nothing", async () => {
  expect(await app("offline.yaml", "syntax", { "offline.yaml": "datasets:" }).ask("/p-fine")).not.toContain("This page is not available.");
});

const TABLE = JSON.parse(readFileSync(new URL("../../../conformance/client/unreadable-files.json", import.meta.url), "utf8")) as {
  files: { text: string; refused: string[] }[];
  views: { text: string; binds: boolean }[];
};
const NOT_AVAILABLE = "This page is not available.";

test.each(TABLE.files)("it closes what depends on its kind and only that: $text", async ({ text, refused }) => {
  const uses = "layout: {type: VerticalLayout, content: [{type: ComponentRef, ref: bit}]}\n";
  const components = "type: Components\ncomponents:\n  - {id: bit, name: bit, component: {type: VerticalLayout, content: [{type: Button, label: Act, actionId: act}, {type: FormField, id: pick, dataType: string, optionsSource: {ref: src}}]}}\n";
  const { ask } = app("more.yaml", "syntax", { "more.yaml": text, "uses-component.yaml": uses, "components.yaml": components });
  const asked = [...PAGES, "/uses-component"];
  const closed: string[] = [];
  for (const page of asked) if ((await ask(page)).includes(NOT_AVAILABLE)) closed.push(page);
  expect(closed).toEqual(refused[0] === "all" ? asked : refused);
});

test.each(TABLE.views)("the view it names waits for it however it is named: $text", async ({ text, binds }) => {
  const { ask } = app("shown.yaml", "syntax", { "shown.yaml": `${text.replaceAll("{VIEW}", "UnShown")}\nlayout: {` });
  expect(await ask("/un-shown", "UnShown", "act")).toContain(binds ? NOT_AVAILABLE : "ACTED");
});
