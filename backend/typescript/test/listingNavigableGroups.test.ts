// A navigable listing keeps the groups of a hand-written search, as a plain one does.
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { groupBy, Listing, title, ui } from "../src/index.js";

class Guest {
  id = "";
  @groupBy() movement = "";
}

const guest = (id: string, movement: string) => Object.assign(new Guest(), { id, movement });

@ui("/today-guests")
@title("Today")
class Today extends Listing(Guest) {
  search(): Guest[] {
    return [guest("1", "Arrivals"), guest("2", "Arrivals"), guest("3", "Departures")];
  }
  view(): Guest {
    return guest("1", "Arrivals");
  }
}

test("a navigable listing counts its groups", async () => {
  const handler = createSyncHandler(new MateuRegistry([Today]));

  const increment = await handler.handle({ route: "/today-guests", actionId: "search", serverSideType: typeName(Today), componentState: {} });

  const fragments = increment["fragments"] as { data: { crud: { groups: { value: string; count: number }[] } } }[];
  const crud = fragments[0]!.data.crud;
  expect(crud.groups.map((g) => [g.value, g.count])).toEqual([["Arrivals", 2], ["Departures", 1]]);
});
