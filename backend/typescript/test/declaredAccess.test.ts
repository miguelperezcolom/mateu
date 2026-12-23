// Every place where a role can be declared, in YAML and with a decorator, and what it closes: one test per cell
// and caller. Java, .NET and Python close the same ones (YamlSecuritySyncTest, ActionAccessSyncTest and
// RouteLevelEyesOnlySyncTest; test_rc1_reverify_ports.py and test_class_eyes_only_enforced.py).
//
// Not here: a record class with a role under a crud without one, and a class reached through the page or the menu
// entry that holds it; those rules are the same in every backend.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import {
  app, banner, button, Crud, disabledUnless, eyesOnly, fab, fieldAction, kpi, Listing, listToolbarButton, menuItem, Message, readOnlyUnless,
  section, step, toolbar, ui, viewToolbarButton, Wizard, wizardCompletionAction,
} from "../src/index.js";

type J = Record<string, unknown>;
const boss = { roles: ["boss"] };
const ran: string[] = [];
const run = (what: string): Message => (ran.push(what), new Message("DONE-" + what));

// ── with a decorator ──────────────────────────────────────────────────────────────────────────

@ui("da-view") @eyesOnly(boss)
class View { note = "HUSH-view"; @button() go() { return run("view"); } }

class Row { id = "1"; name = "OPEN-row"; @eyesOnly(boss) pay = "HUSH-cell"; }
@ui("da-crud") @eyesOnly(boss)
class ClosedCrud extends Crud(Row) {
  fetch() { ran.push("fetch"); return [new Row()]; }
  get() { ran.push("get"); return new Row(); }
  save() { ran.push("save"); }
  delete() { ran.push("delete"); }
}
@ui("da-open-crud")
class OpenCrud extends Crud(Row) {
  fetch() { return [new Row()]; }
  get() { return new Row(); }
  save() {}
  delete() {}
  @eyesOnly(boss) @listToolbarButton("HUSH-list-button") closeAll() { return run("list-button"); }
  @disabledUnless(boss) @listToolbarButton("OPEN-disabled") shutAll() { return run("list-disabled"); }
  @eyesOnly(boss) @viewToolbarButton("HUSH-view-button") closeOne() { return run("view-button"); }
}
@ui("da-listing") @eyesOnly(boss)
class ClosedListing extends Listing(Row) { search() { ran.push("rows"); return [new Row()]; } }

@ui("da-wizard") @eyesOnly(boss)
class ClosedWizard extends Wizard { @step(1) name = "HUSH-wizard"; @step(2) other = ""; @wizardCompletionAction() finish() { return run("wizard"); } }

class Inner { open = "OPEN-inner"; @eyesOnly(boss) deep = "HUSH-deep"; @eyesOnly(boss) @button("HUSH-inner-button") innerGo() { return run("inner"); } }
@ui("da-members")
class Members {
  open = "OPEN-page";
  @eyesOnly(boss) own = "HUSH-field";
  inner = new Inner();
  @readOnlyUnless(boss) kept = "KEPT";
  @disabledUnless(boss) held = "HELD";
  @fieldAction("reveal") code = "x";
  @eyesOnly(boss) reveal() { return run("reveal"); }
  @eyesOnly(boss) @button("HUSH-button") closed() { return run("button"); }
  @disabledUnless(boss) @button("Shut") shut() { return run("shut"); }
  @eyesOnly(boss) @toolbar("HUSH-toolbar") bar() { return run("toolbar"); }
  @eyesOnly(boss) @fab("vaadin:plus", "HUSH-fab") float() { return run("fab"); }
  @eyesOnly(boss) @kpi("HUSH-kpi") figure() { return "HUSH-figure"; }
  @eyesOnly(boss) @banner("INFO", "HUSH-banner") notice() { return "HUSH-notice"; }
  @button() tell() { return new Message(`${this.kept}/${this.held}/${this.own}`); }
}
@ui("da-shut") @readOnlyUnless(boss)
class Shut { kept = "KEPT"; @button() tell() { return new Message(this.kept); } }

@ui("da-app") @app({ title: "Desk" })
class Desk {
  @menuItem({ label: "OPEN-entry", route: "/da-members" }) one() {}
  @eyesOnly(boss) @menuItem({ label: "HUSH-entry", route: "/da-members" }) two() {}
  @menuItem({ label: "HUSH-view-entry", view: View }) three() {}
}
@ui("da-closed-app") @app({ title: "HUSH-app" }) @eyesOnly(boss)
class ClosedDesk { @menuItem({ label: "HUSH-inside", route: "/da-members" }) one() {} }

