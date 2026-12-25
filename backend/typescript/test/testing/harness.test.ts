// @mateu-io/server/testing: the public harness that drives a UI like a renderer, with no browser
// (Python's test_testing_harness.py, Java's MateuTestTest).
import { beforeEach, describe, expect, test } from "vitest";
import { addressOf, MateuTest, MateuTestError } from "../../src/testing/index.js";
import { HARNESS_CLASSES, HarnessStatus, reset, STORE } from "./harnessApp.js";

let mateu: MateuTest;

beforeEach(() => {
  reset();
  mateu = MateuTest.start(HARNESS_CLASSES);
});

test("the shell opens on its home", async () => {
  const screen = await mateu.open("/");
  expect(screen.menu).toEqual(["Products", "Greeting"]);
  expect(screen.listing().total).toBe(3);
});

test("a listing shows its first page", async () => {
  const listing = (await mateu.open("/harness-products")).listing();
  expect(listing.total).toBe(3);
  expect(listing.row(0).get("name")).toBe("Espresso machine");
});

test("a listing searches", async () => {
  const screen = await mateu.open("/harness-products");
  await screen.listing().search("grinder");
  expect(screen.listing().rows.map((r) => r.get("name"))).toEqual(["Coffee grinder"]);
});

test("a crud creates a record", async () => {
  const screen = await (await mateu.open("/harness-products")).button("New").press();
  await screen.field("id").set("P-009");
  await screen.field("Name").set("Tamper");
  await screen.field("price").set(19.5);
  await screen.field("status").set(HarnessStatus.Available);
  await screen.button("Save").press();
  expect(STORE.get("P-009")?.name).toBe("Tamper");
});

test("a row opens its record", async () => {
  const screen = await mateu.open("/harness-products");
  await screen.listing().row("Milk frother").open();
  expect(screen.field("name").value).toBe("Milk frother");
  expect(screen.route).toBe("/harness-products/P-003");
  await screen.button("Edit").press();
  expect(screen.route).toBe("/harness-products/P-003/edit");
});

test("selected rows are deleted", async () => {
  const screen = await mateu.open("/harness-products");
  screen.listing().row("Coffee grinder").select();
  await screen.button("Delete").press();
  expect(STORE.has("P-002")).toBe(false);
});

describe("a pushed route is composed like the browser", () => {
  test.each([
    // a crud's record view pushes its route relative to the ux that shows it
    ["/P-005", "/products", "/products/P-005"],
    ["/P-003/edit", "/products", "/products/P-003/edit"],
    ["", "/products", "/products"],
    // already under it, or nothing to compose with: as pushed
    ["/products/new", "/products", "/products/new"],
    ["/P-005", "_empty", "/P-005"],
    ["/P-005", "", "/P-005"],
    ["P-005", "/products", "P-005"],
  ])("%s under %s → %s", (pushed, consumed, address) => {
    expect(addressOf(pushed, consumed)).toBe(address);
  });
});

test("a form action shows a message", async () => {
  const screen = await mateu.open("/harness-greeting");
  await screen.field("name").set("Ada");
  await screen.button("greet").press();
  expect(screen.lastMessage.text).toBe("Hello Ada!");
});

test("access rules follow the identity", async () => {
  expect((await mateu.open("/harness-greeting")).hasField("note")).toBe(false);
  expect((await mateu.open("/harness-greeting", MateuTest.user("admin"))).hasField("note")).toBe(true);
});

test("a missing element says what there is", async () => {
  const screen = await mateu.open("/harness-greeting");
  expect(() => screen.field("nope")).toThrow(MateuTestError);
  expect(() => screen.field("nope")).toThrow(/name/);
  expect(() => screen.button("nope")).toThrow(/greet/);
});
