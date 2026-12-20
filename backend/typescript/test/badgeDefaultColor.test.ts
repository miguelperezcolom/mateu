import { describe, expect, test } from "vitest";
import { Badge } from "../src/index.js";
import { Mapper } from "../src/core/mapper/mapper.js";

// A Badge with no colour travels with color "normal" — what Java's Badge.color() answers and what
// the header badges here already send (the page-suppliers corpus case). The content Badge omitted it.
describe("Badge colour", () => {
  const colorOf = (badge: Parameters<Mapper["mapComponent"]>[0]) =>
    (new Mapper().mapComponent(badge) as { metadata: Record<string, unknown> }).metadata["color"];

  test("no colour → normal", () => {
    expect(colorOf(new Badge({ text: "New" }))).toBe("normal");
  });

  test("a declared colour wins", () => {
    expect(colorOf(new Badge({ text: "Paid", color: "success" }))).toBe("success");
  });
});
