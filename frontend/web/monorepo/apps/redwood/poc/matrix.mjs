// MatrixGrid on oj-data-grid: the behaviour JET leaves to the application, installed once
// per document (like the tape chart's range or the action panels):
//   - collapsing/expanding a section or a parent row (sub-rows): the grid requests it
//     (ojExpandRequest/ojCollapseRequest) and here the KeySet of the FlattenedTreeDataProviderView is
//     changed; the state is saved in the panels store so it survives a re-projection;
//   - SELECTION: JET's own cell selection (selection-mode.cell="multiple": click, Shift/Ctrl+click,
//     drag, Shift+arrows) is translated to the model (matrixModel.mjs) per mode — `range` keeps the
//     rectangle, `rowRange` turns it into reading order, `cell` keeps the cells clicked — and drawn
//     back when the model says otherwise (a disabled cell, a reading-order run). The result travels
//     as `<id>_selection` in the owning context's state (a SEED: never dirty), feeds the "Selection"
//     bar (count, the selection actions with `_selection`, Clear) and runs `selectionActionId`;
//   - EDITING: which cells are edited is said by cell.editable (matrixAtomOf); when an edit ends
//     (ojBeforeEditEnd) the value is checked by the cell's editor (a refused one keeps the editor
//     open, aria-invalid) and, if it changed, goes out through editActionId (immediate) or into
//     `<id>_edits` (batch: dirty when the owner tracks it, the cell shown changed); Ctrl/⌘+V pastes
//     TSV in batch mode; tone rules follow the value while it is typed;
//   - the row filter re-feeds the grid with the rows it keeps; add column, selection actions and a
//     linking cell run their action. All actions with the owning surface (surfaces.mjs);
//   - LAYERS (3.4): a toggle per layer re-feeds the grid drawn for the layers shown (remembered per
//     grid in localStorage, no round trip); a layer's batch edits go to `<id>_edits_<layerId>`, an
//     immediate edit / cell action carries `_layer`, a selection travels with the real row ids; « / »
//     run windowActionId with `_direction` / `_windowStart` (matrixLayers.mjs).
import { runQuietly } from './busy.mjs'
import {
  HOST_ID, setPanelExpanded, matrixSectionKey, matrixDisplayRows, matrixShapeOf, matrixRangesOf, matrixFilteredData,
  matrixCellLookOf, matrixProviderFactory, withContextState, matrixSpecOf,
} from './reduceContexts.mjs'
import { withOverlayDirty, fieldEditLeavesUnsavedChanges } from './shellFlows.mjs'
import { surfaceAtomOf, surfaceOfNode } from './surfaces.mjs'
import { uiLocale, chromeText } from './i18n.mjs'
import { matrixDrawnNumber,
  matrixCellKey, matrixRefOf, matrixEmptySelection, matrixCellsBetween, matrixSelectionEntries, matrixSelectedCount,
  matrixAcceptValue, matrixDecimalComma, matrixEditorOf, matrixWithEdit, matrixPasteAnchor, matrixPasteEdits,
} from './matrixModel.mjs'
import {
  matrixToggleLayer, matrixEditsByLayer, matrixCellActionParameters, matrixSelectionOfRows, matrixWindowParameters,
  matrixWriteLayerChoice, matrixBrowserStorage, matrixLayerEditsKey,
} from './matrixLayers.mjs'

let matrixSink = null
/** Who runs the action (the shell reuses the Elements' sink). */
export function setMatrixActionSink(fn) { matrixSink = typeof fn === 'function' ? fn : null }

let matrixStateSink = null
/** Who writes `<id>_selection` / `<id>_edits` into the owning context's state: (surfaceId, key, value, dirty). */
export function setMatrixStateSink(fn) { matrixStateSink = typeof fn === 'function' ? fn : null }

/** The parameters of a cell's action. */
export const matrixCellParams = (rowId, columnId, value) => ({ _rowId: rowId, _columnId: columnId, _value: value })

/** Should the edit be launched? Only if it changed (an Enter without touching anything is not an edit). */
export const matrixEditChanged = (before, after) => String(before ?? '') !== String(after ?? '')

