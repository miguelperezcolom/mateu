// A list of its own inside a page (a crud in a tab: @Subresource): it draws its buttons, sends them
// to itself with its marked rows, and moves inside its tab — New, a record, Back — while the page
// around it stays where it is.
// Run: node test-list-in-tab.mjs (npm test runs it with the other suites).
import './test-locale.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { HOST_ID, islandContentOf, withSubresources, setNestedSelection, surfaceNeedsRows, gateNestedToolbar, clearNestedSelection } from './reduceContexts.mjs'
import { contentActionIsClaimed } from './shellFlows.mjs'
import { loadSubresource, runSurfaceAction } from './transport.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const pending = []
const test = (name, fn) => { pending.push([name, fn]) }
const client = (metadata, children = [], id = '') => ({ type: 'ClientSide', id: id || metadata.id || '', metadata, children })

const ROUTE = '/passengers?_embeddedMediator=1&_hideTitle=1&_scope=locator'
const island = { type: 'ServerSide', id: 'isl', serverSideType: 'Passengers', initialData: { locator: 'TK' },
  children: [client({ type: 'App', variant: 'MEDIATOR', homeRoute: ROUTE, homeConsumedRoute: '/passengers', homeServerSideType: 'Passengers' })] }
const host = { type: 'ServerSide', id: 'host', serverSideType: 'Booking', actions: [], triggers: [], children: [client({ type: 'Page' }, [island])] }
const column = (id, more = {}) => client({ type: 'GridColumn', id, label: id, dataType: 'string', stereotype: 'regular', ...more }, [], id)
const listing = { type: 'ServerSide', id: 'isl_list', serverSideType: 'Passengers',
  actions: [{ id: 'search' }, { id: 'delete', confirmationRequired: true, rowsSelectedRequired: true }],
  triggers: [{ type: 'OnLoad', actionId: 'search', times: 1 }],
  children: [client({ type: 'Page' }, [client({ type: 'Crud', rowsSelectionEnabled: true,
    columns: [column('name', { actionId: 'view' }), column('document')],
    toolbar: [{ type: 'Button', label: 'New', actionId: 'new' }, { type: 'Button', label: 'Delete', actionId: 'delete' }] })])] }
const form = { type: 'ServerSide', id: 'isl_new', serverSideType: 'Passengers', actions: [{ id: 'create' }], triggers: [],
  children: [client({ type: 'Page', buttons: [{ type: 'Button', label: 'Create', actionId: 'create' }, { type: 'Button', label: 'Cancel', actionId: 'cancel-new' }] },
    [client({ type: 'FormField', fieldId: 'name', dataType: 'string', stereotype: 'regular', label: 'Name' }, [], 'name')])] }
const PEOPLE = [{ id: 'P1', name: 'Ada', document: 'X1', _rowNumber: 0 }, { id: 'P2', name: 'Leo', document: 'X2', _rowNumber: 1 }]

/** A server for the list: answers its loads and actions, and keeps what it was asked. */
const served = async (fn, inPlace = false) => {
  const saved = globalThis.fetch
  const asked = []
  const fragment = (component, state, data) => ({ fragments: [{ targetComponentId: 'isl', action: 'Replace', component, state, data }], commands: [], messages: [] })
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body)
    asked.push(body)
    const inner = String(body.route).split('?')[0].slice('/passengers'.length)
    const answer = body.actionId === 'search' ? fragment(null, null, { crud: { page: { content: PEOPLE, totalElements: 2 } } })
      // a server that draws the crud's next page where its list was, instead of saying where it goes
      : inPlace && body.actionId === 'new' ? fragment(form, { _islandRoute: '/new' })
      : inPlace && body.actionId === 'cancel-new' ? fragment({ ...listing, id: 'isl_list2' }, { _islandRoute: '', locator: 'TK' })
      : body.actionId === 'new' ? { ...fragment(null, { _route: '/new' }), commands: [{ type: 'PushStateToHistory', data: '/bookings/TK/new' }, { type: 'SetWindowTitle', data: 'Passengers' }] }
      : body.actionId === 'cancel-new' ? fragment(null, { _route: '/list' })
      : body.actionId === 'delete' ? { fragments: [], commands: [], messages: [{ text: 'Deleted' }] }
      : inner === '/new' ? fragment(form, { _route: '/new' })
      : fragment(listing, { _route: 'list', locator: 'TK' })
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => answer, text: async () => JSON.stringify(answer) }
  }
  try { return await fn(asked) } finally { globalThis.fetch = saved }
}
const page = () => ({ contexts: { [HOST_ID]: { id: HOST_ID, tree: host, state: { locator: 'TK' }, data: {}, outbound: { route: '/bookings/TK', consumedRoute: '', baseUrl: '' } } }, stack: [], effects: {} })
const atomsOf = (reg) => withSubresources(islandContentOf(reg.contexts[HOST_ID]), reg.contexts).flatMap((b) => b.items || [])
const loaded = async () => {
  const reg = page()
  const hole = islandContentOf(reg.contexts[HOST_ID]).flatMap((b) => b.items).find((a) => a.isSubresource)
  return loadSubresource('', reg, hole.subresource)
}