// ── in YAML ───────────────────────────────────────────────────────────────────────────────────

class Pay { salary = "HUSH-salary"; bonus = "OPEN-bonus"; }
class Sheet {
  open = "OPEN-sheet"; text = "HUSH-text"; whole = "HUSH-whole"; under = "HUSH-under"; piece = "HUSH-piece"; part = "HUSH-part"; kept = "KEPT"; held = "HELD"; nest = "NEST";
  pay = new Pay();
  @button() tell() { return new Message([this.text, this.kept, this.held, this.nest, this.pay.salary].join("/").replaceAll("HUSH", "SERVER")); }
  @button() closed() { return run("sheet-closed"); }
  @button() listed() { return run("sheet-listed"); }
}
class Same extends Sheet {}
class Plain { note = "HUSH-plain"; @button() go() { return run("plain"); } }
class Kid { note = "HUSH-kid"; @button() go() { return run("kid"); } }
class RowsOf extends Crud(Row) {
  fetch() { ran.push("bound-fetch"); return [new Row()]; }
  get() { return new Row(); }
  save() { ran.push("bound-save"); }
  delete() { ran.push("bound-delete"); }
}
class Rooted { note = "HUSH-rooted"; @button() go() { return run("rooted"); } }

const root = mkdtempSync(join(tmpdir(), "mateu-declared-access-"));
const FORMS: Record<string, string> = { "a name": "boss", "a list": "[boss]", roles: "{roles: [boss]}", "one role": "{roles: boss}" };
const forms = Object.values(FORMS);
const text = (t: string) => `layout: {type: VerticalLayout, content: [{type: Text, text: ${t}}]}\n`;
const files: Record<string, string> = {
  "routes.yaml": `type: Routes
routes:
${forms.map((f, i) => `  - {route: form${i}, layout: hush.yaml, access: ${f}}\n  - {route: root${i}, layout: root${i}.yaml}\n  - {route: eyes${i}, layout: eyes${i}.yaml}`).join("\n")}
  - route: plain
    viewModel: Plain
    access: boss
    children:
      - {route: kid, viewModel: Kid}
      - {route: leaf, layout: hush.yaml}
  - {route: rows, viewModel: RowsOf, access: {roles: [boss]}}
  - {route: sheet, viewModel: Sheet, layout: sheet.yaml}
  - {route: rooted, viewModel: Rooted, layout: rooted.yaml}
  - {route: things, layout: things.yaml}
  - {route: shell, layout: shell.yaml}
`,
  "hush.yaml": text("HUSH-layout"),
  ...Object.fromEntries(forms.flatMap((f, i) => ["access", "eyesOnly"].map((k) => [`${k === "access" ? "root" : "eyes"}${i}.yaml`, `layout: {type: VerticalLayout, ${k}: ${f}, content: [{type: Text, text: HUSH-root}]}\n`]))),
  "rooted.yaml": "layout: {type: VerticalLayout, eyesOnly: boss, content: [{type: Text, text: HUSH-root}]}\n",
  "inline.yaml": "viewModel: Same\nlayout:\n  type: VerticalLayout\n  content:\n    - {type: FormField, id: text, eyesOnly: boss}\n",
  "actions.yaml": "type: Actions\nactions:\n  - {id: listed, access: boss, steps: []}\n  - {id: closed, steps: []}\n",
  "components.yaml": "type: Components\ncomponents:\n  - name: Piece\n    component: {type: Card, content: {type: FormField, id: piece, eyesOnly: boss}}\n  - name: Whole\n    component: {type: FormField, id: whole}\n",
  "partials/part.yaml": "type: Partial\neyesOnly: boss\ncontent:\n  - {type: FormField, id: part}\n  - {type: Text, text: HUSH-partial}\n",
  "partials/open.yaml": "content:\n  - {type: Text, text: HUSH-by-reference}\n",
  "sheet.yaml": `layout:
  type: VerticalLayout
  content:
    - {type: FormField, id: open}
    - {type: FormField, id: text, eyesOnly: boss}
    - {type: ComponentRef, ref: Whole, access: boss}
    - {type: Card, access: [boss], content: {type: FormField, id: under}}
    - {type: ComponentRef, ref: Piece}
    - {type: Partial, ref: part}
    - {type: FormField, id: kept, readOnlyUnless: boss}
    - {type: FormField, id: held, disabledUnless: boss}
    - {type: VerticalLayout, readOnlyUnless: boss, content: [{type: FormField, id: nest}]}
    - {type: FormField, id: pay-salary, eyesOnly: boss}
    - {type: Button, label: Closed, actionId: closed}
    - {type: Button, label: Listed, actionId: listed}
actions:
  - {id: closed, access: boss}
`,
  "things.yaml": `layout:
  type: VerticalLayout
  content:
    - {type: Text, text: OPEN-things}
${forms.flatMap((f) => ["access", "eyesOnly"].map((k) => `    - {type: Text, text: HUSH-node, ${k}: ${f}}`)).join("\n")}
    - {type: Card, content: {type: Text, text: HUSH-single, access: boss}}
    - {type: Partial, ref: open, eyesOnly: boss}
    - {type: Partial, ref: part}
    - {type: ComponentRef, ref: Whole, eyesOnly: boss, label: HUSH-reference}
    - {type: RouteLink, label: HUSH-link, route: /plain}
    - {type: VerticalLayout, readOnlyUnless: boss, content: [{type: FormField, id: far, label: Far}]}
    - {type: Button, id: b1, label: Shut, actionId: shut-action}
    - {type: Button, id: b2, label: Shut, actionId: listed}
actions:
  - {id: shut-action, access: boss, js: "'HUSH-action'"}
  - {id: hid-action, eyesOnly: boss, js: "'HUSH-eyes-action'"}
`,
  "shell.yaml": `layout:
  type: AppShell
  title: Shell
  menu:
    - {type: RouteLink, label: OPEN-entry, route: /things}
    - {type: RouteLink, label: HUSH-access, route: /things, access: boss}
    - {type: RouteLink, label: HUSH-eyes, route: /things, eyesOnly: boss}
    - {type: RouteLink, label: HUSH-closed-route, route: /plain}
    - {type: Menu, label: HUSH-group, submenu: [{type: RouteLink, label: HUSH-nested, route: /things, access: boss}]}
`,
};
for (const [name, content] of Object.entries(files)) {
  const at = join(root, name);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, content);
}
afterAll(() => rmSync(root, { recursive: true, force: true }));

