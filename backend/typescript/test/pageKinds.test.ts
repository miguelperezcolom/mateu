// The TypeScript half of `conformance/lists-in-tabs/page-kinds.json`: the parent of an embedded list comes
// from the page's address for EVERY kind of page. The kinds are read off the framework's own source, so a
// new one fails here until it is covered; and nothing but `pageScope` may bind a request to a page.
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import {
  button, CollectionDetail, Crud, Dialog, Drawer, EditableView, EmbeddedView, GeneralOverview, LongTask, MateuForbiddenException, readOnly, RouteEntrySupplier, step, subresource, typeName,
  ui, VerticalLayout, viewToolbarButton, Wizard, type Component, type RouteEntry,
} from "../src/index.js";

type J = Record<string, any>;
const CASES = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/page-kinds.json", import.meta.url), "utf8")) as J;
const SPEC = CASES["kinds"] as Record<string, J>;
const store: (string | null)[] = [];

class Row {
  id = "r1";
  name = "row";
}
class ListOf extends Crud(Row) {
  parentId: string | null = null;
  fetch(): Row[] {
    store.push(this.parentId);
    return [new Row()];
  }
  get(): Row {
    store.push(this.parentId);
    return new Row();
  }
  save(): void {
    store.push(this.parentId);
  }
  delete(): void {}
}
@ui("/kinds/rows")
class Rows extends ListOf {}
@ui("/kinds/built-rows")
class BuiltRows extends ListOf {}
class OwnRows extends ListOf {}

const fed = { context: ["parentId"] };
const about = <T extends { parentId: string | null }>(made: T, parentId: string | null): T => Object.assign(made, { parentId });

class Plain {
  @readOnly() parentId: string | null = null;
  @subresource(Rows, fed) rows: Rows | null = null;
}
class Section {
  @readOnly() parentId = "A";
  @subresource(Rows, fed) rows: Rows | null = null;
}
class SectionPage {
  title = "section";
  section = new Section();
}
class WizardPage extends Wizard {
  @readOnly() @step(1) parentId: string | null = null;
  @subresource(Rows, fed) @step(1) rows: Rows | null = null;
}
class LaterStep extends Wizard {
  @readOnly() @step(1) parentId: string | null = null;
  @step(1) note = "";
  @subresource(Rows, fed) @step(2) rows: Rows | null = null;
  @step(3) more = "";
}
@ui("/kinds/editable-view")
class Editable extends EditableView<Plain> {
  @readOnly() parentId = "A";
  view(): Plain {
    return about(new Plain(), this.parentId);
  }
  editor(): Plain {
    return this.view();
  }
  save(): void {}
}
const embedded = (parentId: string | null): Component => new VerticalLayout({ content: [new EmbeddedView(about(new Plain(), parentId))] });
class Overview extends GeneralOverview<Row> {
  @readOnly() parentId: string | null = null;
  switcherOptions(): [unknown, string][] {
    return [];
  }
  load(): Row {
    return new Row();
  }
  overview(): Component {
    return embedded(this.parentId);
  }
  override emptyOverview(): Component {
    return embedded(this.parentId);
  }
}
class Collection extends CollectionDetail<Row> {
  @readOnly() parentId: string | null = null;
  rows(): Row[] {
    return [new Row()];
  }
  idOf(row: Row): unknown {
    return row.id;
  }
  titleOf(row: Row): string {
    return row.name;
  }
  detail(): Component {
    return embedded(this.parentId);
  }
  override emptyDetail(): Component {
    return embedded(this.parentId);
  }
}
class Tree {
  parentId: string | null = null;
  component(): Component {
    return embedded(this.parentId);
  }
}
class TreeList {
  parentId: string | null = null;
  component(): Component {
    return new VerticalLayout({ content: [new EmbeddedView(about(new BuiltRows(), this.parentId))] });
  }
}
class Rec {
  id = "1";
  parentId = "A";
  @subresource(Rows, fed) rows: Rows | null = null;
}
@ui("/kinds/records")
class Records extends Crud(Rec) {
  fetch(): Rec[] {
    return [new Rec()];
  }
  get(): Rec {
    return new Rec();
  }
  save(): void {}
  delete(): void {}
  @viewToolbarButton() touch(record: Rec): Rec {
    return record;
  }
}
class Opening {
  parentId: string | null = null;
  @button() drawer(): Component {
    return new Drawer({ headerTitle: "d", content: new EmbeddedView(about(new Plain(), this.parentId)) });
  }
  @button() dialog(): Component {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(about(new Plain(), this.parentId)) });
  }
}

