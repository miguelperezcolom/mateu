import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, mainFilter, ui } from "../src/index.js";

class Invoice {
  id = "";
  @mainFilter({ foldsToChip: true }) status = "";
  @mainFilter() customer = "";
}

@ui("/invoices")
class Invoices extends Crud(Invoice) {
  fetch(): Invoice[] {
    return [];
  }
  get(): undefined {
    return undefined;
  }
  save(): void {}
  delete(): void {}
}

describe("quick filters that fold to a chip", () => {
  test("foldsToChip travels only for the filter that declares it", async () => {
    const answer = await withRequest({ identity: null }, () =>
      createSyncHandler(new MateuRegistry([Invoices])).handle({ route: "/invoices", consumedRoute: "", actionId: "", componentState: {} }));
    const found: Record<string, any> = {};
    const walk = (node: any): void => {
      if (!node || typeof node !== "object") return;
      if (node.fieldId && node.mainFilter) found[node.fieldId] = node;
      Object.values(node).forEach(walk);
    };
    walk(answer);
    expect(found["status"].foldsToChip).toBe(true);
    expect(found["customer"].mainFilter).toBe(true);
    expect("foldsToChip" in found["customer"]).toBe(false);
  });
});
