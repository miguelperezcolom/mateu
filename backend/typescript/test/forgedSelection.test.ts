// The rows a crud's bulk action acts on are the STORED ones the selection names, not what the
// browser posted (Java's ForgedSelectionSyncTest / StoredSelection). The selection travels whole
// in `crud_selected_items`; the `enabledWhen` re-check over `selection` and the rows handed to the
// method read it as posted. Each selected row is read again with the crud's `get(id)`: a row it
// does not have is not selected, a row named twice counts once, more than 10 000 rows are refused,
// and a failure of `get` stops the action. A plain Listing has no `get`: it keeps the posted rows
// (the documented limit).
import { beforeEach, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { Crud, Listing, listToolbarButton, ui, type ActionRequest } from "../src/index.js";

class Invoice {
  id = "";
  customer = "";
  status = "";
  total = 0;
}

const stored = (): Invoice[] => [Object.assign(new Invoice(), { id: "i1", customer: "Acme", status: "DRAFT", total: 100 }), Object.assign(new Invoice(), { id: "i2", customer: "Globex", status: "PAID", total: 250 })];
let cancelled: Invoice[] | undefined;
let exported: Invoice[] | undefined;
let lookups = 0;
let failing: Error | undefined;

@ui("/forged-selection")
class Invoices extends Crud(Invoice) {
  fetch(): Invoice[] {
    return stored();
  }
  get(id: string): Invoice | undefined {
    lookups++;
    if (failing) throw failing;
    return stored().find((i) => i.id === id);
  }
  save(): void {}
  delete(): void {}

  @listToolbarButton("Cancel", { enabledWhen: "selection[0].status == 'DRAFT'", disabledReason: "Only drafts can be cancelled" })
  cancel(rq: ActionRequest): void {
    cancelled = rq.selectedRows as Invoice[];
  }

  @listToolbarButton("Export")
  export(rq: ActionRequest): void {
    exported = rq.selectedRows as Invoice[];
  }
}

@ui("/forged-listing")
class InvoiceListing extends Listing(Invoice) {
  search(): Invoice[] {
    return stored();
  }

  @listToolbarButton("Export")
  export(rq: ActionRequest): void {
    exported = rq.selectedRows as Invoice[];
  }
}

const handler = createSyncHandler(new MateuRegistry([Invoices, InvoiceListing]), { logger: { warn() {}, error() {}, info() {} } as never });
const run = async (actionId: string, selection: Record<string, unknown>[], type = "Invoices", route = "/forged-selection"): Promise<string> => {
  try {
    return JSON.stringify(await handler.handle({ serverSideType: type, route, consumedRoute: route, actionId, componentState: { crud_selected_items: selection } }));
  } catch (refused) {
    return `REFUSED ${(refused as Error).message}`;
  }
};

beforeEach(() => {
  cancelled = exported = undefined;
  lookups = 0;
  failing = undefined;
});

test("the rule is checked against the stored row, not the posted one", async () => {
  const answer = await run("action-on-row-cancel", [{ id: "i2", customer: "Globex", status: "DRAFT" }]);
  expect(cancelled).toBeUndefined();
  expect(answer).toContain("Only drafts can be cancelled");
});

test("a selection the rule holds for still runs", async () => {
  await run("action-on-row-cancel", [{ id: "i1", customer: "Acme", status: "DRAFT" }]);
  expect(cancelled?.map((i) => i.id)).toEqual(["i1"]);
});

test("the method receives the stored rows", async () => {
  await run("action-on-row-export", [{ id: "i2", customer: "Forged", status: "DRAFT", total: 999_999 }, { id: "i1" }]);
  expect(exported?.map((i) => [i.id, i.customer, i.total, i.status])).toEqual([
    ["i2", "Globex", 250, "PAID"],
    ["i1", "Acme", 100, "DRAFT"],
  ]);
});

test("a row the crud does not have is not selected, and a row named twice is selected once", async () => {
  await run("action-on-row-export", [{ id: "ghost", total: 1 }, { id: "i1" }, { id: "i2" }, { id: "i1", customer: "Again" }]);
  expect(exported?.map((i) => i.id)).toEqual(["i1", "i2"]);
});

test("a crud that fails stops the action instead of running it on the posted rows", async () => {
  failing = new Error("the database is down");
  await run("action-on-row-export", [{ id: "i2", total: 999_999 }]);
  expect(exported).toBeUndefined();
});

test("a selection past the limit is refused before the crud is asked", async () => {
  const answer = await run(
    "action-on-row-export",
    Array.from({ length: 10_001 }, (_, i) => ({ id: `x${i}` })),
  );
  expect(exported).toBeUndefined();
  expect(lookups).toBe(0);
  expect(answer).toContain("10000");
});

test("a plain listing has no store to ask: it keeps the posted rows", async () => {
  await run("action-on-row-export", [{ id: "i2", total: 5 }], "InvoiceListing", "/forged-listing");
  expect(exported?.map((i) => [i.id, i.total])).toEqual([["i2", 5]]);
});
