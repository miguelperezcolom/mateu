// conformance/who-sees-what/places.json, `address`: a field locked for the caller does not take its value from the
// address, that anybody writes, to have it stored.
import { expect, test } from "vitest";
import { button, Crud, Message, readOnlyUnless, subresource, type, ui } from "../src/index.js";
import { PLACES, serve, type J } from "./support/savedServer.js";

const ADDRESS = PLACES.address;
const BOSS = { roles: ["boss"] };

class LocatedPage {
  open = ""; parent = ""; fixed = "server"; memo = "";
  @button() store() { return new Message(`stored parent=${this.parent}; fixed=${this.fixed}; memo=${this.memo}.`); }
}
class LocatedCodedPage {
  open = ""; @readOnlyUnless(BOSS) parent = ""; @readOnlyUnless(BOSS) fixed = "server"; @readOnlyUnless(BOSS) memo = "";
  @button() store() { return new Message(`stored parent=${this.parent}; fixed=${this.fixed}; memo=${this.memo}.`); }
}

test.each([LocatedPage, LocatedCodedPage].flatMap((page) => (ADDRESS.asks as string[]).map((route) => [page.name, route, page] as const)))("%s does not take what is locked from %s", async (name, route, page) => {
  const ask = serve([page], ADDRESS[page === LocatedCodedPage ? "code" : "files"], { "{page}": name }, name);
  expect(JSON.stringify(await ask("staff", ADDRESS.at, ""))).toContain("fixed");
  expect(JSON.stringify(await ask("staff", route, "store", { ...ADDRESS.state }))).toContain(ADDRESS.stored);
  expect(JSON.stringify(await ask("boss", route, "store", { ...ADDRESS.state }))).toContain(ADDRESS.changed);
});

class LocatedOrder { id = ""; name = ""; parent: unknown = ""; }
let held: unknown;
let stored: unknown[] = [];
@ui("/located-orders")
class LocatedOrders extends Crud(LocatedOrder) {
  @type("string") parent: string | null = null;
  fetch() { return []; }
  get(id: string) { return Object.assign(new LocatedOrder(), { id, name: "n", parent: held }); }
  save(one: LocatedOrder) { stored.push(one.parent); }
  delete() {}
}

test.each([["7", "7"], ["", ""], [0, 0], [null, "8"]])("a record whose parent is %j is not taken to another", async (has, kept) => {
  held = has;
  stored = [];
  const files = {
    "routes.yaml": "type: Routes\nroutes:\n  - {route: order-page, viewModel: LocatedOrder, layout: order-page.yaml}\n  - {route: 'cust/:parent/orders', viewModel: LocatedOrders}\n",
    "order-page.yaml": ADDRESS.files["located-page.yaml"],
  };
  const ask = serve([LocatedOrders, LocatedOrder], files, {}, "LocatedOrders");
  const answer = await ask("staff", "/cust/8/orders/5/edit", "save", { id: "5", name: "m", parent: "9" });
  expect(stored, JSON.stringify(answer).slice(0, 600)).toEqual([kept]);
});

function lists(node: unknown, cls: string, out: J[] = []): J[] {
  if (Array.isArray(node)) node.forEach((n) => lists(n, cls, out));
  else if (node && typeof node === "object") {
    if ((node as J)["type"] === "ServerSide" && (node as J)["serverSideType"] === cls) out.push(node as J);
    Object.values(node).forEach((n) => lists(n, cls, out));
  }
  return out;
}

const LISTS = ADDRESS.lists;
test.each([...LISTS.declared, LISTS.kept].map((d) => [d]))("the list of a page that declares %j is about what its address says", async (declared) => {
  const kind = declared === "" ? "string" : "integer";
  @ui("/located-orders-of")
  class LocatedOrdersOf extends Crud(LocatedOrder) {
    @type(kind) num: unknown = null;
    fetch() { return [Object.assign(new LocatedOrder(), { id: "1", name: `row of ${this.num as string}` })]; }
    get() { return null; }
    save() {}
    delete() {}
  }
  class LocatedNumber { @type(kind) num: unknown = declared; }
  class LocatedListPage extends LocatedNumber {
    @subresource(LocatedOrdersOf) orders: LocatedOrdersOf | null = null;
    @button() store() { return new Message(`stored num=${this.num as string}.`); }
  }
  const ask = serve([LocatedOrdersOf, LocatedNumber, LocatedListPage], LISTS.files, { "{page}": "LocatedListPage", "{base}": "LocatedNumber" }, "LocatedListPage");
  const seen = async (route: string): Promise<string[]> => {
    const rows: string[] = [];
    for (const island of lists(await ask("staff", route, ""), "LocatedOrdersOf")) {
      const found = await ask("staff", island["route"], "search", island["initialData"] ?? {}, { type: island["serverSideType"] });
      rows.push(...[...JSON.stringify(found).matchAll(/row of (\w*)/g)].map((m) => m[1]!));
    }
    return [rows[0] ?? "no list", /stored num=(\w*)\./.exec(JSON.stringify(await ask("staff", route, "store", { num: "9" })))?.[1] ?? "no answer"];
  };
  const about = declared === LISTS.kept ? String(declared) : "7";
  for (const route of LISTS.asks as string[]) expect(await seen(route), route).toEqual([about, about]);
  // with no parameter in the route the query says nothing
  expect((await seen(LISTS.open))[1]).toBe(String(declared));
});