test('it draws its own buttons, which act on it and not on the page', () => served(async () => {
  const reg = await loaded()
  const grid = atomsOf(reg).find((a) => a.isGrid)
  assert.deepEqual(grid.toolbar.map((b) => [b.label, b.actionId, b.surfaceId]), [['New', 'new', 'isl'], ['Delete', 'delete', 'isl']])
  // Delete needs marked rows: it waits for them, as on Vaadin; New does not
  assert.deepEqual(grid.toolbar.map((b) => [b.actionId, !!b.disabled, !!b.needsRows]), [['new', false, false], ['delete', true, true]])
  assert.equal(grid.hasToolbar, true)
  // New is not among the actions the wire declares: the button is no less its server's
  assert.equal(contentActionIsClaimed(reg, 'new'), true)
  assert.equal(contentActionIsClaimed(reg, 'nobody-draws-it'), false)
}))

test('the column that opens a record is a link with its row', () => served(async () => {
  const grid = atomsOf(await loaded()).find((a) => a.isGrid)
  const cell = grid.rows[1][grid.columns[0].field]
  assert.equal(grid.columns[0].template, 'cellGridAction')
  assert.deepEqual([cell.text, cell.actionId, cell.parameters.id, cell.surfaceId], ['Leo', 'view', 'P2', 'isl'])
}))

test('its bulk action carries the rows marked in it, and asks for them first', () => served(async (asked) => {
  const reg = await loaded()
  assert.equal(surfaceNeedsRows(reg.contexts.isl, 'isl', 'delete'), true)
  assert.equal(surfaceNeedsRows(reg.contexts.isl, 'isl', 'new'), false)
  setNestedSelection('isl', { values: () => new Set([1]).values(), isAddAll: () => false })
  assert.equal(surfaceNeedsRows(reg.contexts.isl, 'isl', 'delete'), false)
  await runSurfaceAction(reg, 'isl', 'delete', {})
  assert.deepEqual(asked.at(-1).componentState.crud_selected_items.map((r) => r.id), ['P2'])
  // the list painted again is another table: what was marked on the old one is not kept
  const table = { isConnected: true }
  setNestedSelection('isl', { values: () => new Set([1]).values(), isAddAll: () => false }, table)
  table.isConnected = false
  assert.equal(surfaceNeedsRows(reg.contexts.isl, 'isl', 'delete'), true)
}))

test('New and Cancel move inside the tab, and the window stays the page\'s', () => served(async (asked) => {
  let reg = await runSurfaceAction(await loaded(), 'isl', 'new', {})
  const load = asked.at(-1)
  assert.deepEqual([load.route, load.actionId, load.serverSideType], ['/passengers/new?_embeddedMediator=1&_hideTitle=1&_scope=locator', '', 'Passengers'])
  assert.equal(load.componentState.locator, 'TK', 'what the page fixes travels with it')
  assert.equal(reg.effects.urlPush ?? null, null)
  assert.equal(reg.effects.docTitle ?? null, null)
  assert.ok(!atomsOf(reg).some((a) => a.isGrid))
  const buttons = atomsOf(reg).filter((a) => a.isButtons).flatMap((a) => a.buttons)
  assert.deepEqual(buttons.map((b) => [b.actionId, b.surfaceId]), [['create', 'isl'], ['cancel-new', 'isl']])
  assert.equal(contentActionIsClaimed(reg, 'cancel-new'), true)
  reg = await runSurfaceAction(reg, 'isl', 'cancel-new', {})
  assert.equal(asked.at(-1).actionId, 'search', 'back on the list, its rows are read again')
  assert.equal(atomsOf(reg).find((a) => a.isGrid).rows.length, 2)
}))

test('a server that answers the page itself moves it too, and the list comes back with its rows', () => served(async (asked) => {
  let reg = await runSurfaceAction(await loaded(), 'isl', 'new', {})
  assert.equal(asked.at(-1).actionId, 'new', 'nothing else to load')
  assert.ok(!atomsOf(reg).some((a) => a.isGrid))
  reg = await runSurfaceAction(reg, 'isl', 'cancel-new', {})
  assert.equal(asked.at(-1).actionId, 'search')
  assert.equal(asked.at(-1).componentState.locator, 'TK')
  assert.equal(atomsOf(reg).find((a) => a.isGrid).rows.length, 2)
}, true))

