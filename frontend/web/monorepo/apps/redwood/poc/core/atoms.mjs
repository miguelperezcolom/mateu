import { appDensity, readerTextSpacing } from '../density.mjs'
import { elementModuleUrl } from '../elements.mjs'
import { sanitizeHtml, markdownToHtml } from '../richtext.mjs'
import { formSectionsOf } from './tree.mjs'
import { wizardOf } from './archetypes.mjs'
import { dataProviderFactory, hostContentOf, panelExpanded } from './content.mjs'
import { ojIconOf, ojIconOrGenericOf } from './shellNav.mjs'
import { uiLocale, chromeText } from '../i18n.mjs'
import { trendArrow, trendLook } from './trendLook.mjs'
import { matrixDrawnNumber,
  matrixSelectionModeOf, matrixEditorOf, matrixToneByRules, matrixSelectionFromEntries, matrixRowsMatchingFilter,
  matrixCellKey, matrixSelectionEntries, matrixSelectedCount,
} from '../matrixModel.mjs'
import {
  matrixLayersOf, matrixVisibleLayers, matrixLayeredGrid, matrixDrawnEdits, matrixSelectionOnDrawnRows, matrixRefOfRow,
  matrixReadLayerChoice, matrixBrowserStorage, matrixHasWindow, matrixSelectionOfRows,
} from '../matrixLayers.mjs'
// Part of the Redwood core (reduceContexts.mjs re-exports every piece): single-component atom projections: matrix, map, action panel, grid tracks, avatar, metric, chart; the wizard step view.

// ── MatrixGrid → oj-data-grid ────────────────────────────────────────────────────────────────
// The matrix (rows × dates, collapsible sections and sub-rows, linking/editable cells, cell
// selection, batch edits) is painted by JET's oj-data-grid over a RowDataGridProvider of a
// FlattenedTreeDataProviderView: the sections and the rows with `children` are tree nodes (JET
// paints the disclosure), the columns c0..cN, the attributeColumns extra row-header levels (a0..aN,
// frozen). Here the PURE specification is built (tested in Node); the provider is created by the
// bridge's factory, and the DOM behaviour (selection, editing, paste, filter) is poc/matrix.mjs.
export let matrixProviderFactory = null
export function setMatrixProviderFactory(factory) { matrixProviderFactory = factory }

export const MATRIX_TONES = { info: 1, success: 1, warning: 1, danger: 1, neutral: 1 }
export const toneClass = (tone) => (tone && MATRIX_TONES[tone] ? 'mateu-matrix-' + tone : '')
const markClass = (tone) => (tone && MATRIX_TONES[tone] ? 'mateu-matrix-mark mateu-matrix-mark-' + tone : '')

/** Key of a section's (or a parent row's) collapsed state (the same store as the collapsible panels). */
export const matrixSectionKey = (gridId, sectionId) => 'matrix:' + gridId + ':' + sectionId

/** A cell's glyph token (`star`, `lock`, `vaadin:x`) → the Redwood icon class, else '' (shown as text). */
export function matrixIconOf(token) {
  if (!token) return { iconClass: '', iconText: '' }
  const t = String(token)
  // a name (`set:name`) always draws an icon, never its own name; a bare word may be a short text
  const cls = t.indexOf(':') >= 0 || t.indexOf('oj-ux-') === 0 ? ojIconOrGenericOf(t) : ojIconOf('vaadin:' + t)
  return cls ? { iconClass: cls, iconText: '' } : { iconClass: '', iconText: t }
}

/** A numeric editor (integer/number) is a spinbutton; anything else a textbox. */
const numericEditor = (editor) => !!editor && (editor.type === 'integer' || editor.type === 'number')

/**
 * The class list and the accessible name of a cell from its current value — recomputed live when a
 * batch edit or a typed value changes it (tone rules see the value), so it lives here, pure.
 * Fill = the tone (a rule's, else the cell's, else the column's); mark = an inset ring drawn over it.
 */
export function matrixCellLookOf(cell, toneRules) {
  const ruled = toneRules && toneRules.length && !cell.disabled
    ? matrixToneByRules(toneRules, cell.v, cell.ruleRowId || cell.rowId, cell.columnId, cell.tone || '') : (cell.tone || '')
  const cls = ['mateu-matrix-cell', toneClass(ruled) || toneClass(cell.columnTone), markClass(cell.mark),
    cell.emphasis ? 'mateu-matrix-emphasis' : '', cell.child ? 'mateu-matrix-child' : '',
    cell.link ? 'mateu-matrix-link' : '', cell.editable ? 'mateu-matrix-editable' : '',
    cell.disabled ? 'mateu-matrix-disabled' : '', cell.past ? 'mateu-matrix-past' : '',
    cell.changed ? 'mateu-matrix-changed' : ''].filter(Boolean).join(' ')
  const label = `${cell.rowLabel}, ${cell.columnLabel}: ${cell.v}`
    + (cell.tooltip ? ', ' + cell.tooltip : '') + (cell.changed ? ', ' + chromeText('matrixChanged') : '')
  return { cls, label, tone: ruled }
}

/**
 * The specification of a matrix for oj-data-grid. With `layers` it is drawn for the layers shown —
 * `options.visible`, else the user's remembered choice, else the defaults (matrixLayers.mjs): the
 * rows are matrixLayeredGrid's (ids mapped back to (row, layer) by `refs`), a layer's batch edits read
 * from `<id>_edits_<layerId>`.
 */
