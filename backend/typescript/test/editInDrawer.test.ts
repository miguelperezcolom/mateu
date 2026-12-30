// A CRUD edited in a drawer (`@editInDrawer`; Java's Crud.editInDrawer, Python's edit_in_drawer): New and a row open the
// form in a Drawer over the list, its Save closes it and the list searches again, a refused or failed save stays in it.
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, editInDrawer, Listing, readOnly, required, subresource, title, typeName, ui, UserFacingException, type CrudDisplay } from "../src/index.js";

type J = Record<string, any>;

class Room {
  id = "";
  @required() name = "";
  @readOnly() code = "seed";
}
const store = new Map<string, Room>();
let broken: Error | undefined;
const savedOnFloor: string[] = [];
beforeEach(() => {
  store.clear();
  for (const [id, name] of [["1", "Blue"], ["2", "Green"]]) store.set(id!, Object.assign(new Room(), { id, name }));
  broken = undefined;
});

class Rooms extends Crud(Room) {
  fetch() {
    return [...store.values()];
  }
  get(id: string) {
    return store.get(id);
  }
  save(room: Room) {
    if (broken) throw broken;
    room.id ||= String(store.size + 1);
    store.set(room.id, room);
  }
  delete(id: string) {
    store.delete(id);
  }
}

@ui("drawer/rooms")
@editInDrawer()
class DrawerRooms extends Rooms {}

@ui("drawer/next")
@editInDrawer()
class NextRooms extends Rooms {
  override display(): CrudDisplay {
    return { saveAndNext: "on" };
  }
}

@ui("drawer/locked")
@editInDrawer()
class LockedRooms extends Rooms {
  override canEdit() {
    return false;
  }
  override canCreate() {
    return false;
  }
}

/** Edits and cannot show one record: the drawer, without being asked (Java's CapabilityCrud). */
@ui("drawer/listing")
class EditableRooms extends Listing(Room) {
  search() {
    return [...store.values()];
  }
  edit(id: string) {
    return Object.assign(new Room(), store.get(id));
  }
  save(room: Room) {
    if (broken) throw broken;
    store.set(room.id, room);
    return room.id;
  }
  creationForm() {
    return new Room();
  }
  create(room: Room) {
    room.id = "9";
    store.set(room.id, room);
    return room.id;
  }
}

@title("Rooms of a floor")
@editInDrawer()
class FloorRooms extends Rooms {
  floorId = "";
  override save(room: Room) {
    savedOnFloor.push(this.floorId);
    super.save(room);
  }
}

@ui("drawer/floor")
class Floor {
  @readOnly() floorId = "7";
  @subresource(FloorRooms, { context: ["floorId"] }) rooms: FloorRooms | null = null;
}

const handler = createSyncHandler(new MateuRegistry([DrawerRooms, NextRooms, LockedRooms, EditableRooms, Floor, FloorRooms]), { logger: { warn: () => {}, error: () => {}, info: () => {} } });
const send = async (cls: Function, rq: J): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({ headers: {}, query: {} }, () => handler.handle({ serverSideType: typeName(cls), initiatorComponentId: "c1", ...rq })))) as J;

const drawerOf = (inc: J): J => inc.fragments.find((f: J) => f.component?.metadata?.type === "Drawer").component.metadata;
const formOf = (inc: J): J => drawerOf(inc).content;
const commandTypes = (inc: J) => (inc.commands as J[]).map((c) => c.type);
/** What the drawer's form sends: its own type and route, and its state. */
const submit = (cls: Function, form: J, actionId: string, typed: J = {}) => send(cls, { actionId, route: form.route, componentState: { ...form.initialData, ...typed } });

