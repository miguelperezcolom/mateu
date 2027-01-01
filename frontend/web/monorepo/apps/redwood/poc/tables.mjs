import { surfaceAtomOf } from './surfaces.mjs'
import { shortcutMatches } from './actionPanels.mjs'
import { actionState } from './actionTree.mjs'
import { clearTableSelection, selectedRowsOf, selectionOfKeySet } from './core/listing.mjs'
// Listing ROW TONES (@RowStatus) and GROUP rows (@GroupBy) on JET's oj-table.
// oj-table has no per-row class (only cell templates or a whole-row template that
// would force repainting every column by hand), so a minimal pass over the DOM: each `tr`
// of #mateuTable's body gets its row's class (same position: the page is painted whole,
// without virtualisation). A MutationObserver repeats it when JET repaints (sort, page, refresh).

let tones = []
// per row on screen: its place in a TREE listing (level, expandable, expanded) and whether it is the
// row the page shows (the current one) — or null for a row of a plain listing that is neither
let rowMarks = []
// per row on screen: whether it starts a group of a SPAN grouping (listing.mjs spanCellRows `_groupStart`)
let groupStarts = []

/** The tones of the rows on screen, in order (from listingOf(...).rows: each one's _tone), and their
 *  tree / current marks (treeRowMarksOf). */
export function setListingTones(rows) {
  tones = (rows || []).map((r) => (r && r._tone) || '')
  groupStarts = (rows || []).map((r) => !!(r && r._groupStart))
  rowMarks = treeRowMarksOf(rows)
  applyRowTonesSoon()
}

/**
 * What a TREE listing's rows say to assistive technology, and which row is the CURRENT one (the
 * record the page shows), from the listing's rows (listingOf: `_treeDepth`, `__hasChildren`,
 * `__uiValue` = open, `__current`): `{ level, expandable, expanded, current, key, uiKey }` per row,
 * level 1-based (aria-level); null for a row with nothing to say. oj-table draws a tree listing as
 * flattened rows (the disclosure is the first column's), so the treegrid semantics — aria-level,
 * aria-expanded, aria-selected — are laid on its rows here (applyTreeMarks).
 */
export function treeRowMarksOf(rows) {
  return (rows || []).map((r) => {
    if (!r || typeof r !== 'object') return null
    const tree = r._treeDepth != null
    if (!tree && !r.__current) return null
    return {
      level: tree ? r._treeDepth + 1 : 0,
      expandable: !!r.__hasChildren,
      expanded: !!r.__hasChildren && !!r.__uiValue,
      current: !!r.__current,
      key: r._rowNumber,
    }
  })
}

/** The row a treegrid key leads to from row `i` (WAI-ARIA treegrid, row focus): → opens a closed
 *  row, else goes to its first child; ← closes an open row, else goes to its parent; ↑/↓ the row
 *  above/below. `{ toggle }`
 *  (open/close row i), `{ move: j }`, or null (nothing to do: the table keeps the key). */
export function treeKeyMoveOf(marks, i, key) {
  const m = marks && marks[i]
  if (!m || !m.level) return null
  if (key === 'ArrowRight') {
    if (m.expandable && !m.expanded) return { toggle: i }
    if (m.expandable && m.expanded && marks[i + 1] && marks[i + 1].level > m.level) return { move: i + 1 }
    return null
  }
  // ↑/↓ are ours too on a tree: after a node opens or closes the table is repainted and JET's own
  // ↑/↓ restart from the first row, whatever its current row says
  if (key === 'ArrowDown') return marks[i + 1] ? { move: i + 1 } : null
  if (key === 'ArrowUp') return i > 0 ? { move: i - 1 } : null
  if (key === 'ArrowLeft') {
    if (m.expandable && m.expanded) return { toggle: i }
    for (let j = i - 1; j >= 0; j--) if (marks[j] && marks[j].level && marks[j].level < m.level) return { move: j }
    return null
  }
  return null
}

const CURRENT_ROW_CLASS = 'mateu-row-current'

