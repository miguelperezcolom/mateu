// What a listing with capabilities declares besides its rows works as on any other page: its own actions and
// toolbar, and the page of the record it opens (Java's ListingCapabilitiesPageSyncTest).
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import {
  action, button, ColumnAction, headerBadge, kpi, Listing, listOf, listToolbarButton, Message, onRowSelected,
  readOnly, shortcut, splitCrud, text, toolbar, ui, UICommand,
} from "../src/index.js";
import { Button, Text, VerticalLayout } from "../src/uidl/components.js";

class Mail {
  @text() id = "";
  @text() subject = "";
}

class Conversation {
  @text() id = "";
  @text() secret = "raw field";
  component() {
    return new VerticalLayout({ content: [new Text({ text: `Dear ${this.id}` }), new Button({ label: "Reply", actionId: "reply" })] });
  }
  toolbar() {
    return [new Button({ label: "Forward", actionId: "forward" })];
  }
  forward() {
    return new Message(`forwarded ${this.id}`);
  }
  @action()
  reply() {
    return new Message(`replied ${this.id}`);
  }
}

@splitCrud()
class MailBox extends Listing(Mail) {
  search() {
    return [Object.assign(new Mail(), { id: "m1", subject: "Hello" })];
  }
  view(id: string) {
    return Object.assign(new Conversation(), { id });
  }
}

const done: string[] = [];

@ui("/inbox")
class Inbox extends MailBox {
  @kpi("Unread")
  unread() {
    return 3;
  }
  @listToolbarButton("Archive")
  @shortcut("e")
  archive() {
    return new Message("1 archived");
  }
  @action()
  undoLast() {
    done.push("undone");
  }
  @action()
  again() {
    return UICommand.runAction("search");
  }
  @toolbar()
  @shortcut("c")
  compose() {
    return new Message("composing");
  }
  @button()
  lonely() {
    return new Message("never drawn");
  }
  helper() {
    done.push("helped");
  }
}

const states = new Map<string, string>();

class Task {
  @text() id = "";
  @text() name = "";
  tick = new ColumnAction("tick", "Tick");
}

class Order {
  @text() id = "";
  @headerBadge() state = "NEW";
  @readOnly() @onRowSelected("chosen") @listOf(Task) tasks: Task[] = [Object.assign(new Task(), { id: "t1", name: "Oil" })];
  toolbar() {
    return [new Button({ label: "Finish it", actionId: "finish" })];
  }
  finish() {
    states.set(this.id, "DONE");
    return [order(this.id), new Message("now done")];
  }
  tick(task: Task) {
    states.set(this.id, "DONE");
    return new Message(`ticked ${task.name}`);
  }
  @action()
  tickAndShow(task: Task) {
    states.set(this.id, "DONE");
    return [order(this.id), new Message(`ticked ${task.name}`)];
  }
  @action()
  tickInPlace() {
    states.set(this.id, "DONE");
    this.state = "DONE";
  }
  @action()
  chosen() {
    return new Message("chosen");
  }
}

const order = (id: string) => Object.assign(new Order(), { id, state: states.get(id) ?? "NEW" });

@ui("/orders")
class Orders extends Listing(Mail) {
  search() {
    return [Object.assign(new Mail(), { id: "o1", subject: "First" })];
  }
  view(id: string) {
    return order(id);
  }
}

@ui("/supplying")
class Supplying extends Listing(Mail) {
  search() {
    return [];
  }
  view() {
    return new Mail();
  }
  toolbar() {
    return [new Button({ label: "Sync", actionId: "sync" })];
  }
  sync() {
    return new Message("synced");
  }
}

const warnings: string[] = [];
const handler = createSyncHandler(new MateuRegistry([Inbox, Orders, Supplying] as never), {
  logger: { warn: (m: string) => void warnings.push(m), info: () => {}, error: () => {}, debug: () => {} },
} as never);

const send = async (cls: string, base: string, route: string, actionId: string, parameters: Record<string, unknown> = {}) =>
  (await handler.handle({ route, consumedRoute: base, serverSideType: cls, actionId, componentState: {}, parameters, initiatorComponentId: "x" })) as any;
