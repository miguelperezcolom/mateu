import { evaluate } from './expression'

/**
 * The pure model of a MatrixGrid's selection and batch editing (wave 2: month × day strip, matrix
 * editor, spreadsheet grid). The REFERENCE for the client corpora `conformance/client/matrix-selection.json`
 * and `matrix-editing.json` — Redwood (`poc/matrixModel.mjs`), React Native / the React renderers
 * (`src/renderer/matrixModel.ts`) and IntelliJ (`MatrixModel.kt`) run the same files.
 *
 * Selection is a set of cells plus an anchor:
 * - `none` selects nothing;
 * - `cell` — a click selects one cell, Ctrl/⌘+click (and Shift+click) toggles one more;
 * - `range` — Shift+click (or a drag) selects the RECTANGLE between the anchor and the cell;
 * - `rowRange` — Shift+click (or a drag) selects in READING ORDER from the anchor to the cell,
 *   wrapping across rows (a date range on a month × day strip).
 * A disabled cell (31 February) is never selected and a click on it changes nothing.
 */

export type MatrixSelectionMode = 'none' | 'cell' | 'range' | 'rowRange'

export interface CellRef { rowId: string, columnId: string }

/** What travels as `<gridId>_selection`: rows in display order, columns in column order. */
export interface SelectionEntry { rowId: string, columnIds: string[] }

export interface MatrixSelection { cells: ReadonlySet<string>, anchor?: CellRef }

/** The grid as the selection sees it: the rows ON SCREEN in order, the columns, the disabled cells. */
export interface SelectionShape {
    rows: string[]
    columns: string[]
    /** `rowId|columnId` keys (see {@link cellKey}). */
    disabled?: ReadonlySet<string>
}

const SEP = '\u0000'
export const cellKey = (rowId: string, columnId: string) => `${rowId}${SEP}${columnId}`
const refOf = (key: string): CellRef => { const i = key.indexOf(SEP); return { rowId: key.slice(0, i), columnId: key.slice(i + 1) } }

export const emptySelection = (): MatrixSelection => ({ cells: new Set() })

const normalisedMode = (mode?: string | null): MatrixSelectionMode =>
    mode === 'cell' || mode === 'range' || mode === 'rowRange' ? mode : 'none'

const selectable = (shape: SelectionShape, cell: CellRef) =>
    shape.rows.includes(cell.rowId) && shape.columns.includes(cell.columnId) && !shape.disabled?.has(cellKey(cell.rowId, cell.columnId))

const keep = (shape: SelectionShape, keys: Iterable<string>) => {
    const out = new Set<string>()
    for (const k of keys) if (selectable(shape, refOf(k))) out.add(k)
    return out
}

/** A plain click: the cell alone (its anchor). */
export const selectClick = (shape: SelectionShape, mode: string | null | undefined, state: MatrixSelection, cell: CellRef): MatrixSelection => {
    if (normalisedMode(mode) === 'none') return emptySelection()
    if (!selectable(shape, cell)) return state
    return { cells: new Set([cellKey(cell.rowId, cell.columnId)]), anchor: cell }
}

/** Ctrl/⌘+click: toggles the cell, which becomes the anchor. */
export const selectToggle = (shape: SelectionShape, mode: string | null | undefined, state: MatrixSelection, cell: CellRef): MatrixSelection => {
    if (normalisedMode(mode) === 'none') return emptySelection()
    if (!selectable(shape, cell)) return state
    const key = cellKey(cell.rowId, cell.columnId)
    const cells = new Set(state.cells)
    if (cells.has(key)) cells.delete(key); else cells.add(key)
    return { cells, anchor: cell }
}

/** The cells between two, as a rectangle or in reading order. */
export const cellsBetween = (shape: SelectionShape, mode: 'range' | 'rowRange', a: CellRef, b: CellRef): string[] => {
    const r1 = shape.rows.indexOf(a.rowId), r2 = shape.rows.indexOf(b.rowId)
    const c1 = shape.columns.indexOf(a.columnId), c2 = shape.columns.indexOf(b.columnId)
    if (r1 < 0 || r2 < 0 || c1 < 0 || c2 < 0) return []
    const out: string[] = []
    if (mode === 'range') {
        for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++)
            for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) out.push(cellKey(shape.rows[r], shape.columns[c]))
        return out
    }
    const width = shape.columns.length
    const p1 = r1 * width + c1, p2 = r2 * width + c2
    for (let p = Math.min(p1, p2); p <= Math.max(p1, p2); p++) out.push(cellKey(shape.rows[Math.floor(p / width)], shape.columns[p % width]))
    return out
}

