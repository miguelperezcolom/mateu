// The pure model of a MatrixGrid's selection and batch editing (wave 2: month × day strip, matrix
// editor, spreadsheet grid) — the port of libs/mateu `infra/ui/matrixModel.ts` (the REFERENCE), held
// to the same corpora (conformance/client/matrix-selection.json, matrix-editing.json) by
// test-conformance.mjs. Names carry a `matrix` prefix: every module of the bridge falls into ONE scope.
//
// Selection is a set of cells plus an anchor:
// - `none` selects nothing;
// - `cell` — a click selects one cell, Ctrl/⌘+click (and Shift+click) toggles one more;
// - `range` — Shift+click (or a drag) selects the RECTANGLE between the anchor and the cell;
// - `rowRange` — Shift+click (or a drag) selects in READING ORDER from the anchor to the cell,
//   wrapping across rows (a date range on a month × day strip).
// A disabled cell (31 February) is never selected and a click on it changes nothing.
import { evaluateExpression } from './rules.mjs'

const MATRIX_SEP = '\u0000'
/** The key of a cell in a selection's set. */
export const matrixCellKey = (rowId, columnId) => `${rowId}${MATRIX_SEP}${columnId}`
export const matrixRefOf = (key) => { const i = key.indexOf(MATRIX_SEP); return { rowId: key.slice(0, i), columnId: key.slice(i + 1) } }

export const matrixEmptySelection = () => ({ cells: new Set() })

export const matrixSelectionModeOf = (mode) =>
  (mode === 'cell' || mode === 'range' || mode === 'rowRange' ? mode : 'none')

const matrixSelectable = (shape, cell) =>
  shape.rows.includes(cell.rowId) && shape.columns.includes(cell.columnId)
  && !(shape.disabled && shape.disabled.has(matrixCellKey(cell.rowId, cell.columnId)))

const matrixKeep = (shape, keys) => {
  const out = new Set()
  for (const k of keys) if (matrixSelectable(shape, matrixRefOf(k))) out.add(k)
  return out
}

/** A plain click: the cell alone (its anchor). */
export function matrixSelectClick(shape, mode, state, cell) {
  if (matrixSelectionModeOf(mode) === 'none') return matrixEmptySelection()
  if (!matrixSelectable(shape, cell)) return state
  return { cells: new Set([matrixCellKey(cell.rowId, cell.columnId)]), anchor: cell }
}

/** Ctrl/⌘+click: toggles the cell, which becomes the anchor. */
export function matrixSelectToggle(shape, mode, state, cell) {
  if (matrixSelectionModeOf(mode) === 'none') return matrixEmptySelection()
  if (!matrixSelectable(shape, cell)) return state
  const key = matrixCellKey(cell.rowId, cell.columnId)
  const cells = new Set(state.cells)
  if (cells.has(key)) cells.delete(key); else cells.add(key)
  return { cells, anchor: cell }
}

/** The cells between two, as a rectangle (`range`) or in reading order (`rowRange`). */
export function matrixCellsBetween(shape, mode, a, b) {
  const r1 = shape.rows.indexOf(a.rowId), r2 = shape.rows.indexOf(b.rowId)
  const c1 = shape.columns.indexOf(a.columnId), c2 = shape.columns.indexOf(b.columnId)
  if (r1 < 0 || r2 < 0 || c1 < 0 || c2 < 0) return []
  const out = []
  if (mode === 'range') {
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
      for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) out.push(matrixCellKey(shape.rows[r], shape.columns[c]))
    }
    return out
  }
  const width = shape.columns.length
  const p1 = r1 * width + c1, p2 = r2 * width + c2
  for (let p = Math.min(p1, p2); p <= Math.max(p1, p2); p++) out.push(matrixCellKey(shape.rows[Math.floor(p / width)], shape.columns[p % width]))
  return out
}

/** Shift+click: from the anchor to the cell (a range mode), else a toggle. The anchor stays. */
export function matrixSelectExtend(shape, mode, state, cell) {
  const m = matrixSelectionModeOf(mode)
  if (m === 'none') return matrixEmptySelection()
  if (m === 'cell') return matrixSelectToggle(shape, m, state, cell)
  if (!state.anchor) return matrixSelectClick(shape, m, state, cell)
  if (!shape.rows.includes(cell.rowId) || !shape.columns.includes(cell.columnId)) return state
  return { cells: matrixKeep(shape, matrixCellsBetween(shape, m, state.anchor, cell)), anchor: state.anchor }
}

