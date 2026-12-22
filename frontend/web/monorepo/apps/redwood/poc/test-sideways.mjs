// Navigation in depth on the Redwood renderer (design/navigation-in-depth.md §5–6): the collection
// a row is opened from is remembered (collectionMemory.mjs) — Back gets its scroll and opened row
// back once, and a record reached from it gets the automatic previous / next, crossing pages with the
// collection's own search (collectionReturn.mjs). The rule itself (core/sideways.mjs) is held to
// conformance/client/sideways.json by test-conformance.mjs. Run: node test-sideways.mjs (npm test).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  COLLECTION_MEMORY_KEY, COLLECTION_MEMORY_MAX, SIDEWAYS_NEXT, SIDEWAYS_PREV, automaticPeerNavOf, collectionKeyOf, collectionOfRecord, collectionRowIdOf,
  consumeReturn, forgetCollections, navigationRouteOfEvent, pendingReturnOf, recordShown, rememberCollectionRow, rememberedPageOf,
  setCollectionStorage,
} from './collectionMemory.mjs'
import {
  collectionSearchOf, fetchCollectionPage, rememberRowOpen, returnedRowOf, rowIdAtRoute, sidewaysTargetOf, stepSideways,
} from './collectionReturn.mjs'
import { reduceContexts } from './core/reducer.mjs'
import { listingOf } from './core/listing.mjs'
import { HOST_ID } from './core/tree.mjs'
import { pagePeerNavOf } from './pageProjection.mjs'
import { isSelectionPush, pushListingUrl, returnsToRememberedCollection, sameScreenRoute, setMount, scrollToTopOnNavigate } from './mount.mjs'
import { normalizeRoute } from './core/sideways.mjs'
import { makeDom } from './test-harness-dom.mjs'
import { RETURNED_ROW_CLASS, collectionReturnTakesFocus, noteListingOnScreen, resetCollectionReturn } from './collectionReturn.mjs'
import { announceNavigation, resetNavigationState, setNavigationFocusOverride } from './a11y.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const fx = (name) => JSON.parse(readFileSync(join(here, 'fixtures', 'real', name + '.json'), 'utf8'))

let passed = 0
const queue = []
const test = (name, fn) => queue.push({ name, fn })

class MemoryStorage {
  constructor() { this.map = new Map() }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null }
  setItem(k, v) { this.map.set(k, String(v)) }
  removeItem(k) { this.map.delete(k) }
}
let storage = new MemoryStorage()
const fresh = () => { storage = new MemoryStorage(); setCollectionStorage(storage) }

/** The Products listing of the real fixtures, searched: rows ids '1', '2', '3' on page 0 of 3. */
function productsHost() {
  const content = fx('load-listing-content')
  content.fragments[0].targetComponentId = ''
  let reg = reduceContexts({ contexts: {}, stack: [], shell: null }, content)
  const search = fx('search-listing')
  search.fragments[0].targetComponentId = ''
  reg = reduceContexts(reg, search)
  return reg
}

const page = (over = {}) => ({ ids: ['1', '2', '3'], routes: null, labels: ['Laptop', 'Mouse', 'Keyboard'], page: 0, size: 3, total: 9, ...over })

test('the URL a listing pushes: one entry per change, the mount root included, never on another screen', () => {
  const winAt = (pathname, search = '') => {
    const win = { pushed: [], location: { pathname, search, hash: '' } }
    win.history = { state: null, pushState: (_s, _t, url) => { win.pushed.push(url); const [p, q] = url.split('?'); win.location.pathname = p; win.location.search = q ? '?' + q : '' } }
    return win
  }
  setMount('/sideways')
  try {
    // the listing IS the mount: its route is '/' in the app and '' in the URL
    const root = winAt('/sideways')
    assert.equal(pushListingUrl('/?page=1', root), true)
    assert.equal(root.location.search, '?page=1')
    assert.equal(root.__mateuLoadedFull, '/?page=1')
    assert.equal(pushListingUrl('/?page=1', root), false, 'the same state again is no entry')
    assert.equal(root.pushed.length, 1)
    // a master with tabs: the URL is not the listing's own
    const other = winAt('/sideways/hotel/42')
    assert.equal(pushListingUrl('/rates?page=2', other), false)
    assert.equal(other.pushed.length, 0)
  } finally { setMount(null) }
  assert.equal(pushListingUrl('/x', null), false)
  assert.ok(sameScreenRoute('/', '') && sameScreenRoute('/?page=1', '?page=1') && !sameScreenRoute('/a', '/b'))
  // a selection in place is the same screen with another query; another route is not
  assert.equal(isSelectionPush('/approvals?item=2', '/approvals'), true)
  assert.equal(isSelectionPush('/approvals?item=3', '/approvals?item=2'), true)
  assert.equal(isSelectionPush('/42', '/bookings'), false)
  assert.equal(isSelectionPush('', '/bookings'), false)
  assert.equal(isSelectionPush(null, '/bookings'), false)
})

