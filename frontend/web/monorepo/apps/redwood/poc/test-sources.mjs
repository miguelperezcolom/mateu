// Contract tests of the REST sources on the Redwood renderer (restSources.mjs + fieldTypes.mjs):
// resolution by ref against the app's catalogue, sample mode (read → a copy, write → null, never
// proxied), the in-memory search/filter/sort/page of a listing, the direct vs the proxied leg
// (stub fetch / stub `__restfetch__`), field options, REST actions, the editor canvas adopting the
// catalogue, and status tones. The module state (catalogue, sample mode) is shared, so the tests
// run ONE AFTER ANOTHER. Run: node test-sources.mjs (npm test runs it with the other suites).
import './test-locale.mjs' // first: off English the suite reruns in English (see the module)
import assert from 'node:assert/strict'
import {
  setRestSourceCatalogue, resolveRestSource, setSampleMode, isSampleMode, isSampled, viaProxy, sampleOf,
  fetchRestJson, filterRestRows, sortRestRows, restListingPage, restAnswerOf, loadRestOptions,
  adoptAppSources, adoptManifestSources, interpolateRestUrl, interpolateRest, mapItemsToOptions, restPageOf,
  loadContextSelectorOptions, adoptReferencedSources, clearReferencedSources, restColumnIdsOf,
} from './restSources.mjs'
import { resolveFieldTypes, setFieldTypeCatalogue } from './fieldTypes.mjs'
import {
  uploadConfigOf, isUploadMode, uploadAccepts, pickedFileRefusal, resolveUploadTarget, uploadPickedFile,
  uploadErrorText, withUploadedFile, withoutUploadedFile, UploadAborted,
} from './fileUploads.mjs'
import { uploadAttributesJsonOf, extraWidgetOf } from './core/rowEditor.mjs'
import { describeFileValue } from './inputs.mjs'
import { adoptRenderMessage, previewLoadIncrement } from './editorPreview.mjs'
import { openTreeRowsOnNewSearch, setUiValue, pageSwitcherOf, reduceContexts, listingOf, onLoadTriggers, HOST_ID, LOOKUP_LOADED, statusBadgeRows, selectedRowsOf, optionsOf } from './reduceContexts.mjs'
import { runMateuAction, runMateuActionSse, loadLookups } from './transport.mjs'
import { pendingActions, setTransportHooks, isDuplicateAnswer, duplicateAnswer, fetchDirect, fetchWithPolicy, connectivity } from './resilience.mjs'
import { adoptShellSources, fetchGlobalSearch, sourcedNotificationsOf, paletteRowsOfHits } from './globalSearch.mjs'
import { fetchNotifications } from './notify.mjs'
import { jsonEscape, declaresJson, restAnswerOf as restAnswer, mapItemsToOptions as mapOptions, refreshActionsOf, serviceMessageOf } from './restSources.mjs'
import { NESTED_LISTING_ACTION, NESTED_LISTING_PARAM, nestedListingKeyOf, nestedListingAtomOf, setNestedSelection, clearNestedSelection, withNestedSelection } from './core/listing.mjs'
import { outboundActionOf, refusedFieldsOf } from './actionPlan.mjs'
import { fieldWidgetOf, rowFieldsOf, isExtraLayoutField } from './core/rowEditor.mjs'
import { fieldListOf } from './core/tree.mjs'
import { filterDescriptorOf } from './core/listing.mjs'
import { imageUrlOf } from './inputs.mjs'
import { layoutFieldOf, hasOptionsSource } from './core/rowEditor.mjs'
import { readFileSync } from 'node:fs'
import { trustShellBase } from './hostHeaders.mjs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let passed = 0
const queue = []
const test = (name, fn) => queue.push({ name, fn })

const ORDERS = [
  { id: 1, customer: { name: 'Acme' }, status: 'OPEN', total: 120.5 },
  { id: 2, customer: { name: 'Globex' }, status: 'SHIPPED', total: 80 },
  { id: 3, customer: { name: 'Initech' }, status: 'OPEN', total: 300 },
  { id: 4, customer: { name: 'Acme Corp' }, status: 'CANCELLED', total: 15 },
]
const catalogue = () => [
  {
    name: 'orders',
    source: { url: '/api/orders?page=${state.page}', itemsPath: 'data', proxy: false },
    totalPath: 'meta.total',
    fields: { customer: 'customer.name' },
    sample: { data: ORDERS, meta: { total: 4 } },
  },
  { name: 'countries', source: { url: '/api/countries', itemsPath: 'items', valuePath: 'code', labelPath: 'name' },
    sample: { items: [{ code: 'ES', name: 'Spain' }, { code: 'FR', name: 'France' }] } },
  { name: 'secret', source: { url: 'https://api.example.com/things', proxy: true } },
  { name: 'saveOrder', source: { url: '/api/orders/${state.id}', method: 'PUT', body: '{"note":"${state.note}"}', headers: { 'Content-Type': 'application/json' } },
    sample: { ok: true } },
]
const reset = () => { setSampleMode(false); setRestSourceCatalogue(catalogue()) }

// a fetch stub that records its calls and answers `json`
const stubFetch = (json, status = 200) => {
  const calls = []
  const f = async (url, init) => {
    calls.push({ url, init })
    return { ok: status >= 200 && status < 300, status, text: async () => (json == null ? '' : JSON.stringify(json)) }
  }
  f.calls = calls
  return f
}

const col = (id, extra = {}) => ({ type: 'ClientSide', id, metadata: { type: 'GridColumn', id, label: id, dataType: 'string', ...extra }, children: [] })
const listingCtx = (rowsSource, extra = {}) => ({
  id: HOST_ID,
  tree: {
    type: 'ServerSide', id: 'page', serverSideType: undefined, actions: [], triggers: [],
    children: [{ type: 'ClientSide', id: 'crud', metadata: {
      type: 'Crud', pageSize: 2, rowsSource, columns: [col('id', { identifier: true }), col('customer'), col('status', { dataType: 'status' }), col('total', { dataType: 'number' })],
      filters: [{ type: 'FormField', fieldId: 'status', dataType: 'string', options: [{ value: 'OPEN' }, { value: 'SHIPPED' }] }],
      ...extra,
    }, children: [] }],
  },
  state: {}, data: {},
})

// ── resolution by ref ──
test('a ref resolves against the catalogue; what the surface declares wins', () => {
  reset()
  const r = resolveRestSource({ ref: 'countries', labelPath: 'label' })
  assert.equal(r.url, '/api/countries')
  assert.equal(r.itemsPath, 'items')
  assert.equal(r.valuePath, 'code')
  assert.equal(r.labelPath, 'label')
  // an inline descriptor is untouched; an unknown ref comes back as declared
  const inline = { url: '/x' }
  assert.equal(resolveRestSource(inline), inline)
  assert.deepEqual(resolveRestSource({ ref: 'nope' }), { ref: 'nope' })
})

test('proxy is read off the RESOLVED source (a by-ref surface carries only the name)', () => {
  reset()
  assert.equal(viaProxy({ ref: 'secret' }), true)
  assert.equal(viaProxy({ ref: 'countries' }), false)
})

test('the catalogue and the opt-in arrive with the App (restSources/mockSources) and the manifest', () => {
  setSampleMode(false)
  setRestSourceCatalogue([])
  adoptAppSources({ fragments: [{ component: { type: 'ClientSide', metadata: { type: 'App', restSources: catalogue() } } }] })
  assert.equal(resolveRestSource({ ref: 'orders' }).url, '/api/orders?page=${state.page}')
  assert.equal(isSampleMode(), false, 'an app without mockSources does not switch sample mode on')
  adoptAppSources({ fragments: [{ component: { type: 'ClientSide', metadata: { type: 'App', mockSources: true } } }] })
  assert.equal(isSampleMode(), true)
  setSampleMode(false)
  setRestSourceCatalogue([])
  adoptManifestSources({ sources: { sources: [{ name: 'm', source: { url: '/m' } }] }, mockSources: true })
  assert.equal(resolveRestSource({ ref: 'm' }).url, '/m')
  assert.equal(isSampleMode(), true)
})

// ── sample mode ──
test('sample mode is OFF by default: a sampled source is fetched for real', async () => {
  reset()
  assert.equal(isSampled({ ref: 'orders' }), false)
  const f = stubFetch({ data: [] })
  await fetchRestJson({ ref: 'orders' }, { state: { page: 0 } }, f)
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].url, '/api/orders?page=0')
})

test('sample mode: a read answers a COPY of the sample and never fetches', async () => {
  reset(); setSampleMode(true)
  const f = stubFetch(null)
  const json = await fetchRestJson({ ref: 'orders' }, {}, f)
  assert.equal(f.calls.length, 0)
  assert.equal(json.data.length, 4)
  json.data.pop()
  assert.equal(sampleOf({ ref: 'orders' }).data.length, 4, 'the sample itself is untouched')
  // the surface's own sample wins over the entry's
  assert.deepEqual(await fetchRestJson({ ref: 'orders', sample: { data: [] } }, {}, f), { data: [] })
})

test('sample mode: a write succeeds with null, nothing persisted', async () => {
  reset(); setSampleMode(true)
  const f = stubFetch({ id: 9 })
  assert.equal(await fetchRestJson({ ref: 'saveOrder' }, { state: { id: 1 } }, f), null)
  assert.equal(f.calls.length, 0)
})

test('sample mode: a sampled source is never proxied; one without a sample still is', () => {
  reset(); setSampleMode(true)
  setRestSourceCatalogue([...catalogue(), { name: 'p', source: { url: '/p', proxy: true }, sample: [] }])
  assert.equal(viaProxy({ ref: 'p' }), false)
  assert.equal(viaProxy({ ref: 'secret' }), true)
})

// ── an explicit encodeURIComponent, a money value ──
test('url: an explicit encodeURIComponent is encoded ONCE (it used to send %252C / %2520)', () => {
  reset()
  assert.equal(interpolateRestUrl('https://api.example.com/art?type=${encodeURIComponent(state.type)}', { state: { type: ['Painting', 'Photograph'] } }),
    'https://api.example.com/art?type=Painting%2CPhotograph')
  assert.equal(interpolateRestUrl("https://api.example.com/m?search=${encodeURIComponent(state.q ?? '')}", { state: { q: 'Sample Return' } }),
    'https://api.example.com/m?search=Sample%20Return')
  assert.equal(interpolateRestUrl('/x/${encodeURIComponent(state.v)}', { state: { v: 'a/b' } }), '/x/a%2Fb')
  assert.throws(() => interpolateRestUrl('/x/${encodeURIComponent(state.v)}', { state: { v: '..' } }))
  assert.throws(() => interpolateRestUrl('${encodeURIComponent(state.base)}/x', { state: { base: 'http://evil' } }))
})

test('a money value lands as its amount (url and body); its currency is reachable', () => {
  reset()
  const price = { value: 12500000, currency: 'EUR', locale: 'es-ES' }
  assert.equal(interpolateRestUrl('/x?min=${state.price}&cur=${state.price.currency}', { state: { price } }), '/x?min=12500000&cur=EUR')
  assert.equal(interpolateRest('{"v":"${state.price}"}', { state: { price } }, jsonEscape), '{"v":"12500000"}')
})

