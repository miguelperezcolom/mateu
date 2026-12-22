import { describe, expect, test } from "vitest";
import { Mapper } from "../src/core/mapper/mapper.js";
import { mapYamlNode } from "../src/core/yaml.js";

// A YAML Form's `recordSwitcher: {type: context, …}` is the header switcher, not a component: its
// `type` says what it switches (object | context). It used to be expanded as a component named
// "context", losing its label, options and value (the Python backend and Java keep them).
describe("YAML record switcher of type context", () => {
  test("travels as the header switcher with its type, label, options and value", () => {
    const dto = mapYamlNode(new Mapper(), {
      type: "Form",
      title: "Settings",
      recordSwitcher: {
        type: "context",
        label: "Level",
        value: "project",
        options: [
          { value: "group", label: "Group" },
          { value: "project", label: "Project" },
        ],
      },
    }) as { metadata: Record<string, unknown> };
    const switcher = dto.metadata["switcher"] as Record<string, unknown>;
    expect(switcher["type"]).toBe("context");
    expect(switcher["label"]).toBe("Level");
    expect(switcher["value"]).toBe("project");
    expect(switcher["options"]).toEqual([
      { value: "group", label: "Group", description: undefined },
      { value: "project", label: "Project", description: undefined },
    ]);
  });
});