test('a collection is keyed by its route spelled one way plus its own query', () => {
  assert.equal(collectionKeyOf('products?page=2&sort=name:ascending'), '/products?page=2&sort=name:ascending')
  assert.equal(collectionKeyOf('/products/'), '/products')
  assert.equal(collectionKeyOf(''), '/')
})

test('the page a listing has on screen: ids, labels from its identifier column, page/size/total', () => {
  const listing = listingOf(productsHost().contexts[HOST_ID])
  const remembered = rememberedPageOf({ ...listing, identifierField: 'name' })
  assert.deepEqual(remembered.ids, ['1', '2', '3'])
  assert.deepEqual(remembered.labels, ['Laptop', 'Mouse', 'Keyboard'])
  assert.equal(remembered.routes, null, 'rows open by action: no routes')
  assert.deepEqual([remembered.page, remembered.size, remembered.total], [0, 20, 3])
  // a group row (@GroupBy) and a tree's group node are not records
  const grouped = rememberedPageOf({ rows: [{ _group: true, _rowNumber: 'g' }, { id: 7, _rowNumber: 0 }, { viewable: false, _rowNumber: 1 }], paging: {} })
  assert.deepEqual(grouped.ids, ['7'])
  // a rowRoute listing: each row's route
  const routed = rememberedPageOf({ rowRoute: 'people/${row.id}', rows: [{ id: 'a' }, { id: 'b' }], paging: { pageSize: 5 } }, (r) => 'people/' + r.id)
  assert.deepEqual(routed.routes, ['people/a', 'people/b'])
  assert.equal(collectionRowIdOf({ _rowNumber: 4 }), '4', 'no id: its key on the table')
})

test('a row opened by rowRoute: its record is linked, the return arms once the record shows, is consumed once', () => {
  fresh()
  const key = rememberCollectionRow({ url: '/people?searchText=lu', listingId: 'crud', scrollY: 640, rowId: 'b',
    page: page({ ids: ['a', 'b', 'c'], routes: ['/people/a', '/people/b', '/people/c'] }), recordRoute: 'people/b' })
  assert.equal(key, '/people?searchText=lu')
  assert.equal(pendingReturnOf('/people?searchText=lu'), null, 'not armed while the collection is still on screen')
  assert.ok(storage.getItem(COLLECTION_MEMORY_KEY), 'kept in sessionStorage')
  recordShown('/people/b')
  const entry = pendingReturnOf('/people?searchText=lu', 'crud')
  assert.equal(entry.scrollY, 640)
  assert.equal(entry.rowId, 'b')
  assert.equal(pendingReturnOf('/people?searchText=lu', 'another'), null, 'another listing at that URL is not it')
  assert.equal(pendingReturnOf('/people'), null, 'another query = another collection')
  assert.equal(consumeReturn('/people?searchText=lu'), true)
  assert.equal(pendingReturnOf('/people?searchText=lu'), null, 'consumed once')
  recordShown('/people/b')
  assert.equal(pendingReturnOf('/people?searchText=lu', 'crud').scrollY, 640, 'a Forward showed the record again: the next Back restores too')
})

test('a row opened by `view`: its record is linked when it shows and is one of the rows; anything else links nothing', () => {
  fresh()
  rememberCollectionRow({ url: '/orders?page=1', rowId: '5', page: page({ ids: ['4', '5', '6'], page: 1 }) })
  assert.equal(collectionOfRecord('/orders/5'), null, 'not linked yet')
  recordShown('/orders/5')
  assert.equal(collectionOfRecord('/orders/5').key, '/orders?page=1')
  // the wait ended: a record shown later is not linked by accident
  rememberCollectionRow({ url: '/orders', rowId: '1', page: page() })
  recordShown('/somewhere/else')
  recordShown('/orders/2')
  assert.equal(collectionOfRecord('/orders/2'), null)
})

