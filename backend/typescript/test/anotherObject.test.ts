// Each way a save can speak of the ONE object a field holds stores what conformance/client/another-object.json says.
// The table is the same for .NET, Python and TypeScript.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { withRequest } from "../src/core/request.js";
import { Crud, createSyncHandler, eyesOnly, generatedValue, listOf, lookup, MateuRegistry, readOnly, type, ui, UserFacingException } from "../src/index.js";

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
}
class AoOrder extends AoRow {
  @listOf(AoRow) rows: AoRow[] = [];
}
const CLASSES = { value: AoValue, valueKept: AoValueKept, chosen: AoValue, chosenKept: AoValueKept, record: AoRecord, recordKept: AoRecordKept };
const SAVED: J[] = [];

const IDS: Record<string, string> = { edit: "1", "edit none": "2", "edit no id": "3" };
function filled<T extends AoRow>(order: T, id: string): T {
  order.id = id;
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

const said = (one: J | null): string => {
  const id = !one || one["id"] === "0" ? "" : one["id"] || ""; // 0 says no id
  if (!one || !(id || one["name"] || one["city"])) return "none";
  return [id, one["name"] ?? "", one["city"] ?? "", one["code"], ...("credit" in one ? [one["credit"]] : [])].join("/");
};

const handler = createSyncHandler(new MateuRegistry([AoOrders]));
async function saved(role: string, field: string, mode: string, sent: J | string | null, beside: J, inRow = false): Promise<string> {
  let componentState: J = Object.fromEntries(Object.entries(beside).map(([k, v]) => [`${field}-${k}`, v]));
  if (sent !== "(absent)") componentState[field] = structuredClone(sent);
  if (inRow) componentState = { rows: [{ ...(mode === "create" ? {} : { id: IDS[mode] }), ...componentState }] };
  SAVED.length = 0;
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

// a row stores less than a form does (known issues), so only what it must not do is asked
test("an object of a row never gets what another one keeps", async () => {
  const wrong: string[] = [];
  const changed: Record<string, number> = { staff: 0, boss: 0 };
  for (const [field, mode, sent, beside] of TABLE.cases)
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
