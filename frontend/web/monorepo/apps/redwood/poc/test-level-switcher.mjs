// Navigation in depth, phase 4 on the Redwood renderer (design/navigation-in-depth.md §7): the
// breadcrumb's level switcher — the ▾ after a record crumb, its recents, its panel (search, keys,
// pick). The rule itself (core/levelSwitcher.mjs) is held to conformance/client/level-switcher.json
// by test-conformance.mjs. Run: node test-level-switcher.mjs (npm test).
import assert from 'node:assert/strict'
import { forgetCollections, collectionOfRecord, rememberCollectionRow, setCollectionStorage } from './collectionMemory.mjs'
import { fetchCollectionPage } from './collectionReturn.mjs'
import { levelOfCrumb, switcherEntriesAnswered, trailEndsOnRecord } from './core/levelSwitcher.mjs'
import {
  LEVEL_RECENTS_KEY, LEVEL_RECENTS_MAX_KEYS, installLevelSwitchers, levelEntriesOf, levelRecentsOf, levelSwitcherOpen, noteLevelVisit,
  setLevelRecentsStorage, withLevelSwitchers,
} from './levelSwitcherPanel.mjs'
import { headerCrumbsOf } from './pageProjection.mjs'
import { trailCrumbs } from './breadcrumbs.mjs'
import { summarizeHost } from './core/pageHeader.mjs'
import { HOST_ID } from './core/tree.mjs'
import { CHROME_TEXTS } from './i18n.mjs'
import { makeDom, sleep } from './test-harness-dom.mjs'

let passed = 0
const queue = []
const test = (name, fn) => queue.push({ name, fn })

class MemoryStorage {
  constructor() { this.map = new Map() }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null }
  setItem(k, v) { this.map.set(k, String(v)) }
  removeItem(k) { this.map.delete(k) }
}
let recentsStore
const fresh = () => {
  setCollectionStorage(new MemoryStorage())
  forgetCollections()
  recentsStore = new MemoryStorage()
  setLevelRecentsStorage(recentsStore)
}

const TRAIL = [
  { route: '/customers', kind: 'collection', label: 'Customers' },
  { route: '/customers/acme', kind: 'record', label: 'ACME Corp' },
  { route: '/customers/acme/orders', kind: 'collection', label: 'Orders' },
]
const CUSTOMERS = { ids: ['acme', 'globex', 'initech'], routes: null, labels: ['ACME Corp', 'Globex Inc', 'Initech'], page: 0, size: 3, total: 3 }
const SEARCH = { base: '', route: '/customers', screenRoute: '/customers', appState: {}, componentState: { searchText: '', page: 0, size: 3 }, ctx: { id: HOST_ID } }

/** ACME opened from the Customers listing (remembered with its page, and its search when `search`). */
const openedFromCustomers = (search = SEARCH) => rememberCollectionRow({ url: '/customers', rowId: 'acme', page: CUSTOMERS, search, recordRoute: '/customers/acme' })

const crumbsOf = (trail) => headerCrumbsOf(trailCrumbs(trail, { title: 'Orders' }, {}))

test('the chrome texts are in the six languages', () => {
  const expected = {
    en: ['Switch {label}', 'Find…', 'Recent', 'No matches'],
    es: ['Cambiar {label}', 'Buscar…', 'Recientes', 'Sin coincidencias'],
    fr: ['Changer {label}', 'Rechercher…', 'Récents', 'Aucun résultat'],
    de: ['{label} wechseln', 'Suchen…', 'Zuletzt besucht', 'Keine Treffer'],
    pt: ['Trocar {label}', 'Procurar…', 'Recentes', 'Nenhum resultado'],
    it: ['Cambia {label}', 'Cerca…', 'Recenti', 'Nessun risultato'],
  }
  for (const [lang, [a, b, c, d]] of Object.entries(expected)) {
    const t = CHROME_TEXTS[lang]
    assert.deepEqual([t.switchLevel, t.findRecord, t.recentRecords, t.noRecordMatches], [a, b, c, d], lang)
  }
})

test('crumb ↔ level: the menu path in place of the first level stands for level 0', () => {
  assert.equal(levelOfCrumb(1, 3, 3), 1)
  // [Sales, Customers] from the menu + ACME + Orders: crumb 2 is level 1, crumb 1 level 0, crumb 0 none
  assert.equal(levelOfCrumb(2, 4, 3), 1)
  assert.equal(levelOfCrumb(1, 4, 3), 0)
  assert.equal(levelOfCrumb(0, 4, 3), -1)
  assert.equal(levelOfCrumb(0, 2, 0), -1)
})

