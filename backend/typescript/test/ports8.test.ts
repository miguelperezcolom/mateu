// Ports 8: a message that names the wrong fields, and a chart that answers written in a definition.
import { describe, expect, test } from "vitest";
import { Message } from "../src/index.js";
import { Mapper } from "../src/core/mapper/mapper.js";
import { mapYamlNode } from "../src/core/yaml.js";

type Json = Record<string, any>;
const wire = (m: Message) => JSON.parse(JSON.stringify(m.toWire())) as Json;

describe("ports 8", () => {
  test("a message names the fields that are wrong, in order", () => {
    expect(wire(Message.invalid("email", "Already used"))).toMatchObject({
      variant: "error", text: "Already used", duration: 0, fieldErrors: { email: "Already used" },
    });
    const two = wire(Message.invalid({ email: "Already used" }).withFieldError("code", "Unknown code"));
    expect(two["text"]).toBe("Already used\nUnknown code");
    expect(Object.keys(two["fieldErrors"])).toEqual(["email", "code"]);
  });

  test("a text of one's own stays above the fields, and a message without field errors says none", () => {
    expect(wire(Message.error("The supplier refused it").withFieldError("code", "Unknown"))["text"]).toBe("The supplier refused it");
    expect(wire(Message.error("no"))).not.toHaveProperty("fieldErrors");
    expect(wire(Message.invalid({}))).not.toHaveProperty("fieldErrors");
  });

  test("a chart written in a definition says its action", () => {
    const metadata = (mapYamlNode(new Mapper(), { type: "Chart", chartType: "bar", actionId: "open" }) as unknown as Json)["metadata"];
    expect(metadata).toMatchObject({ actionId: "open" });
  });
});
