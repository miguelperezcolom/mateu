import { collectFields } from './tree.mjs'
import { chromeLanguage, chromeText } from '../i18n.mjs'
import { evaluateExpression } from '../rules.mjs'
import { amountConverterOf, INTEGER_TYPES, NUMERIC_TYPES, numberConverterOf } from './rowEditor.mjs'
// Part of the Redwood core: the rows of a grid field edited in their cells (`inlineEditing`).

/**
 * The rows of a grid field edited in their cells, as every renderer handles them — the copy of
 * libs/mateu's gridRows.ts; the shared corpus conformance/client/grid-rows.json holds every copy
 * (web, React Native, IntelliJ, this one) to the same answers:
 *
 * - a row the user added ("+": it carries `_initial`, the defaults it came with) and left as it came
 *   is no row: it is not checked, and the server drops it on save;
 * - when a form action is refused, each cell shows the first of its column's rules it breaks — the
 *   field attribute `rowValidations`, whose conditions read the ROW as `state`;
 * - when the cells no longer fit side by side, every row becomes a stacked form of its own.
 */

/** The cells' constraints of a grid field (the field attribute the servers send them in). */
export function rowValidationsOf(field) {
  const attributes = field && field.attributes
  const entry = Array.isArray(attributes)
    ? (attributes.find((a) => a && a.key === 'rowValidations') || {}).value
    : (attributes || {}).rowValidations
  let value = entry
  if (typeof entry === 'string') {
    try { value = JSON.parse(entry) } catch (ignored) { value = undefined }
  }
  return Array.isArray(value) ? value.filter((v) => v && typeof v.condition === 'string') : []
}

const blank = (value) => value === null || value === undefined || value === false || value === 0
  || (typeof value === 'string' && value.trim() === '')
  || (Array.isArray(value) && value.length === 0)

/** Whether the user added `row` and filled nothing in: every value blank, zero, false or as it came. */
export function isBlankRow(row) {
  if (!row || typeof row !== 'object') return false
  const initial = row._initial
  if (!initial || typeof initial !== 'object') return false
  return Object.entries(row).every(([key, value]) => key.startsWith('_') || blank(value)
    || (key in initial && String(initial[key]) === String(value)))
}

/** The key a row's errors are filed under. */
export const rowKey = (row, index) => String(row && row._rowNumber != null ? row._rowNumber : index)

/**
 * The errors of `rows` under `validations`: `evaluate(condition, row)` reads a condition with the
 * row as `state` (one that cannot be read — undefined — is the server's to judge). Only rules of
 * the grid's columns count. → { cells: { rowKey: { column: message } }, texts: ["2 · Concept: …"] }
 */
export function rowErrors(rows, validations, columns, evaluate) {
  const out = { cells: {}, texts: [] }
  if (!Array.isArray(rows) || !(validations || []).length) return out
  const byId = new Map((columns || []).map((c) => [c.id, c]))
  rows.forEach((row, index) => {
    if (!row || typeof row !== 'object' || isBlankRow(row)) return
    for (const v of validations) {
      const column = byId.get(v.fieldId)
      if (!column) continue
      const key = rowKey(row, index)
      if (out.cells[key] && out.cells[key][v.fieldId] !== undefined) continue
      // A rule that cannot be evaluated, or answers nothing, does not fail the cell: only a falsy answer does.
      let failed = false
      try {
        const answer = evaluate(v.condition, row)
        failed = answer !== undefined && !answer
      } catch (ignored) {
        failed = false
      }
      if (!failed) continue
      out.cells[key] = { ...(out.cells[key] || {}), [v.fieldId]: v.message }
      out.texts.push(`${index + 1} · ${column.label || column.id}: ${v.message}`)
    }
  })
  return out
}

/** The narrowest each editor is still usable at, in rem. */
const EDITOR_REM = { boolean: 4, integer: 6, number: 7, time: 6.5, date: 9.5, datetime: 13, select: 8, lookup: 10, text: 9 }

