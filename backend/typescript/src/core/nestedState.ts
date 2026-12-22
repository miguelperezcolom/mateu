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
