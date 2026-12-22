// Field rules by scope (EXPERIMENTAL, since 3.4): required / visible / read-only overrides per field
// of a view, kept as DATA by the app and resolved down a scope chain (global → region → site →
// user), the most specific scope winning per attribute (Java's FieldOverrideStore, FieldRuleScopes,
// FieldOverride; design/field-rules-by-scope.md).
//
// Registered like the other SPIs of this port: a subclass in the registry's classes (instantiated
// with no arguments), or an instance pushed on the handler (`fieldOverrideStores` / `fieldRuleScopes`).

/**
 * What one scope says about one field of a view. `null`/absent = "this scope says nothing about
 * it": each attribute is inherited on its own.
 */
export interface FieldOverride {
  /** The scope key (`"global"`, `"site:BCN"`, `"user:ann"`…). */
  scope: string;
  /** The field's name. */
  fieldId: string;
  required?: boolean | null;
  visible?: boolean | null;
  readOnly?: boolean | null;
}

/**
 * Where the overrides live. `viewId` is the form class's name (`Customer`, the same string in every
 * backend); the answer may hold every entry of the chain's scopes for that view — Mateu merges them
 * (the entry whose scope comes latest in the chain wins, per attribute; scopes outside the chain are
 * ignored). Asked once per view per request.
 */
export abstract class FieldOverrideStore {
  abstract overrides(viewId: string, scopeChain: string[]): FieldOverride[];
}

/**
 * The scope chain of a request, MOST GENERAL FIRST: `["global", "region:NORTH", "site:BCN",
 * "user:ann"]`. Mateu does not know what a region or a site is, so the app says. With none (or none
 * answering a non-empty list) the chain is `["global"]`, plus `user:<name>` when the host
 * authenticated somebody.
 */
export abstract class FieldRuleScopes {
  /** The scope every chain starts with. */
  static readonly GLOBAL = "global";

  /** The chain of this request; empty or null = not answered. `appState` holds the `@appContext` values. */
  abstract scopeChain(appState: Record<string, unknown>, user?: string | null): string[] | null;

  /**
   * `global`, then `<name>:<value>` for each of `appContextFields` with a value in `appState`, in
   * the order given, then `user:<name>` when somebody is authenticated:
   * `fromAppContext(appState, user, "region", "site")` → `["global", "region:NORTH", "site:BCN", "user:ann"]`.
   */
  static fromAppContext(appState: Record<string, unknown> | null | undefined, user: string | null | undefined, ...appContextFields: string[]): string[] {
    const chain = [FieldRuleScopes.GLOBAL];
    for (const name of appContextFields) {
      const value = appState?.[name];
      if (value !== null && value !== undefined && String(value).trim() !== "") chain.push(`${name}:${String(value)}`);
    }
    if (user && user.trim()) chain.push(`user:${user}`);
    return chain;
  }
}

/**
 * A FieldOverrideStore in memory, for tests, samples and prototypes: set the rules with `required`,
 * `visible` and `readOnly` (each attribute on its own; `null` clears it). Register a subclass that
 * fills it in its constructor, or push an instance on the handler's `fieldOverrideStores`. A real
 * app keeps its rules in its own table — (scope, view, field, three nullable booleans).
 */
export class InMemoryFieldOverrideStore extends FieldOverrideStore {
  private readonly entries = new Map<string, FieldOverride & { viewId: string }>();

  overrides(viewId: string, scopeChain: string[]): FieldOverride[] {
    const out: FieldOverride[] = [];
    for (const e of this.entries.values()) {
      if (e.viewId === viewId && scopeChain.includes(e.scope)) {
        out.push({ scope: e.scope, fieldId: e.fieldId, required: e.required ?? null, visible: e.visible ?? null, readOnly: e.readOnly ?? null });
      }
    }
    return out;
  }

  /** In `scope`, the field is required (`true`), optional (`false`) or as below (`null`). */
  required(scope: string, viewId: string, fieldId: string, value: boolean | null): this {
    return this.update(scope, viewId, fieldId, "required", value);
  }

  /** In `scope`, the field is shown (`true`), hidden (`false`) or as below (`null`). */
  visible(scope: string, viewId: string, fieldId: string, value: boolean | null): this {
    return this.update(scope, viewId, fieldId, "visible", value);
  }

  /** In `scope`, the field is read-only (`true`), editable (`false`) or as below (`null`). */
  readOnly(scope: string, viewId: string, fieldId: string, value: boolean | null): this {
    return this.update(scope, viewId, fieldId, "readOnly", value);
  }

  /** Forgets everything `scope` says about the field. */
  clear(scope: string, viewId: string, fieldId: string): this {
    this.entries.delete(JSON.stringify([scope, viewId, fieldId]));
    return this;
  }

  /** Forgets every rule. */
  clearAll(): this {
    this.entries.clear();
    return this;
  }

  private update(scope: string, viewId: string, fieldId: string, attribute: "required" | "visible" | "readOnly", value: boolean | null): this {
    const key = JSON.stringify([scope, viewId, fieldId]);
    const next = { ...(this.entries.get(key) ?? { scope, viewId, fieldId }), [attribute]: value ?? null };
    if (next.required == null && next.visible == null && next.readOnly == null) this.entries.delete(key);
    else this.entries.set(key, next);
    return this;
  }
}
