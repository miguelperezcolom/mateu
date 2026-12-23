// To change the customer of an order is to say another one, by an id that no form may let anybody edit: that one is saved,
// with nothing of the one before. With the same id its own fixed fields stay as they are; with none there is no customer
// any more. The four backends.
import { expect, test } from "vitest";
import { Crud, createSyncHandler, eyesOnly, generatedValue, hidden, lookup, MateuRegistry, readOnly, readOnlyUnless, type, ui } from "../src/index.js";

type J = Record<string, any>;

class RfPlace {
  town = "";
}
class RfPlain {
  @type(RfPlace) place: RfPlace | null = null;
  id = "";
  name = "";
  city = "";
  @readOnly() code = "new";
}
class RfHidden {
  @hidden() id = "";
  name = "";
  city = "";
  @readOnly() code = "new";
}
class RfReadOnly {
  @readOnly() id = "";
  name = "";
  city = "";
  @readOnly() code = "new";
}
class RfRecord {
  @generatedValue(() => "9") id = "";
  name = "";
}
class RfKept {
  id = "";
  name = "";
  @eyesOnly({ roles: ["boss"] }) credit = "none";
}
class RfOrder {
  id = "";
  @type(RfPlain) plain: RfPlain | null = null;
  @type(RfHidden) hidden: RfHidden | null = null;
  @type(RfReadOnly) readOnly: RfReadOnly | null = null;
  @lookup() @type(RfPlain) chosen: RfPlain | null = null;
  @lookup() @type(RfKept) kept: RfKept | null = null;
  @type(RfKept) owned: RfKept | null = null;
  @type(RfRecord) record: RfRecord | null = null;
  @readOnlyUnless({ roles: ["boss"] }) @type(RfPlain) locked: RfPlain | null = null;
  options(field: string) {
    return field === "chosen" || field === "record" ? [{ value: { id: "", name: "No id" }, label: "No id" }, { value: ana(RfPlain), label: "Ana" }] : field === "id" ? [{ value: ana(RfKept, { credit: "hush" }), label: "Ana", children: [{ value: ana(RfKept, { credit: "hush" }), label: "in" }] }] : [];
  }
}

const ana = <T extends object>(cls: new () => T, more: object = {}): T => Object.assign(new cls(), { id: "1", name: "Ana", ...more });
const stored = (): RfOrder => {
  const at = { city: "Palma", code: "c1", place: Object.assign(new RfPlace(), { town: "Deia" }) };
  return Object.assign(new RfOrder(), {
    id: "1", plain: ana(RfPlain, at), hidden: ana(RfHidden, { city: "Palma", code: "c1" }), readOnly: ana(RfReadOnly, { city: "Palma", code: "c1" }), chosen: ana(RfPlain, at),
    kept: ana(RfKept, { credit: "hush" }), owned: ana(RfKept, { credit: "hush" }), locked: ana(RfPlain), record: ana(RfRecord),
  });
};
const SAVED: J[] = [];

@ui("/rf-orders")
class RfOrders extends Crud(RfOrder) {
  override fetch() { return [stored()]; }
  override get(id: string) { return id === "1" ? stored() : null; }
  override save(one: RfOrder) { one.id ||= "9"; SAVED.push(one); }
  override delete() {}
}

const EDIT = "/rf-orders/1/edit";
const NEW = "/rf-orders/new";
const ask = (actionId: string, componentState: J, route: string): Promise<any> =>
  createSyncHandler(new MateuRegistry([RfOrders])).handle({
    route, consumedRoute: "/rf-orders", actionId, serverSideType: "RfOrders", parameters: {}, componentState,
  } as never);
/** The form as the browser sends it: each object, and its inputs beside it. */
const form = async (route = EDIT): Promise<J> => ({ ...(await ask("", {}, route)).fragments[0].state });
const save = async (state: J, route = EDIT): Promise<J> => {
  SAVED.length = 0;
  const answer = await ask("save", state, route);
  expect(SAVED, JSON.stringify(answer.messages)).toHaveLength(1);
  return SAVED[0]!;
};
const text = (one: J): string => [one["id"], one["name"], one["city"], one["code"]].join("/");
const BO = { id: "2", name: "Bo", city: "Inca", code: "c2", place: { town: "Inca" } };
const FIELDS = ["plain", "hidden", "readOnly", "chosen"];

test.each(FIELDS)("another is saved with nothing of the one before: %s", async (field) => {
  expect(text((await save({ ...(await form()), [field]: BO }))[field])).toBe("2/Bo/Inca/c2");
});

test.each([...FIELDS, "kept", "owned", "locked"])("with none there is none any more: %s", async (field) => {
  const order = await save({ ...(await form()), [field]: null });
  // the reference itself is not for them to change in the last one
  expect([...FIELDS, "kept", "owned", "locked"].filter((f) => order[f] === null)).toEqual(field === "locked" ? [] : [field]);
});

