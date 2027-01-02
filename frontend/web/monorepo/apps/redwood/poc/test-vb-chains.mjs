// The VB action chains, RUN in Node against a fake VB context — no VB, no browser.
//
// test-chains.mjs reads the chains as TEXT (they must stay thin); this suite EXECUTES the four big
// ones — loadMateuShell, onMateuNavigate, runMateuAction, runMateuIslandAction — the way the VB
// runtime does: each chain file is an AMD module (a tiny define() shim loads it), its `Actions`
// is a recorder (callChain runs the other chains of the harness, like VB), its context is
// { $application: { variables, constants }, $page: { variables } }, and its bridge is the
// GENERATED one that ships (webApps/…/resources/js/mateu-bridge.js — make-amd.mjs --check keeps it
// equal to poc/). The backend is a scripted fake fetch answering wire increments (real captures
// from fixtures/real where they fit). What is asserted is what the user sees: the variables the
// page binds to, the URL, the toasts, the error band, the retry.
//
// The bridge keeps module state (registry hooks, pending actions, the current view…), so the tests
// run ONE AFTER ANOTHER. Run: node test-vb-chains.mjs
import './test-locale.mjs' // first: off English the suite reruns in English (see the module)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { makeDom, FakeEvent } from './test-harness-dom.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const webApp = join(here, '..', 'webApps', 'vbredwoodapp')
const fx = (name) => JSON.parse(readFileSync(join(here, 'fixtures', 'real', name + '.json'), 'utf8'))

// ── the browser the chains see ─────────────────────────────────────────────────────────────────
const { doc, win } = makeDom()
const location = { origin: 'http://localhost', protocol: 'http:', host: 'localhost', hostname: 'localhost', port: '', pathname: '/', search: '', hash: '' }
Object.defineProperty(location, 'href', { get: () => location.origin + location.pathname + location.search + location.hash })
const historyLog = []
const setUrl = (url) => {
  const u = new URL(url, location.href)
  location.pathname = u.pathname; location.search = u.search; location.hash = u.hash
}
const history = {
  state: null,
  pushState(state, _t, url) { historyLog.push(['push', String(url)]); setUrl(url) },
  replaceState(state, _t, url) { historyLog.push(['replace', String(url)]); setUrl(url) },
}
let confirmAnswer = true
Object.assign(win, {
  location, history, confirm: () => confirmAnswer, open: () => null,
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  requestAnimationFrame: (cb) => setTimeout(cb, 0), scrollTo() {}, getComputedStyle: () => ({}),
})
globalThis.window = win
globalThis.document = doc
globalThis.customElements = win.customElements
globalThis.HTMLElement = win.HTMLElement
globalThis.CustomEvent = win.CustomEvent
globalThis.requestAnimationFrame = win.requestAnimationFrame
const store = new Map()
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
globalThis.sessionStorage = globalThis.localStorage
win.localStorage = globalThis.localStorage
// the chains read these off the global scope, like a browser
for (const k of ['location', 'history']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
if (!globalThis.navigator || !globalThis.navigator.language) Object.defineProperty(globalThis, 'navigator', { value: { language: 'en', onLine: true }, configurable: true })

// ── AMD: the bridge and the chains ─────────────────────────────────────────────────────────────
let loaded
const define = (deps, factory) => { loaded = factory(...deps.map((d) => modules[d])) }
class FakeADP { constructor(data, options) { this.data = data; this.options = options } }
const modules = {
  // the lazy requires of the bridge (oj-dynamic for the smart-filter editors; knockout is only on
  // the visual editor's preview page — absent here, as on every other page)
  require: (names, ok, fail) => {
    const found = names.map((n) => modules[n])
    if (found.every((m) => m !== undefined)) ok(...found)
    else if (typeof fail === 'function') fail(new Error('not here: ' + names))
  },
  'oj-dynamic/providers/JsonMetadataProvider': class JsonMetadataProvider { constructor(options) { this.options = options } },
  'ojs/ojarraydataprovider': FakeADP,
  'ojs/ojconverter-number': { IntlNumberConverter: class { constructor(options) { this.options = options } } },
  'ojs/ojconverter-datetime': { IntlDateTimeConverter: class { constructor(options) { this.options = options } } },
  'ojs/ojarraytreedataprovider': FakeADP,
  'ojs/ojflattenedtreedataproviderview': class { getExpandedObservable() { return null } },
  'ojs/ojrowdatagridprovider': { RowDataGridProvider: class {} },
  'ojs/ojkeyset': { KeySetImpl: class { constructor(keys) { this.keys = keys } } },
  'vb/action/actionChain': class ActionChain {},
}
const amd = (file) => { new Function('define', readFileSync(file, 'utf8'))(define); return loaded }

// Two bridges, the same API. By default the bridge is ASSEMBLED FROM poc/ — every module make-amd
// concatenates, imported as ES modules, and make-amd's own wiring + return object evaluated over
// them (read off make-amd.mjs, so there is one copy of it) — which is what makes the chains count
// for the core's coverage. `--generated` runs the same tests against the committed AMD bundle the
// VB app ships (npm test runs both).
const GENERATED = process.argv.includes('--generated')
async function sourceBridge() {
  const makeAmd = readFileSync(join(here, 'make-amd.mjs'), 'utf8')
  const list = makeAmd.slice(makeAmd.indexOf('export const MODULES = ['), makeAmd.indexOf(']', makeAmd.indexOf('export const MODULES = [')))
  const files = ['reduceContexts.mjs', ...[...list.matchAll(/'([\w/-]+\.mjs)'/g)].map((m) => m[1])]
  const scope = {}
  for (const f of files) Object.assign(scope, await import('./' + f))
  // the wiring after the concatenated body and the API object, exactly as make-amd emits them
  const lines = makeAmd.split('\n')
  const from = lines.findIndex((l) => l.includes('${body.replace')) + 1
  const to = lines.findIndex((l, i) => i > from && l === '});')
  const wiring = lines.slice(from, to).join('\n')
  Object.assign(scope, {
    require: modules.require, ArrayDataProvider: FakeADP, NumberConverter: modules['ojs/ojconverter-number'],
    ArrayTreeDataProvider: FakeADP, FlattenedTreeDataProviderView: modules['ojs/ojflattenedtreedataproviderview'],
    RowDataGridProvider: modules['ojs/ojrowdatagridprovider'], KeySet: modules['ojs/ojkeyset'],
    DateTimeConverter: modules['ojs/ojconverter-datetime'],
  })
  // sloppy-mode Function so `with` resolves the module names; the wiring itself is strict-safe
  const api = new Function('scope', 'with (scope) { return (() => {\n' + wiring + '\n})() }')(scope)
  const missing = Object.entries(api).filter(([, v]) => v === undefined).map(([k]) => k)
  if (missing.length) throw new Error('bridge names with no poc/ export: ' + missing.join(', '))
  return api
}
const bridge = GENERATED ? amd(join(webApp, 'resources', 'js', 'mateu-bridge.js')) : await sourceBridge()
modules['resources/js/mateu-bridge'] = bridge

/** VB's Actions, recorded. callChain runs the chains this harness loaded (the rest are recorded). */
const calls = []
const chains = {}
const Actions = {
  async callChain(context, { chain, params }) {
    calls.push(['callChain', chain, params])
    if (chains[chain]) return new chains[chain]().run(context, params || {})
    return undefined
  },
  async callComponentMethod(_context, { selector, method }) {
    calls.push(['method', selector, method])
    // the confirmation dialog: its Yes/No buttons answer the pending question (their chain does it)
    if (selector === '#mateuConfirm' && method === 'open') setTimeout(() => bridge.answerConfirmation(confirmAnswer), 0)
  },
  async fireEvent(_context, { name, payload }) { calls.push(['event', name, payload]) },
  async fireDataProviderEvent(_context, spec) { calls.push(['dataProvider', spec]) },
  async fireNotificationEvent(_context, n) { calls.push(['notification', n]) },
}
modules['vb/action/actions'] = Actions
const chain = (rel) => amd(join(webApp, rel))
chains.loadMateuShell = chain('pages/shell-page-chains/loadMateuShell.js')
chains.onMateuNavigate = chain('pages/shell-page-chains/onMateuNavigate.js')
chains.runMateuAction = chain('flows/main/pages/main-start-page-chains/runMateuAction.js')
chains.runMateuIslandAction = chain('flows/main/pages/main-start-page-chains/runMateuIslandAction.js')
chains.runMateuFlow = chain('flows/main/pages/main-start-page-chains/runMateuFlow.js')
chains.runMateuNestedAction = chain('flows/main/pages/main-start-page-chains/runMateuNestedAction.js')
chains.runMateuSurfaceAction = chain('flows/main/pages/main-start-page-chains/runMateuSurfaceAction.js')
chains.contentTabSelected = chain('flows/main/pages/main-start-page-chains/contentTabSelected.js')
chains.runMateuHeaderAction = chain('pages/shell-page-chains/runMateuHeaderAction.js')
chains.runMateuMenuRules = chain('pages/shell-page-chains/runMateuMenuRules.js')
chains.hostInputChanged = chain('flows/main/pages/main-start-page-chains/hostInputChanged.js')
chains.mateuFieldEdited = chain('flows/main/pages/main-start-page-chains/mateuFieldEdited.js')
chains.islandFieldEdited = chain('flows/main/pages/main-start-page-chains/islandFieldEdited.js')
chains.mateuOverlaysClosed = chain('flows/main/pages/main-start-page-chains/mateuOverlaysClosed.js')
const planningGanttEvent = chain('flows/main/pages/main-start-page-chains/planningGanttEvent.js')

// ── the backend: a scripted fetch ──────────────────────────────────────────────────────────────
let routes = []
const sent = []
/** answer(match, response): match is (body, url) → bool; response an increment, a fn, or { status }. */
const answer = (match, response) => routes.push({ match, response })
const byRoute = (route, actionId = '') => (b) => b.route === route && (b.actionId || '') === actionId
const fakeFetch = async (url, init = {}) => {
  const body = init.body ? JSON.parse(init.body) : {}
  sent.push({ url: String(url), body })
  const hit = routes.find((r) => r.match(body, String(url)))
  if (!hit && process.env.DEBUG_CHAINS) console.log('unanswered', String(url), JSON.stringify(body).slice(0, 300))
  if (!hit) return { ok: false, status: 404, text: async () => 'no such route', json: async () => ({}) }
  const res = typeof hit.response === 'function' ? await hit.response(body) : hit.response
  if (res && res.__network) throw new TypeError('Failed to fetch')
  if (res && res.__sse) {
    const text = res.__sse.map((inc) => 'data: ' + JSON.stringify(inc)).join('\n\n') + (res.__trailingSeparator === false ? '' : '\n\n')
    if (!res.__chunked) return { ok: true, status: 200, text: async () => text }
    // a real stream: the events arrive cut at arbitrary points, a read at a time
    const bytes = new TextEncoder().encode(text)
    const chunks = []
    for (let i = 0; i < bytes.length; i += res.__chunked) chunks.push(bytes.slice(i, i + res.__chunked))
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (chunks.length ? { done: false, value: chunks.shift() } : { done: true }), cancel: async () => {} }) } }
  }
  if (res && res.status) return { ok: false, status: res.status, text: async () => 'boom', json: async () => ({}) }
  return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(res)), text: async () => JSON.stringify(res) }
}
// the page's fetch IS the window's (the editor preview wraps window.fetch, as in a browser)
win.fetch = fakeFetch
Object.defineProperty(globalThis, 'fetch', { get: () => win.fetch, set: (f) => { win.fetch = f }, configurable: true })
const DOWN = { __network: true }

// ── VB's context ──────────────────────────────────────────────────────────────────────────────
const newContext = () => ({
  $application: {
    constants: { mateuBaseUrl: 'http://api', mateuBundleUrl: '' },
    variables: {
      mateuRegistry: { contexts: {}, stack: [], shell: null },
      mateuAppState: {}, mateuSelectedRoute: '', mateuSelectedNavId: '', mateuDirty: false,
    },
  },
  $page: { variables: { mateuDraft: {}, mateuDrawerDraft: {}, mateuRowDraft: {}, mateuIslandDraft: {}, messagesBannerADP: {} } },
})

let passed = 0
const queue = []
const test = (name, fn) => queue.push({ name, fn })
const reset = () => {
  routes = []; sent.length = 0; calls.length = 0; historyLog.length = 0; confirmAnswer = true
  setUrl('/'); delete win.__mateuLoadedFull
  bridge.connectivity.reset && bridge.connectivity.reset()
}
const settle = () => new Promise((r) => setTimeout(r, 5))
const loads = () => sent.filter((s) => s.url.includes('/mateu/v3/')).map((s) => [s.body.route, s.body.actionId])

// wire builders (the shapes the server emits; the fixtures pin the real ones)
const page = (id, sst, title, children = [], extra = {}) => ({
  type: 'ServerSide', id, serverSideType: sst, route: extra.route || '',
  actions: extra.actions || [], triggers: extra.triggers || [],
  children: [{ type: 'ClientSide', metadata: { type: 'Page', title, pageTitle: title, toolbar: [], buttons: [], badges: [], kpis: [], banners: [] }, children }],
})
const text = (t) => ({ type: 'ClientSide', metadata: { type: 'Text', text: t, container: 'p' } })
const replace = (component, state = {}, target = '') => ({ commands: [], messages: [], fragments: [{ targetComponentId: target, action: 'Replace', component, state, data: null }] })

test('the bridge assembled from poc/ has exactly the API of the AMD bundle the app ships', async () => {
  const other = GENERATED ? await sourceBridge() : amd(join(webApp, 'resources', 'js', 'mateu-bridge.js'))
  assert.deepEqual(Object.keys(bridge).sort(), Object.keys(other).sort())
  // and every bridge.X the four chains call is in it
  for (const rel of ['pages/shell-page-chains/loadMateuShell.js', 'pages/shell-page-chains/onMateuNavigate.js',
    'flows/main/pages/main-start-page-chains/runMateuAction.js', 'flows/main/pages/main-start-page-chains/runMateuIslandAction.js']) {
    for (const [, name] of readFileSync(join(webApp, rel), 'utf8').matchAll(/bridge\.([A-Za-z_$][\w$]*)/g)) {
      assert.ok(name in bridge, rel + ' calls bridge.' + name + ', which the bridge does not have')
    }
  }
})

/** A booted shell (app.json + its first leaf): the transport hooks the shell installs (busy bar,
 *  error band) write to THIS context's variables — what an error band test needs. */
const bootShell = async () => {
  answer((b, url) => b.actionId === '__load__', fx('app'))
  answer(byRoute('/hello'), fx('load-form'))
  const ctx = newContext()
  await new chains.loadMateuShell().run(ctx)
  routes = []; sent.length = 0; calls.length = 0; historyLog.length = 0
  return ctx
}

// ═══ loadMateuShell ═══════════════════════════════════════════════════════════════════════════

test('the agent\'s render-screen into the CONTENT asks before discarding unsaved changes (a drawer does not)', async () => {
  const ctx = await bootShell()
  answer((b) => b.actionId === '__preview__', replace(text('Generated by the agent')))
  ctx.$application.variables.mateuDirty = true
  confirmAnswer = false
  await bridge.dispatchChatEvent({ event: 'render-screen', detail: { yaml: 'type: Text\ntext: x\n' } })
  await settle()
  assert.equal(calls.filter((c) => c[0] === 'event' && c[1] === 'application:mateuChatPreview').length, 0, 'kept: not painted')
  assert.equal(ctx.$application.variables.mateuDirty, true)
  await bridge.dispatchChatEvent({ event: 'render-screen', detail: { yaml: 'type: Text\ntext: x\n', target: 'drawer' } })
  await settle()
  assert.equal(calls.filter((c) => c[0] === 'event' && c[1] === 'application:mateuChatPreview').length, 1, 'a drawer covers nothing it would lose')
  confirmAnswer = true
  await bridge.dispatchChatEvent({ event: 'render-screen', detail: { yaml: 'type: Text\ntext: x\n' } })
  await settle()
  assert.equal(calls.filter((c) => c[0] === 'event' && c[1] === 'application:mateuChatPreview').length, 2, 'discarded on purpose: painted')
  assert.equal(ctx.$application.variables.mateuDirty, false)
})


test('loadMateuShell: reloading or closing the tab with unsaved changes asks (beforeunload), as Vaadin does', async () => {
  const ctx = await bootShell()
  const unload = () => { const e = new FakeEvent('beforeunload', { cancelable: true }); win.dispatchEvent(e); return e }
  try {
    assert.equal(unload().defaultPrevented, false, 'nothing edited: the tab goes')
    ctx.$application.variables.mateuDirty = true
    const e = unload()
    assert.equal(e.defaultPrevented, true, 'edited: the browser asks')
    assert.equal(e.returnValue, '')
    // installed once per window, however many times the shell boots
    assert.equal(bridge.installUnsavedChangesGuard(win, () => true), win.__mateuUnsavedGuard)
    assert.equal(unload().defaultPrevented, true)
    ctx.$application.variables.mateuDirty = false
    win.__mateuShellContext = ctx
    assert.equal(unload().defaultPrevented, false, 'saved (clean again): the tab goes')
  } finally {
    delete win.__mateuShellContext
    if (win.__mateuUnsavedGuard) win.__mateuUnsavedGuard()
  }
})

