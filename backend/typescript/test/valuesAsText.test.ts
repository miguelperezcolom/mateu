// What the caller may not read is not in a text either: the recap of a wizard, a grid a page fills by hand.
import { expect, test } from "vitest";
import { eyesOnly, Grid, step, ui, Wizard, wizardLayout } from "../src/index.js";
import { serve } from "./support/savedServer.js";

class TextHeld { open = "SAID"; @eyesOnly({ roles: ["boss"] }) own = "HUSH-in"; }

@ui("/text-wizard")
@wizardLayout("accumulative")
class TextWizard extends Wizard {
  @step(1) name = "NAME";
  @step(1) @eyesOnly({ roles: ["boss"] }) own = "HUSH-7";
  @step(2) two = "TWO";
}

@ui("/text-page")
class TextPage {
  grid = new Grid({ content: [], page: { content: [new TextHeld()] as never, totalElements: 1 } });
}

test.each([
  ["TextWizard", "/text-wizard", "next", { __step: 1, name: "NAME" }, ["NAME", "Previous answers"]],
  ["TextPage", "/text-page", "", {}, ["SAID"]],
] as const)("a text does not say what is hidden: %s", async (type, route, action, state, shown) => {
  const ask = serve([TextWizard, TextPage, TextHeld], {}, {}, type);
  const [staff, boss] = [JSON.stringify(await ask("staff", route, action, state)), JSON.stringify(await ask("boss", route, action, state))];
  expect(staff).not.toContain("HUSH");
  expect(boss).toContain("HUSH");
  for (const text of shown) expect(staff).toContain(text);
});
