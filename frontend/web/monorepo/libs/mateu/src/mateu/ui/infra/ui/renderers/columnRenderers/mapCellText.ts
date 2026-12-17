/**
 * A cell whose value is a free-form map (a `Map<String, String>` on a row record — a web component's
 * attributes) reads as its entries, "value: 4, max: 5", instead of "[object Object]". A structured
 * value — an option `{value, label}`, a status `{type, message}`, an amount `{currency, value,
 * locale}` — is not a map: each renderer keeps reading it as it did (its label, message or amount).
 * An empty map reads as nothing.
 *
 * PINNED COPIES (keep the rule the same): frontend/app/react-native/src/core/mapCellText.ts,
 * frontend/web/monorepo/apps/redwood/poc/core/listing.mjs (mapCellText), and the IntelliJ plugin's
 * GridTables.mapCellText.
 */
const STRUCTURED_KEYS = new Set(['value', 'label', 'text', 'message', 'name', 'type', 'currency', 'locale'])

/** A plain object that is not one of the structured values cells already know how to read. */
export const isFreeMap = (v: unknown): v is Record<string, unknown> => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return false
    const keys = Object.keys(v as object)
    return keys.length === 0 || keys.some((k) => !STRUCTURED_KEYS.has(k))
}

const entryText = (x: unknown): string =>
    x === null || x === undefined ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x)

/** "k: v, k2: v2" in the map's own order; nested values as JSON. */
export const mapCellText = (v: Record<string, unknown>): string =>
    Object.entries(v).map(([k, x]) => `${k}: ${entryText(x)}`).join(', ')