export function matrixSpecOf(wireGrid, id, state = {}, options = {}) {
  const stateId = String(id || 'matrix')
  const layers = matrixLayersOf(wireGrid)
  const visibleLayers = matrixVisibleLayers(layers, options.visible !== undefined ? options.visible
    : matrixReadLayerChoice(matrixBrowserStorage(), stateId))
  const view = matrixLayeredGrid(wireGrid, visibleLayers)
  const m = view.grid
  const refs = view.refs
  const layered = Object.keys(refs).length > 0
  const narrow = matrixOnPhone()
  const gridId = stateId.replace(/[^A-Za-z0-9_-]/g, '_')
  const columns = m.columns || []
  const attributeColumns = m.attributeColumns || []
  const columnKeys = columns.map((c, i) => 'c' + i)
  const attributeKeys = attributeColumns.map((c, i) => 'a' + i)
  const batch = m.editMode === 'batch'
  const canEdit = batch || !!m.editActionId
  const selection = matrixSelectionModeOf(m.selection)
  const editsKey = stateId + '_edits'
  const selectionKey = stateId + '_selection'
  const edits = !batch ? {} : layered ? matrixDrawnEdits(refs, (k) => (state || {})[k], stateId)
    : (state && state[editsKey] && typeof state[editsKey] === 'object' ? state[editsKey] : {})
  // the layers' own state entries as they came (a write merges into them: rows not drawn keep theirs)
  const layerState = {}
  if (layered) for (const l of layers) { const k = stateId + '_edits_' + l.id; if (state && state[k] && typeof state[k] === 'object') layerState[k] = state[k] }
  const toneRules = (m.toneRules || []).filter((r) => r && r.when)
  // every data row, in tree order (the model's rows: id, editable, editor, cells), and where it sits
  const rows = []
  const keyOfRow = {}
  const expanded = []
  const cellsOf = (row, key, depth) => {
    // a layer's sub-row names its row AND its layer, each of them: the grid scrolls inside its frame,
    // and «Sold» alone could not be told whose it is once the first one was out of sight
    // (a phone's narrow heading has the layer on a line of its own)
    const out = { id: key, label: row.layerLabel && narrow ? `${row.rowLabel}\n${row.layerLabel}` : row.label || '', _rowId: row.id, _editable: !!row.editable, _emphasis: !!row.emphasis }
    attributeColumns.forEach((col, i) => { out['a' + i] = (row.attributes || {})[col.id] == null ? '' : String(row.attributes[col.id]) })
    rows.push({ id: row.id, key, label: row.label || '', depth, editable: !!row.editable, editor: row.editor || null, cells: row.cells || [] })
    keyOfRow[row.id] = key
    columns.forEach((col, i) => {
      const wire = (row.cells || [])[i] || {}
      const original = wire.value == null ? '' : String(wire.value)
      const editedRow = edits[row.id]
      const changed = !!(editedRow && Object.prototype.hasOwnProperty.call(editedRow, col.id))
      const editable = canEdit && !!row.editable && !col.past && !wire.disabled && !wire.past
      const editor = matrixEditorOf(row, col)
      const icon = matrixIconOf(wire.icon)
      const cell = {
        v: wire.disabled ? '' : (changed ? String(editedRow[col.id]) : original), original,
        rowId: row.id, ruleRowId: matrixRefOfRow(refs, row.id).rowId, columnId: col.id, rowLabel: row.label || '', columnLabel: col.label || col.id,
        tone: wire.tone || '', columnTone: col.tone || '', mark: wire.mark || '', tooltip: wire.tooltip || '',
        disabled: !!wire.disabled, past: !!(wire.past || col.past), emphasis: !!row.emphasis, child: depth > 0,
        link: !!(wire.link && m.cellActionId) && !wire.disabled, editable, changed,
        numeric: numericEditor(editor), editorType: (editor && editor.type) || 'text',
        min: editor && editor.min != null ? editor.min : null, max: editor && editor.max != null ? editor.max : null,
        step: editor && editor.step != null ? editor.step : (editor && editor.type === 'integer' ? 1 : null),
        iconClass: icon.iconClass, iconText: icon.iconText,
      }
      cell.num = cell.v === '' || isNaN(Number(cell.v)) ? null : Number(cell.v)
      cell.d = editable ? matrixDrawnNumber(cell.v, editor, uiLocale()) : cell.v
      Object.assign(cell, matrixCellLookOf(cell, toneRules))
      out['c' + i] = cell
    })
    const children = row.children || []
    if (children.length) {
      out.children = children.map((c) => cellsOf(c, key + '/' + c.id, depth + 1))
      if (panelExpanded(matrixSectionKey(gridId, 'row:' + row.id), !row.collapsed)) expanded.push(key)
    }
    return out
  }
  const blankCells = (base) => {
    attributeKeys.forEach((k) => { base[k] = '' })
    columnKeys.forEach((k) => { base[k] = { v: '', cls: 'mateu-matrix-cell mateu-matrix-section-cell', label: '', link: false, editable: false, disabled: true, section: true } })
    return base
  }
  const data = []
  // the filter's view of the tree: grid keys, labels and attributes (matrixRowsMatchingFilter)
  const filterRows = []
  const filterOf = (row, key) => ({ id: key, label: row.label || '', attributes: row.attributes || {},
    children: (row.children || []).map((c) => filterOf(c, key + '/' + c.id)) })
  for (const section of m.sections || []) {
    const sectionRows = (section.rows || []).map((r) => cellsOf(r, section.id + '/' + r.id, 0))
    const sectionFilters = (section.rows || []).map((r) => filterOf(r, section.id + '/' + r.id))
    if (section.title) {
      const key = '§' + section.id
      // the section's free header text goes on its header line, after its title
      const label = section.header ? section.title + ' — ' + section.header : section.title
      data.push(blankCells({ id: key, label, _section: section.id, children: sectionRows }))
      filterRows.push({ id: key, label: '', attributes: {}, children: sectionFilters, section: true })
      if (panelExpanded(matrixSectionKey(gridId, section.id), !section.collapsed)) expanded.push(key)
    } else {
      data.push(...sectionRows)
      filterRows.push(...sectionFilters)
    }
  }
  // headers: if there are groups (the month), two levels — the group spans its consecutive columns
  const hasGroups = columns.some((c) => c.group)
  const columnHeaders = []
  if (!hasGroups) columns.forEach((c) => columnHeaders.push(c.label || c.id))
  else {
    for (const c of columns) {
      const last = columnHeaders[columnHeaders.length - 1]
      if (c.group && last && last.group === c.group) last.children.push({ data: c.label || c.id })
      else if (c.group) columnHeaders.push({ data: c.group, group: c.group, children: [{ data: c.label || c.id }] })
      else columnHeaders.push({ data: c.label || c.id, depth: 2 })
    }
  }
  const rowHeaderLabels = [m.rowHeaderLabel || '', ...attributeColumns.map((c) => c.label || c.id || '')]
  return { gridId, stateId, data, expanded, columnKeys, columnHeaders: hasGroups ? columnHeaders.map(({ group, ...h }) => h) : columnHeaders,
    rowHeaderLabel: m.rowHeaderLabel || '',
    rowHeaderKeys: ['label', ...attributeKeys],
    rowHeaderLabels: rowHeaderLabels.some(Boolean) ? rowHeaderLabels : null,
    columns: columns.map((c) => ({ id: c.id, label: c.label || c.id, past: !!c.past, editor: c.editor || null })),
    rows, keyOfRow, filterRows,
    sectionLabels: (m.sections || []).map((s) => (s.header ? s.title + ' — ' + s.header : s.title || '')),
    selection, batch, editsKey, selectionKey, edits, toneRules,
    initialSelection: matrixSelectionFromEntries(layered ? matrixSelectionOnDrawnRows(refs, state && state[selectionKey]) : state && state[selectionKey]),
    // layers (3.4): what is shown, the drawn rows' (row, layer), the wire to draw again from on a toggle
    layers: layers.map((l) => ({ id: l.id, label: l.label || l.id })), visibleLayers, refs, layered, layerState,
    wire: wireGrid, state: state || {},
    windowActionId: matrixHasWindow(wireGrid) ? wireGrid.windowActionId : '', windowStart: wireGrid.windowStart || '',
    editActionId: m.editActionId || '', cellActionId: m.cellActionId || '',
    selectionActionId: m.selectionActionId || '',
    // what each selection action sends besides `_selection` (the bar's `data-mx-sel-index`)
    selectionActions: (m.selectionActions || []).filter((a) => a && a.actionId)
      .map((a) => ({ actionId: a.actionId, parameters: a.parameters || null })) }
}

/** The selection bar's items: `{isGroup: false, actionId, label, icon…, index}` for an action of
 *  its own, `{isGroup: true, label, options: [{value: '<grid>|<index>', label}]}` for a group. */
export function matrixBarItemsOf(actions, gridDomId, interp = (x) => x) {
  const items = []
  const groups = new Map()
  ;(actions || []).filter((a) => a && a.actionId).forEach((a, index) => {
    const label = interp(a.label || a.actionId)
    const group = String(a.group || '').trim()
    if (!group) {
      items.push({
        key: String(index), isGroup: false, actionId: a.actionId, label, index: String(index),
        iconClass: a.icon ? (matrixIconOf(a.icon).iconClass || '') : '', hasIcon: !!(a.icon && matrixIconOf(a.icon).iconClass),
      })
      return
    }
    const option = { key: String(index), value: gridDomId + '|' + index, actionId: a.actionId, label }
    if (groups.has(group)) { groups.get(group).options.push(option); return }
    const item = { key: 'g' + index, isGroup: true, label: interp(group), options: [option], actionId: '', iconClass: '', hasIcon: false }
    groups.set(group, item)
    items.push(item)
  })
  return items
}

/** The content's width on a full page: the window less the page's margins and paddings. */
const DENSE_PAGE_GUTTERS = 146
/** A character of a dense cell (11.5px), and what a cell adds to its text. */
const DENSE_CHAR = 5.7
const DENSE_CELL_PAD = 2

/**
 * A dense matrix's widths, in px: the row header as wide as its longest label, the columns sharing
 * what is left while each still holds its widest value — so a month of days fits a laptop — and never
 * wider than the ordinary 104px. Text the reader spaces out (WCAG 1.4.12) counts with that spacing. Where they do not fit they keep their values whole and it scrolls.
 */