/** Lays the marks on the table's rows: treegrid role, aria-level/-expanded, the current row selected. */
function applyTreeMarks(table, trs) {
  const tree = rowMarks.some((m) => m && m.level)
  const grid = table.querySelector('table')
  if (grid) {
    if (tree && grid.getAttribute('role') !== 'treegrid') grid.setAttribute('role', 'treegrid')
    else if (!tree && grid.getAttribute('role') === 'treegrid') grid.setAttribute('role', 'grid')
  }
  trs.forEach((tr, i) => {
    const m = rowMarks[i]
    const set = (name, value) => { if (value == null) { if (tr.hasAttribute(name)) tr.removeAttribute(name) } else if (tr.getAttribute(name) !== value) tr.setAttribute(name, value) }
    set('aria-level', m && m.level ? String(m.level) : null)
    set('aria-expanded', m && m.level && m.expandable ? String(m.expanded) : null)
    set('aria-selected', m && m.current ? 'true' : (tree ? 'false' : null))
    if (m && m.current) tr.classList.add(CURRENT_ROW_CLASS)
    else tr.classList.remove(CURRENT_ROW_CLASS)
  })
}

// after a keyboard toggle the table repaints its rows: the row the user was on gets the focus back
let pendingFocusKey = null

function focusRowSoon(table, key, frames = 20) {
  if (typeof requestAnimationFrame === 'undefined') return
  let left = frames
  const tick = () => {
    // once the table painted the rows now projected, the row is set by its key AND its index: by
    // the key alone JET takes it without its index and its own ↑/↓ restart from the top
    const index = rowMarks.findIndex((m) => m && String(m.key) === String(key))
    const painted = table.querySelectorAll('tbody tr').length === rowMarks.length
    if (index >= 0 && painted) {
      try { table.currentRow = { rowKey: key, rowIndex: index } } catch (ignored) { /* not painted yet */ }
    }
    const cr = table.currentRow
    if (cr && String(cr.rowKey) === String(key) && cr.rowIndex != null) {
      const target = [...table.querySelectorAll('tbody tr')][cr.rowIndex]
      const cell = target ? target.querySelector('td') : null
      if (cell && typeof cell.focus === 'function' && !table.contains(document.activeElement)) cell.focus()
      return
    }
    if (--left > 0) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/** The row index (in the marks) the table's current row is: by its KEY — after a repaint JET may know
 *  the key and not yet the index. -1 when there is none. */
export function currentRowIndexOf(marks, currentRow) {
  if (!currentRow) return -1
  if (currentRow.rowKey != null) {
    const i = (marks || []).findIndex((m) => m && String(m.key) === String(currentRow.rowKey))
    if (i >= 0) return i
  }
  return currentRow.rowIndex != null ? currentRow.rowIndex : -1
}

/** The treegrid keys on a tree listing's table (heard in capture, before oj-table moves the cell). */
function installTreeKeys(doc) {
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const table = e.target && typeof e.target.closest === 'function' ? e.target.closest('#mateuTable') : null
    if (!table || !rowMarks.some((m) => m && m.level)) return
    // a key typed INTO an editor of the row is the editor's
    if (e.target.closest('input, textarea, oj-input-text, oj-input-number, oj-select-single, oj-c-select-single')) return
    const trs = [...table.querySelectorAll('tbody tr')]
    const tr = e.target.closest('tr')
    let i = tr ? trs.indexOf(tr) : -1
    if (i < 0) i = currentRowIndexOf(rowMarks, table.currentRow)
    const plan = treeKeyMoveOf(rowMarks, i, e.key)
    if (!plan) return
    e.preventDefault()
    e.stopPropagation()
    if (plan.toggle != null) {
      const button = trs[plan.toggle] && trs[plan.toggle].querySelector('.mateu-tree-cell oj-button')
      const inner = button && (button.querySelector('button') || button)
      if (!inner) return
      pendingFocusKey = rowMarks[plan.toggle].key
      inner.click()
      focusRowSoon(table, pendingFocusKey)
      return
    }
    const key = rowMarks[plan.move] && rowMarks[plan.move].key
    if (key != null) focusRowSoon(table, key, 2)
  }, true)
}

