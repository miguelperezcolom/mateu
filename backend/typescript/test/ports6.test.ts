// Ports 6: a side panel and a planning board by hours written in a definition, and a `ui` without its slash.
import { describe, expect, test } from "vitest";
import { createSyncHandler, MateuRegistry, Text, ui } from "../src/index.js";
import { Mapper } from "../src/core/mapper/mapper.js";
import { mapYamlNode } from "../src/core/yaml.js";

type Json = Record<string, any>;

@ui("orders")
class Orders {
  text = new Text({ text: "The orders" });
}

describe("ports 6", () => {
  test("a ui without its slash answers its page and its deep links", async () => {
    const handler = createSyncHandler(new MateuRegistry([Orders]));
    for (const route of ["orders", "/orders", "/orders/"]) {
      const answer = await handler.handle({ route, consumedRoute: "", actionId: "", componentState: {} } as never);
      expect(JSON.stringify(answer), route).toContain("The orders");
    }
  });

  const yaml = (node: Json) => (mapYamlNode(new Mapper(), node) as unknown as Json)["metadata"] as Json;

  test("a side panel and a box are written in a definition", () => {
    const split = yaml({ type: "SplitLayout", masterWidth: "18rem", masterLabel: "Conversations" });
    expect(split).toMatchObject({ masterWidth: "18rem", masterLabel: "Conversations" });
    expect(yaml({ type: "MessageInput", actionId: "ask", text: "Where is it?" })["text"]).toBe("Where is it?");
    expect(yaml({ type: "MessageInput", actionId: "ask", text: null })).not.toHaveProperty("text");
  });

  test("a planning board by hours is written in a definition", () => {
    const board = yaml({
      type: "PlanningBoard", from: "2027-01-04", slotMinutes: 30, dayStart: "06:00", dayEnd: "22:00",
      blocks: [
        { id: "t1", resourceId: "v1", start: "2027-01-04", startTime: "08:10", endTime: "18:55:00" },
        { id: "t2", resourceId: "v1", start: "2027-01-05", end: "2027-01-06" },
      ],
    });
    expect(board).toMatchObject({ slotMinutes: 30, dayStart: "06:00", dayEnd: "22:00" });
    expect(board["blocks"][0]).toEqual({ id: "t1", resourceId: "v1", start: "2027-01-04T08:10", end: "2027-01-04T18:55" });
    expect(board["blocks"][1]).toMatchObject({ start: "2027-01-05", end: "2027-01-06" });
  });
});
