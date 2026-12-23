// An entry of the History about a field its reader may not see is left out whole, whatever they ask for: Java
// AuditedFieldsSyncTest, .NET AuditedFieldsTests, Python test_audited_fields.py.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { MateuHttp } from "../src/http/server.js";
import { AuditEntry, AutoEditableView, Crud, eyesOnly, label, Listing, listOf, ListingData, objectOf, readOnlyUnless, text, ui, type AuditFilters, type Pageable } from "../src/index.js";

const boss = { roles: ["boss"] };
const ANY = new Date(2026, 0, 1);
const about = (field: string | null, value: string, when = ANY) => new AuditEntry(when, `who-${value}`, "update", field, `old-${value}`, `new-${value}`);
const HIDDEN = ["own", " OWN ", "Own", "Yearly pay", "yearly pay", "pay", "address.street", "address.name", "Address.Street", "address-street", "Address / Street name", "street", "vault", "vault.code", "vault[0].code", "code",
  "order", "order.old", "lines[2].price", "lines.2.price", "/lines/2/price", "lines-2-price", "lines.P-1.price", "lines[*].price", "$.lines[2].price", "price", "$.own", "/own", "Guest.own", "own.open", "own[0]", "own:", "own *", "'own'", "P-1: own", "address['street']", "address->street", "address:street", "Guest/address/street", "/vault/0/code"];
const SHOWN = ["vaultCode", "Vault code", "lines", "lines[2]", "lines.2.qty", "lines.P-1.qty", "orderId", "order_id", "order-id", "Order id", "order-date", "Guest.order-id", "$.address.city",
  "open", "Open", "fixed", "address.city", "address", "name", "P-1 own", "last-own", null];
const entries = () => [...HIDDEN.map((f, i) => about(f, `HUSH${i}`)), ...SHOWN.map((f, i) => about(f, `SEEN${i}`))];

class Address {
  @text() city = "";
  @label("Street name") @eyesOnly(boss) @text() street = "";
  @eyesOnly(boss) @text() name = "";
}
class Line {
  @text() qty = "";
  @eyesOnly(boss) @text() price = "";
}
class Vault {
  @text() code = "";
}
class Guest {
  @text() id = "1";
  @text() name = "";
  @text() open = "";
  @readOnlyUnless(boss) @text() fixed = "";
  @eyesOnly(boss) @text() own = "";
  @label("Yearly pay") @eyesOnly(boss) @text() pay = "";
  @objectOf(Address) address = new Address();
  @eyesOnly(boss) @objectOf(Vault) vault = new Vault();
  @eyesOnly(boss) @text() order = "";
  @text() orderId = "";
  @text() orderDate = "";
  @listOf(Line) lines: Line[] = [];
  @text() vaultCode = "";
}
let trail: AuditEntry[] = [];
let asked: Pageable[] = [];
let searches: string[] = [];
let warned: string[] = [];
let manner = "well";
/** A trail in memory: the framework pages it. */
const whole = () => trail;
/** One in a database: found, counted and paged by the application. */
const paged = (searchText: string, filters: AuditFilters, page: Pageable) => {
  asked.push(page);
  searches.push(`${searchText}|${filters.action ?? ""}|${JSON.stringify(page.sort)}`);
  const found = trail.filter((e) => JSON.stringify(e).includes(searchText) && (!filters.field || e.field === filters.field) && (!filters.value || e.newValue === filters.value));
  if (manner === "ignores the page") return new ListingData([...found], found.length);
  if (manner === "ignores the page, wrong total") return new ListingData([...found], 99_999);
  const size = manner === "answers fewer than asked" ? Math.min(page.size, 7) : manner === "caps the page" ? Math.min(page.size, 9) : page.size;
  const start = page.page * (manner === "caps the page" ? page.size : size);
  const total = manner === "says too few" ? 1 : manner === "says too many" ? 99_999 : found.length;
  return new ListingData(found.slice(start, start + size), total, size);
};