/**
 * Where a matrix's state entry lands and what it marks — pure, for the content page's
 * matrixStateChanged chain: the surface's context (an inline island) when it has one, else the top
 * overlay (a grid in a drawer), else the host. A batch edit (`dirty`) marks the overlay's own scope,
 * or the page when the owner tracks unsaved changes (the one rule, shellFlows.mjs); a selection
 * (`dirty` false) is a seed and marks nothing. → { reg, pageDirty }
 */
export function matrixStateWriteOf(reg, { surfaceId = '', key, value, dirty = false } = {}) {
  const contexts = (reg && reg.contexts) || {}
  const stack = (reg && reg.stack) || []
  if (!key) return { reg, pageDirty: false }
  let owner = HOST_ID
  let scope = 'host'
  if (surfaceId && contexts[surfaceId]) { owner = surfaceId; scope = 'island' } else if (stack.length && contexts[stack[stack.length - 1]]) {
    owner = stack[stack.length - 1]
    scope = 'overlay'
  }
  let next = withContextState(reg, owner, { [key]: value })
  let pageDirty = false
  if (dirty) {
    if (scope === 'overlay') next = withOverlayDirty(next, true)
    else pageDirty = fieldEditLeavesUnsavedChanges(next, scope === 'island' ? { islandId: owner } : {})
  }
  return { reg: next, pageDirty }
}

/**
 * JET's selection (ranges by index and key) → the model's cells for the mode: `range` = the
 * rectangles, `rowRange` = each range in reading order from its start to its end, `cell` = the cells
 * clicked (a range's two ends). Section rows and disabled cells never count. → { cells, anchor }
 */
export function matrixSelectionFromRanges(spec, displayRows, ranges, mode) {
  const shape = matrixShapeOf(spec, displayRows)
  const cells = new Set()
  let anchor
  const rowAt = (index, key) => {
    const byKey = key != null ? displayRows.find((r) => r.key === key) : null
    const r = byKey || displayRows[index]
    return r && !r.section ? r.rowId : null
  }
  const columnAt = (index, key) => {
    const i = key != null && /^c\d+$/.test(String(key)) ? Number(String(key).slice(1)) : index
    return shape.columns[i]
  }
  for (const range of ranges || []) {
    if (!range) continue
    const si = range.startIndex || {}, ei = range.endIndex || range.startIndex || {}
    const sk = range.startKey || {}, ek = range.endKey || range.startKey || {}
    const start = { rowId: rowAt(si.row, sk.row), columnId: columnAt(si.column, sk.column) }
    const end = { rowId: rowAt(ei.row, ek.row), columnId: columnAt(ei.column, ek.column) }
    if (mode === 'range') {
      // the rectangle by DISPLAY index (section rows inside it are skipped)
      const r1 = displayRows.findIndex((r) => r.key === (sk.row != null ? sk.row : (displayRows[si.row] || {}).key))
      const r2 = displayRows.findIndex((r) => r.key === (ek.row != null ? ek.row : (displayRows[ei.row] || {}).key))
      const c1 = shape.columns.indexOf(start.columnId), c2 = shape.columns.indexOf(end.columnId)
      if (r1 < 0 || r2 < 0 || c1 < 0 || c2 < 0) continue
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
        if (displayRows[r].section) continue
        for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) cells.add(matrixCellKey(displayRows[r].rowId, shape.columns[c]))
      }
    } else if (mode === 'rowRange') {
      if (!start.rowId || !end.rowId || !start.columnId || !end.columnId) continue
      for (const k of matrixCellsBetween(shape, 'rowRange', start, end)) cells.add(k)
    } else if (mode === 'cell') {
      if (start.rowId && start.columnId) cells.add(matrixCellKey(start.rowId, start.columnId))
      if (end.rowId && end.columnId) cells.add(matrixCellKey(end.rowId, end.columnId))
    }
    if (start.rowId && start.columnId) anchor = start
  }
  for (const k of [...cells]) {
    const ref = matrixRefOf(k)
    if (!shape.rows.includes(ref.rowId) || shape.disabled.has(k)) cells.delete(k)
  }
  return { cells, anchor }
}

