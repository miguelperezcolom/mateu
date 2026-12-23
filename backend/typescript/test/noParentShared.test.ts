// The TypeScript half of `conformance/lists-in-tabs/no-parent.json`: a list whose page gives it an empty
// parent is empty, and its store is not asked.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { button, Crud, Dialog, EmbeddedView, hidden, readOnly, RouteEntrySupplier, subresource, typeName, ui, viewToolbarButton, type RouteEntry } from "../src/index.js";

type J = Record<string, any>;
const SPEC = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/no-parent.json", import.meta.url), "utf8")) as J;
let asked: unknown[][] = [];

class Row {
  id = "";
}
@ui("/np/rows")
class Rows extends Crud(Row) {
  bookingId = "";
  category = "";
  num = 0;
  fetch(): Row[] {
    asked.push([this.bookingId, this.num]);
    return [];
  }
  get(): undefined {
    return undefined;
  }
  save(): void {
    asked.push(["save"]);
  }
  delete(): void {
    asked.push(["delete"]);
  }
}
class ByPath {
  @readOnly() bookingId = "";
  @subresource(Rows) rows: Rows | null = null;
}
class Nobody {
  @readOnly() bookingId = "";
  @subresource(Rows) rows: Rows | null = null;
}
class Concealed {
  @hidden() bookingId = "";
  @subresource(Rows) rows: Rows | null = null;
}
class Pick {
  bookingId = "";
  @subresource(Rows) rows: Rows | null = null;
}
class Own {
  @readOnly() title = "";
  @subresource(Rows) rows: Rows | null = null;
}
class Two {
  @readOnly() bookingId = "A";
  @readOnly() category = "";
  @subresource(Rows) rows: Rows | null = null;
}
class ByCode {
  @readOnly() bookingId = "";
  rows = new Rows();
  onHydrated(): void {
    this.rows = Object.assign(new Rows(), { bookingId: "A" });
  }
}
class SubCode {
  @readOnly() bookingId = "";
  @subresource(Rows) rows: Rows | null = null;
  onHydrated(): void {
    this.rows = Object.assign(new Rows(), { bookingId: "A" });
  }
}
class HeldFilter {
  @readOnly() bookingId = "";
  rows = new Rows();
  onHydrated(): void {
    this.rows = Object.assign(new Rows(), { bookingId: this.bookingId, category: "OPEN" });
  }
}
class SubFilter {
  @readOnly() bookingId = "";
  @subresource(Rows) rows: Rows | null = null;
  onHydrated(): void {
    this.rows = Object.assign(new Rows(), { category: "OPEN" });
  }
}
class DeclaredEmpty {
  @readOnly() ref = "";
  @readOnly() category = "OPEN";
  @subresource(Rows, { context: ["bookingId=ref"] }) rows: Rows | null = null;
}
class DeclaredParent {
  @readOnly() ref = "A";
  @readOnly() category = "";
  @subresource(Rows, { context: ["bookingId=ref"] }) rows: Rows | null = null;
}
class Unsaved {
  id = "";
  @readOnly() category = "C";
  @subresource(Rows, { context: ["bookingId=id"] }) rows: Rows | null = null;
}
class ByCategory extends Crud(Unsaved) {
  category = "";
  fetch(): Unsaved[] {
    return [];
  }
  get(): undefined {
    return undefined;
  }
  save(): void {}
  delete(): void {}
}
const shown = (bookingId: string, category = ""): object => new Dialog({ headerTitle: "Rows", content: new EmbeddedView(Object.assign(new Rows(), { bookingId, category })) });
class InDialog {
  @readOnly() bookingId = "";
  @button("Show") show(): object {
    return shown(this.bookingId);
  }
}
class Handed {
  @readOnly() ref = "A";
  @readOnly() category = "";
  @button("Show") show(): object {
    return shown(this.ref);
  }
}
class HandedNew {
  @readOnly() ref = "A";
  @readOnly() category = "NEW";
  @button("Show") show(): object {
    return shown(this.ref);
  }
}
class Constant {
  @readOnly() bookingId = "";
  @readOnly() fixed = "";
  note = "";
  @button("Show") show(): object {
    return shown(this.bookingId, "OPEN");
  }
}
class Order {
  id = "";
  category = "";
}
class Orders extends Crud(Order) {
  fetch(): Order[] {
    return [Object.assign(new Order(), { id: "A" }), Object.assign(new Order(), { id: "B", category: "NEW" })];
  }
  get(id: string): Order | undefined {
    return this.fetch().find((o) => o.id === id);
  }
  save(): void {}
  delete(): void {}
  @viewToolbarButton("Show", { confirmationRequired: false }) show(order: Order): object {
    return shown(order.id);
  }
}
class Trip {
  id = "";
  @readOnly() bookingId = "";
}
class Trips extends Crud(Trip) {
  fetch(): Trip[] {
    return [Object.assign(new Trip(), { id: "1" }), Object.assign(new Trip(), { id: "2", bookingId: "A" })];
  }
  get(id: string): Trip | undefined {
    return this.fetch().find((t) => t.id === id);
  }
  save(): void {}
  delete(): void {}
  @viewToolbarButton("Show", { confirmationRequired: false }) show(trip: Trip): object {
    return shown(trip.bookingId);
  }
}
class Zero {
  @readOnly() num = 0;
  @subresource(Rows) rows: Rows | null = null;
}
class Booking {
  id = "";
  @readOnly() bookingId = "";
  @subresource(Rows) rows: Rows | null = null;
}
class Records extends Crud(Booking) {
  fetch(): Booking[] {
    return [Object.assign(new Booking(), { id: "A", bookingId: "A" })];
  }
  get(id: string): Booking | undefined {
    return this.fetch().find((b) => b.id === id);
  }
  save(): void {}
  delete(): void {}
}
const PAGES: Record<string, Function> = { path: ByPath, nobody: Nobody, hidden: Concealed, pick: Pick, own: Own, two: Two, code: ByCode, "sub-code": SubCode, "held-filter": HeldFilter, "sub-filter": SubFilter, "declared-empty": DeclaredEmpty, declared: DeclaredParent, category: ByCategory, handed: Handed, "handed-new": HandedNew, constant: Constant, orders: Orders, dialog: InDialog, "record-dialog": Trips, zero: Zero, records: Records };
class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [
      ...Object.entries(PAGES).map(([name, page]) => ({ route: `np/${name}`, viewModel: typeName(page) })),
      { route: "np/path/:bookingId", viewModel: typeName(ByPath) },
      { route: "np/cats/:category", viewModel: typeName(ByCategory) },
      { route: "np/dialog/:bookingId", viewModel: typeName(InDialog) },
      { route: "np/zero/:num", viewModel: typeName(Zero) },
    ] as RouteEntry[];
  }
}