// ── the direct leg ──
test('direct leg: the url is encoded by position, a JSON body escaped, a non-2xx throws', async () => {
  reset()
  assert.equal(interpolateRestUrl('/people/${state.id}?q=${state.q}', { state: { id: 'a/b', q: 'x y&z' } }), '/people/a%2Fb?q=x%20y%26z')
  // EXPRESSIONS are evaluated like libs/mateu's interpolateUrl (read as a path they came out empty,
  // so a listing's page, search, sort and filters never reached its source)
  const listing = 'https://api.example.com/people?page=${state.page ?? 0}&size=${state.size ?? 20}&sort=${state.sort?.[0]?.fieldId ?? \'\'}${state.sort?.[0]?.direction === \'descending\' ? \',desc\' : \'\'}&search=${encodeURIComponent(state.searchText ?? \'\')}'
  assert.equal(interpolateRestUrl(listing, { state: {} }), 'https://api.example.com/people?page=0&size=20&sort=&search=')
  assert.equal(interpolateRestUrl(listing, { state: { page: 2, size: 10, searchText: 'sky', sort: [{ fieldId: 'name', direction: 'descending' }] } }),
    'https://api.example.com/people?page=2&size=10&sort=name%2Cdesc&search=sky')
  assert.throws(() => interpolateRestUrl('/people/${state.id}', { state: { id: '..' } }))
  assert.throws(() => interpolateRestUrl('${state.host}/x', { state: { host: 'http://evil' } }))
  assert.equal(interpolateRestUrl('${appState.base}/x', { appState: { base: 'https://a.b' } }), 'https://a.b/x')
  const f = stubFetch({ ok: 1 })
  await fetchRestJson({ ref: 'saveOrder' }, { state: { id: 7, note: 'say "hi"\n' } }, f)
  assert.equal(f.calls[0].url, '/api/orders/7')
  assert.equal(f.calls[0].init.method, 'PUT')
  assert.equal(f.calls[0].init.body, '{"note":"say \\"hi\\"\\n"}')
  assert.deepEqual(JSON.parse(f.calls[0].init.body), { note: 'say "hi"\n' })
  await assert.rejects(fetchRestJson({ url: '/x' }, {}, stubFetch({}, 500)), (e) => e.status === 500)
  assert.equal(await fetchRestJson({ url: '/x', method: 'DELETE' }, {}, stubFetch(null, 204)), null)
})

// ── in-memory listing ──
test('in memory: search, filter, sort and page over the fetched rows', () => {
  const rows = ORDERS.map((o) => ({ id: o.id, customer: o.customer.name, status: o.status, total: o.total }))
  const ids = ['id', 'customer', 'status', 'total']
  assert.deepEqual(filterRestRows(rows, ids, [], { searchText: 'acme' }).map((r) => r.id), [1, 4])
  const filters = [{ fieldId: 'status', options: [{ value: 'OPEN' }] }]
  assert.deepEqual(filterRestRows(rows, ids, filters, { status: 'OPEN' }).map((r) => r.id), [1, 3])
  assert.deepEqual(sortRestRows(rows, [{ field: 'total', direction: 'descending' }]).map((r) => r.id), [3, 1, 2, 4])
  // blanks go last in BOTH directions
  const gaps = [{ id: 1, n: 30 }, { id: 2, n: null }, { id: 3, n: 45 }, { id: 4, n: '' }]
  assert.deepEqual(sortRestRows(gaps, [{ field: 'n', direction: 'ascending' }]).map((r) => r.id), [1, 3, 2, 4])
  assert.deepEqual(sortRestRows(gaps, [{ field: 'n', direction: 'descending' }]).map((r) => r.id), [3, 1, 2, 4])
  const md = { pageSize: 2, columns: [col('id', { identifier: true })] }
  const page1 = restListingPage(md, rows, 4, { page: 1, sort: [{ fieldId: 'total', direction: 'ascending' }] }, false)
  assert.equal(page1.totalElements, 4)
  assert.deepEqual(page1.content.map((r) => r.id), [1, 3])
  assert.equal(page1.content[0]._rowNumber, '1', 'the identifier column is the row key')
  // a server-paged source: the page is taken as it came, its total trusted
  const paged = restListingPage(md, rows.slice(0, 2), 40, { page: 3, searchText: 'zzz' }, true)
  assert.equal(paged.totalElements, 40)
  assert.equal(paged.content.length, 2)
})

test('a listing over a rowsSource loads on opening (an implicit OnLoad search)', () => {
  reset()
  assert.deepEqual(onLoadTriggers(listingCtx({ ref: 'orders' })), ['search'])
  const declared = listingCtx({ ref: 'orders' })
  declared.tree.triggers = [{ type: 'OnLoad', actionId: 'search' }]
  assert.deepEqual(onLoadTriggers(declared), ['search'])
  const plain = listingCtx(undefined)
  assert.deepEqual(onLoadTriggers(plain), [])
})

test('sampled listing: search answers from the sample, in memory, even with a totalPath — and paints', async () => {
  reset(); setSampleMode(true)
  const ctx = listingCtx({ ref: 'orders' })
  const f = stubFetch(null)
  const inc = await restAnswerOf(ctx, 'search', { page: 0, size: 2, searchText: 'acme' }, { fetchImpl: f })
  assert.equal(f.calls.length, 0)
  const page = inc.fragments[0].data.crud.page
  assert.equal(page.totalElements, 2, 'filtered in memory, not the sample\'s meta.total')
  assert.deepEqual(page.content.map((r) => r.customer), ['Acme', 'Acme Corp'], 'the source\'s field map reads customer.name')
  const reg = reduceContexts({ contexts: { [HOST_ID]: ctx }, stack: [] }, inc)
  const listing = listingOf(reg.contexts[HOST_ID])
  assert.equal(listing.rows.length, 2)
  assert.equal(listing.rows[0].status.badgeClass.indexOf('oj-badge') >= 0, true)
})

test('tree listing over a rowsSource: the children survive the projection and draw indented under their parent', async () => {
  reset()
  const tree = [
    { id: 1, customer: 'Voyager', status: 'OPEN', total: 1, extra: 'x', children: [
      { id: 2, customer: 'RTG', status: 'OPEN', total: 2, children: [{ id: 3, customer: 'Thermocouple', status: 'OPEN', total: 3, children: [] }] },
    ] },
    { id: 4, customer: 'Juno', status: 'OPEN', total: 4, children: [] },
  ]
  const ctx = listingCtx({ url: '/api/tree' }, { gridLayout: 'tree', pageSize: 50, filters: [] })
  ctx.tree.children[0].metadata.columns = [col('customer'), col('id', { identifier: true })]
  const inc = await restAnswerOf(ctx, 'search', { page: 0 }, { fetchImpl: stubFetch(tree) })
  const content = inc.fragments[0].data.crud.page.content
  assert.equal(content.length, 2, 'the roots are the page')
  assert.deepEqual(content[0].children.map((r) => r.customer), ['RTG'], 'a tree keeps its children')
  assert.equal(content[0].children[0].children[0].customer, 'Thermocouple')
  assert.equal(content[0].extra, undefined, 'still projected onto the columns')
  const reg = reduceContexts({ contexts: { [HOST_ID]: ctx }, stack: [] }, inc)
  const listing = listingOf(reg.contexts[HOST_ID])
  assert.deepEqual(listing.rows.map((r) => r.customer), ['Voyager', 'RTG', 'Thermocouple', 'Juno'], 'parent before children')
  assert.deepEqual(listing.rows.map((r) => r._treeDepth), [0, 1, 2, 0])
  assert.equal(listing.columns[0].field, 'customer__treeCell')
  assert.equal(listing.columns[0].template, 'cellTreeToggle')
  assert.deepEqual(listing.columns.map((c) => c.sortable), ['disabled', 'disabled'], 'a flat sort would tear a tree apart')
  assert.equal(listing.rows[2].customer__treeCell, 'Thermocouple')
  assert.deepEqual(listing.rows.map((r) => r.__hasChildren), [true, true, false, false])
  assert.equal(listing.rows[0].__toggleLabel, 'Collapse Voyager')
  assert.equal(listing.rows[2].__indentStyle.paddingInlineStart, 'calc(3rem + var(--mateu-tree-toggle))', 'a leaf lines up with the names of its level')
  assert.equal(new Set(listing.rows.map((r) => String(r._rowNumber))).size, 4, 'every row has its own key')
  // closing a row hides what hangs from it, with no round trip; opening it brings them back
  const rtg = listing.rows[1]
  setUiValue(rtg.__uiKey, rtg.__uiValue)
  const closed = listingOf(reg.contexts[HOST_ID])
  assert.deepEqual(closed.rows.map((r) => r.customer), ['Voyager', 'RTG', 'Juno'])
  assert.equal(closed.rows[1].__toggleIcon, 'oj-ux-ico-chevron-right')
  assert.equal(closed.rows[1].__toggleLabel, 'Expand RTG')
  setUiValue(closed.rows[1].__uiKey, closed.rows[1].__uiValue)
  assert.equal(listingOf(reg.contexts[HOST_ID]).rows.length, 4)
  // ...and a closed row outlives a page or a refetch, but not a new search: it could hide the match
  setUiValue(rtg.__uiKey, rtg.__uiValue)
  openTreeRowsOnNewSearch('', {})
  assert.equal(listingOf(reg.contexts[HOST_ID]).rows.length, 3, 'the same search keeps it closed')
  openTreeRowsOnNewSearch('europa', {})
  assert.equal(listingOf(reg.contexts[HOST_ID]).rows.length, 4, 'a new search opens the tree')
  // the disclosure must exist in the LISTING's own table (#mateuTable), or the column paints as plain text
  const listingTable = readFileSync(new URL('./templates/listing-body.html', import.meta.url), 'utf8').split('id="mateuTable"')[1].split('</oj-table>')[0]
  assert.match(listingTable, /slot="cellTreeToggle"[\s\S]*\$listeners\.listingTreeToggled/)
  // a plain listing over the same source drops them, as before
  const flat = listingCtx({ url: '/api/tree' }, { pageSize: 50, filters: [] })
  const flatInc = await restAnswerOf(flat, 'search', { page: 0 }, { fetchImpl: stubFetch(tree) })
  assert.equal(flatInc.fragments[0].data.crud.page.content[0].children, undefined)
})

test('direct listing over a server-paged source: the url carries the page, the total is trusted', async () => {
  reset()
  const ctx = listingCtx({ ref: 'orders' })
  const f = stubFetch({ data: [{ id: 5, customer: { name: 'X' }, status: 'OPEN', total: 1 }], meta: { total: 41 } })
  const direct = await restAnswerOf(ctx, 'search', { page: 3, size: 2 }, { fetchImpl: f })
  assert.equal(f.calls[0].url, '/api/orders?page=3')
  const page = direct.fragments[0].data.crud.page
  assert.equal(page.totalElements, 41)
  assert.equal(page.pageNumber, 3)
  assert.equal(page.content[0].customer, 'X')
})

test('proxied listing: one __restfetch__ (rows, the crud id) and the rows shaped from appData._restfetch', async () => {
  reset()
  const ctx = listingCtx({ ref: 'secret' })
  const asked = []
  const server = async (parameters, idempotent) => {
    asked.push({ parameters, idempotent })
    return { appData: { _restfetch: [{ id: 1, customer: 'A', status: 'OPEN', total: 1 }, { id: 2, customer: 'B', status: 'OPEN', total: 2 }, { id: 3, customer: 'C', status: 'OPEN', total: 3 }] } }
  }
  const f = stubFetch(null)
  const inc = await restAnswerOf(ctx, 'search', { page: 1 }, { server, fetchImpl: f })
  assert.equal(f.calls.length, 0, 'the browser does not call the endpoint')
  assert.deepEqual(asked, [{ parameters: { _sourceKind: 'rows', _sourceId: 'crud' }, idempotent: true }])
  const page = inc.fragments[0].data.crud.page
  assert.equal(page.totalElements, 3)
  assert.deepEqual(page.content.map((r) => r.id), [3])
})

test('runMateuAction routes a proxied search through the server as __restfetch__', async () => {
  reset()
  const ctx = listingCtx({ ref: 'secret' })
  const realFetch = globalThis.fetch
  const bodies = []
  globalThis.fetch = async (url, init) => {
    bodies.push({ url, body: JSON.parse(init.body) })
    return { ok: true, status: 200, json: async () => ({ fragments: [], appData: { _restfetch: [{ id: 1 }] } }) }
  }
  try {
    const inc = await runMateuAction('http://mateu', ctx, '/orders', 'search', { page: 0 }, {})
    assert.equal(bodies.length, 1)
    assert.equal(bodies[0].body.actionId, '__restfetch__')
    assert.deepEqual(bodies[0].body.parameters, { _sourceKind: 'rows', _sourceId: 'crud' })
    assert.equal(inc.fragments[0].data.crud.page.content[0].id, 1)
  } finally { globalThis.fetch = realFetch }
})

