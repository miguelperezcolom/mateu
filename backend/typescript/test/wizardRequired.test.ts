// A wizard step is left forward only with its required fields filled in. The browser checks them
// first (Next and the completion action are validationRequired); the server checks them again,
// because the browser is neither trusted nor the only client (Java's
// WizardActionDispatcher.requiredMissing → "Fill in the required fields: …"). Back, skip and a
// draft require nothing.
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { Message, readOnly, required, step, ui, Wizard, wizardCompletionAction } from "../src/index.js";

const CALLS: string[] = [];

@ui("/required/signup")
class Signup extends Wizard {
  @step(1) @required() name = "";
  @step(1) nickname = "";
  @step(1) @required() @readOnly() code = "";
  @step(2) @required() plan = "";
  @step(3) outcome = "";
  @wizardCompletionAction("Finish")
  finish() {
    CALLS.push(`finish ${this.name}/${this.plan}`);
    return new Message("done");
  }
}

@ui("/required/classic")
class Classic extends Wizard {
  @step(1) @required() name = "";
  override complete() {
    CALLS.push(`complete ${this.name}`);
    return new Message("done");
  }
}

const handler = createSyncHandler(new MateuRegistry([Signup, Classic]), { logger: { warn() {}, error() {}, info() {} } as never });
const run = (serverSideType: string, route: string, actionId: string, componentState: Record<string, unknown>) =>
  handler.handle({ serverSideType, route, consumedRoute: route, actionId, componentState });
const stepOf = (inc: Awaited<ReturnType<typeof run>>) => ((inc.fragments as { state?: Record<string, unknown> }[] | undefined)?.[0]?.state)?.__step;
const texts = (inc: Awaited<ReturnType<typeof run>>) => ((inc.messages ?? []) as { text: string }[]).map((m) => m.text);

beforeEach(() => {
  CALLS.length = 0;
});

describe("a wizard step's required fields are checked by the server", () => {
  test("Next with a required field empty stays on the step and names the field", async () => {
    const inc = await run("Signup", "/required/signup", "next", { __step: 1, name: "  " });
    expect(texts(inc)).toEqual(["Fill in the required fields: Name"]);
    expect(stepOf(inc)).not.toBe(2);
  });

  test("Next with them filled in moves on (a read-only required field asks for nothing)", async () => {
    const inc = await run("Signup", "/required/signup", "next", { __step: 1, name: "Ada" });
    expect(texts(inc)).toEqual([]);
    expect(stepOf(inc)).toBe(2);
  });

  test("the completion action does not run over an empty required field of its step", async () => {
    const inc = await run("Signup", "/required/signup", "finish", { __step: 2, name: "Ada", plan: "" });
    expect(texts(inc)).toEqual(["Fill in the required fields: Plan"]);
    expect(CALLS).toEqual([]);
    await run("Signup", "/required/signup", "finish", { __step: 2, name: "Ada", plan: "pro" });
    expect(CALLS).toEqual(["finish Ada/pro"]);
  });

  test("a classic wizard's last Next does not complete over an empty required field", async () => {
    const inc = await run("Classic", "/required/classic", "next", { __step: 1, name: "" });
    expect(texts(inc)).toEqual(["Fill in the required fields: Name"]);
    expect(CALLS).toEqual([]);
    await run("Classic", "/required/classic", "next", { __step: 1, name: "Ada" });
    expect(CALLS).toEqual(["complete Ada"]);
  });

  test("Back requires nothing", async () => {
    const inc = await run("Signup", "/required/signup", "back", { __step: 2, name: "Ada", plan: "" });
    expect(texts(inc)).toEqual([]);
    expect(stepOf(inc)).toBe(1);
  });
});
