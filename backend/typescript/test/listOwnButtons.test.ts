// A list's own buttons (@listToolbarButton) run in the list itself: no component above it takes them in this port.
// Advertised to bubble, the press went past the list to nobody and nothing was sent.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { Crud, Listing, listToolbarButton, Message, text, ui } from "../src/index.js";

class Note {
  @text() id = "";
  @text() name = "";
}

const dropped: string[] = [];
const note = (id: string) => Object.assign(new Note(), { id });

@ui("/own-crud")
class OwnCrud extends Crud(Note) {
  fetch(): Note[] {
    return ["1", "2"].filter((id) => !dropped.includes(id)).map(note);
  }
  get(id: string) {
    return note(id);
  }
  save(): void {}
  delete(): void {}
  @listToolbarButton("Drop")
  drop({ selectedRows }: { selectedRows: Note[] }): void {
    dropped.push(...selectedRows.map((r) => r.id));
  }
  @listToolbarButton("Archive")
  archive({ selectedRows }: { selectedRows: Note[] }) {
    return new Message(`${selectedRows.length} archived`);
  }
}

@ui("/own-listing")
class OwnListing extends Listing(Note) {
  search() {
    return [];
  }
  view() {
    return new Note();
  }
  @listToolbarButton("Archive")
  archive({ selectedRows }: { selectedRows: Note[] }) {
    return new Message(`${selectedRows.length} archived`);
  }
}

const handler = createSyncHandler(new MateuRegistry([Note, OwnCrud, OwnListing] as never));

describe("a list's own buttons", () => {
  test.each(["/own-crud", "/own-listing"])("%s: the list claims the press", async (route) => {
    const answer = (await handler.handle({ route, consumedRoute: "" })) as any;
    const own = answer.fragments[0].component.actions.filter((a: any) => /archive$/.test(a.id));
    expect(own).toHaveLength(1);
    expect(own[0].rowsSelectedRequired).toBe(true);
    expect(own[0].bubble ?? false).toBe(false);
  });

  test.each([
    ["archive", ["1", "2"], ["1 archived"]],
    ["drop", ["2"], []],
  ])("%s: the list comes back as it is now, with what the method says", async (name, ids, says) => {
    const answer = (await handler.handle({ route: "/own-crud", consumedRoute: "", serverSideType: "OwnCrud", actionId: `action-on-row-${name}`, componentState: { crud_selected_items: [{ id: "1" }] } })) as any;
    expect(answer.fragments[0].data.crud.page.content.map((r: any) => r.id)).toEqual(ids);
    expect((answer.messages ?? []).map((m: any) => m.text)).toEqual(says);
  });
});
