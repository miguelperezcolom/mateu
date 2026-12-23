// A read-only listing a page embeds keeps the parent its page gave it: as a sub-resource, held in
// a page field, or shown through an EmbeddedView in a dialog or a drawer, its search asks the store
// for that parent only (it used to ask with none, and a store that then returns everything listed
// every parent's rows). A crud already took its own fields from the request state.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { button, Crud, Dialog, Drawer, EmbeddedView, Listing, subresource, ui } from "../src/index.js";

class Guest {
  id = "";
  name = "";
}
const ASKED: (string | null)[] = [];
const of = (booking: string | null) => {
  ASKED.push(booking ?? null);
  return (booking ? [booking] : ["A", "B"]).map((b) => Object.assign(new Guest(), { id: b + "-1", name: "guest-of-" + b }));
};

class GuestList extends Listing(Guest) {
  bookingId: string | null = null;
  search() {
    return of(this.bookingId);
  }
}
@ui("/embedded-parent/guest-list")
class HeldGuestList extends GuestList {}
class GuestCrud extends Crud(Guest) {
  bookingId: string | null = null;
  fetch() {
    return of(this.bookingId);
  }
  get(id: string) {
    return Object.assign(new Guest(), { id });
  }
  save() {}
  delete() {}
}
@ui("/embedded-parent/guests")
class HeldGuests extends GuestCrud {}
const heldList = () => Object.assign(new HeldGuestList(), { bookingId: "A" });
const heldCrud = () => Object.assign(new HeldGuests(), { bookingId: "A" });

@ui("/embedded-parent/sub")
class SubPage {
  bookingId = "A";
  @subresource(GuestList) guests: GuestList | null = null;
}
@ui("/embedded-parent/field")
class FieldPage {
  note = "";
  held = heldList();
}
@ui("/embedded-parent/dialogs")
class DialogPage {
  note = "";
  @button() listing() {
    return new Dialog({ headerTitle: "Guests", content: new EmbeddedView(heldList()) });
  }
  @button() drawer() {
    return new Drawer({ headerTitle: "Guests", content: new EmbeddedView(heldList()) });
  }
  @button() crud() {
    return new Dialog({ headerTitle: "Guests", content: new EmbeddedView(heldCrud()) });
  }
}

const handler = createSyncHandler(new MateuRegistry([GuestList, HeldGuestList, HeldGuests, SubPage, FieldPage, DialogPage]), {
  logger: { warn() {}, error() {}, info() {} } as never,
});
type Node = Record<string, unknown>;
const walk = (node: unknown, out: Node[] = []): Node[] => {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (node && typeof node === "object") {
    out.push(node as Node);
    Object.values(node).forEach((n) => walk(n, out));
  }
  return out;
};
const rowsOf = (answer: unknown) => [...new Set([...JSON.stringify(answer).matchAll(/guest-of-(\w)/g)].map((m) => m[1]))].sort();

describe.each([
  ["a sub-resource", "/embedded-parent/sub", "SubPage", ""],
  ["a page field", "/embedded-parent/field", "FieldPage", ""],
  ["a dialog", "/embedded-parent/dialogs", "DialogPage", "listing"],
  ["a drawer", "/embedded-parent/dialogs", "DialogPage", "drawer"],
  ["a dialog with a crud", "/embedded-parent/dialogs", "DialogPage", "crud"],
])("a list in %s", (_shape, route, page, action) => {
  test("searches the parent its page gave it", async () => {
    const answer = await handler.handle({ serverSideType: page, route, consumedRoute: route, actionId: action, componentState: {} });
    const island = walk(answer).find((n) => ["GuestList", "HeldGuestList", "HeldGuests"].includes(String(n.serverSideType)))!;
    expect(island).toBeDefined();
    const listRoute = String(island.route ?? "");
    ASKED.length = 0;
    const found = await handler.handle({
      serverSideType: String(island.serverSideType), route: listRoute, consumedRoute: listRoute.split("?")[0],
      actionId: "search", componentState: { ...((island.initialData as object) ?? {}), page: 0, size: 10, searchText: "" },
    });
    expect(ASKED).toEqual(["A"]);
    expect(rowsOf(found)).toEqual(["A"]);
  });
});
