// The TypeScript half of `conformance/lists-in-tabs/journey.json`: New, open, Edit, Cancel, Back and
// Save in a list embedded in a page's tab. Java, .NET and Python walk the same steps.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, Listing, readOnly, RouteEntrySupplier, subresource, title, typeName, ui, type RouteEntry } from "../src/index.js";

type J = Record<string, any>;
const SPEC = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/journey.json", import.meta.url), "utf8")) as J;

class Guest {
  id = "";
  name = "";
}
const guest = (id: string, name: string): Guest => Object.assign(new Guest(), { id, name });

const byBooking = new Map<string, Map<string, Guest>>();
const saved: J[] = [];
const rowsOf = (booking: string | null): Guest[] => [...byBooking].filter(([b]) => booking === null || b === booking).flatMap(([, rows]) => [...rows.values()]);
const find = (id: string): Guest | undefined => rowsOf(null).find((g) => g.id === id);
const keep = (booking: string | null, g: Guest): string => {
  g.id ||= `g${10 + saved.length}`;
  saved.push({ bookingId: booking, name: g.name });
  byBooking.set(String(booking), (byBooking.get(String(booking)) ?? new Map<string, Guest>()).set(g.id, g));
  return g.id;
};

/** Whose rows: the booking its page fixes, or none when it has its own route. */
class OfBooking extends Crud(Guest) {
  bookingId: string | null = null;
  fetch(): Guest[] {
    return rowsOf(this.bookingId);
  }
  get(id: string): Guest | undefined {
    return find(id);
  }
  save(g: Guest): void {
    keep(this.bookingId, g);
  }
  delete(): void {}
}

@ui("/conformance/lists-in-tabs/guests")
@title("Guests")
class Guests extends OfBooking {}

@title("Notes")
class Notes extends OfBooking {}

/** The same with a listing that declares what it can do. */
@title("Calls")
class Calls extends Listing(Guest) {
  bookingId: string | null = null;
  search(): Guest[] {
    return rowsOf(this.bookingId);
  }
  view(id: string): Guest | undefined {
    return find(id);
  }
  edit(id: string): Guest {
    return Object.assign(new Guest(), find(id));
  }
  save(g: Guest): string {
    return keep(this.bookingId, g);
  }
  creationForm(): Guest {
    return new Guest();
  }
  create(g: Guest): string {
    return keep(this.bookingId, g);
  }
}

@title("Booking")
class BookingPage {
  @readOnly() bookingId: string | null = null;
  @subresource(Guests, { tab: "guests", context: ["bookingId"] }) guests: Guests | null = null;
  @subresource(Notes, { tab: "notes", context: ["bookingId"] }) notes: Notes | null = null;
  @subresource(Calls, { tab: "calls", context: ["bookingId"] }) calls: Calls | null = null;
}

class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [{ route: "conformance/lists-in-tabs/bookings/:bookingId", viewModel: typeName(BookingPage) }];
  }
}

const TYPES: Record<string, Function> = { guests: Guests, notes: Notes, calls: Calls };

/** Every object of the tree whose `key` is `value`. */
function all(tree: unknown, key: string, value: string): J[] {
  if (!tree || typeof tree !== "object") return [];
  const own = !Array.isArray(tree) && (tree as J)[key] === value ? [tree as J] : [];
  return [...own, ...Object.values(tree).flatMap((child) => all(child, key, value))];
}

/** What a browser does with a list in a tab: loads it, presses its buttons, follows its moves. */
class Tab {
  private readonly handler = createSyncHandler(new MateuRegistry([Guests, Notes, Calls, BookingPage, Routes]), {});
  private readonly type: string;
  private base = "";
  private query = "";
  /** What the page gives the list. */
  private seed: J = {};
  state: J = {};
  private page: J = {};
  rows: string[] = [];
  commands: string[] = [];

  constructor(crud: Function) {
    this.type = typeName(crud);
  }

