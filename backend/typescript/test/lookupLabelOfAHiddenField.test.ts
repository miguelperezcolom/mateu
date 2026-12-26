// The label of a @lookup field travels only with a field the caller may read (Java's
// LookupLabelOfAHiddenFieldSyncTest).
import { expect, test } from "vitest";
import { withRequest } from "../src/core/request.js";
import { createSyncHandler, eyesOnly, Listing, ListingData, lookup, MateuRegistry, text, ui } from "../src/index.js";

class Member {
  @text() name = "";
  @lookup() teamId = "";
  @lookup() @eyesOnly({ roles: ["boss"] }) bossId = "";
}

@ui("/hidden-lookup")
class Members extends Listing(Member) {
  search(): ListingData<Member> {
    return new ListingData([Object.assign(new Member(), { name: "Ana", teamId: "t-2", bossId: "b-1" })], 1, 1);
  }

  label(_field: string, id: unknown): string {
    return id === "t-2" ? "Billing" : "Secret Boss";
  }
}

test("a hidden lookup sends neither its id nor its label", async () => {
  const handler = createSyncHandler(new MateuRegistry([Members]));
  const rows = JSON.stringify(await withRequest({}, () => handler.handle({ route: "/hidden-lookup", actionId: "search" })));
  expect(rows).toContain("Billing");
  expect(rows).not.toContain("b-1");
  expect(rows).not.toContain("Secret Boss");
});

class Colleague {
  @text() name = "";
  @lookup() bossId = "";
}

class Reserved extends Colleague {
  @lookup() @eyesOnly({ roles: ["boss"] }) override bossId = "";
}

@ui("/hidden-in-a-subclass")
class Colleagues extends Listing(Colleague) {
  search(): ListingData<Colleague> {
    return new ListingData([Object.assign(new Colleague(), { bossId: "b-1" }), Object.assign(new Reserved(), { bossId: "b-2" })], 2, 2);
  }

  label(_field: string, id: unknown): string {
    return id === "b-1" ? "Known Boss" : "Secret Boss";
  }
}

test("a row whose own class hides the lookup sends no label either", async () => {
  const handler = createSyncHandler(new MateuRegistry([Colleagues]));
  const rows = JSON.stringify(await withRequest({}, () => handler.handle({ route: "/hidden-in-a-subclass", actionId: "search" })));
  expect(rows).toContain("Known Boss");
  expect(rows).not.toContain("b-2");
  expect(rows).not.toContain("Secret Boss");
});
