// A confirmation that an action answers with opens over the page, like a dialog: it does not take its place.
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { button, ConfirmDialog, typeName, ui } from "../src/index.js";

@ui("draft")
class Draft {
  @button("Discard")
  discard() {
    return new ConfirmDialog({ header: "Discard it?", confirmActionId: "discarded" });
  }
}

test("a returned confirmation is added on the page that asked for it", async () => {
  const handler = createSyncHandler(new MateuRegistry([Draft]));
  const answer = (await handler.handle({ route: "draft", serverSideType: typeName(Draft), actionId: "discard", initiatorComponentId: "c1" } as never)) as any;
  expect(answer.fragments).toHaveLength(1);
  expect(answer.fragments[0]).toMatchObject({ targetComponentId: "c1", action: "Add", component: { metadata: { type: "ConfirmDialog", openedCondition: "true" } } });
});