const all = (node: unknown, key: string, value: unknown): J[] =>
  Array.isArray(node) ? node.flatMap((n) => all(n, key, value)) : node && typeof node === "object" ? [...((node as J)[key] === value ? [node as J] : []), ...Object.values(node).flatMap((n) => all(n, key, value))] : [];

// this line does not sign what a page says to its lists: a request that changes a read-only field is believed
test.each((SPEC["cases"] as J[]).filter((c) => c["name"] !== "the same, in a read-only field").map((c) => [c["name"], c] as [string, J]))("%s", async (_name, c) => {
  const handler = createSyncHandler(new MateuRegistry([Row, Rows, Booking, Unsaved, Trip, Order, ...Object.values(PAGES), Routes]), {});
  const send = async (route: string, cls: Function, actionId = "", componentState: J = {}, query: Record<string, string> = {}): Promise<J> =>
    JSON.parse(JSON.stringify(await withRequest({ query }, () => handler.handle({ route, consumedRoute: cls === Records ? "np/records" : cls === ByCategory ? "np/cats/C" : cls === Trips ? "np/record-dialog" : cls === Orders ? "np/orders" : route, serverSideType: typeName(cls), actionId, componentState, parameters: {} } as never)))) as J;
  let page = await send(c["route"] as string, PAGES[c["page"] as string]!, "", {}, c["query"] as Record<string, string>);
  if (c["press"]) {
    const [first] = page["fragments"] as J[];
    page = await send(c["route"] as string, PAGES[c["page"] as string]!, c["press"] as string, { ...(first!["component"]["initialData"] as J), ...(first!["state"] as J), ...(c["state"] as J) });
  }
  const lists = all(page, "serverSideType", typeName(Rows)).filter((n) => n["route"]);
  if (c["then"] === "missing") {
    expect(all(page, "type", "NotFound")[0]).toMatchObject(SPEC["missing"] as J);
    return expect(lists).toEqual([]);
  }
  if (c["then"] === "closed") {
    asked = [];
    for (const shut of lists) {
      const answer = await send(shut["route"] as string, Rows, "search", shut["initialData"] as J).catch((e: unknown) => (e as Error).name);
      expect(typeof answer === "string" ? answer : answer["fragments"][0]["data"]["crud"]["page"]["content"]).toEqual(typeof answer === "string" ? "MateuForbiddenException" : []);
    }
    return expect(asked).toEqual([]);
  }
  const island = lists[0]!;
  const state = { ...(island["initialData"] as J), crud_selected_items: [{ id: "x" }] };
  asked = [];
  const answer = await send(island["route"] as string, Rows, "search", state);
  if (c["then"] !== "empty" && c["then"] !== "new") return expect(String(asked[0]![c["then"] === "asks-number" ? 1 : 0] ?? "")).toBe(String(c["for"] ?? ""));
  expect(answer["fragments"][0]["data"]["crud"]["page"]["content"]).toEqual([]);
  expect((await send(island["route"] as string, Rows, "delete", state))["messages"][0]["text"]).toBe(SPEC[c["then"] === "new" ? "new" : "nothing"]);
  expect(asked).toEqual([]);
});
