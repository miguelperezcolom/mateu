// Wave 1 §1–§3 (3.0.23): @app({ density, densityToggle }) and a code shell's own density, cell icons
// and tone rules on listing columns and rows, parent-span grouping metadata and the summary band
// that follows a crud's search filter — mirrors Java's AppDensitySyncTest / CellRenderingSyncTest.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { aggregate, app, Crud, groupBy, iconFor, Listing, menuItem, money, summary, toneWhen, ui, type AppShell, type AppSupplier } from "../src/index.js";

@ui("/density-tests/compact")
@app("Compact", { density: "compact", densityToggle: true })
class DensityCompactApp {
  @menuItem("Overview") overview() {}
}

@ui("/density-tests/dense")
@app("Dense", { density: "dense" })
class DensityDenseApp {
  @menuItem("Overview") overview() {}
}

@ui("/density-tests/plain")
@app("Plain")
class DensityPlainApp {
  @menuItem("Overview") overview() {}
}

@ui("/density-tests/code")
@app("Code", { density: "compact" })
class DensityCodeShellApp implements AppSupplier {
  getApp(): AppShell {
    return { title: "Code", menu: [{ label: "Overview", route: "/overview" }], density: "default", densityToggle: true };
  }
}

@toneWhen("row.qty < 0", "danger")
@toneWhen("  ", "warning")
class Line {
  @groupBy({ display: "span" }) order = "";
  @iconFor("OPEN", "vaadin:clock", { tone: " ", label: "Open" }) state = "";
  @toneWhen("row.qty > 10", "success") @toneWhen("row.qty > 5", "") qty = 0;
}

@ui("/wave1-tests/lines")
class LinesListing extends Listing(Line) {
  search(): Line[] {
    return [];
  }
}

@summary({ by: "currency", position: "bottom" })
class Charge {
  id = "";
  currency = "";
  @money() @aggregate("sum") amount = 0;
  @aggregate("count") ref: string | null = null;
  static of(id: string, currency: string, amount: number, ref: string): Charge {
    return Object.assign(new Charge(), { id, currency, amount, ref });
  }
}

const CHARGES = [Charge.of("1", "EUR", 10, "a"), Charge.of("2", "usd", 5, "b"), Charge.of("3", "EUR", 2.5, "c")];

@ui("/wave1-tests/charges")
class ChargesCrud extends Crud(Charge) {
  fetch(): Charge[] {
    return CHARGES;
  }
  get(id: string): Charge | undefined {
    return CHARGES.find((c) => c.id === id);
  }
  save(): void {}
  delete(): void {}
}

type J = Record<string, any>;
const ALL = [DensityCompactApp, DensityDenseApp, DensityPlainApp, DensityCodeShellApp, LinesListing, ChargesCrud];

async function run(rq: J): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry(ALL));
  return JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle(rq)))) as J;
}

function find(node: unknown, type: string): J | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = find(n, type);
      if (f) return f;
    }
  } else if (node && typeof node === "object") {
    const o = node as J;
    if (o["metadata"]?.["type"] === type) return o["metadata"];
    for (const v of Object.values(o)) {
      const f = find(v, type);
      if (f) return f;
    }
  }
  return undefined;
}

describe("app density", () => {
  test("@app names it; an app that names none sends none", async () => {
    const compact = (await run({ serverSideType: typeName(DensityCompactApp) }))["fragments"][0]["component"]["metadata"];
    expect(compact["density"]).toBe("compact");
    expect(compact["densityToggle"]).toBe(true);
    const dense = (await run({ serverSideType: typeName(DensityDenseApp) }))["fragments"][0]["component"]["metadata"];
    expect(dense["density"]).toBe("dense");
    const plain = (await run({ serverSideType: typeName(DensityPlainApp) }))["fragments"][0]["component"]["metadata"];
    expect(plain["density"]).toBeUndefined();
    expect(plain["densityToggle"]).toBeUndefined();
  });

  test("a code shell's own density wins", async () => {
    const md = (await run({ serverSideType: typeName(DensityCodeShellApp) }))["fragments"][0]["component"]["metadata"];
    expect(md["density"]).toBeUndefined();
    expect(md["densityToggle"]).toBe(true);
  });
});

