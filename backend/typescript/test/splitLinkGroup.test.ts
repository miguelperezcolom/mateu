// @splitCrud, @linkTo and @groupAction.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, eyesOnly, groupAction, groupBy, linkTo, Listing, Message, splitCrud, typeName, ui, type ActionRequest } from "../src/index.js";

type J = Record<string, any>;

class Item {
  id = "1";
  @groupBy() zone = "north";
  @linkTo("zones/${state.zone}", { title: "Zone" }) name = "a";
  link(field: string) {
    return field === "zone" ? { href: "items/1" } : undefined;
  }
}

@ui("items")
@splitCrud()
class Items extends Crud(Item) {
  fetch() {
    return [new Item()];
  }
  override get() {
    return new Item();
  }
  override save() {}
  override delete() {}
}

const closed: string[] = [];

@ui("groups")
class Groups extends Listing(Item) {
  search() {
    return [new Item(), Object.assign(new Item(), { zone: "south" })];
  }
  @groupAction("Close") close(rq: ActionRequest) {
    closed.push(String(rq.parameters["_groupValue"]));
    return new Message("Closed");
  }
  @groupAction("Purge") @eyesOnly({ roles: ["boss"] }) purge() {}
  groupActionVisible(method: string, group: string) {
    return !(method === "close" && group === "south");
  }
}

async function send(cls: Function, route: string, extra: J = {}): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([Items, Groups]));
  return withRequest({}, () => handler.handle({ serverSideType: typeName(cls), route, ...extra })) as Promise<J>;
}

describe("splitCrud, linkTo, groupAction", () => {
  test("splitCrud: a modeless drawer, no Cancel on create, links on the fields", async () => {
    const opened = JSON.stringify(await send(Items, "items", { actionId: "new" }));
    expect(opened).toContain('"modeless":true');
    expect(opened).not.toContain('"actionId":"cancel-new"');
    expect(opened).toContain('"link":{"href":"zones/${state.zone}","icon":"","title":"Zone","target":""}');
    expect(opened).toContain('"link":{"href":"items/1"}');
    expect(JSON.stringify(await send(Items, "items/1"))).not.toContain("Back to list");
  });

  test("group actions: offered, run with the group's value, hidden or refused", async () => {
    const page = JSON.stringify(await send(Groups, "groups"));
    expect(page).toContain('"groupActions":[{"type":"Button","label":"Close","actionId":"close"}]');
    expect(page).not.toContain("purge");
    const rows = JSON.stringify(await send(Groups, "groups", { actionId: "search" }));
    expect(rows).toContain('"value":"south","count":1,"hiddenActions":["close"]');
    await send(Groups, "groups", { actionId: "action-on-row-close", parameters: { _groupValue: "north" } });
    expect(closed).toEqual(["north"]);
    await expect(send(Groups, "groups", { actionId: "action-on-row-close", parameters: { _groupValue: "south" } })).rejects.toThrow(/not offered/);
    await expect(send(Groups, "groups", { actionId: "action-on-row-purge" })).rejects.toThrow();
    expect(closed).toEqual(["north"]);
  });
});