const gridOf = (el) => (el && el.closest ? el.closest('oj-data-grid.mateu-matrix') : null)
const matrixBoxOf = (el) => (el && el.closest ? el.closest('.mateu-matrix-box') : null)
const matrixGridInBox = (el) => {
  const box = matrixBoxOf(el)
  return box ? box.querySelector('oj-data-grid.mateu-matrix') : null
}
const rowKeyOf = (detail) => detail && detail.item && detail.item.metadata && detail.item.metadata.rowItem
  && detail.item.metadata.rowItem.metadata && detail.item.metadata.rowItem.metadata.key

/** The grid's live state: hung off its provider (a re-projection brings a new provider = a fresh one). */
function matrixRuntimeOf(grid) {
  const st = grid && grid.data && grid.data.__mateu
  if (!st || !st.spec) return null
  if (!st.rt) {
    const spec = st.spec
    const nodes = new Map()
    const walk = (list) => (list || []).forEach((n) => { nodes.set(n.id, n); walk(n.children) })
    walk(spec.data)
    st.rt = { spec, nodes, expanded: new Set(spec.expanded), data: spec.data, edits: spec.edits || {},
      selection: spec.initialSelection || matrixEmptySelection(), drawn: null,
      layerState: { ...(spec.layerState || {}) } }
  }
  return st.rt
}

const matrixDisplayRowsOf = (rt) => matrixDisplayRows(rt.data, (k) => rt.expanded.has(k))

/** The cell object of (rowId, columnId) — the SAME object the grid's template renders. */
function matrixLiveCellOf(rt, rowId, columnId) {
  const node = rt.nodes.get(rt.spec.keyOfRow[rowId])
  const i = rt.spec.columns.findIndex((c) => c.id === columnId)
  return node && i >= 0 ? node['c' + i] : null
}

const matrixSurfaceOfGrid = (grid) => surfaceOfNode(grid)

// ── selection ──────────────────────────────────────────────────────────────────────────────────

const sameMatrixRanges = (a, b) => JSON.stringify((a || []).map((r) => [r.startKey, r.endKey]))
  === JSON.stringify((b || []).map((r) => [r.startKey, r.endKey]))

/** The selection over the rows drawn (a layered grid's sub-rows have ids of their own). */
function matrixDrawnEntriesOf(rt) {
  return matrixSelectionEntries(matrixShapeOf(rt.spec, matrixDisplayRowsOf(rt)), rt.selection)
}

/** The selection as it travels: the real row ids (sub-rows of a layered grid merge into their row). */
function matrixEntriesOf(rt) {
  const drawn = matrixDrawnEntriesOf(rt)
  return rt.spec.layered ? matrixSelectionOfRows(rt.spec.refs, drawn) : drawn
}

/** The "Selection" bar follows the selection: shown while something is selected, with its count. */
function paintMatrixSelectionBar(grid, count) {
  const box = matrixBoxOf(grid)
  const bar = box && box.querySelector('[data-mx-selbar]')
  if (!bar) return
  if (count > 0) bar.removeAttribute('hidden'); else bar.setAttribute('hidden', '')
  const text = bar.querySelector('[data-mx-selcount]')
  if (text) text.textContent = chromeText('matrixSelected', { count })
}

/** Draws the model's selection on the grid (when JET's differs) and tells whoever listens. */
function paintMatrixSelection(grid, rt, { announce = true } = {}) {
  const displayRows = matrixDisplayRowsOf(rt)
  const desired = matrixRangesOf(displayRows, rt.spec.columns.map((c) => c.id), rt.selection.cells)
  if (!sameMatrixRanges(desired, grid.selection)) {
    rt.drawn = desired
    grid.selection = desired
  }
  const drawnEntries = matrixSelectionEntries(matrixShapeOf(rt.spec, displayRows), rt.selection)
  const entries = rt.spec.layered ? matrixSelectionOfRows(rt.spec.refs, drawnEntries) : drawnEntries
  paintMatrixSelectionBar(grid, matrixSelectedCount(entries))
  if (!announce) return
  if (matrixStateSink) matrixStateSink(matrixSurfaceOfGrid(grid), rt.spec.selectionKey, entries, false)
  if (rt.spec.selectionActionId && matrixSink) {
    // it does not hold the page: a double click opens the cell
    runQuietly(rt.spec.selectionActionId)
    matrixSink(rt.spec.selectionActionId, { _selection: entries }, surfaceAtomOf(grid))
  }
}

