// A completed wizard shows its result and never does the work again; one of a single step still completes
// (Java's WizardCompletedOnceSyncTest).
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { Message, step, text, ui, UICommand, Wizard, wizardCompletionAction } from "../src/index.js";

let answer = "nothing";
let times = 0;

@ui("/once-report")
class Report extends Wizard {
  @step(1) @text() what = "";
  @step(2) @text() number = "";

  @wizardCompletionAction()
  finish(): unknown {
    times++;
    switch (answer) {
      case "nothing": return undefined;
      case "message": return Message.success("created");
      case "itself": return this;
      case "messages": return [Message.success("created"), Message.warning("no stock")];
      case "message and command": return [Message.success("created"), UICommand.dispatchEvent("orders-changed")];
      case "error": return Message.error("no");
      default: return [Message.success("half"), Message.error("no")];
    }
  }
}

@ui("/once-one-step")
class OneStep extends Wizard {
  @step(1) @text() what = "";

  @wizardCompletionAction()
  finish(): void {
    times++;
  }
}

const handler = createSyncHandler(new MateuRegistry([Report, OneStep] as never));
const run = async (cls: string, route: string, componentState: Record<string, unknown>) =>
  (await handler.handle({ route, consumedRoute: route, serverSideType: cls, actionId: "finish", componentState, initiatorComponentId: "x" })) as any;

beforeEach(() => {
  times = 0;
});

describe("a completed wizard", () => {
  test.each(["nothing", "message", "itself", "messages", "message and command"])("%s: shows its result and no Finish", async (kind) => {
    answer = kind;
    const done = await run("Report", "/once-report", { what: "Leak", __step: 1 });
    const page = JSON.stringify(done);
    expect(page).toContain('"fieldId":"number"');
    expect(page).not.toContain('"actionId":"finish"');
    // pressed again on a page that was left open
    await run("Report", "/once-report", done.fragments[0].state ?? done.fragments[0].component.initialData).catch(() => undefined);
    expect(times).toBe(1);
  });

  test.each(["error", "errors"])("%s: stays on the step", async (kind) => {
    answer = kind;
    expect(JSON.stringify(await run("Report", "/once-report", { what: "Leak", __step: 1 }))).not.toContain('"fieldId":"number"');
  });

  test("one of a single step runs", async () => {
    await run("OneStep", "/once-one-step", { what: "Leak", __step: 1 });
    expect(times).toBe(1);
  });

  test("what it said is shown", async () => {
    answer = "messages";
    expect((await run("Report", "/once-report", { what: "Leak", __step: 1 })).messages).toHaveLength(2);
  });
});