export const toneClassOf = (tone) => (tone ? 'mateu-row-tone-' + tone : '')
/** A span grouping's group start: a stronger top rule (app.css), never above the page's first row. */
export const GROUP_START_CLASS = 'mateu-row-group-start'

function applyRowTones(doc) {
  const table = doc.getElementById('mateuTable')
  if (!table) return 0
  const trs = table.querySelectorAll('tbody tr')
  applyTreeMarks(table, trs)
  let n = 0
  trs.forEach((tr, i) => {
    const want = toneClassOf(tones[i])
    for (const c of [...tr.classList]) if (c.startsWith('mateu-row-tone-') && c !== want) tr.classList.remove(c)
    if (want && !tr.classList.contains(want)) { tr.classList.add(want); n++ }
    tr.classList.toggle(GROUP_START_CLASS, !!groupStarts[i])
  })
  return n
}

function applyRowTonesSoon(frames = 10) {
  if (typeof requestAnimationFrame === 'undefined' || typeof document === 'undefined') return
  let left = frames
  // a frame can come after the page (or a test's DOM) went away
  const tick = () => { if (typeof document === 'undefined') return; applyRowTones(document); if (--left > 0) requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
}

/** Watches (once) the oj-table's repaints to put the tones back (and gives cut cells their title). */
export function installRowTones(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuRowTones || typeof MutationObserver === 'undefined') return
  doc.__mateuRowTones = true
  installCellTitles(doc)
  installTreeKeys(doc)
  let pending = false
  new MutationObserver(() => {
    if (pending || !(tones.some(Boolean) || rowMarks.some(Boolean) || groupStarts.some(Boolean))) return
    pending = true
    requestAnimationFrame(() => { pending = false; applyRowTones(doc) })
  }).observe(doc.body, { childList: true, subtree: true })
}

// ── CUT cells: the listing's oj-table in layout="fixed" (default column sizing, listing.mjs
// columnSizingOf) cuts a text longer than its column with an ellipsis (white-space: nowrap). The
// whole text goes to the cell's title while the pointer is on it — only when it IS cut, and never
// over a title of its own.
const AUTO_TITLE = 'data-mateu-auto-title'

/** The title a cell earns: its whole text when it overflows its width; '' when it fits. */
export function overflowTitleOf(cell) {
  if (!cell || !(cell.scrollWidth > cell.clientWidth + 1)) return ''
  return String(cell.textContent || '').replace(/\s+/g, ' ').trim()
}

function installCellTitles(doc) {
  doc.addEventListener('mouseover', (e) => {
    const td = e.target && typeof e.target.closest === 'function' ? e.target.closest('#mateuTable td') : null
    if (!td || (td.getAttribute('title') && !td.hasAttribute(AUTO_TITLE))) return
    const title = overflowTitleOf(td)
    if (title) { td.setAttribute('title', title); td.setAttribute(AUTO_TITLE, '') }
    else if (td.hasAttribute(AUTO_TITLE)) { td.removeAttribute('title'); td.removeAttribute(AUTO_TITLE) }
  }, true)
}

// ── record header FIXED and compact on scroll (OPERA's «business card») ─────────────
/** Marks the body with mateu-scrolled as soon as the page leaves the header behind: app.css paints the
 *  compact .mateu-sticky-header band (less air, no strip, with shadow). The page is the window, or —
 *  an embedded <mateu-ui shell="true">, which scrolls its own content — the component's content box
 *  (.mateu-embedded-scroller): heard in capture, since an element's scroll does not bubble. Any other
 *  scrolled box (a table, a drawer body) is not the page. */
export function installStickyHeader(win = typeof window !== 'undefined' ? window : null) {
  if (!win || win.__mateuStickyHeader) return
  win.__mateuStickyHeader = true
  let on = false
  win.addEventListener('scroll', (event) => {
    const target = event && event.target
    const box = target && target.classList && target.classList.contains('mateu-embedded-scroller') ? target : null
    if (target && !box && target !== win && target !== win.document && target !== win.document.documentElement) return
    const now = (box ? box.scrollTop : win.scrollY) > 48
    if (now !== on) { on = now; win.document.body.classList.toggle('mateu-scrolled', now) }
  }, { passive: true, capture: true })
}