function clearMatrixSelection(grid, rt) {
  if (!rt.selection.cells.size) return
  rt.selection = matrixEmptySelection()
  paintMatrixSelection(grid, rt)
}

// ── editing ────────────────────────────────────────────────────────────────────────────────────

const MATRIX_OWN_CLASSES = /^mateu-matrix-/
/** Swaps our classes on a rendered cell, keeping JET's own. */
function swapMatrixClasses(el, cls) {
  if (!el || !el.classList) return
  for (const c of [...el.classList]) if (MATRIX_OWN_CLASSES.test(c)) el.classList.remove(c)
  for (const c of String(cls || '').split(/\s+/)) if (c) el.classList.add(c)
}

/** The rendered value span of a cell (JET renders only what is in view: null otherwise). */
function matrixCellSpanOf(grid, rowId, columnId) {
  for (const span of grid.querySelectorAll('.mateu-matrix-value')) {
    if (span.getAttribute('data-mx-row') === rowId && span.getAttribute('data-mx-col') === columnId) return span
  }
  return null
}

const matrixGridCellOf = (span) => (span && span.closest ? (span.closest('[role="gridcell"]') || span.closest('.oj-datagrid-cell')) : null)

/** Repaints one cell after its value changed (the object the template reads is updated too, so a
 *  later render by JET — scrolling back to it — shows the same). */
function repaintMatrixCell(grid, cell) {
  const span = matrixCellSpanOf(grid, cell.rowId, cell.columnId)
  if (!span) return
  span.setAttribute('aria-label', cell.label)
  const text = span.querySelector('.mateu-matrix-text')
  if (text) text.textContent = cell.d
  swapMatrixClasses(matrixGridCellOf(span), cell.cls)
}

function refreshMatrixCell(rt, cell) {
  const row = rt.edits[cell.rowId]
  cell.changed = !!(row && Object.prototype.hasOwnProperty.call(row, cell.columnId))
  cell.v = cell.changed ? String(row[cell.columnId]) : cell.original
  cell.num = cell.v === '' || isNaN(Number(cell.v)) ? null : Number(cell.v)
  cell.d = cell.editable ? matrixDrawnNumber(cell.v, { type: cell.editorType }, uiLocale()) : cell.v
  Object.assign(cell, matrixCellLookOf(cell, rt.spec.toneRules))
}

/** New batch edits: the cells that changed are repainted and `<id>_edits` goes to the owner (dirty). */
function matrixEditsChanged(grid, rt, next) {
  const before = rt.edits
  rt.edits = next
  const touched = new Set()
  for (const src of [before, next]) {
    for (const rowId of Object.keys(src || {})) for (const columnId of Object.keys(src[rowId] || {})) touched.add(matrixCellKey(rowId, columnId))
  }
  for (const k of touched) {
    const ref = matrixRefOf(k)
    const cell = matrixLiveCellOf(rt, ref.rowId, ref.columnId)
    if (!cell) continue
    const was = cell.v
    refreshMatrixCell(rt, cell)
    if (was !== cell.v || cell.changed !== !!(before[ref.rowId] && ref.columnId in before[ref.rowId])) repaintMatrixCell(grid, cell)
  }
  if (!matrixStateSink) return
  if (!rt.spec.layered) { matrixStateSink(matrixSurfaceOfGrid(grid), rt.spec.editsKey, next, true); return }
  for (const [key, value] of matrixLayerEditWrites(rt.spec.stateId, rt.spec.refs, before, next, rt.layerState)) {
    rt.layerState[key] = value
    matrixStateSink(matrixSurfaceOfGrid(grid), key, value, true)
  }
}

/**
 * The state writes of a layered grid's edit (pure): drawn edits back by layer, each layer that
 * changed merged into what its `<id>_edits_<layerId>` held (rows not drawn now keep their edits).
 * → [[key, value]]
 */
export function matrixLayerEditWrites(stateId, refs, before, next, stored = {}) {
  const was = matrixEditsByLayer(refs, before)
  const out = []
  for (const [layerId, edits] of Object.entries(matrixEditsByLayer(refs, next))) {
    if (JSON.stringify(edits) === JSON.stringify(was[layerId])) continue
    const key = matrixLayerEditsKey(stateId, layerId)
    const merged = { ...(stored[key] && typeof stored[key] === 'object' ? stored[key] : {}) }
    for (const rowId of Object.keys(was[layerId] || {})) delete merged[rowId]
    Object.assign(merged, edits)
    out.push([key, merged])
  }
  return out
}