test('a page with no app shell: the sources a response names resolve its refs', async () => {
  reset(); clearReferencedSources()
  setRestSourceCatalogue([])
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({
    fragments: [], restSources: [{ name: 'late', source: { url: 'https://late.example.com/x' } }] }) })
  try {
    // the shell's own backend (an answer from an origin the shell does not trust brings no
    // catalogue of its own: the untrusted strip drops it, conformance/untrusted)
    trustShellBase('http://mateu')
    await runMateuAction('http://mateu', listingCtx(undefined), '/orders', 'save', {}, {})
    assert.equal(resolveRestSource({ ref: 'late' }).url, 'https://late.example.com/x')
  } finally { globalThis.fetch = realFetch }
  // the App's own catalogue still wins a name clash
  setRestSourceCatalogue([{ name: 'late', source: { url: '/app' } }])
  adoptReferencedSources({ restSources: [{ name: 'late', source: { url: '/response' } }] })
  assert.equal(resolveRestSource({ ref: 'late' }).url, '/app')
  clearReferencedSources()
})

test('an ordinary action still goes to the server', () => {
  reset()
  assert.equal(restAnswerOf(listingCtx({ ref: 'orders' }), 'save', {}, {}), null)
  assert.equal(restAnswerOf(listingCtx(undefined), 'search', {}, {}), null)
})

// ── field options ──
const formCtx = (optionsSource) => ({
  id: HOST_ID,
  tree: { type: 'ServerSide', id: 'page', actions: [], triggers: [], children: [
    { type: 'ClientSide', id: 'country', metadata: { type: 'FormField', fieldId: 'country', dataType: 'string', stereotype: 'select', optionsSource }, children: [] },
  ] },
  state: { country: 'ES' }, data: {},
})

test('options: a sampled optionsSource {ref} fills ctx.data[field] (where optionsOf reads them), once', async () => {
  reset(); setSampleMode(true)
  let reg = { contexts: { [HOST_ID]: formCtx({ ref: 'countries' }) }, stack: [] }
  const f = stubFetch(null)
  reg = await loadRestOptions(reg, HOST_ID, { fetchImpl: f })
  assert.equal(f.calls.length, 0)
  const ctx = reg.contexts[HOST_ID]
  assert.deepEqual(optionsOf({ fieldId: 'country' }, ctx.data), [{ value: 'ES', label: 'Spain' }, { value: 'FR', label: 'France' }])
  assert.equal(ctx.data.country[LOOKUP_LOADED], true)
  const again = await loadRestOptions(reg, HOST_ID, { fetchImpl: f })
  assert.equal(again, reg, 'not reloaded while its url is the same')
})

test('options: direct fetch, and proxied through __restfetch__ (options, the field id)', async () => {
  reset()
  const f = stubFetch({ items: [{ code: 'IT', name: 'Italy' }] })
  let reg = await loadRestOptions({ contexts: { [HOST_ID]: formCtx({ ref: 'countries' }) }, stack: [] }, HOST_ID, { fetchImpl: f })
  assert.equal(f.calls[0].url, '/api/countries')
  assert.deepEqual(reg.contexts[HOST_ID].data.country.content, [{ value: 'IT', label: 'Italy' }])
  const asked = []
  reg = await loadRestOptions({ contexts: { [HOST_ID]: formCtx({ ref: 'secret' }) }, stack: [] }, HOST_ID, {
    server: async (parameters) => { asked.push(parameters); return { appData: { _restfetch: ['a', 'b'] } } },
  })
  assert.deepEqual(asked, [{ _sourceKind: 'options', _sourceId: 'country' }])
  assert.deepEqual(reg.contexts[HOST_ID].data.country.content, [{ value: 'a', label: 'a' }, { value: 'b', label: 'b' }])
})

test('options: a MULTI-value field (multiSelect / listBox / multi combobox) reads its optionsSource too', async () => {
  reset()
  for (const stereotype of ['multiSelect', 'listBox', 'combobox']) {
    const ctx = {
      id: HOST_ID,
      tree: { type: 'ServerSide', id: 'page', actions: [], triggers: [], children: [
        { type: 'ClientSide', id: 'tags', metadata: { type: 'FormField', fieldId: 'tags', dataType: 'array', stereotype, optionsSource: { ref: 'countries' } }, children: [] },
      ] },
      state: { tags: ['IT'] }, data: {},
    }
    // before its options arrive it is already the multi-value widget, empty (not skipped, not text)…
    const early = fieldWidgetOf(ctx.tree.children[0].metadata, ctx.data, { lookups: true, value: ['IT'] })
    assert.equal(early.isMultiSelect, true, stereotype + ': before the options')
    assert.deepEqual(early.options, [])
    const f = stubFetch({ items: [{ code: 'IT', name: 'Italy' }, { code: 'PT', name: 'Portugal' }] })
    const reg = await loadRestOptions({ contexts: { [HOST_ID]: ctx }, stack: [] }, HOST_ID, { fetchImpl: f })
    assert.equal(f.calls.length, 1, stereotype + ': fetched once')
    const data = reg.contexts[HOST_ID].data
    // …and once they do, the multi-value widget offers them
    const w = fieldWidgetOf(ctx.tree.children[0].metadata, data, { lookups: true, value: ['IT'] })
    assert.equal(w.isMultiSelect, true, stereotype)
    assert.deepEqual(w.options, [{ value: 'IT', label: 'Italy' }, { value: 'PT', label: 'Portugal' }])
    // the row editor's form (rowFieldsOf) keeps it with its value as a list
    const row = rowFieldsOf({ ...ctx, data }, {}, {}).find((x) => x.fieldId === 'tags')
    assert.ok(row && row.isMultiSelect, stereotype + ': row editor')
    assert.deepEqual(row.value, ['IT'])
    // …and so does the PAGE form (a list field is a table there unless it is a multiple choice)
    const page = { ...ctx.tree, metadata: { type: 'Form' } }
    const pageField = fieldListOf(page, ctx.state, data).find((x) => x.fieldId === 'tags')
    assert.ok(pageField && pageField.isMultiSelect, stereotype + ': page form')
    assert.deepEqual(pageField.value, ['IT'])
    assert.ok(isExtraLayoutField(ctx.tree.children[0].metadata), stereotype + ': drawn as a choice, not a table')
  }
})

test('options: a multiSelect FILTER of a listing reads its optionsSource (the smart-filter panel)', async () => {
  reset()
  const filter = { type: 'FormField', fieldId: 'country', dataType: 'array', stereotype: 'multiSelect', optionsSource: { ref: 'countries' } }
  const ctx = {
    id: HOST_ID,
    tree: { type: 'ServerSide', id: 'page', actions: [], triggers: [], children: [
      { type: 'ClientSide', id: 'crud', metadata: { type: 'Crud', filters: [filter], columns: [] }, children: [] },
    ] },
    state: {}, data: {},
  }
  const f = stubFetch({ items: [{ code: 'IT', name: 'Italy' }] })
  const reg = await loadRestOptions({ contexts: { [HOST_ID]: ctx }, stack: [] }, HOST_ID, { fetchImpl: f })
  const d = filterDescriptorOf(filter, reg.contexts[HOST_ID].data)
  assert.equal(d.kind, 'multi')
  assert.deepEqual(d.options, [{ value: 'IT', label: 'Italy' }])
})

test('loadLookups also loads the REST options (the chains call it after every load)', async () => {
  reset(); setSampleMode(true)
  const reg = await loadLookups('http://mateu', { contexts: { [HOST_ID]: formCtx({ ref: 'countries' }) }, stack: [] }, HOST_ID, {})
  assert.equal(reg.contexts[HOST_ID].data.country.content.length, 2)
})

test('options: a MULTI-value field (multiSelect / listBox / checkbox) reads its optionsSource on the page', async () => {
  reset(); setSampleMode(true)
  for (const stereotype of ['multiSelect', 'listBox', 'checkbox', 'combobox']) {
    const md = { type: 'FormField', fieldId: 'countries', label: 'Countries', dataType: 'array', stereotype, optionsSource: { ref: 'countries' } }
    // before the options land: still a multi-value widget (it used to be dropped as a list with no options)
    const before = layoutFieldOf(md, { countries: ['FR'] }, {})
    assert.ok(before, stereotype)
    assert.ok(before.isMultiSelect || before.isCheckboxSet, stereotype)
    const ctx = { id: HOST_ID, tree: { type: 'ServerSide', id: 'page', actions: [], triggers: [], children: [
      { type: 'ClientSide', id: 'countries', metadata: md, children: [] }] }, state: { countries: ['FR'] }, data: {} }
    const reg = await loadRestOptions({ contexts: { [HOST_ID]: ctx }, stack: [] }, HOST_ID, { fetchImpl: stubFetch(null) })
    const after = layoutFieldOf(md, { countries: ['FR'] }, reg.contexts[HOST_ID].data)
    assert.deepEqual(after.options.map((o) => o.label), ['Spain', 'France'], stereotype)
    assert.deepEqual(after.value, ['FR'], stereotype)
    // the row editor offers it too
    assert.ok(rowFieldsOf(reg.contexts[HOST_ID], {}, {}).some((f) => f.fieldId === 'countries' && f.options.length === 2), stereotype)
  }
  assert.equal(hasOptionsSource({ optionsSource: { ref: 'x' } }), true)
  assert.equal(hasOptionsSource({ optionsSource: {} }), false)
  assert.equal(hasOptionsSource({}), false)
})

// ── REST actions ──
const actionCtx = (restAction, state = {}) => ({
  id: HOST_ID,
  tree: { type: 'ServerSide', id: 'page', actions: [{ id: 'save', restAction }, { id: '__restdata__', restAction: { source: { ref: 'orders' }, resultPath: 'data.0' } }], triggers: [{ type: 'OnLoad', actionId: '__restdata__' }], children: [] },
  state, data: {},
})

test('rest action (direct): merges resultPath, toasts successMessage, navigates to successRoute', async () => {
  reset()
  const f = stubFetch({ result: { id: 9, note: 'saved' } })
  const ctx = actionCtx({ source: { ref: 'saveOrder' }, resultPath: 'result', successMessage: 'Order ${state.id} saved', successRoute: '/orders/${state.id}' }, { id: 9, note: 'n' })
  const inc = await restAnswerOf(ctx, 'save', ctx.state, { fetchImpl: f, route: '/orders' })
  assert.equal(f.calls.length, 1)
  assert.deepEqual(inc.fragments[0].state, { id: 9, note: 'saved' })
  assert.deepEqual(inc.messages, [{ variant: 'success', text: 'Order 9 saved' }])
  assert.equal(inc.commands[0].type, 'NavigateTo')
  assert.equal(inc.commands[0].data, '/orders/9')
  const reg = reduceContexts({ contexts: { [HOST_ID]: ctx }, stack: [] }, inc)
  assert.equal(reg.contexts[HOST_ID].state.note, 'saved')
  assert.equal(reg.effects.navigate.route, '/orders/9')
  assert.equal(reg.effects.toasts[0].text, 'Order 9 saved')
})

test('rest action: back to the route on screen re-runs the search; a failure toasts and does nothing else', async () => {
  reset()
  const ctx = actionCtx({ source: { ref: 'saveOrder' }, successRoute: '/orders' }, { id: 1 })
  const same = await restAnswerOf(ctx, 'save', ctx.state, { fetchImpl: stubFetch(null, 204), route: '/orders' })
  assert.deepEqual(same.commands.map((c) => c.type), ['RunAction'])
  const failed = await restAnswerOf(ctx, 'save', ctx.state, { fetchImpl: stubFetch({}, 500), route: '/x' })
  assert.deepEqual(failed.commands, [])
  assert.equal(failed.messages[0].variant, 'error')
  assert.match(failed.messages[0].text, /500/)
})

// A record page (a templated Form) with a listing NESTED in its content: the loan's documents
const docsListing = { type: 'ClientSide', id: 'docs', children: [], metadata: { type: 'Crud', rowsSource: { url: 'https://api.example.com/loans/${state.id}/documents', itemsPath: 'content' },
  rowsSelectionEnabled: true, toolbar: [{ type: 'Button', label: 'Delete selected', actionId: 'delete-documents' }],
  columns: [col('id'), col('name', { identifier: true })] } }
const recordPageCtx = (restAction, state = { id: 43 }) => ({
  id: HOST_ID,
  tree: { type: 'ServerSide', id: 'page', actions: [{ id: 'upload', restAction }, { id: 'delete-documents', restAction }], children: [
    { type: 'ClientSide', id: 'form', metadata: { type: 'Form', template: { type: 'AdvancedCreateEditPage' } }, children: [docsListing] }] },
  state, data: {},
})