/** How wide an editable column starts, in rem: its editor at its narrowest. */
export const editorWidthRem = (editorType) => EDITOR_REM[editorType || 'text'] || 9

/** Whether the rows are better as stacked forms at `width` px: their cells side by side need more. */
export function rowsStacked(width, columns, remPx = 16) {
  if (!width || width <= 0) return false
  return stackBelowPx(columns, remPx) > width
}

/** The width (px) under which the rows of `columns` stack. */
export function stackBelowPx(columns, remPx = 16) {
  const rem = (columns || []).reduce((sum, c) => sum + (c.editable ? (EDITOR_REM[c.editorType || 'text'] || 9) : 5), 3.5)
  return rem * remPx
}

/** The columns of a grid field as gridRows reads them (the wire wraps each in a component). */
export function rowColumnsOf(field) {
  return ((field && field.columns) || []).flatMap((c) => {
    const m = (c && c.metadata) || c
    if (m && m.type === 'GridGroupColumn') return rowColumnsOf({ columns: m.columns })
    return m && m.id ? [{ id: m.id, label: m.label, editable: !!m.editable, editorType: m.editorType, editorOptions: m.editorOptions, dataType: m.dataType, stereotype: m.stereotype, align: m.align }] : []
  })
}

/** Is the FormField a grid edited in its rows (and editable)? */
export const editedInRows = (field) => !!(field && field.inlineEditing && !field.readOnly && (field.columns || []).length)

/** The id of a cell's editor: `<field>#<row index>#<column>` (a11y.mjs marks it by it). */
export const cellIdOf = (fieldId, index, column) => fieldId + '#' + index + '#' + column

const CELL = /^(.+)#(\d+)#([^#]+)$/

/**
 * The atom of a grid edited in its rows: a header of labels, a row of editors per row (each with
 * its label, shown when the rows stack), a remove button per row, "+" under them. `stackBelow`: the
 * width (px) under which tables.mjs stacks the rows.
 */
export function rowsInPlaceAtomOf(field, rows, interp = (s) => s) {
  const fieldId = field.fieldId || field.id
  const columns = rowColumnsOf(field).filter((c) => !c.id.startsWith('_'))
  const list = Array.isArray(rows) ? rows : []
  return {
    isRowsInPlace: true,
    fieldId,
    label: interp(field.label || ''),
    stackBelow: String(Math.round(stackBelowPx(columns))),
    headers: columns.map((c) => ({ key: c.id, label: interp(c.label || c.id), cls: numClass(c), style: 'min-width:' + (c.editable ? editorWidthRem(c.editorType) : 5) + 'rem' })),
    rows: list.map((row, index) => ({
      key: rowKey(row, index),
      fieldId,
      number: String(index + 1),
      // '' = its rows stay (@NotDeletable on the list)
      removeActionId: field.rowsNotDeletable ? '' : fieldId + '_remove',
      removeLabel: chromeText('remove') + ' ' + (index + 1),
      cells: columns.map((c) => cellOf(fieldId, row, index, c, interp)),
    })),
    isEmpty: list.length === 0,
    emptyText: emptyTextOf(interp(field.label || '')),
    addActionId: field.rowsNotCreatable ? '' : fieldId + '_add',
    addLabel: chromeText('addRow'),
  }
}

const isInteger = (c) => c.editorType === 'integer' || (!c.editable && !!INTEGER_TYPES[c.dataType])
const isDecimal = (c) => !isInteger(c) && (c.editorType === 'number' || (!c.editable && (c.stereotype === 'money' || !!NUMERIC_TYPES[c.dataType])))
// where a column's figures go: the end edge, for numbers and for whatever declares it
const numClass = (c) => (isDecimal(c) || isInteger(c) || c.align === 'end' ? 'mateu-num' : '')

/** A number of the grid as it reads: at least two decimals (24.90 under 996.00), a whole one ungrouped. */
function numberText(value, whole) {
  const n = Number(value)
  if (Number.isNaN(n)) return String(value)
  return new Intl.NumberFormat(undefined, whole ? { useGrouping: false, maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 10 }).format(n)
}

