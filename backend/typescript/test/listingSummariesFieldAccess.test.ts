// What a listing says ABOUT a column the caller may not read is that column's data too: the groups
// keyed by an @eyesOnly @groupBy column, the @summary band keyed by one or totalling one, the name
// of the hidden group column in the listing's metadata (Java's ListingSummariesFieldAccessSyncTest)
// — and a sort by a PATH into a restricted field (badge.code) does not reach the listing's search
// (Java's ListingQueryGuard).
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { aggregate, Crud, eyesOnly, groupBy, Listing, ListingData, summary, ui, type SearchRequest } from "../src/index.js";

class Graded {
  id = "";
  name = "";
  @eyesOnly({ roles: ["hr"] }) @groupBy() band = "";
}

@summary({ by: "band" })
class Banded {
  id = "";
  name = "";
  @eyesOnly({ roles: ["hr"] }) band = "";
  @aggregate("sum") bonus = 7;
}

@summary()
class Paid {
  id = "";
  name = "";
  @aggregate("sum") age = 0;
  @eyesOnly({ roles: ["hr"] }) @aggregate("sum") salary = 0;
}

class Badge {
  code = "";
}

class Holder {
  id = "";
  name = "";
  @eyesOnly({ roles: ["hr"] }) badge: Badge = new Badge();
}

const rows = <T extends object>(type: new () => T, ...values: Partial<T>[]): T[] => values.map((v) => Object.assign(new type(), v));
const GRADED = rows(Graded, { id: "1", name: "Ana", band: "BAND-SECRET-B" }, { id: "2", name: "Bea", band: "BAND-SECRET-A" });
const BANDED = rows(Banded, { id: "1", name: "Ana", band: "BAND-SECRET-B" }, { id: "2", name: "Bea", band: "BAND-SECRET-A" });
const PAID = rows(Paid, { id: "1", name: "Ana", age: 30, salary: 41111 }, { id: "2", name: "Bea", age: 40, salary: 52222 });

function crudOf<T extends { id: string }>(type: new () => T, all: T[]) {
  return class extends Crud(type) {
    fetch(): T[] {
      return [...all];
    }
    get(id: string): T | undefined {
      return all.find((e) => e.id === id);
    }
    save(): void {}
    delete(): void {}
  };
}

@ui("/sum/graded")
class GradedCrud extends crudOf(Graded, GRADED) {}
@ui("/sum/banded")
class BandedCrud extends crudOf(Banded, BANDED) {}
@ui("/sum/paid")
class PaidCrud extends crudOf(Paid, PAID) {}

@ui("/sum/graded-listing")
class GradedListing extends Listing(Graded) {
  search(): ListingData<Graded> {
    return new ListingData(GRADED, 2);
  }
}

let seen: string[] = [];
@ui("/sum/holders")
class Holders extends Listing(Holder) {
  search(request: SearchRequest): Holder[] {
    seen = request.pageable.sort.map((s) => s.field);
    return [];
  }
}

const handler = createSyncHandler(new MateuRegistry([GradedCrud, BandedCrud, PaidCrud, GradedListing, Holders]), { logger: { warn() {}, error() {}, info() {} } as never });
const HR: CallerIdentity = { name: "h", roles: ["hr"] };
const answer = async (type: string, route: string, identity: CallerIdentity | null, actionId = "search", componentState: Record<string, unknown> = {}) =>
  JSON.stringify(await withRequest({ identity }, () => handler.handle({ serverSideType: type, route, consumedRoute: route, actionId, componentState })));

test.each([
  ["GradedCrud", "/sum/graded"],
  ["BandedCrud", "/sum/banded"],
  ["GradedListing", "/sum/graded-listing"],
])("%s sends no group or band keyed by a restricted column, and does not name it", async (type, route) => {
  for (const action of ["search", ""]) {
    const json = await answer(type, route, null, action);
    expect(json).not.toContain("BAND-SECRET");
    expect(json).not.toContain('"band"');
  }
  expect(await answer(type, route, HR)).toContain("BAND-SECRET-A");
});

test("a crud is not sorted by a restricted group column", async () => {
  const ids = (json: string) => [...json.matchAll(/"id":"(\d)"/g)].map((m) => m[1]);
  expect(ids(await answer("GradedCrud", "/sum/graded", null))).toEqual(["1", "2"]);
  expect(ids(await answer("GradedCrud", "/sum/graded", HR))).toEqual(["2", "1"]);
});

test("a band totalling a restricted column is left out whole", async () => {
  const json = await answer("PaidCrud", "/sum/paid", null);
  expect(json).not.toContain("93333");
  expect(json).not.toContain('"summary"');
  expect(await answer("PaidCrud", "/sum/paid", HR)).toContain("93333");
});

test.each(["badge.code", "badge", "badge.code.x"])("a sort by %s does not reach the search of a caller who may not read badge", async (field) => {
  await answer("Holders", "/sum/holders", null, "search", { sort: [{ field, direction: "ascending" }, { field: "name", direction: "ascending" }] });
  expect(seen).toEqual(["name"]);
  await answer("Holders", "/sum/holders", HR, "search", { sort: [{ field, direction: "ascending" }] });
  expect(seen).toEqual([field]);
});
