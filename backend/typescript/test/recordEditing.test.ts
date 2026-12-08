// Wave 1 of design/backoffice-components.md, record editing across levels — the TypeScript twin of
// Java's RecordEditingSyncTest:
//  - A1 `@recordPage({ editInPlace: true })`: the record's page IS its edit form (Save / Reload,
//    the unsaved-changes guard on), no /edit hop; opt-in;
//  - A2 a dialog / drawer BOUND to the host's state (`bind`): `boundStatePath` on the wire,
//    resolved against the level whose action opened it, Cancel / Apply in its footer; an island
//    marked `@inline({ participatesInHostSave: true })` shows its editor without its own Save and is
//    saved, with the state it posted, by the host's Save;
//  - A5 `@tab(…, { load: "ON_OPEN" })`: the tab is `lazy` on the wire and its nested level is an
//    island loaded when shown, whose state joins the host's on Save.
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest, type RunActionRq } from "../src/core/request.js";
import {
  AutoEditableView,
  Crud,
  Dialog,
  Drawer,
  EmbeddedView,
  inline,
  Message,
  recordPage,
  required,
  RouteEntrySupplier,
  type RouteEntry,
  tab,
  title,
  toolbar,
  ui,
} from "../src/index.js";

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// ── A1: edit-in-place records ──────────────────────────────────────────────────────────────────

class Room {
  id = "";
  @required() name = "";
  beds = 0;
}

const ROOMS: Room[] = [];

function roomOf(id: string, name: string, beds: number): Room {
  return Object.assign(new Room(), { id, name, beds });
}

abstract class RoomStore extends Crud(Room) {
  fetch(): Room[] {
    return [...ROOMS];
  }
  get(id: string): Room | undefined {
    return ROOMS.find((r) => r.id === id);
  }
  save(entity: Room): void {
    const i = ROOMS.findIndex((r) => r.id === entity.id);
    if (i >= 0) ROOMS[i] = entity;
  }
  delete(id: string): void {
    ROOMS.splice(
      ROOMS.findIndex((r) => r.id === id),
      1,
    );
  }
}

@ui("/re-rooms")
@title("Rooms")
@recordPage({ editInPlace: true })
class Rooms extends RoomStore {}

@ui("/re-rooms-classic")
@title("Rooms")
class ClassicRooms extends RoomStore {}

// ── A2/A5: the hotel ───────────────────────────────────────────────────────────────────────────

class RoomRates {
  doubleRoom = 120;
  singleRoom = 90;
}

class Prices {
  season = "High";
  roomRates = new RoomRates();

  @toolbar()
  editRates(): InstanceType<typeof Dialog> {
    return new Dialog({ id: "edit-rates", headerTitle: "Edit rates", bind: "roomRates", content: new EmbeddedView(this.roomRates) });
  }

  @toolbar()
  editSeason(): InstanceType<typeof Drawer> {
    return new Drawer({ id: "edit-season", headerTitle: "Season", bind: "season" });
  }
}

class Allotment {
  released = 0;
}

class Offer {
  id = "o1";
  headline = "Early booking";
}

const SAVED_OFFERS: Offer[] = [];

@title("Offers")
class OffersView extends AutoEditableView<Offer> {
  load(): Offer {
    return new Offer();
  }
  persist(entity: Offer): void {
    SAVED_OFFERS.push(entity);
  }
}

@title("Hotel")
class Hotel {
  id: string | null = null;
  @tab("General", { key: "general" }) @required() name = "Hotel 42";
  @tab("Prices", { key: "prices" }) prices = new Prices();
  @tab("Allotment", { key: "allotment", load: "ON_OPEN" }) allotment = new Allotment();
  @tab("Offers", { key: "offers" }) @inline({ participatesInHostSave: true }) offers = new OffersView();

  @toolbar()
  save(): Message {
    return new Message(`Saved ${this.name} / double ${this.prices.roomRates.doubleRoom} / released ${this.allotment.released}`);
  }
}

class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [
      { route: "_re/hotel/:id", viewModel: typeName(Hotel) },
      { route: "_re/offers", viewModel: typeName(OffersView) },
    ];
  }
}

const handler = createSyncHandler(new MateuRegistry([Rooms, ClassicRooms, Hotel, OffersView, Routes]));

async function run(rq: RunActionRq): Promise<J> {
  return (await withRequest({}, () => handler.handle({ actionId: "", componentState: {}, parameters: {}, ...rq }))) as J;
}

function crud(consumed: string, route: string, actionId: string, state: J = {}): Promise<J> {
  const type = consumed.includes("classic") ? ClassicRooms : Rooms;
  return run({ route, consumedRoute: consumed, serverSideType: typeName(type), actionId, componentState: state, initiatorComponentId: "rooms" });
}

