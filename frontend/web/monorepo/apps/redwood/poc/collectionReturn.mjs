// Navigation in depth, the DOM and transport half of collectionMemory.mjs (which decides; this acts):
//
//  - rememberRowOpen: the row-click chain (mateuRowClicked) tells what was opened — the collection's
//    URL, the window's scroll, the row, the page on screen and a snapshot of what re-runs that
//    listing's search for another page (the host context it searches with, its search state).
//  - the return: once a remembered collection is on screen again with its rows painted
//    (noteListingOnScreen, from the bridge's afterReduce hook), its scroll is restored ONCE and the
//    row that was opened is focused and highlighted (mateu-row-returned). The focus is the row's:
//    a11y's announceNavigation leaves it there (navigationFocusOverride) instead of the heading.
//  - stepSideways: an automatic arrow of the page header (SIDEWAYS_PREV / SIDEWAYS_NEXT, see
//    pageHeaderOf) — the neighbour's route, or at a page edge the collection's own search for the
//    adjacent page (the same `search` the listing makes: its REST rowsSource or the server's) and
//    the landing on its first / last row (core/sideways landingOf).

import {
  SIDEWAYS_NEXT, SIDEWAYS_PREV, collectionKeyOf, collectionOfRecord, collectionRowIdOf, consumeReturn, fetchedPageOf,
  isSidewaysMarker, linkRecordToCollection, pendingReturnOf, rememberCollectionRow, rememberLandedPage, rememberedPageOf,
} from './collectionMemory.mjs'
import { landingOf, normalizeRoute, sidewaysOf } from './core/sideways.mjs'
import { currentRouteOf, currentRoutePathOf, mateuBase } from './mount.mjs'
import { baseOf, runMateuAction } from './transport.mjs'
import { reduceContexts } from './core/reducer.mjs'
import { listingOf, listingSearchStateOf } from './core/listing.mjs'
import { isExternalRoute, rowRouteOf } from './core/content.mjs'
import { HOST_ID } from './core/tree.mjs'

/** The class that marks the row a return focused (app.css). */
export const RETURNED_ROW_CLASS = 'mateu-row-returned'

const returnWindow = () => (typeof window !== 'undefined' ? window : null)

/** Where a projected listing's row goes, read as on the collection's own screen (`screenRoute`). */
export function collectionRowRouteOf(listing, screenRoute) {
  return (row) => (listing && listing.rowRoute ? rowRouteOf(listing.rowRoute, row, listing.rowRouteScope || {}, screenRoute) : '')
}

/** A copy that survives JSON (what sessionStorage keeps), or null. */
function collectionClone(value) {
  try { return JSON.parse(JSON.stringify(value)) } catch (e) { return null }
}

/**
 * What re-runs this listing's search for another page: the backend, the route and the host context
 * it searches with, and its search state (text, filters, sort, size — the page is set per call), as
 * runMateuSearch builds it.
 */
export function collectionSearchOf(vars, constants, listing, screenRoute) {
  const reg = vars && vars.mateuRegistry
  const host = reg && reg.contexts ? reg.contexts[HOST_ID] : null
  if (!host || !listing) return null
  const ctx = collectionClone({ id: host.id, tree: host.tree, state: host.state, data: host.data, outbound: host.outbound })
  if (!ctx) return null
  return {
    base: baseOf(reg) || mateuBase(constants && constants.mateuBaseUrl),
    route: vars.mateuSelectedRoute || '',
    screenRoute,
    appState: collectionClone(vars.mateuAppState || {}) || {},
    componentState: collectionClone(listingSearchStateOf(host.state, {
      searchText: vars.mateuLastSearchText || '',
      page: 0,
      size: listing.pageSize,
      filters: vars.mateuFilterValues || {},
      sort: vars.mateuListingSort || [],
    })) || {},
    ctx,
  }
}

/**
 * A row of the page's listing is being opened (mateuRowClicked): `recordRoute` = its rowRoute target
 * ('' when it opens by the crud's `view`). A whole URL leaves the app: nothing to come back to.
 */
export function rememberRowOpen(vars, constants, listing, row, recordRoute = '', win = returnWindow()) {
  if (!listing || !row || (recordRoute && isExternalRoute(recordRoute))) return null
  const loc = win && win.location
  const url = loc ? currentRouteOf(loc) : (vars && vars.mateuSelectedRoute) || ''
  const screenRoute = loc ? currentRoutePathOf(loc) : url.split('?')[0]
  return rememberCollectionRow({
    url,
    listingId: listing.listingId || '',
    scrollY: win ? (win.scrollY || win.pageYOffset || 0) : 0,
    rowId: collectionRowIdOf(row),
    page: rememberedPageOf(listing, collectionRowRouteOf(listing, screenRoute)),
    search: collectionSearchOf(vars, constants, listing, screenRoute),
    recordRoute,
  })
}