test('loadMateuShell: the App configures the nav and the first leaf opens, its URL pushed', async () => {
  answer((b, url) => b.actionId === '__load__', fx('app'))
  answer(byRoute('/hello'), fx('load-form'))
  const ctx = newContext()
  await new chains.loadMateuShell().run(ctx)
  const v = ctx.$application.variables
  assert.equal(v.mateuShellTitle, 'VB Demo')
  assert.equal(doc.title, 'Person', 'the window title: the shell\'s first, then the screen\'s (SetWindowTitle)')
  assert.deepEqual(v.mateuNavItems.map((i) => i.label || i.name).slice(0, 2), ['Hello', 'Products'])
  assert.equal(v.mateuHomeRoute, '/hello', 'no declared home: the first menu leaf')
  // the shell navigated to it: the content chain ran and the page binds the loaded form
  assert.ok(calls.some((c) => c[0] === 'callChain' && c[1] === 'onMateuNavigate'))
  assert.equal(v.mateuSelectedRoute, '/hello')
  assert.equal(v.mateuHostTitle, 'Person')
  assert.equal(v.mateuNavigating, false, 'the navigation flag is down once it is painted')
  assert.equal(v.mateuBusy, false)
  assert.ok(historyLog.some(([kind, url]) => kind === 'push' && /hello/.test(url)), 'the URL names the screen')
  assert.deepEqual(loads().slice(0, 2), [['', '__load__'], ['/hello', '']])
})

test('loadMateuShell: a backend down at boot shows a plain-language error band, not a dead screen', async () => {
  answer(() => true, DOWN)
  const ctx = newContext()
  await assert.rejects(new chains.loadMateuShell().run(ctx))
  const v = ctx.$application.variables
  assert.equal(v.mateuBusy, false, 'the busy bar goes away')
  assert.ok(v.mateuLastError && !/TypeError|fetch/i.test(v.mateuLastError), 'a sentence for a person: ' + v.mateuLastError)
})

test('the shell wires navigation-requested once: a widget link navigates inside the shell', async () => {
  answer((b, url) => b.actionId === '__load__', fx('app'))
  answer(byRoute('/hello'), fx('load-form'))
  answer(byRoute('/elsewhere'), replace(page('p-else', 'x.Else', 'Elsewhere', [text('there')])))
  const ctx = newContext()
  await new chains.loadMateuShell().run(ctx)
  document.dispatchEvent(new FakeEvent('navigation-requested', { bubbles: true, detail: { route: '/elsewhere' } }))
  await settle()
  await settle()
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/elsewhere')
  assert.equal(ctx.$application.variables.mateuHostTitle, 'Elsewhere')
})

test('loadMateuShell: a deep link boots the screen in the URL, not the home', async () => {
  answer((b, url) => b.actionId === '__load__', fx('app'))
  answer(byRoute('/products'), replace(page('pp', 'x.Products', 'Products page')))
  setUrl('/#/products')
  const ctx = newContext()
  await new chains.loadMateuShell().run(ctx)
  assert.equal(ctx.$application.variables.mateuHomeRoute, '/hello', 'the home is still the first leaf')
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/products')
  assert.ok(!sent.some((s) => s.body.route === '/hello'), 'the home was never loaded')
  assert.ok(!historyLog.some(([k]) => k === 'push'), 'a URL load does not push itself again')
})

test('what is typed while an action is answering stays, painted and still to be sent; what the server changed wins', async () => {
  const input = (fieldId, dataType = 'string') => ({ type: 'ClientSide', metadata: { type: 'FormField', fieldId, label: fieldId, dataType } })
  const form = (id) => page(id, 'x.Slow', 'Slow', [input('title'), input('note'), input('total')], { actions: [{ id: 'check' }] })
  for (const again of [false, true]) { // a state alone, and the whole page again
    reset()
    answer(byRoute('/slow'), replace(form('s1'), { title: 'old', note: 'old', total: '0' }))
    const ctx = newContext()
    await new chains.onMateuNavigate().run(ctx, { event: { detail: { route: '/slow' } } })
    const type = (more) => { ctx.$page.variables.mateuDraft = { ...ctx.$page.variables.mateuDraft, ...more } }
    type({ title: 'sent', total: '1' })
    ctx.$application.variables.mateuDirty = true
    answer(byRoute('/slow', 'check'), (body) => {
      assert.equal(body.componentState.title, 'sent')
      type({ title: 'newer', note: 'typed', total: '2' })
      const state = { title: 'sent', note: 'old', total: '99' }
      return again ? replace(form('s2'), state) : { ...replace(null, state) }
    })
    win.setTimeout = setTimeout // it stays: the page still sets the scroll again after the answer
    await new chains.runMateuAction().run(ctx, { actionId: 'check' })
    const values = ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].state
    assert.deepEqual([values.title, values.note, values.total], ['newer', 'typed', '99'])
    assert.deepEqual(ctx.$page.variables.mateuDraft, { title: 'newer', note: 'typed' })
  }
  assert.deepEqual(bridge.keepTyped({ contexts: { x: { tree: { serverSideType: 'B' } } } }, 'x', { tree: { serverSideType: 'A' } }, { a: 1 }, '{}').typed, {}, 'another view has none of it')
})

test('the shell follows the browser\'s back/forward (hash mode): the URL\'s route is navigated', async () => {
  const ctx = await bootShell()
  answer(byRoute('/elsewhere'), replace(page('pe', 'x.E', 'Elsewhere')))
  setUrl('/#/elsewhere')
  win.dispatchEvent(new FakeEvent('hashchange'))
  await settle(); await settle()
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/elsewhere')
  assert.ok(!historyLog.some(([k]) => k === 'push'), 'going back does not push a new entry')
})

test('the visual editor\'s canvas: the shell boots with no backend, paints what the editor hands over, repaints each edit', async () => {
  const posted = []
  Object.assign(win, {
    __mateuEditorPreview: true,
    parent: { postMessage: (m) => posted.push(m) },
    MutationObserver: class { observe() {} },
    setTimeout, clearTimeout,
  })
  const send = (msg) => win.dispatchEvent(new FakeEvent('message', { data: msg, source: win.parent, origin: win.location.origin }))
  const draft = (t) => ({ mateuPreview: 'render', fragment: { component: { type: 'ClientSide', metadata: { type: 'Text', text: t, container: 'p' }, children: [] } } })
  try {
    const ctx = newContext()
    const booting = new chains.loadMateuShell().run(ctx)
    await settle()
    assert.ok(posted.some((m) => m.mateuPreview === 'hello'), 'the canvas says hello to the editor')
    send(draft('Draft one')) // the route's load was waiting for it
    await booting
    const v = ctx.$application.variables
    const painted = () => JSON.stringify([v.mateuHostText, v.mateuHostContent])
    assert.match(painted(), /Draft one/)
    assert.equal(v.mateuSelectedRoute, bridge.PREVIEW_ROUTE)
    assert.equal(sent.length, 0, 'not one request left the page: the editor answered them')
    assert.ok(doc.documentElement.classList.contains('mateu-editor-preview'))
    send(draft('Draft two')) // an edit in the editor
    for (let i = 0; i < 6; i++) await settle()
    assert.match(painted(), /Draft two/)
    assert.ok(calls.some((c) => c[0] === 'callChain' && c[1] === 'onMateuNavigate' && c[2].force), 'repainted by re-running the route')
    // a click on the canvas selects instead of acting
    const clicked = new FakeEvent('click', { bubbles: true })
    win.dispatchEvent(clicked)
    assert.equal(clicked.defaultPrevented, true)
    assert.ok(posted.some((m) => m.mateuPreview === 'click'))
  } finally {
    win.fetch = fakeFetch
    delete win.__mateuEditorPreview
    bridge.setEditorNodeIds(false)
    doc.documentElement.classList.remove('mateu-editor-preview')
  }
})

// ═══ onMateuNavigate ══════════════════════════════════════════════════════════════════════════

const navigate = (ctx, route, extra = {}) => new chains.onMateuNavigate().run(ctx, { event: { detail: { route } }, ...extra })

test('onMateuNavigate: the echo of the menu selection does not reload the screen', async () => {
  answer(byRoute('/a'), replace(page('pa', 'x.A', 'A')))
  const ctx = newContext()
  await navigate(ctx, '/a')
  const before = sent.length
  await new chains.onMateuNavigate().run(ctx, { event: { detail: { currentId: '/a' } } })
  assert.equal(sent.length, before, 'same route, no request')
  // …but force (a context change) reloads it
  await new chains.onMateuNavigate().run(ctx, { event: { detail: { currentId: '/a' } }, force: true })
  assert.equal(sent.length, before + 1)
})

test('onMateuNavigate: unsaved changes ask first; cancelling stays and restores the URL', async () => {
  answer(byRoute('/a'), replace(page('pa', 'x.A', 'A')))
  answer(byRoute('/b'), replace(page('pb', 'x.B', 'B')))
  const ctx = newContext()
  await navigate(ctx, '/a')
  ctx.$application.variables.mateuDirty = true
  confirmAnswer = false
  const before = sent.length
  await navigate(ctx, '/b')
  assert.equal(sent.length, before, 'nothing was loaded')
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/a')
  assert.ok(historyLog.some(([k, u]) => k === 'replace' && /a$/.test(u)), 'the address goes back to /a')
  confirmAnswer = true
  await navigate(ctx, '/b')
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/b')
  assert.equal(ctx.$application.variables.mateuDirty, false)
})

test('onMateuNavigate: a listing gets its rows from its OnLoad search, with the page/sort of the URL', async () => {
  const crud = page('pl', 'x.Products', 'Products', [{ type: 'ClientSide', metadata: {
    type: 'Crud', id: 'crud', title: 'Products', searchable: true, pageSize: 10, toolbar: [],
    columns: [{ metadata: { id: 'name', label: 'Name', dataType: 'string' } }],
  } }], { triggers: [{ type: 'OnLoad', actionId: 'search' }] })
  answer(byRoute('/products'), replace(crud))
  let searched = null
  answer(byRoute('/products', 'search'), (b) => { searched = b; return { commands: [], messages: [], fragments: [{
    targetComponentId: 'pl', action: 'Replace', component: null, state: null,
    data: { crud: { page: { pageSize: 10, pageNumber: 1, totalElements: 12, content: [{ _rowNumber: 0, name: 'Laptop', id: '1' }] } } },
  }] } })
  const ctx = newContext()
  await navigate(ctx, '/products?page=1&sort=name:descending')
  assert.ok(searched, 'the OnLoad search went out')
  assert.equal(searched.componentState.page, 1)
  assert.equal(searched.componentState.size, 10)
  const v = ctx.$application.variables
  assert.equal(v.mateuListing.title, 'Products')
  assert.deepEqual(v.mateuListingRows.map((r) => r.name), ['Laptop'])
  assert.deepEqual(v.mateuListingSelection, { all: false, keys: [], except: [] }, 'a new table starts unselected')
})

test('onMateuNavigate: a query filter travels as a pending filter of the first search, not in the route', async () => {
  const crud = page('pl', 'x.Bookings', 'Bookings', [{ type: 'ClientSide', metadata: {
    type: 'Crud', id: 'crud', title: 'Bookings', searchable: true, toolbar: [],
    columns: [{ metadata: { id: 'status', label: 'Status' } }],
    filters: [{ metadata: { fieldId: 'status', label: 'Status', dataType: 'string' } }],
  } }], { triggers: [{ type: 'OnLoad', actionId: 'search' }] })
  answer(byRoute('/bookings'), replace(crud))
  let searched = null
  answer(byRoute('/bookings', 'search'), (b) => { searched = b; return { fragments: [] } })
  const ctx = newContext()
  await navigate(ctx, '/bookings?status=Cancelled&searchText=ada')
  assert.equal(sent.find((s) => s.body.actionId === '').body.route, '/bookings', 'the load names the clean route')
  assert.equal(searched.componentState.status, 'Cancelled')
  assert.equal(searched.componentState.searchText, 'ada')
  assert.equal(ctx.$application.variables.mateuLastSearchText, 'ada', 'the keyword shows as the applied chip')
  assert.equal(ctx.$application.variables.mateuSelectedNavId, '/bookings?status=Cancelled&searchText=ada')
})

test('onMateuNavigate: a failed load registers a retry of the whole navigation, and the retry works', async () => {
  const ctx = await bootShell()
  answer(byRoute('/flaky'), { status: 500 })
  await navigate(ctx, '/flaky')
  assert.equal(ctx.$application.variables.mateuNavigating, false, 'never an old screen hidden forever')
  assert.ok(ctx.$application.variables.mateuLastError, 'the error band says it')
  assert.equal(ctx.$application.variables.mateuRetryOffered, true, 'a 5xx may succeed again: Retry is offered')
  assert.ok(bridge.hasLastRetry())
  assert.deepEqual(bridge.takeLastRetry(), { kind: 'navigate', route: '/flaky' })
  routes = []
  answer(byRoute('/flaky'), replace(page('pf', 'x.F', 'Back again')))
  await navigate(ctx, '/flaky')
  assert.equal(ctx.$application.variables.mateuHostTitle, 'Back again')
  assert.equal(bridge.hasLastRetry(), false, 'a painted screen clears the retry')
})

test('F2: an island\'s validated action with an empty required field does not leave — the fields are marked, nothing is sent', async () => {
  const surfaceChain = chain('flows/main/pages/main-start-page-chains/runMateuSurfaceAction.js')
  const field = (fieldId, extra = {}) => ({ type: 'ClientSide', id: fieldId, metadata: { type: 'FormField', fieldId, label: fieldId, dataType: 'string', required: true, ...extra }, children: [] })
  const islandTree = { type: 'ServerSide', id: 'signup', serverSideType: 'x.SignUp',
    actions: [{ id: 'signUp', validationRequired: true }, { id: 'help' }],
    validations: [{ fieldId: 'email', condition: "state.email == null || state.email == '' || /@/.test(state.email)", message: 'Not an email' }],
    children: [{ type: 'ClientSide', metadata: { type: 'FormLayout' }, children: [field('name'), field('email', { required: false })] }] }
  const ctx = newContext()
  ctx.$application.variables.mateuRegistry = { contexts: {
    [bridge.HOST_ID]: { id: bridge.HOST_ID, tree: { type: 'ServerSide', id: 'host', actions: [], children: [] }, state: {} },
    signup: { id: 'signup', tree: islandTree, state: { email: 'nope' }, outbound: { baseUrl: 'https://api', route: '/x' } },
  }, stack: [], shell: null }
  const refusal = bridge.surfaceRefusalOf(ctx.$application.variables.mateuRegistry, 'signup', 'signUp')
  assert.deepEqual([...refusal.missing].sort((a, b) => a.localeCompare(b)), ['email', 'name'])
  assert.deepEqual(refusal.messages, { email: 'Not an email' })
  assert.equal(bridge.surfaceRefusalOf(ctx.$application.variables.mateuRegistry, 'signup', 'help'), null, 'an action that does not validate')
  const input = doc.createElement('oj-input-text')
  input.setAttribute('data-field-id', 'name')
  doc.body.appendChild(input)
  try {
    await new surfaceChain().run(ctx, { surfaceId: 'signup', actionId: 'signUp' })
    assert.deepEqual(sent, [], 'nothing reaches the server')
  } finally { input.remove() }
  // filled in: it leaves
  ctx.$application.variables.mateuRegistry.contexts.signup.state = { name: 'Ana', email: 'ana@example.com' }
  assert.equal(bridge.surfaceRefusalOf(ctx.$application.variables.mateuRegistry, 'signup', 'signUp'), null)
})

test('F4: a RouteLink inside a page embedded from ANOTHER mount goes to that mount\'s page, not the host\'s', async () => {
  const dispatchHost = chain('flows/main/pages/main-start-page-chains/dispatchHostBlockAction.js')
  const ctx = newContext()
  const reg = { contexts: {
    [bridge.HOST_ID]: { id: bridge.HOST_ID, tree: { type: 'ServerSide', id: 'host', actions: [], children: [] }, outbound: { baseUrl: '' } },
    mfe: { id: 'mfe', tree: { type: 'ServerSide', id: 'w', actions: [], children: [] }, outbound: { baseUrl: '/yaml-mount', route: '/welcome' } },
    remote: { id: 'remote', tree: { type: 'ServerSide', id: 'r', actions: [], children: [] }, outbound: { baseUrl: 'https://other.example', route: '/x' } },
    own: { id: 'own', tree: { type: 'ServerSide', id: 'o', actions: [], children: [] }, outbound: { baseUrl: '', route: '/x' } },
  }, stack: [], shell: null }
  ctx.$application.variables.mateuRegistry = reg
  assert.equal(bridge.surfaceMountPathOf(reg, 'mfe', '/second'), '/yaml-mount/second')
  assert.equal(bridge.surfaceMountPathOf(reg, 'mfe', 'second'), '/yaml-mount/second')
  assert.equal(bridge.surfaceMountPathOf(reg, 'remote', '/second'), null, 'a remote of another origin is not this app')
  assert.equal(bridge.surfaceMountPathOf(reg, 'own', '/second'), null, 'the page\'s own mount')
  assert.equal(bridge.surfaceMountPathOf(reg, undefined, '/second'), null)
  assert.equal(bridge.surfaceMountPathOf(reg, 'mfe', 'https://x.example'), null)
  const assigned = []
  win.location.assign = (u) => assigned.push(u)
  calls.length = 0
  try {
    await new dispatchHost().run(ctx, { route: '/second', surfaceId: 'mfe' })
  } finally { delete win.location.assign }
  assert.deepEqual(assigned, ['/yaml-mount/second'])
  assert.deepEqual(calls.filter((c) => c[0] === 'event'), [], 'the host does not navigate to its own /second')
})

test('F3: a refusal (403) shows the band WITHOUT a Retry that could never succeed', async () => {
  const ctx = await bootShell()
  answer(byRoute('/refused'), { status: 403 })
  await navigate(ctx, '/refused')
  assert.ok(ctx.$application.variables.mateuLastError)
  assert.equal(ctx.$application.variables.mateuRetryOffered, false)
  assert.equal(bridge.offersRetry({ kind: 'forbidden', retryable: false }), false)
  assert.equal(bridge.offersRetry({ kind: 'timeout', retryable: true }), true)
  const shell = readFileSync(join(webApp, 'pages', 'shell-page.html'), 'utf8')
  assert.match(shell, /<oj-bind-if test="\[\[ \$application\.variables\.mateuReloadOffered \|\| \$application\.variables\.mateuRetryOffered \]\]">\s*<oj-button chroming="callToAction"[^>]*on-oj-action="\[\[ \$listeners\.retryMateuAction \]\]"/)
})