export function denseMatrixWidths(spec, windowWidth = typeof window !== 'undefined' ? window.innerWidth : 1440, spacing = readerTextSpacing()) {
  const char = DENSE_CHAR + spacing.letter
  const longest = (texts) => texts.reduce((n, t) => Math.max(n, String(t == null ? '' : t).length), 0)
  const depth = spec.rows.reduce((n, r) => Math.max(n, r.depth || 0), 0)
  // the labels are bold; a section's follows its arrow (24px), a row's the indent under it (28px a level)
  const labelled = (texts, before) => longest(texts) * (char + 0.4) + spacing.word * 2 + (spacing.letter ? 8 : 0) + before
  const header = Math.min(224, Math.max(96, Math.round(Math.max(labelled((spec.sectionLabels || []), 30),
    labelled(spec.rows.map((r) => r.label), 34 + depth * 40)))))
  const word = longest(spec.columns.flatMap((c) => String(c.label || '').split(' ')))
  const value = longest(spec.rows.flatMap((r) => (r.cells || []).map((c) => c && c.value)))
  const least = Math.max(28, Math.ceil(Math.max(word, value) * char + spacing.word + DENSE_CELL_PAD))
  const headers = spec.rowHeaderKeys.length
  const share = Math.floor((windowWidth - DENSE_PAGE_GUTTERS - header * headers) / Math.max(1, spec.columns.length))
  return { header: header + 'px', column: Math.min(104, Math.max(least, share)) + 'px',
    // two lines of a day's header at the reader's line height; '' = the ordinary one
    lines: spacing.line > 1.3 ? Math.ceil(2 * 12 * spacing.line + 4) + 'px' : '' }
}

const windowWidthNow = () => (typeof window !== 'undefined' && window.innerWidth) || 1440
/** Whether the window is a phone's, where the ordinary heading column (14rem) left one day in view. */
export function matrixOnPhone(windowWidth = windowWidthNow()) { return windowWidth < 600 && appDensity() !== 'dense' }

/** What a phone's page and the grid's border take from the window, a 16px character and a cell's padding. */
const PHONE_GUTTERS = 34
const PHONE_CHAR = 9
const PHONE_CELL_PAD = 16

/**
 * A matrix's widths on a phone, in px: the columns as narrow as their widest text allows (80–104px) and
 * the row heading what is left beside three whole ones (two under 360px), its text on two lines.
 */
export function phoneMatrixWidths(spec, windowWidth = windowWidthNow(), spacing = readerTextSpacing()) {
  const char = PHONE_CHAR + spacing.letter
  const longest = (texts) => texts.reduce((n, t) => Math.max(n, String(t == null ? '' : t).length), 0)
  const cells = spec.rows.flatMap((r) => r.cells || [])
  const text = Math.max(longest(cells.map((c) => c && c.value)), longest(spec.columns.flatMap((c) => String(c.label || '').split(' '))))
  const column = Math.min(104, Math.max(80, Math.ceil(text * char + PHONE_CELL_PAD + (cells.some((c) => c && c.icon) ? 20 : 0))))
  const whole = windowWidth < 360 ? 2 : 3
  const header = Math.min(224, Math.max(104, Math.floor((windowWidth - PHONE_GUTTERS - whole * column) / spec.rowHeaderKeys.length)))
  // two lines: a layer's under its row's name, or a name that does not fit in one
  const twoLines = spec.layers.length >= 2
    || longest(spec.rows.map((r) => r.label).concat(spec.sectionLabels || [])) * char + PHONE_CELL_PAD > header
  return { header: header + 'px', column: column + 'px', rowHeight: twoLines ? 3.5 : 2.375 }
}

/** The data tree the row filter keeps (sections only while one of their rows is kept). */
export function matrixFilteredData(spec, text) {
  if (!String(text == null ? '' : text).trim()) return spec.data
  const keep = matrixRowsMatchingFilter(spec.filterRows.filter((r) => !r.section).concat(
    ...spec.filterRows.filter((r) => r.section).map((s) => s.children)), text)
  const visit = (node) => {
    if (node._section != null) {
      const children = (node.children || []).map(visit).filter(Boolean)
      return children.length ? { ...node, children } : null
    }
    if (!keep.has(node.id)) return null
    return node.children ? { ...node, children: node.children.map(visit).filter(Boolean) } : node
  }
  return spec.data.map(visit).filter(Boolean)
}

/** The rows on screen in display order (sections included, `section: true`), given what is expanded. */
export function matrixDisplayRows(data, isExpanded) {
  const out = []
  const walk = (nodes) => {
    for (const n of nodes || []) {
      out.push({ key: n.id, rowId: n._rowId, section: n._section != null, node: n })
      if (n.children && isExpanded(n.id)) walk(n.children)
    }
  }
  walk(data)
  return out
}

/** The height the wire asks for the map (its `style`), or 25rem like the web's <mateu-map>. */
export function mapHeightOf(style) {
  const m = /(?:^|;)\s*height\s*:\s*([^;]+)/i.exec(style || '')
  return m ? m[1].trim() : '25rem'
}

/** Map: JET has no street map (oj-thematic-map needs GeoJSON geography), so the atom
 *  is a container that installMaps (poc/map.mjs) fills with Leaflet and OpenStreetMap tiles.
 *  The specification travels serialized in a data-attribute, like the rich text's HTML. */
export function mapAtomOf(m, id, style) {
  const markers = (m.markers || []).map((k) => ({
    id: k.id, latitude: k.latitude, longitude: k.longitude,
    label: k.label || '', description: k.description || '', color: k.color || '',
  }))
  return {
    isMap: true,
    mapId: 'mateuMap-' + (id || 'map'),
    mapSpec: JSON.stringify({
      position: m.position || '', zoom: m.zoom || '', markers, markerActionId: m.markerActionId || '',
      // the wire's tile provider ('' = OSM, see tileLayerOf in map.mjs)
      tileUrl: m.tileUrl || '', attribution: m.attribution || '',
    }),
    mapStyle: { width: '100%', height: mapHeightOf(style) },
  }
}

/** oj-data-grid's selection (ranges of index + key) drawing a set of cells: per row on screen,
 *  each contiguous run of selected columns is one range (rowRange, a toggled cell… are not
 *  rectangles JET could hold as one). */
export function matrixRangesOf(displayRows, columnIds, cells) {
  const out = []
  displayRows.forEach((r, rowIndex) => {
    if (r.section) return
    let start = -1
    for (let c = 0; c <= columnIds.length; c++) {
      const on = c < columnIds.length && cells.has(matrixCellKey(r.rowId, columnIds[c]))
      if (on && start < 0) start = c
      if (!on && start >= 0) {
        out.push({ startIndex: { row: rowIndex, column: start }, endIndex: { row: rowIndex, column: c - 1 },
          startKey: { row: r.key, column: 'c' + start }, endKey: { row: r.key, column: 'c' + (c - 1) } })
        start = -1
      }
    }
  })
  return out
}

/** The selection model's shape for what is on screen: data rows in order, columns, disabled cells. */
export function matrixShapeOf(spec, displayRows) {
  const disabled = new Set()
  const rows = []
  for (const r of displayRows) {
    if (r.section) continue
    rows.push(r.rowId)
    spec.columnKeys.forEach((k, i) => { if (r.node[k] && r.node[k].disabled) disabled.add(matrixCellKey(r.rowId, spec.columns[i].id)) })
  }
  return { rows, columns: spec.columns.map((c) => c.id), disabled }
}

const matrixCellDataOf = (ctx) => (ctx && ctx.data && ctx.data.data) || (ctx && ctx.item && ctx.item.data && ctx.item.data.data)

/** What a matrix asks its flattened view for when JET asks for an unmeasured size: everything. */
export const matrixFetchAll = 100000

/**
 * Did oj-data-grid measure itself before asking? A grid laid out while detached (re-rendered as the
 * page projects twice on load) measures a viewport of 0 rows of 0 px and asks for NaN rows/columns —
 * then for more, forever, and the page hangs. Such a fetch is not answered: the grid is refreshed
 * once it is on the page with a size (matrixRefreshWhenLaidOut), and measures again.
 */