// ── the return ─────────────────────────────────────────────────────────────────────────────────

let listingOnScreen = null
let returnPoll = null
// the collection just given back (its key and when): the focus is the row's for a moment longer
let recentReturn = null

/** The URLs the collection on screen may be known by: the one loaded (with its query) and the browser's. */
function urlsOnScreen(win) {
  const out = []
  if (win && win.__mateuLoadedFull != null) out.push(String(win.__mateuLoadedFull))
  if (win && win.location) out.push(currentRouteOf(win.location))
  return out
}

function pendingOnScreen(win) {
  const listingId = listingOnScreen ? listingOnScreen.listingId : null
  for (const url of urlsOnScreen(win)) {
    const entry = pendingReturnOf(url, listingId)
    if (entry) return { url, entry }
  }
  return null
}

/** The bridge's afterReduce hook: the page's listing as projected (null = none). Starts a return when
 *  a remembered collection is the one on screen. */
export function noteListingOnScreen(listing, win = returnWindow()) {
  listingOnScreen = listing || null
  if (listingOnScreen && (listingOnScreen.rows || []).length && pendingOnScreen(win)) restoreCollectionSoon(win)
}

/** Where the remembered row is among the rows on screen: { index, key } or null. */
export function returnedRowOf(rows, rowId) {
  const list = rows || []
  const index = list.findIndex((r) => r && !r._group && collectionRowIdOf(r) === String(rowId))
  return index < 0 ? null : { index, key: list[index]._rowNumber }
}

