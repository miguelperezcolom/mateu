// A nested form's part of its host's state.
import type { Json } from "../dtos/build.js";

export function nestedStateOf(state: Record<string, unknown>, key: string): Record<string, unknown> | undefined {
  const nested = state[key];
  const out: Record<string, unknown> = nested && typeof nested === "object" && !Array.isArray(nested) ? { ...(nested as Json) } : {};
  let any = Object.keys(out).length > 0 || nested !== undefined;
  const prefix = key + "-";
  for (const [k, v] of Object.entries(state)) {
    if (k.startsWith(prefix)) {
      out[k.slice(prefix.length)] = v;
      any = true;
    }
  }
  return any ? out : undefined;
}

/** The objects of a state that a declared nested form edits, each with its class. */
const forms = new WeakMap<object, Function>();

/** `state`, noted as the values of a `cls` a declared field holds. */
export function ofNestedForm(state: Json, cls: Function): Json {
  forms.set(state, cls);
  return state;
}

/**
 * A declared nested form's values, repeated flattened under the prefixed ids its fields bind to. Anything else
 * travels whole, once: free-form data has no fields of its own, and an object of a class that already holds it is
 * not drawn as a form again.
 */
export function flattenState(state: Json, holders: Function[] = []): Json {
  const out: Json = {};
  for (const [key, value] of Object.entries(state)) {
    const cls = value && typeof value === "object" ? forms.get(value) : undefined;
    if (!cls) {
      out[key] = value;
      continue;
    }
    const cleaned = Object.fromEntries(Object.entries(flattenState(value as Json, [...holders, cls])).filter(([, v]) => v !== null && v !== undefined));
    out[key] = cleaned;
    if (!holders.includes(cls)) for (const [k, v] of Object.entries(cleaned)) out[`${key}-${k}`] = v;
  }
  return out;
}
