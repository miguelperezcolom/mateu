// Dense header + bulk bar (design/backoffice-components.md §4): a dense section's property cells,
// a grid's bulk bar (`@button({ forGrid })`) and the listing's `bulkBar()` flag.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { selectionOf } from "../src/core/actionEnablement.js";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { button, listOf, Message, readOnly, required, section, ui, type ActionRequest } from "../src/index.js";

class Line {
  sku = "";
  qty = 0;
}

@ui("/bulk-bar/order")
class Order {
  @section("Header", { dense: true, columns: 3 }) number = "A-1";
  customer = "Northwind";

  @section("Lines") @readOnly() @listOf(Line) lines: Line[] = [Object.assign(new Line(), { sku: "L1", qty: 1 })];
  @required() note = "";

  @button(undefined, { forGrid: "lines", selection: "one" })
  splitLine(rq: ActionRequest): Message {
    return Message.success("split " + (rq.selectedRows as Line[]).map((l) => l.sku).join(","));
  }

  @button()
  approve(): Message {
    return Message.success("approved");
  }
}

const handler = createSyncHandler(new MateuRegistry([Order]));
const run = (rq: Parameters<typeof handler.handle>[0]) => withRequest({ identity: null }, () => handler.handle(rq));

function walk(node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(node)) node.forEach((x) => walk(x, out));
  else if (node && typeof node === "object") {
    out.push(node as Record<string, unknown>);
    Object.values(node).forEach((x) => walk(x, out));
  }
  return out;
}

describe("dense header + bulk bar", () => {
  test("a dense section is a form layout of property cells in its declared columns, never aside", async () => {
    const all = walk(await run({ route: "/bulk-bar/order", consumedRoute: "/bulk-bar/order", actionId: "" }));
    const number = all.find((n) => n["fieldId"] === "number")!;
    expect(number["propertyCell"]).toBe(true);
    expect(number["readOnly"]).toBe(true);
    const layout = all.find((n) => n["type"] === "FormLayout" && n["maxColumns"] === 3)!;
    expect(layout["labelsAside"]).toBeUndefined();
    expect(all.find((n) => n["fieldId"] === "note")!["propertyCell"]).toBeUndefined();
  });

  test("a forGrid button is drawn in its grid's bulk bar, not with the page's, and is not validated", async () => {
    const res = await run({ route: "/bulk-bar/order", consumedRoute: "/bulk-bar/order", actionId: "" });
    const all = walk(res);
    const grid = all.find((n) => n["fieldId"] === "lines")!;
    expect((grid["bulkActions"] as { actionId: string }[]).map((b) => b.actionId)).toEqual(["splitLine"]);
    const page = all.find((n) => n["type"] === "Page")!;
    expect(((page["buttons"] as { actionId: string }[]) ?? []).map((b) => b.actionId)).toEqual(["approve"]);
    const actions = all.find((n) => n["type"] === "ServerSide")!["actions"] as { id: string; validationRequired?: boolean }[];
    expect(actions.find((a) => a.id === "splitLine")!.validationRequired).toBeFalsy();
    expect(actions.find((a) => a.id === "approve")!.validationRequired).toBe(true);
  });

  test("the bulk action runs on ITS grid's selection, without validating the form", async () => {
    const res = await run({
      route: "/bulk-bar/order",
      consumedRoute: "/bulk-bar/order",
      actionId: "splitLine",
      componentState: { other_selected_items: [{ sku: "X" }, { sku: "Y" }], lines_selected_items: [{ sku: "L1", qty: 1 }] },
    });
    expect(((res["messages"] as { text: string }[]) ?? []).map((m) => m.text)).toEqual(["split L1"]);
  });

  test("the server re-check reads the button's own grid", async () => {
    await expect(
      run({
        route: "/bulk-bar/order",
        consumedRoute: "/bulk-bar/order",
        actionId: "splitLine",
        componentState: { a_selected_items: [{ sku: "X" }], lines_selected_items: [{ sku: "L1" }, { sku: "L2" }] },
      }),
    ).rejects.toThrow("Select one row");
  });

  test("selectionOf follows the client corpus (the listing's own selection first)", () => {
    const corpus = JSON.parse(readFileSync(new URL("../../../conformance/client/action-enablement.json", import.meta.url), "utf8")) as {
      selectionOf: { name: string; state: Record<string, unknown>; listingId?: string; expectedCount: number }[];
    };
    for (const c of corpus.selectionOf) expect(selectionOf(c.state, c.listingId).length, c.name).toBe(c.expectedCount);
  });
});