function cellOf(fieldId, row, index, c, interp) {
  const raw = row ? row[c.id] : null
  const value = raw && typeof raw === 'object' && 'value' in raw ? raw.value : raw
  const type = c.editable ? (c.editorType || 'text') : ''
  const options = (c.editorOptions || []).map((o) => ({ value: o.value, label: o.label == null ? String(o.value) : o.label }))
  return {
    fieldId: cellIdOf(fieldId, index, c.id),
    column: c.id,
    cls: numClass(c),
    converter: type === 'integer' ? numberConverterOf('integer') : type === 'number' ? amountConverterOf() : null,
    label: interp(c.label || c.id),
    readonly: !c.editable,
    isInRowText: type === 'text' || type === 'lookup' || type === 'time' || type === 'datetime',
    isInRowNumber: type === 'integer' || type === 'number',
    isInRowBoolean: type === 'boolean',
    isInRowDate: type === 'date',
    isInRowSelect: type === 'select' && options.length > 0,
    isInRowValue: !c.editable,
    options,
    value: type === 'boolean' ? !!value
      : (value == null || value === '' ? null : (type === 'integer' || type === 'number' ? Number(value) : (type ? String(value) : value))),
    text: value == null || value === '' ? '' : isDecimal(c) || isInteger(c) ? numberText(value, isInteger(c)) : String(value),
    messagesCustom: [],
  }
}

/** "No lines added yet." in the UI's language (the name lower-cased but in German and French —
 *  the rule of libs/mateu emptyGridText.ts). */
function emptyTextOf(name) {
  const lang = chromeLanguage()
  if (!name) return chromeText('noData')
  return chromeText('noRowsAddedYet', { name: lang === 'de' || lang === 'fr' ? name : name.toLocaleLowerCase(lang) })
}

/**
 * The edit of one cell of a grid edited in its rows (its editor's id is `<field>#<index>#<column>`)
 * as the field's new value — `{ fieldId, value: rows }`, the other rows and cells kept — or null
 * when the id is not such a cell.
 */
export function hostCellEditOf(cellId, draft, hostState, value) {
  const m = CELL.exec(String(cellId || ''))
  if (!m) return null
  const [, fieldId, idx, column] = m
  const source = draft && fieldId in draft ? draft[fieldId] : (hostState || {})[fieldId]
  if (!Array.isArray(source)) return null
  const index = Number(idx)
  if (index < 0 || index >= source.length) return null
  const rows = source.slice()
  rows[index] = { ...rows[index], [column]: value === '' ? null : value }
  return { fieldId, value: rows }
}

/**
 * A validated action's refusal on the grids edited in their rows of `tree` with `state`: the broken
 * cells to mark (their editors' ids) and each one's message. `only`: the action's fieldsToValidate.
 */
export function rowsRefusalOf(tree, state, only) {
  const restrict = Array.isArray(only) && only.length ? new Set(only) : null
  const missing = []
  const messages = {}
  for (const f of collectFields(tree || {})) {
    if (!editedInRows(f)) continue
    const fieldId = f.fieldId
    if (restrict && !restrict.has(fieldId)) continue
    const validations = rowValidationsOf(f)
    if (!validations.length) continue
    const rows = (state || {})[fieldId]
    const errors = rowErrors(rows, validations, rowColumnsOf(f), (condition, row) => evaluateExpression(condition, { state: row, data: {} }))
    ;(Array.isArray(rows) ? rows : []).forEach((row, index) => {
      const cells = errors.cells[rowKey(row, index)] || {}
      for (const [column, message] of Object.entries(cells)) {
        const id = cellIdOf(fieldId, index, column)
        missing.push(id)
        messages[id] = message
      }
    })
  }
  return { missing, messages }
}

// ── in the page (installed once by the shell, like tables.mjs installRowSelection) ──────────────