const classes = [View, ClosedCrud, OpenCrud, ClosedListing, ClosedWizard, Members, Shut, Desk, ClosedDesk, Sheet, Same, Plain, Kid, RowsOf, Rooted];
const quiet = { warn() {}, error() {}, info() {} } as never;
const handler = createSyncHandler(new MateuRegistry(classes as never), { specsDirectory: root, logger: quiet });
const as = async (who: CallerIdentity | null, rq: J): Promise<string> =>
  JSON.stringify(await withRequest({ identity: who }, () => handler.handle({ consumedRoute: "", componentState: {}, ...rq } as never)));
const BOSS: CallerIdentity = { roles: ["boss"] };
const OTHERS: [string, CallerIdentity | null][] = [["nobody", null], ["a clerk", { roles: ["clerk"] }]];
beforeEach(() => void ran.splice(0));

/** The place, a request it closes, and what whoever it is for gets of it (nothing to look for: it runs). */
type Cell = [string, J, string?];
const act = (type: string, route: string, actionId: string, more: J = {}): J => ({ route, consumedRoute: route, serverSideType: type, actionId, ...more });

const REFUSED: Cell[] = [
  ["@eyesOnly on a view", { route: "/da-view" }, "HUSH-view"],
  ["@eyesOnly on a view: its action", act("View", "/da-view", "go"), "DONE-view"],
  ["@eyesOnly on a crud", { route: "/da-crud" }],
  ["@eyesOnly on a crud: its rows", act("ClosedCrud", "/da-crud", "search"), "OPEN-row"],
  ["@eyesOnly on a crud: a record", { route: "/da-crud/1" }, "OPEN-row"],
  ["@eyesOnly on a crud: its form", { route: "/da-crud/new" }],
  ["@eyesOnly on a crud: saving", act("ClosedCrud", "/da-crud/1/edit", "save", { componentState: { id: "1", name: "x" } })],
  ["@eyesOnly on a crud: deleting", act("ClosedCrud", "/da-crud/1", "delete", { componentState: { id: "1" } })],
  ["@eyesOnly on a listing", { route: "/da-listing" }],
  ["@eyesOnly on a listing: its rows", act("ClosedListing", "/da-listing", "search"), "OPEN-row"],
  ["@eyesOnly on a wizard", { route: "/da-wizard" }, "HUSH-wizard"],
  ["@eyesOnly on a wizard: its end", act("ClosedWizard", "/da-wizard", "finish", { componentState: { name: "a", other: "b", _step: 2 } })],
  ["@eyesOnly on an app", { route: "/da-closed-app" }, "HUSH-app"],
  ["@eyesOnly on a button", act("Members", "/da-members", "closed"), "DONE-button"],
  ["@disabledUnless on a button", act("Members", "/da-members", "shut"), "DONE-shut"],
  ["@eyesOnly on a toolbar button", act("Members", "/da-members", "bar"), "DONE-toolbar"],
  ["@eyesOnly on a floating button", act("Members", "/da-members", "float"), "DONE-fab"],
  ["@eyesOnly on a field's action", act("Members", "/da-members", "fieldaction-code-reveal"), "DONE-reveal"],
  ["@eyesOnly on a section's button", act("Members", "/da-members", "nested-form-action-inner-innerGo"), "DONE-inner"],
  ["@eyesOnly on a list's button", act("OpenCrud", "/da-open-crud", "action-on-row-closeAll"), "DONE-list-button"],
  ["@disabledUnless on a list's button", act("OpenCrud", "/da-open-crud", "action-on-row-shutAll"), "DONE-list-disabled"],
  ["@eyesOnly on a record's button", act("OpenCrud", "/da-open-crud/1", "action-on-view-closeOne", { componentState: { id: "1" } }), "DONE-view-button"],
  ...Object.keys(FORMS).flatMap((form, i): Cell[] => [
    [`access: on a route, as ${form}`, { route: `/form${i}` }, "HUSH-layout"],
    [`access: on a layout's root, as ${form}`, { route: `/root${i}` }, "HUSH-root"],
    [`eyesOnly: on a layout's root, as ${form}`, { route: `/eyes${i}` }, "HUSH-root"],
  ]),
  ["access: on a route with a class", { route: "/plain" }, "HUSH-plain"],
  ["access: on a route with a class: its action", act("Plain", "/plain", "go"), "DONE-plain"],
  ["access: on a route with a class, by its type", act("Plain", "", "go"), "DONE-plain"],
  ["access: on a route with a class, by its type at another", act("Plain", "/things", "go")],
  ["access: on a route, for a child with a class", { route: "/plain/kid" }, "HUSH-kid"],
  ["access: on a route, for a child with a class: its action", act("Kid", "/plain/kid", "go"), "DONE-kid"],
  ["access: on a route, for a child with a layout", { route: "/plain/leaf" }, "HUSH-layout"],
  ["access: on a route with a crud", { route: "/rows" }],
  ["access: on a route with a crud: its rows", act("RowsOf", "/rows", "search"), "OPEN-row"],
  ["access: on a route with a crud: a record", { route: "/rows/1" }],
  ["access: on a route with a crud: saving", act("RowsOf", "/rows/1/edit", "save", { componentState: { id: "1", name: "x" } })],
  ["access: on a route with a crud: deleting", act("RowsOf", "/rows", "action-on-row-delete", { parameters: { _clickedRow: { id: "1" } } })],
  ["eyesOnly: on the root of a class's layout", { route: "/rooted" }, "HUSH-rooted"],
  ["eyesOnly: on the root of a class's layout: its action", act("Rooted", "/rooted", "go"), "DONE-rooted"],
  ["access: on an action of a class's layout", act("Sheet", "/sheet", "closed"), "DONE-sheet-closed"],
  ["access: on an action of a class's layout, by its type", act("Sheet", "", "closed"), "DONE-sheet-closed"],
  ["access: on an action of the catalogue", act("Sheet", "/sheet", "listed"), "DONE-sheet-listed"],
];

