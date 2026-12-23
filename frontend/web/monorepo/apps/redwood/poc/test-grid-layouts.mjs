// User-switchable result views on the Redwood renderer (CrudlDto.gridLayouts): the listing's view
// switcher, the layout drawn (the remembered choice while it is offered, else the wire's default),
// the choice kept per route + listing (prefs.mjs — the web renderer's localStorage entry) and in a
// saved view (`_gridLayout`). Run: node test-grid-layouts.mjs (npm test).
import './test-locale.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { listingOf } from './reduceContexts.mjs'
import {
  chosenGridLayout, conditionsOf, currentViewValues, gridLayoutScope, layoutOf, offeredGridLayouts, readGridLayout, reconcileView, writeGridLayout,
} from './prefs.mjs'

let passed = 0
const test = (name, fn) => { fn(); passed++ }

class MemoryStorage {
  constructor() { this.map = new Map() }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null }
  setItem(k, v) { this.map.set(k, String(v)) }
  removeItem(k) { this.map.delete(k) }
}

const here = dirname(fileURLToPath(import.meta.url))
const col = (id, extra = {}) => ({ type: 'ClientSide', id: 'c-' + id, metadata: { type: 'GridColumn', id, label: id, dataType: 'string', ...extra } })
const ctxOf = (metadata) => ({
  id: '_host',
  state: {},
  data: { crud: { page: { pageNumber: 0, pageSize: 10, totalElements: 2, content: [
    { name: 'Desk', category: 'Furniture', price: 199 }, { name: 'Lamp', category: 'Lighting', price: 39 }] } } },
  tree: { type: 'ServerSide', id: '_host', children: [{ type: 'ClientSide', id: 'crud', metadata: {
    type: 'Crud', title: 'Products', pageSize: 10, filters: [], toolbar: [],
    columns: [col('name', { identifier: true }), col('category'), col('price')], ...metadata } }] },
})

test('a card reads as the table does: a @Lookup column by its label, a Bar by its text', () => {
  const ctx = ctxOf({ gridLayout: 'cards', columns: [col('name'), col('teamId', { labelPath: 'teamId-label' }), col('time', { dataType: 'bar' })] })
  ctx.data.crud.page.content = [
    { name: 'charge', teamId: 't-2', 'teamId-label': 'Billing', time: { start: 10, length: 5, scale: 100, label: '+10 ms' } },
    { name: 'retry', teamId: 't-9', time: null },
  ]
  const cards = listingOf(ctx, { route: '/spans' }).cards
  assert.deepEqual(cards.map((c) => c.pairs.map((p) => p.text)), [['Billing', '+10 ms'], ['t-9', '']])
})

test('the conformance golden offers table, list and cards, the table first (the wire default)', () => {
  const golden = JSON.parse(readFileSync(join(here, '../../../../../../conformance/cases/grid-layouts/expected.json'), 'utf8'))
  const crud = JSON.stringify(golden).match(/"gridLayouts":\[[^\]]*\]/)
  assert.deepEqual(JSON.parse('{' + crud[0] + '}').gridLayouts, ['table', 'list', 'cards'])
})

test('offered layouts: only the switchable ones, once each, none below two', () => {
  assert.deepEqual(offeredGridLayouts(['table', 'tree', 'cards', 'table', 'auto']), ['table', 'cards'])
  assert.deepEqual(offeredGridLayouts(['cards']), [])
  assert.deepEqual(offeredGridLayouts(undefined), [])
  assert.equal(chosenGridLayout(['table', 'cards'], 'table', 'cards'), 'cards')
  assert.equal(chosenGridLayout(['table', 'cards'], 'table', 'masterDetail'), 'table')
})

