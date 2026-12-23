// The row actions of a list field work in the form of a crud's record as in any other page's, for whoever may edit it.
import { expect, test } from "vitest";
import { Crud, createSyncHandler, hiddenInEditor, inlineEditing, listOf, MateuRegistry, readOnly, ui } from "../src/index.js";

class LcLine {
  name = "";
}
class LcOrder {
  id = "";
  @inlineEditing() @listOf(LcLine) lines: LcLine[] = [];
  @inlineEditing() @readOnly() @listOf(LcLine) fixed: LcLine[] = [];
  @inlineEditing() @hiddenInEditor() @listOf(LcLine) unseen: LcLine[] = [];
}
const SAVED: unknown[] = [];

@ui("/lc-orders")
class LcOrders extends Crud(LcOrder) {
  override fetch() { return [this.get("1")]; }
  override get(id: string) { return Object.assign(new LcOrder(), { id, lines: [Object.assign(new LcLine(), { name: "a" })] }); }
  override save(one: LcOrder) { SAVED.push(one); }
  override delete() {}
}
@ui("/lc-kept")
class LcKept extends LcOrders {
  override canEdit() { return false; }
}

const ask = (actionId: string, route = "/lc-orders/1/edit", type = "LcOrders"): Promise<any> =>
  createSyncHandler(new MateuRegistry([LcOrders, LcKept])).handle({
    route, consumedRoute: `/${route.split("/")[1]}`, actionId, serverSideType: type, parameters: {},
    componentState: { id: "1", lines: [{ _rowNumber: 0, name: "a" }], fixed: [], unseen: [] },
  } as never);

test.each(["/lc-orders/1/edit", "/lc-orders/new"])("a row is added and nothing is stored: %s", async (route) => {
  const answer = await ask("lines_add", route);
  expect(answer.fragments[0].state.lines).toHaveLength(2);
  expect(SAVED).toEqual([]);
});

test.each([["fixed_add"], ["unseen_add"], ["other_add"], ["lines_add", "/lc-kept/1/edit", "LcKept"]])("only where the form lets the list be edited: %s %s", async (...how) => {
  await expect(ask(...(how as [string]))).rejects.toThrow(/no such action/);
});
