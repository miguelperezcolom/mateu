// Hierarchical actions (design/backoffice-components.md §B): the declarative look of a button, the
// selection sugar compiled into enabledWhen, and the server re-check before an action runs.
import { describe, expect, test } from "vitest";
import { compileSelection } from "../src/core/actionEnablement.js";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, AppHeaderAction, button, menuItem, Message, toolbar, ui } from "../src/index.js";

@ui("/enablement/form")
class OrderForm {
  status = "OPEN";

  @toolbar({ label: "Close", section: "State", enabledWhen: "state.status == 'OPEN'", disabledReason: "Already ${state.status}", confirm: "Close it?" })
  close(): Message {
    return new Message("closed");
  }

  @button("Approve", { selection: "many" })
  approve(): Message {
    return new Message("approved");
  }

  @button("Preview", { enabledWhen: "data.ready" })
  preview(): Message {
    return new Message("previewed");
  }
}

@ui("/enablement/app")
@app("Header")
class HeaderApp {
  @menuItem("Home")
  home(): void {}

  appActions(): AppHeaderAction[] {
    return [
      AppHeaderAction.menu("More", undefined, [
        new AppHeaderAction("purge", "Purge", undefined, undefined, { section: "Danger", separatorBefore: true, enabledWhen: "appState.role === 'admin'", disabledReason: "Admins only" }),
      ]),
    ];
  }
  purge(): Message {
    return new Message("purged");
  }
}

const handler = createSyncHandler(new MateuRegistry([OrderForm, HeaderApp]));
const run = (rq: Parameters<typeof handler.handle>[0]) => withRequest({ identity: null }, () => handler.handle(rq));
const texts = async (rq: Parameters<typeof handler.handle>[0]): Promise<string[]> => {
  try {
    return (((await run(rq))["messages"] as { text: string }[]) ?? []).map((m) => m.text);
  } catch (e) {
    return ["refused: " + (e as Error).message];
  }
};

describe("hierarchical actions", () => {
  test("the selection sugar is ANDed before a declared expression", () => {
    expect(compileSelection("one", undefined, undefined)).toEqual({ enabledWhen: "selectionCount == 1", disabledReason: "Select one row", rowsSelectedRequired: false });
    expect(compileSelection("many", "state.x", undefined)).toEqual({ enabledWhen: "(selectionCount >= 1) && (state.x)", disabledReason: undefined, rowsSelectedRequired: true });
    expect(compileSelection(undefined, "state.x", "why")).toEqual({ enabledWhen: "state.x", disabledReason: "why", rowsSelectedRequired: false });
  });

  test("a declarative button carries its look on the wire", async () => {
    const wire = JSON.stringify(await run({ serverSideType: "OrderForm" }));
    expect(wire).toContain('"section":"State"');
    expect(wire).toContain('"confirm":"Close it?"');
    expect(wire).toContain('"enabledWhen":"selectionCount >= 1"');
    expect(wire).toContain('"disabledReason":"Select at least one row"');
  });

  test("the server refuses an action whose enabledWhen is false, with the interpolated reason", async () => {
    expect(await texts({ serverSideType: "OrderForm", actionId: "close", componentState: { status: "CLOSED" } })).toEqual(["refused: Already CLOSED"]);
    expect(await texts({ serverSideType: "OrderForm", actionId: "close", componentState: { status: "OPEN" } })).toEqual(["closed"]);
  });

  test("the selection sugar is re-checked; an expression over a client-only root is not", async () => {
    expect(await texts({ serverSideType: "OrderForm", actionId: "approve", componentState: {} })).toEqual(["refused: Select at least one row"]);
    expect(await texts({ serverSideType: "OrderForm", actionId: "approve", componentState: { crud_selected_items: [{ id: 1 }] } })).toEqual(["approved"]);
    expect(await texts({ serverSideType: "OrderForm", actionId: "preview", componentState: {} })).toEqual(["previewed"]);
  });

  test("an app header action carries its members and is re-checked over appState", async () => {
    const wire = JSON.stringify(await run({ serverSideType: "HeaderApp" }));
    expect(wire).toContain('"section":"Danger"');
    expect(wire).toContain('"separatorBefore":true');
    expect(await texts({ serverSideType: "HeaderApp", actionId: "purge", appState: { role: "user" } })).toEqual(["refused: Admins only"]);
    expect(await texts({ serverSideType: "HeaderApp", actionId: "purge", appState: { role: "admin" } })).toEqual(["purged"]);
  });
});
