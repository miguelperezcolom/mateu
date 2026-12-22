// An action answered with an ActionPanel (a record's "Actions…", 3.4) — the TypeScript half of Java's
// RowActionPanelSyncTest (and the .NET ActionPanelTests / Python test_action_panel.py): the panel is
// built only when asked for, opens as an overlay (`overlay: true`, an Add fragment) and, answered by
// a row action, its actions run as row actions of that same row.
import { describe, expect, test } from "vitest";
import { withRequest } from "../src/core/request.js";
import { overlayActionPanel } from "../src/core/sync.js";
import { action, ActionPanel, createSyncHandler, MateuRegistry, title, ui } from "../src/index.js";

type Json = Record<string, any>;

let built = 0;
const panel = () => {
  built++;
  return new ActionPanel({
    label: "Order O-1001",
    hideUnpopulatedToggle: true,
    categories: [{ title: "View", actions: [{ label: "Notes", actionId: "notes", count: 3 }, { label: "Payments", actionId: "payments", parameters: { kind: "card" } }] }],
  });
};

@ui("/order-actions")
@title("Order")
class OrderActions {
  code = "O-1001";

  @action()
  actions(): unknown {
    return panel();
  }
}

describe("an action answered with an ActionPanel", () => {
  test("opens it as an overlay, built only when asked for", async () => {
    const handler = createSyncHandler(new MateuRegistry([OrderActions]));
    built = 0;
    await withRequest({}, () => handler.handle({ route: "/order-actions", actionId: "" }));
    expect(built).toBe(0);
    const inc = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ route: "/order-actions", actionId: "actions", initiatorComponentId: "c1" })))) as Json;
    expect(built).toBe(1);
    const fragment = inc["fragments"][0];
    expect(fragment["action"]).toBe("Add");
    const meta = fragment["component"]["metadata"];
    expect(meta["type"]).toBe("ActionPanel");
    expect(meta["overlay"]).toBe(true);
    expect(meta["maxPerCategory"]).toBe(10);
    const notes = meta["categories"][0]["actions"][0];
    // not a row action: the items keep their own ids
    expect(notes["actionId"]).toBe("notes");
    expect(notes["populated"]).toBe(true);
  });

  test("answered by a row action, binds each of its actions to the row", () => {
    const row = { id: "O-1001" };
    const wire = overlayActionPanel(
      { type: "ClientSide", metadata: { type: "ActionPanel", categories: [{ title: "View", actions: [{ label: "Payments", actionId: "payments", parameters: { kind: "card" } }] }] } },
      "action-on-row-actionsFor",
      { _clickedRow: row },
    ) as Json;
    expect(wire["metadata"]["overlay"]).toBe(true);
    const payments = wire["metadata"]["categories"][0]["actions"][0];
    expect(payments["actionId"]).toBe("action-on-row-payments");
    expect(payments["parameters"]).toEqual({ kind: "card", _clickedRow: row });
  });
});
