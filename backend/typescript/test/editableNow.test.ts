// The TypeScript half of `conformance/lists-in-tabs/editable-now.json`: what is drawn with no input is not the
// request's to say, whatever locks it.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import * as api from "../src/index.js";
import {
  button, Crud, disabled, disabledUnless, editableOnlyWhenCreating, eyesOnly, generatedValue, hidden, notice, plainText,
  readOnly, readOnlyUnless, RouteEntrySupplier, stereotype, section, subresource, textField, typeName, ui, UserFacingException, type RouteEntry,
} from "../src/index.js";

type J = Record<string, any>;
const SPEC = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/editable-now.json", import.meta.url), "utf8")) as J;
const RAN: unknown[] = [];
const LISTED: unknown[] = [];
const BOSS = { roles: ["boss"] };

class Row {
  id = "";
}
class Rows extends Crud(Row) {
  bookingId: string | null = null;
  fetch(): Row[] {
    LISTED.push(this.bookingId);
    return [];
  }
  get(): Row | undefined {
    return undefined;
  }
  save(): void {}
  delete(): void {}
}
class Page {
  @subresource(Rows) rows: Rows | null = null;

  @readOnly() kept = "k";
  @button("Pay", { enabledWhen: "state.bookingId == 'B'", disabledReason: "not for [${state.bookingId}]" }) pay(): void {
    RAN.push((this as J)["bookingId"]);
  }
}
@ui("/x/free") class Free extends Page { bookingId = "A"; }
@ui("/x/ro") class ReadOnlyOne extends Page { @readOnly() bookingId = "A"; }
@ui("/x/pt") class PlainTextOne extends Page { @plainText() bookingId = "A"; }
@ui("/x/di") class DisabledOne extends Page { @disabled() bookingId = "A"; }
@ui("/x/hi") class HiddenOne extends Page { @hidden() bookingId = "A"; }
@ui("/x/ge") class Generated extends Page { @generatedValue(() => "x") bookingId = "A"; }
@ui("/x/ec") class OnlyCreating extends Page { @editableOnlyWhenCreating() bookingId = "A"; }
@ui("/x/ru") class Unless extends Page { @readOnlyUnless(BOSS) bookingId = "A"; }
@ui("/x/du") class DisUnless extends Page { @disabledUnless(BOSS) bookingId = "A"; }
@ui("/x/eo") class Eyes extends Page { @eyesOnly(BOSS) bookingId = "A"; }
@ui("/x/no") class NoticeOne extends Page { @notice() bookingId = "A"; }
@ui("/x/te") class TextOne extends Page { @textField() bookingId = "A"; }
@ui("/x/ba") class Badge extends Page { @stereotype("badge") bookingId = "A"; }
@ui("/x/dn") class Dense extends Page { @section("One", { dense: true }) bookingId = "A"; }
@ui("/x/pl") class Listed extends Page { @section("One", { propertyList: true }) bookingId = "A"; }
@readOnly() @ui("/x/rc") class ReadOnlyClass extends Page { bookingId = "A"; }
@readOnlyUnless(BOSS) @ui("/x/uc") class UnlessClass extends Page { bookingId = "A"; }
@ui("/x/rs") class ReadOnlySupplied extends Page { bookingId = "A"; isReadOnly(name: string): boolean { return name === "bookingId"; } }
@ui("/x/vs") class HiddenSupplied extends Page { bookingId = "A"; isHidden(name: string): boolean { return name === "bookingId"; } }
@ui("/x/ds") class DisabledSupplied extends Page { bookingId = "A"; isDisabled(name: string): boolean { return name === "bookingId"; } }
@ui("/x/ss") class ShownSupplied extends Page { bookingId = "A"; stereotypeOf(name: string): string | null { return name === "bookingId" ? "plainText" : null; } }
const PAGES: Record<string, Function> = {
  free: Free, readOnly: ReadOnlyOne, plainText: PlainTextOne, disabled: DisabledOne, hidden: HiddenOne, generatedValue: Generated,
  editableOnlyWhenCreating: OnlyCreating, readOnlyUnless: Unless, disabledUnless: DisUnless, eyesOnly: Eyes, notice: NoticeOne, text: TextOne,
  badgeStereotype: Badge, dense: Dense, propertyList: Listed, readOnlyClass: ReadOnlyClass, readOnlyUnlessClass: UnlessClass, readOnlySupplier: ReadOnlySupplied,
  visibilitySupplier: HiddenSupplied, disabledSupplier: DisabledSupplied, stereotypeSupplier: ShownSupplied,
};