// ── @OnRowSelected on a GRID field (a list with columns inside a form): a click on a row — or the
// declared base combination plus a number key (ctrl+shift+2 = the second row, top row or keypad) —
// runs the field's onItemSelectionActionId with the row in `_clickedRow`, as the web grid does.
// Read-only grids too: this is the master/detail idiom. The grid's root carries the action, the
// shortcut and its rows (data-row-select-*, the isGrid atom); the action goes back to the grid's
// SURFACE (an inline island's).
let rowSelectSink = null

// The row last selected on each grid field, by fieldId: later actions of the form carry it as
// `<fieldId>_selected_items` (the web grid writes the same key into its state), so an action of a
// nested level — nested-form-action-conditions-prices-applyRate — reads the selection of ITS grid
// (conditions-prices-rates_selected_items) at any depth (design/backoffice-components.md A6).
const gridSelections = {}
// the oj-table a grid's MULTIPLE selection was read from (a bulk bar's grid): a re-projection
// replaces the table — a new one with nothing checked — and the old selection goes with it
const gridSelectionTables = {}
export function rememberGridSelection(fieldId, row) {
  if (fieldId) gridSelections[String(fieldId)] = row == null ? [] : [row]
  if (fieldId) delete gridSelectionTables[String(fieldId)]
}
/** The rows checked on a grid field with a bulk bar (design/backoffice-components.md §4), read off
 *  `table` — they travel as `<fieldId>_selected_items` while that table is on screen. */
export function rememberGridRows(fieldId, rows, table) {
  if (!fieldId) return
  gridSelections[String(fieldId)] = Array.isArray(rows) ? rows : []
  if (table) gridSelectionTables[String(fieldId)] = table
  else delete gridSelectionTables[String(fieldId)]
}
export function clearGridSelections() {
  for (const k of Object.keys(gridSelections)) delete gridSelections[k]
  for (const k of Object.keys(gridSelectionTables)) delete gridSelectionTables[k]
}

/**
 * `componentState` with `<fieldId>_selected_items` for every grid field of it whose row is selected
 * — only while that row is still among the field's rows (a reload that dropped it drops the
 * selection), and never over a selection the state already carries.
 */
export function withGridFieldSelections(componentState) {
  let out = componentState
  for (const [fieldId, selected] of Object.entries(gridSelections)) {
    const key = fieldId + '_selected_items'
    const table = gridSelectionTables[fieldId]
    if (table && table.isConnected === false) { delete gridSelections[fieldId]; delete gridSelectionTables[fieldId]; continue }
    const rows = componentState && componentState[fieldId]
    if (!Array.isArray(rows) || (componentState && componentState[key] !== undefined)) continue
    const plain = (r) => JSON.stringify(r && typeof r === 'object'
      ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== '_rowNumber' && !k.startsWith('__'))) : r)
    const present = new Set(rows.map(plain))
    const still = selected.filter((r) => present.has(plain(r)))
    if (!still.length) continue
    if (out === componentState) out = { ...componentState }
    out[key] = still
  }
  return out
}

export function setRowSelectSink(fn) { rowSelectSink = typeof fn === 'function' ? fn : null }

const rowsOfSelectHost = (host) => {
  try { const rows = JSON.parse(host.getAttribute('data-row-select-rows') || '[]'); return Array.isArray(rows) ? rows : [] } catch (e) { return [] }
}

/** The row (0-based) a base combination + number key selects, or null: the shortcut is the BASE
 *  combination («ctrl+shift»), the number (top row or keypad) is the row's position. */
export function rowShortcutIndexOf(shortcut, e) {
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(String((e && e.code) || '')) || /^([1-9])$/.exec(String((e && e.key) || ''))
  if (!shortcut || !m) return null
  const combo = String(shortcut).toLowerCase().replace(/\s+/g, '')
  return shortcutMatches(combo + '+' + m[1], e) ? Number(m[1]) - 1 : null
}