test('rest action back on a record page re-reads its NESTED listing, not the page `search` (refused: 403)', async () => {
  reset()
  const ctx = recordPageCtx({ source: { url: 'https://api.example.com/loans/43/documents', method: 'POST' }, successRoute: 'loans/${state.id}' })
  const inc = await restAnswerOf(ctx, 'upload', ctx.state, { fetchImpl: stubFetch(null, 204), route: '/loans/43' })
  assert.deepEqual(inc.commands.map((c) => c.data.actionId), [NESTED_LISTING_ACTION + nestedListingKeyOf(docsListing)])
  assert.deepEqual(refreshActionsOf(ctx), [NESTED_LISTING_ACTION + nestedListingKeyOf(docsListing)])
  // a page with its own listing (or none at all) keeps re-running `search`, as before
  assert.deepEqual(refreshActionsOf(actionCtx({})), ['search'])
})

test('a refused REST call shows what the service said, direct or proxied; the generic text otherwise', async () => {
  reset()
  const direct = actionCtx({ source: { url: 'https://api.example.com/astronauts/1', method: 'PUT' } }, { id: 1 })
  const said = await restAnswerOf(direct, 'save', direct.state, { fetchImpl: stubFetch({ status: 400, error: 'Bad Request', message: 'Image larger than 2 MB' }, 400), route: '/x' })
  assert.deepEqual(said.messages, [{ variant: 'error', text: 'Image larger than 2 MB' }])
  const silent = await restAnswerOf(direct, 'save', direct.state, { fetchImpl: stubFetch(null, 500), route: '/x' })
  assert.deepEqual(silent.messages, [{ variant: 'error', text: 'Request failed (HTTP 500)' }])
  const proxied = actionCtx({ source: { url: 'https://api.example.com/astronauts/1', method: 'PUT', proxy: true } }, { id: 1 })
  const server = async () => ({ appData: { _restfetchError: { status: 400, message: 'Request failed (HTTP 400)', detail: 'Image larger than 2 MB' } } })
  const viaServer = await restAnswerOf(proxied, 'save', proxied.state, { server, route: '/x' })
  assert.deepEqual(viaServer.messages, [{ variant: 'error', text: 'Image larger than 2 MB' }])
  // the same extraction rule as the server and libs/mateu (their tests carry these cases)
  assert.equal(serviceMessageOf('{"title":"Invalid","detail":"Name is required"}'), 'Name is required')
  assert.equal(serviceMessageOf('{"error":{"message":"quota exceeded"}}'), 'quota exceeded')
  assert.equal(serviceMessageOf('Astronaut still on a crew'), 'Astronaut still on a crew')
  for (const nothing of [null, '  ', '<html>502</html>', '[1]', 'x'.repeat(301), '{"status":500}', '{bad']) assert.equal(serviceMessageOf(nothing), undefined)
  assert.equal(serviceMessageOf('{"message":"two\\u0007\\n  lines"}'), 'two lines')
})

test('a validation answer naming fields marks them (data.errors, as a refused save) — direct or proxied', async () => {
  reset()
  const direct = actionCtx({ source: { url: 'https://api.example.com/astronauts/1', method: 'PUT' } }, { id: 1 })
  const marked = await restAnswerOf(direct, 'save', direct.state,
    { fetchImpl: stubFetch({ title: 'Invalid', errors: { Id: ['must be positive'] } }, 400), route: '/x' })
  assert.deepEqual(marked.fragments, [{ targetComponentId: marked.fragments[0].targetComponentId, data: { errors: { id: ['must be positive'] } } }])
  assert.deepEqual(marked.messages, [{ variant: 'error', text: 'There are validation errors' }])
  const proxied = actionCtx({ source: { url: 'https://api.example.com/astronauts/1', method: 'PUT', proxy: true } }, { id: 1 })
  const server = async () => ({ appData: { _restfetchError: { status: 422, detail: 'Invalid', fieldErrors: { id: 'taken', zip: 'bad zip' } } } })
  const viaServer = await restAnswerOf(proxied, 'save', proxied.state, { server, route: '/x' })
  assert.deepEqual(viaServer.fragments[0].data, { errors: { id: ['taken'] } })
  assert.deepEqual(viaServer.messages, [{ variant: 'error', text: 'There are validation errors\nzip: bad zip' }])
  // and the chain's own reader finds them, as for a save the Mateu server refused
  assert.deepEqual(refusedFieldsOf(viaServer, { contexts: {}, stack: [] }).messages, { id: 'taken' })
})

test('a nested listing with row selection: its toolbar is drawn, its table selects, a toolbar action carries the marked rows', () => {
  const key = nestedListingKeyOf(docsListing)
  const host = { ...recordPageCtx({}), data: { [key]: { page: { content: [{ id: 7, name: 'a.pdf', _rowNumber: '7' }, { id: 8, name: 'b.pdf', _rowNumber: '8' }] } } } }
  const atom = nestedListingAtomOf(docsListing, host)
  assert.deepEqual(atom.toolbar.map((b) => [b.label, b.actionId]), [['Delete selected', 'delete-documents']])
  assert.equal(atom.hasToolbar, true)
  assert.deepEqual(atom.selectionMode, { row: 'multiple' })
  // none marked: nothing carried; one marked: that row, as it arrived
  assert.deepEqual(withNestedSelection({ id: 43 }, host, 'delete-documents').crud_selected_items, [])
  setNestedSelection(key, { values: () => new Set(['8']) })
  assert.deepEqual(withNestedSelection({ id: 43 }, host, 'delete-documents').crud_selected_items.map((r) => r.id), [8])
  // an action that is not on that listing's toolbar is left alone
  assert.equal(withNestedSelection({ id: 43 }, host, 'save').crud_selected_items, undefined)
  // a listing with no selection keeps a plain table
  const plain = { ...docsListing, metadata: { ...docsListing.metadata, rowsSelectionEnabled: false, toolbar: [] } }
  assert.deepEqual(nestedListingAtomOf(plain, host).selectionMode, { row: 'none' })
  clearNestedSelection(key)
  assert.deepEqual(withNestedSelection({ id: 43 }, host, 'delete-documents').crud_selected_items, [])
})

test('two nested listings with the same toolbar id: each sends ITS selection, and they never share rows', () => {
  const photos = { ...docsListing, id: 'photos' }
  const host = { id: HOST_ID, state: { id: 43 }, data: {},
    tree: { type: 'ServerSide', id: 'page', children: [{ type: 'ClientSide', id: 'form', metadata: { type: 'Form', template: { type: 'AdvancedCreateEditPage' } }, children: [docsListing, photos] }] } }
  const docsKey = nestedListingKeyOf(docsListing)
  const photosKey = nestedListingKeyOf(photos)
  assert.notEqual(docsKey, photosKey, 'identical listings get their own keys (by component id)')
  // a generated id is left out of the key (it may change between loads)
  assert.equal(nestedListingKeyOf({ ...docsListing, id: '0f8fad5b-d9cb-469f-a165-70867728950e' }), nestedListingKeyOf({ ...docsListing, id: '' }))
  host.data[docsKey] = { page: { content: [{ id: 1, _rowNumber: '1' }] } }
  host.data[photosKey] = { page: { content: [{ id: 2, _rowNumber: '2' }] } }
  setNestedSelection(docsKey, { values: () => new Set(['1']) })
  setNestedSelection(photosKey, { values: () => new Set(['2']) })
  const photosButton = nestedListingAtomOf(photos, host).toolbar[0]
  assert.equal(photosButton.parameters[NESTED_LISTING_PARAM], photosKey)
  // the second listing's button sends the second listing's rows; without a name, the first one's (as before)
  assert.deepEqual(withNestedSelection({}, host, 'delete-documents', photosKey).crud_selected_items.map((r) => r.id), [2])
  assert.deepEqual(withNestedSelection({}, host, 'delete-documents').crud_selected_items.map((r) => r.id), [1])
  // the name never travels: outboundActionOf strips it
  const plan = outboundActionOf({ contexts: { [HOST_ID]: host } }, 'delete-documents', { parameters: photosButton.parameters })
  assert.deepEqual(plan.componentState.crud_selected_items.map((r) => r.id), [2])
  assert.equal(NESTED_LISTING_PARAM in (plan.parameters || {}), false)
  clearNestedSelection(docsKey)
  clearNestedSelection(photosKey)
})

test('the nested listing template: a toolbar of block actions and a selectable table wired to nestedListingSelected', () => {
  const tpl = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'templates', 'atoms.html'), 'utf8')
  assert.match(tpl, /hasToolbar[\s\S]*?\$listeners\.\{\{blockAction\}\}/)
  assert.match(tpl, /selection-mode="\[\[ \$current\.data\.selectionMode \]\]"[\s\S]*?on-selected-changed="\[\[ \$listeners\.nestedListingSelected \]\]"/)
  const page = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page.json'), 'utf8'))
  assert.equal(page.eventListeners.nestedListingSelected.chains[0].chain, 'nestedListingSelected')
  const chain = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page-chains', 'nestedListingSelected.js'), 'utf8')
  assert.match(chain, /bridge\.setNestedSelection\(key, row, table\)/)
})

test('an uploadable image can be set from a URL: http(s) or a path, never a data:/script one', () => {
  assert.equal(imageUrlOf(' https://images.nasa.gov/a~medium.jpg '), 'https://images.nasa.gov/a~medium.jpg')
  assert.equal(imageUrlOf('/images/a.png'), '/images/a.png')
  for (const bad of ['', '  ', 'data:image/png;base64,AA', '//evil/x.png', 'javascript:alert(1)', 'java\tscript:x', 'file:///x', 3]) assert.equal(imageUrlOf(bad), undefined, String(bad))
})

test('rest action in sample mode: the write answers null, nothing is fetched, it still succeeds', async () => {
  reset(); setSampleMode(true)
  const f = stubFetch({})
  const ctx = actionCtx({ source: { ref: 'saveOrder' }, resultPath: 'result', successMessage: 'Saved' }, { id: 1 })
  const inc = await restAnswerOf(ctx, 'save', ctx.state, { fetchImpl: f })
  assert.equal(f.calls.length, 0)
  assert.deepEqual(inc.fragments, [])
  assert.equal(inc.messages[0].text, 'Saved')
})

test('the route\'s data: load (__restdata__) merges the record; proxied it goes as kind data', async () => {
  reset(); setSampleMode(true)
  const ctx = actionCtx({ source: { ref: 'saveOrder' } })
  const inc = await restAnswerOf(ctx, '__restdata__', {}, {})
  assert.equal(inc.fragments[0].state.id, 1)
  setSampleMode(false)
  const asked = []
  const proxied = { ...ctx, tree: { ...ctx.tree, actions: [{ id: '__restdata__', restAction: { source: { ref: 'secret' }, resultPath: '' } }] } }
  const out = await restAnswerOf(proxied, '__restdata__', {}, { server: async (p, idem) => { asked.push([p, idem]); return { appData: { _restfetch: { name: 'Luke' } } } } })
  assert.deepEqual(asked, [[{ _sourceKind: 'data', _sourceId: '__restdata__' }, true]])
  assert.deepEqual(out.fragments[0].state, { name: 'Luke' })
  const err = await restAnswerOf(proxied, '__restdata__', {}, { server: async () => ({ appData: { _restfetchError: { status: 401 } } }) })
  assert.match(err.messages[0].text, /401/)
})

test('bulk: once per selected row in the browser; ONE proxied call with _forEachSelectedRow', async () => {
  reset()
  const f = stubFetch(null, 204)
  const ctx = actionCtx({ source: { url: '/api/orders/${row.id}', method: 'DELETE' }, forEachSelectedRow: true, successMessage: 'Deleted' })
  const inc = await restAnswerOf(ctx, 'save', { crud_selected_items: [{ id: 1 }, { id: 2 }] }, { fetchImpl: f })
  assert.deepEqual(f.calls.map((c) => c.url), ['/api/orders/1', '/api/orders/2'])
  assert.equal(inc.messages[0].text, 'Deleted')
  const asked = []
  const proxied = actionCtx({ source: { ref: 'secret' }, forEachSelectedRow: true })
  await restAnswerOf(proxied, 'save', { crud_selected_items: [{ id: 1 }] }, { server: async (p) => { asked.push(p); return { appData: { _restfetch: {} } } } })
  assert.deepEqual(asked, [{ _sourceKind: 'action', _sourceId: 'save', _forEachSelectedRow: true }])
  const none = await restAnswerOf(ctx, 'save', {}, { fetchImpl: f })
  assert.equal(none.messages[0].variant, 'warning')
})