/**
 * Draws the grid again for other layers: the spec is rebuilt from the wire with the edits and the
 * selection the grid holds now, and fed to the grid (like the row filter). → the new spec
 */
function matrixShowLayers(grid, rt, visible) {
  const state = { ...rt.spec.state, ...rt.layerState }
  if (rt.spec.batch && !rt.spec.layered) state[rt.spec.editsKey] = rt.edits
  state[rt.spec.selectionKey] = matrixEntriesOf(rt)
  const spec = matrixSpecOf(rt.spec.wire, rt.spec.stateId, state, { visible })
  if (!matrixProviderFactory) return spec
  const provider = matrixProviderFactory(spec)
  grid.data = provider
  const box = matrixBoxOf(grid)
  for (const btn of box ? box.querySelectorAll('[data-mx-layer]') : []) {
    const on = visible.includes(btn.getAttribute('data-mx-layer'))
    btn.setAttribute('aria-pressed', on ? 'true' : 'false')
    if (on && visible.length === 1) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled')
    btn.classList.toggle('mateu-matrix-layer-on', on)
  }
  const fresh = matrixRuntimeOf(grid)
  if (fresh) paintMatrixSelection(grid, fresh, { announce: false })
  return spec
}

/** What the editor holds, as text: a numeric editor JET already refused → null (refused). */
function matrixTypedValueOf(input) {
  const numeric = input.getAttribute('data-mx-numeric') === 'true'
  if (numeric && matrixDecimalComma(input.rawValue)) return input.rawValue
  if (numeric && typeof input.valid === 'string' && input.valid.indexOf('invalid') === 0) return null
  if (numeric && typeof input.value === 'number') return String(input.value)
  if (input.rawValue != null) return String(input.rawValue)
  return input.value == null ? '' : String(input.value)
}

/** The rows on screen as the paste sees them (EditableRow: id, editable, editor, wire cells). */
function matrixEditableRowsOf(rt) {
  const byId = new Map(rt.spec.rows.map((r) => [r.id, r]))
  return matrixDisplayRowsOf(rt).filter((r) => !r.section).map((r) => byId.get(r.rowId)).filter(Boolean)
    .map((r) => ({ ...r, cells: r.cells.map((c, i) => ({ ...(c || {}), past: !!((c && c.past) || (rt.spec.columns[i] && rt.spec.columns[i].past)) })) }))
}

/** The paste's top-left: the selection's, unless the keyboard has moved to a cell out of it. */
function matrixPasteAnchorOf(grid, rt) {
  const keys = grid.currentCell && grid.currentCell.keys
  const node = keys && rt.nodes.get(keys.row)
  const i = keys && /^c\d+$/.test(String(keys.column)) ? Number(String(keys.column).slice(1)) : -1
  const focus = node && node._rowId != null && rt.spec.columns[i] ? { rowId: node._rowId, columnId: rt.spec.columns[i].id } : null
  return matrixPasteAnchor(matrixDrawnEntriesOf(rt), focus)
}

// ── installation ───────────────────────────────────────────────────────────────────────────────