export function matrixFetchMeasured(params) {
  if (!params) return true
  const ok = (n) => n == null || (Number.isFinite(n) && n >= 0)
  return ok(params.rowCount) && ok(params.columnCount)
}

/**
 * Is this provider still feeding a grid on the page? A grid re-rendered while it was being laid out
 * (the page projected twice on load) is DETACHED with its first fetch in flight: it measured its
 * viewport as 0 rows of 0 px — NaN — and asks for more rows forever, starving the page. Its provider
 * then answers nothing more (a promise that never settles), which ends that loop.
 */
export function matrixProviderInUse(provider, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !doc.querySelectorAll) return true
  for (const g of doc.querySelectorAll('oj-data-grid')) if (g.data === provider) return true
  return false
}

export function matrixAtomOf(m, id, interp = (x) => x, state = {}) {
  const spec = matrixSpecOf({ ...m, rowHeaderLabel: interp(m.rowHeaderLabel || '') }, id, state)
  const expanded = new Set(spec.expanded)
  const displayRows = matrixDisplayRows(spec.data, (k) => expanded.has(k))
  const dense = appDensity() === 'dense'
  const denseWidths = dense ? denseMatrixWidths(spec) : null
  const shape = matrixShapeOf(spec, displayRows)
  const drawnEntries = matrixSelectionEntries(shape, spec.initialSelection)
  // a layered grid's sub-rows count once per cell (the selection names cells, not layers)
  const count = matrixSelectedCount(spec.layered ? matrixSelectionOfRows(spec.refs, drawnEntries) : drawnEntries)
  const selectable = spec.selection !== 'none'
  // the frame ends where the columns end: at the page's whole width it kept a blank band after the last
  // one. (Its figures stay close enough to be read across; with many columns the page is the limit.)
  const phone = matrixOnPhone() ? phoneMatrixWidths(spec) : null
  const headerWidth = dense ? denseWidths.header : phone ? phone.header : '14rem'
  const cellWidth = dense ? denseWidths.column : phone ? phone.column : '6.5rem'
  const rowHeight = phone ? phone.rowHeight : 2.375
  const grouped = spec.columnHeaders.some((h) => h && h.children)
  const tall = dense ? 2.5 + (grouped ? 1.5 : 0) + displayRows.length * 1.5 > 40 : 3 + (grouped ? 2.25 : 0) + displayRows.length * rowHeight > 36
  const frameWidth = `(${spec.rowHeaderKeys.length} * ${headerWidth} + ${spec.columns.length} * ${cellWidth} + ${tall ? '1rem' : '2px'})`
  return {
    isMatrix: true,
    boxClass: phone && spec.layers.length >= 2 ? 'mateu-matrix-stacked' : '',
    // the bars over the grid end with it, but keep room for their own controls
    boxStyle: { maxWidth: `max(40rem, calc${frameWidth})` },
    gridId: 'mateuMatrix-' + spec.gridId,
    matrixId: spec.gridId,
    // the key of the grid's state entries (`<id>_selection`, `<id>_edits`): the component's id as sent
    stateId: spec.stateId,
    cellActionId: m.cellActionId || '',
    editActionId: m.editActionId || '',
    editMode: spec.batch ? 'batch' : 'immediate',
    selectionMode: spec.selection,
    selectionActionId: m.selectionActionId || '',
    // JET's own cell selection (click, Shift/Ctrl+click, drag, Shift+arrows) — translated to the model
    cellSelectionMode: selectable ? 'multiple' : 'none',
    initialSelection: selectable ? matrixRangesOf(displayRows, shape.columns, spec.initialSelection.cells) : [],
    // the "Selection" bar: shown while something is selected (its count and visibility follow in the DOM)
    hasSelectionBar: selectable,
    selectionBarHidden: count === 0,
    selectionBarLabel: chromeText('matrixSelection'),
    selectionCountText: chromeText('matrixSelected', { count }),
    // the bar's actions: a button each, and one menu for the actions that share a group (where its
    // first one was declared); `index` points into spec.selectionActions (their parameters)
    selectionActions: matrixBarItemsOf(m.selectionActions, 'mateuMatrix-' + spec.gridId, interp),
    clearSelectionLabel: chromeText('matrixClearSelection'),
    // above the grid (3.4): the layer toggles (remembered per grid) and the « / » of the date window
    hasLayerBar: spec.layers.length >= 2 || !!spec.windowActionId,
    hasLayers: spec.layers.length >= 2,
    layersLabel: chromeText('matrixLayers'),
    layerToggles: spec.layers.map((l) => {
      const on = spec.visibleLayers.includes(l.id)
      return { key: l.id, layerId: l.id, label: interp(l.label), pressed: on ? 'true' : 'false',
        lastShown: on && spec.visibleLayers.length === 1 ? 'true' : null,
        cls: 'mateu-matrix-layer' + (on ? ' mateu-matrix-layer-on' : '') }
    }),
    hasWindow: !!spec.windowActionId,
    windowActionId: spec.windowActionId,
    windowStart: spec.windowStart,
    windowLabel: interp(m.windowLabel || ''),
    hasWindowLabel: !!m.windowLabel,
    windowGroupLabel: interp(m.windowLabel || '') || null,
    previousWindowLabel: chromeText('matrixPreviousWindow'),
    nextWindowLabel: chromeText('matrixNextWindow'),
    // above the grid: the row filter and the add-column button
    hasTopBar: !!m.rowFilter || !!m.addColumnActionId,
    hasFilter: !!m.rowFilter,
    filterLabel: chromeText('matrixFilterRows'),
    hasAddColumn: !!m.addColumnActionId,
    addColumnActionId: m.addColumnActionId || '',
    addColumnLabel: interp(m.addColumnLabel || '') || chromeText('matrixAddColumn'),
    // under the grid: the legend (a swatch for a fill, a ring for a mark)
    hasLegend: !!(m.legend && m.legend.length),
    legendLabel: chromeText('matrixLegend'),
    legendItems: (m.legend || []).map((l, i) => ({
      key: String(i), label: interp(l.label || ''),
      swatchClass: 'mateu-matrix-swatch ' + (l.kind === 'mark' ? 'mateu-matrix-ring ' + markClass(l.tone) : toneClass(l.tone)),
    })),
    // height to fit (header(s) + visible rows), with a ceiling: the grid scrolls inside
    // (an OBJECT: JET's :style does not accept the CSS string)
    gridStyle: { width: '100%', maxWidth: `calc${frameWidth}`, height: dense
      ? Math.min(40, 2.5 + (spec.columnHeaders.some((h) => h && h.children) ? 1.5 : 0) + displayRows.length * 1.5) + 'rem'
      : Math.min(36, 3 + (spec.columnHeaders.some((h) => h && h.children) ? 2.25 : 0) + displayRows.length * rowHeight) + 'rem' },
    rowHeaderWidth: 'width:' + headerWidth + (rowHeight > 2.375 ? `;height:${rowHeight}rem` : ''),
    columnWidth: 'width:' + cellWidth + (dense && denseWidths.lines ? ';height:' + denseWidths.lines : ''),
    provider: matrixProviderFactory ? matrixProviderFactory(spec) : null,
    // the tone goes on the grid CELL (not on the text): JET asks for the class per context
    cellClassName: (ctx) => {
      // in the class callback the value comes in ctx.data.data (in the template, in cell.item)
      const d = matrixCellDataOf(ctx)
      return 'oj-helper-justify-content-right ' + ((d && d.cls) || '')
    },
    // which cells are edited is decided by JET (cell.editable): the rest stay natively read-only
    cellEditable: (ctx) => {
      const d = matrixCellDataOf(ctx)
      return d && d.editable ? 'enable' : 'disable'
    },
    columnHeaderClassName: (ctx) => {
      if (ctx && ctx.level === 0 && (m.columns || []).some((c) => c.group)) return ''
      const col = (m.columns || [])[ctx && ctx.index]
      return [toneClass(col && col.tone), col && col.past ? 'mateu-matrix-past' : '',
        dense && parseInt(denseWidths.column, 10) < 48 ? 'mateu-matrix-narrow-day' : ''].filter(Boolean).join(' ')
    },
    spec,
  }
}