function hotel(actionId: string, state: J): Promise<J> {
  return run({ route: "/_re/hotel/42", consumedRoute: "/_re/hotel/42", serverSideType: typeName(Hotel), actionId, componentState: state, initiatorComponentId: "hotel" });
}

/** Every object in the tree satisfying `test`. */
function all(node: unknown, test: (n: J) => boolean, out: J[] = []): J[] {
  if (Array.isArray(node)) node.forEach((n) => all(n, test, out));
  else if (node && typeof node === "object") {
    if (test(node as J)) out.push(node as J);
    Object.values(node).forEach((v) => all(v, test, out));
  }
  return out;
}

const fields = (inc: unknown) => all(inc, (n) => n["type"] === "FormField" && typeof n["fieldId"] === "string");
const buttons = (inc: unknown) => all(inc, (n) => n["type"] === "Button" && "actionId" in n);
const serverSides = (inc: unknown) => all(inc, (n) => n["type"] === "ServerSide");
const texts = (inc: J) => ((inc["messages"] as J[]) ?? []).map((m) => String(m["text"]));

beforeEach(() => {
  ROOMS.length = 0;
  ROOMS.push(roomOf("r1", "Double", 2));
  SAVED_OFFERS.length = 0;
});

describe("A1: edit-in-place record pages", () => {
  test("an edit-in-place record page is its edit form", async () => {
    const inc = await crud("/re-rooms", "/re-rooms/r1", "");
    const name = fields(inc).filter((f) => f["fieldId"] === "name");
    expect(name).toHaveLength(1);
    expect(name[0]!["readOnly"]).toBeFalsy();
    const ids = buttons(inc).map((b) => b["actionId"]);
    expect(ids).toEqual(expect.arrayContaining(["save", "cancel-edit"]));
    expect(ids).not.toContain("edit");
    expect(buttons(inc).filter((b) => b["actionId"] === "cancel-edit").map((b) => b["label"])).toEqual(["Reload"]);
    expect(serverSides(inc).some((s) => s["confirmOnNavigationIfDirty"] === true)).toBe(true);
  });

  test("without the opt-in the record page stays read-only", async () => {
    const inc = await crud("/re-rooms-classic", "/re-rooms-classic/r1", "");
    expect(buttons(inc).map((b) => b["actionId"])).not.toContain("save");
    for (const f of fields(inc).filter((x) => x["fieldId"] === "name")) expect(f["readOnly"]).toBe(true);
  });

  test("saving an edit-in-place record persists it", async () => {
    await crud("/re-rooms", "/re-rooms/r1", "save", { id: "r1", name: "Double deluxe", beds: 2 });
    expect(ROOMS[0]!.name).toBe("Double deluxe");
  });
});

describe("A2: bound overlays", () => {
  test("a bound dialog edits the host's state under the level's path", async () => {
    const inc = await hotel("nested-form-action-prices-editRates", { id: "42" });
    const dialog = all(inc, (n) => n["type"] === "Dialog")[0]!;
    expect(dialog["boundStatePath"]).toBe("prices-roomRates");
    expect(dialog["bind"]).toBeUndefined();
    const footer = buttons(dialog["footer"]);
    expect(footer.map((b) => b["actionId"])).toEqual(["bound-cancel", "bound-apply"]);
    expect(footer.map((b) => b["label"])).toEqual(["Cancel", "Apply"]);
    expect(footer[1]!["buttonStyle"]).toBe("primary");
  });

  test("a bound drawer carries its path too", async () => {
    const inc = await hotel("nested-form-action-prices-editSeason", { id: "42" });
    expect(all(inc, (n) => n["type"] === "Drawer")[0]!["boundStatePath"]).toBe("prices-season");
  });

  test("the host's save reads what the bound dialog applied", async () => {
    const inc = await hotel("save", { id: "42", name: "Hotel 42", "prices-roomRates-doubleRoom": 135 });
    expect(texts(inc).some((t) => t.includes("double 135"))).toBe(true);
  });
});