export function installMatrixGrids(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuMatrixGrids) return
  doc.__mateuMatrixGrids = true
  const toggle = (expand) => (e) => {
    const grid = gridOf(e.target)
    const state = grid && grid.data && grid.data.__mateu
    const key = rowKeyOf(e.detail)
    if (!state || key == null) return
    state.expanded = expand ? state.expanded.add([key]) : state.expanded.delete([key])
    state.flat.setExpanded(state.expanded)
    if (String(key).startsWith('§')) setPanelExpanded(matrixSectionKey(grid.dataset.matrixId, String(key).slice(1)), expand)
    const rt = matrixRuntimeOf(grid)
    if (!rt) return
    if (expand) rt.expanded.add(key); else rt.expanded.delete(key)
    const node = rt.nodes.get(key)
    if (node && node._rowId != null) setPanelExpanded(matrixSectionKey(grid.dataset.matrixId, 'row:' + node._rowId), expand)
    // the rows below moved: the selection is drawn again at its new places
    if (rt.selection.cells.size) paintMatrixSelection(grid, rt, { announce: false })
  }
  doc.addEventListener('ojExpandRequest', toggle(true), true)
  doc.addEventListener('ojCollapseRequest', toggle(false), true)

  // JET's cell selection → the model
  doc.addEventListener('selectionChanged', (e) => {
    const grid = e.target && e.target.matches && e.target.matches('oj-data-grid.mateu-matrix') ? e.target : null
    const rt = matrixRuntimeOf(grid)
    if (!rt || rt.spec.selection === 'none') return
    const ranges = (e.detail && e.detail.value) || grid.selection || []
    // our own drawing coming back
    if (rt.drawn && sameMatrixRanges(ranges, rt.drawn)) return
    const next = matrixSelectionFromRanges(rt.spec, matrixDisplayRowsOf(rt), ranges, rt.spec.selection)
    rt.selection = { cells: next.cells, anchor: next.anchor }
    paintMatrixSelection(grid, rt)
  }, true)

  doc.addEventListener('ojBeforeEditEnd', (e) => {
    const grid = gridOf(e.target)
    if (!grid) return
    const input = grid.querySelector('[data-mx-edit]')
    if (!input) return
    if (e.detail && e.detail.cancelEdit) return
    const rowId = input.getAttribute('data-mx-row')
    const columnId = input.getAttribute('data-mx-col')
    const rt = matrixRuntimeOf(grid)
    const cell = rt ? matrixLiveCellOf(rt, rowId, columnId) : null
    const before = cell ? cell.v : input.getAttribute('data-mx-value')
    const typed = matrixTypedValueOf(input)
    const rowSpec = rt ? rt.spec.rows.find((r) => r.id === rowId) : null
    const colSpec = rt ? rt.spec.columns.find((c) => c.id === columnId) : null
    const accepted = typed == null ? { ok: false, value: '' } : matrixAcceptValue(matrixEditorOf(rowSpec, colSpec), typed)
    if (!accepted.ok) {
      // a refused value keeps the editor open
      e.preventDefault()
      input.setAttribute('aria-invalid', 'true')
      return
    }
    input.removeAttribute('aria-invalid')
    if (!matrixEditChanged(before, accepted.value)) return
    if (rt && rt.spec.batch && cell) {
      matrixEditsChanged(grid, rt, matrixWithEdit(rt.edits, rowId, columnId, accepted.value, cell.original))
      return
    }
    if (!matrixSink || !grid.dataset.editAction) return
    matrixSink(grid.dataset.editAction, matrixCellActionParameters(rt ? rt.spec.refs : {}, rowId, columnId, accepted.value), surfaceAtomOf(grid))
  }, true)

  // the tone rules follow the value while it is typed; the row filter follows its box
  doc.addEventListener('rawValueChanged', (e) => {
    const target = e.target
    if (!target || !target.getAttribute) return
    if (target.hasAttribute('data-mx-filter')) {
      const grid = matrixGridInBox(target)
      const rt = matrixRuntimeOf(grid)
      if (!rt) return
      const text = e.detail && e.detail.value != null ? e.detail.value : target.rawValue
      rt.data = matrixFilteredData(rt.spec, text)
      if (matrixProviderFactory) {
        const provider = matrixProviderFactory({ ...rt.spec, data: rt.data, expanded: [...rt.expanded] })
        if (provider && provider.__mateu) { provider.__mateu.rt = rt; provider.__mateu.spec = rt.spec }
        grid.data = provider
      }
      paintMatrixSelection(grid, rt, { announce: false })
      return
    }
    if (!target.hasAttribute('data-mx-edit')) return
    const grid = gridOf(target)
    const rt = matrixRuntimeOf(grid)
    const cell = rt && matrixLiveCellOf(rt, target.getAttribute('data-mx-row'), target.getAttribute('data-mx-col'))
    if (!cell || !rt.spec.toneRules.length) return
    const raw = e.detail && e.detail.value != null ? e.detail.value : target.rawValue
    const look = matrixCellLookOf({ ...cell, v: String(raw == null ? '' : raw) }, rt.spec.toneRules)
    swapMatrixClasses(matrixGridCellOf(target), look.cls)
  }, true)

  // Ctrl/⌘+V in batch mode: TSV from the selection's top-left (or the focused cell)
  doc.addEventListener('paste', (e) => {
    const grid = gridOf(e.target)
    const rt = matrixRuntimeOf(grid)
    if (!rt || !rt.spec.batch) return
    if (e.target.closest && e.target.closest('[data-mx-edit]')) return
    const text = e.clipboardData && e.clipboardData.getData ? e.clipboardData.getData('text/plain') : ''
    const anchor = matrixPasteAnchorOf(grid, rt)
    if (!text || !anchor) return
    e.preventDefault()
    const rows = matrixEditableRowsOf(rt)
    const originalOf = (r, c) => {
      const cell = matrixLiveCellOf(rt, rows[r].id, rt.spec.columns[c].id)
      return cell ? cell.original : ''
    }
    const next = matrixPasteEdits(rows, rt.spec.columns, anchor, text, rt.edits, originalOf)
    if (next !== rt.edits) matrixEditsChanged(grid, rt, next)
  }, true)

  // Escape clears the selection (never while a cell is being edited)
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    const grid = gridOf(e.target)
    const rt = matrixRuntimeOf(grid)
    if (!rt || (e.target.closest && e.target.closest('[data-mx-edit]')) || grid.querySelector('[data-mx-edit]')) return
    clearMatrixSelection(grid, rt)
  }, true)

  // the buttons of the bars: a selection action (with `_selection`), Clear selection, add column
  doc.addEventListener('ojAction', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-mx-sel-action], [data-mx-clear], [data-mx-add-column]') : null
    if (!btn) return
    const grid = matrixGridInBox(btn)
    if (btn.hasAttribute('data-mx-add-column')) {
      if (matrixSink) matrixSink(btn.getAttribute('data-mx-add-column'), {}, surfaceAtomOf(grid || btn))
      return
    }
    const rt = matrixRuntimeOf(grid)
    if (!rt) return
    if (btn.hasAttribute('data-mx-clear')) { clearMatrixSelection(grid, rt); return }
    const declared = (rt.spec.selectionActions || [])[Number(btn.getAttribute('data-mx-sel-index'))]
    const extra = declared && declared.parameters ? declared.parameters : {}
    if (matrixSink) matrixSink(btn.getAttribute('data-mx-sel-action'), { ...extra, _selection: matrixEntriesOf(rt) }, surfaceAtomOf(grid))
  }, true)

  // a group's menu (it may be drawn in JET's popup layer, away from its grid): '<grid>|<index>'
  doc.addEventListener('ojMenuAction', (e) => {
    const menu = e.target && e.target.closest ? e.target.closest('[data-mx-sel-menu]') : null
    const value = e.detail && e.detail.selectedValue
    if (!menu || typeof value !== 'string' || value.indexOf('|') < 0) return
    const at = value.lastIndexOf('|')
    const grid = doc.getElementById(value.slice(0, at))
    const rt = matrixRuntimeOf(grid)
    const declared = rt && (rt.spec.selectionActions || [])[Number(value.slice(at + 1))]
    if (!declared || !matrixSink) return
    matrixSink(declared.actionId, { ...(declared.parameters || {}), _selection: matrixEntriesOf(rt) }, surfaceAtomOf(grid))
  }, true)

  doc.addEventListener('click', (e) => {
    const link = e.target && e.target.closest ? e.target.closest('[data-mx-link="true"]') : null
    const grid = gridOf(link)
    if (!link || !grid || !matrixSink || !grid.dataset.cellAction) return
    const rt = matrixRuntimeOf(grid)
    const cell = rt && matrixLiveCellOf(rt, link.getAttribute('data-mx-row'), link.getAttribute('data-mx-col'))
    matrixSink(grid.dataset.cellAction, matrixCellActionParameters(rt ? rt.spec.refs : {}, link.getAttribute('data-mx-row'),
      link.getAttribute('data-mx-col'), cell ? cell.v : link.textContent), surfaceAtomOf(grid))
  }, true)

  // the layer toggles (the last one shown stays) and the « / » of the date window
  doc.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-mx-layer], [data-mx-window]') : null
    if (!btn) return
    const grid = matrixGridInBox(btn)
    if (btn.hasAttribute('data-mx-window')) {
      const bar = btn.closest('[data-mx-window-start]')
      const windowStart = bar ? bar.getAttribute('data-mx-window-start') : ''
      if (matrixSink) matrixSink(btn.getAttribute('data-mx-window-action'), matrixWindowParameters({ windowStart }, btn.getAttribute('data-mx-window')), surfaceAtomOf(grid || btn))
      return
    }
    const rt = matrixRuntimeOf(grid)
    if (!rt) return
    const next = matrixToggleLayer(rt.spec.layers, rt.spec.visibleLayers, btn.getAttribute('data-mx-layer'))
    if (next === rt.spec.visibleLayers) return
    matrixWriteLayerChoice(matrixBrowserStorage(), rt.spec.stateId, next)
    matrixShowLayers(grid, rt, next)
  }, true)

  // what JET renders by itself (the row headers' disclosure icons) is named after each render of a
  // grid: watched per grid, synced once per frame (a disabled cell's aria-disabled is the template's)
  const win = doc.defaultView
  if (win && typeof win.MutationObserver === 'function' && typeof win.requestAnimationFrame === 'function') {
    const watched = new WeakSet()
    const watch = (grid) => {
      if (watched.has(grid)) return
      watched.add(grid)
      let pending = false
      const sync = () => { pending = false; syncMatrixDisclosures(grid) }
      const schedule = () => { if (!pending) { pending = true; win.requestAnimationFrame(sync) } }
      new win.MutationObserver(schedule).observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
      schedule()
    }
    const scan = (node) => {
      if (!node || node.nodeType !== 1) return
      if (node.matches && node.matches('oj-data-grid.mateu-matrix')) watch(node)
      else if (node.querySelectorAll && node.firstElementChild) for (const g of node.querySelectorAll('oj-data-grid.mateu-matrix')) watch(g)
    }
    new win.MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) scan(n)
    }).observe(doc.body || doc.documentElement, { childList: true, subtree: true })
    scan(doc.body)
  }
}