/** «ctrl+i» → «Ctrl+I», for the trigger's label. */
export function shortcutHintOf(shortcut) {
  if (!shortcut) return ''
  return String(shortcut).split('+').map((k) => k.trim()).filter(Boolean)
    .map((k) => (k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1))).join('+')
}

/** ACTION PANEL by categories («I want to…»): columns per category, the actions WITH
 *  data first (and in bold), up to maxPerCategory visible and the rest behind «Show more».
 *  Show more / hide empty ones / open and close is DOM state (installActionPanels):
 *  no round trip to the server and no re-projection. */
export function actionPanelAtomOf(m, id, interp = (x) => x) {
  const max = m.maxPerCategory > 0 ? m.maxPerCategory : 10
  const panelId = 'mateuActionPanel-' + String(id || m.label || 'actions').replace(/[^A-Za-z0-9_-]/g, '_')
  const categories = (m.categories || []).map((c, ci) => {
    const actions = (c.actions || [])
      .map((a, i) => ({ a, i }))
      .sort((x, y) => (Number(!!y.a.populated) - Number(!!x.a.populated)) || (x.i - y.i))
      .map(({ a }, i) => ({
        label: interp(a.label || '') + (a.count > 0 ? ' (' + (a.count > 25 ? '25+' : a.count) + ')' : ''),
        actionId: a.actionId || '',
        parameters: a.parameters || {},
        disabled: !!a.disabled,
        itemClass: 'mateu-ap-item' + (a.populated ? ' mateu-ap-populated' : ' mateu-ap-unpopulated') + (i >= max ? ' mateu-ap-extra' : ''),
      }))
    const extra = Math.max(0, actions.length - max)
    // with «hide empty» a column with no populated actions is entirely superfluous, and so is «show more»
    // when what it hides is only empty ones (the populated ones go first: if any is left
    // past the cut, everything before it is populated too)
    const populated = (c.actions || []).filter((a) => a.populated).length
    return {
      key: panelId + ':' + ci, title: interp(c.title || ''), actions, hasMore: extra > 0,
      moreLabel: 'Show more (' + extra + ')',
      columnClass: 'mateu-ap-column' + (populated ? '' : ' mateu-ap-column-unpopulated'),
      moreClass: 'mateu-ap-more' + (populated > max ? '' : ' mateu-ap-unpopulated'),
    }
  }).filter((c) => c.actions.length)
  return {
    isActionPanel: true,
    panelId,
    label: interp(m.label || 'I want to…'),
    shortcut: String(m.shortcut || '').toLowerCase(),
    title: interp(m.label || 'I want to…') + (m.shortcut ? '  (' + shortcutHintOf(m.shortcut) + ')' : ''),
    hideToggle: !!m.hideUnpopulatedToggle,
    // answered by an action (a listing row's «Actions…»): the modal is its layer, so the atom draws
    // only its columns — no trigger, no oj-dialog of its own
    overlay: !!m.overlay,
    categories,
  }
}

/** INLINE action panel (ActionPanel with inline: true): a LINK CLOUD drawn in the page — a
 *  <nav> with one block per category (heading + list), in up to `columns` columns (fewer on narrow
 *  screens: app.css), populated links first in bold with their count, empty ones dimmed. «Show
 *  more» and «Hide empty» (an oj-switch) are DOM state (installLinkClouds): no round trip. Each
 *  link is a borderless oj-button whose action goes out through blockAction, like the overlay's. */
export function linkCloudAtomOf(m, id, interp = (x) => x) {
  const max = m.maxPerCategory > 0 ? m.maxPerCategory : 10
  const columns = m.columns > 0 ? Math.floor(m.columns) : 3
  const cloudId = 'mateuLinkCloud-' + String(id || m.label || 'related').replace(/[^A-Za-z0-9_-]/g, '_')
  const heading = interp(String(m.label || '').trim())
  const categories = (m.categories || []).map((c, ci) => {
    const links = (c.actions || [])
      .map((a, i) => ({ a, i, populated: !!a.populated || a.count > 0 }))
      .sort((x, y) => (Number(y.populated) - Number(x.populated)) || (x.i - y.i))
      .map(({ a, populated }, i) => ({
        label: interp(a.label || ''),
        hasCount: a.count > 0,
        countText: a.count > 0 ? String(a.count) : '',
        actionId: a.actionId || '',
        parameters: a.parameters || {},
        disabled: !!a.disabled,
        itemClass: 'mateu-lc-link' + (populated ? ' mateu-lc-populated' : ' mateu-lc-empty') + (i >= max ? ' mateu-lc-extra' : ''),
      }))
    const extra = Math.max(0, links.length - max)
    const populated = links.filter((l) => l.itemClass.includes('mateu-lc-populated')).length
    return {
      key: cloudId + ':' + ci, headingId: cloudId + '-h' + ci, title: interp(c.title || ''), links, hasMore: extra > 0,
      moreLabel: chromeText('showMore') + ' (' + extra + ')',
      blockClass: 'mateu-lc-block' + (populated ? '' : ' mateu-lc-block-empty'),
      // hiding the empty ones, «show more» only matters if populated links are past the cut
      moreClass: 'mateu-lc-more' + (populated > max ? '' : ' mateu-lc-empty'),
    }
  }).filter((c) => c.links.length)
  return {
    isLinkCloud: true,
    cloudId,
    heading,
    hasHeading: !!heading,
    ariaLabel: heading || chromeText('relatedLinks'),
    hideToggle: !!m.hideUnpopulatedToggle,
    hideLabel: chromeText('hideEmpty'),
    hasHead: !!heading || !!m.hideUnpopulatedToggle,
    columnsStyle: '--mateu-link-cloud-columns: ' + columns,
    categories,
  }
}

/** The width the fixed tracks of a grid are measured against (px): a page's content box at a
 *  desktop width. Only the PROPORTION matters — JET's flex shares out twelfths, not pixels. */
export const GRID_REFERENCE_WIDTH = 1200

/** The tracks of a grid-template-columns as WEIGHTS: repeat(N, x) is expanded. Only flexible
 *  tracks («Nfr», minmax(…, Nfr), auto) weigh their fr, only percentages their %; when a FIXED
 *  length (px, rem, em, ch) is in the mix — the 22rem list beside a 1fr detail — every track is
 *  measured against GRID_REFERENCE_WIDTH and the fr tracks share what the others leave (it used
 *  to weigh 1 like a 1fr: «22rem 1fr» split 50/50). An approximation: JET's flex distributes in
 *  twelfths, not in tracks. */
export function gridTrackWeights(template) {
  const tracks = gridTracksOf(template)
  if (!tracks) return []
  if (!tracks.some((t) => t.px != null || t.pct != null)) return tracks.map((t) => t.fr)
  if (tracks.every((t) => t.pct != null)) return tracks.map((t) => t.pct)
  const W = GRID_REFERENCE_WIDTH
  const fixed = tracks.reduce((sum, t) => sum + (t.px != null ? t.px : t.pct != null ? t.pct * W / 100 : 0), 0)
  const frs = tracks.reduce((sum, t) => sum + (t.fr || 0), 0)
  // the fr tracks never vanish: a grid whose fixed tracks fill the reference still shows them
  const free = Math.max(W / 4, W - fixed)
  return tracks.map((t) => Math.round(t.px != null ? t.px : t.pct != null ? t.pct * W / 100 : (t.fr / frs) * free))
}

/** Each track of a grid-template-columns: {fr} | {pct} | {px}; null when the count depends on the
 *  width (auto-fill / auto-fit) and [] when there is no template. */
