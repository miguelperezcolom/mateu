// The options a server fetches for a field of a list's record: its form asks for them with the class the page names,
// which is the list's.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, eyesOnly, hiddenInList, readOnly, restOptions, subresource, typeName, ui } from "../src/index.js";

type J = Record<string, any>;
const UP = "http://up.test";
const BOSS = { roles: ["boss"] };

class Sheet {
  id = "";
  name = "";
  @hiddenInList() @restOptions({ url: UP + "/countries", proxy: true }) country = "";
  @hiddenInList() @restOptions({ url: UP + "/rooms/${state.id}", proxy: true }) room = "";
  @hiddenInList() @eyesOnly(BOSS) @restOptions({ url: UP + "/grades", proxy: true }) grade = "";
  @hiddenInList() @readOnly() owner = "nobody";
  @hiddenInList() @restOptions({ url: UP + "/mates/${state.owner}", proxy: true }) mate = "";
  @hiddenInList() @restOptions({ url: UP + "/direct" }) direct = "";
}
@eyesOnly(BOSS)
class ClosedSheet extends Sheet {}

const found = <T extends Sheet>(sheet: T, id: string): T | null => (id === "7" ? Object.assign(sheet, { id, owner: "eve" }) : null);
@ui("/sheets")
class Open extends Crud(Sheet) {
  fetch() { return [found(new Sheet(), "7")!]; }
  get(id: string) { return found(new Sheet(), id); }
  save() {}
  delete() {}
}
@ui("/closed")
@eyesOnly(BOSS)
class Closed extends Crud(Sheet) {
  fetch() { return [found(new Sheet(), "7")!]; }
  get(id: string) { return found(new Sheet(), id); }
  save() {}
  delete() {}
}
@ui("/records")
class Records extends Crud(ClosedSheet) {
  fetch() { return [found(new ClosedSheet(), "7")!]; }
  get(id: string) { return found(new ClosedSheet(), id); }
  save() {}
  delete() {}
}

@ui("/holder")
class Holder {
  name = "Holder";
  @subresource(Open) sheets = undefined;
}

const ANSWER = [{ value: "ES", label: "Spain" }];
const called: string[] = [];
beforeEach(() => {
  called.length = 0;
  vi.stubGlobal("fetch", (to: string) => {
    called.push(String(to));
    return Promise.resolve(new Response(JSON.stringify(ANSWER)));
  });
});
afterEach(() => vi.unstubAllGlobals());

let specsDirectory: string | undefined;
const as = async (roles: string[], rq: J): Promise<J> => {
  const handler = createSyncHandler(new MateuRegistry([Open, Closed, Records, Holder, Sheet, ClosedSheet]), specsDirectory ? { specsDirectory } : {});
  return JSON.parse(JSON.stringify(await withRequest({ identity: { name: "ana", roles } } as never, () => handler.handle(rq as never)))) as J;
};
/** The class the form names, as the browser sends it back. */
const namedByThePage = async (route: string, base: string): Promise<string> => {
  const named: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const { type, serverSideType } = node as J;
    if (type === "ServerSide" && serverSideType) named.push(serverSideType as string);
    Object.values(node).forEach(walk);
  };
  walk(await as(["boss"], { route, consumedRoute: base }));
  expect(named).not.toEqual([]);
  return named.at(-1)!;
};
const ask = async (route: string, base: string, field: string, roles: string[] = [], named?: string, state: J = {}): Promise<unknown> =>
  (await as(roles, {
    route, consumedRoute: base, actionId: "__restfetch__", serverSideType: named ?? (await namedByThePage(route, base)),
    componentState: { id: "7", ...state }, parameters: { _sourceKind: "options", _sourceId: field },
  }))["appData"]["_restfetch"];

test.each(["/sheets/7/edit", "/sheets/new", "/sheets/7", "/sheets"])("the select of a record's form gets its options: %s", async (route) => {
  expect(await ask(route, "/sheets", "country")).toEqual(ANSWER);
  expect(called).toEqual([UP + "/countries"]);
});

test("a source that says the record is asked for that record", async () => {
  expect(await ask("/sheets/7/edit", "/sheets", "room")).toEqual(ANSWER);
  expect(called).toEqual([UP + "/rooms/7"]);
});