describe("@editInDrawer", () => {
  test("the list subscribes to the drawer's save and searches again", async () => {
    const list = await send(DrawerRooms, { route: "/drawer/rooms", consumedRoute: "_empty" });
    expect(list.fragments[0].component.triggers).toContainEqual({ type: "OnCustomEvent", eventName: "mateu-crud:saved-in-drawer", actionId: "search", source: "DOCUMENT" });
  });

  test("New opens an empty form over the list, and Save stores it and closes the drawer", async () => {
    const opened = await send(DrawerRooms, { route: "/drawer/rooms", actionId: "new" });
    expect(opened.fragments[0].action).toBe("Add");
    expect(drawerOf(opened).headerTitle).toBe("New");
    const form = formOf(opened);
    expect(form.id).toBe("crud-edit-drawer-form");
    expect(form.children[0].metadata.buttons.map((b: J) => b.actionId)).toEqual(["cancel-new", "create"]);
    const saved = await submit(DrawerRooms, form, "create", { name: "Red" });
    expect(saved.commands).toEqual([
      { targetComponentId: "c1", type: "MarkAsClean" },
      { targetComponentId: "c1", type: "CloseModal", data: { eventName: "mateu-crud:saved-in-drawer" } },
    ]);
    expect(saved.messages.map((m: J) => m.text)).toEqual(["Saved"]);
    expect(store.get("3")?.name).toBe("Red");
  });

  test("a row opens its record; Save changes that record, not a new one, even sent with the list's route", async () => {
    const opened = await send(DrawerRooms, { route: "/drawer/rooms", actionId: "view", parameters: { id: "2" } });
    expect(drawerOf(opened).headerTitle).toBe("Edit");
    const form = formOf(opened);
    expect(form.initialData.name).toBe("Green");
    await submit(DrawerRooms, { ...form, route: "/drawer/rooms" }, "save", { name: "Lime", code: "forged" });
    expect(store.size).toBe(2);
    expect(store.get("2")).toMatchObject({ name: "Lime", code: "seed" });
  });

  test("a drawer save that names no record stores nothing", async () => {
    await expect(send(DrawerRooms, { route: "/drawer/rooms", actionId: "save", componentState: { name: "X", _drawer: true } })).rejects.toThrow(UserFacingException);
    expect(store.size).toBe(2);
  });

  test("a refused save stays in the drawer, with why and the fields marked", async () => {
    const form = formOf(await send(DrawerRooms, { route: "/drawer/rooms", actionId: "view", parameters: { id: "1" } }));
    const refused = await submit(DrawerRooms, form, "save", { name: "" });
    expect(formOf(refused).children[0].metadata).toMatchObject({ type: "Notice", text: "Please fill: Name", theme: "danger" });
    expect(refused.fragments[1]).toMatchObject({ targetComponentId: "crud-edit-drawer-form", data: { errors: { name: ["Please fill: Name"] }, _valid: false } });
    expect(commandTypes(refused)).toEqual(["Announce"]);
    expect(store.get("1")?.name).toBe("Blue");
  });

  test("a save that fails shows a user's message as written, and nothing of any other error", async () => {
    const form = formOf(await send(DrawerRooms, { route: "/drawer/rooms", actionId: "view", parameters: { id: "1" } }));
    broken = new UserFacingException("That name is taken");
    const told = await submit(DrawerRooms, form, "save", { name: "Green" });
    expect(formOf(told).initialData.name).toBe("Green");
    expect(formOf(told).children[0].metadata.text).toBe("That name is taken");
    broken = new Error("INSERT INTO secrets");
    const hidden = await submit(DrawerRooms, form, "save", { name: "Green" });
    expect(formOf(hidden).children[0].metadata.text).toContain("An unexpected error occurred");
    expect(JSON.stringify(hidden)).not.toContain("secrets");
  });

  test("Cancel closes the drawer; the routed pages of the same crud still navigate", async () => {
    const form = formOf(await send(DrawerRooms, { route: "/drawer/rooms", actionId: "new" }));
    const cancelled = await submit(DrawerRooms, form, "cancel-new");
    expect(commandTypes(cancelled)).toEqual(["CloseModal", "MarkAsClean"]);
    const routed = await send(DrawerRooms, { route: "/drawer/rooms/1/edit", actionId: "save", componentState: { id: "1", name: "Navy" } });
    expect(routed.commands.find((c: J) => c.type === "NavigateTo").data).toBe("/drawer/rooms");
    expect(store.get("1")?.name).toBe("Navy");
  });

  test("delete removes the selected rows and searches again", async () => {
    const gone = await send(DrawerRooms, { route: "/drawer/rooms", actionId: "delete", componentState: { crud_selected_items: [{ id: "1" }] } });
    expect([...store.keys()]).toEqual(["2"]);
    expect(gone.fragments[0].data.crud.page.totalElements).toBe(1);
  });

  test("Save and next moves the drawer to the next row, and closes after the last", async () => {
    const form = formOf(await send(NextRooms, { route: "/drawer/next", actionId: "view", parameters: { id: "1" } }));
    expect(form.children[0].metadata.buttons.map((b: J) => b.label)).toEqual(["Cancel", "Save and next", "Save"]);
    const next = await submit(NextRooms, form, "save-and-next", { name: "Sky" });
    expect(formOf(next).initialData.id).toBe("2");
    expect(commandTypes(next)).toEqual(["MarkAsClean", "DispatchEvent"]);
    const last = await submit(NextRooms, formOf(next), "save-and-next");
    expect(commandTypes(last)).toEqual(["MarkAsClean", "CloseModal"]);
    expect(store.get("1")?.name).toBe("Sky");
  });

  test("what the crud does not allow is refused, and Save and next is not there unless asked", async () => {
    await expect(send(LockedRooms, { route: "/drawer/locked", actionId: "new" })).rejects.toThrow(/Forbidden/);
    await expect(send(LockedRooms, { route: "/drawer/locked", actionId: "save", componentState: { id: "1", name: "X", _drawer: true } })).rejects.toThrow(/Forbidden/);
    await expect(send(DrawerRooms, { route: "/drawer/rooms", actionId: "save-and-next", componentState: { id: "1", name: "X", _drawer: true } })).rejects.toThrow(/Forbidden/);
    const row = await send(LockedRooms, { route: "/drawer/locked", actionId: "view", parameters: { id: "1" } });
    expect(row.commands.find((c: J) => c.type === "NavigateTo").data).toBe("/drawer/locked/1");
    expect(store.get("1")?.name).toBe("Blue");
  });

  test("a listing that edits and has no view() does the same", async () => {
    const list = await send(EditableRooms, { route: "/drawer/listing", consumedRoute: "_empty" });
    expect(list.fragments[0].component.triggers.map((t: J) => t.eventName)).toContain("mateu-crud:saved-in-drawer");
    const form = formOf(await send(EditableRooms, { route: "/drawer/listing", actionId: "view", parameters: { id: "1" } }));
    const refused = await submit(EditableRooms, form, "save", { name: "" });
    expect(formOf(refused).children[0].metadata.text).toBe("Please fill: Name");
    const saved = await submit(EditableRooms, form, "save", { name: "Teal" });
    expect(commandTypes(saved)).toEqual(["MarkAsClean", "CloseModal"]);
    expect(store.get("1")?.name).toBe("Teal");
    const added = formOf(await send(EditableRooms, { route: "/drawer/listing", actionId: "new" }));
    await submit(EditableRooms, added, "create", { name: "New one" });
    expect(store.get("9")?.name).toBe("New one");
  });

  test("a crud inside a page: the drawer's form stays the island's, with its parent", async () => {
    const page = await send(Floor, { route: "/drawer/floor", consumedRoute: "_empty" });
    const island = JSON.stringify(page).match(/"route":"(_subresource[^"]*|[^"]*_embeddedMediator[^"]*)"/)![1]!;
    const find = (node: any): J | undefined =>
      !node || typeof node !== "object" ? undefined : node.type === "ServerSide" && node.serverSideType === typeName(FloorRooms) ? node : Object.values(node).map(find).find(Boolean);
    const host = find(page)!;
    const state = { ...host.initialData };
    const loaded = await send(FloorRooms, { route: island, consumedRoute: "_empty", componentState: state });
    const list = find(loaded)!;
    const opened = await send(FloorRooms, { route: list.route, actionId: "new", componentState: { ...state, ...list.initialData } });
    const form = formOf(opened);
    expect(form.route).toContain("_embeddedMediator");
    const saved = await submit(FloorRooms, form, "create", { name: "Attic" });
    expect(commandTypes(saved)).toEqual(["MarkAsClean", "CloseModal"]);
    expect(store.get("3")?.name).toBe("Attic");
    expect(savedOnFloor).toEqual(["7"]);
  });
});
