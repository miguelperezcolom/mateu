// An action's `modalTitle` (Java's @Action(modalTitle)) travels from @actionOptions and from a YAML
// definition's `actions:` entry; unset or blank, it is not sent.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { withActionOptions } from "../src/core/mapper/view.js";
import { createSyncHandler, MateuRegistry } from "../src/index.js";

describe("modal title", () => {
  const dto = (modalTitle: string) => withActionOptions({ id: "cancel" }, { actionOptions: { modalTitle } });

  test("the decorator sends it, trimmed", () => {
    expect(dto("  Cancel the booking?  ")["modalTitle"]).toBe("Cancel the booking?");
    expect(dto("   ")).not.toHaveProperty("modalTitle");
  });

  test("a YAML-declared action reads it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mateu-modal-"));
    writeFileSync(join(dir, "routes.yaml"), "type: Routes\nroutes:\n  - {route: people/new, layout: person.yaml}\n");
    writeFileSync(
      join(dir, "person.yaml"),
      "type: Form\ntitle: New person\ncontent:\n  - {type: Button, label: Save, actionId: save}\n"
        + "actions:\n  - id: save\n    modalTitle: ' Save it? '\n  - id: plain\n",
    );
    const answer = await createSyncHandler(new MateuRegistry([]), { specsDirectory: dir }).handle({ route: "/people/new", actionId: "" });
    const wire = JSON.stringify(answer);
    expect(wire).toContain('"modalTitle":"Save it?"');
    expect(wire.match(/modalTitle/g)).toHaveLength(1);
  });
});
