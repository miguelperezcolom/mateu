import { chromeText } from './i18n.mjs'
// LISTING PERSONALISATION in the browser: the COLUMN CHOOSER (which ones show and in what
// order) and SAVED VIEWS (a named combination of search + filters, with one as
// default). Same format and same localStorage keys as the web renderer (libs/mateu
// columnPrefsStore.ts / savedViewsStore.ts), so a user who switches renderer keeps
// their own. The scope is the listing's route. No wire changes: the server still sends all
// the columns and here they are filtered before painting.

const COLUMNS_KEY = 'mateu-column-prefs'
const VIEWS_KEY = 'mateu-saved-views'
const TILES_KEY = 'mateu-tile-order'
const GRID_LAYOUTS_KEY = 'mateu-grid-layouts'

const storageOf = (storage) => storage || (typeof localStorage !== 'undefined' ? localStorage : null)
const readAll = (key, storage) => {
  try {
    const s = storageOf(storage)
    return s ? JSON.parse(s.getItem(key) || '{}') || {} : {}
  } catch (e) { return {} }
}
const writeAll = (key, value, storage) => {
  try { const s = storageOf(storage); if (s) s.setItem(key, JSON.stringify(value)) } catch (e) { /* full or blocked */ }
}

// columns that are neither hidden nor reordered: the technical ones (selection, actions, lines)
const PROTECTED = (c) => !c || !c.field || c.field === '_select' || c.template === 'cellRowActions'
  || c.field === '__rowLines' || c.id === '__rowLines'

/** The column preferences of a scope: { hidden: [], order: [] } or null. */
export function readColumnPrefs(scope, storage) {
  const p = readAll(COLUMNS_KEY, storage)[scope]
  if (!p || typeof p !== 'object') return null
  return { hidden: Array.isArray(p.hidden) ? p.hidden : [], order: Array.isArray(p.order) ? p.order : [] }
}

export function writeColumnPrefs(scope, prefs, storage) {
  const all = readAll(COLUMNS_KEY, storage)
  if (!prefs || (!(prefs.hidden || []).length && !(prefs.order || []).length)) delete all[scope]
  else all[scope] = { hidden: prefs.hidden || [], order: prefs.order || [] }
  writeAll(COLUMNS_KEY, all, storage)
}

/** The oj-table columns with the preferences applied: without the hidden ones, in the requested order
 *  (those not mentioned, after, in their order). The technical ones are not touched. */
export function applyColumnPrefs(columns, prefs) {
  if (!prefs) return columns
  const hidden = new Set(prefs.hidden || [])
  const order = prefs.order || []
  const rank = (c) => { const i = order.indexOf(c.field || c.id); return i < 0 ? order.length : i }
  const movable = columns.filter((c) => !PROTECTED(c) && !hidden.has(c.field || c.id))
  const sorted = movable.map((c, i) => ({ c, i })).sort((a, b) => (rank(a.c) - rank(b.c)) || (a.i - b.i)).map((x) => x.c)
  // the technical ones keep their relative place: selection ones in front, actions/lines behind
  const lead = columns.filter((c) => PROTECTED(c) && c.field === '_select')
  const tail = columns.filter((c) => PROTECTED(c) && c.field !== '_select')
  return lead.concat(sorted, tail)
}

/** The column dialog's model: [{ id, label, visible }] in the current order. */
export function columnChooserOf(columns, prefs) {
  const hidden = new Set((prefs && prefs.hidden) || [])
  const order = (prefs && prefs.order) || []
  const items = columns.filter((c) => !PROTECTED(c)).map((c, i) => ({ id: c.field || c.id, label: c.headerText || c.field, visible: !hidden.has(c.field || c.id), i }))
  const rank = (x) => { const k = order.indexOf(x.id); return k < 0 ? order.length : k }
  return items.sort((a, b) => (rank(a) - rank(b)) || (a.i - b.i)).map(({ id, label, visible }) => ({ id, label, visible }))
}

/** From the dialog's model to preferences. */
export function prefsFromChooser(items) {
  return { hidden: items.filter((x) => !x.visible).map((x) => x.id), order: items.map((x) => x.id) }
}