function gridTracksOf(template) {
  const src = String(template || '').trim()
  if (!src) return null
  // split on top-level spaces (not inside parentheses)
  const tokens = []
  let depth = 0, cur = ''
  for (const ch of src) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (/\s/.test(ch) && depth === 0) { if (cur) tokens.push(cur); cur = '' } else cur += ch
  }
  if (cur) tokens.push(cur)
  const lengthPx = (tok) => {
    const m = /^(\d*\.?\d+)(px|rem|em|ch)$/.exec(tok)
    if (!m) return null
    const n = Number(m[1])
    return m[2] === 'px' ? n : m[2] === 'ch' ? n * 8 : n * 16
  }
  const trackOf = (raw) => {
    const tok = raw.trim()
    // minmax(min, max) / fit-content(x): the track grows to its MAX
    const mm = /^minmax\(\s*[^,]+,\s*(.+)\)$/.exec(tok)
    if (mm) return trackOf(mm[1])
    const fit = /^fit-content\(\s*(.+)\)$/.exec(tok)
    if (fit) return trackOf(fit[1])
    const fr = /^(\d*\.?\d+)fr$/.exec(tok)
    if (fr) return { fr: Number(fr[1]) }
    const pct = /^(\d*\.?\d+)%$/.exec(tok)
    if (pct) return { pct: Number(pct[1]) }
    const px = lengthPx(tok)
    if (px != null) return { px }
    // auto, min-content, max-content, an unknown unit: a flexible track
    return { fr: 1 }
  }
  const out = []
  for (const tok of tokens) {
    const rep = /^repeat\(\s*(\d+)\s*,\s*(.+)\)$/.exec(tok)
    if (rep) {
      const inner = gridTracksOf(rep[2])
      if (!inner) return null
      for (let i = 0; i < Number(rep[1]); i++) out.push(...inner)
    } else if (/^repeat\(/.test(tok)) return null // auto-fill/auto-fit: decided by the width, unknown here
    else out.push(trackOf(tok))
  }
  return out
}

/** oj-flex class of each child of a grid (CSS auto-placement: in order, wrapping to a new row
 *  when the span does not fit). null if the grid has a single track (or it is unknown): it stacks. */
export function gridColClasses(template, colSpans, count, gap, templated = false) {
  const weights = gridTrackWeights(template)
  const gutter = gutterClassOf(gap, templated)
  if (weights.length < 2) return null
  const total = weights.reduce((a, b) => a + b, 0)
  // a track's edges rounded to twelfths (not each share on its own): a full row always adds up to
  // 12 — «300px 1fr 1fr» rounded share by share was 3 + 5 + 5 and the last one wrapped
  const edge = (track) => Math.round(12 * weights.slice(0, track).reduce((a, b) => a + b, 0) / total)
  const classes = []
  let cursor = 0
  for (let i = 0; i < count; i++) {
    const span = Math.max(1, Math.min(weights.length, (colSpans && colSpans[i]) || 1))
    if (cursor + span > weights.length) cursor = 0
    const twelfths = Math.max(1, Math.min(12, edge(cursor + span) - edge(cursor)))
    classes.push('oj-flex-item oj-sm-12 oj-md-' + twelfths + (twelfths < 12 ? ' ' + gutter : ''))
    cursor = (cursor + span) % weights.length
  }
  return classes
}

/**
 * The gutter after a grid column, as JET's padding class: the wire's ResponsiveGrid `gap` in steps of
 * 4px (`2rem` → 8x, what a zoned row of property lists asks for: one column's value used to run into
 * the next one's label), 2x when the grid names none. A slot TEMPLATE (`templated`: @Aside, a
 * CollectionDetail…) that names none sets its regions 24px apart — at 8px a cost summary touched the
 * field beside it —, and only while they are side by side.
 */
export function gutterClassOf(gap, templated = false) {
  const m = /^\s*(\d+(?:\.\d+)?)(px|rem|em)?\s*$/.exec(String(gap == null ? '' : gap))
  if (!m) return templated ? 'oj-md-padding-6x-end' : 'oj-sm-padding-2x-end'
  const px = Number(m[1]) * (m[2] === 'rem' || m[2] === 'em' ? 16 : 1)
  const steps = Math.max(1, Math.min(12, Math.round(px / 4)))
  return 'oj-sm-padding-' + steps + 'x-end'
}

/** The MIME type of a drag type: this way the target knows, while dragging (when it still
 *  cannot read the data), whether what is coming is its own. */
export const dragMimeOf = (type) => (type ? 'application/x-mateu-' + String(type).toLowerCase().replace(/[^a-z0-9.+-]/g, '-') : '')

/** A wire Avatar → what oj-avatar paints: initials (the given ones or the name's) and image. */
export function avatarOf(m) {
  const name = String((m && m.name) || '')
  const initials = (m && m.abbreviation) || name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')
  return { name, initials, src: m && m.image ? elementModuleUrl(m.image) : '' }
}

/** Rich text (richText/html/markdown) of a field or component → its sanitized HTML. */
export const RICH_TEXT_STEREOTYPES = { richText: true, html: true, markdown: true }
export function richHtmlOf(kind, value) {
  const text = value == null ? '' : String(value)
  return kind === 'markdown' ? markdownToHtml(text) : sanitizeHtml(text)
}

/** «colSpan of N columns» → the block's oj-flex class (twelfths, never more than 12). */
export function panelColClass(colSpan, columns) {
  const span = Math.max(1, Math.min(columns, colSpan > 0 ? colSpan : 1))
  const twelfths = Math.max(1, Math.min(12, Math.round((12 * span) / columns)))
  return 'oj-flex-item oj-sm-12 oj-md-' + twelfths + ' oj-sm-padding-2x-end'
}

export const TREND_TEXT = { up: '▲', down: '▼', neutral: '■' }
/** A KPI's accessible text, in reading order: "Revenue, 12.4k €, Last 7 days, +8%, …"
 *  (same as the web's: the period travels with the number it qualifies). */
export function metricAriaLabel({ title, value, unit, timeframe, trendLabel, description }) {
  const present = (s) => s != null && String(s).trim() !== ''
  const v = [value, unit].filter(present).map((s) => String(s).trim()).join(' ')
  return [title, v, timeframe, trendLabel, description].filter(present).map((s) => String(s).trim()).join(', ')
}
/** A MetricCard (KPI) ready for the template: big value, colored trend, and if it carries
 *  an actionId, a button that launches the action (e.g. the filtered search that explains it). */

/** A trend's colour: up is the good news, or down for a metric that is better low. */
export const TREND_COLOR = { up: 'success', down: 'danger', neutral: 'neutral' }
export function trendColorOf(trend, lowerIsBetter) {
  const color = TREND_COLOR[trend] || 'neutral'
  if (!lowerIsBetter) return color
  return { success: 'danger', danger: 'success' }[color] || color
}

/** The colour name of a trend's meaning (trendLook): success / danger / neutral. */
const TONE_COLOR = { good: 'success', bad: 'danger', neutral: 'neutral' }

export function metricOf(m, interp = (x) => x) {
  const title = interp(m.title || '')
  // the value interpolates like the texts around it (`value: ${state.visitors}` showed literally)
  const value = m.value == null ? '' : String(interp(String(m.value)))
  const unit = m.unit ? String(interp(m.unit)) : ''
  // the period the number covers ("Last 7 days"): under the value, and in the accessible text
  const timeframe = String(interp(m.timeframe || '') || '').trim()
  const trendLabel = m.trendLabel ? interp(m.trendLabel) : ''
  // an arrow and a colour only for a REAL trend ("▲ of 5" was a count drawn as growth), lowerIsBetter
  // applied (trendLook, conformance/client/kpi-trend.json); `trend` is what is drawn: '' when none
  const look = trendLook(m.trend, trendLabel, m.lowerIsBetter)
  const trend = look.direction === 'none' ? '' : look.direction
  const description = interp(m.description || '')
  return {
    title,
    // MetricCard.icon is NOT drawn on Redwood (owner's decision, 2026-10-24: "pure KPI, like in
    // Spectra"): oj-sp-scoreboard's metric card has no icon, and the band is painted exactly as
    // Spectra draws it — no icon slipped in front of the title.
    value,
    unit,
    timeframe,
    trendText: trend ? trendArrow(trend) + (trendLabel ? ' ' + trendLabel : '') : trendLabel,
    trendClass: 'oj-typography-body-sm ' + ({ success: 'mateu-trend-up', danger: 'mateu-trend-down' }[TONE_COLOR[look.tone]] || 'oj-text-color-secondary'),
    description,
    // the raw trend, for the scoreboard item (scoreboardTrendOf)
    trend,
    trendLabel,
    lowerIsBetter: !!m.lowerIsBetter,
    ariaLabel: metricAriaLabel({ title, value, unit, timeframe, trendLabel, description }),
    actionId: m.actionId || '',
    parameters: {},
  }
}