test('onMateuNavigate: the not-found page is all the content, without the page header', async () => {
  answer(byRoute('/gone'), fx('load-not-found'))
  const ctx = newContext()
  await navigate(ctx, '/gone')
  const v = ctx.$application.variables
  assert.ok(v.mateuNotFound, 'the not-found projection is set')
  assert.deepEqual(v.mateuHostContent, [])
  assert.equal(v.mateuHostText, '')
})

test('onMateuNavigate: page banners go to the shell banner, the stale ones removed first', async () => {
  const withBanner = page('pb', 'x.B', 'B')
  withBanner.children[0].metadata.banners = [{ theme: 'WARNING', title: 'Heads up', description: 'Read me' }]
  answer(byRoute('/banner'), replace(withBanner))
  answer(byRoute('/plain'), replace(page('pp', 'x.P', 'P')))
  const ctx = newContext()
  await navigate(ctx, '/banner')
  const adds = calls.filter((c) => c[0] === 'dataProvider' && c[1].add)
  assert.equal(adds.length, 1)
  assert.equal(ctx.$application.variables.mateuBannerKeys.length, 1)
  calls.length = 0
  await navigate(ctx, '/plain')
  assert.ok(calls.some((c) => c[0] === 'dataProvider' && c[1].remove), 'the previous screen\'s banner is taken away')
  assert.deepEqual(ctx.$application.variables.mateuBannerKeys, [])
})

// Every page family lands in its own template (the variables the shell page branches on) — real
// captures of each family, loaded through the chain.
const LANDINGS = [
  ['load-wizard', (v) => v.mateuWizard && !v.mateuListing],
  ['booking-new-wizard', (v) => v.mateuWizard],
  ['load-foldout', (v) => v.mateuFoldout && v.mateuFoldoutContent.panels.length > 0],
  ['crud-view-foldout-booking', (v) => v.mateuFoldout && v.mateuHostTitle === 'QN29HB · Giulia Keller'],
  ['load-welcome', (v) => v.mateuWelcome && !v.mateuWizard],
  ['fo-load-checkin', (v) => v.mateuQueue && v.mateuHostTitle === 'Check-In'],
  ['load-stock', (v) => v.mateuListing && v.mateuHostTitle === 'Stock'],
  ['crud-view-booking', (v) => v.mateuHostContent.length > 0 && v.mateuPageHeader && !v.mateuListing],
  ['crud-edit-booking', (v) => v.mateuHostContent.length > 0 && v.mateuHostTitle === '3F2X5Y · Florian Steiner'],
  ['crud-view-integration', (v) => v.mateuHostTitle === 'MRU01 ↔ XMAR' && v.mateuHostContent.length > 0],
  ['p1-history', (v) => v.mateuHostTitle === 'History'],
  ['wf-process', (v) => v.mateuHostContent.length === 1],
  ['load-not-found', (v) => v.mateuNotFound && v.mateuHostContent.length === 0],
  // @Zones of a crud's detail («35% 65%»): the columns are the body, not the one-column generic form
  ['crud-view-zones', (v) => v.mateuHostContent.length === 2 && v.mateuFormSections.length === 0
    && /oj-md-4/.test(v.mateuHostContent[0].blockClass) && /oj-md-8/.test(v.mateuHostContent[1].blockClass)],
  ['crud-edit-zones', (v) => v.mateuHostContent.some((b) => /oj-md-4/.test(b.blockClass)) && v.mateuFormSections.length === 0],
  // CollectionDetail → oj-sp-collection-detail-page (core/spPages.mjs): the queue in its collection
  // area, no VB header, no host content
  ['tpl-collection-detail', (v) => v.mateuCd && v.mateuCd.collection.some((b) => b.items.some((a) => a.isQueue))
    && v.mateuHostContent.length === 0 && !v.mateuPageHeader.showBand && !v.mateuPageHeader.showInline],
]
test('onMateuNavigate: every page family lands in its own template', async () => {
  for (const [name, check] of LANDINGS) {
    routes = []
    answer((b) => b.actionId === '' && !b.consumedRoute, fx(name))
    answer(() => true, { fragments: [] })
    const ctx = newContext()
    await navigate(ctx, '/' + name)
    const v = ctx.$application.variables
    assert.ok(check(v), name + ' did not land where it belongs')
    assert.equal(v.mateuNavigating, false, name)
  }
})

test('onMateuNavigate: an entity page with its narrow zone first is painted (the reverted item overview left it blank)', async () => {
  const inc = fx('crud-view-zones')
  const page = inc.fragments[0].component.children[0]
  page.children.unshift({ type: 'ClientSide', metadata: { type: 'EntityHeader', title: 'Ana', subtitle: '', badges: [], facts: [] }, children: [] })
  // no select with options: with one, an EntityHeader page is the GeneralOverview archetype (its switcher)
  const noOptions = (n) => {
    if (Array.isArray(n)) n.forEach(noOptions)
    else if (n && typeof n === 'object') { delete n.options; Object.values(n).forEach(noOptions) }
  }
  noOptions(page)
  routes = []
  answer(byRoute('/zoned-entity'), inc)
  answer(() => true, { fragments: [] })
  const ctx = newContext()
  await navigate(ctx, '/zoned-entity')
  const v = ctx.$application.variables
  assert.equal(v.mateuIop.on, false)
  assert.equal(v.mateuHostContent.length, 2, 'both zones are painted')
  assert.ok(v.mateuPageHeader.showBand, 'and the header band with the entity')
})

test('onMateuNavigate: from one foldout to another, the foldout subtree is re-created', async () => {
  answer(byRoute('/f1'), fx('load-foldout'))
  answer(byRoute('/f2'), fx('crud-view-foldout-booking'))
  answer(() => true, { fragments: [] })
  const ctx = newContext()
  await navigate(ctx, '/f1')
  const first = ctx.$application.variables.mateuFoldout
  assert.ok(first)
  await navigate(ctx, '/f2')
  assert.notEqual(ctx.$application.variables.mateuFoldout, first)
  assert.ok(ctx.$application.variables.mateuFoldout)
})

// ═══ planningGanttEvent ═════════════════════════════════════════════════════════════════════════

test('gantt: a click on a bar selects its task (onTaskSelectionActionId), once, and the user\'s selection is not dropped', async () => {
  // what ganttAtomOf makes of a Gantt: one row per task, the selection action with its parameter
  const atom = { isPlanning: true, isGantt: true, selectActionId: 'selectGanttTask', selectParam: '_clickedTaskId',
    rows: [{ id: 'u1', tasks: [{ id: 'u1' }] }, { id: 'u2', tasks: [{ id: 'u2' }] }] }
  const dispatched = () => calls.filter((c) => c[0] === 'callChain' && c[1] === 'dispatchHostBlockAction').map((c) => c[2])
  const ctx = newContext()
  // a click: oj-gantt's getContextByNode says which bar (row 1, its task 0)
  const gantt = { getContextByNode: () => ({ subId: 'oj-gantt-taskbar', rowIndex: 1, index: 0 }) }
  calls.length = 0
  await new planningGanttEvent().run(ctx, { kind: 'click', event: { currentTarget: gantt, target: {} }, atom })
  assert.deepEqual(dispatched(), [{ actionId: 'selectGanttTask', parameters: { _clickedTaskId: 'u2' }, fromNested: false }])
  // the selectionChanged of the SAME click (JET reports the user's change as 'internal') is not a second action
  await new planningGanttEvent().run(ctx, { kind: 'select', event: { detail: { updatedFrom: 'internal', value: ['u2'] } }, atom })
  assert.equal(dispatched().length, 1)
  // a user selection with a key (keyboard) selects; one with a null key (tasks inline in rows) waits for the click
  calls.length = 0
  await new planningGanttEvent().run(ctx, { kind: 'select', event: { detail: { updatedFrom: 'internal', value: ['u1'] } }, atom })
  await new planningGanttEvent().run(ctx, { kind: 'select', event: { detail: { updatedFrom: 'internal', value: [null] } }, atom })
  // the app setting it is not the user's pick
  await new planningGanttEvent().run(ctx, { kind: 'select', event: { detail: { updatedFrom: 'external', value: ['u2'] } }, atom })
  assert.deepEqual(dispatched().map((c) => c.parameters), [{ _clickedTaskId: 'u1' }])
  // a click on the background or the row axis is no task
  calls.length = 0
  await new planningGanttEvent().run(ctx, { kind: 'click', event: { currentTarget: { getContextByNode: () => null }, target: {} }, atom })
  await new planningGanttEvent().run(ctx, { kind: 'click', event: { currentTarget: { getContextByNode: () => ({ subId: 'oj-gantt-row-label', rowIndex: 0, index: 0 }) }, target: {} }, atom })
  assert.deepEqual(dispatched(), [])
})

test('dispatchHostBlockAction: a welcome secondary CTA (oj-sp-welcome-page says only its id) resolves to its action or route', async () => {
  const dispatch = chain('flows/main/pages/main-start-page-chains/dispatchHostBlockAction.js')
  const ctas = { cta1: { actionId: 'openDashboard', route: '' }, cta2: { actionId: '', route: 'products' } }
  const ctx = newContext()
  ctx.$application.variables.mateuRegistry = { contexts: { [bridge.HOST_ID]: { id: bridge.HOST_ID, tree: { type: 'ServerSide', id: 'w', actions: [{ id: 'openDashboard' }], children: [] } } }, stack: [], shell: null }
  const real = chains.runMateuAction
  delete chains.runMateuAction // recorded, not run: only WHICH action matters here
  calls.length = 0
  try { await new dispatch().run(ctx, { ctaId: 'cta1', ctas }) } finally { chains.runMateuAction = real }
  assert.deepEqual(calls.filter((c) => c[0] === 'callChain').map((c) => [c[1], c[2].actionId]), [['runMateuAction', 'openDashboard']])
  calls.length = 0
  await new dispatch().run(ctx, { ctaId: 'cta2', ctas })
  assert.deepEqual(calls.filter((c) => c[0] === 'event').map((c) => c[1]), ['application:mateuNavigate'])
})

test('F3: a content button whose action nobody on screen claims is inert, as on Vaadin — no 403, no band', async () => {
  const dispatchHost = chain('flows/main/pages/main-start-page-chains/dispatchHostBlockAction.js')
  const dispatchIsland = chain('flows/main/pages/main-start-page-chains/dispatchIslandAction.js')
  const ctx = newContext()
  ctx.$application.variables.mateuRegistry = { contexts: {
    [bridge.HOST_ID]: { id: bridge.HOST_ID, tree: { type: 'ServerSide', id: 'p', actions: [{ id: 'save' }, { id: 'row-*' }], children: [] } },
  }, stack: [], shell: null }
  const real = chains.runMateuAction
  delete chains.runMateuAction
  calls.length = 0
  try {
    await new dispatchHost().run(ctx, { actionId: 'primary' }) // the label's echo of a YAML Button with no action
    await new dispatchIsland().run(ctx, { actionId: 'primary' })
    assert.deepEqual(calls.filter((c) => c[0] === 'callChain'), [], 'nothing sent')
    await new dispatchHost().run(ctx, { actionId: 'save' })
    await new dispatchHost().run(ctx, { actionId: 'row-delete' }) // a wildcard claims it
    assert.deepEqual(calls.filter((c) => c[0] === 'callChain').map((c) => c[2].actionId), ['save', 'row-delete'])
  } finally { chains.runMateuAction = real }
  // the app's action catalogue claims its ids too
  assert.equal(bridge.contentActionIsClaimed({ contexts: {}, shell: { actionCatalogue: [{ id: 'cat' }] } }, 'cat'), true)
  assert.equal(bridge.contentActionIsClaimed({ contexts: {}, shell: null }, 'cat'), false)
  // the header's go-to-parent (the automatic trail's «Loans») and peer arrows are the chrome's own
  for (const id of ['__goToParent', '__peerPrev', '__peerNext', '__notFoundBack']) {
    assert.equal(bridge.contentActionIsClaimed({ contexts: {}, shell: null }, id), true, id)
  }
})

test('N-1: a content button of a form embedded in a drawer/dialog reaches it — the overlay\'s SURFACE claims its actions', async () => {
  const dispatchHost = chain('flows/main/pages/main-start-page-chains/dispatchHostBlockAction.js')
  const dispatchIsland = chain('flows/main/pages/main-start-page-chains/dispatchIslandAction.js')
  // a reflected page with an explicit action list opens a Drawer whose embedded form has its own ServerSide
  const overlay = bridge.buildOverlay({ component: { type: 'ClientSide', metadata: { type: 'Drawer', headerTitle: 'Cancel booking',
    content: { type: 'ServerSide', id: 'cancel-form', serverSideType: 'x.CancelBooking', actions: [{ id: 'confirmCancel' }], children: [] } } } }, bridge.HOST_ID)
  const ctx = newContext()
  ctx.$application.variables.mateuRegistry = { contexts: {
    [bridge.HOST_ID]: { id: bridge.HOST_ID, tree: { type: 'ServerSide', id: 'p', actions: [{ id: 'save' }], children: [] } },
    [overlay.id]: overlay,
  }, stack: [overlay.id], shell: null }
  assert.equal(bridge.contentActionIsClaimed(ctx.$application.variables.mateuRegistry, 'confirmCancel'), true)
  assert.equal(bridge.contentActionIsClaimed(ctx.$application.variables.mateuRegistry, 'nobodys'), false)
  const real = chains.runMateuAction
  delete chains.runMateuAction
  calls.length = 0
  try {
    await new dispatchHost().run(ctx, { actionId: 'confirmCancel' })
    await new dispatchIsland().run(ctx, { actionId: 'confirmCancel' })
    await new dispatchHost().run(ctx, { actionId: 'nobodys' })
    assert.deepEqual(calls.filter((c) => c[0] === 'callChain').map((c) => c[2].actionId), ['confirmCancel', 'confirmCancel'])
  } finally { chains.runMateuAction = real }
})

// ═══ runMateuAction ═══════════════════════════════════════════════════════════════════════════

const act = (ctx, actionId, parameters) => new chains.runMateuAction().run(ctx, { actionId, parameters })

test('runMateuAction: save sends the host state + the form draft, the answer updates state and toasts', async () => {
  answer(byRoute('/person'), fx('load-form'))
  let saved = null
  answer((b) => b.actionId === 'save', (b) => { saved = b; return fx('save-form') })
  const ctx = newContext()
  await navigate(ctx, '/person')
  const host = ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID]
  ctx.$page.variables.mateuDraft = { name: 'Grace', age: 41 }
  await act(ctx, 'save')
  assert.ok(saved, 'the save went out')
  assert.equal(saved.componentState.name, 'Grace', 'the typed draft travels')
  assert.equal(saved.initiatorComponentId, host.tree.id)
  const after = ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID]
  assert.equal(after.state.name, 'Grace')
  assert.equal(ctx.$page.variables.mateuToastText, 'Saved Grace')
  assert.ok(calls.some((c) => c[0] === 'method' && c[1] === '#mateuToast' && c[2] === 'open'))
})

test('runMateuAction: an action answering RunAction search re-runs the listing\'s query — same text, chips, sort and page', async () => {
  const crud = page('pl', 'x.Dictionary', 'Dictionary', [{ type: 'ClientSide', metadata: {
    type: 'Crud', id: 'crud', title: 'Dictionary', searchable: true, pageSize: 10, toolbar: [],
    columns: [{ metadata: { id: 'code', label: 'Code', dataType: 'string' } }],
    filters: [{ metadata: { fieldId: 'integration', label: 'Integration', dataType: 'string' } }],
  } }], { triggers: [{ type: 'OnLoad', actionId: 'search' }] })
  answer(byRoute('/dictionary'), replace(crud))
  const searches = []
  answer(byRoute('/dictionary', 'search'), (b) => { searches.push(b.componentState); return { commands: [], messages: [], fragments: [{
    targetComponentId: 'pl', action: 'Replace', component: null, state: null,
    data: { crud: { page: { pageSize: 10, pageNumber: 2, totalElements: 45, content: [{ _rowNumber: 0, code: 'STD-KING', id: '1' }] } } },
  }] } })
  // ec-demo1's dictionary after «Approve», as it travels: a message and «run search»
  answer((b) => b.actionId === 'action-on-row-approve', () => ({ commands: [
    { targetComponentId: '_list', type: 'RunAction', data: { actionId: 'search', targetComponentId: 'ux___cs_list' } },
  ], messages: [{ variant: 'success', text: '45 approved' }], fragments: [] }))
  const ctx = newContext()
  await navigate(ctx, '/dictionary?page=2&sort=code:descending')
  const v = ctx.$application.variables
  v.mateuLastSearchText = 'king'
  v.mateuFilterValues = { integration: 'MRU01' }
  v.mateuListingSort = [{ field: 'code', direction: 'descending' }]
  searches.length = 0
  await act(ctx, 'action-on-row-approve')
  assert.equal(searches.length, 1, 'the listing searched again after the action')
  const q = searches[0]
  assert.equal(q.page, 2, 'on the page it was on')
  assert.equal(q.size, 10)
  assert.equal(q.searchText, 'king')
  assert.equal(q.integration, 'MRU01', 'with its filter chips')
  assert.deepEqual(q.sort, [{ field: 'code', direction: 'descending' }], 'and its sort')
})

test('runMateuAction: a record opened from a list has the way back to it (a @SplitCrud on one pane)', async () => {
  const list = page('ml', 'x.Mail', 'Inbox', [{ type: 'ClientSide', metadata: {
    type: 'Crud', id: 'crud', title: 'Inbox', pageSize: 10, toolbar: [],
    columns: [{ metadata: { id: 'subject', label: 'Subject', dataType: 'string' } }],
  } }])
  const shell = { type: 'ClientSide', metadata: { type: 'App', title: 'Mail', menu: [{ label: 'Inbox', route: '/mail', path: '/mail' }] } }
  answer(byRoute('/mail'), replace(list, { _route: '' }))
  answer(byRoute('/mail', 'view'), { commands: [{ targetComponentId: 'ml', type: 'PushStateToHistory', data: '/c1' }], messages: [], fragments: [{ targetComponentId: 'ml', component: null, state: { _route: '/c1' }, data: null, action: 'Replace' }] })
  answer((b) => b.route === '/mail/c1', replace(page('ml', 'x.Conversation', 'Holiday calendar')))
  const ctx = newContext()
  await navigate(ctx, '/mail')
  ctx.$application.variables.mateuRegistry.shell = shell.metadata
  await act(ctx, 'view')
  const header = ctx.$application.variables.mateuPageHeader
  assert.equal(header.goToParent, true)
  assert.equal(header.parentRoute, '/mail')
})

