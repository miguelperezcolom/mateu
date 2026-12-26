import { describe, expect, test } from "vitest";
import { specsSchema } from "../src/core/authoring/resources.js";
import { UidlValidator, unsupportedConditionCall } from "../src/core/authoring/validator.js";

// A step's `when:` (flows that wait): the Java reference's warnings (UidlValidatorTest).
const validator = new UidlValidator(specsSchema());
const CASES: { yaml: string; warnings: string[]; path?: string; contains?: string }[] = [
  {
    "yaml": "viewModel: com.acme.Orders\ntype: VerticalLayout\ncontent: []\nactions:\n  - id: go\n    steps:\n      - type: RunAction\n        actionId: save\n        onSuccess:\n          - type: Navigate\n            route: /x\n            when: state.items.filter(i => i.open).length > 0\n      - type: Emit\n        event: done\n        when: \"state.name.trim().toLowerCase().includes('a(b)') && Math.max(state.a, 1) > 0\"\n      - type: MarkClean\n        when: state.total.toFixed(2) > 0\n",
    "warnings": [
      "unsupported_condition",
      "unsupported_condition"
    ],
    "path": "$.actions[0].steps[0].onSuccess[0].when",
    "contains": "uses a function (=>)"
  },
  {
    "yaml": "type: AppShell\ntitle: Shop\nactions:\n  - id: go\n    steps:\n      - type: Navigate\n        route: /a\n        when: state.total > 0\n      - type: Navigate\n        route: /b\n        when: \"appState.tenant == 'state.x' && route.id != null\"\n",
    "warnings": [
      "menu_condition_reads_page"
    ],
    "path": "$.actions[0].steps[0].when",
    "contains": "a menu flow has no page"
  },
  {
    "yaml": "type: VerticalLayout\ncontent: []\nactions:\n  - id: go\n    steps:\n      - type: MarkClean\n        when: state.total > 0\n",
    "warnings": []
  }
];

describe("step conditions", () => {
  test.each(CASES)("warns as the reference does: $warnings", (c) => {
    const report = validator.validate(c.yaml, undefined) as unknown as { errors: { code: string }[]; warnings: { code: string; path: string; message: string }[] };
    expect(report.errors.map((i) => i.code)).toEqual([]);
    expect(report.warnings.map((i) => i.code)).toEqual(c.warnings);
    if (c.warnings.length) {
      expect(report.warnings[0].path).toBe(c.path);
      expect(report.warnings[0].message).toContain(c.contains);
    }
  });

  test("names the call it does not allow", () => {
    expect(unsupportedConditionCall("x => 1")).toBe("a function (=>)");
    expect(unsupportedConditionCall("parseInt(state.a) > 0")).toBe("parseInt()");
    expect(unsupportedConditionCall("Math.random() > 0")).toBe("Math.random()");
    expect(unsupportedConditionCall("state?.a?.startsWith('x')")).toBeNull();
    expect(unsupportedConditionCall("state.total.toFixed(2) > 0")).toBe(".toFixed()");
  });
});
