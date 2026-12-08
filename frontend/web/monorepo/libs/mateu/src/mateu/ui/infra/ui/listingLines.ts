/**
 * Multi-line listing rows (`@Line` on a row field → `GridColumn.line` on the wire).
 *
 * A listing with too many columns to fit side by side can put some of them on a second (third…)
 * line of each row. Line 1 is the ordinary columns — header labels, sorting, widths; the columns of
 * the other lines are drawn under it, spanning the row, as secondary «Label: value» pairs. Without
 * any column on a line > 1 nothing changes. Renderer-agnostic: each renderer asks {@link splitLines}
 * which columns go where and draws the extra lines its own way.
 */

/** The bit of a column this module reads (a GridColumn, or a group column — which has no line). */
export interface LineLike {
    line?: number | null
}

/*
 * How the extra lines of a row are drawn — the same in EVERY renderer (field report on 3.0.19:
 * with nine line-2 columns "it was not clear what belongs to each booking"):
 *
 * - the lines of ONE row are one block: no rule between them; the boundary (rule or stripe) is
 *   between ROWS, and hover/selection tint the whole block;
 * - lines 2+ are a sub-line: muted, smaller text, starting under the first data column;
 * - a «Label: value» pair whose value is blank is not drawn (no "IATA:" with nothing after), and
 *   a line left with no pair is not drawn at all ({@link rowLines});
 * - a value never overflows the row: it is cut with an ellipsis and its full text is the pair's
 *   tooltip ({@link linePairTitle}) — never wrapped inside the pair.
 */


/** The 1-based line a column is drawn on: its `line` when > 1, else 1. */
export const lineOf = (column: LineLike | undefined | null): number => {
    const line = column?.line
    return typeof line === 'number' && line > 1 ? Math.floor(line) : 1
}

/** True when at least one column is on a line other than the first. */
export const isMultiLine = (columns: (LineLike | undefined | null)[] | undefined | null): boolean =>
    !!columns?.some(c => lineOf(c) > 1)

export interface SplitLines<T> {
    /** the columns of line 1, in wire order */
    first: T[]
    /** the columns of each further line, lines in ascending order (empty lines skipped), each in wire order */
    extra: T[][]
}

/**
 * Splits the columns (in wire order) by line. `meta` reads the column metadata off a wrapper
 * (e.g. a ClientSideComponent whose `metadata` is the GridColumn); identity by default.
 */
export function splitLines<T>(columns: T[] | undefined | null, meta: (c: T) => LineLike | undefined | null = c => c as any): SplitLines<T> {
    const first: T[] = []
    const byLine = new Map<number, T[]>()
    for (const c of columns ?? []) {
        const line = lineOf(meta(c))
        if (line === 1) {
            first.push(c)
        } else {
            if (!byLine.has(line)) byLine.set(line, [])
            byLine.get(line)!.push(c)
        }
    }
    const extra = [...byLine.keys()].sort((a, b) => a - b).map(line => byLine.get(line)!)
    return { first, extra }
}

/** The columns ordered line by line (stable within a line) — for layouts that show "the first N". */
export function byLine<T>(columns: T[] | undefined | null, meta: (c: T) => LineLike | undefined | null = c => c as any): T[] {
    const { first, extra } = splitLines(columns, meta)
    return [...first, ...extra.flat()]
}

/** The bit of a column the pairs read: its id (the row field), label and enum value labels. */
export interface LineColumn extends LineLike {
    id?: string | null
    label?: string | null
    valueLabels?: Record<string, string> | null
}

/** One «Label: value» pair of an extra line. */
export interface LinePair<T> {
    column: T
    id: string
    label: string
    /** the value as plain text — never blank */
    text: string
}

/** A value an extra line does not show: null/undefined, a blank string, an empty list, or an
 *  object with nothing to say ({@link lineValueText} empty). 0 and false ARE values. */
export function isBlankLineValue(value: unknown): boolean {
    return lineValueText(value).trim() === ''
}

/** The text of a cell value on an extra line: the column's label for an enum value, else {@link lineValueText}. */
export function lineCellText(column: LineColumn | undefined | null, value: unknown): string {
    const labels = column?.valueLabels
    if (labels && value !== null && value !== undefined && typeof value !== 'object') {
        const label = labels[String(value)]
        if (label !== undefined && label !== null && String(label).trim() !== '') return String(label)
    }
    return lineValueText(value).trim()
}

/**
 * The extra lines of ONE row, ready to draw: for each line > 1 (ascending), its pairs in wire order,
 * WITHOUT the pairs whose value is blank; a line with no pair left is dropped. `meta` reads the
 * column metadata off a wrapper (identity by default); `labelOf` may interpolate the label.
 */
export function rowLines<T>(columns: T[] | undefined | null, row: unknown,
                            meta: (c: T) => LineColumn | undefined | null = c => c as unknown as LineColumn,
                            labelOf: (c: LineColumn) => string = c => String(c.label ?? c.id ?? '')): LinePair<T>[][] {
    const { extra } = splitLines(columns, meta)
    return extra
        .map(line => line.flatMap(c => {
            const m = meta(c) ?? {}
            const id = String(m.id ?? '')
            const text = lineCellText(m, (row as Record<string, unknown> | null | undefined)?.[id])
            return text === '' ? [] : [{ column: c, id, label: labelOf(m), text }]
        }))
        .filter(line => line.length > 0)
}

/** The tooltip of a pair: its whole text, so an ellipsised value can still be read in full. */
export const linePairTitle = (pair: { label: string; text: string }): string =>
    pair.label ? `${pair.label}: ${pair.text}` : pair.text

/**
 * The plain text of a cell value for a secondary line: a status ({type, message}) reads as its
 * message, money ({amount, currency}) as "amount currency", an option/label-ish object as its
 * label; null/undefined is empty.
 */
export function lineValueText(value: any): string {
    if (value === null || value === undefined) return ''
    if (typeof value === 'object') {
        if (Array.isArray(value)) return value.map(lineValueText).filter(Boolean).join(', ')
        if (value.message !== undefined) return String(value.message ?? '')
        if (value.amount !== undefined) return value.amount === null ? '' : [value.amount, value.currency].filter(v => v !== undefined && v !== null).join(' ')
        if (value.label !== undefined) return String(value.label ?? '')
        if (value.text !== undefined) return String(value.text ?? '')
        if (value.name !== undefined) return String(value.name ?? '')
        return ''
    }
    if (typeof value === 'boolean') return value ? '✓' : '✗'
    return String(value)
}
