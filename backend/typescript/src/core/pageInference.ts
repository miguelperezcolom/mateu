// Page-level inference — the port of Java's PageInference (and Python's core/page_inference.py).
// A plain class whose structure spells an archetype is COMPOSED as that archetype instead of
// rendered as a reflected form. ON by default; `@autoPage(false)` opts a class out and
// MATEU_PAGE_INFERENCE_ENABLED=false switches it off globally. Explicit always wins: archetype
// subclasses, component-tree suppliers, cruds and listings are never rewritten. Only the fully
// derivable archetypes compose — dashboard (MetricCard fields) and welcome (nothing but
// calls-to-action and presentational components).
import { composeDashboard, composeWelcome } from "../uidl/archetypes.js";
import { Component } from "../uidl/components.js";
import { listingTypes } from "../uidl/crud.js";
import { classMarker } from "../uidl/meta.js";
import { viewFields } from "./reflection.js";

const FALSE = ["0", "false", "no", "off"];

/** Whether page inference is on for `cls`: its `@autoPage(…)`, else the global switch. */
export function pageInferenceEnabled(cls: Function): boolean {
  const flag = classMarker<boolean>(cls, "autoPage");
  if (flag !== undefined) return flag;
  return !FALSE.includes((process.env["MATEU_PAGE_INFERENCE_ENABLED"] ?? "").trim().toLowerCase());
}

function fieldValues(cls: Function, instance: object): unknown[] {
  return viewFields(cls).map((f) => (instance as Record<string, unknown>)[f.name]);
}

function composable(cls: Function, instance: object): boolean {
  if (!pageInferenceEnabled(cls)) return false;
  if (typeof (instance as { component?: unknown }).component === "function") return false;
  if (listingTypes(cls)) return false;
  return !(cls as unknown as { mateuPageType?: string }).mateuPageType;
}

const isWire = (v: unknown, wireType: string) => v instanceof Component && v.wireType === wireType;

/** Dashboard rule: at least one MetricCard field (checked first — the stronger signal). */
export function composesDashboard(cls: Function, instance: object): boolean {
  return composable(cls, instance) && fieldValues(cls, instance).some((v) => isWire(v, "MetricCard"));
}

/** Welcome rule: at least one Button field and NOTHING but presentational fields — a single data
 *  field keeps the class a form. */
export function composesWelcome(cls: Function, instance: object): boolean {
  if (!composable(cls, instance)) return false;
  const values = fieldValues(cls, instance);
  return values.some((v) => isWire(v, "Button")) && values.every((v) => v instanceof Component);
}

/** The archetype a plain class composes as ("dashboard" | "landing"), or undefined. */
export function inferredPageType(cls: Function, instance: object): string | undefined {
  if (composesDashboard(cls, instance)) return "dashboard";
  if (composesWelcome(cls, instance)) return "landing";
  return undefined;
}

/** The composed tree of a plain class page inference rewrites, or undefined. */
export function inferredTree(cls: Function, instance: object): Component | undefined {
  if (composesDashboard(cls, instance)) return composeDashboard(instance);
  if (composesWelcome(cls, instance)) {
    // the hero's texts are the declared @title / @subtitle; an image is a reason to subclass Welcome
    return composeWelcome(instance, { title: classMarker<string>(cls, "title"), subtitle: classMarker<string>(cls, "subtitle") });
  }
  return undefined;
}
