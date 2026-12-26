// Flows that wait (Mateu 3.5; mirrors Java's ActionDtoMapperFlowTest): a flow without `when`,
// `onSuccess` or `onError` travels as plain commands, as before; one with any of them travels as
// ONE `Flow` command carrying the authored steps.
import { describe, expect, test } from "vitest";
import { flowWarningFor, noteFlowServed, predatesFlows, resetFlowWarnings, watchFlows } from "../src/core/flowSteps.js";
import { lowerStep } from "../src/core/yamlAppShell.js";
import { stepCommands } from "../src/core/yamlComponents.js";

describe("flows that wait", () => {
  test("a flow that does not wait stays plain commands", () => {
    const steps = [{ type: "MarkClean" }, { type: "Navigate", route: "orders" }, { type: "RunAction", actionId: "refresh" }];
    expect(stepCommands(steps).map((c) => c["type"])).toEqual(["MarkAsClean", "NavigateTo", "RunAction"]);
  });

  test("a RunAction with branches makes the whole flow one Flow command, the steps as authored", () => {
    const steps = [
      { type: "RunAction", actionId: "save", onSuccess: [{ type: "MarkClean" }, { type: "Navigate", route: "orders/${state.id}", when: "state.pendingLines > 0" }], onError: [] },
      { type: "Emit", event: "after" },
    ];
    expect(stepCommands(steps)).toEqual([{ type: "Flow", data: { v: 1, steps } }]);
  });

  test("a condition alone makes it a Flow command, also in the app shell", () => {
    const steps = [{ type: "Navigate", route: "orders", when: "!((state.discount ?? 0) > 10)" }];
    expect(stepCommands(steps)[0]!["type"]).toBe("Flow");
    expect(lowerStep(steps[0]!)?.["type"]).toBe("NavigateTo");
  });

  test("a blank condition and null branches are no waiting", () => {
    const steps = [{ type: "Navigate", route: "orders", when: "  " }, { type: "MarkClean", onSuccess: null }];
    expect(stepCommands(steps).map((c) => c["type"])).toEqual(["NavigateTo", "MarkAsClean"]);
  });

  test("a renderer without the flows token predates flows, and is told once what to upgrade to", () => {
    expect(predatesFlows("vaadin/0.0.15 wire/3.0")).toBe(true);
    expect(predatesFlows("vaadin/0.0.16 wire/3.0 flows/1")).toBe(false);
    expect(predatesFlows(undefined)).toBe(false);
    expect(predatesFlows("curl/8.0")).toBe(false);
    resetFlowWarnings();
    expect(flowWarningFor("vaadin/0.0.15 wire/3.0")).toContain("Mateu 3.5.0");
    expect(flowWarningFor("vaadin/0.0.15 wire/3.0")).toBeUndefined();
  });

  test("a request notes that it served a Flow command", async () => {
    const box = { flow: false };
    await watchFlows(box, async () => {
      await Promise.resolve();
      stepCommands([{ type: "Emit", event: "x", when: "true" }]);
    });
    expect(box.flow).toBe(true);
    noteFlowServed(); // outside a request: nothing to note, no error
  });
});