// ── USER-SWITCHABLE RESULT VIEWS (CrudlDto.gridLayouts) — libs/mateu gridLayoutStore.ts: same key,
// same scope (route + listing id), so the choice follows the user across renderers ──────────────
/** The layouts a user may switch between: ways of looking at the same rows (tree is a data shape). */
export const SWITCHABLE_GRID_LAYOUTS = ['table', 'list', 'cards', 'masterDetail']

/** The scope a listing's choice is kept under: its route and its id. */
export const gridLayoutScope = (route, listingId) => String(route || '') + '#' + (listingId || 'crud')

/** The choices a listing offers (switchable ones, no duplicates); fewer than two = none. */
export function offeredGridLayouts(gridLayouts) {
  const offered = []
  ;(Array.isArray(gridLayouts) ? gridLayouts : []).forEach((l) => {
    if (SWITCHABLE_GRID_LAYOUTS.includes(l) && !offered.includes(l)) offered.push(l)
  })
  return offered.length >= 2 ? offered : []
}

export function readGridLayout(scope, storage) {
  const value = readAll(GRID_LAYOUTS_KEY, storage)[scope]
  return typeof value === 'string' ? value : undefined
}

/** Remembers the user's choice; none (or the listing's default) forgets it. */
export function writeGridLayout(scope, layout, defaultLayout, storage) {
  const all = readAll(GRID_LAYOUTS_KEY, storage)
  if (!layout || layout === defaultLayout) delete all[scope]
  else all[scope] = layout
  writeAll(GRID_LAYOUTS_KEY, all, storage)
}

/** The layout to draw: the remembered choice while it is offered, else the wire's default. */
export function chosenGridLayout(offered, wireDefault, remembered) {
  if (remembered && offered.includes(remembered)) return remembered
  return offered.includes(wireDefault) ? wireDefault : offered[0]
}