test('runMateuAction: a section of a MasterDetailView only emits its event; the reload that follows answers the new route, and it is loaded', async () => {
  const button = (key, primary) => ({ type: 'Button', label: key, actionId: '__md_pick:' + key, buttonStyle: primary ? 'primary' : 'tertiary' })
  const order = (key) => {
    const p = page('md', 'x.Order', 'Order', [], { triggers: [{ type: 'OnCustomEvent', eventName: 'mateu-md:part-selected', actionId: '__md_reload' }], actions: [{ id: '__md_reload' }, { id: '__md_pick:customer' }, { id: '__md_pick:items' }] })
    p.children[0].metadata.toolbar = [button('customer', key === 'customer'), button('items', key === 'items')]
    return p
  }
  answer(byRoute('/md-order'), replace(order('customer'), { _route: '/md-order' }))
  answer((b) => b.route === '/md-order' && b.actionId === '__md_pick:items', { commands: [{ targetComponentId: 'md', type: 'DispatchEvent', data: { eventName: 'mateu-md:part-selected', detail: { key: 'items' } } }], messages: [], fragments: [] })
  answer((b) => b.route === '/md-order' && b.actionId === '__md_reload', { commands: [], messages: [], fragments: [{ targetComponentId: 'md', component: null, state: { _route: '/md-order/__md/items' }, data: null, action: 'Replace' }] })
  let loads = 0
  answer((b) => b.route === '/md-order/__md/items', () => { loads += 1; return replace(order('items')) })
  const ctx = newContext()
  await navigate(ctx, '/md-order')
  const labelOn = () => { const s = ctx.$application.variables.mateuPageHeader.sectionTabs; return s.tabs.find((t) => t.id === s.selected).label }
  assert.equal(labelOn(), 'customer')
  await act(ctx, '__md_pick:items')
  assert.equal(loads, 1, 'the section is loaded, once')
  assert.equal(labelOn(), 'items')
})

test('runMateuAction: a delete answered with the rows left ticks nobody else (Python, .NET, TypeScript)', async () => {
  const crud = page('rl', 'x.Notes', 'Notes', [{ type: 'ClientSide', metadata: {
    type: 'Crud', id: 'crud', title: 'Notes', pageSize: 10, toolbar: [], rowsSelectionEnabled: true,
    columns: [{ metadata: { id: 'text', label: 'Text', dataType: 'string' } }],
  } }], { triggers: [{ type: 'OnLoad', actionId: 'search' }] })
  const rows = (...ids) => ({ commands: [], messages: [], fragments: [{ targetComponentId: 'rl', action: 'Replace', component: null, state: null,
    data: { crud: { page: { pageSize: 10, pageNumber: 0, totalElements: ids.length, content: ids.map((id, i) => ({ _rowNumber: i, id, text: 'Note ' + id })) } } } }] })
  answer(byRoute('/ticked-notes'), replace(crud))
  answer(byRoute('/ticked-notes', 'search'), rows('1', '2', '3'))
  let sent = null
  answer((b) => b.route === '/ticked-notes' && b.actionId === 'delete', (b) => { sent = b.componentState.crud_selected_items; return rows('2', '3') })
  const ctx = newContext()
  await navigate(ctx, '/ticked-notes')
  const v = ctx.$application.variables
  v.mateuListingSelection = { all: false, keys: [0], except: [] }
  await act(ctx, 'delete')
  assert.deepEqual(sent.map((r) => r.id), ['1'])
  assert.deepEqual(v.mateuListingRows.map((r) => r.id), ['2', '3'])
  assert.deepEqual(v.mateuListingSelection, { all: false, keys: [], except: [] }, 'the row that moved up is not ticked')
})

test('runMateuSearch: a sort, a search or the way back to the first page ticks nobody else; the same rows keep theirs', async () => {
  const crud = page('sl', 'x.Notes', 'Notes', [{ type: 'ClientSide', metadata: {
    type: 'Crud', id: 'crud', title: 'Notes', pageSize: 10, toolbar: [], rowsSelectionEnabled: true,
    columns: [{ metadata: { id: 'text', label: 'Text', dataType: 'string' } }],
  } }], { triggers: [{ type: 'OnLoad', actionId: 'search' }] })
  let ids = ['1', '2', '3']
  answer(byRoute('/sorted-notes'), replace(crud))
  answer(byRoute('/sorted-notes', 'search'), () => ({ commands: [], messages: [], fragments: [{ targetComponentId: 'sl', action: 'Replace', component: null, state: null,
    data: { crud: { page: { pageSize: 10, pageNumber: 0, totalElements: 3, content: ids.map((id, i) => ({ _rowNumber: i, id, text: 'Note ' + id })) } } } }] }))
  const ctx = newContext()
  await navigate(ctx, '/sorted-notes')
  const v = ctx.$application.variables
  const search = chains.runMateuSearch || chain('flows/main/pages/main-start-page-chains/runMateuSearch.js')
  v.mateuListingSelection = { all: false, keys: [0], except: [] }
  await new search().run(ctx, { searchText: '', page: 0 })
  assert.deepEqual(v.mateuListingSelection.keys, [0], 'the same rows, where they were')
  ids = ['3', '2', '1']
  await new search().run(ctx, { searchText: '', page: 0 })
  assert.deepEqual(v.mateuListingSelection, { all: false, keys: [], except: [] }, 'sorted: the first row is another one')
})

test('runMateuAction: a LEAVE action (Cancel…) with unsaved changes asks first; «stay» sends nothing', async () => {
  answer(byRoute('/person'), fx('load-form'))
  const cancelled = []
  answer((b) => b.actionId === 'cancel-edit' || b.actionId === 'save', (b) => { cancelled.push(b.actionId); return { fragments: [] } })
  const ctx = newContext()
  await navigate(ctx, '/person')
  ctx.$application.variables.mateuDirty = true
  confirmAnswer = false
  await act(ctx, 'cancel-edit')
  assert.deepEqual(cancelled, [], 'stayed: the Cancel did not go out')
  assert.equal(ctx.$application.variables.mateuDirty, true, 'the edits are still there')
  // a non-leave action is not asked about
  await act(ctx, 'save')
  assert.deepEqual(cancelled, ['save'])
  confirmAnswer = true
  ctx.$application.variables.mateuDirty = true
  await act(ctx, 'cancel-edit')
  assert.deepEqual(cancelled, ['save', 'cancel-edit'], 'left on purpose: the Cancel ran')
  assert.equal(ctx.$application.variables.mateuDirty, false)
  // clean: no question at all
  confirmAnswer = false
  await act(ctx, 'cancel-edit')
  assert.deepEqual(cancelled, ['save', 'cancel-edit', 'cancel-edit'])
})

test('mateuFieldEdited: ONE dirty rule with Vaadin — only a form that asks before it is left; a drawer form by its own flag', async () => {
  answer(byRoute('/tracked'), replace(page('pt', 'x.Edit', 'Edit')))
  answer(byRoute('/plain'), replace(page('pp', 'x.Filters', 'Filters')))
  const typed = { detail: { value: 'Ana X', updatedFrom: 'internal' } }
  const ctx = newContext()
  await navigate(ctx, '/plain')
  await new chains.mateuFieldEdited().run(ctx, { fieldId: 'q', event: typed })
  assert.equal(ctx.$application.variables.mateuDirty, false, 'a form that does not ask: no unsaved changes')
  assert.equal(ctx.$page.variables.mateuDraft.q, 'Ana X', 'the draft is written all the same')
  await navigate(ctx, '/tracked')
  const reg = ctx.$application.variables.mateuRegistry
  reg.contexts[bridge.HOST_ID].tree.confirmOnNavigationIfDirty = true
  await new chains.mateuFieldEdited().run(ctx, { fieldId: 'nombre', event: typed })
  assert.equal(ctx.$application.variables.mateuDirty, true)
  // a drawer open over it: its OWN flag decides, and the edit lands in ITS scope (its registry
  // context), never in the page's
  ctx.$application.variables.mateuDirty = false
  ctx.$application.variables.mateuRegistry = { ...reg, stack: ['dr'], contexts: { ...reg.contexts, dr: { tree: { type: 'ServerSide', actions: [], children: [] } } } }
  ctx.$application.variables.mateuDrawerOpen = true
  await new chains.mateuFieldEdited().run(ctx, { fieldId: 'nombre', event: typed })
  assert.equal(ctx.$application.variables.mateuDirty, false)
  assert.equal(!!ctx.$application.variables.mateuRegistry.contexts.dr.dirty, false, 'a drawer form that does not ask')
  ctx.$application.variables.mateuRegistry.contexts.dr.tree.confirmOnNavigationIfDirty = true
  await new chains.mateuFieldEdited().run(ctx, { fieldId: 'nombre', event: typed })
  assert.equal(ctx.$application.variables.mateuDirty, false, 'the page behind stays clean')
  assert.equal(ctx.$application.variables.mateuRegistry.contexts.dr.dirty, true, 'the drawer holds the unsaved changes')
  assert.equal(bridge.hasUnsavedChanges(ctx.$application.variables), true)
  ctx.$application.variables.mateuDrawerOpen = false
})

test('R-7: edits typed on a page survive an overlay opened over them; a server MarkAsDirty counts; MarkAsClean clears', async () => {
  answer(byRoute('/tracked'), replace(page('pt', 'x.Edit', 'Edit', [], { actions: [{ id: 'pick' }, { id: 'recalc' }, { id: 'touch' }, { id: 'save' }] })))
  answer((b) => b.actionId === 'pick', crudDrawerOpen())
  answer((b) => b.actionId === 'recalc', { commands: [], messages: [], fragments: [] })
  answer((b) => b.actionId === 'touch', { commands: [{ type: 'MarkAsDirty', targetComponentId: '', data: null }], messages: [], fragments: [] })
  answer((b) => b.actionId === 'save', { commands: [{ type: 'MarkAsClean', targetComponentId: '', data: null }], messages: [], fragments: [] })
  const ctx = newContext()
  ctx.$page.variables.mateuModalOpen = false
  await navigate(ctx, '/tracked')
  ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].tree.confirmOnNavigationIfDirty = true
  await new chains.mateuFieldEdited().run(ctx, { fieldId: 'nombre', event: { detail: { value: 'Ana', updatedFrom: 'internal' } } })
  assert.equal(ctx.$application.variables.mateuDirty, true)
  // a lookup dialog / drawer over the page: the draft stays, so do the unsaved changes
  await act(ctx, 'pick')
  assert.equal(ctx.$application.variables.mateuDrawerOpen, true)
  assert.equal(ctx.$page.variables.mateuDraft.nombre, 'Ana', 'the typed value is still in the draft')
  assert.equal(ctx.$application.variables.mateuDirty, true, 'opening an overlay is no save')
  assert.equal(bridge.hasUnsavedChanges(ctx.$application.variables), true)
  // the pure rule
  assert.equal(bridge.pageDirtyAfterAction({ wasDirty: true, draft: {} }), false, 'what was typed went with the action')
  assert.equal(bridge.pageDirtyAfterAction({ wasDirty: true, draft: { a: 1 }, replaced: true }), false, 'another page')
  assert.equal(bridge.pageDirtyAfterAction({ wasDirty: true, draft: { a: 1 }, hostBefore: { cleaned: 1 }, hostAfter: { cleaned: 2 } }), false, 'MarkAsClean')
  assert.equal(bridge.pageDirtyAfterAction({ wasDirty: true, draft: { a: 1 }, hostBefore: { cleaned: 1 }, hostAfter: { cleaned: 1 } }), true)
  // the server says the page has unsaved changes
  ctx.$application.variables.mateuDrawerOpen = false
  ctx.$application.variables.mateuRegistry = { ...ctx.$application.variables.mateuRegistry, stack: [] }
  ctx.$application.variables.mateuDirty = false
  ctx.$page.variables.mateuDraft = {}
  await act(ctx, 'touch')
  assert.equal(bridge.hasUnsavedChanges(ctx.$application.variables), true, 'MarkAsDirty from the server counts')
  await act(ctx, 'save')
  assert.equal(bridge.hasUnsavedChanges(ctx.$application.variables), false, 'MarkAsClean clears it')
})

test('N-2: an overlay the server closes (CloseModal) leaves the page\'s typed values and its unsaved changes', async () => {
  const dialogOpen = { commands: [], messages: [], fragments: [{ targetComponentId: '', action: 'Add', state: {}, data: null, component: {
    type: 'ClientSide', id: 'dlg', metadata: { type: 'Drawer', headerTitle: 'Note', position: 'end',
      content: { type: 'ServerSide', id: 'n2-form', serverSideType: 'x.Note', route: '/n2', actions: [{ id: 'n2Done' }], triggers: [], rules: [], validations: [],
        children: [{ type: 'ClientSide', metadata: { type: 'FormField', fieldId: 'note', label: 'Note', dataType: 'string' } }] } },
    children: [] } }] }
  answer(byRoute('/n2-tracked'), replace(page('pn2', 'x.Edit2', 'Edit', [], { actions: [{ id: 'n2Open' }, { id: 'n2Save' }] })))
  answer((b) => b.actionId === 'n2Open', dialogOpen)
  answer((b) => b.actionId === 'n2Done', { commands: [{ type: 'CloseModal', targetComponentId: '', data: null }], messages: [], fragments: [] })
  const sentSaves = () => sent.filter((s) => s.body && s.body.actionId === 'n2Save')
  answer((b) => b.actionId === 'n2Save', { commands: [], messages: [], fragments: [] })
  const ctx = newContext()
  ctx.$page.variables.mateuModalOpen = false
  await navigate(ctx, '/n2-tracked')
  ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].tree.confirmOnNavigationIfDirty = true
  await new chains.mateuFieldEdited().run(ctx, { fieldId: 'nombre', event: { detail: { value: 'Ana', updatedFrom: 'internal' } } })
  await act(ctx, 'n2Open')
  assert.equal(ctx.$application.variables.mateuDrawerOpen, true)
  await act(ctx, 'n2Done')
  assert.equal((ctx.$application.variables.mateuRegistry.stack || []).length, 0, 'the overlay is closed')
  assert.equal(ctx.$page.variables.mateuDraft.nombre, 'Ana', 'the typed value is still in the draft')
  assert.equal(ctx.$application.variables.mateuDirty, true, 'still unsaved')
  assert.equal(bridge.hasUnsavedChanges(ctx.$application.variables), true)
  // and the next Save sends it
  await act(ctx, 'n2Save')
  assert.equal(sentSaves().at(-1).body.componentState.nombre, 'Ana')
})

test('N-4: a browser-run flow\'s Navigate asks when the unsaved changes are the user\'s own typing', async () => {
  answer(byRoute('/n4-edit'), replace(page('pn4', 'x.Edit4', 'Edit', [text('x')], { actions: [
    { id: 'goList', commands: [{ type: 'NavigateTo', data: '/n4-list' }] }] })))
  const ctx = newContext()
  await navigate(ctx, '/n4-edit')
  ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].tree.confirmOnNavigationIfDirty = true
  await new chains.mateuFieldEdited().run(ctx, { fieldId: 'nombre', event: { detail: { value: 'Ana', updatedFrom: 'internal' } } })
  assert.equal(ctx.$application.variables.mateuDirty, true)
  const navs = () => calls.filter((c) => c[0] === 'event' && c[1] === 'application:mateuNavigate')
  const asked = []
  const realConfirm = win.confirm
  win.confirm = (t) => { asked.push(t); return confirmAnswer }
  try {
    confirmAnswer = false
    const navsBefore = navs().length
    await act(ctx, 'goList')
    assert.equal(asked.length, 1, 'it asked')
    assert.equal(navs().length, navsBefore, '«stay» navigates nowhere')
    assert.equal(ctx.$page.variables.mateuDraft.nombre, 'Ana', '«stay» keeps what was typed')
    assert.equal(bridge.hasUnsavedChanges(ctx.$application.variables), true)
    confirmAnswer = true
    await act(ctx, 'goList')
    assert.equal(asked.length, 2)
    assert.deepEqual(navs().at(-1)[2], { route: '/n4-list', force: true, staleNotices: [] })
  } finally { win.confirm = realConfirm; confirmAnswer = true }
})

// ── the crud's create/edit DRAWER (CrudDrawerBuilder): its form sits in metadata.content ───────────
const crudDrawerOpen = () => ({
  commands: [], messages: [],
  fragments: [{ targetComponentId: '', action: 'Add', state: {}, data: null, component: {
    type: 'ClientSide', id: 'fieldId', metadata: { type: 'Drawer', headerTitle: 'Edit', position: 'end', initialData: { name: 'Ana' },
      // the server's shape: the crud form as its own ServerSide, marked like the routed /edit page
      content: { type: 'ServerSide', id: 'crud-drawer-form', serverSideType: 'x.Editor', route: '/people', confirmOnNavigationIfDirty: true,
        initialData: { name: 'Ana' }, actions: [{ id: 'save' }, { id: 'cancel-edit' }], triggers: [], rules: [], validations: [],
        children: [{ type: 'ClientSide', metadata: { type: 'FormField', fieldId: 'name', label: 'Name', dataType: 'string' } }] } },
    children: [] } }],
})
const openCrudDrawer = async () => {
  answer(byRoute('/people'), replace(page('pl', 'x.People', 'People')))
  answer(byRoute('/home'), replace(page('ph', 'x.Home', 'Home')))
  answer((b) => b.actionId === 'edit', crudDrawerOpen())
  const ctx = newContext()
  ctx.$page.variables.mateuModalOpen = false
  await navigate(ctx, '/home')
  await navigate(ctx, '/people')
  await act(ctx, 'edit')
  assert.equal(ctx.$application.variables.mateuDrawerOpen, true, 'the drawer is open')
  return ctx
}
const typeInDrawer = (ctx) => new chains.mateuFieldEdited().run(ctx, { fieldId: 'name', event: { detail: { value: 'Ana X', updatedFrom: 'internal' } } })
const popTo = (ctx, route) => { setUrl(route); return new chains.onMateuNavigate().run(ctx, { event: { detail: { currentId: route } }, fromUrl: true }) }

