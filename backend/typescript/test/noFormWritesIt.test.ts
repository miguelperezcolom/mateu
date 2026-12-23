// What no form lets anybody write (a hidden, a read-only, a hidden in the editor value) keeps what the server has also
// inside a row and an object of the record that is saved, whatever the request says. The four backends.
import { expect, test } from "vitest";
import {
  createSyncHandler, Crud, editableOnlyWhenCreating, generatedValue, hidden, hiddenInCreate, hiddenInEditor, listOf, lookup, MateuRegistry, readOnly, type, ui,
} from "../src/index.js";

type J = Record<string, any>;

class Fw {
  name = "";
  @hidden() owner = "new-owner";
  @readOnly() total = 1;
  @hiddenInEditor() note = "new-note";
  @generatedValue(() => "made") code = "new-code";
  @editableOnlyWhenCreating() kind = "new-kind";
  @hiddenInCreate() later = "new-later";
  @hidden("!state.special") maybe = "new-maybe";
}
class FwIdLine extends Fw { @hidden() id = "new-id"; }
class FwKeyLine extends Fw { id = "new-id"; }
@readOnly()
class FwSealed { name = "sealed"; }
class FwRecord {
  id = "";
  title = "";
  @hidden() tenant = "new-tenant";
  @type(Fw) inner: Fw | null = null;
  @type(Fw) absent: Fw | null = null;
  @type(FwSealed) sealed: FwSealed | null = null;
  @listOf(Fw) plain: Fw[] = [];
  @listOf(FwIdLine) hiddenId: FwIdLine[] = [];
  @listOf(FwKeyLine) keyed: FwKeyLine[] = [];
  byName: Record<string, Fw> = {};
  @lookup() @type(FwIdLine) picked: FwIdLine | null = null;
}

const FORGED: J = { owner: "forged", total: 666, note: "forged", code: "forged", kind: "forged", later: "typed", maybe: "typed" };
const NEW: J = { owner: "new-owner", total: 1, note: "forged", code: "forged", kind: "forged", later: "new-later", maybe: "typed" };
const kept = (name: string): J => ({ ...Object.fromEntries(Object.keys(FORGED).map((k) => [k, `${name}-${k}`])), total: 9, later: "typed", maybe: "typed" });
const values = (one: any): J => Object.fromEntries(Object.keys(FORGED).map((k) => [k, one[k]]));
const make = <T extends object>(cls: new () => T, name: string, more: J = {}): T =>
  Object.assign(new cls(), Object.fromEntries(Object.keys(FORGED).map((k) => [k, k === "total" ? 9 : `${name}-${k}`])), { name }, more);

const record = (): FwRecord =>
  Object.assign(new FwRecord(), {
    id: "1", title: "one", tenant: "acme",
    inner: make(Fw, "in"),
    sealed: Object.assign(new FwSealed(), { name: "kept" }),
    plain: ["a", "b", "c"].map((n) => make(Fw, n)),
    hiddenId: [make(FwIdLine, "a", { id: "A" }), make(FwIdLine, "b", { id: "B" })],
    keyed: [make(FwKeyLine, "a", { id: "A" }), make(FwKeyLine, "b", { id: "B" })],
    byName: { k: make(Fw, "m") },
    picked: make(FwIdLine, "p", { id: "P" }),
  });

const SAVED: FwRecord[] = [];

@ui("/fw-crud")
class FwCrud extends Crud(FwRecord) {
  fetch() { return [record()]; }
  get(id: string) { return id === "1" ? record() : null; }
  save(one: FwRecord) { one.id ||= "9"; SAVED.push(one); }
  delete() {}
}

const save = async (state: J, route = "/fw-crud/1/edit"): Promise<any> => {
  SAVED.length = 0;
  const answer = await createSyncHandler(new MateuRegistry([FwCrud])).handle({
    route, consumedRoute: "/fw-crud", actionId: "save", serverSideType: "FwCrud", componentState: { id: "1", title: "changed", ...state },
  } as never);
  expect(SAVED, JSON.stringify(answer)).toHaveLength(1);
  return SAVED[0];
};

test("the record itself", async () => {
  const one = await save({ tenant: "forged" });
  expect([one.title, one.tenant]).toEqual(["changed", "acme"]);
});