/** Shift+click: from the anchor to the cell (a range mode), else a toggle. The anchor stays. */
export const selectExtend = (shape: SelectionShape, mode: string | null | undefined, state: MatrixSelection, cell: CellRef): MatrixSelection => {
    const m = normalisedMode(mode)
    if (m === 'none') return emptySelection()
    if (m === 'cell') return selectToggle(shape, m, state, cell)
    if (!state.anchor) return selectClick(shape, m, state, cell)
    if (!shape.rows.includes(cell.rowId) || !shape.columns.includes(cell.columnId)) return state
    return { cells: keep(shape, cellsBetween(shape, m, state.anchor, cell)), anchor: state.anchor }
}

/** A drag from one cell to another: a click on the first, extended to the second. */
export const selectDrag = (shape: SelectionShape, mode: string | null | undefined, state: MatrixSelection, from: CellRef, to: CellRef): MatrixSelection => {
    const m = normalisedMode(mode)
    if (m === 'cell') return selectClick(shape, m, state, from)
    return selectExtend(shape, m, selectClick(shape, m, state, from), to)
}

/** The selection as it travels: rows in display order, columns in column order, empty rows left out. */
export const selectionEntries = (shape: SelectionShape, state: MatrixSelection): SelectionEntry[] => {
    const out: SelectionEntry[] = []
    for (const rowId of shape.rows) {
        const columnIds = shape.columns.filter((c) => state.cells.has(cellKey(rowId, c)) && !shape.disabled?.has(cellKey(rowId, c)))
        if (columnIds.length) out.push({ rowId, columnIds })
    }
    return out
}

/** A selection read back from `<gridId>_selection` (a reload keeps it). */
export const selectionFromEntries = (entries: unknown): MatrixSelection => {
    const cells = new Set<string>()
    if (Array.isArray(entries)) for (const e of entries) {
        const rowId = (e as SelectionEntry)?.rowId
        const cols = (e as SelectionEntry)?.columnIds
        if (typeof rowId === 'string' && Array.isArray(cols)) for (const c of cols) if (typeof c === 'string') cells.add(cellKey(rowId, c))
    }
    return { cells }
}

export const selectedCount = (entries: SelectionEntry[]) => entries.reduce((n, e) => n + e.columnIds.length, 0)

// ── editing ────────────────────────────────────────────────────────────────────────────────────

export interface MatrixEditor { type?: string | null, min?: number | null, max?: number | null, step?: number | null }

/** `<gridId>_edits`: rowId → columnId → value, as typed. */
export type MatrixEdits = Record<string, Record<string, string>>

const INTEGER = /^-?\d+$/
const NUMBER = /^-?(\d+(\.\d*)?|\.\d+)$/

/**
 * How a cell edited as a number is drawn: with the marks of the reader's language from ten thousand on (a year stays
 * a year) and the decimals it came with. Only for the eye: what is edited, saved or compared is the value itself.
 */
