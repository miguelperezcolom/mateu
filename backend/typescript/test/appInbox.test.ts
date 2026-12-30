// The inbox and the global search of an app written in code (`_notifications-*`, `_globalsearch`; Java's
// NotificationsActionRunner / GlobalSearchActionRunner): a caller sees and changes only their own.
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { currentRequest, withRequest, type CallerIdentity } from "../src/core/request.js";
import { app, button, Drawer, eyesOnly, InMemoryInboxStore, Message, MessageAction, typeName, ui, type AppNotification, type GlobalSearchResult, type NotificationsSupplier } from "../src/index.js";

type J = Record<string, any>;

const boxes = new Map<string, AppNotification[]>();
const calls: unknown[][] = [];
const who = () => currentRequest().identity?.name ?? "";

@app("Desk")
@ui("")
class Desk implements NotificationsSupplier {
  notifications() {
    return boxes.get(who()) ?? [];
  }
  markNotificationsRead(ids: string[]) {
    calls.push(["read", who(), ids]);
    boxes.set(who(), this.notifications().map((n) => (ids.includes(n.id) ? { ...n, unread: false } : n)));
  }
  dismissNotifications(ids: string[]) {
    calls.push(["dismiss", who(), ids]);
  }
  onNotificationAction(id: string, actionId: string) {
    calls.push(["act", who(), id, actionId]);
    return new Message("Approved");
  }
  notificationDetail(id: string) {
    return new Drawer({ headerTitle: "About " + id });
  }
  globalSearch(text: string): GlobalSearchResult[] {
    return [{ label: `${who()}:${text}`, route: "/x", category: "Rooms" }];
  }
}

@ui("desk/notes")
class Notes {
  @button() go(): Message {
    return new Message("The report is ready", { persistence: "inbox", title: "Report", actions: [MessageAction.open("Open", "/r"), MessageAction.run("Again", "go")] });
  }
}

@app({ title: "Box only", inbox: true })
@ui("box")
class BoxOnly {}

@app("Closed")
@ui("closed")
@eyesOnly({ roles: ["boss"] })
class Closed {
  globalSearch() {
    calls.push(["searched"]);
    return [];
  }
}

const ann: CallerIdentity = { name: "ann" };
const bob: CallerIdentity = { name: "bob" };
let store = new InMemoryInboxStore();
let handler = createSyncHandler(new MateuRegistry([Desk, Notes, BoxOnly, Closed]), { inboxStore: store });
const send = async (cls: Function, identity: CallerIdentity | null, actionId: string, parameters: J = {}, route = ""): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({ identity, headers: {}, query: {} }, () => handler.handle({ serverSideType: typeName(cls), route, actionId, parameters, initiatorComponentId: "bell" })))) as J;
const listed = (inc: J): J[] => inc.fragments.find((f: J) => f.data?._notifications).data._notifications;
const list = async (identity: CallerIdentity | null, cls: Function = Desk) => listed(await send(cls, identity, "_notifications-list"));

beforeEach(() => {
  calls.length = 0;
  boxes.clear();
  boxes.set("ann", [{ id: "a1", title: "Ann's", actions: [MessageAction.run("Approve", "approve")], hasDetail: true }]);
  boxes.set("bob", [{ id: "b1", title: "Bob's", actions: [MessageAction.run("Approve", "approve")], hasDetail: true }]);
  store = new InMemoryInboxStore();
  handler = createSyncHandler(new MateuRegistry([Desk, Notes, BoxOnly, Closed]), { inboxStore: store });
});

