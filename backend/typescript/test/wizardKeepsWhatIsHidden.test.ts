// The `wizard` cases of conformance/who-sees-what/places.json: a wizard keeps what its page put in it and its user is not
// shown or may not change, and no answer says it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { eyesOnly, Message, readOnlyUnless, step, type, ui, Wizard, wizardCompletionAction, wizardLayout } from "../src/index.js";
import { serve } from "./support/savedServer.js";

type J = Record<string, any>;
const TABLE = JSON.parse(readFileSync(join(__dirname, "../../../conformance/who-sees-what/places.json"), "utf8")).wizard as J;

class WizHeld { open = ""; own = "own-new"; fixed = "fixed-new"; }
class WizNamed { open = ""; @eyesOnly({ roles: ["boss"] }) own = "own-7"; toString() { return "Named n7"; } }
class WizCodedHeld { open = ""; @eyesOnly({ roles: ["boss"] }) own = "own-new"; @readOnlyUnless({ roles: ["boss"] }) fixed = "fixed-new"; }

const seven = <T extends object>(cls: new () => T): T => Object.assign(new cls(), TABLE["stored"].held);
const finished = (w: { mark: string; held: WizHeld }) => new Message(`finished ${w.mark}|${w.held.open}/${w.held.own}/${w.held.fixed}.`);

@ui("/w-files-steps")
class WizFiled extends Wizard {
  @step(1) name = "one";
  @step(1) mark = "mark-7";
  @step(1) @type(WizHeld) held = seven(WizHeld);
  @step(1) @type(WizNamed) named = new WizNamed();
  @step(2) more = "more";
  @step(3) thanks = "thanks";
  @wizardCompletionAction() finish() { return finished(this); }
}

@ui("/w-files-accumulative")
@wizardLayout("accumulative")
class WizFiledSoFar extends WizFiled {}

@ui("/w-code-steps")
class WizCoded extends Wizard {
  @step(1) name = "one";
  @step(1) @eyesOnly({ roles: ["boss"] }) mark = "mark-7";
  @step(1) @type(WizCodedHeld) held = seven(WizCodedHeld);
  @step(1) @type(WizNamed) named = new WizNamed();
  @step(2) more = "more";
  @step(3) thanks = "thanks";
  @wizardCompletionAction() finish() { return finished(this); }
}

@ui("/w-code-accumulative")
@wizardLayout("accumulative")
class WizCodedSoFar extends WizCoded {}

const PAGES: Record<string, Function> = { "files STEPS": WizFiled, "files ACCUMULATIVE": WizFiledSoFar, "code STEPS": WizCoded, "code ACCUMULATIVE": WizCodedSoFar };

function take(answer: unknown, state: J): void {
  if (!answer || typeof answer !== "object") return;
  for (const one of Object.values(answer)) take(one, state);
  for (const key of ["initialData", "state"]) {
    const said = (answer as J)[key];
    if (!said || typeof said !== "object" || !("__step" in said)) continue;
    for (const old of Object.keys(state)) delete state[old];
    Object.assign(state, structuredClone(said));
  }
}

function say(state: J, name: string, value: string): void {
  for (const at of ["held", "named"]) if (state[at] && typeof state[at] === "object") state[at][name] = value;
  state[`held-${name}`] = value;
  if (name === "own") state["mark"] = value;
}

describe.each(Object.keys(PAGES))("%s", (kind) => {
  describe.each(["staff", "boss"])("%s", (role) => {
    test.each((TABLE["cases"] as J[]).filter((c) => role === "staff" || !c["forged"]).map((c) => [c["case"], c] as const))("%s", async (_, one) => {
      const [where, layout] = kind.split(" ") as [string, string];
      const page = PAGES[kind]!;
      const ask = serve([WizFiled, WizFiledSoFar, WizCoded, WizCodedSoFar, WizHeld, WizNamed, WizCodedHeld], where === "files" ? TABLE["files"] : {}, { "{step}": page.name, "{held}": "WizHeld" }, page.name);
      const route = `/w-${where}-${layout.toLowerCase()}`;
      const state: J = {};
      let answer = await ask(role, route, "", {});
      take(answer, state);
      expect(state, JSON.stringify(answer)).toHaveProperty("__step");
      if (one["changes"]) say(state, "open", one["changes"]);
      for (const action of one["walk"] as string[]) {
        if (role === "staff") for (const hidden of TABLE["hidden"]) expect(JSON.stringify(answer), `before ${action}`).not.toContain(hidden);
        if (one["forged"]) for (const name of ["own", "fixed"]) say(state, name, "forged");
        answer = await ask(role, route, action, state);
        take(answer, state);
        if (layout === "ACCUMULATIVE" && action === "next") {
          expect(JSON.stringify(answer)).toContain("Named n7");
          if (role === "boss") expect(JSON.stringify(answer)).toContain("mark-7");
        }
      }
      expect((answer as J)["messages"].map((m: J) => m["text"])).toEqual([`finished ${one["finished"]}.`]);
    });
  });
});
