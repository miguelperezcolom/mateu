// What the bank and transfers cases found, on the TypeScript server (Java is the reference).
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { humanize, humanizeConstant } from "../src/core/naming.js";
import { Mapper } from "../src/core/mapper/mapper.js";
import {
  Card, enumOf, Listing, ListingData, listOf, Message, step, title, toolbar, trigger, UICommand, action, ui, Wizard, wizardCompletionAction,
} from "../src/index.js";

const Vehicle = { SEDAN: "Sedan (3)", VAN: "Van (8)" };
enum Colour { Green = "green", Red = "red" }
const HOTELS = { "Hotel Marisol": "Hotel Marisol", MIRADOR: "Hotel Mirador" };
const SEEN: unknown[] = [];

@ui("/p7/form")
class Form {
  @enumOf(Vehicle) vehicle = "SEDAN";
  @enumOf(Vehicle) spare: string | null = null;
  @enumOf(Colour) colour: Colour = Colour.Green;
  @listOf(Vehicle) fleet = ["VAN"];
  @enumOf(HOTELS) hotel = "MIRADOR";
  empty = "";
  unknown = "";
  options(field: string): unknown[] | undefined {
    return field === "empty" ? [] : undefined;
  }
  @action() check() {
    SEEN.push([this.vehicle, this.spare, this.colour, this.fleet, this.hotel]);
    return this;
  }
}

@ui("/p7/price")
@trigger("OnValueChange", "price", { propertyName: "vehicle" })
class Price extends Wizard {
  @step(1) vehicle = "";
  @step(1) amount = "";
  @step(2) done = "";
  price() {
    this.amount = `for ${this.vehicle}`;
  }
  title() {
    return "Book " + "a transfer";
  }
  @wizardCompletionAction("Book") book() {
    return null;
  }
}

class Row {
  id = "";
}

@ui("/p7/list")
class Rows extends Listing(Row) {
  search() {
    return new ListingData([]);
  }
  @toolbar("Flight delayed") flightDelayed() {
    return new Message("noted");
  }
}

const handler = createSyncHandler(new MateuRegistry([Form, Price, Rows]), {
  translator: (text: string) => (text === "Sedan (3)" ? "Turismo (3)" : text),
} as never);

const run = (serverSideType: string, route: string, actionId: string, componentState: Record<string, unknown> = {}) =>
  handler.handle({ serverSideType, route, consumedRoute: route, actionId, componentState });
const walk = (node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] => {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (node && typeof node === "object") {
    out.push(node as Record<string, unknown>);
    Object.values(node).forEach((n) => walk(n, out));
  }
  return out;
};
const field = (answer: unknown, id: string) => walk(answer).find((n) => n["type"] === "FormField" && n["fieldId"] === id)!;
const stateOf = (answer: unknown) => (answer as { fragments: { state: Record<string, unknown> }[] }).fragments[0]!.state;

describe("an enum reads back what the code assigned", () => {
  test("by name where the code speaks names, by value where it is a TypeScript enum", async () => {
    await run("Form", "/p7/form", "check", { vehicle: "VAN", spare: "SEDAN", colour: "Red", fleet: ["SEDAN"], hotel: "Hotel Marisol" });
    expect(SEEN).toEqual([["VAN", "SEDAN", "red", ["SEDAN"], "Hotel Marisol"]]);
  });

  test("an option shows its text, translated, and words as they are written", async () => {
    const answer = await run("Form", "/p7/form", "");
    expect(field(answer, "vehicle")["options"]).toMatchObject([{ value: "SEDAN", label: "Turismo (3)" }, { value: "VAN", label: "Van (8)" }]);
    expect(field(answer, "colour")["options"]).toMatchObject([{ value: "Green", label: "Green" }, { value: "Red", label: "Red" }]);
    expect(field(answer, "hotel")["options"]).toMatchObject([{ label: "Hotel Marisol" }, { label: "Hotel Mirador" }]);
    expect(stateOf(answer)["vehicle"]).toBe("SEDAN");
  });

  test("options() answering nothing, or an empty list, leaves a plain field (as Java's)", async () => {
    const answer = await run("Form", "/p7/form", "");
    for (const id of ["unknown", "empty"]) {
      expect(field(answer, id)["stereotype"]).toBe("regular");
      expect(field(answer, id)["options"] ?? []).toEqual([]);
    }
  });
});

describe("what a wizard's class declares", () => {
  test("its trigger travels, and the method it names runs on the step", async () => {
    const opened = await run("Price", "/p7/price", "");
    expect(walk(opened).some((n) => n["type"] === "OnValueChange" && n["actionId"] === "price")).toBe(true);
    const answer = await run("Price", "/p7/price", "price", { __step: 1, vehicle: "van" });
    expect(stateOf(answer)["amount"]).toBe("for van");
  });
});

describe("a listing's @toolbar", () => {
  test("is drawn with the page and runs, as Java's", async () => {
    const opened = await run("Rows", "/p7/list", "");
    expect(walk(opened).some((n) => n["actionId"] === "flightDelayed" && n["label"] === "Flight delayed")).toBe(true);
    const answer = await run("Rows", "/p7/list", "flightDelayed");
    expect((answer.messages as { text: string }[])[0]!.text).toBe("noted");
  });
});

describe("addresses and labels", () => {
  test("a query is no part of the route", async () => {
    const answer = await handler.handle({ route: "/p7/form?x=1", actionId: "", componentState: {} });
    expect(field(answer, "vehicle")).toBeTruthy();
    expect(UICommand.navigateTo("/p7/form?x=1")).toBeTruthy();
  });

  test("an apostrophe does not split a word", () => {
    expect(humanizeConstant("Vehicle's driver")).toBe("Vehicle's driver");
    expect(humanize("vehicle's")).toBe("Vehicle's");
  });
});

test("a text written where a component goes is that Text", () => {
  const card = new Mapper().mapComponent(new Card({ title: "Lisbon", footer: "From 40 EUR" })) as unknown as { metadata: Record<string, { metadata: { text: string } }> };
  expect(card.metadata["title"]!.metadata.text).toBe("Lisbon");
  expect(card.metadata["footer"]!.metadata.text).toBe("From 40 EUR");
});