class Part { ref = "A"; }
@readOnly() class ShutPart { ref = "A"; }
@ui("/x/s1") class ShutField { @readOnly() section = new Part(); }
@ui("/x/s2") class ShutClass { section = new ShutPart(); }
@ui("/x/s3") class ShutRole { @readOnlyUnless(BOSS) section = new Part(); }
const SECTIONS: Record<string, Function> = { readOnlyField: ShutField, readOnlyClass: ShutClass, readOnlyUnlessField: ShutRole };

@ui("/x/form")
class Form {
  other = false;
  one = "";
  left = "";
  right = "";
  note = "";
  @readOnly() admin = false;
  @readOnly() confirmed = false;
  address = "home";
  discount = "none";
  two = "2";
  three = "3";
  broken = "b";
  isReadOnly(name: string): boolean {
    if (name === "broken" && this.note === "fail") throw new Error("nobody knows");
    const shut: Record<string, boolean> = {
      address: this.confirmed || !this.other, discount: !this.admin, two: this.one !== "go", three: this.two !== "go", left: !!this.right, right: !!this.left,
    };
    return shut[name] ?? false;
  }
  @button() confirm(): this {
    this.confirmed = true;
    return this;
  }
}
@ui("/x/fails")
class Fails {
  @readOnly() bookingId = "A";
  note = "";
  onHydrated(): void {
    if (this.note) throw new Error("it cannot go on");
  }
}

@ui("/x/trimmed")
class Trimmed {
  @readOnly() status = "closed";
  note = "";
  @button("Pay", { enabledWhen: "state.note.trim() != 'x' && state.status == 'open'" }) pay(): void {
    RAN.push("trimmed");
  }
}
@ui("/x/tree")
class Tree {
  @readOnly() status = "closed";
  note = "";
  component(): unknown {
    if (this.note === "fail") throw new Error("it cannot be drawn");
    return new api.Button({ label: "Pay", actionId: "pay", enabledWhen: "state.status == 'open'" } as never);
  }
  @api.action() pay(): void {
    RAN.push("tree");
  }
}

class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    const at = (route: string, cls: Function, url: string): RouteEntry => ({ route, viewModel: typeName(cls), data: { url: "http://up.test" + url, proxy: true } }) as RouteEntry;
    return [
      ...Object.entries(PAGES).map(([kind, cls]) => at("now/" + kind, cls, "/now/${state.bookingId}")),
      ...Object.entries(SECTIONS).map(([kind, cls]) => at("now/section/" + kind, cls, "/now/${state.section.ref}")),
      at("now/form", Form, "/form/${state.address}/${state.discount}/${state.two}/${state.three}/${state.left}/${state.right}/${state.broken}"),
      at("now/fails", Fails, "/now/${state.bookingId}"),
    ];
  }
}

const asked: string[] = [];
beforeEach(() => {
  asked.length = RAN.length = LISTED.length = 0;
  vi.stubGlobal("fetch", (to: string) => {
    asked.push(new URL(to).pathname);
    return Promise.resolve(new Response("[]"));
  });
});
afterEach(() => vi.unstubAllGlobals());

