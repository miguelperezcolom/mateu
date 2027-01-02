// What the cases added in Java (ports 3): focus from the server, free values in a combobox, fixed rows of a
// list, bulk buttons that bring their row boxes, and a record page's banners and buttons.
import { describe, expect, test } from "vitest";
import {
  action, allowCustomValue, button, createSyncHandler, Listing, listOf, listToolbarButton, MateuRegistry, Message, notCreatable,
  notDeletable, PageBanner, stereotype, toolbar, ui, UICommand,
} from "../src/index.js";

type Json = Record<string, any>;

class Row {
  id = "";
  name = "";
}

@ui("c4-mail")
class Mail {
  @stereotype("combobox") @allowCustomValue() subject = "Hi";
  @stereotype("combobox") folder = "Inbox";
  @action() next() {
    return UICommand.focus("folder");
  }
}

class Guest {
  name = "";
}

@ui("c4-stay")
class Stay {
  @listOf(Guest) @notCreatable() @notDeletable() guests: Guest[] = [];
  @listOf(Guest) visitors: Guest[] = [];
}

class Record4 {
  id = "";
  guest = "";
  banners() {
    return [new PageBanner("WARNING", "Overdue", "Since May")];
  }
  @button() pay() {
    return new Message(`paid ${this.guest}`);
  }
  @toolbar() send() {
    return new Message(`sent ${this.guest}`);
  }
}

const record = (id: string) => Object.assign(new Record4(), { id, guest: "Ann" });

@ui("c4-stays")
class Stays extends Listing(Row) {
  search() {
    return [Object.assign(new Row(), { id: "1" })];
  }
  view(id: string) {
    return record(id);
  }
}

@ui("c4-edited")
class Edited extends Listing(Row) {
  search() {
    return [Object.assign(new Row(), { id: "1" })];
  }
  view(id: string) {
    return record(id);
  }
  edit(id: string) {
    return record(id);
  }
  save() {
    return "1";
  }
}

@ui("c4-plain")
class Plain extends Listing(Row) {
  search() {
    return [Object.assign(new Row(), { id: "1" })];
  }
  @listToolbarButton() archiveAll() {
    return new Message("archived");
  }
}

const wire = async (type: string, route: string, actionId = "", extra: Json = {}): Promise<string> => {
  const handler = createSyncHandler(new MateuRegistry([Mail, Stay, Stays, Edited, Plain]));
  return JSON.stringify(
    await handler.handle({
      route, consumedRoute: route.split("/")[1] ?? "", actionId, serverSideType: type, componentState: {}, ...extra,
    } as never),
  );
};

describe("ports 3", () => {
  test("a combobox that takes what is typed, and focus from the server", async () => {
    expect((await wire("Mail", "/c4-mail")).split('"allowCustomValue":true')).toHaveLength(2);
    expect(await wire("Mail", "/c4-mail", "next")).toContain('"type":"Focus","data":"folder"');
  });

  test("fixed rows are neither advertised nor served", async () => {
    const loaded = await wire("Stay", "/c4-stay");
    expect(loaded).toContain('"rowsNotCreatable":true');
    expect(loaded).toContain('"rowsNotDeletable":true');
    expect(loaded).toContain("visitors_add");
    for (const gone of ["guests_add", "guests_create", "guests_remove"]) expect(loaded).not.toContain(gone);
    const rows = { componentState: { guests: [{ name: "Ann", _rowNumber: 0 }], visitors: [] } };
    for (const action of ["guests_add", "guests_remove"]) {
      const answer = await wire("Stay", "/c4-stay", action, rows);
      expect(answer).toContain("The rows of this list are fixed.");
      expect(answer).not.toContain("_rowNumber");
    }
  });

  test("a record only opened shows and runs its banners and buttons", async () => {
    const page = await wire("Stays", "/c4-stays/1");
    expect(page).toContain("Overdue");
    expect(page).toContain('"actionId":"action-on-view-pay"');
    expect(page).toContain('"actionId":"action-on-view-send"');
    expect(await wire("Stays", "/c4-stays/1", "action-on-view-pay")).toContain("paid Ann");
  });

  test("the edit form shows the banners", async () => {
    expect(await wire("Edited", "/c4-edited/1/edit")).toContain("Overdue");
    expect(await wire("Edited", "/c4-edited/1")).not.toContain("action-on-view-pay");
  });

  test("a bulk button brings the boxes and reads as words", async () => {
    const page = await wire("Plain", "/c4-plain");
    expect(page).toContain('"rowsSelectionEnabled":true');
    expect(page).toContain('"label":"Archive all"');
    expect(page).toContain('"rowsSelectedRequired":true');
  });
});
