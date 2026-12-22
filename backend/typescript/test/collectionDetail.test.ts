// What the corpus cannot pin for CollectionDetail: the advertised actions (a set), the `viewable`
// flag the normaliser drops, the search filter and the listing's own `search` answer.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, CollectionDetail, menuItem, Text, title, toolbar, ui } from "../src/index.js";

type Node = [id: string, title: string, children: Node[]];

@ui("/tests/catalogue")
@title("Catalogue")
class Catalogue extends CollectionDetail<Node> {
  rows(): Node[] {
    return [["rooms", "Rooms", [["double", "Double room", []], ["royal", "Royal suite", []]]], ["spa", "Spa", [["massage", "Massage", []]]]];
  }
  override childrenOf(row: Node) {
    return row[2];
  }
  override selectable(row: Node) {
    return row[2].length === 0;
  }
  idOf(row: Node) {
    return row[0];
  }
  titleOf(row: Node) {
    return row[1];
  }
  detail(row: Node) {
    return new Text({ text: row[1] });
  }
  @toolbar({ selection: "one" })
  approve() {
    return "Approved";
  }
  @toolbar()
  refresh() {
    return "Refreshed";
  }
}

@ui("/tests/chain-office")
@app("Chain office")
class ChainOffice {
  @menuItem({ label: "Catalogue", view: Catalogue }) catalogue(): void {}
}

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function sync(rq: J): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([Catalogue]));
  return (await withRequest({}, () => handler.handle({ serverSideType: typeName(Catalogue), ...rq }))) as J;
}

describe("CollectionDetail", () => {
  test("opened from an app's menu it also carries its rows", async () => {
    const run = async (rq: J) =>
      JSON.parse(JSON.stringify(await withRequest({}, () => createSyncHandler(new MateuRegistry([Catalogue, ChainOffice])).handle(rq)))) as J;
    const [entry] = (await run({ serverSideType: typeName(ChainOffice) }))["fragments"][0]["component"]["metadata"]["menu"] as J[];
    for (const serverSideType of [entry!["serverSideType"], typeName(ChainOffice)]) {
      const inc = await run({ serverSideType, route: entry!["route"] });
      const rows = inc["fragments"][0]["data"]["collection"]["page"]["content"] as J[];
      expect(rows.map((r) => r["id"])).toEqual(["rooms", "spa"]);
    }
  });

  test("advertises its four built-in actions", async () => {
    const inc = await sync({});
    const ids = (inc["fragments"][0]["component"]["actions"] as J[]).map((a) => a["id"]);
    expect(new Set(ids)).toEqual(new Set(["search", "view", "selectCollectionItem", "filterCollection", "approve", "refresh"]));
  });

  test("an action that needs a selection needs an OPEN ITEM, on the wire and on the server", async () => {
    const json = JSON.stringify(await sync({}));
    expect(json).toContain('"enabledWhen":"!!state._selectedId"');
    expect(json).toContain('"disabledReason":"Select an item"');
    const refused = JSON.stringify(await sync({ actionId: "approve", componentState: {} }).catch((e: Error) => ({ message: e.message })));
    expect(refused).toContain("Select an item");
    const done = JSON.stringify(await sync({ actionId: "approve", componentState: { _selectedId: "royal" } }));
    expect(done).toContain("Approved");
  });

  test("a group node that is not selectable is not viewable; a leaf is", async () => {
    const inc = await sync({});
    const rows = inc["fragments"][0]["data"]["collection"]["page"]["content"] as J[];
    expect(rows[0]!["viewable"]).toBe(false);
    expect(rows[0]!["children"][0]["viewable"]).toBeUndefined();
    expect(rows[0]!["children"][0]["children"]).toEqual([]);
  });

  test("the search keeps the matches and their ancestors", async () => {
    const inc = await sync({ actionId: "filterCollection", componentState: { search: "royal" } });
    const rows = inc["fragments"][0]["data"]["collection"]["page"]["content"] as J[];
    expect(rows.map((r) => r["id"])).toEqual(["rooms"]);
    expect((rows[0]!["children"] as J[]).map((r) => r["id"])).toEqual(["royal"]);
  });

  test("the listing's search answers the rows as data only, keeping the selection", async () => {
    const inc = await sync({ actionId: "search", componentState: { _selectedId: "royal" } });
    const fragment = inc["fragments"][0];
    expect(fragment["component"]).toBeUndefined();
    expect(fragment["data"]["collection"]["page"]["totalElements"]).toBe(2);
  });

  test("selectCollectionItem selects by _item and keeps the selection in the state", async () => {
    const inc = await sync({ actionId: "selectCollectionItem", parameters: { _item: "massage" } });
    expect(inc["fragments"][0]["state"]["_selectedId"]).toBe("massage");
    expect(JSON.stringify(inc["fragments"][0]["component"])).toContain('"text":"Massage"');
  });
  test("a route load of ?item= selects it again; selecting keeps the other query parameters", async () => {
    const load = await sync({ route: "/tests/catalogue?item=royal" });
    expect(load["fragments"][0]["state"]["_selectedId"]).toBe("royal");
    const picked = await sync({ route: "/tests/catalogue?tab=a&item=double", actionId: "selectCollectionItem", parameters: { _item: "royal" } });
    expect(picked["commands"][0]).toEqual({ targetComponentId: "", type: "PushStateToHistory", data: "/tests/catalogue?tab=a&item=royal" });
  });
});
