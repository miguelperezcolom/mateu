// conformance/who-sees-what/places.json, `subclasses`: a save does not change the class of what a record holds, nor
// lose what is only of that class. Nobody has a role, and nothing is hidden.
import { expect, test } from "vitest";
import { Crud, listOf, type, ui } from "../src/index.js";
import { applyCase, PLACES, serve, stateOf, type J } from "./support/savedServer.js";

const KIN = PLACES["subclasses"] as J;
class KinRow { open = ""; }
class KinSubRow extends KinRow { extra = ""; }
class KinPet { id = ""; open = ""; }
class KinSubPet extends KinPet { extra = ""; }
class KinBase {
  id = "";
  name = "";
  @type(KinPet) one: KinPet | null = null;
  @listOf(KinPet) pets: KinPet[] = [];
  @listOf(KinRow) noId: KinRow[] = [];
  byKey: Record<string, KinPet> = {};
  grid: KinRow[][] = [[new KinRow()]];
  @listOf(KinRow) same: KinRow[] = [];
  sameGrid: KinRow[][] = [[new KinRow()]];
  any: any = [];
}
class KinSub extends KinBase { extra = ""; }
const SUBS = new Map<unknown, new () => object>([[KinRow, KinSubRow], [KinPet, KinSubPet], [KinBase, KinSub]]);
const isSub = (value: object): boolean => [...SUBS.values()].includes(value.constructor as never);

const of = (cls: new () => object, says: J): any => {
  const { is, ...values } = says;
  return Object.assign(is ? new (SUBS.get(cls)!)() : new cls(), values);
};
function stored(): KinBase {
  const says = structuredClone(KIN["record"]) as J;
  return of(KinBase, {
    ...says,
    one: of(KinPet, says["one"]),
    pets: says["pets"].map((r: J) => of(KinPet, r)),
    noId: says["noId"].map((r: J) => of(KinRow, r)),
    byKey: Object.fromEntries(Object.entries(says["byKey"]).map(([k, v]) => [k, of(KinPet, v as J)])),
    grid: says["grid"].map((row: J[]) => row.map((r) => of(KinRow, r))),
    same: says["same"].map((r: J) => of(KinRow, r)),
    sameGrid: says["sameGrid"].map((row: J[]) => row.map((r) => of(KinRow, r))),
    any: says["any"].map((r: J) => of(KinRow, r)),
  });
}

let saved: object[] = [];
@ui("/kin")
class KinCrud extends Crud(KinBase) {
  fetch() { return [stored()]; }
  get(id: string) { return id === "1" ? stored() : null; }
  save(one: KinBase) { saved.push(one); }
  delete() {}
}

const said = (value: any): any =>
  Array.isArray(value) ? value.map(said) : value && typeof value === "object" ? { ...(isSub(value) ? { is: "sub" } : {}), ...Object.fromEntries(Object.entries(value).map(([k, v]) => [k, said(v)])) } : value;
const shown = (value: any): any =>
  Array.isArray(value) ? value.map(shown) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([k]) => k !== "is" && k !== "extra").map(([k, v]) => [k, shown(v)])) : value;
const named = (value: any): any => {
  if (Array.isArray(value)) return value.map(named);
  if (!value || typeof value !== "object") return value;
  const inside = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, named(v)]));
  return "open" in value ? { ...inside, is: "KinSubPet", "@class": "KinSubPet", $type: "KinSubPet", constructor: "KinSubPet" } : inside;
};

const ask = () => serve([KinCrud, KinBase, KinPet, KinRow, KinSub, KinSubPet, KinSubRow], {}, {}, "KinCrud");

test.each((KIN["cases"] as J[]).map((c) => [c["case"] as string, c] as const))("a save keeps the class of what is stored: %s", async (_name, one) => {
  const server = ask();
  let state = stateOf(await server("anyone", "/kin/1/edit", ""));
  const expected = structuredClone(KIN["record"]) as J;
  // no form of its own: a client that says it says what it was shown of it
  for (const key of ["byKey", "grid", "sameGrid"]) state[key] = shown(expected[key]);
  state["any"] = (expected["any"] as J[]).map(({ is: _is, ...row }) => row);
  applyCase(one, state, expected, {});
  if (one["named"]) state = named(state);
  saved = [];
  const answer = JSON.stringify(await server("anyone", "/kin/1/edit", "save", state));
  if (one["refused"]) {
    expect(saved).toEqual([]);
    expect(answer).toContain("can't be told apart");
    return;
  }
  expect(saved.length, answer.slice(0, 600)).toBe(1);
  expect(said(saved[0])).toEqual(expected);
});

test("a record that is created is what it says", async () => {
  saved = [];
  const answer = await ask()("anyone", "/kin/new", "save", structuredClone(KIN["created"]) as J);
  expect(saved.length, JSON.stringify(answer).slice(0, 600)).toBe(1);
  expect(said(saved[0])).toMatchObject(KIN["created"] as J);
});