/**
 * JET's disclosure icon of a section or a parent row is a bare div ("Collapse" as its title): it is
 * exposed as the toggle it is — a button named after its row, with aria-expanded — so a sub-row
 * group can be found, folded and announced (JET's click on it still does the folding).
 */
export function syncMatrixDisclosures(grid) {
  for (const icon of grid.querySelectorAll('.oj-datagrid-disclosure-icon')) {
    const header = icon.parentElement
    const content = header && header.querySelector('.oj-datagrid-header-cell-content')
    const name = content ? String(content.textContent || '').trim() : ''
    const expanded = !!icon.querySelector('.oj-datagrid-expanded-icon')
    if (icon.getAttribute('role') !== 'button') icon.setAttribute('role', 'button')
    if (name && icon.getAttribute('aria-label') !== name) icon.setAttribute('aria-label', name)
    if (icon.getAttribute('aria-expanded') !== String(expanded)) icon.setAttribute('aria-expanded', String(expanded))
  }
}

/**
 * Refreshes the grid that holds `provider` once it is on the page with a size (JET measures again on
 * refresh): the answer to a grid that measured itself while detached. Polls a few frames; a grid
 * that never gets a size (a closed tab) is left alone, and refreshes are capped per provider.
 */
export function matrixRefreshWhenLaidOut(provider, win = typeof window !== 'undefined' ? window : null) {
  const st = provider && provider.__mateu
  if (!st || !win || st.refreshing || (st.refreshes || 0) >= 3) return
  st.refreshing = true
  let frames = 0
  const tick = () => {
    const doc = win.document
    const grid = doc ? [...doc.querySelectorAll('oj-data-grid')].find((g) => g.data === provider) : null
    if (grid && grid.isConnected && grid.offsetWidth > 0 && grid.offsetHeight > 0 && typeof grid.refresh === 'function') {
      st.refreshing = false
      st.refreshes = (st.refreshes || 0) + 1
      grid.refresh()
      return
    }
    if (++frames > 600) { st.refreshing = false; return }
    win.requestAnimationFrame(tick)
  }
  win.requestAnimationFrame(tick)
}

