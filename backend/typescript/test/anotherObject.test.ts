// Each way a save can speak of the ONE object a field holds stores what conformance/client/another-object.json says.
// The table is the same for .NET, Python and TypeScript.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { withRequest } from "../src/core/request.js";
import { button, Crud, createSyncHandler, eyesOnly, generatedValue, listOf, lookup, MateuRegistry, readOnly, type, ui, UserFacingException } from "../src/index.js";

type J = Record<string, any>;
const TABLE = JSON.parse(readFileSync(join(__dirname, "../../../conformance/client/another-object.json"), "utf8")) as { cases: [string, string, J | string | null, J, string, string][] };

class AoValue {
  id: string | null = null;
  name: string | null = null;
  city: string | null = null;
  @readOnly() code = "new";
}
class AoValueKept {
  id: string | null = null;
  name: string | null = null;
  city: string | null = null;
  @readOnly() code = "new";
  @eyesOnly({ roles: ["boss"] }) credit = "none";
}
class AoRecord {
  @generatedValue(() => "9") id: string | null = null;
  name: string | null = null;
  city: string | null = null;
  @readOnly() code = "new";
}
class AoRecordKept {
  @generatedValue(() => "9") id: string | null = null;
  name: string | null = null;
  city: string | null = null;
  @readOnly() code = "new";
  @eyesOnly({ roles: ["boss"] }) credit = "none";
}
class AoNumber {
  @type("integer") id: number | null = null;
  name: string | null = null;
  @eyesOnly({ roles: ["boss"] }) credit = "none";
}
class AoText {
  id: string | null = null;
  name: string | null = null;
  @eyesOnly({ roles: ["boss"] }) credit = "none";
}
// what the list of a field offers: none of it is ever taken for what was sent, whatever its id
const offered = (field: string) => [null, "1", "2"].map((id) =>
  ({ value: Object.assign(new ((CLASSES as J)[field] ?? AoValue)(), { id, name: "Zed", city: "Zaragoza" }), label: "Zed" }));
class AoRow {
  options(field: string) { return offered(field); }
  id = "";
  @type(AoValue) value: AoValue | null = null;
  @type(AoValueKept) valueKept: AoValueKept | null = null;
  @lookup() @type(AoValue) chosen: AoValue | null = null;
  @lookup() @type(AoValueKept) chosenKept: AoValueKept | null = null;
  @type(AoRecord) record: AoRecord | null = null;
  @type(AoRecordKept) recordKept: AoRecordKept | null = null;
  @type(AoNumber) number: AoNumber | null = null;
  @type(AoText) text: AoText | null = null;
}
class AoOrder extends AoRow {
  @listOf(AoRow) rows: AoRow[] = [];
}
const CLASSES = { value: AoValue, valueKept: AoValueKept, chosen: AoValue, chosenKept: AoValueKept, record: AoRecord, recordKept: AoRecordKept };
const SAVED: J[] = [];

const IDS: Record<string, string> = { edit: "1", "edit none": "2", "edit no id": "3" };
function filled<T extends AoRow>(order: T, id: string): T {
  order.id = id;
  order.number = Object.assign(new AoNumber(), { id: 1, credit: "hush" });
  order.text = Object.assign(new AoText(), { id: "1", credit: "hush" });
  if (id === "2") return order;
  for (const [field, cls] of Object.entries(CLASSES)) {
    const one = Object.assign(new cls(), { id: id === "1" ? "1" : null, name: "Ana", city: "Palma", code: "c1" }) as J;
    if ("credit" in one) one["credit"] = "hush";
    (order as J)[field] = one;
  }
  return order;
}

@ui("/ao-orders")
class AoOrders extends Crud(AoOrder) {
  options(field: string) { return offered(field); }
  override fetch() { return [this.get("1")]; }
  override get(id: string) {
    return Object.assign(filled(new AoOrder(), id), { rows: Object.values(IDS).map((one) => filled(new AoRow(), one)) });
  }
  override save(one: AoOrder) { one.id ||= "9"; SAVED.push(one); }
  override delete() {}
}
const ROUTES: Record<string, string> = { create: "/ao-orders/new", edit: "/ao-orders/1/edit", "edit none": "/ao-orders/2/edit", "edit no id": "/ao-orders/3/edit" };

@ui("/ao-page")
class AoPage extends AoRow {
  constructor() { super(); filled(this, "1"); }
  @button() keep() { SAVED.push(this); }
}
const act = (componentState: J, role = "staff") => withRequest({ identity: { name: "ann", roles: [role] } }, () =>
  handler.handle({ route: "/ao-page", consumedRoute: "/ao-page", actionId: "keep", serverSideType: "AoPage", parameters: {}, componentState } as never));

const edit = (componentState: J) => withRequest({ identity: { name: "ann", roles: ["staff"] } }, () =>
  handler.handle({ route: "/ao-orders/1/edit", consumedRoute: "/ao-orders", actionId: "save", serverSideType: "AoOrders", parameters: {}, componentState } as never));

const said = (one: J | null): string => {
  const id = !one || one["id"] === "0" ? "" : one["id"] || ""; // 0 says no id
  if (!one || !(id || one["name"] || one["city"])) return "none";
  return [id, one["name"] ?? "", one["city"] ?? "", one["code"], ...("credit" in one ? [one["credit"]] : [])].join("/");
};