const inbox = async (route: string, actionId: string, parameters?: Record<string, unknown>) => JSON.stringify(await send("Inbox", "/inbox", route, actionId, parameters));
const orders = async (route: string, actionId: string, parameters?: Record<string, unknown>) => JSON.stringify(await send("Orders", "/orders", route, actionId, parameters));
const ROW = { _clickedRow: { id: "t1", name: "Oil" } };

beforeEach(() => {
  states.clear();
  done.length = 0;
});

describe("a listing with capabilities", () => {
  test("a record made of components shows them with the buttons it supplies", async () => {
    const page = await inbox("/inbox/m1", "");
    expect(page).toContain("Dear m1");
    expect(page).not.toContain('"fieldId":"secret"');
    expect(page).toContain('"actionId":"action-on-view-forward"');
    expect(page).toContain('"id":"reply"');
  });

  test("its buttons run", async () => {
    expect(await inbox("/inbox/m1", "reply")).toContain("replied m1");
    expect(await inbox("/inbox/m1", "action-on-view-forward")).toContain("forwarded m1");
  });

  test("toolbar methods are buttons and both kinds of actions are claimed by the list", async () => {
    const answer = await send("Inbox", "/inbox", "/inbox", "");
    const page = JSON.stringify(answer);
    expect(page).toContain('"label":"Compose","actionId":"action-on-row-compose"');
    const actions = new Map<string, any>(answer.fragments[0].component.actions.map((a: any) => [a.id, a]));
    for (const id of ["undoLast", "again", "action-on-row-compose", "action-on-row-archive"]) expect(actions.get(id)?.bubble ?? false).toBe(false);
    expect(page).toContain('"shortcut":"c"');
    expect(page).toContain('"shortcut":"e"');
    expect(page).toContain('"kpis":[{');
    expect(await inbox("/inbox", "action-on-row-compose")).toContain("composing");
    expect(await inbox("/inbox", "view", { id: "m1" })).toContain('"type":"Drawer"');
  });

  test("an action of the listing runs and an unmarked method does not", async () => {
    expect(await inbox("/inbox", "undoLast")).toContain("mateu-crud:listing-changed");
    expect(done).toEqual(["undone"]);
    await expect(inbox("/inbox", "helper")).rejects.toThrow();
    expect(done).toEqual(["undone"]);
  });

  test("running the search from an action refreshes the list", async () => {
    expect(await inbox("/inbox", "again")).toContain("mateu-crud:listing-changed");
  });

  test("a supplied button naming a method of the listing runs it", async () => {
    expect(JSON.stringify(await send("Supplying", "/supplying", "/supplying", ""))).toContain('"actionId":"action-on-row-sync"');
    expect(JSON.stringify(await send("Supplying", "/supplying", "/supplying", "action-on-row-sync"))).toContain("synced");
  });

  test("the record a toolbar button answers is shown with its new values", async () => {
    const answer = await orders("/orders/o1", "action-on-view-finish");
    expect(answer).toContain("now done");
    expect(answer).toContain("DONE");
  });

  test("a row's button that only says something shows the record again", async () => {
    expect(await orders("/orders/o1", "")).toContain("action-on-row-*");
    const answer = await orders("/orders/o1", "action-on-row-tick", ROW);
    for (const s of ["ticked Oil", "Back to list", "DONE"]) expect(answer).toContain(s);
  });

  test.each(["tickAndShow", "tickInPlace"])("the record %s answers is shown on its page", async (method) => {
    const answer = await orders("/orders/o1", `action-on-row-${method}`, ROW);
    for (const s of ["Back to list", "action-on-view-finish", "DONE"]) expect(answer).toContain(s);
  });

  test("a row selected runs the record's method", async () => {
    expect(await orders("/orders/o1", "")).toContain('"id":"chosen"');
    expect(await orders("/orders/o1", "chosen")).toContain("chosen");
  });

  test("what a listing declares and is not drawn is said once", async () => {
    await inbox("/inbox", "");
    await inbox("/inbox", "");
    expect(warnings.filter((w) => w.includes("lonely"))).toHaveLength(1);
  });
});