class RenamedPath {
  ref: string | null = null;
  rows = new BuiltRows();
  onHydrated(): void {
    this.rows = about(new BuiltRows(), this.ref);
  }
}
class SectionPath {
  parentId: string | null = null;
  section = new Plain();
  onHydrated(): void {
    this.section = about(new Plain(), this.parentId);
  }
}
class Renamed {
  @readOnly() ref = "";
  rows = new BuiltRows();
  onHydrated(): void {
    this.ref ||= "A";
    this.rows = about(new BuiltRows(), this.ref);
  }
}
class RenamedTree {
  @readOnly() ref = "";
  onHydrated(): void {
    this.ref ||= "A";
  }
  component(): Component {
    return new VerticalLayout({ content: [new EmbeddedView(about(new BuiltRows(), this.ref))] });
  }
}
class RenamedAction {
  @readOnly() ref = "";
  onHydrated(): void {
    this.ref ||= "A";
  }
  @button() open(): Component {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(about(new Plain(), this.ref)) });
  }
}
class Converted {
  num = 0;
  @button() open(): Component {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(about(new Plain(), String(this.num))) });
  }
}

class Emptied {
  @readOnly() ref: string | null = "A";
  rows = new BuiltRows();
  onHydrated(): void {
    this.rows = about(new BuiltRows(), this.ref);
  }
}
class SwitchedOff {
  @readOnly() locked = true;
  rows = new BuiltRows();
  onHydrated(): void {
    this.rows = about(new BuiltRows(), this.locked ? "A" : "B");
  }
}
class AskedOff {
  @readOnly() locked = false;
  rows = new BuiltRows();
  onHydrated(): void {
    this.rows = about(new BuiltRows(), this.locked ? "B" : "A");
  }
}
class Inside {
  @readOnly() ref = "A";
}
class Around {
  inner = new Inside();
}
class AskedInside {
  outer = new Around();
  list = new BuiltRows();
  onHydrated(): void {
    this.list = about(new BuiltRows(), this.outer.inner.ref);
  }
}
class AskedComposed {
  @readOnly() ref = "";
  component(): Component {
    this.ref ||= "A";
    return new VerticalLayout({ content: [new EmbeddedView(about(new BuiltRows(), this.ref))] });
  }
}
class Derived {
  @readOnly() ref = "";
  @readOnly() other = "";
  @button() derive(): this {
    this.other = this.ref;
    return this;
  }
  @button() open(): Component {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(about(new Plain(), this.other)) });
  }
}
class Streaming {
  parentId: string | null = null;
  @button() run(): unknown {
    const draw = () => new Dialog({ headerTitle: "d", content: new EmbeddedView(about(new Plain(), this.parentId)) });
    return LongTask.create("t").run(async function* () {
      yield draw();
    });
  }
}
class Told {
  @readOnly() ref = "";
  note = "";
}
class Flattened {
  section = new Told();
  @button() fill(): this {
    this.section.ref = "A";
    return this;
  }
  @button() open(): Component {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(about(new Plain(), this.section.ref)) });
  }
}
class Unsaved {
  id = "";
  @subresource(Rows, { context: ["parentId=id"] }) rows: Rows | null = null;
}
/** A list with no route of its own: it answers on `_subresource/<page>/<field>`. */
class Homeless extends ListOf {}
class UnsavedToo {
  id = "";
  @subresource(Homeless, { context: ["parentId=id"] }) rows: Homeless | null = null;
}
@ui("/states/unsaved-too")
class NewRecordToo extends Crud(UnsavedToo) {
  fetch(): UnsavedToo[] {
    return [];
  }
  get(): UnsavedToo | undefined {
    return undefined;
  }
  save(): void {}
  delete(): void {}
}
@ui("/states/unsaved")
class NewRecord extends Crud(Unsaved) {
  fetch(): Unsaved[] {
    return [];
  }
  get(): Unsaved | undefined {
    return undefined;
  }
  save(): void {}
  delete(): void {}
}
let clock = 0;
class Changing {
  parentId: string | null = null;
  @readOnly() updated = "";
  onHydrated(): void {
    this.updated = String(++clock);
  }
  @button() open(): Component {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(about(new Plain(), this.parentId)) });
  }
}
class Opened {
  @readOnly() ref = "";
  @button() open(): Component {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(about(new Plain(), this.ref)) });
  }
}
class Opener {
  @button() open(): Component {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(Object.assign(new Opened(), { ref: "A" })) });
  }
}
const STATES: Record<string, Function> = { emptied: Emptied, "switched-off": SwitchedOff, "asked-off": AskedOff, "asked-composed": AskedComposed, "asked-inside": AskedInside, "emptied-path": Opening, flattened: Flattened, "new-record": NewRecord, derived: Derived, changing: Changing, opened: Opener };