export function installRowSelection(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuRowSelection) return
  doc.__mateuRowSelection = true
  const select = (host, index) => {
    const rows = rowsOfSelectHost(host)
    if (!rowSelectSink || index == null || index < 0 || index >= rows.length) return false
    rememberGridSelection(host.getAttribute('data-row-select-field'), rows[index])
    rowSelectSink(host.getAttribute('data-row-select-action'), { _clickedRow: rows[index] }, surfaceAtomOf(host))
    return true
  }
  doc.addEventListener('click', (e) => {
    const target = e.target && e.target.closest ? e.target : null
    const host = target && target.closest('[data-row-select-action]')
    if (!host || !host.getAttribute('data-row-select-action')) return
    // a control inside a cell does its own thing
    if (target.closest('oj-button, button, a, input, oj-input-text, oj-select-single, oj-switch')) return
    const table = target.closest('oj-table')
    const ctx = table && typeof table.getContextByNode === 'function' ? table.getContextByNode(target) : null
    if (!ctx || ctx.rowIndex == null || (ctx.subId && ctx.subId !== 'oj-table-cell')) return
    select(host, ctx.rowIndex)
  })
  doc.addEventListener('keydown', (e) => {
    if (!e.ctrlKey && !e.altKey && !e.metaKey) return
    for (const host of doc.querySelectorAll('[data-row-select-shortcut]')) {
      const sc = host.getAttribute('data-row-select-shortcut')
      if (!sc || !(host.getClientRects && host.getClientRects().length)) continue
      const index = rowShortcutIndexOf(sc, e)
      if (index != null && select(host, index)) { e.preventDefault(); e.stopPropagation(); return }
    }
  }, true)
}

// ── BULK BAR (design/backoffice-components.md §4) ─────────────────────────────────────────────
// Spectra has no bulk bar: Redwood's "table with selection" puts the actions on the selected rows in
// a toolbar over the table. The bar (an oj-toolbar, the isGrid atom's / the listing's) is painted
// HIDDEN; the selection is DOM state of the oj-table, so this pass — not a round trip, not a
// re-projection (a new table would lose its checks) — shows it while rows are checked, writes
// «{n} selected» and re-reads each action's rule (enabledWhen / rowsSelectedRequired) with the
// checked rows. A grid field's rows then travel as `<fieldId>_selected_items` (rememberGridRows),
// a listing's as crud_selected_items (its own selection chain).

/** A bulk action's enablement for the checked `rows` (its bulkRuleOf JSON): {enabled, reason}. */
export function bulkControlStateOf(ruleJson, rows) {
  let rule = null
  try { rule = ruleJson ? JSON.parse(ruleJson) : null } catch (e) { rule = null }
  if (!rule) return { enabled: true, reason: '' }
  const st = actionState(rule, { selection: Array.isArray(rows) ? rows : [] })
  return { enabled: st.enabled, reason: st.enabled ? '' : (st.reason || '') }
}

/** «{count} selected» for `n` rows (the template travels with the bar, in the page's language). */
export function bulkCountTextOf(template, n) {
  return String(template || '{count}').replace(/\{count\}/g, String(n))
}

const bulkBarOfTable = (doc, table) => {
  const host = table.closest && table.closest('[data-bulk-host]')
  const own = host && host.querySelector('.mateu-bulk-bar')
  if (own) return own
  return table.id ? doc.querySelector('.mateu-bulk-bar[data-bulk-for="' + table.id + '"]') : null
}
const tableOfBulkBar = (doc, bar) => {
  if (bar.dataset.bulkFor) return doc.getElementById(bar.dataset.bulkFor)
  const host = bar.closest('[data-bulk-host]')
  return host ? host.querySelector('oj-table') : null
}
const bulkRowsOf = (bar) => {
  try { const rows = JSON.parse(bar.getAttribute('data-bulk-rows') || '[]'); return Array.isArray(rows) ? rows : [] } catch (e) { return [] }
}

/** A checked row as it travels: without the client's own keys. */
export function sentRowOf(r) {
  return r && typeof r === 'object' ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== '_rowNumber' && !k.startsWith('__'))) : r
}

