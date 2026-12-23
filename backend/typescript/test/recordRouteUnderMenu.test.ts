// A RECORD route an author registered under a menu entry's route (Java's
// RecordRouteUnderMenuEntrySyncTest): the «Runs» entry is `runs` (a listing page), and
// `ops/runs/:id` — a RouteEntrySupplier's, absolute, so it names the mount — is one run's page. The
// content load names the APP by type (Redwood does): the menu's prefix match must not answer the
// list for `runs/r-7`; the entry's own route still opens the list.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, eyesOnly, menuItem, RouteEntrySupplier, typeName, ui, type RouteEntry } from "../src/index.js";

@ui("/ops/runs")
class RunList {
  heading = "All the runs";
}

@ui("/ops/schedules")
class Schedules {
  heading = "Every schedule";
}

@ui("/ops/runs-archive")
class Archive {
  heading = "The archive";
}

@eyesOnly({ roles: ["ops-admin"] })
class SecretPage {
  id = "";
  heading = "The secret";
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
  @menuItem({ label: "Archive", view: Archive }) archive(): void {}
}

class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [
      { route: "ops/runs/:id", viewModel: typeName(RunPage) },
      { route: "ops/schedules/:id", viewModel: typeName(SecretPage) },
    ];
  }
}

const handler = createSyncHandler(new MateuRegistry([Ops, RunList, Schedules, Archive, SecretPage, RunPage, Routes]));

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

  test.each(["new", "edit", "r%2F7", "unknown"])("the id %s is still the record's", async (id) => {
    const wire = await content(`/runs/${id}`);
    expect(wire).toContain("The run");
    expect(wire).not.toContain("All the runs");
  });

  test("a longer path is not the record's", async () => {
    expect(await content("/runs/r-7/lines")).not.toContain('The run"');
  });

  test("an entry whose route starts the same keeps its page", async () => {
    expect(await content("/runs-archive")).toContain("The archive");
    expect(await content("/runs-archive/r-7")).not.toContain('The run"');
  });

  test("a record page the caller may not see stays closed", async () => {
    const wire = await content("/schedules/s-1").catch(() => "refused");
    expect(wire).not.toContain("The secret");
  });
});