test('a cold deep link (nothing remembered, nothing searchable) shows no ▾', () => {
  fresh()
  const crumbs = withLevelSwitchers(crumbsOf(TRAIL), TRAIL, 'en')
  assert.deepEqual(crumbs.map((c) => c.hasSwitch), [false, false, false])
})

test('a record opened from a remembered collection gets its ▾, named after the crumb', () => {
  fresh()
  openedFromCustomers(null)
  const crumbs = withLevelSwitchers(crumbsOf(TRAIL), TRAIL, 'en')
  assert.deepEqual(crumbs.map((c) => c.hasSwitch), [false, true, false])
  assert.equal(crumbs[1].switchLabel, 'Switch ACME Corp')
  assert.equal(crumbs[1].switchLevel, '1')
  assert.equal(crumbs[1].hasHref, true, 'the crumb keeps its link')
  assert.equal(withLevelSwitchers(crumbsOf(TRAIL), TRAIL, 'de')[1].switchLabel, 'ACME Corp wechseln')
  // the same with the menu path drawn in place of the first level
  const menuCrumbs = [{ text: 'Sales' }, { text: 'Customers', route: '/customers' }, ...trailCrumbs(TRAIL, {}, {}).slice(1)]
  const drawn = withLevelSwitchers(headerCrumbsOf(menuCrumbs), TRAIL, 'en')
  assert.deepEqual(drawn.map((c) => c.hasSwitch), [false, false, true, false])
  // a declared trail (no server levels): nothing switches
  assert.deepEqual(withLevelSwitchers(crumbsOf(TRAIL), [], 'en').map((c) => c.hasSwitch), [false, false, false])
})

test('only the record itself remembered, but its collection can be searched: the ▾ is there', () => {
  fresh()
  rememberCollectionRow({ url: '/customers', rowId: 'acme', page: { ...CUSTOMERS, ids: ['acme'], labels: ['ACME Corp'] }, search: SEARCH, recordRoute: '/customers/acme' })
  assert.equal(withLevelSwitchers(crumbsOf(TRAIL), TRAIL, 'en')[1].hasSwitch, true)
  rememberCollectionRow({ url: '/customers', rowId: 'acme', page: { ...CUSTOMERS, ids: ['acme'], labels: ['ACME Corp'] }, search: null, recordRoute: '/customers/acme' })
  assert.equal(withLevelSwitchers(crumbsOf(TRAIL), TRAIL, 'en')[1].hasSwitch, false)
})

test('siblings the server declared are listed first and switch whatever the kind', () => {
  fresh()
  const trail = [
    { route: '/requisitions', kind: 'collection' },
    { route: '/requisitions/overview?record=r2', label: 'R-2', siblings: [{ route: '/requisitions/overview?record=r1', label: 'R-1' }, { route: '/requisitions/overview?record=r2', label: 'R-2' }] },
  ]
  const crumbs = withLevelSwitchers(headerCrumbsOf(trailCrumbs(trail, {}, {})), trail, 'en')
  assert.equal(crumbs[1].hasSwitch, true)
  assert.deepEqual(levelEntriesOf(trail, 1).map((e) => [e.text, e.current]), [['R-1', false], ['R-2', true]])
})

test('recents: a record shown joins its level; the level\'s label, else the page title; bounded keys', () => {
  fresh()
  const atGlobex = [TRAIL[0], { route: '/customers/globex', kind: 'record' }]
  assert.equal(noteLevelVisit(atGlobex, 'Globex Inc'), true)
  assert.equal(noteLevelVisit(TRAIL, 'Orders'), false, 'a trail ending on a collection is not a record visit')
  assert.deepEqual(levelRecentsOf('/customers'), [{ route: '/customers/globex', label: 'Globex Inc' }])
  noteLevelVisit([TRAIL[0], TRAIL[1]], 'ignored')
  assert.deepEqual(levelRecentsOf('/customers').map((r) => r.label), ['ACME Corp', 'Globex Inc'])
  assert.ok(JSON.parse(recentsStore.getItem(LEVEL_RECENTS_KEY))['/customers'], 'kept in sessionStorage')
  // a cold deep link now offers the recents (from ACME: Globex)
  const entries = levelEntriesOf(TRAIL, 1)
  assert.deepEqual(entries.map((e) => [e.text, e.current, e.recent]), [['ACME Corp', true, true], ['Globex Inc', false, true]])
  assert.equal(withLevelSwitchers(crumbsOf(TRAIL), TRAIL, 'en')[1].hasSwitch, true)
  for (let i = 0; i < LEVEL_RECENTS_MAX_KEYS + 5; i++) noteLevelVisit([{ route: '/c' + i, kind: 'collection' }, { route: '/c' + i + '/1', kind: 'record' }], 'x', 1000 + i)
  assert.equal(Object.keys(JSON.parse(recentsStore.getItem(LEVEL_RECENTS_KEY))).length, LEVEL_RECENTS_MAX_KEYS)
  assert.equal(trailEndsOnRecord([{ route: '/a', siblings: [{ route: '/b' }] }]), true)
})