// ── the editor canvas ──
test('editor canvas: the render message brings the catalogue and the types; fieldType refs resolve', () => {
  setSampleMode(false); setRestSourceCatalogue([]); setFieldTypeCatalogue([])
  const fragment = adoptRenderMessage({
    fragment: { component: { type: 'ClientSide', metadata: { type: 'GridColumn', id: 'status', fieldType: 'OrderStatus' } } },
    sources: catalogue(),
    types: [{ id: 'OrderStatus', label: 'Status', dataType: 'status', tones: { OPEN: 'warning' }, options: [{ value: 'OPEN' }] }],
  })
  assert.equal(resolveRestSource({ ref: 'orders' }).itemsPath, 'data')
  const md = fragment.component.metadata
  assert.equal(md.fieldType, undefined)
  assert.equal(md.label, 'Status')
  assert.equal(md.dataType, 'status')
  assert.deepEqual(md.tones, { OPEN: 'warning' })
  assert.equal(md.options, undefined, 'a GridColumn does not take options')
  // the field's own attribute wins; an unknown type renders as declared
  assert.equal(resolveFieldTypes({ type: 'FormField', fieldType: 'OrderStatus', label: 'Mine' }).label, 'Mine')
  assert.deepEqual(resolveFieldTypes({ type: 'FormField', fieldType: 'Nope', id: 'x' }), { type: 'FormField', id: 'x' })
})

test('editor canvas: a page with behaviour (ServerSide) is the page itself, so its OnLoad fires', () => {
  const own = { type: 'ServerSide', id: 'page_x', actions: [{ id: '__restdata__', restAction: { source: { ref: 'orders' } } }], triggers: [{ type: 'OnLoad', actionId: '__restdata__' }], children: [] }
  const inc = previewLoadIncrement({ component: own })
  const reg = reduceContexts({ contexts: {}, stack: [] }, inc)
  assert.deepEqual(onLoadTriggers(reg.contexts[HOST_ID]), ['__restdata__'])
  assert.equal(reg.contexts[HOST_ID].tree.actions[0].id, '__restdata__')
})

// ── status tones ──
test('status cells: a plain word gets the declared tone, else the word heuristics; the row goes back as it came', () => {
  const columns = [{ metadata: { id: 'status', dataType: 'status', tones: { OPEN: 'warning', SHIPPED: 'success' } } }]
  const [a, b, c, d] = statusBadgeRows([{ status: 'OPEN', _rowNumber: 'a' }, { status: 'SHIPPED', _rowNumber: 'b' }, { status: 'FAILED', _rowNumber: 'c' }, { status: 'weird', _rowNumber: 'd' }], columns)
  assert.match(a.status.badgeClass, /warning/)
  assert.match(b.status.badgeClass, /success/)
  assert.match(c.status.badgeClass, /danger/)
  assert.match(d.status.badgeClass, /neutral/)
  assert.equal(a.status.message, 'Open') // a bare constant reads as words (the enum-label rule)
  assert.deepEqual(selectedRowsOf([a], { all: false, keys: ['a'], except: [] }), [{ status: 'OPEN', _rowNumber: 'a' }])
  // a server's {type, message} keeps its own type
  assert.match(statusBadgeRows([{ status: { type: 'DANGER', message: 'x' } }], columns)[0].status.badgeClass, /danger/)
})

test('helpers: options mapping and a page with no total', () => {
  reset()
  assert.deepEqual(mapItemsToOptions([{ v: 1 }], '', 'v', 'missing'), [{ value: 1, label: '1' }])
  assert.equal(restPageOf({ data: [] }, { url: '/x', itemsPath: 'data' }, []).total, null)
  // a tree's group node keeps its `viewable: false` (the row contract) though it is no column
  const groups = restPageOf({ content: [{ id: 'eu', name: 'Europe', viewable: false, children: [{ id: 'm', name: 'Madrid' }] }] },
    { url: '/x', itemsPath: 'content' }, ['id', 'name'], 'children').rows
  assert.deepEqual(groups, [{ id: 'eu', name: 'Europe', viewable: false, children: [{ id: 'm', name: 'Madrid' }] }])
  assert.equal(interpolateRest('Hi ${state.who.name}', { state: { who: { name: 'Ann' } } }), 'Hi Ann')
})


test('YAML Form: a recordSwitcher.optionsSource loads into data._switcher (direct), the header reads it', async () => {
  reset()
  const f = stubFetch({ items: [{ code: 'ES', name: 'Spain' }, { code: 'FR', name: 'France' }] })
  const tree = { type: 'ServerSide', id: 'y', actions: [], triggers: [], children: [{ type: 'ClientSide', id: 'form', metadata: {
    type: 'Form', title: 'Country', switcher: { options: [], value: 'ES', type: 'object', label: 'Country', actionId: '_switchRecord',
      optionsSource: { url: '/api/countries', itemsPath: 'items', valuePath: 'code', labelPath: 'name' } } }, children: [] }] }
  let reg = { contexts: { [HOST_ID]: { id: HOST_ID, tree, state: {}, data: {} } }, stack: [], shell: null }
  reg = await loadRestOptions(reg, HOST_ID, { fetchImpl: f })
  assert.equal(f.calls[0].url, '/api/countries')
  const sw = pageSwitcherOf(reg.contexts[HOST_ID])
  assert.deepEqual(sw.objectOptions.map((o) => [o.value, o.label]), [['ES', 'Spain'], ['FR', 'France']])
  // loaded once: same url, no second fetch
  await loadRestOptions(reg, HOST_ID, { fetchImpl: f })
  assert.equal(f.calls.length, 1)
})

test('YAML shell: app-context selectors with a DIRECT optionsSource get their options; proxied/declared stay', async () => {
  reset()
  const f = stubFetch({ items: [{ code: 'ES', name: 'Spain' }] })
  const out = await loadContextSelectorOptions([
    { fieldName: 'country', label: 'Country', options: [], optionsSource: { ref: 'countries' } },
    { fieldName: 'hotel', label: 'Hotel', options: [{ value: 'h1', label: 'H1' }], optionsSource: { url: '/never' } },
    { fieldName: 'secret', label: 'S', options: [], optionsSource: { ref: 'secret' } },
    { fieldName: 'plain', label: 'P', options: [] },
  ], { fetchImpl: f })
  assert.deepEqual(out[0].options, [{ value: 'ES', label: 'Spain' }])
  assert.deepEqual(out[1].options, [{ value: 'h1', label: 'H1' }])
  assert.deepEqual(out[2].options, []) // proxied: not wired on this renderer
  assert.deepEqual(out[3].options, [])
  assert.deepEqual(f.calls.map((c) => c.url), ['/api/countries'])
  // a failing source leaves the selector as it was
  const failed = await loadContextSelectorOptions([{ fieldName: 'c', options: [], optionsSource: { url: '/x' } }], { fetchImpl: stubFetch({}, 500) })
  assert.deepEqual(failed[0].options, [])
})

test('YAML shell: a PROXIED selector source goes through _appsource (role + field), answer in appData._restfetch', async () => {
  reset()
  setRestSourceCatalogue([{ name: 'hotels', source: { url: 'https://pms.example.com/hotels', proxy: true, itemsPath: 'items', valuePath: 'id', labelPath: 'name' } }])
  const asked = []
  const f = stubFetch({})
  const out = await loadContextSelectorOptions([
    { fieldName: 'hotel', label: 'Hotel', options: [], optionsSource: { ref: 'hotels' } },
    { fieldName: 'broken', label: 'B', options: [], optionsSource: { ref: 'hotels' } },
  ], {
    fetchImpl: f,
    server: async (parameters) => {
      asked.push(parameters)
      return parameters._field === 'broken'
        ? { appData: { _restfetchError: { status: 502 } } }
        : { appData: { _restfetch: { items: [{ id: 'h1', name: 'Palace' }] } } }
    },
  })
  assert.deepEqual(asked, [{ _appSource: 'contextOptions', _field: 'hotel' }, { _appSource: 'contextOptions', _field: 'broken' }])
  assert.deepEqual(out[0].options, [{ value: 'h1', label: 'Palace' }])
  assert.deepEqual(out[1].options, []) // a failed proxy leaves the picker as it was
  assert.equal(f.calls.length, 0) // never fetched from the browser
})

// ── the shell's inbox and palette search from REST sources (type: AppShell) ──────────────────

const INBOX = { items: [
  { id: 'n1', title: 'Overbooking', message: 'Room 101', link: 'bookings/1', read: false, at: '09:00' },
  { id: 'n2', title: 'Payment', message: 'Folio closed', link: null, read: true },
  { title: 'No id' },
] }
const inboxSource = { url: '/api/inbox', itemsPath: 'items' }
const inboxCatalogue = [{ name: 'inbox', source: { url: '/api/inbox', itemsPath: 'items' },
  fields: { text: 'message', route: 'link', when: 'at' } }]

test('shell sources: adoptShellSources takes the App\'s three sources; without them, the actions as before', async () => {
  reset()
  assert.deepEqual(adoptShellSources({ notificationsSource: inboxSource, globalSearchSource: { url: '/s' } }),
    { notifications: inboxSource, notificationsRead: null, globalSearch: { url: '/s' } })
  assert.deepEqual(adoptShellSources(null), { notifications: null, notificationsRead: null, globalSearch: null })
  // no source: fetchGlobalSearch posts `_globalsearch` (the Java GlobalSearchSupplier pipeline)
  const posted = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    posted.push(JSON.parse(init.body))
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ fragments: [{ data: { _globalsearch: [{ label: 'Ada', route: 'customers/1' }, { label: 'x' }] } }] }), text: async () => '' }
  }
  try {
    const hits = await fetchGlobalSearch('/b', 'app.Home', {}, 'ad')
    assert.equal(posted[0].actionId, '_globalsearch')
    assert.deepEqual(posted[0].parameters, { searchText: 'ad' })
    assert.deepEqual(hits.map((h) => h.route), ['customers/1'])
  } finally { globalThis.fetch = realFetch }
})

test('shell sources: sourcedNotificationsOf reads each field through the entry\'s field map; missing unread = unread', () => {
  setRestSourceCatalogue(inboxCatalogue)
  const list = sourcedNotificationsOf(INBOX, { ref: 'inbox' })
  assert.deepEqual(list[0], { id: 'n1', title: 'Overbooking', text: 'Room 101', route: 'bookings/1', unread: true, when: '09:00' })
  assert.equal(list[1].route, '')
  assert.equal(list[2].unread, true)
  // the same source inline (no field map): the fields are read by their own names
  assert.deepEqual(sourcedNotificationsOf([{ id: 1, title: 'T', unread: 'false' }], { url: '/x' })[0],
    { id: '1', title: 'T', text: '', route: '', unread: false, when: '' })
  reset()
})