  async open(host: string): Promise<void> {
    const page = await this.send(host, "_empty", null, "", null, {});
    const island = all(page, "type", "ServerSide").find((n) => n["serverSideType"] === this.type)!;
    this.seed = island["initialData"];
    const home = all(island, "variant", "MEDIATOR")[0]!;
    // the renderers walk it: without it the tab reads "Cannot display mateu-app"
    expect(home["menu"]).toEqual([]);
    this.base = home["homeConsumedRoute"];
    this.query = home["homeRoute"].slice(this.base.length);
    this.commands = [];
    await this.load("");
  }

  async press(action: string, row: string | null = null): Promise<void> {
    this.commands = [];
    await this.apply(await this.send(this.base + this.query, this.base, this.type, action, row, this.state));
  }

  async back(): Promise<void> {
    for (const kind of ["edit", "view"]) if (this.shown() === kind) await this.press("cancel-" + kind);
  }

  shown(): string {
    const buttons = all(this.page, "type", "Button").map((b) => b["actionId"]);
    return ["new", "edit", "view"].find((kind) => buttons.includes("cancel-" + kind)) ?? "list";
  }

  /** Another page of the crud: nothing of the one before carries over. */
  private async load(inner: string): Promise<void> {
    this.state = structuredClone(this.seed);
    await this.apply(await this.send(this.base + inner + this.query, this.base, this.type, "", null, this.state));
  }

  private async apply(answer: J): Promise<void> {
    this.commands.push(...(answer["commands"] ?? []).map((c: J) => c["type"]));
    for (const fragment of answer["fragments"] ?? []) {
      Object.assign(this.state, fragment["state"] ?? {});
      const page = fragment["data"]?.["crud"]?.["page"];
      if (page) this.rows = page["content"].map((r: J) => r["name"]);
      if (fragment["component"]) {
        this.page = fragment["component"];
        if (all(this.page, "variant", "MEDIATOR").length) await this.load("/list");
        else if (this.shown() === "list") await this.apply(await this.send(this.base + this.query, this.base, this.type, "search", null, this.state));
      } else if (fragment["state"]?.["_route"] !== undefined) await this.load(fragment["state"]["_route"]);
    }
  }

  private async send(route: string, consumedRoute: string, serverSideType: string | null, actionId: string, row: string | null, state: J): Promise<J> {
    const rq = { route, consumedRoute, serverSideType, actionId, initiatorComponentId: "tab", componentState: structuredClone(state), parameters: row ? { id: row } : {} };
    return JSON.parse(JSON.stringify(await withRequest({}, () => this.handler.handle(rq)))) as J;
  }
}

beforeEach(() => {
  saved.length = 0;
  byBooking.clear();
  for (const row of SPEC["rows"]) byBooking.set(row.bookingId, (byBooking.get(row.bookingId) ?? new Map<string, Guest>()).set(row.id, guest(row.id, row.name)));
});

describe("a list in a tab", () => {
  test.each(Object.keys(SPEC["lists"]))("moves inside its tab: %s", async (list) => {
    const tab = new Tab(TYPES[list]!);
    for (const step of SPEC["steps"] as J[]) {
      const at = JSON.stringify(step);
      // the browser's Back off the entry the renderer wrote for the record: the page again
      if (step["action"] === "" || step["action"] === "browser-back") await tab.open(SPEC["page"]);
      else if (step["action"] === "back") await tab.back();
      else {
        Object.assign(tab.state, step["type"] ?? {});
        await tab.press(step["action"], step["row"]);
      }
      expect(tab.commands.filter((c) => SPEC["neverSent"].includes(c)), at).toEqual([]);
      if (step["shows"]) expect(tab.shown(), at).toBe(step["shows"]);
      if (step["name"]) expect(tab.state["name"], at).toBe(step["name"]);
      if (step["rows"]) expect(tab.rows, at).toEqual(step["rows"]);
      if (step["saved"]) expect(saved.at(-1), at).toEqual(step["saved"]);
    }
  });

  test("what the page fixes wins over a form that names it", async () => {
    const tab = new Tab(Guests);
    await tab.open(SPEC["page"]);
    await tab.press("new");
    Object.assign(tab.state, { name: "Eve", bookingId: "8" });
    await tab.press("create");
    expect(saved).toEqual([{ bookingId: "7", name: "Eve" }]);
  });
});