describe("A2: islands in the host's save", () => {
  test("a participating island shows its editor without its own Save", async () => {
    const host = await run({ route: "/_re/hotel/42", consumedRoute: "_empty", serverSideType: typeName(Hotel) });
    const island = serverSides(host).find((s) => s["serverSideType"] === typeName(OffersView))!;
    expect(island["initialData"]["_hostSave"]).toBe("offers");
    expect(String(island["route"])).toContain("_hostSave=offers");
    const load = await run({
      route: String(island["route"]),
      consumedRoute: "/_re/offers",
      serverSideType: typeName(OffersView),
      componentState: { _hostSave: "offers", _embeddedMediator: true },
      initiatorComponentId: "offers",
    });
    const headline = fields(load).filter((f) => f["fieldId"] === "headline");
    expect(headline).toHaveLength(1);
    expect(headline[0]!["readOnly"]).toBeFalsy();
    const ids = buttons(load).map((b) => b["actionId"]);
    for (const id of ["save", "cancel-edit", "edit"]) expect(ids).not.toContain(id);
  });

  test("the host's save saves the participating island with the state it posted", async () => {
    const inc = await hotel("save", { id: "42", name: "Hotel 42", _islands: { offers: { id: "o1", headline: "Last minute", _hostSave: "offers" } } });
    expect(texts(inc).some((t) => t.startsWith("Saved"))).toBe(true);
    expect(SAVED_OFFERS.map((o) => o.headline)).toEqual(["Last minute"]);
  });

  test("the host's save is refused, before any island is saved, when the host refuses", async () => {
    await expect(hotel("save", { id: "42", name: "", _islands: { offers: { headline: "Last minute" } } })).rejects.toThrow();
    expect(SAVED_OFFERS).toEqual([]);
  });

  test("an island the host did not declare as taking part is refused", async () => {
    @title("Plain host")
    class PlainHost {
      @inline() offers = new OffersView();
      @toolbar()
      save(): Message {
        return new Message("Saved");
      }
    }
    const h = createSyncHandler(new MateuRegistry([PlainHost, OffersView, Routes]));
    await expect(
      withRequest({}, () =>
        h.handle({ route: "/x", serverSideType: typeName(PlainHost), actionId: "save", componentState: { _islands: { offers: { headline: "x" } } }, parameters: {} }),
      ),
    ).rejects.toThrow(/host's save/);
    expect(SAVED_OFFERS).toEqual([]);
  });
});

describe("A5: lazy tabs", () => {
  test("a lazy tab is lazy on the wire and its level is an island loaded when shown", async () => {
    const host = await run({ route: "/_re/hotel/42", consumedRoute: "_empty", serverSideType: typeName(Hotel) });
    const tabs = all(host, (n) => n["type"] === "Tab");
    expect(tabs.find((t) => t["routeKey"] === "allotment")!["lazy"]).toBe(true);
    expect(tabs.find((t) => t["routeKey"] === "prices")!["lazy"]).toBeUndefined();
    const ids = fields(host).map((f) => f["fieldId"]);
    expect(ids).not.toContain("allotment-released");
    expect(ids).toContain("prices-season");
    const island = serverSides(host).find((s) => s["serverSideType"] === typeName(Allotment))!;
    expect(String(island["route"])).toBe("/_level/Hotel/allotment?_embeddedMediator=1&_lazy=1&_level=1&_hostSave=allotment");
    expect(island["initialData"]).toMatchObject({ released: 0, _embeddedMediator: true, _level: true, _hostSave: "allotment" });
    expect(all(island, (n) => n["type"] === "App" && n["variant"] === "MEDIATOR")).toHaveLength(1);
  });

  test("a lazy level loads on its own without a page title", async () => {
    const host = await run({ route: "/_re/hotel/42", consumedRoute: "_empty", serverSideType: typeName(Hotel) });
    const route = String(serverSides(host).find((s) => s["serverSideType"] === typeName(Allotment))!["route"]);
    const load = await run({
      route,
      consumedRoute: route.slice(0, route.indexOf("?")),
      serverSideType: typeName(Allotment),
      componentState: { released: 7, _level: true, _hostSave: "allotment" },
      initiatorComponentId: "allotment",
    });
    expect(JSON.stringify(load)).not.toContain("Not found");
    expect(fields(load).map((f) => f["fieldId"])).toContain("released");
    const page = all(load, (n) => n["type"] === "Page")[0]!;
    expect(page["title"]).toBeUndefined();
    expect(((load["commands"] as J[]) ?? []).some((c) => c["type"] === "SetWindowTitle")).toBe(false);
    expect(load["fragments"][0]["state"]["released"]).toBe(7);
  });

  test("a level route naming a type the host does not hold there is not served as a level", async () => {
    const inc = await run({ route: "/_level/Hotel/allotment", serverSideType: typeName(OffersView), componentState: {} }).catch((e: Error) => ({ error: e.message }));
    expect(all(inc, (n) => n["type"] === "FormField" && n["fieldId"] === "released")).toHaveLength(0);
  });

  test("the host's save merges the lazy level's posted state", async () => {
    const inc = await hotel("save", {
      id: "42",
      name: "Hotel 42",
      allotment: { released: 0 },
      "allotment-released": 0,
      _islands: { allotment: { released: 12, _level: true } },
    });
    expect(texts(inc).some((t) => t.includes("released 12"))).toBe(true);
  });
});