test('the switcher: the offered layouts with their names and icons, the default on', () => {
  const listing = listingOf(ctxOf({ gridLayout: 'table', gridLayouts: ['table', 'list', 'cards'] }), { route: '/products', gridLayout: undefined, lang: 'en' })
  const sw = listing.gridLayoutSwitcher
  assert.equal(sw.label, 'View as')
  assert.equal(sw.value, 'table')
  assert.equal(sw.scope, '/products#crud')
  assert.deepEqual(sw.options.map((o) => [o.value, o.label]), [['table', 'Table'], ['list', 'List'], ['cards', 'Cards']])
  assert.ok(sw.options.every((o) => o.icon.startsWith('oj-ux-ico-')))
  assert.equal(listing.cardLayout, false)
  assert.equal(listing.listLayout, false)
})

test('the chosen layout is the one drawn, from the rows already here', () => {
  const md = { gridLayout: 'table', gridLayouts: ['table', 'list', 'cards'] }
  const cards = listingOf(ctxOf(md), { route: '/products', gridLayout: 'cards' })
  assert.equal(cards.cardLayout, true)
  assert.equal(cards.showCards, true)
  assert.deepEqual(cards.cards.map((c) => c.title), ['Desk', 'Lamp'])
  const list = listingOf(ctxOf(md), { route: '/products', gridLayout: 'list' })
  assert.equal(list.listLayout, true)
  assert.equal(list.cardLayout, false)
  assert.equal(list.cards.length, 2)
  // one no longer offered: the default
  assert.equal(listingOf(ctxOf(md), { route: '/products', gridLayout: 'masterDetail' }).gridLayoutSwitcher.value, 'table')
})

test('no switcher without a choice', () => {
  assert.equal(listingOf(ctxOf({ gridLayout: 'cards' }), { route: '/products' }).gridLayoutSwitcher, null)
  assert.equal(listingOf(ctxOf({ gridLayout: 'auto', gridLayouts: ['cards', 'tree'] }), { route: '/products' }).gridLayoutSwitcher, null)
})

test('the choice is kept per route + listing, the default forgets it', () => {
  const storage = new MemoryStorage()
  const scope = gridLayoutScope('/products', 'products')
  writeGridLayout(scope, 'cards', 'table', storage)
  assert.equal(readGridLayout(scope, storage), 'cards')
  assert.equal(JSON.parse(storage.getItem('mateu-grid-layouts'))['/products#products'], 'cards')
  writeGridLayout(scope, 'table', 'table', storage)
  assert.equal(readGridLayout(scope, storage), undefined)
})

test('a saved view keeps the chosen result view (not the default) and gives it back', () => {
  assert.deepEqual(currentViewValues({}, '', { gridLayout: 'cards' }, 10, 'table'), { _gridLayout: 'cards' })
  assert.deepEqual(currentViewValues({}, '', { gridLayout: 'table' }, 10, 'table'), {})
  assert.equal(layoutOf({ _gridLayout: 'list' }).gridLayout, 'list')
  assert.deepEqual(conditionsOf({ searchText: 'x', _gridLayout: 'list' }), { searchText: 'x' })
  assert.deepEqual(reconcileView({ values: { _gridLayout: 'list' } }, [], ['name']).values, { _gridLayout: 'list' })
})

test('the listing tools paint the switcher as an oj-buttonset-one with an accessible name', () => {
  const body = readFileSync(join(here, 'templates', 'listing-body.html'), 'utf8')
  assert.match(body, /<oj-buttonset-one id="mateuGridLayoutSwitch"[^>]*display="icons"[^>]*:aria-label="\[\[ \$application\.variables\.mateuListing\.gridLayoutSwitcher\.label \]\]"/s)
  assert.match(body, /on-value-changed="\[\[ \$listeners\.gridLayoutChanged \]\]"/)
  const page = JSON.parse(readFileSync(join(here, '../webApps/vbredwoodapp/flows/main/pages/main-start-page.json'), 'utf8'))
  assert.equal(page.eventListeners.gridLayoutChanged.chains[0].chain, 'listingGridLayout')
})

console.log(`test-grid-layouts: ${passed} passed`)
