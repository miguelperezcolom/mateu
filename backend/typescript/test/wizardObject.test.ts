// An object in a step of a wizard is the form of its fields, as in any other page: what its inputs read is in the
// answer's state under the names they have (`address-city`), and what is typed in them reaches the object.
import { expect, test } from "vitest";
import { createSyncHandler, MateuRegistry, Message, step, type, ui, Wizard, wizardCompletionAction } from "../src/index.js";

class WoAddress {
  street = "";
  city = "";
}

@ui("/wo-wizard")
class WoWizard extends Wizard {
  @step(1) @type(WoAddress) address = Object.assign(new WoAddress(), { street: "Sol", city: "Palma" });
  @step(2) note = "";
  @step(3) thanks = "";
  @wizardCompletionAction() finish() { return new Message("done"); }
}

const ask = (actionId: string, componentState: object): Promise<any> =>
  createSyncHandler(new MateuRegistry([WoWizard])).handle({
    route: "/wo-wizard", consumedRoute: "/wo-wizard", actionId, serverSideType: "WoWizard", parameters: {}, componentState,
  } as never);

test("its fields are drawn filled, and what is typed reaches it", async () => {
  const [fragment] = (await ask("", {})).fragments;
  const drawn = JSON.stringify(fragment.component);
  expect(drawn).toContain('"fieldId":"address-city"');
  expect(drawn).not.toContain('"fieldId":"address"');
  expect([fragment.state["address-city"], fragment.state.address.street]).toEqual(["Palma", "Sol"]);
  const typed = (await ask("next", { ...fragment.state, "address-city": "Inca" })).fragments[0].state;
  const back = (await ask("back", typed)).fragments[0].state;
  expect([back["address-city"], back["address-street"]]).toEqual(["Inca", "Sol"]);
});
