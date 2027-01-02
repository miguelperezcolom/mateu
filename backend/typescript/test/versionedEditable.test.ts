// The @version of an Editable list's editor guards its save (Java's CapabilityListingSyncTest "twoPeopleEditing…"
// and "aVersionAhead…").
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Listing, typeName, ui, version } from "../src/index.js";

type J = Record<string, any>;

class Ticket {
  id = "";
  title = "";
  @version() version = 0;
}

const store = new Map<string, Ticket>();
const copy = (t: Ticket) => Object.assign(new Ticket(), t);

@ui("/editable-tickets")
class EditableTickets extends Listing(Ticket) {
  search() {
    return [...store.values()];
  }
  edit(id: string) {
    return copy(store.get(id)!);
  }
  save(edited: Ticket) {
    store.set(edited.id, Object.assign(copy(edited), { version: edited.version + 1 }));
    return edited.id;
  }
}

class Stuck {
  id = "";
  title = "";
  @version() version = 1;
}

@ui("/stuck-tickets")
class StuckTickets extends Listing(Stuck) {
  search() {
    return [];
  }
  edit() {
    return new Stuck();
  }
  save() {
    return "t1";
  }
}

const warnings: string[] = [];
const handler = createSyncHandler(new MateuRegistry([EditableTickets, StuckTickets]), { logger: { warn: (m: string) => warnings.push(m), error: () => {}, info: () => {} } });
const send = async (cls: Function, rq: J): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({ headers: {}, query: {} }, () => handler.handle({ serverSideType: typeName(cls), initiatorComponentId: "c1", ...rq })))) as J;
const press = (state: J, actionId = "save", parameters: J = {}, cls: Function = EditableTickets, route = "/editable-tickets") =>
  send(cls, { route, consumedRoute: route, actionId, componentState: state, parameters });

const stored = (v: number) => {
  store.clear();
  store.set("t1", Object.assign(new Ticket(), { id: "t1", title: "Leak", version: v }));
};
const now = () => [store.get("t1")!.title, store.get("t1")!.version];

describe("the @version of an Editable list's editor", () => {
  test("two people editing the same record do not overwrite each other", async () => {
    stored(1);
    await press({ id: "t1", title: "Leak in 204", version: 1 });
    expect(now()).toEqual(["Leak in 204", 2]);

    // the second one opened it before that save: told, and nothing is written
    const late = { id: "t1", title: "Broken tap", version: 1 };
    const told = JSON.stringify(await press(late));
    expect(told).toContain("changed while you were editing");
    expect(told).toContain("cancel-edit");
    expect(now()).toEqual(["Leak in 204", 2]);

    // Reload shows the stored record and closes the dialog
    const reloaded = JSON.stringify(await press(late, "cancel-edit", { _conflictDialog: true }));
    expect(reloaded).toContain("CloseModal");
    expect(reloaded).toContain("Leak in 204");

    // overwriting on purpose goes on from the stored version, not from the old one
    const over = JSON.stringify(await press(late, "save", { _conflictDialog: true, _forceOverwrite: true }));
    expect(over).toContain("CloseModal");
    expect(now()).toEqual(["Broken tap", 3]);
  });

  test("a version ahead of the stored one, or missing, is saved from the stored one", async () => {
    stored(4);
    await press({ id: "t1", title: "a", version: "999" });
    expect(now()).toEqual(["a", 5]);
    await press({ id: "t1", title: "b" });
    expect(now()).toEqual(["b", 6]);
  });

  test("the form opens with the version, and one the save leaves as it was is warned of once", async () => {
    stored(7);
    const form = JSON.stringify(await press({ id: "t1" }, "edit"));
    expect(form).toContain('"version":7');
    for (let i = 0; i < 2; i++) await press({ id: "t1", title: "x", version: 1 }, "save", {}, StuckTickets, "/stuck-tickets");
    expect(warnings.filter((w) => w.includes("@version"))).toHaveLength(1);
  });
});
