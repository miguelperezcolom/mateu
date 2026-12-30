// A wizard saved half-way and resumed (Java's Draftable).
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { Message, required, step, typeName, ui, Wizard, type Draftable, type WizardDisplay } from "../src/index.js";

type J = Record<string, any>;
const saved: unknown[] = [];
let close: unknown;

@ui("onboarding")
class Onboarding extends Wizard implements Draftable {
  @step(1) @required() name = "";
  @step(2) @required() email = "";
  @step(3) notes = "";
  saveDraft() {
    saved.push([this.name, this.email]);
  }
  closeDraft() {
    return close;
  }
  resumeStep() {
    return saved.length ? 2 : undefined;
  }
}

@ui("locked")
class Locked extends Wizard implements Draftable {
  @step(1) name = "";
  @step(2) email = "";
  saveDraft() {
    saved.push("locked");
  }
  override display(): WizardDisplay {
    return { saveDraft: "disabled", saveAndClose: "off" };
  }
}

@ui("plain")
class Plain extends Wizard {
  @step(1) name = "";
}

async function send(cls: Function, route: string, extra: J = {}): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([Onboarding, Locked, Plain]));
  return handler.handle({ serverSideType: typeName(cls), route, ...extra }) as Promise<J>;
}
const text = (inc: J) => JSON.stringify(inc);

describe("wizard drafts", () => {
  test("Save and Save and close on a draftable wizard only; saving validates nothing", async () => {
    saved.length = 0;
    expect(text(await send(Plain, "plain"))).not.toContain("saveDraft");
    const first = text(await send(Onboarding, "onboarding"));
    expect(first).toContain('"label":"Save","actionId":"saveDraft"');
    expect(first).toContain('"label":"Save and close","actionId":"saveAndClose"');
    const answer = await send(Onboarding, "onboarding", { actionId: "saveDraft", componentState: { __step: 1 } });
    expect(answer.messages[0].text).toBe("Draft saved");
    expect(saved).toEqual([["", ""]]);
  });

  test("Save and close marks the page clean and goes where closeDraft says", async () => {
    for (const [given, route] of [[undefined, "/"], ["/people", "/people"]] as const) {
      close = given;
      const answer = await send(Onboarding, "onboarding", { actionId: "saveAndClose", componentState: { __step: 1, name: "Ann" } });
      expect(answer.commands.map((c: J) => c.type)).toEqual(["MarkAsClean", "NavigateTo"]);
      expect(answer.commands[1].data).toBe(route);
    }
    close = new Message("Kept for later");
    const kept = await send(Onboarding, "onboarding", { actionId: "saveAndClose", componentState: { __step: 1 } });
    expect(kept.messages.map((m: J) => m.text)).toEqual(["Kept for later"]);
  });

  test("opened afresh it resumes on the step left; with a position it stays there", async () => {
    saved.length = 0;
    expect(text(await send(Onboarding, "onboarding"))).toContain('"__step":1');
    saved.push("x");
    expect(text(await send(Onboarding, "onboarding"))).toContain('"__step":2');
    expect(text(await send(Onboarding, "onboarding", { componentState: { __step: 1 } }))).toContain('"__step":1');
  });

  test("a button switched off or disabled saves nothing", async () => {
    saved.length = 0;
    const shown = text(await send(Locked, "locked"));
    expect(shown).toContain('"actionId":"saveDraft","disabled":true');
    expect(shown).not.toContain('"label":"Save and close"');
    for (const actionId of ["saveDraft", "saveAndClose"]) await send(Locked, "locked", { actionId, componentState: { __step: 1 } });
    expect(saved).toEqual([]);
  });
});
