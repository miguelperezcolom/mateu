// Each way a save can speak of the ONE object a field holds stores what conformance/client/another-object.json says.
// The table is the same for .NET, Python and TypeScript.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { Crud, createSyncHandler, eyesOnly, generatedValue, lookup, MateuRegistry, readOnly, type, ui, UserFacingException } from "../src/index.js";

type J = Record<string, any>;
const TABLE = JSON.parse(readFileSync(join(__dirname, "../../../conformance/client/another-object.json"), "utf8")) as { cases: [string, string, J | string | null, J, string][] };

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
class AoOrder {
  id = "";
  @type(AoValue) value: AoValue | null = null;
  @type(AoValueKept) valueKept: AoValueKept | null = null;
  @lookup() @type(AoValue) chosen: AoValue | null = null;
  @lookup() @type(AoValueKept) chosenKept: AoValueKept | null = null;
  @type(AoRecord) record: AoRecord | null = null;
  @type(AoRecordKept) recordKept: AoRecordKept | null = null;
}
const CLASSES = { value: AoValue, valueKept: AoValueKept, chosen: AoValue, chosenKept: AoValueKept, record: AoRecord, recordKept: AoRecordKept };
const SAVED: J[] = [];

@ui("/ao-orders")
class AoOrders extends Crud(AoOrder) {
  override fetch() { return [this.get("1")]; }
  override get(id: string) {
    const order = Object.assign(new AoOrder(), { id });
    if (id === "2") return order;
    for (const [field, cls] of Object.entries(CLASSES)) {
      const one = Object.assign(new cls(), { id: id === "1" ? "1" : null, name: "Ana", city: "Palma", code: "c1" }) as J;
      if ("credit" in one) one["credit"] = "hush";
      (order as J)[field] = one;
    }
    return order;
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

test("a save stores what the table says of the object of a field", async () => {
  const handler = createSyncHandler(new MateuRegistry([AoOrders]));
  const wrong: string[] = [];
  for (const [field, mode, sent, beside, expected] of TABLE.cases) {
    const componentState: J = Object.fromEntries(Object.entries(beside).map(([k, v]) => [`${field}-${k}`, v]));
    if (sent !== "(absent)") componentState[field] = structuredClone(sent);
    SAVED.length = 0;
    let stored: string;
    try {
      await handler.handle({ route: ROUTES[mode], consumedRoute: "/ao-orders", actionId: "save", serverSideType: "AoOrders", parameters: {}, componentState } as never);
      stored = SAVED[0] ? said(SAVED[0][field]) : "not saved";
    } catch (e) {
      if (!(e instanceof UserFacingException)) throw e;
      stored = SAVED.length ? "refused and saved" : "refused";
    }
    if (stored !== expected) wrong.push(`${field} ${mode} ${JSON.stringify(sent)} beside ${JSON.stringify(beside)}: ${stored}, not ${expected}`);
  }
  expect(TABLE.cases.length).toBeGreaterThan(1000);
  expect(wrong).toEqual([]);
});
