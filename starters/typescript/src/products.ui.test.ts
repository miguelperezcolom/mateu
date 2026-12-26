// The Products screens tested like a user uses them — no browser, no server: @mateu-io/server/testing
// opens routes the way a renderer would, and every check reads what the renderer would draw.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MateuTest } from "@mateu-io/server/testing";
import { Home, Products, Shell } from "./views.js";

const mateu = MateuTest.start([Shell, Home, Products]);

test("the app opens on its menu", async () => {
  const screen = await mateu.open("/");
  assert.deepEqual(screen.menu, ["Home", "Products"]);
});

test("the listing shows and searches the products", async () => {
  const screen = await mateu.open("/products");
  assert.equal(screen.listing().total, 4);
  await screen.listing().search("grinder");
  assert.deepEqual(
    screen.listing().rows.map((r) => r.get("name")),
    ["Coffee grinder"],
  );
});

test("a product is created, opened and edited", async () => {
  const screen = await mateu.open("/products");
  await screen.button("New").press();
  await screen.field("id").set("P-010");
  await screen.field("name").set("Tamper");
  await screen.field("price").set(19.5);
  await screen.button("Save").press();

  const listing = await mateu.open("/products");
  await listing.listing().row("Tamper").open();
  assert.equal(listing.route, "/products/P-010");
  assert.equal(listing.field("name").value, "Tamper");
});
