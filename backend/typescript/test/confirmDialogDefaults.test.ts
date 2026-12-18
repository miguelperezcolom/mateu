import { describe, expect, test } from "vitest";
import { ConfirmDialog } from "../src/index.js";
import { Mapper } from "../src/core/mapper/mapper.js";

// A ConfirmDialog with no confirmText gets a neutral "OK" (Java's ConfirmDialogMapper; it used to
// be "Save" there, and absent here — the Vaadin renderer then drew an empty button).
describe("ConfirmDialog defaults", () => {
  const metadataOf = (dialog: Parameters<Mapper["mapComponent"]>[0]) => (new Mapper().mapComponent(dialog) as { metadata: Record<string, unknown> }).metadata;

  test("no confirmText → OK, and the dialog opens", () => {
    const m = metadataOf(new ConfirmDialog({ header: "Delete order?" }));
    expect(m["confirmText"]).toBe("OK");
    expect(m["openedCondition"]).toBe("true");
  });

  test("a declared confirmText wins", () => {
    expect(metadataOf(new ConfirmDialog({ header: "Delete order?", confirmText: "Delete" }))["confirmText"]).toBe("Delete");
  });
});
