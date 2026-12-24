// A subclass with no decorator of its own has its parent's: it does not take its route, nor the home of the application.
import { expect, test } from "vitest";
import { app, ui } from "../src/index.js";
import { MateuRegistry } from "../src/core/registry.js";

@ui("/kept") class Kept {}
class Below extends Kept {}
class Beside extends Kept {}
@ui("/routed") class Routed extends Kept {}
@ui("") @app({ title: "Home" }) class Home {}
class BelowHome extends Home {}

test.each([[[Kept, Below, Beside, Routed, Home, BelowHome]], [[BelowHome, Routed, Beside, Below, Home, Kept]]])("in any order", (classes) => {
  const registry = new MateuRegistry(classes);
  expect(registry.resolve(undefined, "/kept")).toBe(Kept);
  expect(registry.resolveByPrefix("/kept/1")?.[0]).toBe(Kept);
  expect(registry.resolve(undefined, "/routed")).toBe(Routed);
  expect(registry.resolve(undefined, "")).toBe(Home);
  expect(registry.appType).toBe(Home);
  for (const cls of [Kept, Below, Beside]) expect(registry.routesOf(cls)).toContain("kept");
  expect(registry.routesOf(Routed)).toEqual(["routed"]);
});

test("the only one there answers the route it inherits", () => {
  expect(new MateuRegistry([Below]).resolve(undefined, "/kept")).toBe(Below);
});

test("two that declare the same route keep it both, for what its file says", () => {
  @ui("/same") class One {}
  @ui("/same") class Other {}
  const registry = new MateuRegistry([One, Other]);
  expect(registry.routesOf(One)).toEqual(["same"]);
  expect(registry.routesOf(Other)).toEqual(["same"]);
});
