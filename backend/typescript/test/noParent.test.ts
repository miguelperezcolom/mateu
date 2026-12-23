// The TypeScript half of `conformance/lists-in-tabs/no-parent.json`: a list whose page gives it an empty
// parent is empty, and its store is not asked.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, hidden, readOnly, RouteEntrySupplier, subresource, typeName, ui, type RouteEntry } from "../src/index.js";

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
const PAGES: Record<string, Function> = { path: ByPath, nobody: Nobody, hidden: Concealed, pick: Pick, own: Own, two: Two, code: ByCode, zero: Zero, records: Records };
class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [
      ...Object.entries(PAGES).map(([name, page]) => ({ route: `np/${name}`, viewModel: typeName(page) })),
      { route: "np/path/:bookingId", viewModel: typeName(ByPath) },
      { route: "np/zero/:num", viewModel: typeName(Zero) },
    ] as RouteEntry[];
  }
}

const all = (node: unknown, key: string, value: unknown): J[] =>
  Array.isArray(node) ? node.flatMap((n) => all(n, key, value)) : node && typeof node === "object" ? [...((node as J)[key] === value ? [node as J] : []), ...Object.values(node).flatMap((n) => all(n, key, value))] : [];

test.each((SPEC["cases"] as J[]).map((c) => [c["name"], c] as [string, J]))("%s", async (_name, c) => {
  const handler = createSyncHandler(new MateuRegistry([Row, Rows, Booking, ...Object.values(PAGES), Routes]), {});
  const send = async (route: string, cls: Function, actionId = "", componentState: J = {}, query: Record<string, string> = {}): Promise<J> =>
    JSON.parse(JSON.stringify(await withRequest({ query }, () => handler.handle({ route, consumedRoute: cls === Records ? "np/records" : route, serverSideType: typeName(cls), actionId, componentState, parameters: {} } as never)))) as J;
  const page = await send(c["route"] as string, PAGES[c["page"] as string]!, "", {}, c["query"] as Record<string, string>);
  const lists = all(page, "serverSideType", typeName(Rows)).filter((n) => n["route"]);
  if (c["then"] === "missing") {
    expect(all(page, "type", "NotFound")[0]).toMatchObject(SPEC["missing"] as J);
    return expect(lists).toEqual([]);
  }
  const island = lists[0]!;
  const state = { ...(island["initialData"] as J), crud_selected_items: [{ id: "x" }] };
  asked = [];
  const answer = await send(island["route"] as string, Rows, "search", state);
  if (c["then"] !== "empty") return expect(String(asked[0]![c["then"] === "asks-number" ? 1 : 0] ?? "")).toBe(String(c["for"] ?? ""));
  expect(answer["fragments"][0]["data"]["crud"]["page"]["content"]).toEqual([]);
  expect((await send(island["route"] as string, Rows, "delete", state))["messages"][0]["text"]).toBe(SPEC["nothing"]);
  expect(asked).toEqual([]);
});