/** A drag from one cell to another: a click on the first, extended to the second. */
export function matrixSelectDrag(shape, mode, state, from, to) {
  const m = matrixSelectionModeOf(mode)
  if (m === 'cell') return matrixSelectClick(shape, m, state, from)
  return matrixSelectExtend(shape, m, matrixSelectClick(shape, m, state, from), to)
}

/** The selection as it travels: rows in display order, columns in column order, empty rows left out. */
export function matrixSelectionEntries(shape, state) {
  const out = []
  for (const rowId of shape.rows) {
    const columnIds = shape.columns.filter((c) => state.cells.has(matrixCellKey(rowId, c))
      && !(shape.disabled && shape.disabled.has(matrixCellKey(rowId, c))))
    if (columnIds.length) out.push({ rowId, columnIds })
  }
  return out
}

/** A selection read back from `<gridId>_selection` (a reload keeps it). */
export function matrixSelectionFromEntries(entries) {
  const cells = new Set()
  if (Array.isArray(entries)) {
    for (const e of entries) {
      const rowId = e && e.rowId
      const cols = e && e.columnIds
      if (typeof rowId === 'string' && Array.isArray(cols)) for (const c of cols) if (typeof c === 'string') cells.add(matrixCellKey(rowId, c))
    }
  }
  return { cells }
}

export const matrixSelectedCount = (entries) => (entries || []).reduce((n, e) => n + e.columnIds.length, 0)

// ── editing ────────────────────────────────────────────────────────────────────────────────────

const MATRIX_INTEGER = /^-?\d+$/
// `12,5` is 12.5; exactly three digits after the comma may be thousands: not guessed
/** A number as a cell shows it (libs drawnNumber): from 10,000 on, with the locale's thousands
 *  marks. What is typed, sent and held stays the bare number. */