test('crud drawer: an edit in its form (metadata.content) marks the DRAWER\'s scope dirty', async () => {
  const ctx = await openCrudDrawer()
  await typeInDrawer(ctx)
  const reg = ctx.$application.variables.mateuRegistry
  assert.equal(reg.contexts[reg.stack[0]].dirty, true)
  assert.equal(ctx.$application.variables.mateuDirty, false, 'the listing behind has nothing unsaved')
  assert.equal(ctx.$page.variables.mateuDrawerDraft.name, 'Ana X')
})

test('crud drawer: the browser\'s Back with unsaved drawer edits asks; staying keeps the drawer, what was typed and the URL', async () => {
  const ctx = await openCrudDrawer()
  await typeInDrawer(ctx)
  confirmAnswer = false
  const before = sent.length
  calls.length = 0
  await popTo(ctx, '/home')
  assert.equal(sent.length, before, 'nothing was loaded')
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/people')
  // PUSHED back (the web's rule): replacing would overwrite /home's entry and the next Back would leave the app
  assert.ok(historyLog.some(([k, u]) => k === 'push' && /people$/.test(u)), 'the address goes back to /people')
  assert.equal(ctx.$application.variables.mateuDrawerOpen, true, 'the drawer stays')
  assert.equal(ctx.$application.variables.mateuRegistry.stack.length, 1)
  assert.equal(ctx.$page.variables.mateuDrawerDraft.name, 'Ana X', 'with what was typed')
  assert.ok(!calls.some((c) => c[0] === 'event' && c[1] === 'application:mateuOverlaysClosed'))
})

test('crud drawer: accepting the question discards the edits and CLOSES the drawer before the new page loads', async () => {
  const ctx = await openCrudDrawer()
  await typeInDrawer(ctx)
  confirmAnswer = true
  calls.length = 0
  await popTo(ctx, '/home')
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/home')
  assert.equal(ctx.$application.variables.mateuDrawerOpen, false, 'no orphaned drawer over the new page')
  assert.deepEqual(ctx.$application.variables.mateuRegistry.stack, [])
  assert.equal(bridge.hasUnsavedChanges(ctx.$application.variables), false)
  assert.ok(calls.some((c) => c[0] === 'event' && c[1] === 'application:mateuOverlaysClosed'), 'the content page drops its overlay state')
})

test('crud drawer: a navigation with nothing unsaved asks nothing and closes the drawer too (menu, link, NavigateTo)', async () => {
  const ctx = await openCrudDrawer()
  confirmAnswer = false // a question would stop it
  await navigate(ctx, '/home')
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/home')
  assert.equal(ctx.$application.variables.mateuDrawerOpen, false)
  assert.deepEqual(ctx.$application.variables.mateuRegistry.stack, [])
})

test('mateuOverlaysClosed: the content page drops the drawer draft, its pending banner, and closes its dialogs', async () => {
  const ctx = newContext()
  Object.assign(ctx.$page.variables, { mateuDrawerDraft: { a: 1 }, mateuDrawerLeaving: { kind: 'close' }, mateuDrawerState: 'maximized', mateuModalOpen: true, mateuPickerOpen: true })
  calls.length = 0
  await new chains.mateuOverlaysClosed().run(ctx)
  assert.deepEqual(ctx.$page.variables.mateuDrawerDraft, {})
  assert.equal(ctx.$page.variables.mateuDrawerLeaving, null)
  assert.equal(ctx.$page.variables.mateuDrawerState, 'auto')
  assert.equal(ctx.$page.variables.mateuModalOpen, false)
  assert.equal(ctx.$page.variables.mateuPickerOpen, false)
  assert.ok(calls.some((c) => c[0] === 'method' && c[1] === '#mateuModal' && c[2] === 'close'))
  assert.ok(calls.some((c) => c[0] === 'method' && c[1] === '#mateuPicker' && c[2] === 'close'))
})

test('islandFieldEdited and an island input through hostInputChanged: dirty only when the island asks before it is left', async () => {
  const ctx = newContext()
  const typed = { detail: { value: 'x', updatedFrom: 'internal' } }
  ctx.$application.variables.mateuIslandId = 'isl'
  ctx.$application.variables.mateuRegistry = { stack: [], contexts: { isl: { tree: { type: 'ServerSide', actions: [], children: [] } } } }
  await new chains.islandFieldEdited().run(ctx, { fieldId: 'a', event: typed })
  await new chains.hostInputChanged().run(ctx, { fieldId: 'a', event: typed, fromNested: true })
  assert.equal(ctx.$application.variables.mateuDirty, false)
  assert.equal(ctx.$page.variables.mateuIslandDraft.a, 'x')
  ctx.$application.variables.mateuRegistry.contexts.isl.tree.children = [{ type: 'ServerSide', confirmOnNavigationIfDirty: true, children: [] }]
  await new chains.islandFieldEdited().run(ctx, { fieldId: 'a', event: typed })
  assert.equal(ctx.$application.variables.mateuDirty, true)
  ctx.$application.variables.mateuDirty = false
  await new chains.hostInputChanged().run(ctx, { fieldId: 'a', event: typed, fromNested: true })
  assert.equal(ctx.$application.variables.mateuDirty, true)
})

test('runMateuAction: a wizard\'s Back (step navigation) does not ask about unsaved changes; its Cancel does', async () => {
  answer(byRoute('/wizard'), replace(page('pw', 'x.Wizard', 'Wizard', [], { actions: [{ id: 'next' }, { id: 'skip' }, { id: '*' }] })))
  const went = []
  answer((b) => b.actionId === 'back' || b.actionId === 'cancel', (b) => { went.push(b.actionId); return { fragments: [] } })
  const ctx = newContext()
  await navigate(ctx, '/wizard')
  ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].tree.confirmOnNavigationIfDirty = true
  ctx.$application.variables.mateuDirty = true
  confirmAnswer = false
  await act(ctx, 'back')
  assert.deepEqual(went, ['back'], 'stepped back without a question')
  ctx.$application.variables.mateuDirty = true
  await act(ctx, 'cancel')
  assert.deepEqual(went, ['back'], 'the wizard\'s Cancel leaves: asked, and the user stayed')
})

test('hostInputChanged: editing a host form that asks before it is left (@ConfirmOnNavigationIfDirty) leaves unsaved changes; a search box elsewhere does not', async () => {
  answer(byRoute('/tracked'), replace(page('pt', 'x.Edit', 'Edit', [], {}), {}))
  answer(byRoute('/plain'), replace(page('pp', 'x.Search', 'Search', [], {}), {}))
  const ctx = newContext()
  await navigate(ctx, '/tracked')
  // the wire flag on the host's ServerSide (crud edit views carry it)
  ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].tree.confirmOnNavigationIfDirty = true
  const typed = { detail: { value: 'Ana X', updatedFrom: 'internal' } }
  await new chains.hostInputChanged().run(ctx, { event: typed, fieldId: 'nombre' })
  assert.equal(ctx.$application.variables.mateuDirty, true)
  assert.equal(ctx.$page.variables.mateuDraft.nombre, 'Ana X')
  ctx.$application.variables.mateuDirty = false
  await navigate(ctx, '/plain')
  await new chains.hostInputChanged().run(ctx, { event: typed, fieldId: 'q' })
  assert.equal(ctx.$application.variables.mateuDirty, false)
})

test('runMateuAction: a failed action records a retry of the ACTION and rethrows', async () => {
  const ctx = await bootShell()
  answer(byRoute('/person'), fx('load-form'))
  answer((b) => b.actionId === 'save', { status: 500 })
  await navigate(ctx, '/person')
  await assert.rejects(act(ctx, 'save', { x: 1 }))
  assert.deepEqual(bridge.takeLastRetry(), { kind: 'action', actionId: 'save', parameters: { x: 1 } })
  assert.ok(ctx.$application.variables.mateuLastError)
})

test('runMateuAction: the action id falls back to the pressed control\'s data-action-id; none → nothing', async () => {
  answer(byRoute('/person'), fx('load-form'))
  let seen = null
  answer((b) => b.actionId === 'reset', (b) => { seen = b; return { fragments: [] } })
  const ctx = newContext()
  await navigate(ctx, '/person')
  const button = doc.createElement('oj-button')
  button.setAttribute('data-action-id', 'reset')
  await new chains.runMateuAction().run(ctx, { event: { target: button } })
  assert.ok(seen, 'the dataset id was dispatched')
  const before = sent.length
  await new chains.runMateuAction().run(ctx, {})
  assert.equal(sent.length, before)
})

test('runMateuAction: header affordances navigate without the server (parent, peers, not-found back)', async () => {
  // the shell (wired by loadMateuShell in an earlier test, ONCE per page, like VB) hears the
  // navigation-requested these dispatch and runs onMateuNavigate with the route
  answer((b) => b.actionId === '', (b) => replace(page('p' + b.route, 'x.P', 'At ' + b.route)))
  const ctx = newContext()
  ctx.$application.variables.mateuPageHeader = { parentRoute: '/customers', prevRoute: '/customers/1', nextRoute: '' }
  ctx.$application.variables.mateuNotFound = { backRoute: '/home' }
  for (const id of ['__goToParent', '__peerPrev', '__peerNext', '__notFoundBack']) {
    await act(ctx, id) // a side without a route (__peerNext here) does nothing
    await settle()
  }
  const asked = calls.filter((c) => c[0] === 'callChain' && c[1] === 'onMateuNavigate').map((c) => c[2].event.detail.route)
  assert.deepEqual(asked, ['/customers', '/customers/1', '/home'])
  assert.ok(sent.every((s) => s.body.actionId === ''), 'only navigations: no Mateu action went out')
})

test('runMateuAction: a toolbar action that needs selected rows says so instead of leaving', async () => {
  const crud = page('pl', 'x.Products', 'Products', [{ type: 'ClientSide', metadata: {
    type: 'Crud', id: 'crud', title: 'Products', rowsSelectionEnabled: true, toolbar: [{ id: 'del', actionId: 'delete', label: 'Delete', rowsSelectedRequired: true }],
    columns: [{ metadata: { id: 'name', label: 'Name' } }],
  } }], { actions: [{ id: 'delete', rowsSelectedRequired: true }] })
  answer(byRoute('/products'), replace(crud))
  const ctx = newContext()
  await navigate(ctx, '/products')
  const before = sent.length
  await act(ctx, 'delete')
  assert.equal(sent.length, before, 'nothing went out')
  assert.equal(ctx.$page.variables.mateuToastText, bridge.chromeText('selectRowsFirst'))
})

test('runMateuAction: a Drawer answer opens the drawer; CloseModal closes it and its event refreshes the host', async () => {
  const crud = page('pl', 'x.Products', 'Products', [{ type: 'ClientSide', metadata: {
    type: 'Crud', id: 'crud', title: 'Products', toolbar: [], columns: [{ metadata: { id: 'name', label: 'Name' } }],
  } }], { triggers: [{ type: 'OnCustomEvent', eventName: 'saved', actionId: 'search' }] })
  answer(byRoute('/products'), replace(crud))
  answer((b) => b.actionId === 'new', fx('open-drawer'))
  answer((b) => b.actionId === 'create', { commands: [{ type: 'CloseModal', data: { eventName: 'saved' } }], messages: [], fragments: [] })
  let refreshed = 0
  answer((b) => b.actionId === 'search', () => { refreshed++; return { fragments: [] } })
  const ctx = newContext()
  await navigate(ctx, '/products')
  await act(ctx, 'new')
  assert.equal(ctx.$application.variables.mateuDrawerOpen, true)
  assert.ok(ctx.$application.variables.mateuDrawer, 'the drawer projection is bound')
  await act(ctx, 'create')
  assert.ok(!ctx.$application.variables.mateuDrawerOpen, 'closed')
  assert.equal(refreshed, 1, 'the listing subscribed to the event searched again')
})

test('runMateuAction: a host route-flip (state-only _route) loads the inner route and pushes its URL', async () => {
  const listing = page('m1', 'x.Crud', 'Bookings', [text('list')], { route: '/bookings' })
  answer(byRoute('/bookings'), replace(listing, { _route: '/list' }))
  answer((b) => b.actionId === 'view', { commands: [{ type: 'PushStateToHistory', data: '/42' }], messages: [], fragments: [
    { targetComponentId: 'm1', action: 'Replace', component: null, state: { _route: '/42' } }] })
  let detailLoad = null
  answer((b) => b.route === '/bookings/42' && b.actionId === '', (b) => { detailLoad = b; return replace(page('d42', 'x.Booking', 'Booking 42'), {}, 'm1') })
  const ctx = newContext()
  await navigate(ctx, '/bookings')
  await act(ctx, 'view', { id: 42 })
  assert.ok(detailLoad, 'the inner route was loaded')
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/bookings/42')
  assert.ok(historyLog.some(([k, u]) => k === 'push' && /bookings\/42$/.test(u)), 'the detail is addressable')
  // Back is compared with what is ON SCREEN: kept at the listing's route, Back changed the URL and nothing else
  assert.equal(win.__mateuLoadedFull, '/bookings/42')
  await navigate(ctx, '/bookings', { fromUrl: true })
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/bookings')
  assert.match(JSON.stringify(ctx.$application.variables.mateuHostContent), /list/, 'the listing is back')
})

test('runMateuAction: a selection in place (PushStateToHistory on the same route) is a history entry', async () => {
  const p = page('ap', 'x.Approvals', 'Approvals', [text('queue')], { route: '/approvals' })
  answer(byRoute('/approvals'), replace(p))
  answer((b) => b.actionId === 'view', (b) => Object.assign(replace(p), { commands: [{ type: 'PushStateToHistory', data: '/approvals?item=' + b.parameters.id }] }))
  const ctx = newContext()
  await navigate(ctx, '/approvals')
  const before = historyLog.length
  await act(ctx, 'view', { id: '2' })
  assert.equal(win.__mateuLoadedFull, '/approvals?item=2')
  assert.equal(ctx.$application.variables.mateuSelectedRoute, '/approvals')
  await act(ctx, 'view', { id: '3' })
  assert.equal(win.__mateuLoadedFull, '/approvals?item=3')
  assert.ok(historyLog.length >= before)
})

test('runMateuAction: an error message goes to the shell notification banner, not to the toast', async () => {
  answer(byRoute('/person'), fx('load-form'))
  answer((b) => b.actionId === 'save', { commands: [], fragments: [], messages: [{ variant: 'error', title: 'No', text: 'Rate missing', duration: 0 }] })
  const ctx = newContext()
  await navigate(ctx, '/person')
  ctx.$page.variables.mateuDraft = { name: 'typed' }
  await act(ctx, 'save')
  const n = calls.find((c) => c[0] === 'notification')
  assert.ok(n, 'a notification event')
  assert.match(JSON.stringify(n[1]), /Rate missing/)
  assert.deepEqual(ctx.$page.variables.mateuDraft, { name: 'typed' }, 'a messages-only answer keeps what the user typed')
})

test('runMateuAction: a confirmation with no texts of its own names the clicked row, and a delete is destructive', async () => {
  const p = page('pq', 'x.Rows', 'Rows', [text('rows')], { actions: [{ id: 'action-on-row-delete', confirmationRequired: true }] })
  answer(byRoute('/rows'), replace(p))
  const ctx = newContext()
  await navigate(ctx, '/rows')
  confirmAnswer = false
  await act(ctx, 'action-on-row-delete', { _clickedRow: { id: 7, name: 'Ann' } })
  const asked = ctx.$page.variables.mateuConfirm
  assert.deepEqual([asked.title, asked.message, asked.confirmText, asked.denyText, asked.destructive],
    ['Delete', '“Ann” will be deleted. This cannot be undone.', 'Delete', 'Cancel', true])
  confirmAnswer = true
})

test('runMateuAction: confirmationRequired asks first — No sends nothing, Yes sends it', async () => {
  const p = page('pc', 'x.Danger', 'Danger zone', [text('careful')], { actions: [
    { id: 'purge', confirmationRequired: true, confirmationTexts: { title: 'Purge?', message: 'All rows go', confirmationText: 'Purge', denialText: 'Keep' } }] })
  answer(byRoute('/danger'), replace(p))
  let purged = 0
  answer((b) => b.actionId === 'purge', () => { purged++; return { fragments: [], messages: [{ variant: 'success', text: 'Purged' }] } })
  const ctx = newContext()
  await navigate(ctx, '/danger')
  confirmAnswer = false
  await act(ctx, 'purge')
  assert.equal(purged, 0, 'No: nothing went out')
  assert.equal(ctx.$page.variables.mateuConfirm.title, 'Purge?')
  assert.equal(ctx.$page.variables.mateuConfirm.confirmText, 'Purge')
  confirmAnswer = true
  await act(ctx, 'purge')
  assert.equal(purged, 1)
  assert.equal(ctx.$page.variables.mateuToastText, 'Purged')
})

test('runMateuAction: a wizard\'s next with its required fields empty marks them and does not leave', async () => {
  answer(byRoute('/wizard'), fx('load-wizard'))
  let nexts = 0
  answer((b) => b.actionId === 'next', () => { nexts++; return { fragments: [] } })
  const ctx = newContext()
  await navigate(ctx, '/wizard')
  const v = ctx.$application.variables
  assert.ok(v.mateuWizard, 'the wizard projection is bound')
  assert.equal(v.mateuWizardForwardId, 'next')
  assert.equal(v.mateuWizardShownStep, '', 'a fresh entry starts by the guided process overview')
  await act(ctx, 'next')
  assert.equal(nexts, 0, 'the empty required fields stop it in the browser')
  ctx.$page.variables.mateuDraft = { name: 'Ada', email: 'ada@example.com' }
  await act(ctx, 'next')
  assert.equal(nexts, 1)
})