/** Focuses + highlights the returned row in the DOM (table or card). True when it was found. */
function focusReturnedRow(doc, rows, rowId) {
  const at = returnedRowOf(rows, rowId)
  if (!at) return false
  const table = doc.querySelector('#mateuTable')
  if (table) {
    const trs = [...table.querySelectorAll('tbody tr')]
    // the page is painted whole (no virtualisation): the row is at its index once all are painted
    if (trs.length !== rows.length) return false
    const tr = trs[at.index]
    tr.classList.add(RETURNED_ROW_CLASS)
    try { table.currentRow = { rowKey: at.key, rowIndex: at.index } } catch (e) { /* not ready */ }
    const cell = tr.querySelector('td')
    if (cell) {
      if (!cell.hasAttribute('tabindex')) cell.setAttribute('tabindex', '-1')
      try { cell.focus({ preventScroll: true }) } catch (e) { cell.focus() }
    }
    return true
  }
  const card = doc.querySelector('.mateu-listing-card[data-row-key="' + String(at.key).replace(/["\\]/g, '\\$&') + '"]')
  if (!card) return false
  card.classList.add(RETURNED_ROW_CLASS)
  try { card.focus({ preventScroll: true }) } catch (e) { card.focus() }
  return true
}

/**
 * Restores the remembered collection on screen once its rows are painted: the scroll, then the row
 * (focused, highlighted, kept in view). Retries over a few seconds (VB paints asynchronously) and
 * gives up as soon as the user scrolls, types or clicks — never fighting them.
 */
export function restoreCollectionSoon(win = returnWindow(), { every = 60, settle = 3000 } = {}) {
  const doc = win && win.document
  if (!doc || returnPoll) return false
  const started = Date.now()
  let stopped = false
  const events = ['wheel', 'touchstart', 'keydown', 'mousedown']
  const stop = () => { stopped = true }
  events.forEach((e) => doc.addEventListener(e, stop, { capture: true, passive: true, once: true }))
  const done = () => {
    returnPoll = null
    events.forEach((e) => doc.removeEventListener(e, stop, { capture: true }))
  }
  const tick = () => {
    const pending = stopped ? null : pendingOnScreen(win)
    if (!pending || Date.now() - started > settle) return done()
    const rows = listingOnScreen ? listingOnScreen.rows || [] : []
    const root = doc.scrollingElement || doc.documentElement
    const tallEnough = !root || typeof root.scrollHeight !== 'number' || root.scrollHeight >= pending.entry.scrollY + (win.innerHeight || 0) - 1
    const painted = rows.length > 0 && (doc.querySelector('#mateuTable tbody tr') || doc.querySelector('.mateu-listing-card'))
    if (painted && (tallEnough || Date.now() - started > settle / 2)) {
      if (typeof win.scrollTo === 'function') win.scrollTo(0, pending.entry.scrollY)
      if (focusReturnedRow(doc, rows, pending.entry.rowId) || Date.now() - started > settle / 2) {
        const focused = doc.querySelector('.' + RETURNED_ROW_CLASS)
        // the row stays in view (a scroll the page can no longer reach, a shorter page)
        if (focused && typeof focused.getBoundingClientRect === 'function') {
          const box = focused.getBoundingClientRect()
          if ((box.top < 0 || box.bottom > (win.innerHeight || 0)) && typeof focused.scrollIntoView === 'function') {
            focused.scrollIntoView({ block: 'nearest' })
          }
        }
        consumeReturn(pending.url)
        recentReturn = { key: collectionKeyOf(pending.url), at: Date.now() }
        return done()
      }
    }
    returnPoll = win.setTimeout(tick, every)
  }
  returnPoll = win.setTimeout(tick, 0)
  return true
}

/**
 * a11y's announceNavigation asks before moving the focus to the new screen's heading: not when the
 * screen is a remembered collection coming back — the focus goes to the row that was opened.
 */
export function collectionReturnTakesFocus(win = returnWindow()) {
  if (pendingOnScreen(win)) return true
  if (!recentReturn || Date.now() - recentReturn.at > 2000) return false
  return urlsOnScreen(win).some((url) => collectionKeyOf(url) === recentReturn.key)
}

/** Test seam. */
export function resetCollectionReturn() {
  listingOnScreen = null
  recentReturn = null
  returnPoll = null
}

// ── the automatic arrows ───────────────────────────────────────────────────────────────────────

/** The id of the remembered row a route is (by its own route, else by an id segment), or ''. */
export function rowIdAtRoute(page, route) {
  if (!page || !Array.isArray(page.ids)) return ''
  const here = normalizeRoute(route)
  const routes = page.routes || []
  for (let i = 0; i < page.ids.length; i++) if (routes[i] && normalizeRoute(routes[i]) === here) return page.ids[i]
  const segments = here.split('/').filter((s) => s !== '')
  for (let s = segments.length - 1; s >= 0; s--) {
    let segment = segments[s]
    try { segment = decodeURIComponent(segment) } catch (e) { /* as written */ }
    if (page.ids.includes(segment)) return segment
  }
  return ''
}

/**
 * The collection's own search for page `page` (a snapshot from collectionSearchOf), as landingOf
 * takes it. With `searchText` (the level switcher's box) it asks that text instead of the one
 * remembered: in the state a REST source interpolates and, for the server's `search`, in the
 * component state and in `_searchState`.
 */
export async function fetchCollectionPage(search, page, run = runMateuAction, searchText) {
  const ctx = collectionClone(search.ctx)
  const asked = searchText == null ? {} : { searchText: String(searchText) }
  const componentState = { ...(search.componentState || {}), ...asked, page }
  const extra = { appState: search.appState || {} }
  if (searchText != null) extra.parameters = { _searchState: { ...componentState } }
  const increment = await run(search.base, ctx, search.route, 'search', componentState, extra)
  const reg = reduceContexts({ contexts: { [HOST_ID]: ctx }, stack: [], shell: null }, increment || { fragments: [] })
  const listing = listingOf(reg.contexts[HOST_ID])
  return fetchedPageOf(listing, collectionRowRouteOf(listing, search.screenRoute || ''))
}

/**
 * Where an automatic arrow goes from `current` (mount-relative): the neighbour's route, or the
 * landing of a page step (after fetching that page). Remembers the page landed on and links the
 * record it goes to; '' when there is nowhere to go.
 */
export async function sidewaysTargetOf(marker, current, fetchPage = fetchCollectionPage) {
  const found = collectionOfRecord(current)
  if (!found) return ''
  const ways = sidewaysOf(found.entry.page, current)
  const step = marker === SIDEWAYS_PREV ? ways.prev : marker === SIDEWAYS_NEXT ? ways.next : null
  if (!step) return ''
  let route = step.route || ''
  let page = found.entry.page
  if (!route) {
    if (!found.entry.search) return ''
    const fetched = await fetchPage(found.entry.search, step.page)
    const landing = landingOf(found.entry.page, current, step, fetched)
    if (!landing) return ''
    rememberLandedPage(found.key, landing.page)
    route = landing.route
    page = landing.page
  }
  linkRecordToCollection(route, found.key, rowIdAtRoute(page, route))
  return route
}

/**
 * requestPeerNavigation's hook: an automatic arrow (a SIDEWAYS_* marker) is resolved and navigated
 * here — true when it was one (handled, even if it goes nowhere), false for a declared peer route.
 */
export function stepSideways(marker, doc = typeof document !== 'undefined' ? document : null, win = returnWindow()) {
  if (!isSidewaysMarker(marker)) return false
  const current = win && win.location ? currentRoutePathOf(win.location) : ''
  sidewaysTargetOf(marker, current).then((route) => {
    if (route && doc) doc.dispatchEvent(new CustomEvent('navigation-requested', { detail: { route }, bubbles: true, composed: true }))
  }, (e) => {
    try { console.warn('mateu: the adjacent page of the collection could not be loaded', e) } catch (ignored) { /* no console */ }
  })
  return true
}