describe.each(OTHERS)("closed to %s", (_who, who) => {
  test.each(REFUSED)("%s", async (_place, rq) => {
    await expect(as(who, rq)).rejects.toThrow(/refused|denied|not allowed|reach/);
    expect(ran).toEqual([]);
  });
});
test.each(REFUSED.filter(([, , got]) => got))("open to whoever it is for: %s", async (_place, rq, got) => expect(await as(BOSS, rq)).toContain(got));

/** The page, and everything of it that is only for the boss. */
const LEFT_OUT: [string, J, string[]][] = [
  ["the members of a class", { route: "/da-members" }, ["HUSH-field", "HUSH-deep", "HUSH-button", "HUSH-toolbar", "HUSH-fab", "HUSH-kpi", "HUSH-figure", "HUSH-banner", "HUSH-notice", "HUSH-inner-button"]],
  ["a crud's buttons", { route: "/da-open-crud" }, ["HUSH-list-button"]],
  ["a crud's columns and rows", act("OpenCrud", "/da-open-crud", "search"), ["HUSH-cell"]],
  ["a record and its buttons", { route: "/da-open-crud/1" }, ["HUSH-cell", "HUSH-view-button"]],
  ["an app's menu", { route: "/da-app" }, ["HUSH-entry", "HUSH-view-entry"]],
  ["a class's layout", { route: "/sheet" }, ["HUSH-text", "HUSH-whole", "HUSH-under", "HUSH-piece", "HUSH-part", "HUSH-salary"]],
  ["a class's layout, by its type", { route: "", serverSideType: "Sheet" }, ["HUSH-text", "HUSH-whole", "HUSH-under", "HUSH-piece", "HUSH-part", "HUSH-salary"]],
  ["the layout of a class it names itself", { route: "", serverSideType: "Same" }, ["HUSH-text"]],
  ["a layout", { route: "/things" }, ["HUSH-node", "HUSH-single", "HUSH-by-reference", "HUSH-partial", "HUSH-link", "HUSH-action", "HUSH-eyes-action"]],
  ["a shell's menu", { route: "/shell" }, ["HUSH-access", "HUSH-eyes", "HUSH-closed-route", "HUSH-group", "HUSH-nested"]],
];
describe.each(OTHERS)("left out for %s", (_who, who) => {
  test.each(LEFT_OUT)("%s", async (_place, rq, only) => {
    const answer = await as(who, rq);
    expect(only.filter((x) => answer.includes(x))).toEqual([]);
    expect(answer).toContain("OPEN-");
  });
});
test.each(LEFT_OUT)("in for whoever it is for: %s", async (_place, rq, only) => {
  const answer = await as(BOSS, rq);
  expect(only.filter((x) => !answer.includes(x))).toEqual([]);
});