// ── Scoreboard → Spectra's oj-sp-scoreboard ─────────────────────────────────────────────────────
// The KPI band is Redwood's scoreboard: each MetricCard becomes one of its items
// ({id, title, metric, meta, periodChangeIndicator, trendColor, badge}). What the item has no
// property for is carried another way, never dropped: timeframe + description → meta (one line,
// the full text in its tooltip and in the card's accessible name); a trend whose label reads as a
// percentage ("+8% vs last month") → the period-change indicator (arrow, %, comparison period);
// any other trend ("+112", "stable") → a subtle badge with the arrow, coloured by the trend; the
// drill-in (actionId) is added by installScoreboards (poc/displayDom.mjs), keyed by the item id, on
// the card's own item action. MetricCard.icon is not shown: the card is Spectra's, as Spectra draws it.
const PERCENT_TREND = /^\s*([+\-−]?)\s*(\d+(?:[.,]\d+)?)\s*%\s*(.*)$/

/** A metric's trend as the scoreboard draws it: {periodChangeIndicator} for a percentage,
 *  {badge} for anything else, {} without a trend. */
export function scoreboardTrendOf(rawTrend, trendLabel, lowerIsBetter) {
  const label = String(trendLabel || '').trim()
  if (!rawTrend && !label) return {}
  // a real trend only (trendLook): a count beside `up` ("of 5") is a plain badge, no arrow, no colour
  const look = trendLook(rawTrend, label, lowerIsBetter)
  const trend = look.direction === 'none' ? '' : look.direction
  const color = TONE_COLOR[look.tone]
  const pct = trend ? label.match(PERCENT_TREND) : null
  if (pct) {
    const magnitude = Number(pct[2].replace(',', '.'))
    // an explicit sign wins; without one, the trend says which way it went
    const negative = pct[1] === '-' || pct[1] === '−' || (!pct[1] && trend === 'down')
    return { periodChangeIndicator: { value: negative ? -magnitude : magnitude, comparisonPeriod: pct[3].trim() }, trendColor: color }
  }
  const glyph = trendArrow(trend)
  return { badge: { text: [glyph, label].filter(Boolean).join(' '), status: color }, trendColor: color }
}

/** One MetricCard (already projected by metricOf) → an oj-sp-scoreboard item. */
export function scoreboardItemOf(metric, index) {
  return {
    id: 'k' + index,
    _rowNumber: index,
    title: metric.title,
    metric: [metric.value, metric.unit].filter((s) => s != null && String(s).trim() !== '').join(' '),
    meta: [metric.timeframe, metric.description].filter((s) => s && String(s).trim()).join(' · '),
    ...scoreboardTrendOf(metric.trend, metric.trendLabel, metric.lowerIsBetter),
  }
}

let scoreboardSeq = 0
/** The Spectra half of a scoreboard atom (recomputed when a MetricCard joins the band). */
export function scoreboardAtomOf(metrics) {
  const sbItems = (metrics || []).map(scoreboardItemOf)
  return {
    // the element's id: oj-sp-scoreboard names each card `<id>_kpi_<key>` ('undefined_kpi_k0' without one)
    sbId: 'mateuKpis' + (++scoreboardSeq),
    sbItems,
    sbProvider: dataProviderFactory ? dataProviderFactory(sbItems) : null,
    // any card that drills in: the band then reads as clickable
    sbActionable: (metrics || []).some((m) => !!m.actionId),
  }
}

// Chart.js (the wire's vocabulary) → JET's oj-chart
export const CHART_TYPES = {
  bar: { type: 'bar' }, line: { type: 'line' }, pie: { type: 'pie' }, doughnut: { type: 'pie', innerRadius: 0.55 },
  radar: { type: 'line', polar: true }, polarArea: { type: 'bar', polar: true },
  scatter: { type: 'line', markersOnly: true }, bubble: { type: 'line', markersOnly: true },
}
/** A chart's text alternative: «Name. Series: label value, label value; …» (WCAG 1.1.1). */
export function chartTextAlternativeOf(title, datasets, labels, pie) {
  const parts = (datasets || []).map((d, si) => {
    const values = (d.data || []).map((v, i) => (labels[i] != null ? String(labels[i]) + ' ' : '') + (v == null ? '' : String(v)))
    const name = d.label && d.label !== title ? d.label : (!d.label && datasets.length > 1 ? 'Series ' + (si + 1) : '')
    return (name ? name + ': ' : '') + values.join(', ')
  })
  return [title, parts.join('; ')].filter(Boolean).join('. ')
}

/** A Chart (series × labels) or a TrendChart (one series) → oj-chart atom: the precomputed
 *  ITEMS ({series, group, value}); in a pie each label is a series (a slice). */
export function chartAtomOf(m, t, interp = (x) => x) {
  const trend = t === 'TrendChart'
  const labels = (trend ? m.labels : m.chartData && m.chartData.labels) || []
  const datasets = trend
    ? [{ label: m.title || '', data: m.values || [] }]
    : ((m.chartData && m.chartData.datasets) || [])
  const spec = trend ? { type: m.area ? 'area' : 'line' } : (CHART_TYPES[m.chartType] || CHART_TYPES.bar)
  const pie = spec.type === 'pie'
  const items = []
  // a TrendChart's `color` is its line's (it was drawn in the default palette)
  const color = trend && m.color ? String(m.color) : null
  datasets.forEach((d, si) => (d.data || []).forEach((value, i) => {
    const label = labels[i] != null ? String(labels[i]) : String(i + 1)
    const num = value == null || value === '' ? null : Number(value)
    items.push({
      _rowNumber: items.length,
      id: si + ':' + i,
      // a non-number (NaN) made oj-chart write `<path d="MNaN…">`: a gap instead
      value: Number.isFinite(num) ? num : null,
      // what the chart's action is told of this point (the web's chartPointParameters)
      ...(m.actionId ? { point: { _label: labels[i] ?? null, _dataset: d.label ?? null, _index: i, _value: value } } : {}),
      series: pie ? label : (d.label || 'Series ' + (si + 1)),
      group: pie ? (d.label || 'Total') : label,
      ...(color ? { color } : {}),
    })
  }))
  // a pie's slice labels: JET formats percentages to 3 significant digits («9.00%» beside «21.0%»);
  // ours carry one decimal at most, the same for every slice
  if (pie) {
    const totals = {}
    for (const it of items) totals[it.group] = (totals[it.group] || 0) + (it.value || 0)
    for (const it of items) {
      const pct = totals[it.group] ? (100 * (it.value || 0)) / totals[it.group] : 0
      it.label = (Math.round(pct * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 }) + '%'
    }
  }
  return {
    isChart: true,
    title: trend ? interp(m.title || '') : '',
    chartType: spec.type,
    coordinateSystem: spec.polar ? 'polar' : 'cartesian',
    innerRadius: spec.innerRadius || 0,
    lineType: spec.markersOnly ? 'none' : 'auto',
    markerDisplayed: spec.markersOnly ? 'on' : 'auto',
    // a legend only when there is something to tell apart (the web's chartLook)
    legend: !trend && (datasets.length > 1 || pie) ? 'on' : 'off',
    // pressing a point runs it: JET's own drilling (pointer and keyboard)
    drilling: !trend && m.actionId ? 'on' : 'off',
    actionId: (!trend && m.actionId) || '',
    // a TrendChart is the compact trend line the web draws, not a full chart: no axes, short
    axisRendered: trend ? 'off' : 'on',
    chartStyle: { width: '100%', height: trend ? '7rem' : pie ? '18rem' : '16rem' },
    color: color || '',
    // a TrendChart's colour is its series' (an item colour does not reach a line/area series)
    colors: color ? [color] : undefined,    items,
    // WCAG 1.1.1: what the chart draws, as text a screen reader reads (a hidden span by the chart)
    textAlternative: chartTextAlternativeOf(trend ? interp(m.title || '') : '', datasets, labels, pie),
    provider: dataProviderFactory ? dataProviderFactory(items) : null,
  }
}