export const drawnNumber = (value: string, editor: MatrixEditor | null | undefined, locale?: string): string => {
    if ((editor?.type !== 'integer' && editor?.type !== 'number') || !/^-?[1-9]\d{4,14}(\.\d{1,6})?$/.test(value)) return value
    const decimals = value.split('.')[1]?.length ?? 0
    try {
        return new Intl.NumberFormat(locale || undefined, { useGrouping: true, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Number(value))
    } catch { return value }
}

/** `12,5` is 12.5. Exactly three digits after the comma may be thousands: not guessed. */
const DECIMAL_COMMA = /^(-?\d*),(\d{1,2}|\d{4,})$/

/**
 * Whether a typed value is accepted by the cell's editor, and the value it stores (trimmed).
 * Blank clears the cell. `integer` takes whole numbers, `number` decimals with a dot or
 * a comma (stored with a dot; `1,234` could be either and is refused); `min`/`max` bound both. Anything else (`text`, no editor) takes the text as typed.
 */
export const acceptValue = (editor: MatrixEditor | null | undefined, raw: string): { ok: boolean, value: string } => {
    const typed = (raw ?? '').trim()
    if (typed === '') return { ok: true, value: typed }
    const type = editor?.type ?? 'text'
    if (type !== 'integer' && type !== 'number') return { ok: true, value: typed }
    const value = type === 'number' ? typed.replace(DECIMAL_COMMA, '$1.$2') : typed
    if (!(type === 'integer' ? INTEGER : NUMBER).test(value)) return { ok: false, value }
    const n = Number(value)
    if (editor?.min != null && n < editor.min) return { ok: false, value }
    if (editor?.max != null && n > editor.max) return { ok: false, value }
    return { ok: true, value }
}

export interface EditableRow { id: string, editable?: boolean, editor?: MatrixEditor | null, cells?: ({ disabled?: boolean, past?: boolean } | null | undefined)[] }
export interface EditableColumn { id: string, past?: boolean, editor?: MatrixEditor | null }

/** The editor of a cell: its column's, else its row's. */
export const editorOf = (row: EditableRow, column: EditableColumn): MatrixEditor | null =>
    column.editor ?? row.editor ?? null

/** A cell can be edited when its row is editable and neither it nor its column is disabled or past. */
export const isEditableCell = (rows: EditableRow[], columns: EditableColumn[], rowIndex: number, columnIndex: number): boolean => {
    const row = rows[rowIndex], column = columns[columnIndex]
    if (!row || !column || !row.editable || column.past) return false
    const cell = row.cells?.[columnIndex]
    return !cell?.disabled && !cell?.past
}

/** Records one edit; an edit back to the server's value removes it (nothing left to save). */
export const withEdit = (edits: MatrixEdits, rowId: string, columnId: string, value: string, original: string): MatrixEdits => {
    const next: MatrixEdits = { ...edits, [rowId]: { ...(edits[rowId] ?? {}) } }
    if (value === (original ?? '')) delete next[rowId][columnId]; else next[rowId][columnId] = value
    if (!Object.keys(next[rowId]).length) delete next[rowId]
    return next
}

/** Tab-separated text (a spreadsheet's clipboard) as rows of cells; a trailing line break is not a row. */
export const parseTsv = (text: string): string[][] => {
    const lines = (text ?? '').split(/\r?\n/)
    if (lines.length && lines[lines.length - 1] === '') lines.pop()
    return lines.map((l) => l.split('\t'))
}

/** Where a paste starts: the selection's top-left, unless the keyboard has moved to a cell out of it. */
export function pasteAnchor(selected: { rowId: string, columnIds: string[] }[], focus?: CellRef): CellRef | undefined {
    const first = selected[0]
    const inside = !focus || selected.some((e) => e.rowId === focus.rowId && e.columnIds.includes(focus.columnId))
    return first && inside ? { rowId: first.rowId, columnId: first.columnIds[0] } : focus
}

/**
 * Pastes clipboard text with its top-left at `anchor`, over the rows ON SCREEN (in order). A target
 * outside the grid, not editable, or whose value the editor refuses is skipped — its position
 * still counts, so the rest lands where the clipboard put it.
 */
export const pasteEdits = (rows: EditableRow[], columns: EditableColumn[], anchor: CellRef, text: string, edits: MatrixEdits,
    originalOf: (rowIndex: number, columnIndex: number) => string = () => ''): MatrixEdits => {
    const r0 = rows.findIndex((r) => r.id === anchor.rowId)
    const c0 = columns.findIndex((c) => c.id === anchor.columnId)
    if (r0 < 0 || c0 < 0) return edits
    let next = edits
    parseTsv(text).forEach((line, i) => line.forEach((raw, j) => {
        const r = r0 + i, c = c0 + j
        if (r >= rows.length || c >= columns.length || !isEditableCell(rows, columns, r, c)) return
        const accepted = acceptValue(editorOf(rows[r], columns[c]), raw)
        if (!accepted.ok) return
        next = withEdit(next, rows[r].id, columns[c].id, accepted.value, originalOf(r, c))
    }))
    return next
}

// ── tone rules ─────────────────────────────────────────────────────────────────────────────────

export interface MatrixToneRule { when: string, tone: string }

/** A cell's value as a tone rule sees it: a number when it reads as one, else the text. */
export const ruleValueOf = (value: string | null | undefined): number | string => {
    const v = (value ?? '').trim()
    return NUMBER.test(v) ? Number(v) : v
}

/**
 * The tone the FIRST matching rule gives (`value`, `row`, `column` in scope), else the fallback —
 * evaluated live, so an edit that turns a number negative turns it red before anything is saved.
 * A rule that fails to evaluate does not match.
 */
export const toneByRules = (rules: MatrixToneRule[] | null | undefined, value: string | null | undefined, rowId: string, columnId: string, fallback = ''): string => {
    for (const rule of rules ?? []) {
        if (!rule?.when) continue
        try {
            if (evaluate(rule.when, { value: ruleValueOf(value), row: rowId, column: columnId })) return rule.tone ?? fallback
        } catch { /* a rule that cannot be evaluated does not match */ }
    }
    return fallback
}

// ── row filter ─────────────────────────────────────────────────────────────────────────────────

export interface FilterableRow { id: string, label?: string | null, attributes?: Record<string, string | null | undefined> | null, children?: FilterableRow[] | null }

/**
 * The rows a filter text keeps: those whose label or any attribute contains it (case-insensitive),
 * with their ancestors (to show where they are) and all their descendants. Blank text keeps all.
 */
export const rowsMatchingFilter = (rows: FilterableRow[], text: string | null | undefined): Set<string> => {
    const needle = (text ?? '').trim().toLowerCase()
    const out = new Set<string>()
    const addAll = (row: FilterableRow) => { out.add(row.id); (row.children ?? []).forEach(addAll) }
    const visit = (row: FilterableRow): boolean => {
        const own = !needle || [row.label, ...Object.values(row.attributes ?? {})].some((v) => (v ?? '').toLowerCase().includes(needle))
        if (own) { addAll(row); return true }
        let any = false
        for (const child of row.children ?? []) if (visit(child)) any = true
        if (any) out.add(row.id)
        return any
    }
    rows.forEach(visit)
    return out
}

// ── the selection bar's actions ──────────────────────────────────────────────────────────────

/** A selection action as the wire carries it (MatrixSelectionActionDto). */
export interface SelectionBarAction {
    actionId: string
    label?: string | null
    icon?: string | null
    parameters?: Record<string, unknown> | null
    group?: string | null
    confirmation?: { title?: string | null, message?: string | null, confirmationText?: string | null, denialText?: string | null } | null
}

/** What the bar shows: an action of its own, or a menu of the actions that share a group. */
export type SelectionBarItem =
    | { kind: 'action', action: SelectionBarAction }
    | { kind: 'group', label: string, actions: SelectionBarAction[] }

/** The bar's items in declaration order; a group stands where its first action was declared. */
export const selectionBarItems = (actions: (SelectionBarAction | null | undefined)[] | null | undefined): SelectionBarItem[] => {
    const items: SelectionBarItem[] = []
    const groups = new Map<string, SelectionBarAction[]>()
    for (const action of actions ?? []) {
        if (!action) continue
        const group = action.group?.trim()
        if (!group) { items.push({ kind: 'action', action }); continue }
        const members = groups.get(group)
        if (members) { members.push(action); continue }
        const created = [action]
        groups.set(group, created)
        items.push({ kind: 'group', label: group, actions: created })
    }
    return items
}

/** What a selection action sends: its own parameters, and the selection (which always wins). */
export const selectionActionParameters = (action: SelectionBarAction, entries: SelectionEntry[]): Record<string, unknown> =>
    ({ ...(action.parameters ?? {}), _selection: entries })

/** A selection action's question with `{count}` as the number of cells selected. */
export const selectionConfirmationMessage = (message: string | null | undefined, count: number): string | undefined =>
    message == null ? undefined : message.split('{count}').join(String(count))