const sent = { kept: "SENT", held: "SENT", nest: "SENT", text: "SENT", own: "SENT", pay: { salary: "SENT" }, "pay-salary": "SENT" };
test.each([
  ["a field's decorators", act("Members", "/da-members", "tell")],
  ["a class's decorator", act("Shut", "/da-shut", "tell")],
  ["a class's layout", act("Sheet", "/sheet", "tell")],
  ["a class's layout, by its type", act("Sheet", "", "tell")],
])("what they may not change is not theirs to say: %s", async (_place, rq) => {
  for (const [, who] of OTHERS) {
    const answer = await as(who, { ...rq, componentState: sent }).catch((e: Error) => (expect(e.constructor.name).toMatch(/Forbidden/), ""));
    expect(answer).not.toContain("SENT");
  }
  expect(await as(BOSS, { ...rq, componentState: sent })).toContain("SENT");
});

test("a layout draws what they may not change, or run, as such", async () => {
  const find = (answer: string, id: string): J[] => {
    const out: J[] = [];
    JSON.parse(answer, (_k, v) => (v && typeof v === "object" && (v.fieldId === id || v.actionId === id || v.metadata?.fieldId === id) ? (out.push(v.metadata ?? v), v) : v));
    return out;
  };
  for (const [, who] of OTHERS) {
    const answer = await as(who, { route: "/things" });
    expect(find(answer, "far")[0]?.["readOnly"]).toBe(true);
    for (const id of ["shut-action", "listed"]) expect(find(answer, id)[0]?.["disabled"], id).toBe(true);
  }
  const answer = await as(BOSS, { route: "/things" });
  expect(find(answer, "far")[0]?.["readOnly"]).not.toBe(true);
  expect(find(answer, "listed")[0]?.["disabled"]).not.toBe(true);
});
