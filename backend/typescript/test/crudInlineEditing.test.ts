// The rows of a crud are not edited in its list here: its columns carry no editor and the server saves no row, so the
// list must not say it takes `update-row`.
import { expect, test } from "vitest";
import { Crud, createSyncHandler, inlineEditing, MateuRegistry, ui } from "../src/index.js";

class IcStock {
  id = "";
  name = "";
}

@ui("/ic-stock") @inlineEditing()
class IcStocks extends Crud(IcStock) {
  override fetch() { return [this.get("1")]; }
  override get(id: string) { return Object.assign(new IcStock(), { id, name: "One" }); }
  override save() {}
  override delete() {}
}

test("a crud declared @inlineEditing() announces no row save and draws no editable column", async () => {
  const drawn = await createSyncHandler(new MateuRegistry([IcStocks])).handle({
    route: "/ic-stock", consumedRoute: "/ic-stock", actionId: "", serverSideType: "IcStocks", parameters: {}, componentState: {},
  } as never);
  const wire = JSON.stringify(drawn);
  expect(wire).toContain('"type":"GridColumn"');
  expect(wire).toContain('"id":"search"');
  expect(wire).not.toContain('"editable":true');
  expect(wire).not.toContain("update-row");
});