test('runMateuAction returns how it ended: ok, error, or cancelled when nothing ran', async () => {
  const p = page('po', 'x.Outcomes', 'Outcomes', [text('x')], { actions: [
    { id: 'save' }, { id: 'warn' }, { id: 'refuse' }, { id: 'purge', confirmationRequired: true }, { id: 'scan', sse: true },
    { id: 'goHome', commands: [{ type: 'NavigateTo', data: '/home' }] },
    { id: 'later', commands: [{ type: 'SomethingNewer', data: { v: 1, steps: [{ type: 'RunAction', actionId: 'save' }, { type: 'Navigate', route: 'orders' }] } }] }] })
  answer(byRoute('/outcomes'), replace(p))
  const says = (...variants) => ({ fragments: [], commands: [], messages: variants.map((variant) => ({ variant, text: variant })) })
  answer((b) => b.actionId === 'save', says('success'))
  answer((b) => b.actionId === 'warn', says('warning'))
  answer((b) => b.actionId === 'refuse', says('success', 'error'))
  let stream = [says('info'), says('success')]
  answer((b) => b.actionId === 'scan', () => ({ __sse: stream }))
  const ctx = newContext()
  await navigate(ctx, '/outcomes')
  const run = (actionId) => new chains.runMateuAction().run(ctx, { actionId })
  assert.equal(await run('save'), 'ok')
  assert.equal(await run('warn'), 'ok', 'a warning is not a failure')
  assert.equal(await run('refuse'), 'error', 'one error among its messages is')
  confirmAnswer = false
  assert.equal(await run('purge'), 'cancelled', '«No» is not a failure')
  confirmAnswer = true
  assert.equal(await run('scan'), 'ok')
  stream = [says('info'), says('error'), says('success')]
  assert.equal(await run('scan'), 'error', 'an error anywhere in the stream')
  stream = [{ fragments: [], messages: [], commands: [{ type: 'StepUpRequired', data: { challenge: 'C' } }] }]
  assert.equal(await run('scan'), 'error', 'a stream asks for no step-up: the action did not run')
  assert.equal(await run('goHome'), 'ok')
  // two presses: the second is dropped while the first is in flight
  assert.deepEqual(await Promise.all([run('save'), run('save')]), ['ok', 'cancelled'])
  // a command this version does not know does nothing at all, not even a part of it
  const before = sent.length
  const navs = () => calls.filter((c) => c[0] === 'event' && c[1] === 'application:mateuNavigate').length
  const navsBefore = navs()
  await run('later')
  assert.deepEqual([sent.length, navs()], [before, navsBefore])
})

test('runMateuAction: a refusal before sending is an error', async () => {
  answer(byRoute('/wizard'), fx('load-wizard'))
  const ctx = newContext()
  await navigate(ctx, '/wizard')
  assert.equal(await new chains.runMateuAction().run(ctx, { actionId: 'next' }), 'error', 'its required fields are empty')
})

test('runMateuAction: an answer that comes when its screen is gone is cancelled', async () => {
  const slow = page('pslow', 'x.Slow', 'Slow', [text('x')], { actions: [{ id: 'save' }] })
  answer(byRoute('/slow'), replace(slow))
  answer(byRoute('/other'), replace(page('pother', 'x.Other', 'Other', [text('y')])))
  let release
  answer((b) => b.actionId === 'save', () => new Promise((r) => { release = () => r({ fragments: [], messages: [], commands: [] }) }))
  const ctx = newContext()
  ctx.$application.constants.mateuBaseUrl = location.origin // a backend of another origin is tied to no screen
  await navigate(ctx, '/slow')
  const running = new chains.runMateuAction().run(ctx, { actionId: 'save' })
  await settle()
  await navigate(ctx, '/other')
  release()
  assert.equal(await running, 'cancelled')
  assert.equal(ctx.$application.variables.mateuHostTitle, 'Other')
})

test('runMateuIslandAction returns how it ended', async () => {
  serveIsland()
  let messages = []
  answer((b) => b.actionId === 'note', () => ({ fragments: [], commands: [], messages }))
  const ctx = newContext()
  await navigate(ctx, '/island-host')
  const run = () => new chains.runMateuIslandAction().run(ctx, { actionId: 'note' })
  assert.equal(await run(), 'ok')
  messages = [{ variant: 'error', text: 'No' }]
  assert.equal(await run(), 'error')
})

test('runMateuAction: a flow the page declares runs in the browser, with no server round trip', async () => {
  const p = page('pf', 'x.Flows', 'Flows', [text('x')], { actions: [
    { id: 'goHome', commands: [{ type: 'NavigateTo', data: '/home' }] }] })
  answer(byRoute('/flows'), replace(p))
  const ctx = newContext()
  await navigate(ctx, '/flows')
  const before = sent.length
  await act(ctx, 'goHome')
  assert.equal(sent.length, before, 'no request')
  const nav = calls.find((c) => c[0] === 'event' && c[1] === 'application:mateuNavigate')
  assert.deepEqual(nav[2], { route: '/home', force: true, staleNotices: [] }, 'a NavigateTo forces the shell to the route')
})

test('runMateuAction: a flow that marks the page dirty asks before its Navigate leaves (W-3, as on Vaadin)', async () => {
  const p = page('pd', 'x.Flows', 'Flows', [text('x')], { actions: [
    { id: 'localFlow', commands: [{ type: 'MarkAsDirty' }, { type: 'NavigateTo', data: '/fluent-counter' }] }] })
  answer(byRoute('/dirty-flow'), replace(p))
  const ctx = newContext()
  await navigate(ctx, '/dirty-flow')
  const before = sent.length
  const navs = () => calls.filter((c) => c[0] === 'event' && c[1] === 'application:mateuNavigate')
  const asked = []
  const realConfirm = win.confirm
  win.confirm = (text) => { asked.push(text); return confirmAnswer }
  try {
    confirmAnswer = false
    const navsBefore = navs().length
    await act(ctx, 'localFlow')
    assert.equal(asked.length, 1, 'it asked')
    assert.equal(navs().length, navsBefore, '«stay» navigates nowhere')
    assert.equal(bridge.hasUnsavedChanges(ctx.$application.variables), true, 'the page stays dirty')
    confirmAnswer = true
    await act(ctx, 'localFlow')
    assert.equal(asked.length, 2)
    assert.deepEqual(navs().at(-1)[2], { route: '/fluent-counter', force: true, staleNotices: [] }, 'confirmed: it leaves')
    assert.equal(bridge.hasUnsavedChanges(ctx.$application.variables), false, 'the discarded changes ask no more')
    assert.equal(sent.length, before, 'no server round trip')
  } finally { win.confirm = realConfirm; confirmAnswer = true }
})

test('runMateuAction: a server NavigateTo never asks, even with unsaved changes (the server decided)', async () => {
  answer(byRoute('/person'), fx('load-form'))
  answer((b) => b.actionId === 'save', { commands: [{ type: 'MarkAsDirty' }, { type: 'NavigateTo', data: '/home' }], fragments: [], messages: [] })
  const ctx = newContext()
  await navigate(ctx, '/person')
  const realConfirm = win.confirm
  let asked = 0
  win.confirm = () => { asked++; return false }
  try {
    await act(ctx, 'save')
    assert.equal(asked, 0)
    const nav = calls.filter((c) => c[0] === 'event' && c[1] === 'application:mateuNavigate').at(-1)
    assert.deepEqual(nav[2], { route: '/home', force: true, staleNotices: [] })
  } finally { win.confirm = realConfirm }
})

test('runMateuAction: an absolute NavigateTo opens the other console in its own tab', async () => {
  const opened = []
  const realOpen = win.open
  win.open = (url, target) => { opened.push([url, target]) }
  try {
    answer(byRoute('/person'), fx('load-form'))
    answer((b) => b.actionId === 'save', { commands: [{ type: 'NavigateTo', data: 'https://other.example/console' }], fragments: [], messages: [] })
    const ctx = newContext()
    await navigate(ctx, '/person')
    await act(ctx, 'save')
    assert.deepEqual(opened, [['https://other.example/console', '_blank']])
  } finally { win.open = realOpen }
})

test('runMateuAction: a LongTask (sse action) feeds the task center live and applies the last answer', async () => {
  const stream = fx('progress-scan-stream')
  const p = page('ps', 'x.Scan', 'Scan', [text('doc')], { actions: [{ id: 'scan', sse: true }] })
  answer(byRoute('/scan'), replace(p))
  let streamed = null
  answer((b, url) => url.includes('/mateu/v3/sse/'), (b) => { streamed = b; return { __sse: stream } })
  const seen = []
  const off = bridge.taskCenter.subscribe((e) => seen.push([e.kind, e.task && e.task.state]))
  try {
    const ctx = newContext()
    await navigate(ctx, '/scan')
    assert.deepEqual(ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].sseActionIds, ['scan'])
    await act(ctx, 'scan')
    assert.ok(streamed, 'it went to the /sse endpoint')
    assert.deepEqual(seen[0], ['started', 'running'])
    assert.deepEqual(seen[seen.length - 1], ['finished', 'done'])
    const task = bridge.taskCenter.get('7c1e2a4d-5b6f-4e8a-9c0d-1f2e3a4b5c6d')
    assert.equal(task.title, 'Documento verificado')
    assert.equal(task.origin.actionId, 'scan', 'the task remembers the action that started it (Retry)')
    // no VB dialog any more: the progress is the bridge's
    assert.equal(calls.some((c) => c[0] === 'method' && c[1] === '#mateuProgressDialog'), false)
  } finally { off(); bridge.taskCenter.clear() }
})

test('runMateuAction: @Searchable opens its selector dialog with its first page, and «Add selected» closes it into the host', async () => {
  const form = fx('searchable-multi-form')
  form.fragments[0].targetComponentId = ''
  answer(byRoute('/page5'), form)
  answer((b) => b.actionId === 'codesearch-hotelIds', fx('searchable-multi-open'))
  let searched = null
  answer((b) => b.actionId === 'search', (b) => { searched = b; return fx('searchable-multi-search') })
  answer((b) => b.actionId === 'action-on-row-select-selected', fx('searchable-multi-add'))
  const ctx = newContext()
  await navigate(ctx, '/page5')
  ctx.$page.variables.mateuDraft = { hotelId: 'h9' }
  await act(ctx, 'codesearch-hotelIds')
  assert.equal(ctx.$page.variables.mateuPickerOpen, true)
  assert.ok(calls.some((c) => c[0] === 'method' && c[1] === '#mateuPicker' && c[2] === 'open'))
  assert.ok(searched, 'its first page was asked for')
  assert.equal(searched.serverSideType, 'io.mateu.mdd.demoadminpanel.infra.in.ui.HotelSelector', 'against the selector, not the host')
  assert.equal(ctx.$page.variables.mateuPickerRows.length, 30)
  assert.equal(ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].state.hotelId, 'h9', 'what was typed is kept')
  await act(ctx, 'action-on-row-select-selected')
  assert.equal(ctx.$page.variables.mateuPickerOpen, false)
  assert.ok(calls.some((c) => c[0] === 'method' && c[1] === '#mateuPicker' && c[2] === 'close'))
  assert.deepEqual(ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].state.hotelIds, ['3', '1', '5'])
})

test('runMateuAction: a LongTask streamed in arbitrary chunks applies every event (the last one without its separator too)', async () => {
  const p = page('ps', 'x.Scan', 'Scan', [text('doc')], { actions: [{ id: 'scan', sse: true }] })
  answer(byRoute('/scan'), replace(p))
  answer((b, url) => url.includes('/mateu/v3/sse/'), () => ({ __chunked: 7, __trailingSeparator: false, __sse: [
    { fragments: [{ targetComponentId: 'ps', action: 'Replace', component: null, state: { step: 1 } }] },
    { fragments: [{ targetComponentId: 'ps', action: 'Replace', component: null, state: { step: 2, done: 'yes' } }], messages: [{ variant: 'success', text: 'Scanned' }] },
  ] }))
  const ctx = newContext()
  await navigate(ctx, '/scan')
  await act(ctx, 'scan')
  const host = ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID]
  assert.deepEqual([host.state.step, host.state.done], [2, 'yes'])
  assert.equal(ctx.$page.variables.mateuToastText, 'Scanned')
})

test('a federated menu: each pod answers its section, a pod that is down leaves its section disabled, a deep link goes to its pod', async () => {
  const shell = { commands: [], messages: [], fragments: [{ targetComponentId: 'shell', component: { type: 'ClientSide', metadata: {
    type: 'App', route: '', title: 'Fed', variant: 'HAMBURGER_MENU', serverSideType: 'x.Shell', menu: [
      { label: 'Home', route: '/home', path: '/home', serverSideType: 'x.Shell', submenus: [] },
      { label: 'Workflow', route: '/wf', remote: true, baseUrl: 'http://pod', submenus: [] },
      { label: 'Billing', route: '/bill', remote: true, baseUrl: 'http://dead', submenus: [] },
    ] } } }] }
  const podApp = { fragments: [{ component: { type: 'ClientSide', metadata: { type: 'App', route: '/wf', serverSideType: 'pod.App', menu: [
    { label: 'Forms', route: '/wf/forms', submenus: [{ label: 'Tasks', route: '/wf/forms/tasks', submenus: [] }] }] } } }] }
  answer((b, url) => url.startsWith('http://api/') && b.actionId === '__load__', shell)
  answer((b, url) => url.startsWith('http://dead/'), DOWN)
  answer((b, url) => url.startsWith('http://pod/') && b.consumedRoute === '_empty', podApp)
  answer(byRoute('/home'), replace(page('ph', 'x.Home', 'Home')))
  let podLoad = null
  answer((b, url) => url.startsWith('http://pod/') && b.route === '/wf/forms/task/9', (b) => { podLoad = { url: sent[sent.length - 1].url, body: b }; return replace(page('pt', 'pod.Task', 'Task 9')) })
  const ctx = await (async () => { const c = newContext(); await new chains.loadMateuShell().run(c); return c })()
  const v = ctx.$application.variables
  assert.equal(v.mateuLastError == null || !/Billing/.test(v.mateuLastError), true, 'a pod that is down is not the app\'s error')
  const labels = JSON.stringify(v.mateuMenuTree)
  assert.match(labels, /Forms/, 'the pod\'s own entries are in the menu')
  assert.match(labels, /Billing/, 'the section of the pod that is down stays')
  const billing = (function find(nodes) { for (const n of nodes || []) { if (n.label === 'Billing') return n; const f = find(n.children); if (f) return f } return null })(v.mateuMenuTree)
  assert.ok(billing && billing.disabled, 'disabled, saying why')
  await navigate(ctx, '/wf/forms/task/9')
  assert.ok(podLoad, 'a page under the pod\'s group is loaded from the pod (the group route claims it)')
  assert.match(podLoad.url, /^http:\/\/pod\/mateu\/v3\/sync\/wf\/forms\/task\/9$/)
  assert.equal(podLoad.body.serverSideType, 'pod.App')
  assert.equal(podLoad.body.consumedRoute, '/wf')
  assert.equal(v.mateuHostTitle, 'Task 9')
})

// ═══ runMateuIslandAction ═══// ═══ runMateuIslandAction ═════════════════════════════════════════════════════════════════════

// the embedded-mediator island of demo-vb's IslandHostPage, as captured (fixtures/real/island-*):
// the host carries a ServerSide `_guestNote` whose child is a MEDIATOR App; the island loads in two
// steps (its mediator, then its content) and every answer is addressed to `_guestNote`
const serveIsland = ({ withHostTrigger = false } = {}) => {
  const host = fx('island-host')
  if (withHostTrigger) host.fragments[0].component.triggers = [{ type: 'OnCustomEvent', eventName: 'note-saved', actionId: 'refresh' }]
  answer(byRoute('/island-host'), host)
  answer((b) => /^\/guest-note/.test(b.route) && !/\/edit/.test(b.route) && b.actionId === '', (b) => (b.consumedRoute ? fx('island-content') : fx('island-load')))
}

test('onMateuNavigate + runMateuIslandAction: the island loads as its own surface; its action carries state + draft + seed', async () => {
  serveIsland({ withHostTrigger: true })
  let saved = null
  answer((b) => b.actionId === 'save', (b) => {
    saved = b
    const inc = fx('island-save')
    inc.commands = [{ type: 'DispatchEvent', data: { eventName: 'note-saved' } }]
    inc.messages = [{ variant: 'success', text: 'Note saved' }]
    return inc
  })
  let refreshed = null
  answer((b) => b.actionId === 'refresh', (b) => { refreshed = b; return { fragments: [] } })
  const ctx = newContext()
  await navigate(ctx, '/island-host')
  const v = ctx.$application.variables
  assert.equal(v.mateuIslandId, '_guestNote', 'the island was found and loaded')
  assert.equal(JSON.parse(v.mateuIslandSeed)._embeddedMediator, true)
  const island = v.mateuRegistry.contexts._guestNote
  assert.equal(island.state.note, 'Prefiere habitación tranquila', 'its content arrived (second step)')
  assert.deepEqual(v.mateuIsland.fields.map((f) => f.fieldId || f.id).filter(Boolean).slice(0, 2), ['paxName', 'note'])
  ctx.$page.variables.mateuIslandDraft = { note: 'Alergia al polen' }
  await new chains.runMateuIslandAction().run(ctx, { actionId: 'save' })
  assert.equal(saved.componentState.note, 'Alergia al polen', 'the draft travels')
  assert.equal(saved.componentState.paxName, 'Ada', 'with the island\'s own state')
  assert.equal(saved.componentState._embeddedMediator, true, 'and its seed, on every action')
  assert.equal(saved.initiatorComponentId.length > 0, true)
  assert.ok(refreshed, 'the host subscribed to the island\'s event refreshed')
  assert.equal(v.mateuRegistry.contexts._guestNote.state.note, 'Alergia al polen')
  assert.deepEqual(ctx.$page.variables.mateuIslandDraft, {}, 'the draft is consumed')
  assert.equal(ctx.$page.variables.mateuToastText, 'Note saved')
})