/** kind → its page, the action asked for, the list drawn. */
const KINDS: Record<string, [Function, string, Function]> = {
  plain: [Plain, "", Rows],
  section: [SectionPage, "", Rows],
  wizard: [WizardPage, "", Rows],
  "wizard-next": [LaterStep, "next", Rows],
  "editable-view": [Editable, "", Rows],
  overview: [Overview, "", Rows],
  "collection-detail": [Collection, "", Rows],
  tree: [Tree, "", Rows],
  "tree-list": [TreeList, "", BuiltRows],
  record: [Records, "", Rows],
  "record-action": [Records, "action-on-view-touch", Rows],
  "own-list": [OwnRows, "search", OwnRows],
  "renamed-path": [RenamedPath, "", BuiltRows],
  "section-path": [SectionPath, "", Rows],
  renamed: [Renamed, "", BuiltRows],
  "renamed-tree": [RenamedTree, "", BuiltRows],
  "renamed-action": [RenamedAction, "open", Rows],
  converted: [Converted, "open", Rows],
  streamed: [Streaming, "run", Rows],
  drawer: [Opening, "drawer", Rows],
  dialog: [Opening, "dialog", Rows],
};
/** The kinds this backend does not have, and why. */
const NOT_HERE: Record<string, string> = {
  "master-detail": "TypeScript has no MasterDetailView",
  "master-detail-home": "TypeScript has no MasterDetailView",
};
/** The framework's base classes of a page → the kind that stands for it. */
const BASES: Record<string, string> = {
  Wizard: "wizard", ImportWizard: "wizard", EditableView: "editable-view", AutoEditableView: "editable-view", GeneralOverview: "overview", CollectionDetail: "collection-detail",
  CrudBase: "own-list", ListingBase: "own-list",
  Dashboard: "tree", Welcome: "tree", Foldout: "tree", ItemOverview: "tree", TodoList: "tree", CalendarPage: "tree", GanttPage: "tree", DataManagement: "tree",
};

/** The kinds whose address names another field than `parentId`. */
const PARAMETER: Record<string, string> = { "renamed-path": "ref", renamed: "other", "renamed-tree": "other", "renamed-action": "other", converted: "num" };

class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return Object.entries(KINDS).filter(([, [cls]]) => cls !== Records && cls !== Editable).map(([kind, [cls]]) => ({ route: `kinds/${kind}/:${PARAMETER[kind] ?? "parentId"}`, viewModel: typeName(cls) }))
      .concat([...Object.values(STATES), Opened].filter((cls) => cls !== Opening && cls !== NewRecord).map((cls) => ({ route: cls === Changing ? "states/changing/:parentId" : `states/${cls.name}`, viewModel: typeName(cls) })));
  }
}
const make = () => createSyncHandler(new MateuRegistry([Rows, BuiltRows, Rec, Section, ...new Set(Object.values(KINDS).map(([cls]) => cls)), ...Object.values(STATES).filter((cls) => cls !== Opening), Opened, NewRecordToo, Homeless, UnsavedToo, Routes]), {});
beforeEach(() => void (store.length = 0));

