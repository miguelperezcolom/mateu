// The pure model of a MatrixGrid's LAYERS and date-window paging (3.4) — the port of libs/mateu
// `infra/ui/matrixLayers.ts` (the REFERENCE), held to the same corpus
// (conformance/client/matrix-layers.json) by test-conformance.mjs. Names carry a `matrix` prefix:
// every module of the bridge falls into ONE scope (layersOf → matrixLayersOf, …).
//
// A grid declares `layers`; each cell carries `values` by layer id (its plain `value` is the FIRST
// layer's when `values` does not name it). The USER picks the layers shown, in the browser:
// - one layer shown → the grid is drawn as before, each cell showing that layer's value;
// - several → each row is drawn as one sub-row per shown layer (`<row> · <layer>`), in the layers'
//   declared order; the row's own children follow its last sub-row.
// The matrix draws the grid matrixLayeredGrid returns with its ordinary code: the drawn rows have ids
// of their own, mapped back to (row, layer) by `refs`, so an edit says which layer changed (`_layer`
// in an immediate edit, `<gridId>_edits_<layerId>` in batch mode) and a selection names the real rows.

/** Separates a row id from a layer id in the id of a drawn sub-row (never sent to the server). */
export const MATRIX_LAYER_SEP = '\u001f'

/** The declared layers with an id, a repeated id keeping its first declaration. */
export const matrixLayersOf = (grid) => {
  const seen = new Set()
  return ((grid && grid.layers) || []).filter((l) => !!l && typeof l.id === 'string' && l.id !== '' && !seen.has(l.id) && !!seen.add(l.id))
}

/**
 * The layers shown: the user's stored choice (the ids it names that the grid declares, in the
 * declared order) when it names any; else the layers not `hidden`; else the first. Empty when the
 * grid has no layers.
 */
export const matrixVisibleLayers = (layers, stored) => {
  if (!layers.length) return []
  if (Array.isArray(stored)) {
    const chosen = layers.filter((l) => stored.includes(l.id)).map((l) => l.id)
    if (chosen.length) return chosen
  }
  const shown = layers.filter((l) => !l.hidden).map((l) => l.id)
  return shown.length ? shown : [layers[0].id]
}

/** Ticks or unticks a layer; the last one shown cannot be unticked. Declared order. */
export const matrixToggleLayer = (layers, visible, layerId) => {
  if (!layers.some((l) => l.id === layerId)) return visible
  const on = visible.includes(layerId)
  if (on && visible.length === 1) return visible
  return layers.filter((l) => (l.id === layerId ? !on : visible.includes(l.id))).map((l) => l.id)
}

/** A cell's value in a layer: its `values` entry, else (for the first layer) its plain value. */
export const matrixLayerValue = (cell, layerId, firstLayerId) => {
  const v = cell && cell.values ? cell.values[layerId] : undefined
  if (v !== undefined && v !== null) return String(v)
  return layerId === firstLayerId ? String((cell && cell.value) ?? '') : ''
}

/** The grid as drawn for the layers shown (pure: the matrix draws what it returns). → { grid, refs } */
export const matrixLayeredGrid = (grid, visible) => {
  const layers = matrixLayersOf(grid)
  const shown = layers.filter((l) => visible.includes(l.id))
  if (!layers.length || !shown.length) return { grid, refs: {} }
  const first = layers[0].id
  const refs = {}
  const cellsIn = (row, layer) => (row.cells || []).map((c) => (c ? { ...c, value: matrixLayerValue(c, layer.id, first) } : c))
  const asLayer = (row, layer) => ({
    editable: !!row.editable && !!layer.editable,
    editor: layer.editor ?? row.editor ?? null,
    cells: cellsIn(row, layer),
    layerId: layer.id,
  })
  const visit = (row) => {
    const children = (row.children || []).flatMap(visit)
    if (shown.length === 1) {
      refs[row.id] = { rowId: row.id, layerId: shown[0].id }
      return [{ ...row, ...asLayer(row, shown[0]), children }]
    }
    return shown.map((layer, i) => {
      const id = `${row.id}${MATRIX_LAYER_SEP}${layer.id}`
      refs[id] = { rowId: row.id, layerId: layer.id }
      const last = i === shown.length - 1
      const layerLabel = layer.label || layer.id
      return {
        ...row,
        ...asLayer(row, layer),
        id,
        label: `${row.label ?? ''} · ${layerLabel}`,
        rowLabel: row.label ?? '',
        layerLabel,
        layerFirst: i === 0,
        children: last ? children : [],
        collapsed: last ? row.collapsed : false,
      }
    })
  }
  const sections = (grid.sections || []).map((s) => ({ ...s, rows: (s.rows || []).flatMap(visit) }))
  return { grid: { ...grid, sections }, refs }
}

/** The (row, layer) a drawn row shows; a row of a grid without layers is itself, with no layer. */
export const matrixRefOfRow = (refs, drawnRowId) => (refs && refs[drawnRowId]) || { rowId: drawnRowId }

// ── edits ──────────────────────────────────────────────────────────────────────────────────────

/** The page-state key a layer's batch edits travel under: `<gridId>_edits_<layerId>`. */
export const matrixLayerEditsKey = (gridId, layerId) => `${gridId}_edits_${layerId}`