test('runMateuIslandAction: a state-only _route flip reloads the island\'s inner route with its seed', async () => {
  serveIsland()
  answer((b) => b.actionId === 'edit', { fragments: [{ targetComponentId: '_guestNote', action: 'Replace', component: null, state: { _route: '/edit' } }] })
  let flipLoad = null
  answer((b) => /\/edit/.test(b.route) && b.actionId === '', (b) => { flipLoad = b; return fx('island-edit') })
  const ctx = newContext()
  await navigate(ctx, '/island-host')
  await new chains.runMateuIslandAction().run(ctx, { actionId: 'edit' })
  assert.ok(flipLoad, 'the inner route was loaded')
  assert.equal(flipLoad.componentState._embeddedMediator, true, 'the reload carries the seed')
  assert.equal(flipLoad.initiatorComponentId, '_guestNote', 'and lands on the island')
})

test('runMateuIslandAction: without an island (or an action) it does nothing', async () => {
  const ctx = newContext()
  await new chains.runMateuIslandAction().run(ctx, { actionId: 'save' })
  ctx.$application.variables.mateuIslandId = 'ghost'
  await new chains.runMateuIslandAction().run(ctx, { actionId: 'save' })
  await new chains.runMateuIslandAction().run(ctx, {})
  assert.equal(sent.length, 0)
})

// ═══ the shell's message band ════════════════════════════════════════════════════════════════

test('the message band: every notice gets its own text key, and closing one removes that key', async () => {
  const show = chain('pages/shell-page-chains/showNotificationMessage.js')
  const close = chain('pages/shell-page-chains/closeMessageBanner.js')
  const pageJson = JSON.parse(readFileSync(join(webApp, 'pages', 'shell-page.json'), 'utf8'))
  // the counter starts at a NUMBER (typed "string" with no default, the first notice had no id and
  // the rest were all "NaN": the band's close removed nothing)
  assert.deepEqual(pageJson.variables.messageId, { type: 'number', defaultValue: 0 })
  assert.equal(pageJson.types.MessagesBannerType.id, 'string')
  const ctx = newContext()
  ctx.$page.variables.messageId = pageJson.variables.messageId.defaultValue
  await new show().run(ctx, { event: { summary: 'An unexpected error occurred', type: 'error', displayMode: 'persist' } })
  await new show().run(ctx, { event: { summary: 'Again', type: 'error', displayMode: 'persist' } })
  const added = calls.filter((c) => c[0] === 'dataProvider' && c[1].add).map((c) => c[1].add.data.id)
  assert.deepEqual(added, ['0', '1'])
  // oj-sp-messages-banner's spClose: { messageId } — the key its inner oj-message-banner closed
  calls.length = 0
  await new close().run(ctx, { event: { detail: { messageId: '1' } } })
  // (the inner ojClose shape, { key }, closes too; a number key is matched as the text it is)
  await new close().run(ctx, { event: { detail: { key: 0 } } })
  await new close().run(ctx, { event: { detail: {} } })
  assert.deepEqual(calls.map((c) => c[1].remove.keys), [['1'], ['0']])
  assert.ok(calls.every((c) => c[1].target === ctx.$page.variables.messagesBannerADP))
})

test('the message band: a screen change takes away the notices an action left — not those of the answer that navigated', async () => {
  const show = chain('pages/shell-page-chains/showNotificationMessage.js')
  answer(byRoute('/a'), replace(page('pa', 'x.A', 'A')))
  answer(byRoute('/b'), replace(page('pb', 'x.B', 'B')))
  answer(byRoute('/c'), replace(page('pc', 'x.C', 'C')))
  const ctx = newContext()
  ctx.$page.variables.messageId = 0
  await navigate(ctx, '/a')
  // an error on /a (e.g. a refused save) stays there…
  await new show().run(ctx, { event: { summary: 'Refused', type: 'error', displayMode: 'persist' } })
  assert.deepEqual(ctx.$application.variables.mateuNoticeKeys, ['0'])
  // …then an action answers with a warning AND a NavigateTo: it names the notices before it
  await new show().run(ctx, { event: { summary: 'Saved, but…', type: 'warning', displayMode: 'persist' } })
  calls.length = 0
  await navigate(ctx, '/b', { force: true, event: { detail: { route: '/b', staleNotices: ['0'] } } })
  const removed = calls.filter((c) => c[0] === 'dataProvider' && c[1].remove).flatMap((c) => c[1].remove.keys)
  assert.deepEqual(removed, ['0'], 'the old error goes; the warning that came with the navigation stays')
  assert.deepEqual(ctx.$application.variables.mateuNoticeKeys, ['1'])
  // a menu click names nothing: whatever is left goes
  calls.length = 0
  await navigate(ctx, '/c')
  assert.deepEqual(calls.filter((c) => c[0] === 'dataProvider' && c[1].remove).flatMap((c) => c[1].remove.keys), ['1'])
  assert.deepEqual(ctx.$application.variables.mateuNoticeKeys, [])
})

// ═══ the <mateu-ui> component: the same chains under the embedded VB runtime ═══════════════
// (test-embedded.mjs pins the boot against the generated component bundle; here the chains run
// over the poc/ bridge, through the runtime's own Actions, and what is pinned is the contract with
// the HOST page: the navigation policy, the events it hears, the error it is told.)
test('embedded: boots the route the host names, tells it ready/title, and the policy decides the screen\'s navigations', async () => {
  const readJson = (...p) => JSON.parse(readFileSync(join(webApp, ...p), 'utf8'))
  modules['vb/action/actions'] = bridge.embeddedActions
  const embeddedChains = {
    onMateuNavigate: chain('pages/shell-page-chains/onMateuNavigate.js'),
    runMateuAction: chain('flows/main/pages/main-start-page-chains/runMateuAction.js'),
  }
  modules['vb/action/actions'] = Actions
  const observable = (initial) => { let value = initial; return (...a) => (a.length ? void (value = a[0]) : value) }
  const adpFactory = (rows) => { const adp = { provider: { rows: (rows || []).slice() } }; adp.setData = (r) => { adp.provider.rows = r }; adp.add = () => {}; adp.remove = () => {}; adp.refresh = () => {}; return adp }
  const opened = []
  const root = { querySelector: (sel) => ({ open: () => opened.push([sel, 'open']), close: () => opened.push([sel, 'close']), refresh: () => {} }) }
  const emitted = []
  let policy = 'internal'
  let allow = true
  const emit = (name, detail) => { emitted.push([name, detail]); return name === bridge.EMBEDDED_EVENTS.navigate ? allow : true }
  const rt = bridge.createVbRuntime({
    app: readJson('app-flow.json'),
    pages: [readJson('flows', 'main', 'pages', 'main-start-page.json'), readJson('pages', 'shell-page.json')],
    chains: embeddedChains, observable, adpFactory, root, emit, policy: () => policy,
    constants: { mateuBaseUrl: '' }, translations: { appBundle: bridge.chromeTextsOf('en') },
  })
  bridge.setEmbeddedHost({ emit })
  bridge.installEmbeddedContentRuntime(bridge, rt)
  answer((b, url) => b.actionId === '__load__', fx('app'))
  answer(byRoute('/person/7'), fx('load-form'))
  answer(byRoute('/other'), replace(page('po', 'x.O', 'Other')))
  answer((b) => b.actionId === 'save', { status: 500 })
  const urlBefore = location.href
  try {
    const config = bridge.embeddedConfigOf({ baseUrl: 'http://erp', route: 'person/:id', params: { id: 7 }, token: 't0k' })
    await bridge.bootEmbedded(bridge, rt, config)
    const v = rt.$application.variables
    assert.equal(v.mateuHostTitle, 'Person')
    assert.ok(emitted.some(([n, d]) => n === bridge.EMBEDDED_EVENTS.ready && d.route === '/person/7'))
    assert.ok(emitted.some(([n, d]) => n === bridge.EMBEDDED_EVENTS.title && d.title === 'Person'))
    assert.equal(location.href, urlBefore, 'the host page\'s URL is never touched')
    // the screen asks to go elsewhere: 'host' policy → the host is told and nothing loads here
    policy = 'host'
    const loadsBefore = sent.length
    await rt.callChain('onMateuNavigate', { event: { detail: { route: '/other' } } })
    assert.equal(sent.length, loadsBefore)
    assert.ok(emitted.some(([n, d]) => n === bridge.EMBEDDED_EVENTS.navigate && d.route === '/other'))
    // 'internal', but the host cancels the event: nothing either
    policy = 'internal'; allow = false
    await rt.callChain('onMateuNavigate', { event: { detail: { route: '/other' } } })
    assert.equal(sent.length, loadsBefore)
    // 'internal' and not cancelled: it navigates inside the component
    allow = true
    await rt.callChain('onMateuNavigate', { event: { detail: { route: '/other' } } })
    assert.equal(v.mateuHostTitle, 'Other')
    // an action: the host hears it, and a failure reaches it as mateuError (and the frame's band)
    await rt.callChain('onMateuNavigate', { event: { detail: { route: '/person/7' } } })
    await assert.rejects(rt.callChain('runMateuAction', { actionId: 'save' }))
    assert.ok(emitted.some(([n, d]) => n === bridge.EMBEDDED_EVENTS.action && d.actionId === 'save'))
    const error = emitted.find(([n]) => n === bridge.EMBEDDED_EVENTS.error)
    assert.ok(error && error[1].status === 500, 'the host is told what failed')
    assert.equal(v.mateuLastError, error[1].message)
    assert.ok(sent.length && sent.every((s) => s.url.startsWith('http://erp/mateu/v3/')), 'every call to the backend the host named')
    // a chain the runtime does not have is a warning, not a crash
    const warn = console.warn
    console.warn = () => {}
    try { assert.equal(await rt.callChain('noSuchChain', {}), undefined) } finally { console.warn = warn }
  } finally {
    bridge.setEmbeddedHost(null)
    bridge.setHostHeaderProvider(null)
    bridge.setTransportHooks(null)
  }
})

test('R-3: inline editing — the second edit of a row carries the first, a search forgets them', async () => {
  const cellEdited = chain('flows/main/pages/main-start-page-chains/mateuCellEdited.js')
  const sentRows = []
  const real = chains.runMateuAction
  chains.runMateuAction = class { async run(_ctx, params) { sentRows.push(params.parameters._editedRow) } }
  try {
    const ctx = newContext()
    ctx.$application.variables.mateuListing = { editable: true, columns: [{ field: 'price', template: 'number' }, { field: 'stock', template: 'number' }] }
    const row = { _rowNumber: 0, id: 'P1', price: 10, stock: 5 } // one-way editors: the listing row stays as served
    const edit = (columnIndex, value) => new cellEdited().run(ctx, { event: { detail: { value, updatedFrom: 'internal' } }, row: { data: row }, columnIndex })
    await edit(0, 12)
    await edit(1, 7)
    assert.deepEqual(sentRows, [
      { _rowNumber: 0, id: 'P1', price: 12, stock: 5 },
      { _rowNumber: 0, id: 'P1', price: 12, stock: 7 },
    ])
    // back to the served value is a real change now (the committed one is 12)
    await edit(0, 10)
    assert.deepEqual(sentRows[2], { _rowNumber: 0, id: 'P1', price: 10, stock: 7 })
    // the same value again is no edit
    await edit(0, 10)
    assert.equal(sentRows.length, 3)
    // a listing that shows other values for the row (the saved ones, after a search) is the truth
    bridge.forgetEditedRows()
    await edit(1, 9)
    assert.deepEqual(sentRows[3], { _rowNumber: 0, id: 'P1', price: 10, stock: 9 })
  } finally {
    chains.runMateuAction = real
    bridge.forgetEditedRows()
  }
})

test('inline editing — a re-stamped cell sends nothing; an edit names the cell it changed', async () => {
  // 3.0-beta.68 (Vaadin): a grid that re-used a cell editor for another row reported that row's
  // value as an edit of the previous one. Here a value the TABLE binds arrives as an 'external'
  // change and is no edit; a user's edit names its cell, which is all the server writes.
  const cellEdited = chain('flows/main/pages/main-start-page-chains/mateuCellEdited.js')
  const sent = []
  const real = chains.runMateuAction
  chains.runMateuAction = class { async run(_ctx, params) { sent.push(params.parameters) } }
  try {
    const ctx = newContext()
    ctx.$application.variables.mateuListing = { editable: true, columns: [{ field: 'genre', template: 'text' }] }
    const shown = { _rowNumber: 1, id: 'B-004', genre: 'ScienceFiction' }
    await new cellEdited().run(ctx, { event: { detail: { value: 'ScienceFiction', updatedFrom: 'external' } }, row: { data: { _rowNumber: 1, id: 'B-002', genre: 'Fantasy' } }, columnIndex: 0 })
    assert.deepEqual(sent, [])
    await new cellEdited().run(ctx, { event: { detail: { value: 'Mystery', updatedFrom: 'internal' } }, row: { data: shown }, columnIndex: 0 })
    assert.deepEqual(sent, [{ _editedRow: { _rowNumber: 1, id: 'B-004', genre: 'Mystery' }, _editedField: 'genre' }])
  } finally {
    chains.runMateuAction = real
    bridge.forgetEditedRows()
  }
})

const failed = []
test('N-14 (GA review 2): a double click on a WRITING app header action sends it once; a read is not held', async () => {
  const headerChain = chain('pages/shell-page-chains/runMateuHeaderAction.js')
  let release
  const gate = new Promise((r) => { release = r })
  answer((b) => b.actionId === 'closeDay', async () => { await gate; return { commands: [], messages: [], fragments: [] } })
  const ctx = newContext()
  ctx.$application.variables.mateuHeaderActions = [{ actionId: 'closeDay', label: 'Close day' }]
  ctx.$application.variables.mateuShellSST = 'x.App'
  const a = new headerChain().run(ctx, { actionId: 'closeDay' })
  const b = new headerChain().run(ctx, { actionId: 'closeDay' })
  await settle()
  release()
  await Promise.allSettled([a, b])
  assert.equal(sent.filter((x) => x.body.actionId === 'closeDay').length, 1)
  // done: the slot is free again for the next press
  await new headerChain().run(ctx, { actionId: 'closeDay' })
  assert.equal(sent.filter((x) => x.body.actionId === 'closeDay').length, 2)
  // a read (search-…) is never exclusive
  const answerOf = () => ({ commands: [], messages: [], fragments: [] })
  answer((x) => x.actionId === 'search-x', answerOf)
  await Promise.all([bridge.callAppHeaderAction('http://api', { route: '', actionId: 'search-x' }),
    bridge.callAppHeaderAction('http://api', { route: '', actionId: 'search-x' })])
  assert.equal(sent.filter((x) => x.body.actionId === 'search-x').length, 2)
})

test('N-11 (GA review 2): a read whose BODY stalls past the ceiling is retried and then reported, not a silent throw', async () => {
  const settles = []
  bridge.setTransportHooks({ onStart() {}, onSettle: (e) => settles.push(e) })
  const realFetch = win.fetch
  const realGlobal = globalThis.fetch
  let attempts = 0
  const stalling = async (url, init = {}) => {
    attempts++
    return { ok: true, status: 200, headers: { get: () => null },
      json: () => new Promise((_, rej) => init.signal && init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))) }
  }
  win.fetch = stalling
  globalThis.fetch = stalling
  // the ceiling's timer is unref'd (a body nobody reads must not keep a process alive): this keeps
  // the test's own process up until the read it waits for is cut
  const keepAlive = setInterval(() => {}, 1000)
  try {
    let threw = null
    try { await bridge.callMateu('http://api', { route: '/slow', actionId: '' }, { timeoutMillis: 30 }) } catch (e) { threw = e }
    await settle()
    assert.ok(threw, 'the call fails')
    assert.ok(attempts > 1, 'an idempotent read is retried: ' + attempts)
    const failure = settles.map((x) => x && x.failure).find(Boolean)
    assert.ok(failure && failure.kind === 'timeout', 'reported as a timeout: ' + JSON.stringify(settles))
    // an answer that arrives whole is read once, inside the policy, and handed on as it came
    let reads = 0
    const whole = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => { reads++; return { fragments: [], commands: [], messages: [] } } })
    win.fetch = whole
    globalThis.fetch = whole
    const inc = await bridge.callMateu('http://api', { route: '/ok', actionId: '' })
    assert.deepEqual(inc.fragments, [])
    assert.equal(reads, 1)
  } finally { clearInterval(keepAlive); win.fetch = realFetch; globalThis.fetch = realGlobal; bridge.setTransportHooks(null) }
})

// ═══ flows that wait (the `Flow` command: onSuccess, onError, when) ═══════════════════════════

const waits = (id, steps, extra = {}) => ({ id, ...extra, commands: [{ type: 'Flow', targetComponentId: null, data: { v: 1, steps } }] })
const plainFlow = (id, ...commands) => ({ id, commands: commands.map(([type, data]) => ({ type, data })) })
const ran = { commands: [], messages: [], fragments: [] }
const said = (variant, words) => ({ ...ran, messages: [{ variant, title: words, text: words }] })
const stateSaid = (state) => ({ ...ran, fragments: [{ targetComponentId: '', action: 'Replace', component: null, state, data: null }] })
const flowPage = (actions, state = {}) => {
  const ctx = newContext()
  Object.assign(ctx.$application.variables, {
    mateuRegistry: bridge.reduceContexts({ contexts: {}, stack: [], shell: null },
      replace(page('orders', 'x.Orders', 'Orders', [text('orders')], { actions, route: '/orders' }), state)),
    mateuSelectedRoute: '/orders',
  })
  return ctx
}
const actionsSent = () => sent.map((x) => x.body.actionId)
const navigated = () => calls.filter((c) => c[0] === 'event' && c[1] === 'application:mateuNavigate').map((c) => c[2].route)
const press = (ctx, actionId, chainName = 'runMateuAction', params = {}) => new chains[chainName]().run(ctx, { actionId, ...params })
const SAVE_AND_GO = [{ type: 'RunAction', actionId: 'save', onSuccess: [
  { type: 'Navigate', route: 'pending', when: '(state.pendingLines ?? 0) > 0' }, { type: 'Navigate', route: 'orders' },
], onError: [{ type: 'RunAction', actionId: 'noteFailure' }] }]

