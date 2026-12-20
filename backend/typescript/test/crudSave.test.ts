// What a crud's save writes, and when it writes nothing.
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, integer, min, ui } from "../src/index.js";

class Part {
  id = "";
  name = "";
  @min(1) @integer() quantity = 5;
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
  STORE.set("p1", Object.assign(new Part(), { id: "p1", name: "Bolt" }));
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