function all(tree: unknown, key: string, value: string): J[] {
  if (!tree || typeof tree !== "object") return [];
  const own = !Array.isArray(tree) && (tree as J)[key] === value ? [tree as J] : [];
  return [...own, ...Object.values(tree).flatMap((child) => all(child, key, value))];
}
const send = async (handler: ReturnType<typeof make>, rq: J): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ parameters: {}, componentState: {}, ...structuredClone(rq) } as never)))) as J;
/** What the SSE endpoint streams: the rest of the task is drawn once the request is over. */
async function streamed(handler: ReturnType<typeof make>, rq: J): Promise<J> {
  const pendingStreams: AsyncGenerator<J>[] = [];
  const all: J[] = [await withRequest({ pendingStreams }, () => handler.handle({ parameters: {}, componentState: {}, ...structuredClone(rq) } as never))];
  for (const stream of pendingStreams) for await (const inc of stream) all.push(inc);
  return JSON.parse(JSON.stringify(all)) as J;
}
/** What the list's store is asked for when it searches with what the page gave it. */
async function asked(handler: ReturnType<typeof make>, answer: J, rows: Function): Promise<string | null> {
  const island = all(answer, "serverSideType", typeName(rows)).find((n) => n["initialData"] && Object.keys(n["initialData"]).length)!;
  store.length = 0;
  await send(handler, { route: island["route"], consumedRoute: island["route"].split("?")[0], serverSideType: typeName(rows), actionId: "search", componentState: island["initialData"] });
  return store.at(-1)!;
}

describe.each(Object.keys(KINDS))("%s", (kind) => {
  test.each([["honest", {}], ["forged", { parentId: "B", section: { parentId: "B" }, id: "1", __step: 1, ref: "B", num: "07" }]] as [string, J][])("%s", async (how, state) => {
    const handler = make();
    const [cls, action, rows] = KINDS[kind]!;
    const says = kind === "converted" ? "1" : "A"; // what the address names: a number there
    const route = cls === Records ? "/kinds/records/1" : cls === Editable ? "/kinds/editable-view" : `/kinds/${kind}/${says}`;
    const rq = { route, consumedRoute: cls === Records ? "/kinds/records" : route, serverSideType: typeName(cls), actionId: action, componentState: state };
    const answer = kind === "streamed" ? await streamed(handler, rq) : await send(handler, rq);
    if (kind === "own-list") return expect(store.at(-1)).toBe("A");
    // TypeScript does not draw the record page again after its button: there is no list to ask
    if (kind === "record-action") return expect(all(answer, "serverSideType", typeName(rows))).toEqual([]);
    if (SPEC[kind]!["forbidden"] && how === "forged") {
      await expect(asked(handler, answer, rows)).rejects.toThrow(MateuForbiddenException);
      return expect(store).toEqual([]);
    }
    expect(await asked(handler, answer, rows)).toBe(says);
    // and when nobody has said yet what the type is: a fresh link
    if (!action && cls !== Records) expect(await asked(handler, await send(handler, { ...rq, serverSideType: undefined, consumedRoute: "_empty" }), rows)).toBe(says);
  });
});

const page = (handler: ReturnType<typeof make>, cls: Function, actionId = "", componentState: J = {}): Promise<J> => {
  const route = cls === Changing ? "/states/changing/A" : `/states/${cls.name}`;
  return send(handler, { route, consumedRoute: route, serverSideType: typeName(cls), actionId, componentState });
};
/** The state a browser holds after `answer`: what the page was answered with, unchanged. */
const sentBack = (answer: J, cls: Function): J => ({ ...all(answer, "serverSideType", typeName(cls)).find((n) => n["initialData"])!["initialData"] }) as J;
async function refused(handler: ReturnType<typeof make>, answer: J, rows: Function): Promise<void> {
  store.length = 0;
  await expect(asked(handler, answer, rows)).rejects.toThrow(MateuForbiddenException);
  expect(store).toEqual([]);
}

