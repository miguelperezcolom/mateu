// Navigation in depth (design/navigation-in-depth.md §5–6): what a COLLECTION the user opened a row
// from is remembered as — the same behaviour as libs/mateu, the reference.
//
//  - Back finds the collection as the user left it: when a row is opened (rowRoute or the crud's
//    `view`), the collection's URL WITH its own query (filters, search, page, sort — listingUrlOf)
//    keys an entry holding the window's scroll and the id of the row opened. Shown again with its
//    rows loaded, the collection gets that scroll back ONCE and the row focused and highlighted
//    (collectionReturn.mjs does the DOM part); the return is consumed.
//  - The automatic previous / next: the entry also keeps the loaded page (ids in order, each row's
//    route when rows open by rowRoute, a label per row, page / size / total — a RememberedPage of
//    core/sideways.mjs) and what re-runs that listing's search for another page. A record page
//    LINKED to the entry (opened from it, or reached by these arrows) and declaring no peerNav of
//    its own gets previous / next from it (sidewaysOf). A record reached any other way — a cold deep
//    link — is linked to nothing and shows nothing automatic (decision 4).
//
// Kept in sessionStorage (this tab, like the web renderer), bounded; pure but for that storage,
// which a test injects (setCollectionStorage). Every name is prefixed: the bridge is ONE scope.

import { normalizeRoute, sidewaysOf, isAmongRemembered } from './core/sideways.mjs'

export const COLLECTION_MEMORY_KEY = 'mateu-collection-memory'
/** How many collections (and how many record links) are kept: the oldest go first. */
export const COLLECTION_MEMORY_MAX = 20
const COLLECTION_LINKS_MAX = 200
/** A search snapshot bigger than this (its view's tree, mostly) is not kept: the arrows then stop at
 *  the edge of the remembered page instead of filling the tab's storage. */
const COLLECTION_SEARCH_MAX_CHARS = 300000

/** The markers an automatic arrow carries as its route: resolved when pressed (collectionReturn). */
const COLLECTION_GENERATED_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const SIDEWAYS_PREV = 'mateu-sideways:prev'
export const SIDEWAYS_NEXT = 'mateu-sideways:next'
export const isSidewaysMarker = (route) => route === SIDEWAYS_PREV || route === SIDEWAYS_NEXT

let collectionStoreOverride
let collectionMemoryFallback = null

/** Test seam: the storage to use (null = none, kept in memory); undefined = sessionStorage again. */
export function setCollectionStorage(store) {
  collectionStoreOverride = store
  collectionMemoryFallback = null
}

function collectionStore() {
  if (collectionStoreOverride !== undefined) return collectionStoreOverride
  try { return globalThis.sessionStorage || null } catch (e) { return null }
}

const emptyCollectionMemory = () => ({ collections: {}, links: {}, awaiting: null })

function readCollectionMemory() {
  const store = collectionStore()
  if (store) {
    try {
      const raw = store.getItem(COLLECTION_MEMORY_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') {
          return { collections: parsed.collections || {}, links: parsed.links || {}, awaiting: parsed.awaiting || null }
        }
      }
    } catch (e) { /* unreadable: start again */ }
  }
  return collectionMemoryFallback ? JSON.parse(JSON.stringify(collectionMemoryFallback)) : emptyCollectionMemory()
}

/** Keeps the newest `max` keys of a map whose values carry `at`. */
function collectionNewest(map, max, at) {
  const keys = Object.keys(map)
  if (keys.length <= max) return map
  const kept = keys.sort((a, b) => at(map[b]) - at(map[a])).slice(0, max)
  return Object.fromEntries(kept.map((k) => [k, map[k]]))
}

function writeCollectionMemory(memory) {
  memory.collections = collectionNewest(memory.collections, COLLECTION_MEMORY_MAX, (e) => (e && e.at) || 0)
  memory.links = collectionNewest(memory.links, COLLECTION_LINKS_MAX, (l) => (l && l.at) || 0)
  for (const [route, link] of Object.entries(memory.links)) if (!memory.collections[link.key]) delete memory.links[route]
  const store = collectionStore()
  if (store) {
    try {
      store.setItem(COLLECTION_MEMORY_KEY, JSON.stringify(memory))
      collectionMemoryFallback = null
      return
    } catch (e) {
      // over the quota: the search snapshots go (the arrows stop at the page edge), the rest stays
      try {
        const lean = { ...memory, collections: Object.fromEntries(Object.entries(memory.collections)
          .map(([k, v]) => [k, { ...v, search: null }])) }
        store.setItem(COLLECTION_MEMORY_KEY, JSON.stringify(lean))
        collectionMemoryFallback = null
        return
      } catch (again) { /* no storage at all: memory only */ }
    }
  }
  collectionMemoryFallback = JSON.parse(JSON.stringify(memory))
}