test('a flow that waits: the next step reads the state the action left', async () => {
  const actions = [waits('saveAndGo', SAVE_AND_GO), { id: 'save' }, { id: 'noteFailure' }]
  answer((b) => b.actionId === 'save', stateSaid({ pendingLines: 2 }))
  assert.equal(await press(flowPage(actions), 'saveAndGo'), 'ok')
  assert.deepEqual([actionsSent(), navigated()], [['save'], ['pending']])
  reset()
  answer((b) => b.actionId === 'save', stateSaid({ pendingLines: 0 }))
  await press(flowPage(actions), 'saveAndGo')
  assert.deepEqual(navigated(), ['orders'])
})

test('a flow that waits: an error message, a 403 and a dead server run onError and nothing after it', async () => {
  for (const failure of [said('error', 'No stock'), { status: 403 }, DOWN]) {
    reset()
    answer((b) => b.actionId === 'save', failure)
    answer((b) => b.actionId === 'noteFailure', ran)
    const ctx = flowPage([waits('saveAndGo', [...SAVE_AND_GO, { type: 'Navigate', route: 'never' }]), { id: 'save' }, { id: 'noteFailure' }])
    assert.equal(await press(ctx, 'saveAndGo'), 'error')
    assert.ok(actionsSent().includes('noteFailure'), JSON.stringify(failure))
    assert.deepEqual(navigated(), [])
  }
})

test('a flow that waits: each action keeps its own confirmation; «No» cancels the flow, no branch runs', async () => {
  confirmAnswer = false
  answer((b) => b.actionId === 'save', ran)
  const ctx = flowPage([waits('saveAndGo', SAVE_AND_GO), { id: 'save', confirmationRequired: true }, { id: 'noteFailure' }])
  assert.equal(await press(ctx, 'saveAndGo'), 'cancelled')
  assert.deepEqual([actionsSent(), navigated()], [[], []])
})

test('a flow that waits: leaving the page while it waits runs nothing more, also with a question left open', async () => {
  let respond
  answer((b) => b.actionId === 'save', () => new Promise((r) => { respond = r }))
  const ctx = flowPage([waits('saveAndGo', SAVE_AND_GO), { id: 'save' }, { id: 'noteFailure' }])
  const run = press(ctx, 'saveAndGo')
  await settle()
  bridge.beginView()
  assert.equal(await run, 'cancelled')
  respond(ran)
  await settle()
  assert.deepEqual([actionsSent(), navigated()], [['save'], []])
})

test('a flow that waits: a second click while it runs is ignored, and the button is free afterwards', async () => {
  let respond
  answer((b) => b.actionId === 'save', () => new Promise((r) => { respond = () => r(ran) }))
  const ctx = flowPage([waits('saveAndGo', SAVE_AND_GO), { id: 'save' }, { id: 'noteFailure' }])
  const first = press(ctx, 'saveAndGo')
  await settle()
  assert.equal(await press(ctx, 'saveAndGo'), 'cancelled')
  respond()
  assert.equal(await first, 'ok')
  assert.deepEqual([actionsSent(), navigated()], [['save'], ['orders']])
  const again = press(ctx, 'saveAndGo')
  await settle()
  respond()
  assert.equal(await again, 'ok')
})

test('a flow that waits: steps that call themselves stop, and the user is told', async () => {
  const ctx = flowPage([waits('a', [{ type: 'RunAction', actionId: 'b' }]), waits('b', [{ type: 'RunAction', actionId: 'a' }])])
  assert.equal(await press(ctx, 'a'), 'error')
  assert.deepEqual(actionsSent(), [])
  const told = calls.filter((c) => c[0] === 'notification')
  assert.equal(told.length, 1)
  assert.equal(told[0][1].type, 'error')
})

test('a flow that waits: what is typed reaches the condition and stays typed; a plain flow that names it runs it', async () => {
  const actions = [waits('mark', [{ type: 'MarkDirty', when: "state.name === 'Ann'" }, { type: 'RunAction', actionId: 'save' }]),
    plainFlow('outer', ['RunAction', { actionId: 'mark' }]), { id: 'save' }]
  answer((b) => b.actionId === 'save', ran)
  const ctx = flowPage(actions, { name: '' })
  ctx.$page.variables.mateuDraft = { name: 'Ann' }
  assert.equal(await press(ctx, 'outer'), 'ok')
  assert.equal(ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].dirty, true, 'the condition read what was typed')
  assert.equal(sent.find((x) => x.body.actionId === 'save').body.componentState.name, 'Ann')
})

test('a flow that waits, in an island and in a surface: their actions go to them, the steps to the page', async () => {
  for (const [chainName, variables, params] of [
    ['runMateuIslandAction', { mateuIslandId: 'isl' }, {}],
    ['runMateuSurfaceAction', {}, { surfaceId: 'isl' }],
  ]) {
    reset()
    answer((b) => b.actionId === 'save', { ...ran, fragments: [{ targetComponentId: 'isl', action: 'Replace', component: null, state: { pendingLines: 1 }, data: null }] })
    const ctx = flowPage([])
    const reg = ctx.$application.variables.mateuRegistry
    const tree = page('isl', 'x.Lines', 'Lines', [text('lines')], { actions: [waits('saveAndGo', SAVE_AND_GO), { id: 'save' }, { id: 'noteFailure' }] })
    Object.assign(ctx.$application.variables, variables, { mateuRegistry: { ...reg, contexts: { ...reg.contexts,
      isl: { id: 'isl', kind: 'island', tree, state: {}, data: {}, outbound: { route: '/lines', serverSideType: 'x.Lines', baseUrl: 'http://api' } } } } })
    assert.equal(await press(ctx, 'saveAndGo', chainName, params), 'ok', chainName)
    assert.deepEqual([actionsSent(), navigated()], [['save'], ['pending']], chainName)
    assert.equal(sent[0].body.serverSideType, 'x.Lines', chainName)
  }
})

/** The page with a drawer open over it, whose form declares `actions`. */
const flowDrawer = (actions, pageActions = []) => {
  const ctx = flowPage(pageActions)
  const form = page('form', 'x.Line', 'Line', [text('line')], { actions })
  ctx.$application.variables.mateuRegistry = bridge.reduceContexts(ctx.$application.variables.mateuRegistry, { ...ran,
    fragments: [{ targetComponentId: '', action: 'Add', component: { type: 'ClientSide', id: 'drawer', metadata: { type: 'Drawer', title: 'Line', content: form }, children: [] }, state: {}, data: null }] })
  assert.equal(ctx.$application.variables.mateuRegistry.stack.length, 1, 'the drawer is open')
  return ctx
}
const SAVE_LINE = [{ type: 'RunAction', actionId: 'save', onSuccess: [{ type: 'Navigate', route: 'lines' }], onError: [{ type: 'MarkDirty' }] }]

test('a flow that waits, in a drawer: its save closes the drawer and the flow goes on; a refused one stays', async () => {
  answer((b) => b.actionId === 'save', { ...ran, commands: [{ type: 'CloseModal', data: null }] })
  const ctx = flowDrawer([waits('saveLine', SAVE_LINE), { id: 'save' }])
  assert.equal(await press(ctx, 'saveLine'), 'ok')
  assert.equal(ctx.$application.variables.mateuRegistry.stack.length, 0)
  assert.deepEqual(navigated(), ['lines'])
  reset()
  answer((b) => b.actionId === 'save', said('error', 'No stock'))
  const refused = flowDrawer([waits('saveLine', SAVE_LINE), { id: 'save' }])
  assert.equal(await press(refused, 'saveLine'), 'error')
  assert.equal(refused.$application.variables.mateuRegistry.stack.length, 1)
  assert.deepEqual(navigated(), [])
})

test('a flow that waits, in a drawer: the USER closing it while it waits cancels the flow', async () => {
  let respond
  answer((b) => b.actionId === 'save', () => new Promise((r) => { respond = () => r(ran) }))
  const ctx = flowDrawer([waits('saveLine', SAVE_LINE), { id: 'save' }])
  const run = press(ctx, 'saveLine')
  await settle()
  ctx.$application.variables.mateuRegistry = bridge.dismissOverlay(ctx.$application.variables.mateuRegistry)
  respond()
  assert.equal(await run, 'cancelled')
  assert.deepEqual(navigated(), [])
})

test('an action both a drawer and the page under it declare is the drawer\'s', async () => {
  answer((b) => b.actionId === 'go', ran)
  const ctx = flowDrawer([{ id: 'go' }], [plainFlow('go', ['NavigateTo', 'elsewhere'])])
  await press(ctx, 'go')
  assert.deepEqual([actionsSent(), navigated()], [['go'], []], 'the server action of the drawer, not the flow of the page')
})

test('a flow that waits: a question left open when the page goes ends the flow', async () => {
  answer((b) => b.actionId === 'save', ran)
  const ctx = flowPage([waits('saveAndGo', SAVE_AND_GO), { id: 'save', confirmationRequired: true }, { id: 'noteFailure' }])
  const method = Actions.callComponentMethod
  Actions.callComponentMethod = async () => {} // nobody answers
  try {
    const run = press(ctx, 'saveAndGo')
    await settle()
    bridge.beginView()
    assert.equal(await run, 'cancelled')
  } finally { Actions.callComponentMethod = method; bridge.answerConfirmation(false) }
  await settle()
  assert.deepEqual([actionsSent(), navigated()], [[], []])
})

test('a flow that waits: an event it emits that starts it again is stopped, not run for ever', async () => {
  const ctx = flowPage([waits('again', [{ type: 'Emit', event: 'changed' }])])
  ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].tree.triggers = [{ type: 'OnCustomEvent', eventName: 'changed', actionId: 'again' }]
  await press(ctx, 'again')
  assert.equal(calls.filter((c) => c[0] === 'notification').length, 1)
  assert.ok(calls.filter((c) => c[1] === 'runMateuFlow').length <= 2)
})

test('a flow that waits, in a drawer: once closed, the page flow its event fires runs whole, same id or not', async () => {
  answer(() => true, ran)
  const ctx = flowDrawer([waits('save', [{ type: 'CloseOverlay' }, { type: 'Emit', event: 'saved' }])],
    [waits('save', [{ type: 'RunAction', actionId: 'refresh' }, { type: 'MarkDirty' }, { type: 'Navigate', route: 'lines' }]), { id: 'refresh' }])
  ctx.$application.variables.mateuRegistry.contexts[bridge.HOST_ID].tree.triggers = [{ type: 'OnCustomEvent', eventName: 'saved', actionId: 'save' }]
  assert.equal(await press(ctx, 'save'), 'ok')
  assert.deepEqual([actionsSent(), navigated()], [['refresh'], ['lines']])
  assert.equal(calls.filter((c) => c[0] === 'notification').length, 0)
})

test('a flow that waits, in a nested island; and a plain flow of an island runs in the browser', async () => {
  const withIslands = (islandActions, nestedActions) => {
    const ctx = flowPage([])
    const reg = ctx.$application.variables.mateuRegistry
    const own = (id, actions) => ({ id, kind: 'island', tree: page(id, 'x.' + id, id, [text(id)], { actions }), state: {}, data: {}, outbound: { route: '/' + id, serverSideType: 'x.' + id, baseUrl: 'http://api' } })
    Object.assign(ctx.$application.variables, { mateuIslandId: 'isl', mateuNestedId: 'nest', mateuNestedSeed: '{"stayId":7}', mateuIslandSeed: '{}',
      mateuRegistry: { ...reg, contexts: { ...reg.contexts, isl: own('isl', islandActions), nest: own('nest', nestedActions) } } })
    return ctx
  }
  answer((b) => b.actionId === 'save', ran)
  const steps = [{ type: 'RunAction', actionId: 'save', onSuccess: [{ type: 'Navigate', route: 'stays/${state.stayId}' }] }]
  assert.equal(await press(withIslands([], [waits('go', steps), { id: 'save' }]), 'go', 'runMateuNestedAction'), 'ok')
  assert.deepEqual([actionsSent(), navigated()], [['save'], ['stays/7']])
  assert.equal(sent[0].body.serverSideType, 'x.nest')
  reset()
  assert.equal(await press(withIslands([plainFlow('home', ['NavigateTo', 'home'])], []), 'home', 'runMateuIslandAction'), 'ok')
  assert.deepEqual([actionsSent(), navigated()], [[], ['home']])
})

test('a flow that waits, in the menu and in a header action: its server action is waited for', async () => {
  const shell = { actions: [waits('closeAndGo', [{ type: 'RunAction', actionId: 'closeDay', onSuccess: [{ type: 'Navigate', route: 'days' }], onError: [{ type: 'MarkDirty' }] }])] }
  for (const failed of [false, true]) {
    reset()
    answer((b) => b.actionId === 'closeDay', failed ? said('error', 'Still open') : ran)
    answer(byRoute('/days'), replace(page('days', 'x.Days', 'Days', [text('days')])))
    const ctx = flowPage([])
    ctx.$application.variables.mateuRegistry = { ...ctx.$application.variables.mateuRegistry, shell }
    assert.equal(await press(ctx, 'closeAndGo', 'runMateuHeaderAction'), failed ? 'error' : 'ok')
    assert.equal(calls.some((c) => c[0] === 'callChain' && c[1] === 'onMateuNavigate' && /days/.test(JSON.stringify(c[2]))), !failed)
    assert.equal(ctx.$application.variables.mateuDirty, failed)
  }
})

// ── a drawer whose content has tabs, each with an element of its own (the Explorer's «View code») ──
const codeTabs = (prefix, active = 0) => ({ type: 'ClientSide', id: 'fieldId', metadata: { type: 'TabLayout' }, children: ['Java', 'C#'].map((label, i) => ({
  type: 'ClientSide', id: 'fieldId', metadata: { type: 'Tab', label, active: i === active }, children: [
    { type: 'ClientSide', id: 'fieldId', metadata: { type: 'Element', name: 'code-view', attributes: { import: '/code-view.js', code: prefix + label } }, children: [] }],
})) })
const elementsIn = (blocks) => bridge.elementAtomsOf(blocks).map((a) => a.attributes.code)
const barOf = (blocks) => blocks.flatMap((b) => b.items).find((a) => a.isTabs)

test('a drawer with tabs: its elements are mounted, and choosing a tab changes the DRAWER, never the page under it', async () => {
  answer(byRoute('/page', 'viewCode'), { fragments: [{ action: 'Add', targetComponentId: '', component: { type: 'ClientSide', id: 'fieldId', metadata: { type: 'Drawer', headerTitle: 'Code', content: codeTabs('drawer ') }, children: [] } }] })
  const ctx = newContext()
  const vars = ctx.$application.variables
  answer(byRoute('/page'), replace(page('page', 'x.Page', 'Page', [codeTabs('page ')])))
  await new chains.onMateuNavigate().run(ctx, { event: { route: '/page' } })
  assert.deepEqual(elementsIn(vars.mateuHostContent), ['page Java'])
  await new chains.runMateuAction().run(ctx, { actionId: 'viewCode' })
  assert.deepEqual(elementsIn(vars.mateuDrawer.content), ['drawer Java'])
  const pageBar = barOf(vars.mateuHostContent)
  const drawerBar = barOf(vars.mateuDrawer.content)
  assert.notEqual(drawerBar.barId, pageBar.barId, 'two strips, two ids')
  assert.ok(!pageBar.tabs.some((t) => drawerBar.tabs.some((d) => d.id === t.id)), 'nor a tab id in common')

  // the page paints both surfaces' holes: each gets ITS element
  const holeOf = (blocks) => {
    const hole = doc.createElement('div')
    hole.setAttribute('class', 'mateu-element')
    hole.setAttribute('data-element-id', bridge.elementAtomsOf(blocks)[0].elementId)
    doc.body.appendChild(hole)
    return hole
  }
  const holes = [holeOf(vars.mateuHostContent), holeOf(vars.mateuDrawer.content)]
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(holes[1].firstElementChild && holes[1].firstElementChild.getAttribute('code'), 'drawer Java', 'the drawer\'s element exists')
  assert.equal(holes[0].firstElementChild ? holes[0].firstElementChild.getAttribute('code') : 'page Java', 'page Java')

  const before = vars.mateuHostContent
  await new chains.contentTabSelected().run(ctx, { event: { detail: { value: drawerBar.tabs[1].id, updatedFrom: 'internal' } } })
  assert.equal(vars.mateuHostContent, before, 'the page is not painted again')
  assert.deepEqual(elementsIn(vars.mateuDrawer.content), ['drawer C#'])
  assert.equal(barOf(vars.mateuDrawer.content).selectedId, drawerBar.tabs[1].id)
  assert.equal(vars.mateuDrawer.title, 'Code')

  // and the page's own strip still works, leaving the drawer alone
  await new chains.contentTabSelected().run(ctx, { event: { detail: { value: pageBar.tabs[1].id, updatedFrom: 'internal' } } })
  assert.deepEqual(elementsIn(vars.mateuHostContent), ['page C#'])
  assert.deepEqual(elementsIn(vars.mateuDrawer.content), ['drawer C#'])
  holes.forEach((h) => h.remove())
})

for (const { name, fn } of queue) {
  reset()
  try {
    await fn()
    passed++
    console.log('  ✓ ' + name)
  } catch (e) {
    failed.push(name)
    console.error('  ✗ ' + name + '\n', e)
  }
}
if (failed.length) { console.error(`\n${failed.length} VB chain tests FAILED`); process.exit(1) }
console.log(`\n${passed} VB chain tests passed`)