test.each(FIELDS)("the same keeps what nobody edits: %s", async (field) => {
  const state = await form();
  const order = await save({ ...state, [field]: { ...state[field], code: "F" }, [`${field}-code`]: "F", [`${field}-city`]: "Soller" });
  expect(text(order[field])).toBe("1/Ana/Soller/c1");
});

test.each(FIELDS)("a new record has the one it says: %s", async (field) => {
  expect(text((await save({ ...(await form(NEW)), [field]: BO }, NEW))[field])).toBe("2/Bo/Inca/c2");
  expect(text((await save({ ...(await form(NEW)), [field]: { ...BO, id: "" } }, NEW))[field])).toBe("/Bo/Inca/new");
});

test("the id of a value is one more field", async () => {
  for (const name of ["Ana", "Bo"])
    expect(text((await save({ ...(await form()), "plain-id": "P2", "plain-name": name }))["plain"])).toBe(`P2/${name}/Palma/c1`);
  for (const field of ["hidden", "readOnly"])
    expect(text((await save({ ...(await form()), [`${field}-id`]: "P2", [`${field}-name`]: "Bo" }))[field])).toBe("1/Bo/Palma/c1");
  SAVED.length = 0;
  await expect(ask("save", { ...(await form()), "owned-id": "P2" }, EDIT)).rejects.toThrow(/data that you can't see/);
  await expect(ask("save", { ...(await form()), owned: null, "owned-id": "P2" }, EDIT)).rejects.toThrow(/data that you can't see/);
  expect(SAVED).toEqual([]);
});

test.each(["chosen", "kept", "record"])("another id written in its input is not saved: %s", async (field) => {
  for (const more of [{}, { [`${field}-name`]: "Bo" }])
    for (const whole of [true, false]) {
      const state: J = { ...(await form()), [`${field}-id`]: "2", ...more };
      if (!whole) delete state[field];
      SAVED.length = 0;
      await expect(ask("save", state, EDIT)).rejects.toThrow(/can't be changed by its id alone/);
      await expect(ask("save", { ...state, [field]: null }, EDIT)).rejects.toThrow(/can't be changed by its id alone/);
      expect(SAVED).toEqual([]);
    }
});

test.each(FIELDS)("one sent whole is saved whatever its inputs say: %s", async (field) => {
  expect(text((await save({ ...(await form()), [field]: BO, [`${field}-id`]: "2" }))[field])).toBe("2/Bo/Inca/c2");
});

test.each(FIELDS)("a new record may say only the id of the one it has: %s", async (field) => {
  for (const bare of [{ ...(await form(NEW)), [field]: { id: "2" } }, { [field]: { id: "2" } }])
    expect(text((await save(bare, NEW))[field])).toBe("2///new");
});

test.each(["plain", "hidden", "readOnly"])("a value is not emptied by what was not sent: %s", async (field) => {
  for (const part of [{ id: "2" }, { id: "2", name: "Bo" }])
    for (const beside of [await form(), {}]) {
      SAVED.length = 0;
      await expect(ask("save", { ...beside, [field]: part }, EDIT)).rejects.toThrow(/only part of its fields/);
      expect(SAVED).toEqual([]);
    }
});

test("a record may be said by its id alone", async () => {
  expect((await save({ ...(await form()), record: { id: "2" } }))["record"]).toEqual({ id: "2", name: "" });
});

test.each(["chosen"])("what the form still says of the one before is not of another: %s", async (field) => {
  const state = { ...(await form()), [field]: { id: "2" } };
  expect(state[`${field}-name`]).toBe("Ana");
  const one = (await save({ ...state, [`${field}-place-town`]: "Deia" }))[field];
  expect([text(one), one.place?.town || ""]).toEqual(["2///new", ""]);
});

test.each(["plain", "chosen", "record", "kept"])("one with no id is never taken for one of the options: %s", async (field) => {
  for (const none of [{}, { id: null }, { id: "" }]) {
    for (const beside of [await form(NEW), {}])
      expect((await save({ ...beside, [field]: { ...none, name: "Eve" } }, NEW))[field].name).toBe("Eve");
    const one = (await save({ ...(await form()), [field]: { ...none, name: "Eve" } }))[field];
    expect([one.id || "1", one.name]).toEqual(["1", "Eve"]);
  }
});

test("one with something its user may not see is never half of each", async () => {
  const state = await form();
  SAVED.length = 0;
  await expect(ask("save", { ...state, kept: { id: "2", name: "Bo" } }, EDIT)).rejects.toThrow(/data that you can't see/);
  expect(SAVED).toEqual([]);
  expect((await save({ ...state, kept: { id: "1", name: "Bo" } }))["kept"].credit).toBe("hush");
});

test("the options say what their caller may read", async () => {
  const drawn = JSON.stringify(await ask("", {}, EDIT));
  expect(drawn).toContain('"value":{"id":"1","name":"Ana"}');
  expect(drawn).not.toContain("hush");
});
