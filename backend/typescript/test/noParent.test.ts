// A list whose parent is empty is empty: the child list of a record that is not saved yet shows no
// rows and its store is not asked, to read or to write; once the record is saved its page lists the
// children of the new id. A record that does not exist shows a not-found page and no form.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { Crud, Listing, subresource, ui } from "../src/index.js";

class Guest {
  id = "";
  name = "";
}
const ASKED: (string | null)[] = [];
const of = (booking: string | null) => {
  ASKED.push(booking ?? null);
  return (booking ? [booking] : ["A", "B"]).map((b) => Object.assign(new Guest(), { id: b + "-1", name: "guest-of-" + b }));
};
class Guests extends Crud(Guest) {
  bookingId: string | null = null;
  fetch() {
    return of(this.bookingId);
  }
  get(id: string) {
    return Object.assign(new Guest(), { id });
  }
  save() {
    ASKED.push("save:" + this.bookingId);
  }
  delete() {
    ASKED.push("delete:" + this.bookingId);
  }
}
class GuestList extends Listing(Guest) {
  bookingId: string | null = null;
  search() {
    return of(this.bookingId);
  }
}
class Booking {
  id = "";
  name = "";
  @subresource(Guests, { context: ["bookingId=id"] }) guests: Guests | null = null;
  @subresource(GuestList, { context: ["bookingId=id"] }) guestList: GuestList | null = null;
}
const STORED = new Map<string, Booking>();
@ui("/new-record/bookings")
class Bookings extends Crud(Booking) {
  fetch() {
    return [...STORED.values()];
  }
  get(id: string) {
    return STORED.get(id);
  }
  save(b: Booking) {
    b.id ||= "N1";
    STORED.set(b.id, b);
  }
  delete() {}
}
const handler = createSyncHandler(new MateuRegistry([Bookings, Booking, Guests, GuestList]), { logger: { warn() {}, error() {}, info() {} } as never });
type Node = Record<string, unknown>;
const walk = (node: unknown, out: Node[] = []): Node[] => {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (node && typeof node === "object") {
    out.push(node as Node);
    Object.values(node).forEach((n) => walk(n, out));
  }
  return out;
};
const rowsOf = (answer: unknown) => [...new Set([...JSON.stringify(answer).matchAll(/guest-of-(\w+)/g)].map((m) => m[1]))].sort();
const send = (route: string, actionId = "", componentState: Record<string, unknown> = {}, serverSideType = "Bookings") =>
  handler.handle({ serverSideType, route, consumedRoute: route.split("?")[0]!.startsWith("/new-record") ? "/new-record/bookings" : route.split("?")[0], actionId, componentState });
const island = (answer: unknown, type: string) => walk(answer).find((n) => n.serverSideType === type)!;
const ask = (i: Node, actionId: string, extra: Record<string, unknown> = {}) =>
  handler.handle({ serverSideType: String(i.serverSideType), route: String(i.route), consumedRoute: String(i.route).split("?")[0], actionId, componentState: { ...((i.initialData as object) ?? {}), page: 0, size: 10, ...extra } });

describe.each(["Guests", "GuestList"])("the %s of a record not saved yet", (type) => {
  test("is empty and its store is not asked", async () => {
    STORED.clear();
    const i = island(await send("/new-record/bookings/new"), type);
    ASKED.length = 0;
    expect(rowsOf(await ask(i, "search"))).toEqual([]);
    expect(rowsOf(await ask(i, "search", { bookingId: "B" }))).toEqual([]);
    expect(ASKED).toEqual([]);
  });
  test("writes nothing", async () => {
    STORED.clear();
    const i = island(await send("/new-record/bookings/new"), type);
    ASKED.length = 0;
    for (const action of ["create", "save", "delete", "new"]) {
      const answer = (await ask(i, action, { name: "x", crud_selected_items: [{ id: "B-1" }] })) as { messages: { text: string }[] };
      expect(answer.messages.map((m) => m.text)).toEqual(["Save the record first."]);
    }
    expect(ASKED).toEqual([]);
  });
  test("lists the children of the new id once saved", async () => {
    STORED.clear();
    STORED.set("N1", Object.assign(new Booking(), { id: "N1", name: "new" }));
    const i = island(await send("/new-record/bookings/N1"), type);
    ASKED.length = 0;
    expect(rowsOf(await ask(i, "search"))).toEqual(["N1"]);
    expect(ASKED).toEqual(["N1"]);
  });
});

describe.each(["/new-record/bookings/ZZ", "/new-record/bookings/ZZ/edit"])("%s, a record that does not exist", (route) => {
  test("shows a not-found page and no form", async () => {
    STORED.clear();
    ASKED.length = 0;
    const answer = await send(route);
    const shown = walk(answer).find((n) => (n.metadata as Node | undefined)?.type === "NotFound" || n.type === "NotFound");
    expect(JSON.stringify(shown)).toContain("Not found: ZZ");
    expect(walk(answer).some((n) => n.serverSideType === "Guests")).toBe(false);
    expect(ASKED).toEqual([]);
  });
});