const matrixLayerEditsIn = (raw) => {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [rowId, cols] of Object.entries(raw)) {
    if (!cols || typeof cols !== 'object' || Array.isArray(cols)) continue
    for (const [columnId, v] of Object.entries(cols)) {
      if (v === undefined || v === null) continue
      ;(out[rowId] || (out[rowId] = {}))[columnId] = String(v)
    }
  }
  return out
}

/** The batch edits as drawn (drawn row id → column → value), read from each shown layer's state key. */
export const matrixDrawnEdits = (refs, stateOf, gridId) => {
  const out = {}
  const byLayer = new Map()
  for (const [drawn, ref] of Object.entries(refs || {})) {
    if (!byLayer.has(ref.layerId)) byLayer.set(ref.layerId, matrixLayerEditsIn(stateOf(matrixLayerEditsKey(gridId, ref.layerId))))
    const row = byLayer.get(ref.layerId)[ref.rowId]
    if (row && Object.keys(row).length) out[drawn] = { ...row }
  }
  return out
}

/**
 * Drawn edits back by layer (layer id → row id → column → value), for every layer shown — a layer
 * with no edits left maps to `{}`. Edits of layers not shown are not touched (they stay in the state).
 */
export const matrixEditsByLayer = (refs, edits) => {
  const out = {}
  for (const ref of Object.values(refs || {})) out[ref.layerId] = out[ref.layerId] || {}
  for (const [drawn, cols] of Object.entries(edits || {})) {
    const ref = (refs || {})[drawn]
    if (!ref || !cols || !Object.keys(cols).length) continue
    out[ref.layerId][ref.rowId] = { ...(out[ref.layerId][ref.rowId] || {}), ...cols }
  }
  return out
}

/** The parameters of an immediate edit or a cell action: the real row, and the layer when there is one. */
export const matrixCellActionParameters = (refs, drawnRowId, columnId, value) => {
  const ref = matrixRefOfRow(refs, drawnRowId)
  return { _rowId: ref.rowId, _columnId: columnId, _value: value, ...(ref.layerId ? { _layer: ref.layerId } : {}) }
}

// ── selection ──────────────────────────────────────────────────────────────────────────────────

/**
 * A selection over drawn rows as it travels: the real row ids, each once (in the order first met),
 * with the columns of all its sub-rows (in the order met, each once). A selection names cells, not layers.
 */
export const matrixSelectionOfRows = (refs, entries) => {
  const out = []
  const byRow = new Map()
  for (const e of entries || []) {
    const rowId = matrixRefOfRow(refs, e.rowId).rowId
    let entry = byRow.get(rowId)
    if (!entry) { entry = { rowId, columnIds: [] }; byRow.set(rowId, entry); out.push(entry) }
    for (const c of e.columnIds || []) if (!entry.columnIds.includes(c)) entry.columnIds.push(c)
  }
  return out
}

/** A stored selection (real rows) over the drawn rows: every sub-row of a selected row's cell. */
export const matrixSelectionOnDrawnRows = (refs, entries) => {
  if (!Array.isArray(entries)) return []
  const drawnOf = new Map()
  for (const [drawn, ref] of Object.entries(refs || {})) drawnOf.set(ref.rowId, [...(drawnOf.get(ref.rowId) || []), drawn])
  const out = []
  for (const e of entries) {
    if (!e || typeof e.rowId !== 'string' || !Array.isArray(e.columnIds)) continue
    for (const drawn of drawnOf.get(e.rowId) || [e.rowId]) out.push({ rowId: drawn, columnIds: e.columnIds.filter((c) => typeof c === 'string') })
  }
  return out
}

// ── window paging ──────────────────────────────────────────────────────────────────────────────

/** Whether the grid draws « / » (it declares a window action). */
export const matrixHasWindow = (grid) => !!(grid && grid.windowActionId)

/** The parameters of the window action: the direction, and the window start when the grid has one. */
export const matrixWindowParameters = (grid, direction) =>
  ({ _direction: direction, ...(grid && grid.windowStart ? { _windowStart: grid.windowStart } : {}) })

// ── the user's choice ──────────────────────────────────────────────────────────────────────────

/** The localStorage entry holding every grid's layer choice: `{ gridId: [layerId…] }` (as the web). */
export const MATRIX_LAYER_PREFS_KEY = 'mateu-matrix-layers'

const matrixLayerPrefsOf = (storage) => {
  try {
    const parsed = JSON.parse((storage && storage.getItem(MATRIX_LAYER_PREFS_KEY)) ?? '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch (e) {
    return {}
  }
}

/** The layers the user last chose for a grid (undefined when none stored or storage unavailable). */
export const matrixReadLayerChoice = (storage, gridId) => {
  const v = matrixLayerPrefsOf(storage)[gridId]
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : undefined
}

/** Remembers the layers chosen for a grid (silently does nothing when storage is unavailable). */
export const matrixWriteLayerChoice = (storage, gridId, visible) => {
  if (!storage) return
  const all = matrixLayerPrefsOf(storage)
  all[gridId] = [...visible]
  try { storage.setItem(MATRIX_LAYER_PREFS_KEY, JSON.stringify(all)) } catch (e) { /* private mode: the choice lasts this page */ }
}

/** The browser's localStorage, or null where there is none (Node, a locked-down frame). */
export const matrixBrowserStorage = () => {
  try { return globalThis.localStorage || null } catch (e) { return null }
}