/** Move a dialog element up (-1) or down (+1). */
export function moveChooserItem(items, id, delta) {
  const i = items.findIndex((x) => x.id === id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= items.length) return items
  const out = [...items]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

// ── saved views ──────────────────────────────────────────────────────────────────────────
// Kept on the SERVER when the app says so (AppDto.savedViewsOnServer, a signed-in caller): the shell
// points this module at the app's `_saved-views-*` actions (configureSavedViewsServer). Reads then
// answer from a MEMORY cache (never localStorage: the computer may be shared), loadSavedViews
// fetches a listing once, every change is sent and the server's answer replaces the cache. The
// server checks everything. Same rule as libs/mateu savedViewsStore.ts.

let viewsServer = null
const viewsCache = new Map()
const viewsLoading = new Map()

/** `server(action, parameters) → Promise<views>`, or null for the browser. */
export function configureSavedViewsServer(server) {
  if (server === viewsServer) return
  viewsServer = server || null
  viewsCache.clear()
  viewsLoading.clear()
}

export const savedViewsOnServer = () => viewsServer !== null

/** The views an answer carries (`data._savedViews`); throws with the server's message on a refusal. */
export function savedViewsOf(increment) {
  for (const fragment of (increment && increment.fragments) || []) {
    const views = fragment && fragment.data && fragment.data._savedViews
    if (Array.isArray(views)) return views
  }
  const refusal = ((increment && increment.messages) || []).find((m) => m.variant === 'error' || m.variant === 'warning')
  throw new Error((refusal && (refusal.text || refusal.title)) || 'The saved views could not be updated')
}

/** A listing's views from the server (once at a time); the browser's at once. */
export function loadSavedViews(scope, storage) {
  if (!viewsServer) return Promise.resolve(listSavedViews(scope, storage))
  if (viewsLoading.has(scope)) return viewsLoading.get(scope)
  const call = viewsServer('list', { scope })
    .then((views) => { viewsCache.set(scope, Array.isArray(views) ? views : []); return viewsCache.get(scope) })
    .catch(() => { if (!viewsCache.has(scope)) viewsCache.set(scope, []); return viewsCache.get(scope) })
    .finally(() => viewsLoading.delete(scope))
  viewsLoading.set(scope, call)
  return call
}

/** Sends a change; the answer (or, refused, the server's list again) replaces the cache. */
function sendViews(scope, action, parameters, optimistic) {
  viewsCache.set(scope, optimistic)
  return viewsServer(action, { scope, ...parameters })
    .then((views) => { viewsCache.set(scope, Array.isArray(views) ? views : []) })
    // refused or failed: the server's own list is the truth again, and the caller shows why
    .catch((e) => { viewsCache.delete(scope); return loadSavedViews(scope).then(() => { throw e }) })
}

export function listSavedViews(scope, storage) {
  if (viewsServer) {
    if (!viewsCache.has(scope)) loadSavedViews(scope)
    return viewsCache.get(scope) || []
  }
  const v = readAll(VIEWS_KEY, storage)[scope]
  return Array.isArray(v) ? v : []
}

/** A view's conditions as they apply NOW: keys the listing no longer has are dropped and named. */
export function reconcileView(view, knownKeys, knownColumns) {
  const known = new Set(knownKeys || [])
  const columns = knownColumns ? new Set(knownColumns) : null
  const values = {}
  const dropped = []
  Object.keys((view && view.values) || {}).forEach((k) => {
    const value = view.values[k]
    if (VIEW_LAYOUT_KEYS.includes(k)) {
      if (!columns || k === '_pageSize' || k === '_gridLayout') { values[k] = value; return }
      // a sort or a column of a field the listing no longer has
      const kept = viewList(value).filter((entry) => {
        const id = k === '_sort' ? sortFieldOfEntry(entry) : entry
        if (columns.has(id)) return true
        dropped.push(id)
        return false
      })
      if (kept.length) values[k] = kept
    } else if (known.has(k)) values[k] = value
    else dropped.push(k.replace(/_(from|to)$/, ''))
  })
  return { values, dropped: [...new Set(dropped)] }
}

// ── the listing's LAYOUT in a view (the web's savedViewsStore: same keys, same shapes) ──────────
export const VIEW_LAYOUT_KEYS = ['_sort', '_columnOrder', '_hiddenColumns', '_pageSize', '_gridLayout']
const viewList = (v) => (Array.isArray(v) ? v.map(String).filter(Boolean) : typeof v === 'string' && v ? v.split(',') : [])
const sortFieldOfEntry = (entry) => { const at = entry.lastIndexOf(':'); return at > 0 ? entry.substring(0, at) : entry }

/** The layout as view values — only what differs from the listing's own default. */
export function layoutValuesOf(layout, defaultPageSize, defaultGridLayout) {
  const l = layout || {}
  const values = {}
  const sort = (l.sort || []).filter((x) => x && (x.fieldId || x.field) && x.direction)
  if (sort.length) values._sort = sort.map((x) => (x.fieldId || x.field) + ':' + x.direction)
  if (l.columnOrder && l.columnOrder.length) values._columnOrder = [...l.columnOrder]
  if (l.hiddenColumns && l.hiddenColumns.length) values._hiddenColumns = [...l.hiddenColumns]
  const size = Number(l.pageSize)
  if (size > 0 && size !== Number(defaultPageSize)) values._pageSize = size
  // the result view the user chose (gridLayouts), when it is not the listing's default
  if (l.gridLayout && l.gridLayout !== defaultGridLayout) values._gridLayout = l.gridLayout
  return values
}

/** The layout a view carries: sort as [{field, direction}] (the URL's shape), columns, page size. */
export function layoutOf(values) {
  const v = values || {}
  const size = Number(v._pageSize)
  return {
    sort: viewList(v._sort).map((entry) => {
      const at = entry.lastIndexOf(':')
      return at > 0 ? { field: entry.substring(0, at), direction: entry.substring(at + 1) } : { field: entry, direction: 'ascending' }
    }),
    columnOrder: viewList(v._columnOrder),
    hiddenColumns: viewList(v._hiddenColumns),
    pageSize: size > 0 ? size : undefined,
    gridLayout: typeof v._gridLayout === 'string' && v._gridLayout ? v._gridLayout : undefined,
  }
}

/** The view's conditions without its layout. */
export function conditionsOf(values) {
  const out = {}
  Object.keys(values || {}).forEach((k) => { if (!VIEW_LAYOUT_KEYS.includes(k)) out[k] = values[k] })
  return out
}

/** Renames a view (values and star stay). In the browser a taken name is ignored; on the server it
 *  is refused, and the caller shows why. */
export function renameView(scope, name, newName, storage) {
  const next = String(newName || '').trim()
  if (!next || next === name) return undefined
  if (viewsServer) {
    return sendViews(scope, 'rename', { name, newName: next },
      listSavedViews(scope).map((x) => (x.name === name ? { ...x, name: next } : x)))
  }
  const all = readAll(VIEWS_KEY, storage)
  const views = all[scope] || []
  if (views.some((x) => x.name === next)) return undefined
  all[scope] = views.map((x) => (x.name === name ? { ...x, name: next } : x))
  writeAll(VIEWS_KEY, all, storage)
  return undefined
}

/** The state keys of a listing's filters (ranges: both bounds) + searchText. */
export function viewKeysOf(filters) {
  return ['searchText'].concat((filters || []).flatMap((f) => {
    const st = f && f.stereotype
    return st === 'dateRange' || st === 'numberRange' ? [f.fieldId + '_from', f.fieldId + '_to'] : [f && f.fieldId]
  })).filter(Boolean)
}

export function saveView(scope, view, storage) {
  if (viewsServer) {
    const views = listSavedViews(scope).filter((x) => x.name !== view.name)
      .map((x) => (view.isDefault ? { ...x, isDefault: false } : x))
    views.push({ name: view.name, values: view.values || {}, isDefault: !!view.isDefault })
    return sendViews(scope, 'save', { name: view.name, values: view.values || {}, isDefault: !!view.isDefault }, views)
  }
  const all = readAll(VIEWS_KEY, storage)
  const views = (all[scope] || []).filter((x) => x.name !== view.name)
    .map((x) => (view.isDefault ? { ...x, isDefault: false } : x))
  views.push({ name: view.name, values: view.values || {}, isDefault: !!view.isDefault })
  all[scope] = views
  writeAll(VIEWS_KEY, all, storage)
}

export function deleteView(scope, name, storage) {
  if (viewsServer) return sendViews(scope, 'delete', { name }, listSavedViews(scope).filter((x) => x.name !== name))
  const all = readAll(VIEWS_KEY, storage)
  const views = (all[scope] || []).filter((x) => x.name !== name)
  if (views.length) all[scope] = views
  else delete all[scope]
  writeAll(VIEWS_KEY, all, storage)
}

export function defaultView(scope, storage) {
  return listSavedViews(scope, storage).find((v) => v.isDefault) || null
}

/** The route that applies a view: the listing with its filters in the query (the URL-filters
 *  path, which already sets the chips and relaunches the search). */
export function viewRouteOf(route, values) {
  const path = String(route || '').split('?')[0]
  const q = Object.keys(values || {})
    .filter((k) => values[k] != null && values[k] !== '' && !(Array.isArray(values[k]) && !values[k].length))
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(Array.isArray(values[k]) ? values[k].join(',') : String(values[k])))
  return q.length ? path + '?' + q.join('&') : path
}