test('an answered search is not filtered again; the server\'s and the recents still are', () => {
  const p = {
    current: '/customers/acme',
    siblings: [{ route: '/customers/umbrella', label: 'Umbrella', id: 'umbrella' }],
    recents: [{ route: '/customers/globex', label: 'Globex Inc' }, { route: '/customers/gloria', label: 'Gloria' }],
    query: 'glob',
  }
  assert.deepEqual(switcherEntriesAnswered(p).map((e) => e.text), ['Umbrella', 'Globex Inc'])
})

test('the collection\'s search with a text: searchText in the state and in _searchState', async () => {
  const calls = []
  const run = async (base, ctx, route, actionId, componentState, extra) => { calls.push({ actionId, componentState, extra }); return { fragments: [] } }
  await fetchCollectionPage(SEARCH, 0, run, 'glo')
  assert.equal(calls[0].actionId, 'search')
  assert.equal(calls[0].componentState.searchText, 'glo')
  assert.equal(calls[0].componentState.page, 0)
  assert.equal(calls[0].extra.parameters._searchState.searchText, 'glo')
  await fetchCollectionPage(SEARCH, 1, run)
  assert.equal(calls[1].extra.parameters, undefined, 'a page step keeps the search remembered')
  assert.equal(calls[1].componentState.searchText, '')
})

