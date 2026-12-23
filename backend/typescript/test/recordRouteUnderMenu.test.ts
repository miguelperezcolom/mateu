// A RECORD route an author registered under a menu entry's route (Java's
// RecordRouteUnderMenuEntrySyncTest): the «Runs» entry is `runs` (a listing page), and
// `ops/runs/:id` — a RouteEntrySupplier's, absolute, so it names the mount — is one run's page. The
// content load names the APP by type (Redwood does): the menu's prefix match must not answer the
// list for `runs/r-7`; the entry's own route still opens the list.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, menuItem, RouteEntrySupplier, typeName, ui, type RouteEntry } from "../src/index.js";

@ui("/ops/runs")
class RunList {
  heading = "All the runs";
}

@ui("/ops/schedules")
class Schedules {
  heading = "Every schedule";
}

class RunPage {
  id = "";
  heading = "The run";
}

@ui("/ops")
@app("Ops")
class Ops {
  @menuItem({ label: "Runs", view: RunList }) runs(): void {}
  @menuItem({ label: "Schedules", view: Schedules }) schedules(): void {}
}

class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [{ route: "ops/runs/:id", viewModel: typeName(RunPage) }];
  }
}

const handler = createSyncHandler(new MateuRegistry([Ops, RunList, Schedules, RunPage, Routes]));

const content = async (route: string): Promise<string> =>
  JSON.stringify(
    await withRequest({}, () =>
      handler.handle({ route: "/ops" + route, consumedRoute: "/ops", serverSideType: typeName(Ops), actionId: "", componentState: {}, parameters: {} } as never),
    ),
  );

describe("a record route under a menu entry (3.5)", () => {
  test("an authored record route under a menu entry opens the record", async () => {
    const wire = await content("/runs/r-7");
    expect(wire).toContain("The run");
    expect(wire).toContain("r-7");
    expect(wire).not.toContain("All the runs");
  });

  test("the menu entry itself still opens its page", async () => {
    const wire = await content("/runs");
    expect(wire).toContain("All the runs");
    expect(wire).not.toContain("The run");
  });

  test("a menu entry with no authored route under it is untouched", async () => {
    expect(await content("/schedules")).toContain("Every schedule");
  });
});