const make = () => createSyncHandler(new MateuRegistry([...Object.values(PAGES), ...Object.values(SECTIONS), Part, ShutPart, Form, Fails, Trimmed, Tree, Rows, Routes] as never), {});
type Handler = ReturnType<typeof make>;
const send = async (handler: Handler, cls: Function, route: string, actionId = "", componentState: J = {}, parameters: J = {}, roles: string[] = []): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({ identity: { name: "u", roles } } as never, () => handler.handle(structuredClone({ route, consumedRoute: cls === Rows ? route.split("?")[0] : "_empty", serverSideType: typeName(cls), actionId, componentState, parameters }) as never)))) as J;
const stateOf = (answer: J): J => ({ ...answer["fragments"][0]["component"]?.["initialData"], ...answer["fragments"][0]["state"] });
const bare = (state: J): J => Object.fromEntries(Object.entries(state).filter(([k]) => k !== "_pageSeal"));
const walk = (node: unknown): J[] => (Array.isArray(node) ? node.flatMap(walk) : node && typeof node === "object" ? [node as J, ...Object.values(node).flatMap(walk)] : []);

/** Where the source called, or null when a reload was asked for. */
async function called(handler: Handler, cls: Function, route: string, state: J, roles: string[] = []): Promise<string | null> {
  asked.length = 0;
  try {
    await send(handler, cls, route, "__restfetch__", state, { _sourceKind: "data", _sourceId: "" }, roles);
  } catch (e) {
    if (e instanceof UserFacingException) expect(String(e)).toContain("Reload");
    expect(asked).toEqual([]);
    return null;
  }
  return asked[0] ?? null;
}

test.each([...SPEC["locks"]["kinds"], SPEC["locks"]["free"]] as string[])("what is drawn and what is accepted agree: %s", async (kind) => {
  const [handler, cls, route, free] = [make(), PAGES[kind]!, "/now/" + kind, kind === SPEC["locks"]["free"]];
  const page = await send(handler, cls, route);
  const inputs = walk(page).filter((n) => n["fieldId"] === "bookingId" && !n["readOnly"] && !["plainText", "badge"].includes(n["stereotype"]));
  expect(inputs.length > 0).toBe(free || ["disabled", "hidden", "disabledUnless", "disabledSupplier"].includes(kind));
  const drawn = stateOf(page);
  expect(await called(handler, cls, route, drawn)).toBe("/now/A");
  for (const state of [{ ...drawn, bookingId: "B" }, { ...bare(drawn), bookingId: "B" }, { bookingId: "B" }]) {
    expect(free ? ["/now/B"] : ["/now/A", null]).toContain(await called(handler, cls, route, state));
    RAN.length = LISTED.length = 0;
    await send(handler, cls, route, "pay", state).catch(() => undefined);
    expect(RAN.length > 0).toBe(free);
    const island = await send(handler, cls, route, "", state).then((a) => walk(a).find((n) => n["serverSideType"] === typeName(Rows)), () => undefined);
    if (island) await send(handler, Rows, island["route"], "search", { ...island["initialData"], page: 0, size: 10 }).catch(() => undefined);
    for (const parent of LISTED) expect(parent).toBe(free ? "B" : "A");
  }
});

test.each(SPEC["sections"]["kinds"] as string[])("a locked section locks what it holds: %s", async (kind) => {
  const [handler, cls, route] = [make(), SECTIONS[kind]!, "/now/section/" + kind];
  const drawn = stateOf(await send(handler, cls, route));
  expect(await called(handler, cls, route, drawn)).toBe("/now/A");
  for (const state of [{ ...drawn, section: { ref: "B" } }, { ...drawn, "section-ref": "B" }, { ...bare(drawn), section: { ref: "B" } }, { "section-ref": "B" }])
    expect(["/now/A", null]).toContain(await called(handler, cls, route, state));
});

test.each((SPEC["unlocks"]["cases"] as J[]).map((c) => [c["name"], c] as [string, J]))("what unlocks a field is something the user could edit: %s", async (_name, c) => {
  const handler = make();
  let drawn: J = c["drawn"] === false ? {} : stateOf(await send(handler, Form, "/now/form"));
  if (c["after"]) drawn = stateOf(await send(handler, Form, "/now/form", c["after"], drawn));
  if (!c["token"]) drawn = bare(drawn);
  expect(await called(handler, Form, "/now/form", { ...drawn, ...c["state"] })).toBe(c["asks"] === null ? null : "/form/" + c["asks"]);
});

