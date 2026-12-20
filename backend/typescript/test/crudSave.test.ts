// What a crud's save writes, and when it writes nothing.
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, integer, listOf, min, objectOf, required, ui } from "../src/index.js";

class Bin {
  aisle = "A";
}
class Lot {
  code = "";
}
class Part {
  id = "";
  @required() name = "";
  @min(1) @integer() quantity = 5;
  @objectOf(Bin) bin: Bin | null = new Bin();
  @listOf(Lot) lots: Lot[] = [];
}
const STORE = new Map<string, Part>();

abstract class PartsBase extends Crud(Part) {
  fetch(): Part[] {
    return [...STORE.values()];
  }
  get(id: string) {
    return STORE.get(id); // an in-memory store: the stored instance itself
  }
  save(p: Part): void {
    STORE.set(p.id, p);
  }
  delete(id: string): void {
    STORE.delete(id);
  }
}

@ui("/save/parts")
class Parts extends PartsBase {}

@ui("/save/parts-no-create")
class PartsNoCreate extends PartsBase {
  override canCreate(): boolean {
    return false;
  }
}

const handler = createSyncHandler(new MateuRegistry([Parts, PartsNoCreate]), { logger: { warn() {}, error() {}, info() {} } as never });
const save = (serverSideType: string, route: string, componentState: Record<string, unknown>) =>
  withRequest({ identity: null }, () => handler.handle({ serverSideType, route, actionId: "save", componentState }));

beforeEach(() => {
  STORE.clear();
  STORE.set("p1", Object.assign(new Part(), { id: "p1", name: "Bolt", lots: [Object.assign(new Lot(), { code: "L1" })] }));
});

describe("a save at a route naming a record that is not stored", () => {
  test.each([
    ["Parts", "/save/parts"],
    ["PartsNoCreate", "/save/parts-no-create"],
  ])("%s: refused with Java's text, nothing inserted", async (type, base) => {
    await expect(save(type, `${base}/ghost/edit`, { name: "Forged" })).rejects.toThrow("This record no longer exists. Reload the list to see the current records.");
    expect([...STORE.keys()]).toEqual(["p1"]);
  });

  test("a save at a stored record still saves", async () => {
    await save("Parts", "/save/parts/p1/edit", { name: "Nut" });
    expect(STORE.get("p1")!.name).toBe("Nut");
  });
});

// The save bound the request's state straight onto the record get() returned — for an in-memory
// store, the stored instance itself — and only then checked required fields and constraints.
describe("a refused save persists nothing", () => {
  const stored = () => {
    const p = STORE.get("p1")!;
    return { name: p.name, quantity: p.quantity, aisle: p.bin?.aisle, lots: p.lots.map((l) => l.code) };
  };
  const untouched = { name: "Bolt", quantity: 5, aisle: "A", lots: ["L1"] };

  test("refused by a constraint", async () => {
    const answer = await save("Parts", "/save/parts/p1/edit", { name: "Forged", quantity: 0, "bin-aisle": "Z", lots: [{ code: "FORGED" }] });
    expect((answer["messages"] as { text: string }[]).map((m) => m.text)).toEqual(["Quantity: Must be at least 1"]);
    expect(stored()).toEqual(untouched);
  });

  test("refused for a missing field", async () => {
    const answer = await save("Parts", "/save/parts/p1/edit", { name: "", quantity: 7 });
    expect((answer["messages"] as { text: string }[]).map((m) => m.text)).toEqual(["Please fill: Name"]);
    expect(stored()).toEqual(untouched);
  });

  test("an accepted save stores what was sent", async () => {
    await save("Parts", "/save/parts/p1/edit", { name: "Nut", quantity: 7, "bin-aisle": "Z", lots: [{ code: "L2" }] });
    expect(stored()).toEqual({ name: "Nut", quantity: 7, aisle: "Z", lots: ["L2"] });
  });
});
