/**
 * A cell whose value is a free-form map (a `Map<String, String>` on a row record — a web component's
 * attributes) reads as its entries, "value: 4, max: 5", instead of a raw JSON / "[object Object]".
 * A structured value — an option `{value, label}`, a status `{type, message}`, an amount
 * `{currency, value, locale}` — is not a map and keeps its own reading. An empty map reads as nothing.
 *
 * PINNED COPY of frontend/web/monorepo/libs/mateu/src/mateu/ui/infra/ui/renderers/columnRenderers/
 * mapCellText.ts (same rule: keep them in step).
 */
const STRUCTURED_KEYS = new Set(['value', 'label', 'text', 'message', 'name', 'type', 'currency', 'locale']);

export const isFreeMap = (v: unknown): v is Record<string, unknown> => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const keys = Object.keys(v as object);
  return keys.length === 0 || keys.some((k) => !STRUCTURED_KEYS.has(k));
};

const entryText = (x: unknown): string =>
  x === null || x === undefined ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x);

export const mapCellText = (v: Record<string, unknown>): string =>
  Object.entries(v).map(([k, x]) => `${k}: ${entryText(x)}`).join(', ');