/** Paints `bar` for the rows checked now on its table. */
export function refreshBulkBar(doc, bar, rowSet) {
  const table = tableOfBulkBar(doc, bar)
  const keySet = rowSet || (table && table.selected && table.selected.row)
  const picked = selectedRowsOf(bulkRowsOf(bar), selectionOfKeySet(keySet))
  // the rows as the server sent them (the client's own keys — _rowNumber, __… — left out)
  if (bar.dataset.bulkField) rememberGridRows(bar.dataset.bulkField, picked.map(sentRowOf), table)
  bar.hidden = picked.length === 0
  bar.classList.toggle('mateu-bulk-bar-shown', picked.length > 0)
  const count = bar.querySelector('.mateu-bulk-count')
  if (count) count.textContent = bulkCountTextOf(bar.getAttribute('data-count-text'), picked.length)
  for (const el of bar.querySelectorAll('[data-bulk-rule]')) {
    const st = bulkControlStateOf(el.getAttribute('data-bulk-rule'), picked)
    el.disabled = !st.enabled
    if (st.reason) { el.setAttribute('aria-description', st.reason); el.setAttribute('title', st.reason) } else { el.removeAttribute('aria-description'); el.removeAttribute('title') }
  }
  for (const menu of bar.querySelectorAll('oj-menu')) if (typeof menu.refresh === 'function') { try { menu.refresh() } catch (e) { /* not upgraded yet */ } }
  const toolbar = bar.querySelector('oj-toolbar')
  if (picked.length && toolbar && typeof toolbar.refresh === 'function') { try { toolbar.refresh() } catch (e) { /* not upgraded yet */ } }
  return picked
}

export function installBulkBars(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuBulkBars) return
  doc.__mateuBulkBars = true
  // oj-table's selectedChanged does not bubble: heard in CAPTURE on the document
  doc.addEventListener('selectedChanged', (e) => {
    const table = e.target
    if (!table || String(table.tagName).toLowerCase() !== 'oj-table') return
    const bar = bulkBarOfTable(doc, table)
    if (!bar) return
    const value = e.detail && e.detail.value
    refreshBulkBar(doc, bar, value && value.row)
  }, true)
  // «Clear selection»: unchecks the table, whose selectedChanged hides the bar
  doc.addEventListener('ojAction', (e) => {
    const button = e.target && e.target.closest ? e.target.closest('.mateu-bulk-clear') : null
    if (!button) return
    const bar = button.closest('.mateu-bulk-bar')
    const table = bar && tableOfBulkBar(doc, bar)
    if (table) clearTableSelection(table)
    if (bar) refreshBulkBar(doc, bar, { values: () => [] })
  }, true)
}

/**
 * Infinite scrolling: the «Show more» under the rows of a `.mateu-more-rows` is pressed by itself
 * when it comes into view — once per number of rows, so an answer that is on its way is not asked
 * for twice. The button stays for who does not scroll (and where there is no IntersectionObserver).
 */
export function installMoreRows(doc = typeof document !== 'undefined' ? document : null) {
  const win = doc && doc.defaultView
  if (!win || doc.__mateuMoreRows || !win.IntersectionObserver || !win.MutationObserver) return
  doc.__mateuMoreRows = true
  const press = (el) => {
    const rows = el.getAttribute('data-rows') || ''
    if (el.__mateuAskedAt === rows) return
    el.__mateuAskedAt = rows
    const button = el.querySelector('button') || el
    button.click()
  }
  const seen = new win.IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) press(entry.target)
  }, { rootMargin: '0px 0px 300px 0px' })
  const watch = (root) => {
    if (!root || root.nodeType !== 1) return
    const found = root.matches('.mateu-more-rows') ? [root] : [...root.querySelectorAll('.mateu-more-rows')]
    // (observing again reports again: more rows arrived and the end may still be on screen)
    for (const el of found) { seen.unobserve(el); seen.observe(el) }
  }
  watch(doc.body)
  new win.MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') watch(r.target)
      else r.addedNodes.forEach(watch)
    }
  }).observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-rows', 'class'] })
}