test('shell sources: a DIRECT inbox is listed by the browser and read locally, then through markRead', async () => {
  reset()
  adoptShellSources({ notificationsSource: inboxSource,
    notificationsReadSource: { url: '/api/inbox/read?ids=${state.ids}&first=${state.id}&all=${state.all}', method: 'POST' } })
  const f = stubFetch({ items: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B', unread: false }, { id: 'c', title: 'C' }] })
  const model = await fetchNotifications('/b', 'app.Home', {}, undefined, { fetchImpl: f })
  assert.deepEqual([model.unread, model.badge, model.hasUnread], [2, '2', true])
  assert.deepEqual(model.items.map((n) => n.id), ['a', 'b', 'c'])
  // open one: read at once, the markRead call carries its id, the list is re-asked
  const one = await fetchNotifications('/b', 'app.Home', {}, ['a'], { fetchImpl: f })
  assert.equal(one.unread, 1)
  assert.equal(f.calls[1].url, '/api/inbox/read?ids=a&first=a&all=false')
  assert.equal(f.calls[1].init.method, 'POST')
  // the re-listing (a source that does not persist reads) keeps what the user just read
  assert.equal(f.calls[2].url, '/api/inbox')
  // mark all: every unread id comma-joined, all=true
  const all = await fetchNotifications('/b', 'app.Home', {}, 'all', { fetchImpl: f })
  assert.equal(f.calls[3].url, '/api/inbox/read?ids=c&first=c&all=true')
  assert.equal(all.unread, 0)
  adoptShellSources(null)
})

test('shell sources: an inbox WITHOUT markRead is read on screen only; a failing source keeps the last list', async () => {
  reset()
  adoptShellSources({ notificationsSource: inboxSource })
  const f = stubFetch({ items: [{ id: 'a', title: 'A' }] })
  assert.equal((await fetchNotifications('/b', 'x', {}, undefined, { fetchImpl: f })).unread, 1)
  assert.equal((await fetchNotifications('/b', 'x', {}, ['a'], { fetchImpl: f })).unread, 0)
  assert.equal(f.calls.length, 1)
  const failed = await fetchNotifications('/b', 'x', {}, undefined, { fetchImpl: stubFetch({}, 503) })
  assert.deepEqual(failed.items.map((n) => [n.id, n.unread]), [['a', false]])
  adoptShellSources(null)
})

test('shell sources: a PROXIED source goes through _appsource naming the ROLE, never a url', async () => {
  reset()
  setRestSourceCatalogue([{ name: 'search', source: { url: 'https://crm.example.com/q?text=${state.searchText}', proxy: true, itemsPath: 'hits' } }])
  adoptShellSources({ globalSearchSource: { ref: 'search' }, notificationsSource: { url: 'https://x/inbox', proxy: true } })
  const asked = []
  const callImpl = async (base, body) => {
    asked.push({ base, body })
    if (body.parameters._appSource === 'globalSearch') {
      return { appData: { _restfetch: { hits: [{ label: 'Ada', description: 'VIP', route: 'customers/1', category: 'Customers' }, { label: 'lost' }] } } }
    }
    return { appData: { _restfetchError: { status: 502, message: 'Request failed (502)' } } }
  }
  const f = stubFetch({})
  const hits = await fetchGlobalSearch('/b', 'app.Shell', { hotel: 'H1' }, ' ad ', { callImpl, fetchImpl: f })
  assert.deepEqual(hits, [{ label: 'Ada', description: 'VIP', route: 'customers/1', category: 'Customers' }])
  assert.equal(asked[0].body.actionId, '_appsource')
  assert.deepEqual(asked[0].body.parameters, { searchText: 'ad', _appSource: 'globalSearch' })
  assert.deepEqual(asked[0].body.appState, { hotel: 'H1' })
  assert.equal(/crm\.example\.com/.test(JSON.stringify(asked[0].body)), false, 'the browser never sends the source URL')
  assert.equal(f.calls.length, 0)
  // the palette rows group the hits by category, after the destinations
  assert.deepEqual(paletteRowsOfHits(hits).map((r) => [r.label, r.route, r.kind]), [['Ada — VIP', '/customers/1', 'Customers']])
  // a proxied source that fails: the bell still answers (empty inbox), it does not throw
  const model = await fetchNotifications('/b', 'app.Shell', {}, undefined, { callImpl, fetchImpl: f })
  assert.equal(asked[1].body.parameters._appSource, 'notifications')
  assert.equal(model.enabled, true)
  adoptShellSources(null)
  // and nothing to search for asks nothing
  assert.deepEqual(await fetchGlobalSearch('/b', 'app.Shell', {}, '  ', { callImpl }), [])
  assert.equal(asked.length, 2)
})

test('shell sources: the reducer keeps the App\'s sources on the shell', () => {
  const reg = reduceContexts({ contexts: {}, stack: [], shell: null }, { fragments: [{ action: 'Replace', component: {
    type: 'ClientSide', id: 'app', metadata: { type: 'App', title: 'S', menu: [], notificationsEnabled: true,
      notificationsSource: inboxSource, notificationsReadSource: { url: '/r' }, globalSearchSource: { url: '/s' } }, children: [] } }] })
  assert.deepEqual([reg.shell.notificationsSource, reg.shell.notificationsReadSource, reg.shell.globalSearchSource],
    [inboxSource, { url: '/r' }, { url: '/s' }])
})

// ── the filters of a listing over an unpaged source, applied in the browser ──
test('in memory: each filter kind filters as the server would — ranges, multi-select, yes/no, picks, text', () => {
  const rows = [
    { id: 1, gender: 'male', nights: 2, arrival: '2026-10-01', vip: true, tag: 'A' },
    { id: 2, gender: 'female', nights: 5, arrival: '2026-10-15', vip: 'false', tag: 'B' },
    { id: 3, gender: 'female', nights: '', arrival: '', vip: 'TRUE', tag: 'C' },
  ]
  const ids = ['id', 'gender']
  const run = (filters, state) => filterRestRows(rows, ids, filters, state).map((r) => r.id)
  // a pick is exact: "male" does not also match "female"
  assert.deepEqual(run([{ fieldId: 'gender', options: [{ value: 'male' }, { value: 'female' }] }], { gender: 'male' }), [1])
  // free text (no options) is a case-insensitive containment
  assert.deepEqual(run([{ fieldId: 'gender' }], { gender: 'MALE' }), [1, 2, 3])
  // a number range: either bound alone, a blank cell never matches an applied range
  const nights = [{ fieldId: 'nights', stereotype: 'numberRange' }]
  assert.deepEqual(run(nights, { nights_from: 3 }), [2])
  assert.deepEqual(run(nights, { nights_to: '4' }), [1])
  assert.deepEqual(run(nights, { nights_from: '', nights_to: null }), [1, 2, 3], 'no bound, no filter')
  // a date range compares ISO dates
  assert.deepEqual(run([{ fieldId: 'arrival', stereotype: 'dateRange' }], { arrival_from: '2026-10-10' }), [2])
  assert.deepEqual(run([{ fieldId: 'arrival', stereotype: 'dateRange' }], { arrival_to: '2026-10-10' }), [1])
  // multi-select: a list, or the comma-joined string a URL restores
  assert.deepEqual(run([{ fieldId: 'tag', stereotype: 'multiSelect' }], { tag: ['A', 'C'] }), [1, 3])
  assert.deepEqual(run([{ fieldId: 'tag', stereotype: 'multiSelect' }], { tag: 'B, C' }), [2, 3])
  assert.deepEqual(run([{ fieldId: 'tag', stereotype: 'multiSelect' }], { tag: [] }), [1, 2, 3])
  // yes/no: booleans or their strings, whatever the declared spelling (bool/boolean/checkbox/toggle)
  for (const f of [{ dataType: 'bool' }, { dataType: 'boolean' }, { stereotype: 'toggle' }, { stereotype: 'checkbox' }]) {
    assert.deepEqual(run([{ fieldId: 'vip', ...f }], { vip: 'true' }), [1, 3], JSON.stringify(f))
    assert.deepEqual(run([{ fieldId: 'vip', ...f }], { vip: false }), [2], JSON.stringify(f))
  }
  // the search text goes over the listing's columns only, and a filter without a field id is ignored
  assert.deepEqual(run([{ label: 'no id' }], { searchText: ' FEM ' }), [2, 3])
  assert.equal(filterRestRows(rows, ids, null, {}), rows, 'nothing applied: the same rows')
})

test('in memory: sort by several keys, numbers numerically, text case-insensitively, blanks after values', () => {
  const rows = [{ n: 'b10', k: 1 }, { n: 'B2', k: 2 }, { n: '', k: 1 }, { n: 'a', k: 2 }, { n: null, k: 1 }]
  assert.deepEqual(sortRestRows(rows, [{ fieldId: 'n' }]).map((r) => r.n), ['a', 'B2', 'b10', '', null])
  assert.deepEqual(sortRestRows(rows, [{ field: 'k', direction: 'desc' }, { field: 'n' }]).map((r) => r.n), ['a', 'B2', 'b10', '', null])
  assert.equal(sortRestRows(rows, [{ direction: 'desc' }]), rows, 'a key without a field sorts nothing')
  assert.equal(sortRestRows(rows, null), rows)
})

test('a repeated identifier keeps its rows apart: oj-table draws one row per key', () => {
  const md = { pageSize: 10, columns: [col('day', { identifier: true }), col('museum')] }
  const page = restListingPage(md, [{ day: 'Jan 1', museum: 'Met' }, { day: 'Jan 1', museum: 'SMK' }, { day: 'Jan 2', museum: 'Met' }, { day: 'Jan 1', museum: 'CMA' }], null, {}, false)
  assert.deepEqual(page.content.map((r) => r._rowNumber), ['Jan 1', 'Jan 1#1', 'Jan 2', 'Jan 1#2'])
  assert.deepEqual(page.content.map((r) => r.museum), ['Met', 'SMK', 'Met', 'CMA'])
})

test('in memory: a page with no identifier column numbers its rows; no page size shows them all', () => {
  const md = { columns: [col('name')], filters: [] }
  const page = restListingPage(md, [{ name: 'x' }, { name: 'y' }], null, {}, false)
  assert.deepEqual(page.content.map((r) => r._rowNumber), ['_row:0', '_row:1'])
  assert.equal(page.pageSize, 2)
  assert.equal(restListingPage(md, [{ name: 'x' }, { name: 'y' }, { name: 'z' }], null, { size: 2, page: 1 }, false).content.length, 1, 'the state size when the listing declares none')
  assert.equal(restListingPage(md, [], null, {}, false).pageSize, 1)
})

test('a ref fills only what the surface leaves blank — headers, body, paths — and proxy is either side\'s', () => {
  setRestSourceCatalogue([{ name: 'h', source: { url: '/api/h', method: 'POST', body: '{"a":1}', headers: { 'X-A': '1' }, itemsPath: 'items', valuePath: 'id', labelPath: 'name' } },
    { name: 'nosource' }, { bad: true }])
  const r = resolveRestSource({ ref: 'h', headers: {}, labelPath: 'title', proxy: true })
  assert.deepEqual([r.url, r.method, r.body, r.headers, r.itemsPath, r.valuePath, r.labelPath, r.proxy], ['/api/h', 'POST', '{"a":1}', { 'X-A': '1' }, 'items', 'id', 'title', true])
  assert.deepEqual(resolveRestSource({ ref: 'h', headers: { 'X-B': '2' } }).headers, { 'X-B': '2' })
  // an entry with no source (or no such entry) leaves the descriptor as declared
  assert.deepEqual(resolveRestSource({ ref: 'nosource', url: '/own' }), { ref: 'nosource', url: '/own' })
  assert.deepEqual(resolveRestSource({ ref: 'ghost' }), { ref: 'ghost' })
  reset()
})

test('direct leg: a body is escaped as JSON only when the request declares JSON; control characters too', () => {
  assert.equal(jsonEscape('a\\b\r\t\b\f\u0001"'), 'a\\\\b\\r\\t\\b\\f\\u0001\\"')
  assert.equal(declaresJson({ 'content-type': 'application/merge-patch+json' }), true)
  assert.equal(declaresJson({ 'Content-Type': 'text/plain' }), false)
  assert.equal(declaresJson(null), false)
  assert.equal(interpolateRest('${state.x}|${state.o}|${state.missing}|${data["k"]}', { state: { x: 1, o: { a: 1 } }, data: { k: 'v' } }), '1|{"a":1}||v')
  assert.equal(interpolateRest('plain', {}), 'plain')
})

test('direct leg: an empty body is null, a response without text() is read as JSON, an unknown ref says so', async () => {
  assert.equal(await fetchRestJson({ url: '/x' }, {}, async () => ({ ok: true, status: 200, text: async () => '  ' })), null)
  assert.deepEqual(await fetchRestJson({ url: '/x' }, {}, async () => ({ ok: true, status: 200, json: async () => ({ a: 1 }) })), { a: 1 })
  await assert.rejects(fetchRestJson({ ref: 'ghost' }, {}), /no url \(unknown source "ghost"\)/)
  const f = stubFetch({ ok: 1 })
  await fetchRestJson({ url: '/x', method: 'post', body: 'n=${state.n}', headers: { 'X-Who': '${appState.user}' } }, { state: { n: 'a"b' }, appState: { user: 'ada' } }, f)
  assert.equal(f.calls[0].init.body, 'n=a"b', 'not JSON: not escaped')
  assert.deepEqual(f.calls[0].init.headers, { 'X-Who': 'ada' })
})

test('rows: a failing source leaves an empty page (no crash), a proxied failure too', async () => {
  reset()
  const ctx = listingCtx({ url: '/api/orders' })
  const node = ctx.tree.children[0]
  const inc = await restAnswer(ctx, 'search', {}, { fetchImpl: stubFetch({}, 503) })
  assert.deepEqual(inc.fragments[0].data.crud.page.content, [])
  const prox = listingCtx({ ref: 'secret' })
  const failed = await restAnswer(prox, 'search', {}, { server: async () => ({ appData: { _restfetchError: { status: 502 } } }) })
  assert.deepEqual(failed.fragments[0].data.crud.page.content, [])
  assert.equal(node.metadata.type, 'Crud')
})

// A listing whose load failed said nothing: an empty table, indistinguishable from no rows. The
// user is told, with what the service said when it said something (direct and proxied legs).
test('rows: a failing source is TOLD — the service\'s own message, else the status', async () => {
  reset()
  const ctx = listingCtx({ url: '/api/orders' })
  const said = await restAnswer(ctx, 'search', {}, { fetchImpl: stubFetch({ message: 'No such vault' }, 404) })
  assert.deepEqual(said.messages.map((m) => [m.variant, m.text]), [['error', 'No such vault']])
  const bare = await restAnswer(ctx, 'search', {}, { fetchImpl: stubFetch(null, 401) })
  assert.deepEqual(bare.messages.map((m) => m.text), ['Request failed (HTTP 401)'])
  const prox = listingCtx({ ref: 'secret' })
  const failed = await restAnswer(prox, 'search', {}, { server: async () => ({ appData: { _restfetchError: { status: 401, detail: 'Sign in first' } } }) })
  assert.deepEqual(failed.messages.map((m) => m.text), ['Sign in first'])
  const ok = await restAnswer(ctx, 'search', {}, { fetchImpl: stubFetch([]) })
  assert.deepEqual(ok.messages, [])
})

test('options: a proxied failure leaves no options, marked loaded (not retried until the url changes)', async () => {
  reset()
  const ctx = { id: HOST_ID, tree: { type: 'ServerSide', id: 'p', children: [
    { type: 'ClientSide', metadata: { type: 'FormField', fieldId: 'thing', dataType: 'string', optionsSource: { ref: 'secret' } } }] }, state: {}, data: {} }
  const reg = { contexts: { [HOST_ID]: ctx }, stack: [], shell: null }
  let calls = 0
  const next = await loadRestOptions(reg, HOST_ID, { server: async () => { calls++; return { appData: { _restfetchError: { status: 500 } } } } })
  assert.equal(calls, 1)
  assert.deepEqual(next.contexts[HOST_ID].data.thing.content, [])
  const again = await loadRestOptions(next, HOST_ID, { server: async () => { calls++; return {} } })
  assert.equal(calls, 1, 'loaded once: not asked again')
  assert.equal(again, next)
  assert.equal(await loadRestOptions(reg, 'nobody', {}), reg)
})

test('app context: a proxied selector without a server keeps no options; a failing one comes back as it was', async () => {
  reset()
  const proxied = { fieldName: 'hotel', optionsSource: { ref: 'secret' } }
  assert.deepEqual(await loadContextSelectorOptions([proxied]), [proxied])
  const direct = { fieldName: 'year', optionsSource: { url: '/api/years' } }
  const res = await loadContextSelectorOptions([direct, null], { fetchImpl: stubFetch({}, 500) })
  assert.deepEqual(res, [direct, null])
  const failedProxy = await loadContextSelectorOptions([proxied], { server: async () => ({ appData: { _restfetchError: {} } }) })
  assert.deepEqual(failedProxy, [proxied])
})

test('rest action: a failure says which HTTP status; a proxied one too; bulk without a selection asks for one', async () => {
  reset()
  const ctxWith = (restAction) => ({ id: HOST_ID, tree: { type: 'ServerSide', id: 'p', actions: [{ id: 'go', restAction }], children: [] }, state: {}, data: {} })
  const direct = await restAnswer(ctxWith({ source: { url: '/api/x', method: 'POST' } }), 'go', {}, { fetchImpl: stubFetch({}, 409) })
  assert.deepEqual(direct.messages, [{ variant: 'error', text: 'Request failed (HTTP 409)' }])
  const network = await restAnswer(ctxWith({ source: { url: '/api/x', method: 'POST' } }), 'go', {}, { fetchImpl: async () => { throw new TypeError('down') } })
  assert.deepEqual(network.messages, [{ variant: 'error', text: 'Request failed' }])
  const proxied = await restAnswer(ctxWith({ source: { ref: 'secret' } }), 'go', {}, { server: async () => ({ appData: { _restfetchError: { status: 401 } } }) })
  assert.deepEqual(proxied.messages, [{ variant: 'error', text: 'Request failed (HTTP 401)' }])
  const bulk = await restAnswer(ctxWith({ source: { url: '/api/x/${row.id}', method: 'DELETE' }, forEachSelectedRow: true }), 'go', { crud_selected_items: [] }, {})
  assert.deepEqual(bulk.messages, [{ variant: 'warning', text: 'Select rows first' }])
  const bulkFail = await restAnswer(ctxWith({ source: { url: '/api/x/${row.id}', method: 'DELETE' }, forEachSelectedRow: true }), 'go', { crud_selected_items: [{ id: 1 }] }, { fetchImpl: stubFetch({}, 500) })
  assert.deepEqual(bulkFail.messages, [{ variant: 'error', text: 'Request failed (HTTP 500)' }])
  assert.equal(restAnswer(null, 'go'), null)
  assert.equal(restAnswer(ctxWith(null), 'other', {}), null, 'an ordinary action is the server\'s')
})

test('a REST row keeps the fields a column reads beside its own (caption, leading picture, tooltip) and the rowRoute ones', () => {
  const md = { rowRoute: 'people/${row.id}', columns: [
    { metadata: { id: 'name', stereotype: 'primary', leadingPath: 'image', captionPath: 'homeworldName' } },
    { id: 'gender', tooltipPath: 'genderHelp' },
  ] }
  assert.deepEqual(restColumnIdsOf(md), ['name', 'gender', 'homeworldName', 'image', 'genderHelp', 'id'])
})

test('options mapping: primitives are their own value and label; a half mapping falls back to the other half', () => {
  assert.deepEqual(mapOptions(['a', 2], '', '', ''), [{ value: 'a', label: 'a' }, { value: 2, label: '2' }])
  assert.deepEqual(mapOptions({ items: [{ id: 1 }, { name: 'n' }] }, 'items', 'id', 'name'), [{ value: 1, label: '1' }, { value: 'n', label: 'n' }])
  assert.deepEqual(mapOptions({ nope: 1 }, 'items', 'id', 'name'), [])
})

test('a live kanban: its items load from its source into the host data, by the board key', async () => {
  reset()
  const { kanbanKeyOf, KANBAN_ACTION } = await import('./core/kanban.mjs')
  const md = { type: 'Kanban', columns: [{ id: 'backlog' }], rowsSource: { url: 'https://api.example.com/tasks', itemsPath: 'content' } }
  const key = kanbanKeyOf(md, 'board')
  const ctx = { id: HOST_ID, tree: { type: 'ServerSide', id: 'host', children: [{ type: 'ClientSide', id: 'board', metadata: md, children: [] }] }, state: {}, data: {} }
  const f = stubFetch({ content: [{ id: 1, status: 'backlog' }] })
  const inc = await restAnswerOf(ctx, KANBAN_ACTION + key, {}, { fetchImpl: f })
  assert.equal(f.calls[0].url, 'https://api.example.com/tasks')
  assert.deepEqual(inc.fragments[0].data[key].items, [{ id: 1, status: 'backlog' }])
  // a proxied source goes through __restfetch__ by the board's id
  const proxied = { ...ctx, tree: { ...ctx.tree, children: [{ ...ctx.tree.children[0], metadata: { ...md, rowsSource: { ...md.rowsSource, proxy: true } } }] } }
  const asked = []
  const pinc = await restAnswerOf(proxied, KANBAN_ACTION + kanbanKeyOf({ ...md, rowsSource: { ...md.rowsSource, proxy: true } }, 'board'), {},
    { server: async (params) => { asked.push(params); return { appData: { _restfetch: { content: [{ id: 2, status: 'backlog' }] } } } } })
  assert.deepEqual(asked, [{ _sourceKind: 'rows', _sourceId: 'board' }])
  assert.equal(Object.values(pinc.fragments[0].data)[0].items[0].id, 2)
})

test('a REST action reads its call parameters over the state — a kanban move PUTs the card it moved', async () => {
  reset()
  const ctx = { id: HOST_ID, state: { page: 1 }, data: {}, tree: { type: 'ServerSide', id: 'host', actions: [{ id: 'moveTask', restAction: {
    source: { url: 'https://api.example.com/tasks/${state._cardId}', method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: '{"title":"${state.title}","status":"${state._toColumnId}"}' } } }], children: [] } }
  const f = stubFetch({})
  await restAnswerOf(ctx, 'moveTask', ctx.state, { fetchImpl: f, parameters: { title: 'Varnish', _cardId: '9', _toColumnId: 'done' } })
  assert.equal(f.calls[0].url, 'https://api.example.com/tasks/9')
  assert.deepEqual(JSON.parse(f.calls[0].init.body), { title: 'Varnish', status: 'done' })
  // proxied: the parameters travel with the __restfetch__ (the server merges them the same way)
  const pctx = { ...ctx, tree: { ...ctx.tree, actions: [{ id: 'moveTask', restAction: { source: { ...ctx.tree.actions[0].restAction.source, proxy: true } } }] } }
  const asked = []
  await restAnswerOf(pctx, 'moveTask', ctx.state, { parameters: { _cardId: '9' }, server: async (p) => { asked.push(p); return { appData: { _restfetch: {} } } } })
  assert.deepEqual(asked, [{ _cardId: '9', _sourceKind: 'action', _sourceId: 'moveTask' }])
})

// ── GA review R-4 … R-8: the double-submit guard, the REST legs and the body's ceiling ─────────

/** A global fetch whose answers wait until released: `pending` lists the calls in flight. */
const heldFetch = (answer = () => ({ ok: true, status: 200, json: async () => ({ fragments: [] }), text: async () => '{}' })) => {
  const calls = []
  const pending = []
  const original = globalThis.fetch
  globalThis.fetch = (url, init) => {
    calls.push({ url: String(url), init })
    return new Promise((resolve) => pending.push(() => resolve(answer(url, init))))
  }
  return { calls, release: () => { while (pending.length) pending.shift()() }, restore: () => { globalThis.fetch = original } }
}
const tick = () => new Promise((r) => setTimeout(r, 0))

test('R-6: a double press of a direct REST write sends ONE request, shows the busy state, and the second answers a no-op', async () => {
  reset(); pendingActions.reset(); connectivity.reset()
  const hooks = []
  setTransportHooks({ onStart: () => hooks.push('start'), onSettle: () => hooks.push('settle') })
  const net = heldFetch()
  try {
    const ctx = actionCtx({ source: { ref: 'saveOrder' }, successMessage: 'Saved' }, { id: 1, note: 'n' })
    const first = runMateuAction('https://x', ctx, '/orders', 'save', ctx.state, {})
    const second = await runMateuAction('https://x', ctx, '/orders', 'save', ctx.state, {})
    assert.ok(isDuplicateAnswer(second), 'the second press is a duplicate')
    assert.deepEqual([second.fragments, second.commands, second.messages], [[], [], []])
    assert.doesNotThrow(() => reduceContexts({ contexts: { [HOST_ID]: ctx }, stack: [] }, second))
    await tick()
    assert.equal(net.calls.length, 1, 'one PUT, not two')
    assert.equal(net.calls[0].init.method, 'PUT')
    assert.equal(net.calls[0].init.headers.Authorization, undefined, 'no Mateu credentials to a REST source')
    net.release()
    const inc = await first
    assert.deepEqual(inc.messages, [{ variant: 'success', text: 'Saved' }])
    assert.deepEqual(hooks, ['start', 'settle'], 'a write shows the busy state')
    // the slot is free again: a later press goes out
    const third = runMateuAction('https://x', ctx, '/orders', 'save', ctx.state, {})
    await tick(); net.release(); await third
    assert.equal(net.calls.length, 2)
  } finally {
    net.restore(); setTransportHooks(null); pendingActions.reset()
  }
})

test('R-5: a duplicate (or missing) proxied answer is no success — no toast, no successRoute', async () => {
  reset()
  const pctx = actionCtx({ source: { ref: 'saveOrder', proxy: true }, successMessage: 'Saved', successRoute: '/orders/1' }, { id: 1 })
  for (const answer of [duplicateAnswer(), null]) {
    const inc = await restAnswerOf(pctx, 'save', pctx.state, { route: '/orders', server: async () => answer })
    assert.deepEqual([inc.messages, inc.commands], [[], []])
    assert.ok(isDuplicateAnswer(inc))
  }
  const ok = await restAnswerOf(pctx, 'save', pctx.state, { route: '/orders', server: async () => ({ appData: { _restfetch: {} } }) })
  assert.deepEqual(ok.messages, [{ variant: 'success', text: 'Saved' }])
})

test('R-4: the guard is per parameter set — two rows\' edits both go, the same one twice does not; a stream is guarded too', async () => {
  reset(); pendingActions.reset(); connectivity.reset()
  const net = heldFetch()
  try {
    const ctx = { id: HOST_ID, tree: { type: 'ServerSide', id: 'crud', serverSideType: 'x.Crud', children: [] }, state: {}, data: {} }
    const row = (n) => ({ parameters: { _editedRow: { _rowNumber: n, price: 1 } } })
    const a = runMateuAction('https://x', ctx, '/p', 'update-row', {}, row(0))
    const b = runMateuAction('https://x', ctx, '/p', 'update-row', {}, row(1))
    const again = await runMateuAction('https://x', ctx, '/p', 'update-row', {}, row(0))
    assert.ok(isDuplicateAnswer(again))
    await tick()
    assert.equal(net.calls.length, 2, 'row 0 and row 1, once each')
    net.release(); await Promise.all([a, b])

    const sse = heldFetch(() => ({ ok: true, status: 200, text: async () => 'data: {"fragments":[]}\n\n' }))
    try {
      const s1 = runMateuActionSse('https://x', ctx, '/p', 'scan', {}, {})
      const s2 = await runMateuActionSse('https://x', ctx, '/p', 'scan', {}, {})
      assert.ok(isDuplicateAnswer(s2) && s2.length === 0, 'a second LongTask press starts nothing')
      await tick()
      assert.equal(sse.calls.length, 1)
      sse.release(); await s1
      assert.equal(pendingActions.isPending(pendingActions.key('crud', 'scan')), false, 'released when the stream ends')
    } finally { sse.restore() }
  } finally {
    net.restore(); pendingActions.reset()
  }
})

test('R-6/R-8: the ceiling covers a REST source that never answers and a body that stalls after its headers', async () => {
  connectivity.reset(); pendingActions.reset()
  const original = globalThis.fetch
  // the body's timer is unref'd (a body nobody reads must not hold Node): keep the loop alive here
  const keepAlive = setInterval(() => {}, 1000)
  const abortable = (init, value) => new Promise((resolve, reject) => {
    if (value !== undefined) return resolve(value)
    init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
  })
  try {
    // a REST source that never answers
    globalThis.fetch = (_url, init) => abortable(init)
    await assert.rejects(fetchDirect('https://api.example/x', { method: 'POST' }, { timeoutMillis: 20 }), (e) => e.__mateuTimedOut === true)
    // Mateu's headers arrive, the body never does: the read is cut, as a timeout
    globalThis.fetch = (_url, init) => abortable(init, { ok: true, status: 200, headers: {}, json: () => abortable(init), text: () => abortable(init) })
    const res = await fetchWithPolicy('https://x/mateu/v3/sync/p', { method: 'POST' }, { actionId: 'save', timeoutMillis: 20 })
    await assert.rejects(res.json(), (e) => e.__mateuTimedOut === true)
    // …and the action's double-submit slot is given back
    const ctx = { id: HOST_ID, tree: { type: 'ServerSide', id: 'form', serverSideType: 'x.F', children: [] }, state: {}, data: {} }
    await assert.rejects(runMateuAction('https://x', ctx, '/p', 'save', {}, { timeoutMillis: 20 }))
    assert.equal(pendingActions.isPending(pendingActions.key('form', 'save')), false)
    // a body read in time stops the clock
    globalThis.fetch = async () => ({ ok: true, status: 200, headers: {}, json: async () => ({ fragments: [] }) })
    assert.deepEqual(await (await fetchWithPolicy('https://x/', {}, { actionId: 'save', timeoutMillis: 20 })).json(), { fragments: [] })
  } finally {
    globalThis.fetch = original; connectivity.reset(); pendingActions.reset()
    clearInterval(keepAlive)
  }
})

// ── large file uploads (fileUploads.mjs) — libs/mateu fileUploads.test.ts, the same rules ─────

test('uploads: a file field with a ticket uploads; its attributes reach mateu-capture-field', () => {
  const attributes = [{ key: 'accept', value: '.pdf' }, { key: 'maxBytes', value: '2048' }, { key: 'multiple', value: 'true' },
    { key: 'uploadUrl', value: '/mateu/v3/upload' }, { key: 'uploadTicket', value: 'T' }]
  const config = uploadConfigOf(attributes)
  assert.deepEqual(config, { accept: '.pdf', maxBytes: 2048, multiple: true, uploadUrl: '/mateu/v3/upload', uploadTicket: 'T', uploadDirect: false })
  assert.equal(isUploadMode(config), true)
  assert.equal(isUploadMode(uploadConfigOf([{ key: 'accept', value: '.pdf' }])), false)
  const widget = extraWidgetOf({ stereotype: 'fileUpload', attributes }, [], null)
  assert.equal(widget.captureMode, 'file')
  assert.deepEqual(uploadConfigOf(JSON.parse(widget.upload)), { ...config, accept: undefined })
  assert.equal(uploadAttributesJsonOf([{ key: 'accept', value: '.pdf' }]), '')
})

test('uploads: accept, the size limit (declared, else 10 MB without a ticket), the url under the root', () => {
  assert.equal(uploadAccepts('.pdf, image/*', 'a.PDF', ''), true)
  assert.equal(uploadAccepts('image/*', 'a.png', 'image/png'), true)
  assert.equal(uploadAccepts('application/pdf', 'a.txt', 'text/plain'), false)
  assert.equal(pickedFileRefusal({ accept: '.pdf' }, { name: 'a.txt', type: 'text/plain', size: 1 }), 'This type of file is not accepted.')
  assert.equal(pickedFileRefusal({ maxBytes: 1024, uploadTicket: 'T', uploadUrl: '/u' }, { name: 'a', size: 2048 }), 'This file is too large (max 1 KB).')
  assert.equal(pickedFileRefusal({ uploadTicket: 'T', uploadUrl: '/u' }, { name: 'a', size: 50 * 1048576 }), null)
  assert.equal(pickedFileRefusal({}, { name: 'a', size: 11 * 1048576 }), 'This file is too large (max 10 MB).')
  assert.equal(resolveUploadTarget('/crm', '/mateu/v3/upload'), '/crm/mateu/v3/upload')
  assert.equal(resolveUploadTarget('http://localhost:8080/', '/mateu/v3/upload'), 'http://localhost:8080/mateu/v3/upload')
  assert.equal(resolveUploadTarget('/crm', 'https://files.example/up'), 'https://files.example/up')
  assert.equal(uploadErrorText(413, '{"message":"Too big"}'), 'Too big')
  assert.equal(uploadErrorText(403, ''), 'This upload is not allowed.')
  assert.equal(uploadErrorText(0, ''), 'The file could not be sent. Check the connection and try again.')
})

test('uploads: one value, or a list for a multiple field; a stored file and a named data URI read well', () => {
  assert.equal(withUploadedFile('a', 'b', false), 'b')
  assert.deepEqual(withUploadedFile(['a'], 'b', true), ['a', 'b'])
  assert.deepEqual(withoutUploadedFile(['a', 'b'], 0, true), ['b'])
  assert.equal(withoutUploadedFile('a', 0, false), '')
  assert.equal(describeFileValue('mateu-file:f1?name=Contrato%20firmado.pdf&size=2048'), 'Contrato firmado.pdf · 2.0 KB')
  assert.equal(describeFileValue('data:application/pdf;name=informe.pdf;base64,AAAA'), 'informe.pdf · 3 B')
  assert.equal(describeFileValue('data:application/pdf;base64,AAAA'), 'application/pdf · 3 B')
})

test('uploads: streamed through Mateu — ticket + encoded name, the reference answered is the value', async () => {
  const sent = []
  const transport = async (rq) => { sent.push(rq); return { status: 200, text: '{"value":"mateu-file:f1?name=a%20b.pdf"}' } }
  const config = uploadConfigOf([{ key: 'uploadUrl', value: '/mateu/v3/upload' }, { key: 'uploadTicket', value: 'T' }])
  const progress = []
  const value = await uploadPickedFile('http://h', config, { name: 'a b.pdf', type: 'application/pdf', size: 3 }, transport, (f) => progress.push(f))
  assert.equal(value, 'mateu-file:f1?name=a%20b.pdf')
  assert.equal(sent[0].method, 'POST')
  assert.equal(sent[0].url, 'http://h/mateu/v3/upload')
  assert.equal(sent[0].headers['X-Mateu-Upload-Ticket'], 'T')
  assert.equal(sent[0].headers['X-Mateu-File-Name'], 'a%20b.pdf')
  assert.equal(sent[0].headers['Content-Type'], 'application/pdf')
  await assert.rejects(uploadPickedFile('http://h', config, { name: 'a' }, async () => ({ status: 413, text: '{"message":"Too big"}' })), /Too big/)
  const aborted = new AbortController(); aborted.abort()
  await assert.rejects(uploadPickedFile('http://h', config, { name: 'a' }, transport, null, aborted.signal), (e) => e instanceof UploadAborted)
})

test('uploads: direct to the store — the target first, the bytes with ONLY its headers; 404 streams instead', async () => {
  const sent = []
  const transport = async (rq) => {
    sent.push(rq)
    if (rq.url.endsWith('/target')) return { status: 200, text: '{"url":"https://store.example/put?sig=x","method":"PUT","headers":{"x-amz-acl":"private"},"value":"mateu-file:s3-1"}' }
    return { status: 200, text: '' }
  }
  const config = uploadConfigOf([{ key: 'uploadUrl', value: '/mateu/v3/upload' }, { key: 'uploadTicket', value: 'T' }, { key: 'uploadDirect', value: 'true' }])
  assert.equal(await uploadPickedFile('', config, { name: 'a.png', type: 'image/png', size: 9 }, transport), 'mateu-file:s3-1')
  assert.equal(sent[0].url, '/mateu/v3/upload/target')
  assert.deepEqual(JSON.parse(sent[0].body), { name: 'a.png', contentType: 'image/png', size: 9 })
  assert.equal(sent[1].method, 'PUT')
  assert.deepEqual(sent[1].headers, { 'Content-Type': 'image/png', 'x-amz-acl': 'private' })
  const fallback = []
  const value = await uploadPickedFile('', config, { name: 'a.png', size: 9 }, async (rq) => {
    fallback.push(rq)
    return rq.url.endsWith('/target') ? { status: 404, text: '' } : { status: 200, text: '{"value":"mateu-file:f2"}' }
  })
  assert.equal(value, 'mateu-file:f2')
  assert.equal(fallback[1].url, '/mateu/v3/upload')
})

for (const { name, fn } of queue) {
  try {
    await fn()
    passed++
    console.log('  ✓ ' + name)
  } catch (e) {
    console.error('  ✗ ' + name)
    throw e
  }
}
setSampleMode(false)
console.log(`\n${passed} rest-source tests OK`)
