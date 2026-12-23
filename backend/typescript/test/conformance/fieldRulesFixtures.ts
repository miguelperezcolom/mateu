// The field rules by scope fixtures (Java's WireConformanceTest.FieldRulesByScopeForm and
// ConformanceFieldRules; the same classes as the .NET and Python runners'): a store holding every
// rule in the `global` scope, answering only for the view id `FieldRulesByScopeForm`.
import { FieldOverrideStore, readOnly, required, hidden, title, type FieldOverride } from "../../src/index.js";

@title("Field rules by scope")
export class FieldRulesByScopeForm {
  name: string | null = null;
  taxId: string | null = null;
  @required() email: string | null = null;
  loyaltyNumber: string | null = null;
  @readOnly() code: string | null = "C-1";
  discount: string | null = "0";
  @hidden() internalNote: string | null = null;
}

/** The store behind FieldRulesByScopeForm: every rule in the global scope. */
export class ConformanceFieldRules extends FieldOverrideStore {
  overrides(viewId: string, chain: string[]): FieldOverride[] {
    if (viewId !== "FieldRulesByScopeForm" || !chain.includes("global")) return [];
    return [
      { scope: "global", fieldId: "taxId", required: true },
      { scope: "global", fieldId: "email", required: false },
      { scope: "global", fieldId: "loyaltyNumber", visible: false },
      { scope: "global", fieldId: "code", readOnly: false },
      { scope: "global", fieldId: "discount", readOnly: true },
      { scope: "global", fieldId: "internalNote", visible: true },
    ];
  }
}

export const fieldRulesCases: Record<string, Function> = {
  "field-rules-by-scope": FieldRulesByScopeForm,
};

export const fieldRulesClasses: Function[] = [ConformanceFieldRules];
