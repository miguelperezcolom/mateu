// What building a tariff screen found missing outside Java: record page buttons, not-found pages, row
// buttons in a form's list and split listings.
import { describe, expect, test } from "vitest";
import {
  button, ColumnAction, createSyncHandler, Listing, listOf, MateuRegistry, Message, NotFound, RecordNotFound,
  splitCrud, toolbar, ui,
} from "../src/index.js";

type Json = Record<string, any>;

class Row {
  id = "";
  name = "";
}

class Detail {
  id = "";
  name = "";
  @button() save() {
    return new Message(`saved ${this.name}`);
  }
  @toolbar() approve() {
    return new Message(`approved ${this.id}`);
  }
  secret() {
    return new Message("never");
  }
}

const detail = (id: string) => Object.assign(new Detail(), { id, name: "Ann" });

@ui("c2-items")
class Items extends Listing(Row) {
  search() {
    return [Object.assign(new Row(), { id: "1", name: "Ann" })];
  }
  view(id: string) {
    if (id === "nope") return new NotFound({ title: "No such item" });
    if (id === "gone") throw new RecordNotFound(id);
    return detail(id);
  }
}

@ui("c2-split") @splitCrud()
class Split extends Listing(Row) {
  search() {
    return [Object.assign(new Row(), { id: "1" })];
  }
  view(id: string) {
    return detail(id);
  }
}

class Line {
  id = "";
  concept = "";
  move = new ColumnAction("move", "Move");
}

@ui("c2-account")
class Account {
  @listOf(Line) lines: Line[] = [Object.assign(new Line(), { id: "1", concept: "Bar" })];
  move(line: Line) {
    return new Message(`moved ${line.concept}`);
  }
  drop() {
    return new Message("dropped");
  }
}

const run = async (type: string, route: string, actionId = "", extra: Json = {}): Promise<Json> => {
  const handler = createSyncHandler(new MateuRegistry([Items, Split, Account]));
  return (await handler.handle({
    route, consumedRoute: route.split("/")[1] ?? "", actionId, serverSideType: type, componentState: {}, ...extra,
  } as never)) as Json;
};
const wire = async (...args: Parameters<typeof run>) => JSON.stringify(await run(...args));

describe("the record page of a Navigable listing", () => {
  test("draws and runs the detail's buttons", async () => {
    const page = await wire("Items", "/c2-items/7");
    expect(page).toContain('"actionId":"action-on-view-save"');
    expect(page).toContain('"actionId":"action-on-view-approve"');
    expect(await wire("Items", "/c2-items/7", "action-on-view-save", { componentState: { name: "forged" } })).toContain("saved Ann");
    expect(await wire("Items", "/c2-items/7", "action-on-view-approve")).toContain("approved 7");
  });

  test.each(["secret", "action-on-view-secret", "approve"])("runs only the declared actions, not %s", async (action) => {
    await expect(run("Items", "/c2-items/7", action)).rejects.toThrow(/no such action|Forbidden/);
  });

  test("a missing record answers the not-found page", async () => {
    expect(await wire("Items", "/c2-items/gone")).toContain('"type":"NotFound"');
    const component = await wire("Items", "/c2-items/nope");
    expect(component).toContain('"type":"NotFound"');
    expect(component).not.toContain("FormField");
  });

  test("with @splitCrud the record opens beside the list", async () => {
    const opened = await wire("Split", "/c2-split", "view", { parameters: { id: "1" } });
    expect(opened).toContain('"type":"Drawer"');
    expect(opened).toContain('"modeless":true');
  });
});

describe("row buttons in a form's list", () => {
  test("are drawn, advertised and run the form's method with the row", async () => {
    const loaded = await wire("Account", "/c2-account");
    expect(loaded).toContain('"dataType":"action"');
    expect(loaded).toContain('"methodNameInCrud":"move"');
    expect(loaded).toContain('"id":"action-on-row-*"');
    const clicked = { parameters: { _clickedRow: { id: "1", concept: "Bar", _rowNumber: 0 } } };
    expect(await wire("Account", "/c2-account", "action-on-row-move", clicked)).toContain("moved Bar");
    await expect(run("Account", "/c2-account", "action-on-row-drop", clicked)).rejects.toThrow(/no such action|Forbidden/);
  });
});