/** What is saved of the current search: the free text and the applied filters. */
export function currentViewValues(filterValues, searchText, layout, defaultPageSize, defaultGridLayout) {
  const values = { ...(filterValues || {}) }
  if (searchText) values.searchText = searchText
  // and the layout: sort, columns (order + hidden), page size, the result view chosen
  if (layout) Object.assign(values, layoutValuesOf(layout, defaultPageSize, defaultGridLayout))
  return values
}

/**
 * A condition set in a comparable form: unset values (null, '', []) dropped, keys sorted, a multi-value
 * as its sorted values joined by commas (a list saved from the bar and the same list read back from
 * the URL, `a,b`, are the same condition). The web renderer runs the same rule (savedViewsStore.ts).
 */
function isUnsetValue(v) {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
}

function listOfValue(v) {
  if (Array.isArray(v)) return v.map(String)
  if (typeof v === 'string' && v.includes(',')) return v.split(',')
  return null
}

const byText = (a, b) => a.localeCompare(b)

function comparableValues(values) {
  const entries = Object.keys(values || {})
    .filter((k) => !isUnsetValue(values[k]))
    .map((k) => {
      const list = listOfValue(values[k])
      return [k, list ? list.map((x) => x.trim()).filter(Boolean).sort(byText).join(',') : String(values[k])]
    })
    .sort((a, b) => byText(a[0], b[0]))
  return JSON.stringify(entries)
}

export function sameViewValues(a, b) { return comparableValues(a) === comparableValues(b) }

/** The saved view the current conditions ARE (null when nothing is applied or none matches). */
export function activeViewOf(views, values) {
  if (comparableValues(values) === '[]') return null
  return (views || []).find((v) => sameViewValues(v.values, values)) || null
}

