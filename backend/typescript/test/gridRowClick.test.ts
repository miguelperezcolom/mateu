// A click on a row of a fluent Grid (a column with an actionId): the action is advertised and the method
// receives the whole row in its request's parameters.
import { expect, test } from "vitest";
import { createSyncHandler, Grid, GridColumn, MateuRegistry, Message, ui, action, type ActionRequest } from "../src/index.js";

@ui("/grid-rows")
class GridRows {
  component() {
    return new Grid({ id: "files", tree: true, expanded: true, content: [new GridColumn({ id: "name", label: "Name", actionId: "open" })], page: { content: [{ name: "a.ts" }], totalElements: 1 } });
  }

  @action() open(request: ActionRequest) {
    return new Message(`opened ${String(request.parameters?.["name"])}`);
  }
}

test("a row click runs the column's action with the row as parameters", async () => {
  const handler = createSyncHandler(new MateuRegistry([GridRows]));
  const drawn = JSON.stringify(await handler.handle({ route: "grid-rows", serverSideType: "GridRows" } as never));
  expect(drawn).toContain('"actionId":"open"');
  expect(drawn).toContain('"expanded":true');
  const answer = JSON.stringify(await handler.handle({ route: "grid-rows", serverSideType: "GridRows", actionId: "open", parameters: { name: "a.ts" } } as never));
  expect(answer).toContain("opened a.ts");
});
