import { nothing } from 'lit'

/**
 * The wire id a backend gives a component that has none of its own: the shared placeholder
 * "fieldId" (Java's display mappers, the YAML expander and the ports — Icon, Details, a Div filling an
 * empty slot, the Texts inside them…). Written as the DOM id it made every such element on a page
 * share id="fieldId" (axe: duplicate-id; a label or aria reference could point at the wrong one).
 */
export const PLACEHOLDER_WIRE_IDS: ReadonlySet<string> = new Set(['fieldId'])

/** The DOM id a component's element may carry: its wire id, unless missing, empty or the placeholder. */
export const domIdOf = (id: unknown): string | typeof nothing =>
    typeof id === 'string' && id !== '' && !PLACEHOLDER_WIRE_IDS.has(id) ? id : nothing