test("a page that cannot be made of a request leaves it nothing to say", async () => {
  const handler = make();
  const drawn = stateOf(await send(handler, Fails, "/now/fails"));
  for (const state of [{ ...drawn, bookingId: "B" }, { ...bare(drawn), bookingId: "B" }, { bookingId: "B" }]) {
    await called(handler, Fails, "/now/fails", { ...state, note: "bound" });
    expect(asked).not.toContain("/now/B");
  }
});

test("what one caller can edit is not kept for another", async () => {
  const handler = make();
  for (const [roles, says] of [[["boss"], "/now/B"], [[], "/now/A"], [["boss"], "/now/B"]] as [string[], string][]) {
    const drawn = stateOf(await send(handler, Unless, "/now/readOnlyUnless", "", {}, {}, roles));
    expect(await called(handler, Unless, "/now/readOnlyUnless", { ...drawn, bookingId: "B" }, roles)).toBe(says);
  }
});

test("a reason does not say what the user may not see", async () => {
  const handler = make();
  const drawn = stateOf(await send(handler, Eyes, "/now/eyesOnly"));
  await expect(send(handler, Eyes, "/now/eyesOnly", "pay", drawn)).rejects.toThrow("not for []");
});

test.each([[Trimmed, null], [Trimmed, {}], [Trimmed, [1]], [Tree, ""], [Tree, "fail"]] as [Function, unknown][])("what fails opens no button: %s %s", async (cls, note) => {
  await expect(send(make(), cls, cls === Tree ? "/x/tree" : "/x/trimmed", "pay", { note, status: "open" })).rejects.toThrow(UserFacingException);
  expect(RAN).toEqual([]);
});

test.each([...SPEC["yaml"]["kinds"], SPEC["yaml"]["free"]] as string[])("a page with no class locks too: %s", async (kind) => {
  const free = kind === SPEC["yaml"]["free"];
  const [dir, route] = [mkdtempSync(join(tmpdir(), "now-")), `now-yaml-${kind}`];
  const lock = free ? "required: false" : (SPEC["yaml"]["lock"] as string).replace("<kind>", kind);
  writeFileSync(join(dir, "routes.yaml"), `type: Routes\nroutes:\n  - {route: ${route}, layout: ${route}.yaml, state: {bookingId: A}}\n`);
  writeFileSync(
    join(dir, `${route}.yaml`),
    'actions:\n  - id: load\n    restAction:\n      source: {url: "http://up.test/now/${state.bookingId}", method: GET, proxy: true}\n' +
      `layout:\n  type: VerticalLayout\n  content:\n    - ${(SPEC["yaml"]["field"] as string).replace("<lock>", lock)}\n`,
  );
  const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: dir });
  const load = async (componentState: J, parameters: J = {}, query: J = {}): Promise<string[]> => {
    asked.length = 0;
    await withRequest({ identity: { name: "u", roles: [] }, query } as never, () => handler.handle({ route: "/" + route, consumedRoute: "/" + route, serverSideType: "", actionId: "__restfetch__", componentState, parameters: { _sourceKind: "action", _sourceId: "load", ...parameters } } as never));
    return asked;
  };
  expect(await load({ bookingId: "B" })).toEqual([free ? "/now/B" : "/now/A"]);
  if (free) return;
  expect(await load({})).toEqual(["/now/A"]);
  expect(await load({ bookingId: "A" }, { bookingId: "B" })).toEqual(["/now/A"]);
  expect(await load({}, {}, { bookingId: "B" })).toEqual(["/now/A"]);
});

test("every marker says whether it locks", () => {
  const known = new Set(["lock", "sometimes", "no", "typescript"].flatMap((kind) => (SPEC["markers"][kind] ?? []) as string[]));
  const source = readFileSync(new URL("../src/uidl/decorators.ts", import.meta.url), "utf8");
  const ours = [...source.matchAll(/^export (?:const|function) (\w+)[^\n]*AnyDecorator/gm)].map((m) => m[1]!);
  expect(ours.length).toBeGreaterThan(50);
  expect(ours.filter((name) => !known.has(name) && name in api), "say in editable-now.json whether it locks").toEqual([]);
});
