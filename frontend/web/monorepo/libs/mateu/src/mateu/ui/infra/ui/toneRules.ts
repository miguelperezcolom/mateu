import { evaluate } from './expression.ts'
import { rowToneOf, type RowTone } from './rowTone.ts'
import type { IconSpec, ToneRule } from '@mateu/shared/apiClients/dtos/componentmetadata/GridColumn.ts'

/**
 * Listing cells by value and by rule (wave 1 §2; corpus conformance/client/tone-rules.json — this
 * module is its reference): the TONE of a cell (`GridColumn.toneWhen` rules, then the column's value
 * `tones`), the tone of a ROW (`Crud.rowToneWhen` rules, then the @RowStatus field) and the ICON of a
 * cell (`GridColumn.icons`, by the value's key). Rules run in the sandboxed expression engine
 * (expression.ts) with the row in scope as `row`; an expression that fails to evaluate does not hold.
 * Pure.
 */
export type Tone = RowTone

const TONES: Record<string, Tone> = {
    success: 'success', warning: 'warning', danger: 'danger', error: 'danger', info: 'info', neutral: 'neutral',
}

/** A tone name as the corpus reads it: lower-cased, `error` → `danger`, anything else → none. */
export function normalizeTone(tone: unknown): Tone | null {
    if (typeof tone !== 'string') return null
    return TONES[tone.trim().toLowerCase()] ?? null
}

/** The key of a cell value: null/missing → none; booleans/numbers by their text; strings as they are. */
export function valueKey(value: unknown): string | null {
    if (value === null || value === undefined) return null
    if (typeof value === 'string') return value
    if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'bigint') return String(value)
    return null
}

/** True when the expression holds for the row (a failing expression does not). */
export function ruleHolds(expression: string | null | undefined, row: unknown): boolean {
    if (!expression || !expression.trim()) return false
    try {
        return !!evaluate(expression, { row: row ?? {} })
    } catch {
        return false
    }
}

/** The tone of the first rule that holds — normalised; a rule with an unknown tone gives none. */
export function firstRuleTone(rules: ToneRule[] | null | undefined, row: unknown): Tone | null | undefined {
    for (const rule of rules ?? []) {
        if (rule && ruleHolds(rule.expression, row)) return normalizeTone(rule.tone)
    }
    return undefined
}

/** The bits of a column the cell rules read. */
export interface ToneColumn {
    id?: string | null
    toneWhen?: ToneRule[] | null
    tones?: Record<string, string> | null
    icons?: Record<string, IconSpec | null | undefined> | null
    valueLabels?: Record<string, string> | null
}

const rowValue = (row: unknown, id: string | null | undefined): unknown =>
    id && row && typeof row === 'object' ? (row as Record<string, unknown>)[id] : undefined

/** The tone of a cell: the first `toneWhen` rule that holds, else the value's tone, else none. */
export function cellTone(column: ToneColumn | null | undefined, row: unknown): Tone | null {
    if (!column) return null
    const ruled = firstRuleTone(column.toneWhen, row)
    if (ruled !== undefined) return ruled
    const key = valueKey(rowValue(row, column.id))
    if (key === null || !column.tones) return null
    return normalizeTone(column.tones[key])
}

/** The bits of a listing the row rules read. */
export interface ToneListing {
    rowToneWhen?: ToneRule[] | null
    rowStatusField?: string | null
}

/** The tone of a row: the first `rowToneWhen` rule that holds, else its @RowStatus field, else none. */
export function rowTone(listing: ToneListing | null | undefined, row: unknown): Tone | null {
    if (!listing) return null
    const ruled = firstRuleTone(listing.rowToneWhen, row)
    if (ruled !== undefined) return ruled
    return rowToneOf(row as Record<string, unknown> | undefined, listing.rowStatusField ?? undefined)
}

/** The icon a cell draws for its value: {icon, tone, label} — label = entry, else valueLabels, else the key. */
export interface CellIcon {
    icon: string
    tone: Tone | null
    label: string
}

/** The icon of a cell, or null (no entry: the cell is drawn as before). */
export function cellIcon(column: ToneColumn | null | undefined, row: unknown): CellIcon | null {
    if (!column?.icons) return null
    const key = valueKey(rowValue(row, column.id))
    if (key === null) return null
    const entry = column.icons[key]
    if (!entry || !entry.icon) return null
    const label = (entry.label && String(entry.label).trim()) || (column.valueLabels?.[key]?.trim()) || key
    return { icon: entry.icon, tone: normalizeTone(entry.tone), label }
}

/** True when the listing has any per-row tone (rules or a @RowStatus field). */
export const hasRowTones = (listing: ToneListing | null | undefined): boolean =>
    !!listing && ((listing.rowToneWhen?.length ?? 0) > 0 || !!listing.rowStatusField)
