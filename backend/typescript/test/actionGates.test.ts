// A method the wire names runs only for a caller who satisfies ITS gates (@eyesOnly /
// @disabledUnless), whichever id reaches it: a record page's toolbar button (action-on-view-*), a
// listing's bulk button (action-on-row-*), a field's own button (fieldaction-*), a wizard's
// completion. The button is not drawn for that caller; the request must be refused too (Java's
// ActionMethods.checkAccess on every invocation path).
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { Crud, disabledUnless, eyesOnly, fieldAction, listToolbarButton, Message, step, ui, viewToolbarButton, Wizard, wizardCompletionAction } from "../src/index.js";

const CALLS: string[] = [];

class Order {
  id = "";
  status = "open";
}
const STORE = new Map<string, Order>();

@ui("/gates/orders")
class Orders extends Crud(Order) {
  fetch(): Order[] {
    return [...STORE.values()];
  }
  get(id: string) {
    return STORE.get(id);
  }
  save(o: Order): void {
    STORE.set(o.id, o);
  }
  delete(id: string): void {
    STORE.delete(id);
  }
  @eyesOnly({ roles: ["manager"] })
  @viewToolbarButton("Approve")
  approve(o: Order) {
    CALLS.push(`approve:${o.id}:${o.status}`);
    return new Message("approved");
  }
  @disabledUnless({ roles: ["manager"] })
  @viewToolbarButton("Reject")
  reject(o: Order) {
    CALLS.push(`reject:${o.id}`);
    return new Message("rejected");
  }
  @disabledUnless({ roles: ["manager"] })
  @listToolbarButton("Purge")
  purge() {
    CALLS.push("purge");
    return new Message("purged");
  }
  @eyesOnly({ roles: ["manager"] })
  @listToolbarButton("Archive")
  archive() {
    CALLS.push("archive");
    return new Message("archived");
  }
}

@ui("/gates/form")
class Lookup {
  @fieldAction("reveal") @fieldAction("suggest") code = "x";
  @eyesOnly({ roles: ["manager"] })
  reveal() {
    CALLS.push("reveal");
    return new Message("revealed");
  }
  @disabledUnless({ roles: ["manager"] })
  suggest() {
    CALLS.push("suggest");
    return new Message("suggested");
  }
}

@ui("/gates/wizard")
class Signup extends Wizard {
  @step(1) name = "";
  @step(2) outcome = "";
  @eyesOnly({ roles: ["manager"] })
  @wizardCompletionAction("Finish")
  finish() {
    CALLS.push("finish");
    return new Message("done");
  }
}

const handler = createSyncHandler(new MateuRegistry([Orders, Lookup, Signup]), { logger: { warn() {}, error() {}, info() {} } as never });
const as = (identity: CallerIdentity | null, rq: Parameters<typeof handler.handle>[0]) => withRequest({ identity }, () => handler.handle(rq));
const MANAGER: CallerIdentity = { name: "m", roles: ["manager"] };

beforeEach(() => {
  CALLS.length = 0;
  STORE.clear();
  STORE.set("1", Object.assign(new Order(), { id: "1" }));
});

describe("a method's own gates hold on every path that runs it", () => {
  test.each([
    ["Orders", "/gates/orders/1", "action-on-view-approve"],
    ["Orders", "/gates/orders/1", "action-on-view-reject"],
    ["Orders", "/gates/orders", "action-on-row-purge"],
    ["Orders", "/gates/orders", "action-on-row-archive"],
    ["Lookup", "/gates/form", "fieldaction-code-reveal"],
    ["Lookup", "/gates/form", "fieldaction-code-suggest"],
    ["Signup", "/gates/wizard", "finish"],
  ])("%s %s %s is refused for a caller without the role, and runs for one with it", async (serverSideType, route, actionId) => {
    const state = serverSideType === "Signup" ? { __step: 1 } : {};
    await expect(as(null, { serverSideType, route, actionId, componentState: state })).rejects.toThrow(/denied/);
    expect(CALLS).toEqual([]);
    await as(MANAGER, { serverSideType, route, actionId, componentState: state });
    expect(CALLS).toHaveLength(1);
  });

  test("a record page's action gets the record as the page shows it, and persists nothing by itself", async () => {
    await as(MANAGER, { serverSideType: "Orders", route: "/gates/orders/1", actionId: "action-on-view-approve", componentState: { status: "typed" } });
    expect(CALLS).toEqual(["approve:1:typed"]);
    // the in-memory store handed out its own instance: the action's argument is a copy of it
    expect(STORE.get("1")!.status).toBe("open");
  });
});
