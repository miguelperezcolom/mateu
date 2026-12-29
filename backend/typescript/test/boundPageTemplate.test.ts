// A route can name both a template and the class that supplies its data and actions.
import { expect, test } from "vitest";
import { action } from "../src/index.js";
import { serve } from "./support/savedServer.js";

class Museum {
  city = "Copenhagen";

  @action()
  move() {
    this.city = "Aarhus";
    return this;
  }
}

test("a bound form keeps its template on load and after an action", async () => {
  const ask = serve([Museum], {
    "routes.yaml": "routes:\n  - {route: museum, layout: museum.yaml, viewModel: Museum}\n  - {route: plain, viewModel: Museum}\n",
    "museum.yaml": "type: Form\ntitle: Museum\ntemplate: {type: GeneralOverviewPage}\ncontent: [{type: Text, text: '${state.city}'}]",
  }, {}, "Museum");
  for (const [actionId, city] of [["", "Copenhagen"], ["move", "Aarhus"]] as const) {
    const reply = await ask("visitor", "/museum", actionId);
    const fragment = reply.fragments[0];
    expect(fragment.state.city).toBe(city);
    expect(fragment.component.children[0].metadata.template.type).toBe("GeneralOverviewPage");
  }
  const plain = await ask("visitor", "/plain", "");
  expect(plain.fragments[0].component.children[0].metadata.type).toBe("Page");
});