test('automatic previous / next: markers with the neighbours\' labels; a cold deep link gets nothing', () => {
  fresh()
  assert.equal(automaticPeerNavOf('/orders/2'), null, 'cold deep link')
  rememberCollectionRow({ url: '/orders', rowId: '2', page: page() })
  recordShown('/orders/2')
  assert.deepEqual(automaticPeerNavOf('/orders/2'), { prevRoute: SIDEWAYS_PREV, nextRoute: SIDEWAYS_NEXT, prevLabel: 'Laptop', nextLabel: 'Keyboard', automatic: true })
  // at the edge of the page with more pages: next is a page step (no label); none without the search
  recordShown('/orders/3')
  assert.equal(automaticPeerNavOf('/orders/3'), null, '/orders/3 was not opened from it')
})

test('the page header: a declared peerNav wins, a listing page gets none (a record holding one keeps them), a linked record the automatic one', () => {
  fresh()
  rememberCollectionRow({ url: '/orders', rowId: '2', page: page() })
  const declared = { prevRoute: 'orders/9', nextRoute: '', prevLabel: 'Nine', nextLabel: '' }
  assert.equal(pagePeerNavOf(null, { peerNav: declared }, { route: '/orders/2' }), declared)
  // a record that holds a listing of its own (a customer and its orders) keeps its arrows
  assert.equal(pagePeerNavOf(null, { peerNav: null }, { listing: { rows: [] }, route: '/orders/2' }).prevRoute, SIDEWAYS_PREV, 'a record with a listing')
  assert.equal(pagePeerNavOf(null, { peerNav: null }, { listing: { rows: [] }, route: '/orders' }), null, 'a listing page: no arrows')
  // a rowRoute collection: a page BELOW a linked record is not that record
  rememberCollectionRow({ url: '/c', rowId: 'a', page: page({ ids: ['a', 'b'], routes: ['/c/a', '/c/b'] }), recordRoute: '/c/a' })
  assert.equal(collectionOfRecord('/c/a/lines/1'), null)
  assert.equal(collectionOfRecord('/c/a').key, '/c')
  rememberCollectionRow({ url: '/orders', rowId: '2', page: page() })
  assert.equal(pagePeerNavOf(null, { peerNav: null }, { route: '/orders/2?tab=1' }).prevRoute, SIDEWAYS_PREV)
  assert.ok(pendingReturnOf('/orders'), 'the record showing armed the return')
})

test('an arrow: the neighbour\'s route, linked so the next record keeps its arrows', async () => {
  fresh()
  rememberCollectionRow({ url: '/orders', rowId: '2', page: page() })
  recordShown('/orders/2')
  assert.equal(await sidewaysTargetOf(SIDEWAYS_NEXT, '/orders/2'), '/orders/3')
  assert.equal(collectionOfRecord('/orders/3').entry.rowId, '3')
  assert.equal(await sidewaysTargetOf(SIDEWAYS_PREV, '/orders/2/edit'), '/orders/1/edit', 'the id segment is swapped')
  assert.equal(await sidewaysTargetOf(SIDEWAYS_PREV, '/orders/1/edit'), '', 'first row of the first page')
  assert.equal(await sidewaysTargetOf(SIDEWAYS_NEXT, '/elsewhere'), '', 'not linked')
})

test('an arrow at the page edge: the collection\'s search for the adjacent page, landing on its first / last row', async () => {
  fresh()
  const search = { base: '', route: '/orders', componentState: { size: 3 }, ctx: {} }
  rememberCollectionRow({ url: '/orders?page=1', rowId: '6', page: page({ ids: ['4', '5', '6'], page: 1 }), search })
  recordShown('/orders/6')
  const asked = []
  const fetchPage = async (s, n) => { asked.push(n); return n === 2 ? { ids: ['7', '8', '9'], labels: ['G', 'H', 'I'], total: 9 } : { ids: ['4', '5', '6'] } }
  assert.equal(await sidewaysTargetOf(SIDEWAYS_NEXT, '/orders/6', fetchPage), '/orders/7')
  assert.deepEqual(asked, [2])
  const now = collectionOfRecord('/orders/7')
  assert.equal(now.entry.page.page, 2, 'the page landed on is remembered')
  assert.deepEqual(now.entry.page.ids, ['7', '8', '9'])
  // and back across the edge: the last row of the previous page
  assert.equal(await sidewaysTargetOf(SIDEWAYS_PREV, '/orders/7', fetchPage), '/orders/6')
  assert.deepEqual(asked, [2, 1])
  // an empty page: nowhere to go
  rememberCollectionRow({ url: '/x', rowId: '3', page: page(), search })
  recordShown('/x/3')
  assert.equal(await sidewaysTargetOf(SIDEWAYS_NEXT, '/x/3', async () => ({ ids: [] })), '')
})

