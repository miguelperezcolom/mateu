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
const FORGED = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/forged-scope.json", import.meta.url), "utf8")) as J;
/** Every call the lists make to their store. */
const store: string[] = [];

class Guest {
  id = "";
  name = "";
}
const guest = (id: string, name: string): Guest => Object.assign(new Guest(), { id, name });

const byBooking = new Map<string, Map<string, Guest>>();
const saved: J[] = [];
const rowsOf = (booking: string | null): Guest[] => (store.push("rows"), [...byBooking].filter(([b]) => booking === null || b === booking).flatMap(([, rows]) => [...rows.values()]));
const find = (id: string): Guest | undefined => (store.push("find"), [...byBooking.values()].flatMap((rows) => [...rows.values()]).find((g) => g.id === id));
const keep = (booking: string | null, g: Guest): string => {
  store.push("save");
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
  delete(): void {
    store.push("delete");
  }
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
const HANDLER = createSyncHandler(new MateuRegistry([Guests, Notes, Calls, BookingPage, Routes]), {});

class Tab {
  private readonly handler = HANDLER;
  /** Who sends the requests. */
  identity: J | undefined = undefined;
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

  /** The seal the page gave the list. */
  get seal(): string | undefined {
    return this.seed["_seal"];
  }

  /** The list's next requests carry `seal` (none when undefined), in the route and the state. */
  forge(seal: string | undefined): void {
    this.query = this.query.replace(/&_seal=[^&]*/, seal === undefined ? "" : `&_seal=${encodeURIComponent(seal)}`);
    if (seal === undefined) delete this.state["_seal"];
    else this.state["_seal"] = seal;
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
    return JSON.parse(JSON.stringify(await withRequest({ identity: this.identity }, () => this.handler.handle(rq)))) as J;
  }
}

beforeEach(() => {
  saved.length = 0;
  store.length = 0;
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

describe("a forged scope", () => {
  const cases = (FORGED["lists"] as string[]).flatMap((list) => (FORGED["cases"] as J[]).map((c) => [list, c["name"], c] as const));
  test.each(cases)("%s: %s", async (list, _name, c) => {
    const tab = new Tab(TYPES[list]!);
    await tab.open(FORGED["page"]);
    const other = new Tab(list === "notes" ? Guests : Notes);
    await other.open(FORGED["page"]);
    if (c["after"]) await tab.press(c["after"]);
    let seal = tab.seal;
    if (c["seal"] === "tampered") {
      const dot = seal!.indexOf(".");
      seal = seal!.slice(0, dot + 1) + (seal![dot + 1] === "A" ? "B" : "A") + seal!.slice(dot + 2);
    } else if (c["seal"] === "another list") seal = other.seal;
    else if (c["seal"] === "stripped") seal = undefined;
    tab.forge(seal);
    Object.assign(tab.state, structuredClone(c["state"] ?? {}));
    store.length = 0;
    saved.length = 0;
    if (c["refused"]) {
      await expect(tab.press(c["action"], c["row"] ?? null)).rejects.toThrow(/Forbidden/);
      expect(store).toEqual([]);
      return;
    }
    await tab.press(c["action"], c["row"] ?? null);
    if (c["rows"]) expect(tab.rows).toEqual(c["rows"]);
    if (c["saved"]) expect(saved).toEqual([c["saved"]]);
  });

  test("a list on its own page takes no scope from the request", async () => {
    const answer = JSON.parse(JSON.stringify(await withRequest({}, () => HANDLER.handle({
      route: "/conformance/lists-in-tabs/guests", consumedRoute: "/conformance/lists-in-tabs/guests", serverSideType: typeName(Guests),
      actionId: "search", componentState: { bookingId: "8" }, parameters: {},
    })))) as J;
    const names = (answer["fragments"] as J[]).flatMap((f) => f["data"]?.["crud"]?.["page"]?.["content"] ?? []).map((r: J) => r["name"]);
    expect(names).toHaveLength(3);
  });

  test("a list with no route is reached only through its page", async () => {
    await expect(withRequest({}, () => HANDLER.handle({
      route: "/_subresource/BookingPage/notes", consumedRoute: "/_subresource/BookingPage/notes", serverSideType: typeName(Notes),
      actionId: "search", componentState: { bookingId: "8" }, parameters: {},
    }))).rejects.toThrow(/Forbidden/);
    expect(store).toEqual([]);
  });

  test("a seal is the caller's own, expires, and is no upload ticket", async () => {
    const { Uploads } = await import("../src/core/uploads.js");
    const u = new Uploads([], { secret: "s" });
    const ana = { name: "ana", roles: [] as string[] };
    const seal = u.issueSeal("app.Notes", "BookingPage.notes", { bookingId: "7" }, ana, 1000);
    expect(u.openSeal(seal, ana, 1001)?.scope).toEqual({ bookingId: "7" });
    expect(u.openSeal(seal, { name: "luis", roles: [] }, 1001)).toBeUndefined();
    expect(u.openSeal(seal, ana, 1000 + 8 * 3600)).toBeUndefined();
    expect(new Uploads([], { secret: "other" }).openSeal(seal, ana, 1001)).toBeUndefined();
    expect(u.verify(seal, ana, 1001)).toBeUndefined();
    expect(u.openSeal(u.issue("", "file", 10, "", false, ana, 1000), ana, 1001)).toBeUndefined();
    for (const garbage of ["", "x", "a.b.c", "Zm9v.YmFy", 7]) expect(u.openSeal(garbage, ana)).toBeUndefined();
  });

  test("a seal follows the caller of the page", async () => {
    const tab = new Tab(Notes);
    tab.identity = { name: "ana", roles: [] };
    await tab.open(FORGED["page"]);
    await tab.press("search");
    expect(tab.rows).toEqual(["Ana", "Luis"]);
    store.length = 0;
    tab.identity = { name: "luis", roles: [] };
    await expect(tab.press("search")).rejects.toThrow(/Forbidden/);
    expect(store).toEqual([]);
  });
});
