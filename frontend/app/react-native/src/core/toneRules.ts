import { evaluateExpression } from './expressions.ts';

/**
 * Listing cells by value and by rule (wave 1 §2) — the phone's (and the React renderers') port of
 * libs/mateu's toneRules, held to conformance/client/tone-rules.json.
 *
 *  - CELL TONE: the first `column.toneWhen` rule that holds for the row (evaluated by the sandboxed
 *    expression engine with the row in scope as `row`; an expression that fails does not hold), else
 *    `column.tones[key]`, else none.
 *  - ROW TONE: the first `listing.rowToneWhen` rule that holds, else `listing.rowStatusField`'s
 *    value read as a tone (a status object {type} by its type), else none.
 *  - CELL ICON: `column.icons[key]` → {icon, tone, label}; label = the entry's, else the column's
 *    `valueLabels[key]`, else the key. No entry → null (the cell is drawn as before).
 */

/** One `{expression, tone}` rule (GridColumn.toneWhen, Crudl.rowToneWhen). */
export interface ToneRule {
  expression?: string | null;
  tone?: string | null;
}

/** One icon-by-value entry (GridColumn.icons). */
export interface IconEntry {
  icon?: string | null;
  tone?: string | null;
  label?: string | null;
}

/** The bit of a listing column these rules read. */
export interface ToneColumn {
  id?: string | null;
  tones?: Record<string, string> | null;
  toneWhen?: ToneRule[] | null;
  icons?: Record<string, IconEntry> | null;
  valueLabels?: Record<string, string> | null;
}

/** The bit of a listing (Crudl) these rules read. */
export interface ToneListing {
  rowToneWhen?: ToneRule[] | null;
  rowStatusField?: string | null;
}

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** A cell's icon, ready to draw. */
export interface CellIcon {
  icon: string;
  tone: Tone | null;
  label: string;
}

const TONES = new Set<string>(['success', 'warning', 'danger', 'info', 'neutral']);

/** Lower-cased; `error` reads as `danger`; only the five tones survive. */
export function normalizeTone(tone: unknown): Tone | null {
  if (typeof tone !== 'string') return null;
  const t = tone.trim().toLowerCase();
  const n = t === 'error' ? 'danger' : t;
  return TONES.has(n) ? (n as Tone) : null;
}

/** The KEY of a value: null/missing → none; booleans and numbers as their text; strings as they are. */
export function valueKey(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && !Array.isArray(value) && 'value' in (value as Record<string, unknown>)) {
    return valueKey((value as Record<string, unknown>)['value']);
  }
  return null;
}

/** Whether a rule holds for the row (a broken expression does not). */
export function ruleHolds(expression: string | null | undefined, row: Record<string, unknown> | null | undefined): boolean {
  if (!expression || !expression.trim()) return false;
  try {
    return !!evaluateExpression(expression, { row: row ?? {} });
  } catch {
    return false;
  }
}

/** The tone of the first rule that holds (and names a tone), else null. */
export function firstRuleTone(rules: ToneRule[] | null | undefined, row: Record<string, unknown> | null | undefined): Tone | null {
  for (const rule of rules ?? []) {
    if (rule && ruleHolds(rule.expression, row)) return normalizeTone(rule.tone);
  }
  return null;
}

const fieldOf = (column: ToneColumn | null | undefined): string => String(column?.id ?? '');

/** A cell's tone: its rules, else its value tones, else none. */
export function cellTone(column: ToneColumn | null | undefined, row: Record<string, unknown> | null | undefined): Tone | null {
  const ruled = firstRuleTone(column?.toneWhen, row);
  if (ruled) return ruled;
  const key = valueKey(row?.[fieldOf(column)]);
  if (key === null || !column?.tones) return null;
  return normalizeTone(column.tones[key]);
}

/** A row's tone: its rules, else the @RowStatus field read as a tone, else none. */
export function rowTone(listing: ToneListing | null | undefined, row: Record<string, unknown> | null | undefined): Tone | null {
  const ruled = firstRuleTone(listing?.rowToneWhen, row);
  if (ruled) return ruled;
  const field = listing?.rowStatusField;
  if (!field) return null;
  const value = row?.[field];
  if (value && typeof value === 'object') return normalizeTone((value as Record<string, unknown>)['type']);
  return normalizeTone(value);
}

/** A cell's icon by value, or null. */
export function cellIcon(column: ToneColumn | null | undefined, row: Record<string, unknown> | null | undefined): CellIcon | null {
  const icons = column?.icons;
  if (!icons) return null;
  const key = valueKey(row?.[fieldOf(column)]);
  if (key === null) return null;
  const entry = icons[key];
  if (!entry || !entry.icon) return null;
  const own = typeof entry.label === 'string' && entry.label.trim() ? entry.label : null;
  const labelled = column?.valueLabels?.[key];
  const label = own ?? (typeof labelled === 'string' && labelled.trim() ? labelled : key);
  return { icon: entry.icon, tone: normalizeTone(entry.tone), label };
}

/** Whether a column carries anything these rules draw (icons or tone rules). */
export const hasCellRules = (column: ToneColumn | null | undefined): boolean =>
  !!(column?.icons && Object.keys(column.icons).length > 0) || !!column?.toneWhen?.length;
