// A search that names no page size is not a search for every row (Java's SearchRequestBuilder
// passed `size = 0` through, which a store's default find reads as "every row"). This port was
// not affected: no size is the default page or — sent null or blank — the maximum, and 0, a
// negative size or one past the maximum is the maximum. The test pins it.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { Crud, Listing, ui } from "../src/index.js";

class Row {
  id = "";
}
const ROWS = Array.from({ length: 1000 }, (_, i) => Object.assign(new Row(), { id: "r" + i }));
let seen: { size: number } | undefined;

@ui("/unsized/listing")
class UnsizedListing extends Listing(Row) {
  search(request: { pageable: { size: number } }): Row[] {
    seen = request.pageable;
    return [...ROWS];
  }
}

@ui("/unsized/crud")
class UnsizedCrud extends Crud(Row) {
  fetch(): Row[] {
    return [...ROWS];
  }
  get(id: string): Row | undefined {
    return ROWS.find((r) => r.id === id);
  }
  save(): void {}
  delete(): void {}
}

const handler = createSyncHandler(new MateuRegistry([UnsizedListing, UnsizedCrud]), { logger: { warn() {}, error() {}, info() {} } as never });
const rows = async (serverSideType: string, route: string, componentState: Record<string, unknown>) => {
  seen = undefined;
  const inc = await handler.handle({ serverSideType, route, consumedRoute: route, actionId: "search", componentState });
  return (inc.fragments as { data: { crud: { page: { content: unknown[] } } } }[])[0]!.data.crud.page.content.length;
};

describe.each([
  ["UnsizedListing", "/unsized/listing"],
  ["UnsizedCrud", "/unsized/crud"],
])("%s", (type, route) => {
  test.each([{}, { size: null }, { size: "" }, { page: 0 }, { size: "abc" }, { size: 0 }, { size: -1 }, { size: 100000 }])("a search with %j is bounded", async (state) => {
    const count = await rows(type, route, state);
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(500);
    if (type === "UnsizedListing") expect(seen!.size).toBe(count);
  });

  test("an explicit size is kept", async () => {
    expect(await rows(type, route, { size: 50 })).toBe(50);
  });
});