/** Test seam: forgets everything. */
export function forgetCollections() {
  collectionMemoryFallback = null
  const store = collectionStore()
  if (store) { try { store.removeItem(COLLECTION_MEMORY_KEY) } catch (e) { /* none */ } }
}

/** The key of a collection: its route spelled one way (`/a/b`) plus its own query, as written. */
export function collectionKeyOf(url) {
  const text = String(url == null ? '' : url)
  const at = text.indexOf('?')
  const query = at >= 0 ? text.slice(at + 1).split('#')[0] : ''
  return normalizeRoute(at >= 0 ? text.slice(0, at) : text) + (query ? '?' + query : '')
}

const collectionText = (value) => {
  if (value == null) return ''
  if (typeof value === 'object') return String(value.raw ?? value.message ?? value.value ?? '')
  return String(value)
}

/** A row's id among the remembered ones: its `id`, else its key on the table. */
export function collectionRowIdOf(row) {
  if (!row || typeof row !== 'object') return ''
  const id = collectionText(row.id)
  return id !== '' ? id : collectionText(row._rowNumber)
}

/**
 * The page a projected listing (listingOf) has on screen, as core/sideways remembers it: the rows
 * that open (not a group row, not a tree's group node), their ids, routes (`routeOf(row)`, when the
 * listing opens rows by rowRoute) and labels (the identifier column), page, size and total.
 */
export function rememberedPageOf(listing, routeOf) {
  if (!listing) return null
  const rows = (listing.rows || []).filter((r) => r && !r._group && r.viewable !== false)
  const paging = listing.paging || {}
  const byRoute = !!listing.rowRoute && typeof routeOf === 'function'
  const label = (row) => {
    const field = listing.identifierField
    const text = field ? collectionText(row[field]) : ''
    return text === '' ? null : text
  }
  return {
    ids: rows.map(collectionRowIdOf),
    routes: byRoute ? rows.map((r) => routeOf(r) || null) : null,
    labels: rows.map(label),
    page: paging.pageNumber > 0 ? paging.pageNumber : 0,
    size: paging.pageSize > 0 ? paging.pageSize : (listing.pageSize > 0 ? listing.pageSize : 20),
    total: paging.total == null ? null : paging.total,
  }
}

/** The rows a page search answered (listingOf of the reduced answer), as landingOf takes them. */
export function fetchedPageOf(listing, routeOf) {
  const page = rememberedPageOf(listing, routeOf)
  return page ? { ids: page.ids, routes: page.routes, labels: page.labels, total: page.total } : { ids: [] }
}

/** A search snapshot worth keeping (null when too big to keep). */
export function keptSearchOf(search) {
  if (!search) return null
  try {
    return JSON.stringify(search).length <= COLLECTION_SEARCH_MAX_CHARS ? search : null
  } catch (e) {
    return null
  }
}

/**
 * A row was opened from a collection: remembers it. `url` = the collection's route with its query,
 * `recordRoute` = where the row goes when known (rowRoute); a row opened by the crud's `view` gets
 * its record linked when it shows (recordShown).
 */
export function rememberCollectionRow({ url, listingId = '', scrollY = 0, rowId = '', page = null, search = null, recordRoute = '' } = {}, now = Date.now()) {
  const key = collectionKeyOf(url)
  const memory = readCollectionMemory()
  memory.collections[key] = {
    listingId: String(listingId || ''), scrollY: Number(scrollY) || 0, rowId: String(rowId == null ? '' : rowId),
    page, search: keptSearchOf(search),
    // the return is armed once the collection has been LEFT (a record shown): until then a repaint
    // of the collection itself must not restore anything
    pending: true, armed: false, at: now,
  }
  memory.awaiting = recordRoute ? null : key
  if (recordRoute) memory.links[normalizeRoute(recordRoute)] = { key, at: now }
  writeCollectionMemory(memory)
  return key
}

/** Links a record route to a remembered collection (an arrow is taking the user there). */
export function linkRecordToCollection(route, key, rowId, now = Date.now()) {
  const memory = readCollectionMemory()
  const entry = memory.collections[key]
  if (!entry) return false
  memory.links[normalizeRoute(route)] = { key, at: now }
  if (rowId != null && rowId !== '') entry.rowId = String(rowId)
  entry.at = now
  writeCollectionMemory(memory)
  return true
}