test('the page search is the listing\'s own `search`, with _searchState\'s page, reduced like runMateuSearch', async () => {
  const reg = productsHost()
  const listing = listingOf(reg.contexts[HOST_ID])
  const vars = { mateuRegistry: reg, mateuSelectedRoute: '/products', mateuLastSearchText: 'top', mateuFilterValues: { active: true }, mateuListingSort: [{ field: 'name', direction: 'ascending' }] }
  const search = collectionSearchOf(vars, { mateuBaseUrl: '' }, listing, '/products')
  assert.equal(search.componentState.searchText, 'top')
  assert.equal(search.componentState.active, true)
  assert.deepEqual(search.componentState.sort, [{ field: 'name', direction: 'ascending' }])
  const calls = []
  const answer = fx('search-listing')
  answer.fragments[0].targetComponentId = ''
  answer.fragments[0].data.crud.page.pageNumber = 1
  const run = async (base, ctx, route, actionId, componentState) => { calls.push({ route, actionId, page: componentState.page, text: componentState.searchText }); return answer }
  const fetched = await fetchCollectionPage(search, 1, run)
  assert.deepEqual(calls, [{ route: '/products', actionId: 'search', page: 1, text: 'top' }])
  assert.deepEqual(fetched.ids, ['1', '2', '3'])
  assert.equal(fetched.total, 3)
})

test('the return: the row on screen by its id; scroll-to-top stands aside for a remembered collection', () => {
  fresh()
  assert.deepEqual(returnedRowOf([{ _group: true }, { id: 'a', _rowNumber: 0 }, { id: 'b', _rowNumber: 1 }], 'b'), { index: 2, key: 1 })
  assert.equal(returnedRowOf([{ id: 'a' }], 'z'), null)
  assert.equal(navigationRouteOfEvent({ detail: { route: '/orders?page=1' } }), '/orders?page=1')
  rememberCollectionRow({ url: '/orders?page=1', rowId: '5', page: page({ ids: ['4', '5', '6'], page: 1 }) })
  recordShown('/orders/5')
  const event = { detail: { route: '/orders?page=1' } }
  assert.equal(returnsToRememberedCollection(event), true)
  let scrolled = 0
  const win = { scrollTo: () => { scrolled++ } }
  assert.equal(scrollToTopOnNavigate({ event }, win), false)
  assert.equal(scrollToTopOnNavigate({ event: { detail: { route: '/customers' } } }, win), true)
  assert.equal(scrolled, 1)
})

test('rowIdAtRoute: by the row\'s own route, else by an id segment', () => {
  assert.equal(rowIdAtRoute({ ids: ['a', 'b'], routes: ['/p/a', '/p/b'] }, 'p/b/'), 'b')
  assert.equal(rowIdAtRoute({ ids: ['x y', 'z'] }, '/o/x%20y/edit'), 'x y')
  assert.equal(normalizeRoute('a//b/?q'), '/a/b')
})

test('stepSideways handles only the automatic markers', () => {
  assert.equal(stepSideways('orders/9', null, null), false)
  assert.equal(stepSideways(SIDEWAYS_NEXT, null, null), true)
})

test('without sessionStorage it still works for the tab (kept in memory)', () => {
  setCollectionStorage(null)
  forgetCollections()
  rememberCollectionRow({ url: '/a', rowId: '1', page: page() })
  recordShown('/a/1')
  assert.ok(pendingReturnOf('/a'))
})

