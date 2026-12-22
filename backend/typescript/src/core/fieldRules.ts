// The field rules a FieldOverrideStore holds for the request's scope chain, resolved per field
// (Java's FieldRuleOverrides): the one place the form's filter, the required and read-only flags,
// the client validations and rules, the server's own check and the client-writable state ask, so
// they always agree. No store → no cost beyond an empty-array check. With one, the store is asked
// once per view per request (the answer is kept in the request context).
import type { FieldOverride, FieldOverrideStore, FieldRuleScopes } from "../uidl/fieldRules.js";
import { FieldRuleScopes as Scopes } from "../uidl/fieldRules.js";
import { currentRequest } from "./request.js";

/** What the request carries for the field rules (set by the sync handler per request). */
export interface FieldRulesContext {
  stores: FieldOverrideStore[];
  scopes: FieldRuleScopes[];
  appState: Record<string, unknown>;
  /** viewId → resolved overrides, for this request. */
  cache: Map<string, Map<string, ResolvedOverride>>;
}

/** What the chain says about one field; `…Scope` names the scope each answer came from. */
export interface ResolvedOverride {
  required: boolean | null;
  visible: boolean | null;
  readOnly: boolean | null;
  requiredScope: string | null;
  visibleScope: string | null;
  readOnlyScope: string | null;
}

const NONE: Map<string, ResolvedOverride> = new Map();

/** The view id a store is asked with: the form class's name. */
export function viewIdOf(cls: Function): string {
  return cls.name;
}

/** The request's scope chain: the app's FieldRuleScopes (first non-empty answer), else the default one. */
export function scopeChain(ctx: Pick<FieldRulesContext, "scopes" | "appState">): string[] {
  const user = currentRequest().identity?.name ?? null;
  for (const scopes of ctx.scopes) {
    try {
      const chain = scopes.scopeChain(ctx.appState, user);
      if (chain && chain.length) return chain;
    } catch {
      // a failing supplier answers nothing
    }
  }
  return Scopes.fromAppContext(ctx.appState, user);
}

/** Field id → its overrides, for every overridden field of `cls` in this request; never null. */
export function overridesOf(cls: Function | null | undefined): Map<string, ResolvedOverride> {
  const ctx = currentRequest().fieldRules;
  if (!cls || !ctx || !ctx.stores.length) return NONE;
  const viewId = viewIdOf(cls);
  const known = ctx.cache.get(viewId);
  if (known) return known;
  const resolved = resolveOverrides(ctx.stores, viewId, scopeChain(ctx));
  ctx.cache.set(viewId, resolved);
  return resolved;
}

/** The overrides of the field `fieldId` of `cls`, or undefined when no scope says anything. */
export function overrideOf(cls: Function | null | undefined, fieldId: string): ResolvedOverride | undefined {
  return overridesOf(cls).get(fieldId);
}

/** Hidden by an override. */
export function hiddenByOverride(cls: Function | null | undefined, fieldId: string): boolean {
  return overrideOf(cls, fieldId)?.visible === false;
}

/** The client may not write the field: hidden or made read-only by an override. */
export function notClientWritable(cls: Function | null | undefined, fieldId: string): boolean {
  const o = overrideOf(cls, fieldId);
  return o !== undefined && (o.visible === false || o.readOnly === true);
}

/** Per field and per attribute, the entry whose scope is latest in `chain` wins; other scopes are ignored. */
export function resolveOverrides(stores: FieldOverrideStore[], viewId: string, chain: string[]): Map<string, ResolvedOverride> {
  const rank = new Map<string, number>();
  chain.forEach((scope, i) => rank.set(scope, i));
  const attributes = ["required", "visible", "readOnly"] as const;
  const winners = new Map<string, { best: number[]; slot: (FieldOverride | null)[] }>();
  for (const store of stores) {
    let overrides: FieldOverride[] | null | undefined;
    try {
      overrides = store.overrides(viewId, [...chain]);
    } catch {
      continue;
    }
    for (const o of overrides ?? []) {
      if (!o || !o.fieldId) continue;
      const position = rank.get(o.scope);
      if (position === undefined) continue; // a scope outside this request's chain
      let w = winners.get(o.fieldId);
      if (!w) winners.set(o.fieldId, (w = { best: [-1, -1, -1], slot: [null, null, null] }));
      attributes.forEach((a, i) => {
        const value = o[a];
        if (value !== null && value !== undefined && position >= w.best[i]!) {
          w.best[i] = position;
          w.slot[i] = o;
        }
      });
    }
  }
  const out = new Map<string, ResolvedOverride>();
  for (const [fieldId, { slot }] of winners) {
    const [r, v, ro] = slot;
    out.set(fieldId, {
      required: r ? Boolean(r.required) : null,
      visible: v ? Boolean(v.visible) : null,
      readOnly: ro ? Boolean(ro.readOnly) : null,
      requiredScope: r?.scope ?? null,
      visibleScope: v?.scope ?? null,
      readOnlyScope: ro?.scope ?? null,
    });
  }
  return out;
}