/** The width class of each grid edited in its rows: stacked rows under its data-stack-below px. */
export function stackRowsInPlace(host) {
  if (!host || !host.getAttribute) return
  const below = Number(host.getAttribute('data-stack-below')) || 0
  const width = host.getBoundingClientRect ? host.getBoundingClientRect().width : 0
  const stacked = width > 0 && below > width
  if (host.classList.contains('mateu-rows-stacked') !== stacked) host.classList.toggle('mateu-rows-stacked', stacked)
}

const firstControlOf = (el) => el && el.querySelector('input, textarea, [role="combobox"], [tabindex="0"]')

/** Whether every editor of a drawn row is empty (a row just added and left as it came). */
const rowLooksEmpty = (row) => [...row.querySelectorAll('input')].every((i) => i.type === 'checkbox' ? !i.checked : !String(i.value || '').trim() || String(i.value).trim() === '0')

/**
 * The page side of a grid edited in its rows: rows stack where the cells do not fit; "+" puts the
 * focus in the new row's first cell once it is drawn; Enter goes down the column (a new row after
 * the last, unless it is still empty); Escape puts back what the cell held (before it commits).
 */
export function installRowsInPlace(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuRowsInPlace) return
  doc.__mateuRowsInPlace = true
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : null)
  let pending = null
  const resize = win && win.ResizeObserver ? new win.ResizeObserver((entries) => entries.forEach((e) => stackRowsInPlace(e.target))) : null
  const watched = new WeakSet()
  const scan = () => {
    for (const host of doc.querySelectorAll('[data-rows-in-place]')) {
      if (!watched.has(host)) {
        watched.add(host)
        if (resize) resize.observe(host)
      }
      stackRowsInPlace(host)
      if (pending && host.getAttribute('data-rows-in-place') === pending.fieldId) {
        const rows = host.querySelectorAll('.mateu-rows-in-place-row')
        if (rows.length > pending.count) {
          // JET draws an editor's own input a moment after the row: try for a few frames
          const want = pending
          pending = null
          let tries = 20
          const focus = () => {
            const control = firstControlOf(rows[rows.length - 1])
            if (control) control.focus()
            else if (tries-- > 0 && win) win.requestAnimationFrame(focus)
            else if (!pending) pending = want
          }
          focus()
        }
      }
    }
  }
  if (win && win.MutationObserver && doc.body) new win.MutationObserver(scan).observe(doc.body, { childList: true, subtree: true })
  doc.addEventListener('click', (e) => {
    const add = e.target && e.target.closest && e.target.closest('.mateu-rows-in-place-add')
    const host = add && add.closest('[data-rows-in-place]')
    if (host) pending = { fieldId: host.getAttribute('data-rows-in-place'), count: host.querySelectorAll('.mateu-rows-in-place-row').length }
  }, true)
  doc.addEventListener('keydown', (e) => {
    const cell = e.target && e.target.closest && e.target.closest('.mateu-rows-in-place-cell[data-col]')
    if (!cell || e.isComposing) return
    const editor = cell.querySelector('[data-field-id]')
    if (e.key === 'Escape' && editor && typeof editor.reset === 'function' && editor.tagName !== 'OJ-SELECT-ONE') {
      editor.reset()
      return
    }
    if (e.key !== 'Enter' || (editor && (editor.tagName === 'OJ-SELECT-ONE' || editor.tagName === 'OJ-SWITCH'))) return
    const row = cell.closest('.mateu-rows-in-place-row')
    const host = cell.closest('[data-rows-in-place]')
    const rows = host ? [...host.querySelectorAll('.mateu-rows-in-place-row')] : []
    const at = rows.indexOf(row)
    if (at < 0) return
    // the cell commits on Enter itself (JET); the focus goes on once it has
    const column = cell.getAttribute('data-col')
    setTimeout(() => {
      if (at < rows.length - 1) {
        const next = rows[at + 1].querySelector(`.mateu-rows-in-place-cell[data-col="${column}"]`)
        const control = firstControlOf(next)
        if (control) control.focus()
      } else if (!rowLooksEmpty(row)) {
        const add = host.querySelector('.mateu-rows-in-place-add')
        if (add) add.click()
      }
    }, 0)
  }, true)
  scan()
}