@ui("/af-crud") class AfCrud extends Crud(Guest) { fetch() { return []; } get() { return null; } save() {} delete() {} history() { return whole(); } }
@ui("/af-paged") class AfPaged extends Crud(Guest) { fetch() { return []; } get() { return null; } save() {} delete() {} history(s: string, f: AuditFilters, p: Pageable) { return paged(s, f, p); } }
@ui("/af-listing") class AfListing extends Listing(Guest) { search() { return []; } history() { return whole(); } }
@ui("/af-view") class AfView extends Guest { history() { return whole(); } }
@ui("/af-edit") class AfEdit extends AutoEditableView<Guest> { load() { return new Guest(); } persist() {} history() { return whole(); } }
class Row { @text() id = "1"; }
@ui("/af-detailed") class AfDetailed extends Listing(Row) { search() { return []; } view() { return new Guest(); } history() { return whole(); } }
class Place { @text() city = ""; @text() street = ""; }
class AfFile { open = ""; own = ""; @objectOf(Place) place = new Place(); history() { return whole(); } }

const FILES = {
  "routes.yaml": "type: Routes\nroutes:\n  - {route: p, viewModel: AfFile, layout: page.yaml}\n",
  "page.yaml": "layout: {type: VerticalLayout, content: [{type: FormField, id: open, dataType: string}, {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}, {type: FormField, id: place-street, dataType: string, eyesOnly: {roles: [boss]}}]}\n",
};