const handler = createSyncHandler(new MateuRegistry([AoOrders, AoPage]));
async function saved(role: string, field: string, mode: string, sent: J | string | null, beside: J, inRow = false): Promise<string> {
  let componentState: J = Object.fromEntries(Object.entries(beside).map(([k, v]) => [`${field}-${k}`, v]));
  if (sent !== "(absent)") componentState[field] = structuredClone(sent);
  if (inRow) componentState = { rows: [{ ...(mode === "create" ? {} : { id: IDS[mode] }), ...componentState }] };
  SAVED.length = 0;
  if (mode === "page") {
    await act(componentState, role);
    return SAVED[0] ? said(SAVED[0][field]) : "not called";
  }
  try {
    await withRequest({ identity: { name: "ann", roles: [role] } }, () =>
      handler.handle({ route: inRow ? "/ao-orders/1/edit" : ROUTES[mode], consumedRoute: "/ao-orders", actionId: "save", serverSideType: "AoOrders", parameters: {}, componentState } as never));
    return SAVED[0] ? said((inRow ? SAVED[0]["rows"][0] : SAVED[0])[field]) : "not saved";
  } catch (e) {
    if (!(e instanceof UserFacingException)) throw e;
    return SAVED.length ? "refused and saved" : "refused";
  }
}

test("a save stores what the table says of the object of a field", async () => {
  const wrong: string[] = [];
  for (const [field, mode, sent, beside, staff, boss] of TABLE.cases)
    for (const [role, expected] of [["staff", staff], ["boss", boss]] as const) {
      const stored = await saved(role, field, mode, sent, beside);
      if (stored !== expected) wrong.push(`${role} ${field} ${mode} ${JSON.stringify(sent)} beside ${JSON.stringify(beside)}: ${stored}, not ${expected}`);
    }
  expect(TABLE.cases.length).toBeGreaterThan(1000);
  expect(wrong).toEqual([]);
}, 60_000);

test.each<[string, unknown, unknown, string]>([
  ...[1, "1", " 1", "1 ", "01", "1.0", "", null, "0"].map((id): [string, unknown, unknown, string] => ["number", id, 1, "hush"]),
  ["number", 2, 2, "none"], ["number", " 2", 2, "none"], ["number", "one", undefined, "none"],
  ...["1", 1, "", null, "0"].map((id): [string, unknown, unknown, string] => ["text", id, "1", "hush"]),
  ...["2", "01", "1.0", " 1", "1 ", "one"].map((id): [string, unknown, unknown, string] => ["text", id, id, "none"]),
])("an id is compared once it is of its field's type: %s %j", async (field, id, stored, credit) => {
  for (const state of [{ [field]: { id, name: "Eve" } }, { [`${field}-id`]: id, [`${field}-name`]: "Eve" }]) {
    SAVED.length = 0;
    await act(state);
    const one = SAVED[0]![field] as J;
    expect([one["name"], one["credit"]]).toEqual(["Eve", credit]);
    if (stored !== undefined) expect(one["id"]).toBe(stored);
    else expect(one["id"]).not.toBe(1);
    SAVED.length = 0;
    const saving = edit(state);
    if (credit === "none") { // another one, and the one there keeps something from the caller
      await expect(saving).rejects.toThrow(UserFacingException);
      expect(SAVED).toEqual([]);
      continue;
    }
    await saving;
    expect(SAVED[0]![field]).toMatchObject({ id: stored, name: "Eve", credit });
  }
});

test.each<[unknown, boolean]>([["1", true], [1, true], ["01", false], ["1.0", false], [" 1", false]])("a row is known by its id as its type says: %j", async (id, known) => {
  SAVED.length = 0;
  await edit({ rows: [{ id }] });
  const row = SAVED[0]!["rows"][0] as J;
  expect([row["id"], said(row["valueKept"])]).toEqual([String(id), known ? "1/Ana/Palma/c1/hush" : "none"]);
});

// a row stores less than a form does (known issues), so only what it must not do is asked
test("an object of a row never gets what another one keeps", async () => {
  const wrong: string[] = [];
  const changed: Record<string, number> = { staff: 0, boss: 0 };
  for (const [field, mode, sent, beside] of TABLE.cases.filter(([, mode]) => mode !== "page"))
    for (const role of ["staff", "boss"]) {
      const stored = await saved(role, field, mode, sent, beside, true);
      const [id, , , code, credit] = stored.includes("/") ? stored.split("/") : [];
      if (/Bo|Eve/.test(stored)) changed[role]!++;
      const forged = (mode === "edit" && id === "1" && code === "x") || (role === "staff" && credit === "x");
      if (stored.includes("saved") || forged || (role === "staff" && credit === "hush" && !["", "1"].includes(id!)))
        wrong.push(`${role} ${field} ${mode} ${JSON.stringify(sent)} beside ${JSON.stringify(beside)}: ${stored}`);
    }
  expect(wrong).toEqual([]);
  expect(Math.min(...Object.values(changed))).toBeGreaterThan(500);
}, 60_000);