describe("what the state may do to a field the user cannot edit", () => {
  test("every case is covered", () => expect([...Object.keys(STATES), "asked-loaded"].sort(), "TypeScript has no MasterDetailView").toEqual(Object.keys(CASES["states"] as J).sort()));
  test.each(["", null, 0, false])("emptied with %j", async (ref) => {
    const handler = make();
    expect(await asked(handler, await page(handler, Emptied), BuiltRows)).toBe("A");
    const answer = await page(handler, Emptied, "", { ref });
    store.length = 0;
    const got = await asked(handler, answer, BuiltRows).catch((e: unknown) => e);
    if (got !== "A") {
      expect(got).toBeInstanceOf(MateuForbiddenException);
      expect(store).toEqual([]);
    }
  });
  test.each(["", null, 0, false])("emptied with %j, a field the address names", async (parentId) => {
    const handler = make();
    const route = "/kinds/dialog/A";
    const answer = await send(handler, { route, consumedRoute: route, serverSideType: typeName(Opening), actionId: "dialog", componentState: { parentId } });
    store.length = 0;
    const got = await asked(handler, answer, Rows).catch((e: unknown) => e);
    if (got !== "A") {
      expect(got).toBeInstanceOf(MateuForbiddenException);
      expect(store).toEqual([]);
    }
  });
  test("switched off", async () => {
    const handler = make();
    expect(await asked(handler, await page(handler, SwitchedOff), BuiltRows)).toBe("A");
    await refused(handler, await page(handler, SwitchedOff, "", { locked: false }), BuiltRows);
  });
  test("asked on by the query string", async () => {
    const handler = make();
    const route = "/states/AskedOff";
    const answer = JSON.parse(JSON.stringify(await withRequest({ query: { locked: "true" } }, () => handler.handle({ route, consumedRoute: route, serverSideType: typeName(AskedOff), parameters: {}, componentState: {} } as never)))) as J;
    expect(await asked(handler, answer, BuiltRows)).toBe("A");
  });
  test.each(["outer-inner-ref", "outer.inner.ref"])("inside a section, and asked for by the query string as %s", async (name) => {
    const handler = make();
    const route = "/states/AskedInside";
    const answer = JSON.parse(JSON.stringify(await withRequest({ query: { [name]: "B" } }, () => handler.handle({ route, consumedRoute: route, serverSideType: typeName(AskedInside), parameters: {}, componentState: {} } as never)))) as J;
    expect(await asked(handler, answer, BuiltRows).catch((e: unknown) => (e as Error).name)).toMatch(/^(A|MateuForbiddenException)$/);
  });
  test("filled later, and asked for by the query string", async () => {
    const handler = make();
    const route = "/states/AskedComposed";
    const answer = JSON.parse(JSON.stringify(await withRequest({ query: { ref: "B" } }, () => handler.handle({ route, consumedRoute: route, serverSideType: typeName(AskedComposed), parameters: {}, componentState: {} } as never)))) as J;
    expect(await asked(handler, answer, BuiltRows)).toBe("A");
  });
  test("derived by a doubtful page", async () => {
    const handler = make();
    const { ref: _ref, ...state } = sentBack(await page(handler, Derived, "derive", { ref: "B" }), Derived);
    expect(state["other"]).toBe("B");
    await refused(handler, await page(handler, Derived, "open", state), Rows);
  });
  test.each([
    [NewRecord, "/states/unsaved", Rows, {}],
    [NewRecord, "/states/unsaved", Rows, { id: "B", parentId: "B" }],
    [NewRecordToo, "/states/unsaved-too", Homeless, {}],
    [NewRecordToo, "/states/unsaved-too", Homeless, { id: "B", parentId: "B" }],
  ] as [Function, string, Function, J][])("a record not stored yet: %o at %s, %o, with %j", async (page, home, rows, state) => {
    const handler = make();
    const answer = await send(handler, { route: `${home}/new`, consumedRoute: home, serverSideType: typeName(page), componentState: state });
    const island = all(answer, "serverSideType", typeName(rows)).find((n) => n["initialData"])!;
    const ask = (actionId: string, inner = "", markers = true) => {
      const [route, query] = (island["route"] as string).split("?");
      const kept = markers ? island["initialData"] : { _seal: island["initialData"]["_seal"] };
      return send(handler, { route: route + inner + (markers ? `?${query}` : ""), consumedRoute: route, serverSideType: typeName(rows), actionId, componentState: { ...kept, ...state } });
    };
    expect((await ask("search"))["fragments"][0]["data"]["crud"]["page"]["content"]).toEqual([]);
    expect((await ask(""))["fragments"]).toHaveLength(1);
    expect((await ask("new"))["messages"].map((m: J) => m["text"])).toEqual(["Save the record first"]);
    // it is the seal that says so, not the markers beside it
    for (const [action, inner] of [["search", ""], ["save", ""], ["", "/r1"], ["", "/r1/edit"], ["save", "/r1"]] as const)
      for (const markers of [true, false]) expect(all(await ask(action, inner, markers), "id", "r1")).toEqual([]);
    expect(store).toEqual([]);
  });
  test("flattened beside the section", async () => {
    const handler = make();
    const state = sentBack(await page(handler, Flattened, "fill"), Flattened);
    expect(await asked(handler, await page(handler, Flattened, "open", state), Rows)).toBe("A");
    await refused(handler, await page(handler, Flattened, "open", { ...state, section: { ref: "A" }, "section-ref": "B" }), Rows);
  });
  test("changing on every request", async () => {
    const handler = make();
    const state = sentBack(await page(handler, Changing), Changing);
    expect(await asked(handler, await page(handler, Changing, "open", state), Rows)).toBe("A");
    await refused(handler, await page(handler, Changing, "open", { ...state, updated: "99" }), Rows);
  });
  test("given by the action that opened the page", async () => {
    const handler = make();
    const state = sentBack(await page(handler, Opener, "open"), Opened);
    expect(await asked(handler, await page(handler, Opened, "open", state), Rows)).toBe("A");
    await refused(handler, await page(handler, Opened, "open", { ...state, ref: "B" }), Rows);
  });
});