/** Is it a RICH atom (a real display, not a loose field)? When a screen's content
 *  brings them, the generic form is superfluous: its fields are already seen in them. */
export const RICH_ATOM_FLAGS = [
  'isEntityHeader', 'isTaskProgress', 'isMeter', 'isStatusList', 'isLedger', 'isPayment',
  'isResourceGrid', 'isAddOns', 'isStat', 'isNotice', 'isPropertyRow',
  // PMS challenge: any NEW atom has to be here — otherwise, on a page that also
  // carries fields the generic form wins (it only paints fields) and the atom disappears
  'isAnchor', 'isQueue', 'isPlanning', 'isCollapsible', 'isActionPanel', 'isLinkCloud', 'isRecordMerge', 'isMatrix', 'isChart', 'isScoreboard', 'isCalendar', 'isPopover', 'isDropZone', 'isGantt', 'isImage', 'isAvatar', 'isGallery', 'isRichText', 'isCode', 'isMap',
  // the display components of core/display.mjs
  'isKanban', 'isTimeline', 'isPricing', 'isOrgChart', 'isHeatmap', 'isFunnel', 'isFeatureGrid', 'isTestimonials',
  'isCallout', 'isComments', 'isFileList', 'isChecklist', 'isComparison', 'isProcessMonitor', 'isSkeleton', 'isIcon',
  'isTooltip', 'isContextMenu', 'isMenuBar', 'isDirectory', 'isMessages', 'isMessageInput', 'isMessageBox', 'isMasterFold', 'isChatComponent', 'isBpmn',
  'isWorkflow', 'isCookieConsent', 'isConfirmDialog', 'isBreadcrumbs', 'isCarouselPager',
  'isHero', 'isEmptyStateAtom', 'isProgressBar', 'isCustomSlot',
  // a MicroFrontend embedding a whole app: the app framed (content.mjs withSubresources)
  'isAppFrame', 'isIslandBanner',
  // a Listing nested in a templated page's content (core/listing.mjs nestedListingAtomOf)
  'isNestedListing',
  // a grid field edited in its rows (core/gridRows.mjs)
  'isRowsInPlace',
  // a long VirtualList (JET's virtualised oj-list-view)
  'isVirtualList',
  // a layout box (isCells) holding any of the above: core/content.mjs cellsAtomOf
  'isCellsRich',
]

/** The atoms a CELL of a layout box (isCells) can paint — the branches of atoms.html that make-html
 *  copies into the cell template. A box whose children project to anything else is not built (the
 *  children keep the stacked projection), so adding a flag here means "safe to nest one level". */
export const CELL_ATOM_FLAGS = [
  'isText', 'isHeading', 'isRow', 'isAnchor', 'isBadge', 'isButtons', 'isIcon', 'isImage', 'isAvatar',
  'isMasterFold', 'isNotice', 'isBullets', 'isSeparator', 'isStat', 'isMeter', 'isProgressBar', 'isProgress', 'isOffer',
  'isChart', 'isCallout', 'isPropertyRow', 'isEmptyStateAtom', 'isSkeleton', 'isRichText', 'isChecklist', 'isContextMenu',
  // LEFT OUT (each copy costs the page ~1 MB over its 38 surfaces): StatusList, Scoreboard, EntityHeader,
  // Ledger, TaskProgress, CommentThread — a box holding one keeps the stacked projection / column blocks
]
export function isRichAtom(a) {
  return !!a && RICH_ATOM_FLAGS.some((flag) => a[flag])
}

/** Is this button block the wizard's FOOTER (Back / Next / the completion action)? */
export function isWizardNavAtom(a) {
  return !!(a && a.isButtons && (a.buttons || []).some((b) => b.actionId === 'back' || b.actionId === 'next'))
}

/**
 * A wizard's current STEP, ready to paint: { title, content, sections, nav }.
 *
 * - content: the step's display blocks (hostContentOf in wizard mode, with the island merged).
 * - sections: the step's fields grouped by @Section (formSectionsOf), or [] if the content
 *   is RICH (the same rule as the host: the header/property rows already show that data).
 * - Each field ONCE: the FormFields the form paints (with their real widget: select,
 *   date…) are removed from the content, where they would only be a text oj-input-text — before they
 *   appeared twice, above as text and below with their dropdown. Those of a merged island (fromNested)
 *   belong to another context and stay.
 * - In HORIZONTAL (train on top) the wire's Back/Next footer moves from the content to `nav` (the
 *   footer bar), and the wizard's title (its h2) moves to `title` if the page brings no other.
 */
export function wizardStepViewOf(ctx, islandBlocks, opts = {}) {
  const wizard = wizardOf(ctx)
  if (!wizard) return null
  let content = hostContentOf(ctx, islandBlocks,
    { forWizard: true, keepWizardNav: wizard.horizontal, title: opts.title || '' }) || []
  let sections = opts.sections || []
  if (content.some((block) => (block.items || []).some(isRichAtom))) sections = []
  const onForm = new Set()
  for (const section of sections) for (const f of section.fields || []) onForm.add(f.fieldId)
  let title = opts.title || ''
  let nav = []
  let subtitleDropped = false
  content = content.map((block) => {
    let movedToForm = 0
    const items = block.items.map((a) => {
      if (!a.isFormLayout || a.fromNested) return a
      const kept = a.fields.filter((f) => !onForm.has(f.fieldId))
      movedToForm += a.fields.length - kept.length
      return kept.length === a.fields.length ? a : { ...a, fields: kept }
    }).filter((a) => {
      if (a.isFormLayout && !a.fields.length) return false
      if (a.isInput && !a.fromNested && onForm.has(a.fieldId)) { movedToForm++; return false }
      // the wizard's title (its h2) goes to the header — the h1 above the train, or the guided
      // process's process title —, and its subtitle with it: neither is repeated in the step
      if (a.isText && a.isH2 && (!title || a.text === title || a.text === wizard.title)) {
        if (!title) title = a.text
        return false
      }
      if (!subtitleDropped && wizard.subtitle && a.isText && !a.isHeading && a.text === wizard.subtitle) {
        subtitleDropped = true
        return false
      }
      if (wizard.horizontal && isWizardNavAtom(a)) { nav = a.buttons; return false }
      return true
    })
    // a @Section card whose fields went to the form keeps only its title: the form
    // already paints that section with its heading — drop the empty card
    const onlyHeadings = items.every((a) => a.isText && a.isHeading)
    return { ...block, items: movedToForm && onlyHeadings ? [] : items }
  }).filter((block) => block.items.length)
  // the step's label is already painted by the step header (the h2 under the train, or the
  // guided process's step title): a @Section named like its step does not repeat it
  const stepLabel = wizard.currentLabel
  sections = sections.map((section) => (
    stepLabel && section.title && section.title.trim() === stepLabel.trim()
      ? { ...section, title: '', hasTitle: false }
      : section))
  // the ADVANCE action (Next, or the completion one) is the footer's call to action
  nav = nav.map((b) => ({
    ...b,
    chroming: b.actionId === 'back' ? 'outlined' : 'callToAction',
  }))
  return { wizard, title: title || wizard.title, subtitle: wizard.subtitle, content, sections, nav }
}