test("a request that names the record's class goes on as it was", async () => {
  expect(await ask("/sheets/7/edit", "/sheets", "country", [], typeName(Sheet))).toEqual(ANSWER);
});

test.each([
  ["/sheets/7/edit", {}, "eve"],
  ["/sheets/7/edit", { owner: "mallory" }, "eve"],
  ["/sheets", { owner: "mallory" }, "eve"], // in a drawer over the list
  ["/sheets/new", { id: "", owner: "mallory" }, "nobody"],
  ["/sheets", { id: "", owner: "mallory" }, "nobody"],
] as [string, J, string][])("what the user cannot change is the record's to say: %s %j", async (route, state, owner) => {
  expect(await ask(route, "/sheets", "mate", [], undefined, state)).toEqual(ANSWER);
  expect(called).toEqual([`${UP}/mates/${owner}`]);
});

test("records not everybody may open, and new ones they may make", async () => {
  specsDirectory = mkdtempSync(join(tmpdir(), "options-"));
  writeFileSync(join(specsDirectory, "routes.yaml"), "type: Routes\nroutes:\n  - {route: 'sheets/:id', access: {roles: [boss]}}\n");
  try {
    await expect(ask("/sheets", "/sheets", "mate")).rejects.toMatchObject({ name: "MateuForbiddenException" });
    expect(called).toEqual([]);
    expect(await ask("/sheets", "/sheets", "mate", ["boss"])).toEqual(ANSWER);
    expect(await ask("/sheets", "/sheets", "mate", [], undefined, { id: "" })).toEqual(ANSWER);
    expect(called).toEqual([`${UP}/mates/eve`, `${UP}/mates/nobody`]);
  } finally {
    specsDirectory = undefined;
  }
});

test("a field a file of the record hides", async () => {
  specsDirectory = mkdtempSync(join(tmpdir(), "options-"));
  writeFileSync(join(specsDirectory, "routes.yaml"), `type: Routes\nroutes:\n  - {route: sheet-card, layout: sheet-card.yaml, viewModel: ${typeName(Sheet)}}\n`);
  writeFileSync(join(specsDirectory, "sheet-card.yaml"), "layout:\n  type: VerticalLayout\n  content:\n    - {type: FormField, id: name, label: Name, dataType: string}\n    - {type: FormField, id: country, label: Country, dataType: string, eyesOnly: boss}\n");
  try {
    await expect(ask("/sheets/7/edit", "/sheets", "country")).rejects.toMatchObject({ name: "MateuForbiddenException" });
    expect(called).toEqual([]);
    expect(await ask("/sheets/7/edit", "/sheets", "country", ["boss"])).toEqual(ANSWER);
  } finally {
    specsDirectory = undefined;
  }
});

test.each(["/_subresource/Holder/sheets", "/_subresource/Holder/sheets/7/edit"])("a list inside a page too: %s", async (route) => {
  expect(await ask(route, "/holder", "room", [], typeName(Open))).toEqual(ANSWER);
  expect(called).toEqual([UP + "/rooms/7"]);
});

test.each([
  ["the field's", Open, "/sheets", "grade"],
  ["the list's", Closed, "/closed", "country"],
  ["the record's class's", Records, "/records", "country"],
] as const)("without the role nobody asks the source: the role is %s", async (_, cls, base, field) => {
  const at = base + "/7/edit";
  expect(await ask(at, base, field, ["boss"], typeName(cls))).toEqual(ANSWER);
  called.length = 0;
  await expect(ask(at, base, field, ["staff"], typeName(cls))).rejects.toMatchObject({ name: "MateuForbiddenException" });
  expect(called).toEqual([]);
});

test("what the record does not declare is still nothing", async () => {
  expect(await ask("/sheets/7/edit", "/sheets", "name")).toEqual({});
  expect(await ask("/sheets/7/edit", "/sheets", "nothing")).toEqual({});
  await expect(ask("/sheets/7/edit", "/sheets", "direct")).rejects.toMatchObject({ name: "MateuForbiddenException" }); // the browser's to call
  expect(called).toEqual([]);
});