describe("the inbox and the global search of a code app", () => {
  test("the list is the caller's, written as Java writes an entry", async () => {
    const answer = await send(Desk, ann, "_notifications-list");
    expect(answer.fragments[0]).toMatchObject({ targetComponentId: "bell", action: "Replace" });
    expect(listed(answer)).toEqual([{ id: "a1", title: "Ann's", text: null, route: null, unread: true, when: null, category: null, variant: null, resolved: false, actions: [{ label: "Approve", actionId: "approve" }], hasDetail: true }]);
  });

  test("read, dismiss, open and act reach the caller's own entries only", async () => {
    expect((await list(ann)).map((n) => n.id)).toEqual(["a1"]);
    const read = await send(Desk, ann, "_notifications-read", { ids: ["a1", "b1"] });
    expect(listed(read)[0]!.unread).toBe(false);
    await send(Desk, ann, "_notifications-dismiss", { ids: "b1" });
    const opened = await send(Desk, ann, "_notifications-open", { id: "b1" });
    expect(opened.fragments).toEqual([]);
    await expect(send(Desk, ann, "_notifications-act", { id: "b1", actionId: "approve" })).rejects.toThrow(/no entry offering/);
    await expect(send(Desk, ann, "_notifications-act", { id: "a1", actionId: "delete" })).rejects.toThrow(/no entry offering/);
    expect(calls.filter((c) => c[0] !== "act")).toEqual([["read", "ann", ["a1"]], ["dismiss", "ann", []]]);
    expect(calls.some((c) => c[0] === "act")).toBe(false);
    expect((await list(bob))[0]).toMatchObject({ id: "b1", unread: true });
  });

  test("act runs the offered action and answers its result with the list; open draws the detail", async () => {
    const acted = await send(Desk, ann, "_notifications-act", { id: "a1", actionId: "approve" });
    expect(acted.messages[0].text).toBe("Approved");
    expect(listed(acted)).toHaveLength(1);
    expect(calls).toEqual([["act", "ann", "a1", "approve"]]);
    const opened = await send(Desk, ann, "_notifications-open", { id: "a1" });
    expect(opened.fragments[0].component.metadata).toMatchObject({ type: "Drawer", headerTitle: "About a1" });
    expect((await send(Desk, ann, "_notifications-read", { ids: "all" })).fragments[0].data._notifications[0].unread).toBe(false);
  });

  test("an inbox message is kept for its caller, with only the actions that navigate", async () => {
    const sent = await send(Notes, ann, "go", {}, "desk/notes");
    const key = sent.messages[0].key;
    expect(key).toMatch(/^inbox-/);
    const kept = (await list(ann)).find((n) => n.id === key)!;
    expect(kept).toMatchObject({ title: "Report", text: "The report is ready", unread: true, actions: [{ label: "Open", route: "/r" }] });
    expect(kept.when).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d$/);
    expect((await list(bob)).map((n) => n.id)).toEqual(["b1"]);
    await send(Desk, bob, "_notifications-dismiss", { ids: [key] });
    await send(Desk, bob, "_notifications-read", { ids: [key] });
    expect(store.list("ann")[0]).toMatchObject({ id: key, unread: true });
    await expect(send(Desk, ann, "_notifications-act", { id: key, actionId: "go" })).rejects.toThrow(/no entry offering/);
    await send(Desk, ann, "_notifications-read", { ids: [key] });
    expect(store.list("ann")[0]!.unread).toBe(false);
    await send(Desk, ann, "_notifications-dismiss", { ids: [key] });
    expect(store.list("ann")).toEqual([]);
  });

  test("an anonymous caller's messages are not kept; an inbox app needs no supplier", async () => {
    await send(Notes, null, "go", {}, "desk/notes");
    expect(store.list("")).toEqual([]);
    await send(Notes, ann, "go", {}, "desk/notes");
    expect((await list(ann, BoxOnly)).map((n) => n.title)).toEqual(["Report"]);
    expect(await list(null, BoxOnly)).toEqual([]);
    const shell = await send(BoxOnly, ann, "", {}, "box");
    expect(JSON.stringify(shell)).toContain('"notificationsEnabled":true');
  });

  test("global search answers the app's hits for the caller", async () => {
    const found = await send(Desk, ann, "_globalsearch", { searchText: "blue" });
    expect(found.fragments[0].data._globalsearch).toEqual([{ label: "ann:blue", description: null, route: "/x", category: "Rooms" }]);
    const none = await send(BoxOnly, ann, "_globalsearch", { searchText: "x" });
    expect(none.messages[0].variant).toBe("error");
  });

  test("an app kept from the caller answers neither", async () => {
    await expect(send(Closed, ann, "_globalsearch", {})).rejects.toThrow();
    await expect(send(Closed, ann, "_notifications-list")).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  test("the store is bounded", () => {
    const small = new InMemoryInboxStore(2, 1);
    for (const id of ["1", "2", "3"]) small.add("ann", { id, title: id });
    expect(small.list("ann").map((n) => n.id)).toEqual(["3", "2"]);
    small.add("bob", { id: "x", title: "x" });
    expect(small.list("ann")).toEqual([]);
  });
});
