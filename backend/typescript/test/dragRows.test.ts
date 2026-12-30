// Rows dragged onto a drop zone (Java's @DragRows and DropZone).
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { action, button, Crud, dragRows, DropZone, Listing, Message, Text, typeName, ui, VerticalLayout, type ActionRequest } from "../src/index.js";

type J = Record<string, any>;

class Charge {
  id = "";
  concept = "";
}

@dragRows("charge")
@ui("charges")
class Charges extends Crud(Charge) {
  fetch() {
    return [];
  }
  get() {
    return undefined;
  }
  save() {}
  delete() {}
}

@dragRows("charge")
@ui("list")
class ChargeList extends Listing(Charge) {
  search() {
    return [];
  }
}

@ui("windows")
class Windows {
  zone() {
    return new DropZone({ accept: "charge", actionId: "moveTo", parameters: { window: 2 }, title: "Window 2", content: [new Text({ text: "empty" })] });
  }
  @button() show() {
    return new VerticalLayout({ content: [this.zone()] });
  }
  @action() moveTo(rq: ActionRequest) {
    return new Message(`${rq.parameters["window"]}:${(rq.parameters["_draggedIds"] as string[]).join(",")}`);
  }
}

async function send(cls: Function, route: string, extra: J = {}): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([Charges, ChargeList, Windows]));
  return handler.handle({ serverSideType: typeName(cls), route, ...extra }) as Promise<J>;
}

describe("drag rows", () => {
  test("a crud and a listing say their rows are draggable, with a selection", async () => {
    for (const [cls, route] of [[Charges, "charges"], [ChargeList, "list"]] as const) {
      const json = JSON.stringify(await send(cls, route));
      expect(json).toContain('"dragType":"charge"');
      expect(json).toContain('"rowsSelectionEnabled":true');
    }
  });

  test("a drop zone carries its content as children, and its drop runs the action", async () => {
    const shown = JSON.stringify(await send(Windows, "windows", { actionId: "show" }));
    expect(shown).toContain('"metadata":{"type":"DropZone","accept":"charge","actionId":"moveTo","parameters":{"window":2},"title":"Window 2"}');
    expect(shown).toContain('"text":"empty"');
    const dropped = await send(Windows, "windows", { actionId: "moveTo", parameters: { window: 2, _draggedIds: ["a", "b"], _dragType: "charge" } });
    expect(dropped.messages[0].text).toBe("2:a,b");
  });

  test("a drag type is needed", () => {
    expect(() => dragRows(" ")).toThrow(/drag type/);
  });
});