async function ask(role: string, route: string, state: object = {}, actionId = "search") {
  const dir = mkdtempSync(join(tmpdir(), "audited-"));
  try {
    for (const [name, content] of Object.entries(FILES)) writeFileSync(join(dir, name), content);
    const types: Record<string, string> = { "/af-crud": "AfCrud", "/af-paged": "AfPaged", "/af-listing": "AfListing", "/af-view": "AfView", "/af-edit": "AfEdit", "/p": "AfFile" };
    const http = new MateuHttp([AfCrud, AfPaged, AfListing, AfView, AfEdit, AfFile] as never, { uploadsSecret: "s3cret", specsDirectory: dir, logger: { error: () => {}, warn: (text: string) => warned.push(text) } } as never);
    const body = { route, consumedRoute: route === "/p" ? "_empty" : route, serverSideType: types[route], actionId, componentState: { size: 100, ...state, _mateuAuditHistory: true }, appState: {}, parameters: {}, initiatorComponentId: "x" };
    const r = await http.handle({ method: "POST", path: `/mateu/v3/sync${route}`, headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify(body)), principal: { name: role, roles: [role] } } as never);
    const said = Buffer.from((r as { body: Uint8Array }).body).toString();
    const crud = JSON.parse(said).fragments?.[0]?.data?.crud;
    return { said, total: crud?.page?.totalElements as number, rows: (crud?.page?.content ?? []) as { field: string }[], groups: crud?.groups as { value: string; count: number }[] };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("the history leaves out what is about a field the caller may not see", () => {
  test.each(["/af-crud", "/af-paged", "/af-listing", "/af-view", "/af-edit"])("%s", async (route) => {
    trail = entries();
    const staff = await ask("staff", route);
    expect(staff.said).not.toContain("HUSH");
    expect(staff.rows.map((r) => r.field ?? null)).toEqual(SHOWN);
    expect(staff.total).toBe(SHOWN.length);
    expect(staff.groups.map((g) => g.count)).toEqual([SHOWN.length]);
    const all = await ask("boss", route);
    expect(all.rows).toHaveLength(HIDDEN.length + SHOWN.length);
    expect(all.said).toContain("new-HUSH0");
    expect(all.total).toBe(HIDDEN.length + SHOWN.length);
  });

  test("and the layout file says so", async () => {
    trail = [about("own", "HUSH"), about("place.street", "HUSH"), about("place.city", "SEEN"), about("open", "SEEN")];
    const staff = await ask("staff", "/p");
    expect(staff.rows.map((r) => r.field)).toEqual(["place.city", "open"]);
    expect(staff.said).not.toContain("HUSH");
    expect((await ask("boss", "/p")).said).toContain("new-HUSH");
  });

  test("a version with nothing for them is no group", async () => {
    trail = [about("own", "HUSH", new Date(2026, 5, 6)), about("open", "SEEN")];
    expect((await ask("staff", "/af-paged")).groups).toHaveLength(1);
    expect((await ask("boss", "/af-paged")).groups).toHaveLength(2);
  });

  test("a trail the application pages: every page and the total are of what they may see", async () => {
    trail = Array.from({ length: 1300 }, (_, i) => about(i % 2 ? "own" : "open", i % 2 ? `HUSH${i}` : `SEEN${i}`));
    const third = await ask("staff", "/af-paged", { page: 2, size: 10 });
    expect(third.total).toBe(650);
    expect(third.rows.map((r) => (r as never as { newValue: string }).newValue)).toEqual(Array.from({ length: 10 }, (_, i) => `new-SEEN${40 + i * 2}`));
    asked = [];
    expect((await ask("boss", "/af-paged", { page: 2, size: 10 })).total).toBe(1300);
    expect(asked).toEqual([expect.objectContaining({ page: 2, size: 10 })]);
  });

  test.each([{ searchText: "new-HUSH0" }, { value: "new-HUSH0" }, { field: "own" }, { searchText: "new-HUSH0", size: 1, page: 7 }, { searchText: "new-HUSH0", sort: [{ fieldId: "newValue", direction: "descending" }] }])("asking for it (%j) says no more than asking for nothing", async (state) => {
    trail = entries();
    const staff = await ask("staff", "/af-paged", state);
    expect([staff.total, staff.rows.length, staff.groups ?? []]).toEqual([0, 0, []]);
    expect((await ask("boss", "/af-paged", state)).total).toBe(1);
  });

  test.each(["ignores the page", "ignores the page, wrong total", "answers fewer than asked", "caps the page", "says too few", "says too many"])("of one that %s, each entry once", async (how) => {
    manner = how;
    try {
      for (const many of [20, 900]) {
        trail = Array.from({ length: many }, (_, i) => about(i % 2 ? "own" : "open", i % 2 ? `HUSH${i}` : `SEEN${i}`));
        asked = [];
        const all = await ask("staff", "/af-paged", { size: 5000 });
        expect(all.rows.map((r) => (r as never as { newValue: string }).newValue)).toEqual(Array.from({ length: many / 2 }, (_, i) => `new-SEEN${i * 2}`));
        expect(all.total).toBe(many / 2);
        expect(asked.length).toBeLessThan(200);
      }
      expect((await ask("boss", "/af-paged", { size: 5000 })).said).toContain("new-HUSH1");
    } finally {
      manner = "well";
    }
  });

  test("it is read up to a limit, and the log says so", async () => {
    trail = Array.from({ length: 10_400 }, (_, i) => about(i % 2 ? "own" : "open", i % 2 ? `HUSH${i}` : `SEEN${i}`));
    warned = [];
    expect((await ask("staff", "/af-paged", { size: 10 })).total).toBe(5000);
    expect(warned.filter((text) => text.includes("read up to its entry 10000"))).toHaveLength(1);
    warned = [];
    expect((await ask("boss", "/af-paged", { size: 10 })).total).toBe(10_400);
    expect(warned).toEqual([]);
  });

  test("every call asks what the caller asked", async () => {
    trail = Array.from({ length: 1300 }, (_, i) => about("open", `SEEN${i}`));
    searches = [];
    await ask("staff", "/af-paged", { searchText: "SEEN", action: "update", sort: [{ fieldId: "who", direction: "descending" }] });
    expect(searches).toHaveLength(3);
    expect(new Set(searches).size).toBe(1);
    expect(searches[0]).toMatch(/^SEEN\|update\|.*who.*/);
  });

  test("a listing whose detail has fields of its own for some is said once", async () => {
    warned = [];
    const http = new MateuHttp([AfDetailed] as never, { uploadsSecret: "s3cret", logger: { error: () => {}, warn: (text: string) => warned.push(text) } } as never);
    for (let i = 0; i < 2; i++) await http.handle({ method: "POST", path: "/mateu/v3/sync/af-detailed/1", headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify({ route: "/af-detailed/1", consumedRoute: "/af-detailed", serverSideType: "AfDetailed", actionId: "", componentState: {}, appState: {}, parameters: {}, initiatorComponentId: "x" })), principal: { name: "boss", roles: ["boss"] } } as never);
    expect(warned.filter((text) => text.includes("own, pay, vault, order of Guest"))).toHaveLength(1);
  });

  test("the dialog itself brings none", async () => {
    trail = entries();
    expect((await ask("staff", "/af-crud", {}, "history")).said).not.toContain("HUSH");
  });
});