/** A page with the trail drawn: the ▾ of ACME, as main-start-page.html paints it. */
function pageWithTrail({ fetchPage, delay = 0 } = {}) {
  const dom = makeDom()
  const { doc, win, el } = dom
  win.setTimeout = setTimeout
  win.clearTimeout = clearTimeout
  globalThis.CustomEvent = globalThis.CustomEvent || win.CustomEvent
  const crumbs = withLevelSwitchers(crumbsOf(TRAIL), TRAIL, 'en')
  const button = el('button', { type: 'button', class: 'mateu-level-switch', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': crumbs[1].switchLabel, 'data-mateu-level': crumbs[1].switchLevel, text: '▾' })
  doc.body.appendChild(el('nav', {}, el('ol', {}, el('li', {}, el('a', { href: '#/customers/acme', text: 'ACME Corp' }), button))))
  const navigations = []
  doc.addEventListener('navigation-requested', (e) => navigations.push(e.detail.route))
  installLevelSwitchers(doc, { fetchPage, delay })
  const panel = () => doc.querySelector('.mateu-level-switcher')
  const options = () => doc.querySelectorAll('[role="option"]').map((o) => o.textContent)
  const input = () => panel().querySelector('input')
  const type = (text) => { input().value = text; dom.fire(input(), 'input') }
  const key = (k) => dom.fire(doc.activeElement, 'keydown', { key: k })
  return { ...dom, button, navigations, panel, options, input, type, key }
}

test('the panel: the box named «Find…», a listbox of options, the one on screen selected', () => {
  fresh()
  openedFromCustomers(null)
  noteLevelVisit([TRAIL[0], { route: '/customers/hooli', kind: 'record' }], 'Hooli')
  const p = pageWithTrail()
  p.button.click()
  assert.ok(p.panel(), 'opened')
  assert.equal(p.button.getAttribute('aria-expanded'), 'true')
  assert.equal(p.input().getAttribute('aria-label'), 'Find…')
  assert.equal(p.input().getAttribute('placeholder'), 'Find…')
  assert.equal(p.doc.activeElement, p.input(), 'the box takes the focus')
  assert.ok(p.panel().querySelector('[role="listbox"]'))
  assert.deepEqual(p.options(), ['ACME Corp', 'Globex Inc', 'Initech', 'Hooli'])
  const selected = p.doc.querySelectorAll('[role="option"][aria-selected="true"]').map((o) => o.textContent)
  assert.deepEqual(selected, ['ACME Corp'])
  assert.ok(p.panel().textContent.includes('Recent'), 'the recents under their heading')
  // typing filters at once
  p.type('xyz')
  assert.deepEqual(p.options(), [])
  assert.equal(p.panel().querySelector('.mateu-level-switcher-empty').hidden, false, '«No matches»')
  assert.equal(p.panel().querySelector('.mateu-level-switcher-empty').textContent, 'No matches')
  // Esc closes and gives the focus back to the ▾
  p.key('Escape')
  assert.equal(levelSwitcherOpen(p.doc), false)
  assert.equal(p.button.getAttribute('aria-expanded'), 'false')
  assert.equal(p.doc.activeElement, p.button)
})

test('picking a remembered sibling: navigates to the same depth of it and links it to the collection', () => {
  fresh()
  openedFromCustomers(null)
  const p = pageWithTrail()
  p.button.click()
  p.type('glo')
  assert.deepEqual(p.options(), ['Globex Inc'])
  p.doc.querySelectorAll('[role="option"]').find((o) => o.textContent === 'Globex Inc').click()
  assert.deepEqual(p.navigations, ['/customers/globex/orders'])
  assert.equal(levelSwitcherOpen(p.doc), false)
  const linked = collectionOfRecord('/customers/globex')
  assert.ok(linked, 'Globex is linked to the Customers collection: previous / next keep working')
  assert.equal(linked.key, '/customers')
})

test('keys: Down / Up move, Enter picks; the record on screen goes nowhere', () => {
  fresh()
  openedFromCustomers(null)
  const p = pageWithTrail()
  p.button.click()
  assert.equal(p.input().getAttribute('aria-activedescendant').endsWith('-o0'), true, 'starts on the record on screen')
  p.key('Enter')
  assert.deepEqual(p.navigations, [], 'the current record: just closes')
  assert.equal(levelSwitcherOpen(p.doc), false)
  p.button.click()
  p.key('ArrowDown')
  p.key('ArrowDown')
  p.key('ArrowUp')
  assert.ok(p.doc.querySelector('.mateu-level-switcher-active').textContent === 'Globex Inc')
  p.key('Enter')
  assert.deepEqual(p.navigations, ['/customers/globex/orders'])
})

test('after a pause the collection\'s own search is asked with the text; its answer is the list', async () => {
  fresh()
  openedFromCustomers()
  const asked = []
  const fetchPage = async (search, page, run, text) => {
    asked.push({ page, text })
    return { ids: ['umbrella', 'globex'], routes: null, labels: ['Umbrella Corp', 'Globex Inc'] }
  }
  const p = pageWithTrail({ fetchPage, delay: 5 })
  p.button.click()
  p.type('g')
  p.type('co')
  assert.deepEqual(p.options(), ['ACME Corp'], 'the local filter at once')
  await sleep(30)
  assert.deepEqual(asked, [{ page: 0, text: 'co' }], 'one search, after the pause, page 0 with the text')
  assert.deepEqual(p.options(), ['Umbrella Corp', 'Globex Inc'], 'the answer is not filtered again')
  p.doc.querySelectorAll('[role="option"]').find((o) => o.textContent === 'Umbrella Corp').click()
  assert.deepEqual(p.navigations, ['/customers/umbrella/orders'])
  assert.ok(collectionOfRecord('/customers/umbrella'), 'an answered record is linked too')
})

test('a failed search keeps the local filter, silently', async () => {
  fresh()
  openedFromCustomers()
  const warn = console.warn
  let warned = 0
  console.warn = () => { warned++ }
  try {
    const p = pageWithTrail({ fetchPage: async () => { throw new Error('down') }, delay: 1 })
    p.button.click()
    p.type('ini')
    await sleep(20)
    assert.deepEqual(p.options(), ['Initech'])
    assert.equal(warned, 1)
  } finally {
    console.warn = warn
  }
})

test('a click outside closes; the ▾ toggles', () => {
  fresh()
  openedFromCustomers(null)
  const p = pageWithTrail()
  p.button.click()
  assert.equal(levelSwitcherOpen(p.doc), true)
  p.button.click()
  assert.equal(levelSwitcherOpen(p.doc), false)
  p.button.click()
  p.doc.body.click()
  assert.equal(levelSwitcherOpen(p.doc), false)
})

test('summarizeHost keeps the trail\'s levels as they came, siblings included', () => {
  const trail = [{ route: '/r', kind: 'collection' }, { route: '/r/1', kind: 'record', siblings: [{ route: '/r/2', label: 'Two' }] }, null]
  const summary = summarizeHost({ contexts: { [HOST_ID]: { tree: {}, state: {}, data: { _trail: trail } } }, shell: null }, '/r/1')
  assert.deepEqual(summary.trailLevels, trail.slice(0, 2))
})

for (const { name, fn } of queue) {
  try {
    await fn()
    passed++
  } catch (e) {
    console.error('✗ ' + name)
    throw e
  }
}
console.log(`${passed} level switcher tests OK`)