describe("listing cells, rows and span grouping", () => {
  test("icons and tone rules travel on the columns and the row; blanks are dropped", async () => {
    const crud = find(await run({ serverSideType: typeName(LinesListing) }), "Crud")!;
    const col = (id: string) => crud["columns"].find((c: J) => c["id"] === id)["metadata"];
    expect(col("state")["icons"]).toEqual({ OPEN: { icon: "vaadin:clock", label: "Open" } });
    expect(col("qty")["toneWhen"]).toEqual([{ expression: "row.qty > 10", tone: "success" }]);
    expect(col("order")["toneWhen"]).toBeUndefined();
    expect(crud["rowToneWhen"]).toEqual([{ expression: "row.qty < 0", tone: "danger" }]);
    expect(crud["groupDisplay"]).toBe("span");
    expect(crud["groupColumns"]).toEqual(["order"]);
    expect(crud["summaryPosition"]).toBeUndefined();
  });

  test("the summary band follows the search filter and its position travels", async () => {
    const all = await run({ route: "/wave1-tests/charges", serverSideType: typeName(ChargesCrud), actionId: "search", componentState: { searchText: "" } });
    const band = all["fragments"][0]["data"]["crud"]["summary"];
    expect(band.lines.map((l: J) => l.label)).toEqual(["EUR", "usd"]);
    expect(band.lines[0].values).toEqual([
      { label: "Amount", value: 12.5, dataType: "money" },
      { label: "Ref", value: 2, dataType: "integer" },
    ]);
    const filtered = await run({ route: "/wave1-tests/charges", serverSideType: typeName(ChargesCrud), actionId: "search", componentState: { searchText: "usd" } });
    const lines = filtered["fragments"][0]["data"]["crud"]["summary"].lines;
    expect(lines).toEqual([{ label: "usd", values: [{ label: "Amount", value: 5, dataType: "money" }, { label: "Ref", value: 1, dataType: "integer" }] }]);
    const listing = find(await run({ serverSideType: typeName(ChargesCrud) }), "Crud")!;
    expect(listing["summaryPosition"]).toBe("bottom");
  });
});

describe("a YAML listing", () => {
  test("reads icons, tone rules, span grouping and the band position like Java", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = mkdtempSync(join(tmpdir(), "mateu-wave1-yaml-"));
    writeFileSync(join(dir, "routes.yaml"), "routes:\n  - route: lines\n    layout: lines.yaml\n");
    writeFileSync(
      join(dir, "lines.yaml"),
      [
        "type: Listing",
        "id: lines",
        "rowsSource: {url: /api/lines}",
        "groupBy: orderRef",
        "groupDisplay: span",
        "groupColumns: [orderRef, customer]",
        "summaryPosition: bottom",
        "rowToneWhen:",
        "  - {expression: 'row.amount < 0', tone: danger}",
        "  - {expression: ' ', tone: warning}",
        "columns:",
        "  - type: GridColumn",
        "    id: mode",
        "    icons:",
        "      AIR: {icon: 'vaadin:airplane', label: Air}",
        "      SEA: {icon: 'vaadin:boat', tone: info, label: ' '}",
        "    toneWhen:",
        "      - {expression: 'row.amount > 1000', tone: success}",
        "  - {type: GridColumn, id: ref}",
      ].join("\n"),
    );
    const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: dir });
    const inc = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ route: "lines" })))) as J;
    const crud = find(inc, "Crud")!;
    expect(crud["groupDisplay"]).toBe("span");
    expect(crud["groupColumns"]).toEqual(["orderRef", "customer"]);
    expect(crud["summaryPosition"]).toBe("bottom");
    expect(crud["rowToneWhen"]).toEqual([{ expression: "row.amount < 0", tone: "danger" }]);
    const [mode, ref] = (crud["columns"] as J[]).map((c) => c["metadata"]);
    expect(mode["icons"]).toEqual({ AIR: { icon: "vaadin:airplane", label: "Air" }, SEA: { icon: "vaadin:boat", tone: "info" } });
    expect(mode["toneWhen"]).toEqual([{ expression: "row.amount > 1000", tone: "success" }]);
    expect(ref["icons"]).toBeUndefined();
    expect(ref["toneWhen"]).toBeUndefined();
  });
});