/** After a page step: the collection now remembers the page landed on. */
export function rememberLandedPage(key, page, now = Date.now()) {
  const memory = readCollectionMemory()
  const entry = memory.collections[key]
  if (!entry || !page) return false
  entry.page = page
  entry.at = now
  writeCollectionMemory(memory)
  return true
}

/**
 * A page that is NOT a collection is on screen (`route`, mount-relative): a record linked to a
 * collection arms that collection's return; a record opened by the crud's `view` (its route known
 * only now) is linked when it is one of the rows remembered. Whatever shows, the wait for the
 * `view`'s record ends here. The collection entry, or null.
 */
export function recordShown(route, now = Date.now()) {
  const memory = readCollectionMemory()
  const here = normalizeRoute(route)
  let link = collectionLinkOf(memory, here)
  if (!link && memory.awaiting) {
    const waiting = memory.collections[memory.awaiting]
    if (waiting && isAmongRemembered(waiting.page, here)) {
      link = { key: memory.awaiting, at: now }
      memory.links[here] = link
    }
  }
  const hadAwaiting = memory.awaiting != null
  memory.awaiting = null
  const entry = link ? memory.collections[link.key] : null
  // (also when a Forward shows it again after a return: the next Back restores as the first did)
  if (entry) { entry.armed = true; entry.pending = true }
  if (entry || hadAwaiting) writeCollectionMemory(memory)
  return entry ? { key: link.key, entry } : null
}

/** The link of a record route: its own, else — rows opened by the crud's `view`, found by an id
 *  segment — the nearest linked route above it (the record's edit page `/orders/2/edit` is still
 *  record `/orders/2`). Rows that open their own route are matched by that route only: a page below
 *  one (`/orders/2/lines/1`) is another collection's record. */
function collectionLinkOf(memory, route) {
  const segments = normalizeRoute(route).split('/').filter((s) => s !== '')
  for (let n = segments.length; n > 0; n--) {
    const link = memory.links['/' + segments.slice(0, n).join('/')]
    if (!link) continue
    const entry = memory.collections[link.key]
    if (n === segments.length || (entry && entry.page && !entry.page.routes)) return link
  }
  return null
}

/** The collection a record route is linked to: { key, entry } or null. */
export function collectionOfRecord(route) {
  const memory = readCollectionMemory()
  const link = collectionLinkOf(memory, route)
  const entry = link ? memory.collections[link.key] : null
  return entry ? { key: link.key, entry } : null
}

/**
 * The automatic peer navigation of a record (`route`) linked to a remembered collection, in the
 * shape of a declared peerNav — routes are the SIDEWAYS_* markers, resolved when pressed — or null
 * (not linked, or no neighbour either way).
 */
export function automaticPeerNavOf(route) {
  const found = route ? collectionOfRecord(route) : null
  if (!found) return null
  const { prev, next } = sidewaysOf(found.entry.page, route)
  // a page step can only be taken when the collection's search was kept
  const usable = (step) => !!step && (step.route != null || !!found.entry.search)
  if (!usable(prev) && !usable(next)) return null
  return {
    prevRoute: usable(prev) ? SIDEWAYS_PREV : '',
    nextRoute: usable(next) ? SIDEWAYS_NEXT : '',
    prevLabel: usable(prev) && prev.label ? prev.label : '',
    nextLabel: usable(next) && next.label ? next.label : '',
    automatic: true,
  }
}

/** The return awaiting this collection (`url`, with its query): the entry when one is armed, else null. */
export function pendingReturnOf(url, listingId) {
  if (url == null) return null
  const entry = readCollectionMemory().collections[collectionKeyOf(url)]
  if (!entry || !entry.pending || !entry.armed) return null
  // another listing at the same URL is not the one remembered — unless its id is one generated per
  // answer (a UUID), which names no listing across two loads
  if (listingId != null && entry.listingId && String(listingId) !== entry.listingId
      && !COLLECTION_GENERATED_ID.test(entry.listingId)) return null
  return entry
}

/** The return has been made (scroll and row restored): not again until a record of it shows. */
export function consumeReturn(url) {
  const memory = readCollectionMemory()
  const entry = memory.collections[collectionKeyOf(url)]
  if (!entry || !entry.pending) return false
  entry.pending = false
  writeCollectionMemory(memory)
  return true
}

/** The route a navigation event names (spSelectionChanged / mateuNavigate / a requested route). */
export function navigationRouteOfEvent(event) {
  const detail = (event && (event.detail || event)) || {}
  const route = detail.currentId != null ? detail.currentId
    : detail.selectedValue != null ? detail.selectedValue
      : detail.value != null ? detail.value : detail.route
  return route == null ? '' : String(route)
}