export const matrixDrawnNumber = (value, editor, locale) => {
  if ((!editor || (editor.type !== 'integer' && editor.type !== 'number')) || !/^-?[1-9]\d{4,14}(\.\d{1,6})?$/.test(value)) return value
  const decimals = (value.split('.')[1] || '').length
  try {
    return new Intl.NumberFormat(locale || undefined, { useGrouping: true, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Number(value))
  } catch (e) { return value }
}

const MATRIX_DECIMAL_COMMA = /^(-?\d*),(\d{1,2}|\d{4,})$/
const MATRIX_NUMBER = /^-?(\d+(\.\d*)?|\.\d+)$/

/**
 * Whether a typed value is accepted by the cell's editor, and the value it stores (trimmed).
 * Blank clears the cell. `integer` takes whole numbers, `number` decimals with a dot; `min`/`max`
 * bound both. Anything else (`text`, no editor) takes the text as typed.
 */
/** A number typed with a decimal comma, which JET would read as thousands (12,5 → 125). */
export const matrixDecimalComma = (text) => typeof text === 'string' && MATRIX_DECIMAL_COMMA.test(text.trim())

export function matrixAcceptValue(editor, raw) {
  const typed = String(raw == null ? '' : raw).trim()
  if (typed === '') return { ok: true, value: typed }
  const type = (editor && editor.type) || 'text'
  if (type !== 'integer' && type !== 'number') return { ok: true, value: typed }
  const value = type === 'number' ? typed.replace(MATRIX_DECIMAL_COMMA, '$1.$2') : typed
  if (!(type === 'integer' ? MATRIX_INTEGER : MATRIX_NUMBER).test(value)) return { ok: false, value }
  const n = Number(value)
  if (editor.min != null && n < editor.min) return { ok: false, value }
  if (editor.max != null && n > editor.max) return { ok: false, value }
  return { ok: true, value }
}

/** The editor of a cell: its column's, else its row's. */
export const matrixEditorOf = (row, column) => (column && column.editor) || (row && row.editor) || null

/** A cell can be edited when its row is editable and neither it nor its column is disabled or past. */
export function matrixIsEditableCell(rows, columns, rowIndex, columnIndex) {
  const row = rows[rowIndex], column = columns[columnIndex]
  if (!row || !column || !row.editable || column.past) return false
  const cell = (row.cells || [])[columnIndex]
  return !(cell && cell.disabled) && !(cell && cell.past)
}

/** Records one edit; an edit back to the server's value removes it (nothing left to save). */
export function matrixWithEdit(edits, rowId, columnId, value, original) {
  const next = { ...(edits || {}), [rowId]: { ...((edits || {})[rowId] || {}) } }
  if (value === (original == null ? '' : original)) delete next[rowId][columnId]; else next[rowId][columnId] = value
  if (!Object.keys(next[rowId]).length) delete next[rowId]
  return next
}

/** Tab-separated text (a spreadsheet's clipboard) as rows of cells; a trailing line break is not a row. */
export function matrixParseTsv(text) {
  const lines = String(text == null ? '' : text).split(/\r?\n/)
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines.map((l) => l.split('\t'))
}

/** Where a paste starts: the selection's top-left, unless the keyboard has moved to a cell out of it. */
export function matrixPasteAnchor(selected, focus) {
  const first = selected[0]
  const inside = !focus || selected.some((e) => e.rowId === focus.rowId && e.columnIds.includes(focus.columnId))
  return first && inside ? { rowId: first.rowId, columnId: first.columnIds[0] } : focus
}

/**
 * Pastes clipboard text with its top-left at `anchor`, over the rows ON SCREEN (in order). A target
 * outside the grid, not editable, or whose value the editor refuses is skipped — its position
 * still counts, so the rest lands where the clipboard put it.
 */
export function matrixPasteEdits(rows, columns, anchor, text, edits, originalOf = () => '') {
  const r0 = rows.findIndex((r) => r.id === anchor.rowId)
  const c0 = columns.findIndex((c) => c.id === anchor.columnId)
  if (r0 < 0 || c0 < 0) return edits
  let next = edits
  matrixParseTsv(text).forEach((line, i) => line.forEach((raw, j) => {
    const r = r0 + i, c = c0 + j
    if (r >= rows.length || c >= columns.length || !matrixIsEditableCell(rows, columns, r, c)) return
    const accepted = matrixAcceptValue(matrixEditorOf(rows[r], columns[c]), raw)
    if (!accepted.ok) return
    next = matrixWithEdit(next, rows[r].id, columns[c].id, accepted.value, originalOf(r, c))
  }))
  return next
}

// ── tone rules ─────────────────────────────────────────────────────────────────────────────────

/** A cell's value as a tone rule sees it: a number when it reads as one, else the text. */
export function matrixRuleValueOf(value) {
  const v = String(value == null ? '' : value).trim()
  return MATRIX_NUMBER.test(v) ? Number(v) : v
}

/**
 * The tone the FIRST matching rule gives (`value`, `row`, `column` in scope), else the fallback —
 * evaluated live, so an edit that turns a number negative turns it red before anything is saved.
 * A rule that fails to evaluate does not match (Redwood's evaluator never throws).
 */
export function matrixToneByRules(rules, value, rowId, columnId, fallback = '') {
  for (const rule of rules || []) {
    if (!rule || !rule.when) continue
    if (evaluateExpression(rule.when, { value: matrixRuleValueOf(value), row: rowId, column: columnId })) return rule.tone == null ? fallback : rule.tone
  }
  return fallback
}

// ── row filter ─────────────────────────────────────────────────────────────────────────────────

/**
 * The rows a filter text keeps: those whose label or any attribute contains it (case-insensitive),
 * with their ancestors (to show where they are) and all their descendants. Blank text keeps all.
 */
export function matrixRowsMatchingFilter(rows, text) {
  const needle = String(text == null ? '' : text).trim().toLowerCase()
  const out = new Set()
  const addAll = (row) => { out.add(row.id); (row.children || []).forEach(addAll) }
  const visit = (row) => {
    const own = !needle || [row.label, ...Object.values(row.attributes || {})].some((v) => String(v == null ? '' : v).toLowerCase().includes(needle))
    if (own) { addAll(row); return true }
    let any = false
    for (const child of row.children || []) if (visit(child)) any = true
    if (any) out.add(row.id)
    return any
  }
  ;(rows || []).forEach(visit)
  return out
}