const source = (dir: string): [string, string][] => readdirSync(new URL(`../src/${dir}/`, import.meta.url), { withFileTypes: true }).flatMap((e): [string, string][] =>
  e.isDirectory() ? source(`${dir}/${e.name}`) : [[`${dir}/${e.name}`, readFileSync(new URL(`../src/${dir}/${e.name}`, import.meta.url), "utf8")]]);

test("every kind of page the framework has is covered", () => {
  expect([...Object.keys(KINDS), ...Object.keys(NOT_HERE)].sort()).toEqual(Object.keys(SPEC).sort());
  const abstract = source("uidl").flatMap(([, text]) => [...text.matchAll(/export abstract class (\w+)/g)].map((m) => m[1]!));
  // what the framework asks an application for, and draws no page of
  const notPages = new Set(["Component", "ListingExporter"]);
  const missing = abstract.filter((name) => !(name in BASES) && !notPages.has(name) && !/(Supplier|Provider|Storage|Handler|Flags|Translator|Store|Strategy|Listener|Registry|Source)$/.test(name));
  expect(missing, "a new kind of page: add it to BASES and, with a page of its own, to page-kinds.json").toEqual([]);
});

test("only the binder binds", () => {
  for (const [file, text] of source("core")) {
    if (file !== "core/sync.ts") expect(text, file).not.toMatch(/\bbindValues\(/);
  }
});

test("a page filled any other way gives its list no seal", async () => {
  const handler = make();
  // a kind of page that takes the request's state by itself fails CLOSED
  vi.spyOn(handler, "bindState").mockImplementation((instance, state) => void Object.assign(instance, state));
  const rq = { route: "/kinds/plain/A", consumedRoute: "/kinds/plain/A", serverSideType: typeName(Plain), componentState: { parentId: "B" } };
  const answer = await send(handler, rq);
  await expect(asked(handler, answer, Rows)).rejects.toThrow(MateuForbiddenException);
  expect(store).toEqual([]);
});