test('back on the collection: the scroll once, the opened row focused and highlighted; the heading keeps away', async () => {
  fresh()
  resetCollectionReturn()
  const { doc, win, el } = makeDom()
  win.setTimeout = setTimeout
  win.clearTimeout = clearTimeout
  win.scrollTo = (x, y) => { win.scrollY = y }
  win.location = { pathname: '/', search: '', hash: '#/orders?page=1' }
  win.__mateuLoadedFull = '/orders?page=1'
  const rows = [{ id: '4', _rowNumber: 0 }, { id: '5', _rowNumber: 1 }, { id: '6', _rowNumber: 2 }]
  const trs = rows.map((r) => el('tr', {}, el('td', { text: r.id })))
  const table = el('oj-table', { id: 'mateuTable' }, el('table', {}, el('tbody', {}, ...trs)))
  doc.body.appendChild(table)
  rememberCollectionRow({ url: '/orders?page=1', listingId: 'crud', scrollY: 900, rowId: '5', page: page({ ids: ['4', '5', '6'], page: 1 }) })
  // the collection repainted before it was ever left: nothing happens
  noteListingOnScreen({ listingId: 'crud', rows }, win)
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(win.scrollY, 0)
  recordShown('/orders/5')
  // a11y: the navigation's focus is the row's, not the heading's
  setNavigationFocusOverride(() => collectionReturnTakesFocus(win))
  assert.equal(collectionReturnTakesFocus(win), true)
  noteListingOnScreen({ listingId: 'crud', rows }, win)
  await new Promise((r) => setTimeout(r, 60))
  assert.equal(win.scrollY, 900, 'the scroll is back')
  assert.ok(trs[1].classList.contains(RETURNED_ROW_CLASS), 'the opened row is highlighted')
  assert.equal(doc.activeElement, trs[1].querySelector('td'), 'and focused')
  assert.deepEqual(table.currentRow, { rowKey: 1, rowIndex: 1 })
  assert.equal(pendingReturnOf('/orders?page=1'), null, 'consumed')
  assert.equal(collectionReturnTakesFocus(win), true, 'just given back: the heading still keeps away')
  // a second repaint does not scroll again
  win.scrollY = 10
  noteListingOnScreen({ listingId: 'crud', rows }, win)
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(win.scrollY, 10)
  setNavigationFocusOverride(null)
  resetNavigationState()
  announceNavigation('Orders')
})


test('the memory keeps the newest collections only, and links to a forgotten one go with it', () => {
  fresh()
  for (let i = 0; i < COLLECTION_MEMORY_MAX + 3; i++) {
    rememberCollectionRow({ url: '/c' + i, rowId: '1', page: page(), recordRoute: '/c' + i + '/1' }, 1000 + i)
  }
  const stored = JSON.parse(storage.getItem(COLLECTION_MEMORY_KEY))
  assert.equal(Object.keys(stored.collections).length, COLLECTION_MEMORY_MAX)
  assert.ok(!Object.keys(stored.collections).some((k) => k.startsWith('/c0#') || k === '/c0'), 'the oldest went')
  assert.ok(Object.values(stored.links).every((l) => stored.collections[l.key]), 'no link to a forgotten collection')
})

test('storage over its quota: the search snapshots go first, then memory alone keeps working', () => {
  class Full extends MemoryStorage {
    constructor(limit) { super(); this.limit = limit }
    setItem(k, v) { if (String(v).length > this.limit) throw new Error('quota'); super.setItem(k, v) }
  }
  const big = { kind: 'server', request: { componentState: { pad: 'x'.repeat(5000) } } }
  // room for the pages, not the search: the lean copy is stored
  storage = new Full(3000); setCollectionStorage(storage)
  rememberCollectionRow({ url: '/q', rowId: '2', page: page(), search: big, recordRoute: '/q/2' }, 5)
  const lean = JSON.parse(storage.getItem(COLLECTION_MEMORY_KEY))
  assert.equal(Object.values(lean.collections)[0].search, null)
  // no room at all: remembered in memory only, still answered
  storage = new Full(10); setCollectionStorage(storage)
  rememberCollectionRow({ url: '/z', rowId: '2', page: page(), recordRoute: '/z/2' }, 6)
  assert.equal(storage.getItem(COLLECTION_MEMORY_KEY), null)
  assert.ok(collectionOfRecord('/z/2'), 'kept in memory')
  fresh()
})

test('a row opened from the page listing is remembered with the window scroll; a whole URL is not', () => {
  fresh()
  const listing = { ...listingOf(productsHost().contexts[HOST_ID]), identifierField: 'name' }
  const row = listing.rows ? listing.rows[0] : { id: '1' }
  const win = { location: { pathname: '/products', search: '?page=0', hash: '' }, scrollY: 240 }
  assert.equal(rememberRowOpen({}, {}, listing, row, 'https://elsewhere.example/1', win), null)
  assert.equal(rememberRowOpen({}, {}, null, row, '', win), null)
  rememberRowOpen({}, {}, listing, row, '', win)
  const stored = JSON.parse(storage.getItem(COLLECTION_MEMORY_KEY))
  const entry = Object.values(stored.collections)[0]
  assert.equal(entry.scrollY, 240)
  assert.ok(entry.page && entry.page.ids.length > 0)
})

for (const { name, fn } of queue) {
  try {
    await fn()
    passed++
  } catch (e) {
    console.error('✗ ' + name)
    console.error(e)
    process.exit(1)
  }
}
console.log(`${passed} navigation-in-depth tests OK (collection memory, return, automatic previous / next)`)