test.each([false, true])("an object inside it (flattened: %s)", async (flat) => {
  const raw = { name: "typed", ...FORGED };
  const one = await save(flat ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [`inner-${k}`, v])) : { inner: raw });
  expect(one.inner.name).toBe("typed");
  expect(values(one.inner)).toEqual(kept("in"));
});

test("an object of a read-only class", async () => {
  expect((await save({ sealed: { name: "forged" } })).sealed.name).toBe("kept");
});

test("an object that was not there", async () => {
  // the form of a record that is there draws what only a creation form hides, so what is typed in it is taken
  const one = await save({ absent: { name: "typed", ...FORGED } });
  expect(one.absent.name).toBe("typed");
  expect(values(one.absent)).toEqual({ ...NEW, later: "typed" });
});

test.each(["hiddenId", "keyed"])("a row is found by its id, and one that is none is new: %s", async (field) => {
  const rows = (await save({ [field]: [{ id: "B", name: "typed", ...FORGED }, { id: "Z", name: "added", ...FORGED }] }))[field];
  expect(rows.map((r: J) => [r["name"], r["id"]])).toEqual([["typed", "B"], ["added", field === "hiddenId" ? "new-id" : "Z"]]);
  expect(rows.map(values)).toEqual([kept("b"), NEW]);
});

test("rows without an id are told by their number, and never refused", async () => {
  // one taken out and the two others changed: nothing else tells them
  const { plain } = await save({ plain: [
    { _rowNumber: 2, name: "x", ...FORGED }, { _rowNumber: 0, name: "y", ...FORGED }, { _rowNumber: "added-1", name: "z", ...FORGED },
  ] });
  expect(plain.map((r: J) => r["name"])).toEqual(["x", "y", "z"]);
  expect(plain.map(values)).toEqual([kept("c"), kept("a"), NEW]);
});

test("the values of a map", async () => {
  const one = await save({ byName: { k: { name: "typed", ...FORGED }, n: { name: "added", ...FORGED } } });
  expect(values(one.byName.k)).toEqual(kept("m"));
  expect(values(one.byName.n)).toEqual(NEW);
});

test("an object changed in a browser comes by the names of its fields, beside the one it was", async () => {
  // as the web client sends it: the whole state the page came with, and the field that was edited over it
  const page = (await createSyncHandler(new MateuRegistry([FwCrud])).handle({
    route: "/fw-crud/1/edit", consumedRoute: "/fw-crud", actionId: "", serverSideType: "FwCrud", componentState: {},
  } as never)) as J;
  const state = JSON.parse(JSON.stringify(page["fragments"][0].state)) as J;
  expect(state["inner"].name).toBe("in");
  const one = await save({ ...state, "inner-name": "typed", "inner-total": 666 });
  expect([one.inner.name, one.inner.total, one.inner.owner, one.inner.maybe]).toEqual(["typed", 9, "in-owner", "in-maybe"]);
  expect(one.absent).toBeNull();
  expect(one.plain.map((r: J) => r["name"])).toEqual(["a", "b", "c"]);
});

test("rows numbered again are told by what came with them", async () => {
  // the first one taken out, the others numbered again and changed, and one added: as many as there were
  const came = (name: string, number: number): J => ({ ...make(Fw, name), _rowNumber: number, name: `${name}!` });
  const { plain } = await save({ plain: [came("b", 0), came("c", 1), { _rowNumber: "added-1", name: "z", ...FORGED }] });
  expect(plain.map((r: J) => [r["name"], r["total"], r["owner"]])).toEqual([["b!", 9, "b-owner"], ["c!", 9, "c-owner"], ["z", 1, "new-owner"]]);
});

test("an object chosen among others is another one", async () => {
  const { picked } = await save({ picked: { id: "Q", name: "other", ...FORGED } });
  expect([picked.id, picked.owner]).toEqual(["Q", "forged"]);
});

test("a new record has new objects", async () => {
  const one = await save({ inner: { name: "typed", ...FORGED }, plain: [{ _rowNumber: 0, name: "typed", ...FORGED }] }, "/fw-crud/new");
  expect([values(one.inner), values(one.plain[0])]).toEqual([NEW, NEW]);
});