test('the page draws the buttons and hears what is marked', () => {
  const atoms = readFileSync(join(here, 'templates', 'atoms.html'), 'utf8')
  const grid = atoms.slice(atoms.indexOf('$current.data.isGrid ]]'), atoms.indexOf('<template slot="noData">'))
  assert.match(grid, /\$current\.data\.hasToolbar/)
  assert.match(grid, /data-nested-key="\[\[ \$current\.data\.nestedKey \|\| null \]\]"/)
  assert.match(grid, /nestedListingSelected/)
  const chain = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page-chains', 'runMateuSurfaceAction.js'), 'utf8')
  assert.ok(chain.indexOf('surfaceNeedsRows') < chain.indexOf('confirmationOf('), 'the rows are asked for before the question')
})

let failed = 0
for (const [name, fn] of pending) {
  try { await fn(); console.log('ok - ' + name) } catch (e) { failed++; console.error('FAIL - ' + name + '\n', e) }
}
if (failed) process.exit(1)

test('its Delete waits for a marked row and follows the marks, with no new paint', () => served(async () => {
  clearNestedSelection('isl')
  const reg = await loaded()
  assert.equal(atomsOf(reg).find((a) => a.isGrid).toolbar.find((b) => b.actionId === 'delete').disabled, true)
  const del = { disabled: true }
  const table = { isConnected: true, parentElement: { querySelectorAll: (q) => (q.includes('data-needs-rows') ? [del] : []) } }
  setNestedSelection('isl', { values: () => new Set([1]).values(), isAddAll: () => false }, table)
  gateNestedToolbar(table, 'isl')
  assert.equal(del.disabled, false)
  assert.equal(atomsOf(reg).find((a) => a.isGrid).toolbar.find((b) => b.actionId === 'delete').disabled, false)
  setNestedSelection('isl', { values: () => new Set().values(), isAddAll: () => false }, table)
  gateNestedToolbar(table, 'isl')
  assert.equal(del.disabled, true)
  clearNestedSelection('isl')
}))

test('a click on any cell of a row opens it by its link; the link, a button or the box keep their own', async () => {
  const { openRowByItsLink } = await import('./reduceContexts.mjs')
  let clicked = 0
  const link = { click: () => { clicked++ } }
  const row = { querySelector: (q) => (q.includes('mateu-grid-action-link') ? link : null) }
  const cell = { closest: (q) => (q === 'tr' ? row : null) }
  assert.equal(openRowByItsLink({ detail: { originalEvent: { target: cell } } }), true)
  assert.equal(clicked, 1)
  const onLink = { closest: (q) => (q === 'tr' ? row : q.includes('oj-button') ? link : null) }
  assert.equal(openRowByItsLink({ detail: { originalEvent: { target: onLink } } }), false)
  const noLink = { closest: (q) => (q === 'tr' ? { querySelector: () => null } : null) }
  assert.equal(openRowByItsLink({ detail: { originalEvent: { target: noLink } } }), false)
  assert.equal(openRowByItsLink({}), false)
  assert.equal(clicked, 1)
})

test('opening a record of the list writes one history entry; Back to list takes it away', () => served(async () => {
  const { noteSurfaceMove, noteTabPop, resetInTabHistoryForTests } = await import('./inTabHistory.mjs')
  resetInTabHistoryForTests()
  const entries = [{ state: { page: 1 } }]
  let at = 0
  const win = { location: { href: 'https://x/bookings/TK' }, history: {
    get state() { return entries[at].state },
    pushState(state) { entries.splice(at + 1); entries.push({ state }); at++ },
    back() { at-- },
  } }
  let reg = await loaded()
  noteSurfaceMove(reg, 'isl', win)
  assert.equal(entries.length, 1, 'the list: nothing written')
  reg = await runSurfaceAction(reg, 'isl', 'new', {})
  noteSurfaceMove(reg, 'isl', win)
  assert.equal(entries.length, 2)
  assert.equal(win.history.state.__mateuTab, 'isl')
  reg = await runSurfaceAction(reg, 'isl', 'cancel-new', {})
  noteSurfaceMove(reg, 'isl', win)
  assert.equal(at, 0, 'back on the list: the entry is left behind')
  assert.equal(noteTabPop(entries[0].state), 'ours')
}))
