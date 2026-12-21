/**
 * The rows of a grid field edited in their cells (`inlineEditing`), as every renderer handles them —
 * the copy of libs/mateu's gridRows.ts for React Native and the React renderers (Primer, UI5, SLDS);
 * the shared corpus conformance/client/grid-rows.json holds every copy to the same answers:
 *
 * - a row the user added ("+": it carries `_initial`, the defaults it came with) and left as it came
 *   is no row: it is not checked, and the server drops it on save;
 * - when a form action is refused, each cell shows the first of its column's rules it breaks — the
 *   field attribute `rowValidations`, whose conditions read the ROW as `state`;
 * - when the cells no longer fit side by side, every row becomes a stacked form of its own.
 */

export interface RowValidation { fieldId: string, condition: string, message: string }

export interface RowColumn { id: string, label?: string, editable?: boolean, editorType?: string }

export interface RowErrors {
    /** row key (`_rowNumber`, else the position) → column → message */
    cells: Record<string, Record<string, string>>
    /** "2 · Concept: Cannot be empty", one per broken cell, for the form's own error summary */
    texts: string[]
}

/** The cells' constraints of a grid field (the field attribute the servers send them in). */
export const rowValidationsOf = (field: { attributes?: unknown } | undefined): RowValidation[] => {
    const attributes = field?.attributes
    const entry = Array.isArray(attributes)
        ? attributes.find((a: { key?: string }) => a?.key === 'rowValidations')?.value
        : (attributes as Record<string, unknown> | undefined)?.['rowValidations']
    const value = typeof entry === 'string' ? safeParse(entry) : entry
    return Array.isArray(value) ? value.filter((v): v is RowValidation => !!v && typeof v.condition === 'string') : []
}

const safeParse = (text: string): unknown => {
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}

const blank = (value: unknown): boolean =>
    value === null || value === undefined || value === false || value === 0
    || (typeof value === 'string' && value.trim() === '')
    || (Array.isArray(value) && value.length === 0)

/** Whether the user added `row` and filled nothing in: every value blank, zero, false or as it came. */
export const isBlankRow = (row: unknown): boolean => {
    if (!row || typeof row !== 'object') return false
    const initial = (row as Record<string, unknown>)['_initial']
    if (!initial || typeof initial !== 'object') return false
    return Object.entries(row as Record<string, unknown>).every(([key, value]) =>
        key.startsWith('_') || blank(value)
        || (key in (initial as object) && String((initial as Record<string, unknown>)[key]) === String(value)))
}

/** The key a row's errors are filed under. */
export const rowKey = (row: Record<string, unknown>, index: number): string =>
    String(row?.['_rowNumber'] ?? index)

/**
 * The errors of `rows` under `validations`: `evaluate(condition, row)` is the renderer's own
 * expression evaluator with the row as `state` (a rule that cannot be evaluated is the server's to
 * judge). Only rules of the grid's columns count.
 */
export const rowErrors = (rows: unknown, validations: RowValidation[], columns: RowColumn[],
                          evaluate: (condition: string, row: Record<string, unknown>) => unknown): RowErrors => {
    const out: RowErrors = { cells: {}, texts: [] }
    if (!Array.isArray(rows) || validations.length === 0) return out
    const byId = new Map(columns.map(c => [c.id, c]))
    rows.forEach((row: Record<string, unknown>, index: number) => {
        if (!row || typeof row !== 'object' || isBlankRow(row)) return
        for (const v of validations) {
            const column = byId.get(v.fieldId)
            if (!column) continue
            const key = rowKey(row, index)
            if (out.cells[key]?.[v.fieldId] !== undefined) continue
            let holds: unknown = true
            try {
                holds = evaluate(v.condition, row)
            } catch {
                holds = true
            }
            if (holds) continue
            out.cells[key] = { ...(out.cells[key] ?? {}), [v.fieldId]: v.message }
            out.texts.push(`${index + 1} · ${column.label ?? column.id}: ${v.message}`)
        }
    })
    return out
}

/** A row added on the client: every column empty, an id of its own and nothing it came with. */
export const newBlankRow = (columns: RowColumn[]): Record<string, unknown> => ({
    ...Object.fromEntries(columns.map(c => [c.id, null])),
    _rowNumber: `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    _initial: {},
})

/** The narrowest each editor is still usable at, in rem. */
const EDITOR_REM: Record<string, number> = {
    boolean: 4, integer: 6, number: 7, time: 6.5, date: 9.5, datetime: 13, select: 8, lookup: 10, text: 9,
}

/** How wide an editable column starts (it grows from there), in rem: its editor at its narrowest. */
export const editorWidthRem = (editorType?: string): number => EDITOR_REM[editorType ?? 'text'] ?? 9

/**
 * Whether the rows are better as stacked forms than as cells, at `width` px: when the editors at their
 * narrowest, a read-only column and the remove button do not fit. Not measured (0) → not stacked.
 */
export const rowsStacked = (width: number, columns: RowColumn[], remPx = 16): boolean => {
    if (!width || width <= 0) return false
    const needed = columns.reduce((sum, c) => sum + (c.editable ? EDITOR_REM[c.editorType ?? 'text'] ?? 9 : 5), 3.5)
    return needed * remPx > width
}

/** The columns of a grid field as gridRows reads them (the wire wraps each in a component). */
export const rowColumnsOf = (field: { columns?: unknown[] } | undefined): RowColumn[] =>
    (field?.columns ?? []).flatMap((c: any) => {
        const m = c?.metadata ?? c
        if (m?.type === 'GridGroupColumn') return rowColumnsOf({ columns: m.columns })
        return m?.id ? [{ id: m.id, label: m.label, editable: !!m.editable, editorType: m.editorType }] : []
    })

const gridsCache = new WeakMap<object, Array<{ fieldId: string, label?: string, columns?: unknown[], attributes?: unknown }>>()

/**
 * The grid fields edited in their cells that a component draws itself (not those of a nested
 * component, which checks its own), with constraints for their cells.
 */
export const rowGridsOf = (component: object | undefined) => {
    if (!component) return []
    const cached = gridsCache.get(component)
    if (cached) return cached
    const found: Array<{ fieldId: string, label?: string, columns?: unknown[], attributes?: unknown }> = []
    const seen = new Set<unknown>()
    const visit = (node: unknown, root: boolean) => {
        if (!node || typeof node !== 'object' || seen.has(node)) return
        seen.add(node)
        if (Array.isArray(node)) { node.forEach(n => visit(n, false)); return }
        const o = node as Record<string, any>
        if (!root && o.type === 'ServerSide') return
        if (o.type === 'FormField' && o.inlineEditing && typeof o.fieldId === 'string' && rowValidationsOf(o).length) found.push(o as any)
        for (const v of Object.values(o)) if (v && typeof v === 'object') visit(v, false)
    }
    visit(component, true)
    gridsCache.set(component, found)
    return found
}