/** What the views button says: the active view's name, else its own label. */
export function viewsButtonLabelOf(scope, values, fallback, storage) {
  const active = activeViewOf(listSavedViews(scope, storage), values)
  return active ? active.name : fallback
}

/** Marks (or, when it already is, unmarks) a view as the one the listing opens with. */
export function toggleDefaultView(scope, name, storage) {
  if (viewsServer) {
    const views = listSavedViews(scope).map((v) => ({ ...v, isDefault: v.name === name ? !v.isDefault : false }))
    const preferred = views.find((v) => v.isDefault)
    return sendViews(scope, 'default', { name: preferred ? preferred.name : null }, views)
  }
  const all = readAll(VIEWS_KEY, storage)
  all[scope] = (all[scope] || []).map((v) => ({ ...v, isDefault: v.name === name ? !v.isDefault : false }))
  writeAll(VIEWS_KEY, all, storage)
}

/**
 * The options of the views menu (oj-menu): the saved ones (✓ the one the listing is showing, ★ the
 * default one) + actions. With a view on, the menu also lets the user make it the default (or stop
 * opening with it) and delete it — what an option of an oj-menu cannot carry inline.
 */
export function viewsMenuOf(scope, storage, current) {
  const saved = listSavedViews(scope, storage)
  const active = current ? activeViewOf(saved, current) : null
  const views = saved.map((v) => ({
    value: 'view:' + v.name,
    label: (active && active.name === v.name ? '✓ ' : '') + (v.isDefault ? '★ ' : '') + v.name,
  }))
  const onActive = active ? [
    { value: 'default', label: chromeText(active.isDefault ? 'dontOpenWithView' : 'openWithView') },
    { value: 'rename', label: chromeText('renameViewNamed', { name: active.name }) },
    { value: 'delete', label: chromeText('deleteViewNamed', { name: active.name }) },
  ] : []
  return views.concat([{ value: 'save', label: chromeText('saveCurrentView') }])
    .concat(onActive)
    .concat(views.length ? [{ value: 'clear', label: chromeText('clearFilters') }] : [])
}

/** The preferences scope: the route of the listing on screen, without query (in hash mode, what
 *  comes after #). */
export function listingScope(loc = typeof window !== 'undefined' ? window.location : null) {
  if (!loc) return ''
  const raw = loc.hash && loc.hash.startsWith('#/') ? loc.hash.slice(1) : loc.pathname
  return String(raw || '').split('?')[0]
}

// ── TILE ORDER of a reorderable grid (ResponsiveGrid.reorderable: the OPERA
// dashboard, whose tiles are dragged). Same key and shape as the web (tileOrderStore.ts): {scope:
// [keys]}, scope = route + '#' + grid id, key = child id (or '#index').

export const tileKeyOf = (child, index) => (child && child.id ? String(child.id) : '#' + index)

export function readTileOrder(scope, storage) {
  const saved = readAll(TILES_KEY, storage)[scope]
  return Array.isArray(saved) ? saved.filter((k) => typeof k === 'string') : null
}

export function writeTileOrder(scope, keys, storage) {
  const all = readAll(TILES_KEY, storage)
  all[scope] = keys
  writeAll(TILES_KEY, all, storage)
}

/** The positions to paint in: first the saved ones in their order, then the never placed ones. */
export function orderedTileIndices(keys, saved) {
  if (!saved || !saved.length) return keys.map((_, i) => i)
  const placed = saved.map((k) => keys.indexOf(k)).filter((i) => i >= 0)
  const seen = new Set(placed)
  return [...placed, ...keys.map((_, i) => i).filter((i) => !seen.has(i))]
}

/** The order after dropping `moved` where `target` is. */
export function moveTile(order, moved, target) {
  const from = order.indexOf(moved)
  const to = order.indexOf(target)
  if (from < 0 || to < 0 || from === to) return order
  const next = order.filter((k) => k !== moved)
  next.splice(to, 0, moved)
  return next
}

/** The order after moving `moved` one place back (-1) or forward (+1): dragging with the keyboard. */
export function moveTileBy(order, moved, delta) {
  const from = order.indexOf(moved)
  const to = from + delta
  if (from < 0 || to < 0 || to >= order.length) return order
  return moveTile(order, moved, order[to])
}

export const tileScopeOf = (gridId, loc = typeof window !== 'undefined' ? window.location : null) =>
  ((loc && loc.pathname) || '') + '#' + (gridId || 'grid')
