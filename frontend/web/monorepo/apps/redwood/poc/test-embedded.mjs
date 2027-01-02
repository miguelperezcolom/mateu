// Tests of the EMBEDDED mode (<mateu-ui>, embedded.mjs + make-embedded.mjs): the component's
// properties → the requests it sends (route, params, initial state, app context, the host's
// identity), the navigation events and policy, the minimal VB runtime the shared chains run on, and
// the package the generator builds. The last group runs the REAL generated bridge and the REAL
// chains (the ones the standalone VB app runs) on that runtime, against wire fixtures.
// Run: node test-embedded.mjs (npm test runs it).
import './test-locale.mjs' // first: off English the suite reruns in English (see the module)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  EMBEDDED_EVENTS, embeddedConfigOf, headerProviderOf, composeEmbeddedRoute, propertyChangeOf, assetBaseOf,
  parseJsonProp, navigationRouteOf, navigatesInside, evalDescriptorValue, evalDescriptorExpression, defaultOfVariable,
  createVbRuntime, embeddedActions, EmbeddedActionChain, setEmbeddedHost, isEmbedded, emitEmbedded, setDocTitle,
  setEmbeddedSeed, takeEmbeddedSeed, CONTENT_INSTALLERS, CONTENT_ACTION_SINKS, NOT_IN_EMBEDDED,
  installEmbeddedContentRuntime, bootEmbedded, embeddedRouteOfLink, embeddedNavigationRequestOf, embeddedShellVarsOf, hasDescriptorExpression, descriptorReferencesOf,
  isVbDesignTime, isVbDesignerPage, VB_RUNTIME_ENVIRONMENT_CLASS, embeddedStartOf, embeddedPlaceholderVarsOf, startEmbedded,
} from './embedded.mjs'
import { CHROME_TEXTS, FULL_LANGUAGES } from './i18n.mjs'
import { setHostHeaderProvider, setHostCredentials, hostHeadersFor, cleanHeaders, lastHostHeadersOf } from './hostHeaders.mjs'
import { fetchWithPolicy, authHeadersOf } from './resilience.mjs'
import {
  frameOf, embeddedViewOf, componentModulesOf, bundleChains, scopeCss, scopeSelector, zipOf, componentFiles,
  SHELL_CHAINS, SHELL_FUNCTIONS, EMBEDDED_VARIABLES, shellMenuOf, embeddedShellOf, MODULE_ALIASES, EMBEDDED_BINDING_NAMES, THIRD_PARTY_FALLBACKS, bindingNamesOf, pageFunctionsOf, withEmbeddedBindingNames,
} from './make-embedded.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const webApp = (...p) => join(here, '..', 'webApps', 'vbredwoodapp', ...p)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
let passed = 0
const tests = []
const test = (name, fn) => tests.push([name, fn])

/** A ko-like observable for Node: fn() reads, fn(v) writes, .writes counts the writes. */
const observable = (initial) => {
  let value = initial
  const fn = (...args) => {
    if (args.length) { value = args[0]; fn.writes++; return undefined }
    return value
  }
  fn.writes = 0
  return fn
}
/** An ADP stand-in: what fireDataProviderEvent and the variable watchers do to it. */
const adpFactory = (rows, keyAttributes) => {
  const adp = { provider: { kind: 'adp', keyAttributes, rows: (rows || []).slice() } }
  adp.setData = (next) => { adp.provider.rows = (next || []).slice() }
  adp.add = (items) => { adp.provider.rows.push(...items) }
  adp.remove = (keys) => { adp.provider.rows = adp.provider.rows.filter((r) => !keys.includes(r[keyAttributes])) }
  adp.refresh = () => { adp.refreshed = true }
  return adp
}

// ── properties ────────────────────────────────────────────────────────────────────────────

test('properties: attributes arrive as strings (JSON), objects stay objects, defaults are safe', () => {
  const c = embeddedConfigOf({ baseUrl: 'https://erp.acme.com/mateu/', route: ' orders ', params: '{"id":42}', appContext: { hotel: 'H1' } })
  assert.equal(c.baseUrl, 'https://erp.acme.com/mateu')
  assert.equal(c.route, 'orders')
  assert.deepEqual(c.params, { id: 42 })
  assert.deepEqual(c.appContext, { hotel: 'H1' })
  assert.equal(c.navigation, 'internal')
  assert.equal(c.initialState, null)
  assert.equal(embeddedConfigOf({ navigation: 'host' }).navigation, 'host')
  assert.equal(embeddedConfigOf({ navigation: 'nonsense' }).navigation, 'internal')
  assert.equal(embeddedConfigOf({ withCredentials: 'true' }).withCredentials, true)
  assert.deepEqual(parseJsonProp('not json', { x: 1 }), { x: 1 })
  assert.deepEqual(embeddedConfigOf({}).params, {})
})

test('route + params: placeholders filled, the rest as the query; empty → the home', () => {
  assert.equal(composeEmbeddedRoute('orders', {}), '/orders')
  assert.equal(composeEmbeddedRoute('orders/:id', { id: 42 }), '/orders/42')
  assert.equal(composeEmbeddedRoute('orders/:id/lines', { id: 'a b', status: 'OPEN' }), '/orders/a%20b/lines?status=OPEN')
  assert.equal(composeEmbeddedRoute('/orders?x=1', { status: 'OPEN' }), '/orders?x=1&status=OPEN')
  assert.equal(composeEmbeddedRoute('customers/:customerId', { customerId: 3, customer: 'x' }), '/customers/3?customer=x',
    'a placeholder only matches its whole name')
  assert.equal(composeEmbeddedRoute('', {}), '')
  assert.equal(composeEmbeddedRoute('', { q: 'x' }), '?q=x')
})

test('a property change says what to do: boot, reload with the context, navigate, or nothing', () => {
  const a = embeddedConfigOf({ baseUrl: 'http://x', route: 'orders' })
  assert.equal(propertyChangeOf(null, a), 'boot')
  assert.equal(propertyChangeOf(a, embeddedConfigOf({ baseUrl: 'http://y', route: 'orders' })), 'boot')
  assert.equal(propertyChangeOf(a, embeddedConfigOf({ baseUrl: 'http://x', route: 'orders', appContext: { h: 1 } })), 'context')
  assert.equal(propertyChangeOf(a, embeddedConfigOf({ baseUrl: 'http://x', route: 'customers' })), 'navigate')
  assert.equal(propertyChangeOf(a, embeddedConfigOf({ baseUrl: 'http://x', route: 'orders', params: { id: 1 } })), 'navigate')
  assert.equal(propertyChangeOf(a, embeddedConfigOf({ baseUrl: 'http://x', route: 'orders', initialState: { a: 1 } })), 'navigate')
  assert.equal(propertyChangeOf(a, embeddedConfigOf({ baseUrl: 'http://x', route: 'orders', token: 'new' })), null,
    'the identity is read on each request: no reload')
})

test('assets come from the backend ROOT, not from the mount', () => {
  assert.equal(assetBaseOf('https://erp.acme.com/mateu'), 'https://erp.acme.com')
  assert.equal(assetBaseOf(''), '')
  assert.equal(assetBaseOf('/mateu'), '')
})

// ── the host's identity ───────────────────────────────────────────────────────────────────

test('token / headers / provider → the header provider the transport asks', async () => {
  assert.equal(headerProviderOf(embeddedConfigOf({})), null)
  assert.deepEqual(headerProviderOf(embeddedConfigOf({ token: 'abc' })), { Authorization: 'Bearer abc' })
  assert.deepEqual(headerProviderOf(embeddedConfigOf({ token: 'Basic dXNlcg==' })), { Authorization: 'Basic dXNlcg==' })
  assert.deepEqual(headerProviderOf(embeddedConfigOf({ headers: '{"X-Tenant":"t1"}', token: 'abc' })), { 'X-Tenant': 't1', Authorization: 'Bearer abc' })
  let calls = 0
  const provider = headerProviderOf(embeddedConfigOf({ token: 'old', headersProvider: async (url) => ({ Authorization: 'Bearer ' + (++calls), 'X-Url': url }) }))
  assert.deepEqual(await provider('u'), { Authorization: 'Bearer 1', 'X-Url': 'u' }, 'the provider wins over the static token')
  assert.deepEqual(await provider('u'), { Authorization: 'Bearer 2', 'X-Url': 'u' }, 'asked again on every request')
  assert.deepEqual(cleanHeaders({ a: undefined, b: '', c: 1 }), { c: '1' })
})

test('every Mateu request carries the host headers, read fresh on each send; cookies on request', async () => {
  const original = globalThis.fetch
  const sent = []
  globalThis.fetch = async (url, init) => { sent.push({ url, init }); return new Response('{}', { status: 200 }) }
  try {
    let n = 0
    setHostHeaderProvider(() => ({ Authorization: 'Bearer t' + (++n), 'X-Host-App': 'acme' }))
    setHostCredentials('include')
    await fetchWithPolicy('http://b/mateu/v3/sync/x', { method: 'POST', headers: { 'Content-Type': 'application/json' } }, { actionId: '' })
    await fetchWithPolicy('http://b/mateu/v3/sync/x', { method: 'POST', headers: { 'Content-Type': 'application/json' } }, { actionId: '' })
    assert.equal(sent[0].init.headers.Authorization, 'Bearer t1')
    assert.equal(sent[1].init.headers.Authorization, 'Bearer t2')
    assert.equal(sent[0].init.headers['X-Host-App'], 'acme')
    assert.equal(sent[0].init.headers['Content-Type'], 'application/json')
    assert.equal(sent[0].init.credentials, 'include')
    assert.deepEqual(authHeadersOf(), { Authorization: 'Bearer t2', 'X-Host-App': 'acme' }, 'the sync callers (chat, client log) see the last answer')
    // a provider that throws: the request still goes (the backend answers 401, the honest answer)
    setHostHeaderProvider(() => { throw new Error('no token') })
    setHostCredentials(undefined)
    const prevWarn = console.warn
    console.warn = () => {}
    await fetchWithPolicy('http://b/mateu/v3/sync/x', { method: 'POST', headers: {} }, { actionId: '' })
    console.warn = prevWarn
    assert.equal(sent[2].init.headers.Authorization, undefined)
    assert.equal(sent[2].init.credentials, undefined)
  } finally {
    globalThis.fetch = original
    setHostHeaderProvider(null)
    setHostCredentials(undefined)
  }
  assert.deepEqual(lastHostHeadersOf(), {})
  assert.deepEqual(await hostHeadersFor('x'), {}, 'standalone: no provider, nothing added')
})

test("a configured host provider is AUTHORITATIVE: no answer is no token, never the stored one", async () => {
  // the standalone app's token of a previous user is still in this origin's storage
  const originalFetch = globalThis.fetch
  const originalStorage = globalThis.localStorage
  const sent = []
  globalThis.fetch = async (url, init) => { sent.push({ url, init }); return new Response('{}', { status: 200 }) }
  globalThis.localStorage = { getItem: (k) => (k === '__mateu_auth_token' ? 'previous-user-token' : null), setItem() {}, removeItem() {} }
  const prevWarn = console.warn
  console.warn = () => {}
  try {
    for (const provider of [() => ({}), () => null, () => undefined, () => ({ Authorization: undefined, 'X-Tenant': 't1' }),
      () => { throw new Error('no session') }]) {
      setHostHeaderProvider(provider)
      await fetchWithPolicy('/mateu/v3/sync/x', { method: 'POST', headers: {} }, { actionId: '' })
      assert.equal((sent.at(-1).init?.headers || {}).Authorization, undefined, String(provider))
      assert.equal(authHeadersOf().Authorization, undefined, 'the sync callers too: ' + String(provider))
    }
    // standalone (no provider): the stored token is still what goes
    setHostHeaderProvider(null)
    await fetchWithPolicy('/mateu/v3/sync/x', { method: 'POST', headers: {} }, { actionId: '' })
    assert.equal(sent.at(-1).init.headers.Authorization, 'Bearer previous-user-token')
  } finally {
    console.warn = prevWarn
    globalThis.fetch = originalFetch
    if (originalStorage === undefined) delete globalThis.localStorage
    else globalThis.localStorage = originalStorage
    setHostHeaderProvider(null)
  }
})

// ── the mode switch ───────────────────────────────────────────────────────────────────────

test('embedded: the title is reported to the host (mateuTitle), never written to document.title', () => {
  const emitted = []
  setEmbeddedHost({ emit: (name, detail) => { emitted.push([name, detail]); return true } })
  try {
    assert.equal(isEmbedded(), true)
    setDocTitle('Orders')
    setDocTitle('')
    assert.deepEqual(emitted, [[EMBEDDED_EVENTS.title, { title: 'Orders' }]])
    assert.equal(emitEmbedded(EMBEDDED_EVENTS.ready, {}), true)
  } finally {
    setEmbeddedHost(null)
  }
  assert.equal(isEmbedded(), false)
  assert.equal(emitEmbedded(EMBEDDED_EVENTS.navigate, {}), true, 'standalone: nobody to ask, nothing cancelled')
})

test('the initial state seeds the NEXT load only', () => {
  assert.deepEqual(takeEmbeddedSeed(), {})
  setEmbeddedSeed({ name: 'Ada' })
  assert.deepEqual(takeEmbeddedSeed(), { componentState: { name: 'Ada' } })
  assert.deepEqual(takeEmbeddedSeed(), {})
  setEmbeddedSeed({})
  assert.deepEqual(takeEmbeddedSeed(), {})
})

test('the route a navigation names, and whether it happens inside', () => {
  assert.equal(navigationRouteOf({ event: { detail: { route: '/x' } } }), '/x')
  assert.equal(navigationRouteOf({ event: { detail: { currentId: '/y' } } }), '/y')
  assert.equal(navigationRouteOf({ event: { route: '/z' } }), '/z', 'an application event payload')
  assert.equal(navigationRouteOf({}), null)
  assert.equal(navigatesInside('internal', true), true)
  assert.equal(navigatesInside('internal', false), false, 'the host cancelled it')
  assert.equal(navigatesInside('host', true), false)
})

test('a content link is resolved against the BACKEND, not the host page', () => {
  const a = (href, attrs = {}) => ({ getAttribute: (n) => (n === 'href' ? href : attrs[n] != null ? attrs[n] : null) })
  const host = { href: 'https://vb.oraclecloud.com/ic/builder/rt/app/live/index.html' }
  assert.equal(embeddedRouteOfLink(a('/mateu/orders/7'), {}, 'https://erp.acme.com/mateu', host), '/orders/7',
    'an absolute path is resolved against the backend origin, and is a screen when it is under the mount')
  assert.equal(embeddedRouteOfLink(a('/other/x'), {}, 'https://erp.acme.com/mateu', host), null, 'another UI of that backend')
  assert.equal(embeddedRouteOfLink(a('https://erp.acme.com/mateu/orders/7'), {}, 'https://erp.acme.com/mateu', host), '/orders/7')
  assert.equal(embeddedRouteOfLink(a('orders/7'), {}, 'https://erp.acme.com/mateu', host), '/orders/7')
  assert.equal(embeddedRouteOfLink(a('https://other.com/x'), {}, 'https://erp.acme.com/mateu', host), null)
  assert.equal(embeddedRouteOfLink(a('/orders', { target: '_blank' }), {}, 'http://localhost:9005', host), null)
  assert.equal(embeddedRouteOfLink(a('/orders'), {}, 'http://localhost:9005', host), '/orders')
})

test('a navigation-requested on the DOCUMENT (the header arrows, go-to-parent) is the component\'s', () => {
  const inner = { nodeType: 1 }
  const element = { nodeType: 1, contains: (n) => n === inner }
  const doc = { nodeType: 9 }
  const ev = (target, detail) => ({ target, detail })
  const nav = (d) => (d.baseUrl ? { baseUrl: d.baseUrl } : undefined)
  assert.deepEqual(embeddedNavigationRequestOf(ev(doc, { route: 'loans/43' }), element, nav),
    { event: { detail: { route: 'loans/43', navigation: undefined } } }, 'the chains dispatch it on the document')
  assert.deepEqual(embeddedNavigationRequestOf(ev(inner, { route: '/inbox', baseUrl: '/_inbox' }), element, nav).event.detail,
    { route: '/inbox', navigation: { baseUrl: '/_inbox' } }, 'from inside: a widget link, with its pod')
  assert.equal(embeddedNavigationRequestOf(ev({ nodeType: 1 }, { route: 'x' }), element, nav), null, 'elsewhere in the host page: the host\'s')
  assert.equal(embeddedNavigationRequestOf(ev(doc, {}), element, nav), null, 'no route')
  // the chains that navigate this way are the content page's: the component takes them (the viewModel listens on the document)
  const vm = readFileSync(join(here, '..', 'embedded', 'mateu-ui', 'mateu-ui-viewModel.js'), 'utf8')
  assert.match(vm, /document\.addEventListener\('navigation-requested'/)
  assert.match(vm, /document\.removeEventListener\('navigation-requested'/)
})

// ── the runtime for VB's descriptors ──────────────────────────────────────────────────────

test('descriptor expressions: the whole grammar the page descriptors use, and nothing else', () => {
  const scope = { $event: { detail: { value: 7 }, force: 1 }, $current: { data: { id: 'a' } }, $application: { variables: { home: '/h' } } }
  assert.equal(evalDescriptorValue('{{ $event.detail.value }}', scope), 7)
  assert.equal(evalDescriptorValue('{{ !!$event.force }}', scope), true)
  assert.equal(evalDescriptorValue('{{ !$event.missing }}', scope), true)
  assert.equal(evalDescriptorValue('{{ true }}', scope), true)
  assert.equal(evalDescriptorValue('{{ $current.data.id }}', scope), 'a')
  assert.equal(evalDescriptorValue('{{ $current.nothing.deep }}', scope), undefined)
  assert.deepEqual(evalDescriptorValue({ detail: { route: '{{ $application.variables.home }}' } }, scope), { detail: { route: '/h' } })
  assert.equal(evalDescriptorValue('plain', scope), 'plain')
  assert.equal(evalDescriptorValue(-1, scope), -1)
  assert.throws(() => evalDescriptorExpression('alert(1)', scope), /unsupported/)
  // every parameter expression of the real descriptors evaluates (none needs more than this)
  const pages = [readJson(webApp('flows', 'main', 'pages', 'main-start-page.json')), readJson(webApp('pages', 'shell-page.json'))]
  let count = 0
  for (const page of pages) {
    for (const def of Object.values(page.eventListeners)) {
      for (const step of def.chains) {
        evalDescriptorValue(step.parameters || {}, { $event: {}, $current: {}, $application: { variables: {} }, $page: { variables: {} }, $variables: {} })
        count++
      }
    }
  }
  assert.ok(count > 100)
})

test('variables: defaults of their type, writes notify the binding, ADPs follow their source', () => {
  assert.equal(defaultOfVariable({ type: 'string' }), '')
  assert.equal(defaultOfVariable({ type: 'boolean' }), false)
  assert.deepEqual(defaultOfVariable({ type: 'any[]' }), [])
  assert.equal(defaultOfVariable({ type: 'any' }), undefined)
  const shared = { a: 1 }
  const copy = defaultOfVariable({ type: 'any', defaultValue: shared })
  assert.deepEqual(copy, shared)
  assert.notEqual(copy, shared, 'each runtime gets its own copy of an object default')
  const rt = createVbRuntime({
    app: { variables: { rows: { type: 'any', defaultValue: [{ id: 1 }] }, busy: { type: 'boolean' } }, constants: { mateuBaseUrl: { type: 'string', defaultValue: 'http://dev' } } },
    pages: [{ variables: { listADP: { type: 'vb/ArrayDataProvider2', defaultValue: { data: '{{ $application.variables.rows }}', keyAttributes: 'id' } } } }],
    observable, adpFactory, constants: { mateuBaseUrl: 'http://prod' },
  })
  assert.equal(rt.$application.constants.mateuBaseUrl, 'http://prod')
  assert.equal(rt.$application.variables.busy, false)
  assert.deepEqual(rt.$page.variables.listADP.rows, [{ id: 1 }], 'an ADP starts with its source')
  rt.$application.variables.rows = [{ id: 2 }, { id: 3 }]
  assert.deepEqual(rt.$page.variables.listADP.rows, [{ id: 2 }, { id: 3 }], 'and follows it')
  assert.equal(rt.bindingContext.$variables, rt.$page.variables)
})

test('listeners run their chains with $event/$current; Actions reach the runtime', async () => {
  const ran = []
  class Recorder extends EmbeddedActionChain {
    async run(context, params) {
      ran.push(['recorder', params])
      await embeddedActions.callChain(context, { chain: 'second', params: { n: 2 } })
    }
  }
  class Second extends EmbeddedActionChain {
    async run(context, params) {
      ran.push(['second', params])
      context.$page.variables.messageToast = 'hi'
      await embeddedActions.callComponentMethod(context, { selector: '#toast', method: 'open', params: ['x'] })
      await embeddedActions.fireDataProviderEvent(context, { target: context.$page.variables.bannerADP, add: { data: { id: 'b1' } } })
    }
  }
  const opened = []
  const root = { querySelector: (sel) => (sel === '#toast' ? { open: (a) => opened.push(a) } : null) }
  const rt = createVbRuntime({
    app: { variables: {} },
    pages: [{
      variables: { messageToast: { type: 'string' }, bannerADP: { type: 'vb/ArrayDataProvider2', defaultValue: { keyAttributes: 'id' } } },
      eventListeners: { clicked: { chains: [{ chain: 'recorder', parameters: { id: '{{ $current.data.id }}', value: '{{ $event.detail.value }}' } }] } },
    }],
    chains: { recorder: Recorder, second: Second },
    observable, adpFactory, root,
  })
  // JET calls an on-* listener with (event, data, bindingContext)
  rt.$listeners.clicked({ detail: { value: 'v' } }, {}, { $current: { data: { id: 'row1' } } })
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(ran, [['recorder', { id: 'row1', value: 'v' }], ['second', { n: 2 }]])
  assert.deepEqual(opened, ['x'])
  assert.equal(rt.$page.variables.messageToast, 'hi')
  assert.deepEqual(rt.$page.variables.bannerADP.rows, [{ id: 'b1' }])
  await embeddedActions.fireDataProviderEvent(rt.context(), { target: rt.$page.variables.bannerADP, remove: { keys: ['b1'] } })
  assert.deepEqual(rt.$page.variables.bannerADP.rows, [])
})

test('the Actions outside the runtime, a missing chain or element, a failing chain, notifications, refresh', async () => {
  assert.throws(() => embeddedActions.fireEvent({}, { name: 'x' }), /outside the embedded runtime/)
  const warnings = []
  const errors = []
  const was = { warn: console.warn, error: console.error }
  console.warn = (...a) => warnings.push(a[0])
  console.error = (...a) => errors.push(a[0])
  try {
    class Boom extends EmbeddedActionChain { async run() { throw new Error('boom') } }
    class Stale extends EmbeddedActionChain { async run() { throw Object.assign(new Error('old'), { stale: true }) } }
    const emitted = []
    const before = globalThis.document
    globalThis.document = { querySelector: (sel) => (sel === '#popup' ? { open: () => 'opened in the popup layer' } : null) }
    try {
      const rt = createVbRuntime({
        app: { variables: {} },
        pages: [{
          variables: { bannerADP: { type: 'vb/ArrayDataProvider2', defaultValue: { keyAttributes: 'id' } } },
          eventListeners: {
            fails: { chains: [{ chain: 'boom' }, { chain: 'stale' }, { chain: 'missing' }] },
            vbNotification: { chains: [{ chain: 'missing' }] },
          },
        }],
        chains: { boom: Boom, stale: Stale },
        observable, adpFactory, root: { querySelector: () => null },
        emit: (name, detail) => { emitted.push([name, detail]); return true },
      })
      await rt.runListener('fails', {}, undefined)
      await rt.runListener('nobody', {}, undefined)
      assert.deepEqual(emitted.filter(([n]) => n === EMBEDDED_EVENTS.error), [[EMBEDDED_EVENTS.error, { chain: 'boom', message: 'boom' }]], 'a stale chain is no error')
      assert.match(errors[0], /chain boom failed/)
      assert.ok(warnings.some((w) => /no chain missing/.test(w)))
      // an element found in the popup layer, outside the component; a missing one refuses
      assert.equal(await embeddedActions.callComponentMethod(rt.context(), { selector: '#popup', method: 'open' }), 'opened in the popup layer')
      await assert.rejects(embeddedActions.callComponentMethod(rt.context(), { selector: '#none', method: 'open' }), /no #none\.open\(\)/)
      // a notification reaches the host's message sink, then the page's listeners
      const messages = []
      rt.emitMessage = (n) => messages.push(n)
      await embeddedActions.fireNotificationEvent(rt.context(), { summary: 'Saved' })
      assert.deepEqual(messages, [{ summary: 'Saved' }])
      await embeddedActions.fireNotificationEvent(rt.context())
      // an unknown data provider is ignored; a refresh refreshes
      await embeddedActions.fireDataProviderEvent(rt.context(), { target: {}, refresh: null })
      await embeddedActions.fireDataProviderEvent(rt.context(), { target: rt.$page.variables.bannerADP, refresh: null })
      assert.equal(rt.adps.find((a) => a.provider === rt.$page.variables.bannerADP).refreshed, true)
    } finally {
      if (before === undefined) delete globalThis.document; else globalThis.document = before
    }
  } finally {
    console.warn = was.warn
    console.error = was.error
  }
  // a base url that is no url resolves no link
  assert.equal(embeddedRouteOfLink({ getAttribute: () => '/x' }, {}, 'http://[bad', undefined), null)
})

test('navigation the SCREEN asks for: mateuNavigate first; internal goes on, cancelled/host does not', async () => {
  const runs = []
  class Nav extends EmbeddedActionChain { async run(context, params) { runs.push(params) } }
  const emitted = []
  let cancel = false
  let policy = 'internal'
  const rt = createVbRuntime({
    app: { variables: {} },
    pages: [{ eventListeners: { 'application:mateuNavigate': { chains: [{ chain: 'onMateuNavigate', parameters: { event: '{{ $event }}', force: '{{ !!$event.force }}' } }] } } }],
    chains: { onMateuNavigate: Nav },
    observable, adpFactory,
    policy: () => policy,
    emit: (name, detail) => { emitted.push([name, detail]); return !(cancel && name === EMBEDDED_EVENTS.navigate) },
  })
  await embeddedActions.fireEvent(rt.context(), { name: 'application:mateuNavigate', payload: { route: '/products' } })
  assert.deepEqual(emitted.at(-1), [EMBEDDED_EVENTS.navigate, { route: '/products', force: false }])
  assert.equal(runs.length, 1)
  cancel = true
  await embeddedActions.fireEvent(rt.context(), { name: 'application:mateuNavigate', payload: { route: '/x' } })
  assert.equal(runs.length, 1, 'the host cancelled it')
  cancel = false
  policy = 'host'
  await embeddedActions.fireEvent(rt.context(), { name: 'application:mateuNavigate', payload: { route: '/y' } })
  assert.equal(runs.length, 1, 'the host owns navigation')
  assert.equal(emitted.filter(([n]) => n === EMBEDDED_EVENTS.navigate).length, 3)
  // what the HOST asks for (properties, methods) always happens, without asking it back
  await rt.callChain('onMateuNavigate', { event: { detail: { route: '/z' } }, force: true, __fromHost: true })
  assert.equal(runs.length, 2)
  assert.equal(runs[1].__fromHost, undefined, 'the marker does not reach the chain')
  assert.equal(emitted.filter(([n]) => n === EMBEDDED_EVENTS.navigate).length, 3)
})

test('actions are reported to the host (mateuAction); a failing chain reports mateuError', async () => {
  class Run extends EmbeddedActionChain { async run() { throw new Error('boom') } }
  const emitted = []
  const rt = createVbRuntime({
    app: { variables: {} },
    pages: [{ eventListeners: { act: { chains: [{ chain: 'runMateuAction', parameters: { actionId: '{{ $current.data.actionId }}' } }] } } }],
    chains: { runMateuAction: Run }, observable, adpFactory,
    emit: (name, detail) => { emitted.push([name, detail]); return true },
  })
  const prev = console.error
  console.error = () => {}
  await rt.runListener('act', {}, { data: { actionId: 'save' } })
  console.error = prev
  assert.deepEqual(emitted[0], [EMBEDDED_EVENTS.action, { actionId: 'save', parameters: {} }])
  assert.equal(emitted[1][0], EMBEDDED_EVENTS.error)
  assert.equal(emitted[1][1].message, 'boom')
})

// ── the content runtime: the same pieces as the standalone shell ──────────────────────────

test('the embedded content runtime installs what loadMateuShell installs (or says why not)', () => {
  const shell = readFileSync(webApp('pages', 'shell-page-chains', 'loadMateuShell.js'), 'utf8')
  const used = [...new Set([...shell.matchAll(/bridge\.(install\w+|set\w+Sink|setPollingRunner|trackPressedControls|mountSkipLink)\(/g)].map((m) => m[1]))]
  const covered = new Set([...CONTENT_INSTALLERS, ...CONTENT_ACTION_SINKS, ...Object.keys(NOT_IN_EMBEDDED)])
  const missing = used.filter((name) => !covered.has(name))
  assert.deepEqual(missing, [], 'add them to CONTENT_INSTALLERS / CONTENT_ACTION_SINKS, or to NOT_IN_EMBEDDED with the reason')
  // …and the installers are idempotent per page; the sinks follow the newest component
  const calls = []
  const b = new Proxy({}, { get: (t, name) => (name === 'connectivity' || name === 'setTransportHooks' ? undefined : (...args) => calls.push([name, args])) })
  const rt = createVbRuntime({ app: { variables: {} }, pages: [], observable, adpFactory })
  installEmbeddedContentRuntime(b, rt)
  installEmbeddedContentRuntime(b, rt)
  for (const name of CONTENT_INSTALLERS) assert.equal(calls.filter(([n]) => n === name).length, 1, name + ' once')
  for (const name of CONTENT_ACTION_SINKS) assert.equal(calls.filter(([n]) => n === name).length, 2, name + ' per component')
})

// ── the package ───────────────────────────────────────────────────────────────────────────

test('the view is the content page inside the shell frame, without the router outlet or the main landmark', () => {
  const shell = readFileSync(webApp('pages', 'shell-page.html'), 'utf8')
  const frame = frameOf(shell)
  assert.match(frame, /mateu-error-band/)
  assert.match(frame, /oj-sp-messages-banner/)
  assert.doesNotMatch(frame, /oj-sp-global-header|oj-sp-simple-ui-shell/, 'no shell chrome')
  const view = embeddedViewOf(shell, '<p id="content">page</p>')
  assert.match(view, /<p id="content">page<\/p>/)
  assert.doesNotMatch(view, /oj-vb-content|role="main"/)
  // the shell band sits OUTSIDE the content box, which holds the whole frame (with shell="true" that
  // box is the scroll container, so Spectra's stickies are relative to the content, not to the band)
  const scroller = view.indexOf('<div class="mateu-embedded-scroller"')
  assert.ok(scroller > 0, 'the content box')
  assert.ok(view.indexOf('mateu-embedded-shell') < scroller, 'the shell band comes before it')
  assert.ok(view.indexOf('mateu-error-band') > scroller && view.indexOf('<p id="content">') > scroller, 'the frame and the page inside it')
  assert.throws(() => frameOf('<div></div>'), /@embedded-frame/)
})

test('every component of the view has a module; a tag without one fails the build', () => {
  const modules = componentModulesOf('<oj-button></oj-button><oj-bind-if></oj-bind-if><oj-c-progress-bar></oj-c-progress-bar><oj-tab-bar></oj-tab-bar>',
    { 'oj-button': { path: 'ojs/ojbutton' }, 'oj-tab-bar': { path: 'ojs/ojtabbar' } })
  assert.ok(modules.includes('ojs/ojbutton') && modules.includes('oj-c/progress-bar') && modules.includes('ojs/ojknockout'))
  assert.ok(modules.includes(MODULE_ALIASES['ojs/ojtabbar']) && !modules.includes('ojs/ojtabbar'), 'oj-tab-bar lives in ojnavigationlist')
  assert.throws(() => componentModulesOf('<oj-mystery></oj-mystery>', {}), /oj-mystery/)
})

test('the chains bundle: VB modules resolved to the runtime; a foreign dependency fails the build', () => {
  const src = bundleChains({ a: "define(['vb/action/actionChain', 'vb/action/actions', 'resources/js/mateu-bridge'], (A, B, C) => class a extends A {});" })
  let factory
  const define = (deps, f) => { factory = f; assert.deepEqual(deps, ['./mateu-ui-bridge']) }
  new Function('define', src)(define)
  const bridge = { EmbeddedActionChain, embeddedActions }
  const chains = factory(bridge)
  assert.ok(new chains.a() instanceof EmbeddedActionChain)
  assert.throws(() => bundleChains({ b: "define(['ojs/ojcore'], () => 1)" }), /ojs\/ojcore/)
})

test('the style sheet: our classes stay global, JET overrides scoped, page and shell rules dropped', () => {
  assert.equal(scopeSelector('.mateu-fab'), '.mateu-fab')
  assert.equal(scopeSelector('#mateuPicker .x'), '#mateuPicker .x')
  assert.equal(scopeSelector('oj-action-card.mateu-row-card'), 'oj-action-card.mateu-row-card')
  assert.equal(scopeSelector('.oj-sp-foldout-layout-children-container'), 'mateu-ui .oj-sp-foldout-layout-children-container')
  assert.equal(scopeSelector('body::after'), null)
  assert.equal(scopeSelector('html.mateu-theme-dark .oj-panel'), null)
  assert.equal(scopeSelector('oj-sp-global-header oj-button'), 'mateu-ui oj-sp-global-header oj-button', 'the global header stays: shell="true" draws one')
  assert.equal(scopeSelector('oj-sp-simple-ui-shell .x'), null)
  const css = scopeCss('body { color: red }\n/* c */\n.a, .mateu-b { x: 1 }\n@media (max-width: 1px) { .c { y: 2 } body { z: 3 } }\n@keyframes k { to { opacity: 1 } }\n@media print { body { a: 1 } }')
  assert.match(css, /mateu-ui \.a,\n\.mateu-b \{ x: 1 \}/)
  assert.match(css, /@media \(max-width: 1px\) \{\nmateu-ui \.c \{ y: 2 \}\n\}/)
  assert.match(css, /@keyframes k \{ to \{ opacity: 1 \} \}/)
  assert.doesNotMatch(css, /color: red|@media print/)
})

test('the package: the files of a JET component, nothing from Oracle, a valid zip', () => {
  const { files, version } = componentFiles()
  assert.deepEqual(Object.keys(files).sort(), ['NOTICE.md', 'component.json', 'loader.js', 'mateu-ui-bridge.js', 'mateu-ui-chains.js',
    'mateu-ui-descriptors.js', 'mateu-ui-functions.js', 'mateu-ui-styles.css', 'mateu-ui-view.html', 'mateu-ui-viewModel.js'])
  const meta = JSON.parse(files['component.json'])
  assert.equal(meta.name, 'mateu-ui')
  assert.equal(meta.version, version)
  for (const p of ['baseUrl', 'route', 'params', 'initialState', 'appContext', 'token', 'headers', 'headersProvider', 'navigation', 'withCredentials']) assert.ok(meta.properties[p], p)
  for (const e of Object.values(EMBEDDED_EVENTS)) assert.ok(meta.events[e], 'event ' + e + ' declared')
  assert.equal(meta.properties.route.writeback, true)
  // nothing vendored: no Oracle module is DEFINED in the package (they are referenced by id/URL)
  for (const [name, content] of Object.entries(files)) {
    assert.doesNotMatch(content, /define\(\s*["'](ojs|oj-sp|oj-c|oj-dynamic|oj-oars)\//, name)
    assert.doesNotMatch(content, /Copyright \(c\) \d{4}, Oracle/, name)
  }
  for (const name of SHELL_CHAINS) assert.match(files['mateu-ui-chains.js'], new RegExp(`chains\\["${name}"\\]`))
  const descriptors = files['mateu-ui-descriptors.js']
  assert.match(descriptors, /"oj-sp":"https:\/\/static\.oracle\.com\/cdn\/spectra-ui\//, 'oj-sp is referenced by URL')
  // a zip: local headers for every file, the end-of-central-directory record, deterministic
  const zip = zipOf({ 'a.txt': 'hello', 'b.txt': 'world' })
  assert.equal(zip.readUInt32LE(0), 0x04034b50)
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50)
  assert.equal(zip.readUInt16LE(zip.length - 22 + 10), 2)
  assert.deepEqual(zipOf({ 'b.txt': 'world', 'a.txt': 'hello' }), zip)
})

test('the view binds only names the component defines: no VB context name survives (a VB host has its own)', () => {
  const { files } = componentFiles()
  const view = files['mateu-ui-view.html']
  const own = new Set(Object.values(EMBEDDED_BINDING_NAMES))
  // JET's own context names (the binding context of a for-each / template, a listener's event)
  const jet = new Set(['$current', '$event', '$data', '$parent', '$parents', '$root', '$index', '$context', '$element', '$props', '$properties', '$unique', '$uniqueId', '$slotCounts'])
  const names = bindingNamesOf(view)
  assert.ok(names.includes('$mateuApplication') && names.includes('$mateuFunctions'), names.join(' '))
  for (const name of names) assert.ok(own.has(name) || jet.has(name), name + ' is bound by the view and defined by nobody')
  for (const vb of Object.keys(EMBEDDED_BINDING_NAMES)) assert.doesNotMatch(view, new RegExp('\\' + vb + '(?![\\w$])'), vb + ' left in the view')
  // every $mateuFunctions.x the view calls is a method of the content page module
  const methods = pageFunctionsOf(view)
  assert.ok(methods.includes('serverSorted'))
  let Module
  // its bridge is the component's own: 'resources/js/…' is the VB app's path and resolves to nothing
  assert.match(files['mateu-ui-functions.js'], /define\(\['\.\/mateu-ui-bridge'\]/)
  new Function('define', files['mateu-ui-functions.js'])((deps, f) => { Module = f() })
  for (const m of methods) assert.ok(typeof Module.prototype[m] === 'function' || SHELL_FUNCTIONS.includes(m), '$functions.' + m)
  // the viewModel provides every one of the names
  for (const name of own) assert.match(files['mateu-ui-viewModel.js'], new RegExp('this\\.\\' + name + ' ='), name)
  assert.equal(withEmbeddedBindingNames('[[ $page.x + $pageSize + $functions.f($current) ]]'), '[[ $mateuPage.x + $pageSize + $mateuFunctions.f($current) ]]')
})

test('a VB host: the JET version range accepts the 2701 line, missing third-party paths are mapped with SRI', () => {
  const { files } = componentFiles()
  const meta = JSON.parse(files['component.json'])
  assert.equal(meta.jetVersion, '>=16.0.0', 'JET 2701.0.3-1 (VB 2701) is a version a <20 range refused')
  const descriptors = files['mateu-ui-descriptors.js']
  for (const [id, { path, integrity }] of Object.entries(THIRD_PARTY_FALLBACKS)) {
    assert.ok(descriptors.includes(JSON.stringify(id) + ':' + JSON.stringify(path)), id)
    for (const [url, hash] of Object.entries(integrity)) {
      assert.ok(url === path + '.js' || url.startsWith(path + '/'), url)
      assert.match(hash, /^sha512-/)
    }
  }
  assert.ok(THIRD_PARTY_FALLBACKS['oj-fa-dom-purify'], 'oj-sp hero-search-page / media-section / output-rich-text need it')
})

test('shell="true": a boolean property, a change of it boots again', () => {
  assert.equal(embeddedConfigOf({}).shell, false)
  assert.equal(embeddedConfigOf({ shell: 'true' }).shell, true)
  assert.equal(embeddedConfigOf({ shell: true }).shell, true)
  const a = embeddedConfigOf({ baseUrl: 'https://x.io' })
  assert.equal(propertyChangeOf(a, embeddedConfigOf({ baseUrl: 'https://x.io', shell: true })), 'boot')
})

test('shell="true": the header and menu band variables come from the App (logo from the backend root); off, nothing', () => {
  const nav = { title: 'Museums', menuTree: [{ id: '/welcome', label: 'Home' }, { id: '/explore', label: 'Explore', hasChildren: true, children: [] }], items: [{ id: '/welcome' }] }
  const on = embeddedShellVarsOf(nav, { logo: '/images/museum.svg' }, { shell: true, baseUrl: 'https://museums.ec1.mateu.io' })
  assert.equal(on.mateuEmbeddedShell, true)
  assert.equal(on.mateuShellTitle, 'Museums')
  assert.equal(on.mateuMenuSubheader, true)
  assert.equal(on.mateuMenuSections, false, 'every variant is drawn as the band')
  assert.equal(on.mateuMenuTree.length, 2)
  assert.equal(on.mateuShellLogo, 'https://museums.ec1.mateu.io/images/museum.svg')
  const off = embeddedShellVarsOf(nav, { logo: '/x.svg' }, { shell: false, baseUrl: '' })
  assert.deepEqual(off, { mateuEmbeddedShell: false, mateuMenuSubheader: false, mateuMenuSections: false })
  assert.equal(embeddedShellVarsOf(nav, null, { shell: true }).mateuEmbeddedShell, false, 'a mount without an App has no shell to draw')
})

test('shell="true": the view carries the global header and the shell page\'s menu band, behind the flag; their chains and functions are shipped', () => {
  const shellHtml = readFileSync(webApp('pages', 'shell-page.html'), 'utf8')
  assert.match(shellMenuOf(shellHtml), /mateu-subheader-menu/)
  assert.match(embeddedShellOf(shellHtml), /^<oj-bind-if test="\[\[ \$application\.variables\.mateuEmbeddedShell \]\]">/)
  const { files } = componentFiles()
  const view = files['mateu-ui-view.html']
  assert.match(view, /<oj-sp-global-header class="mateu-embedded-global-header"/)
  assert.match(view, /\$mateuApplication\.variables\.mateuEmbeddedShell/)
  for (const name of ['onMateuTopbarNav', 'onMateuSubheaderHome', 'toggleMateuWidgetPopup']) assert.ok(SHELL_CHAINS.includes(name), name)
  // the bridge RETURNS them (make-amd's list): a function only defined inside it is not reachable
  const bridge = loadBridge()
  for (const name of SHELL_FUNCTIONS) assert.equal(typeof bridge[name], 'function', 'bridge.' + name)
  assert.ok(EMBEDDED_VARIABLES.mateuEmbeddedShell)
  assert.match(files['mateu-ui-descriptors.js'], /"mateuEmbeddedShell"/)
  assert.ok(JSON.parse(files['component.json']).properties.shell)
  // every listener the view binds is a descriptor's
  const listeners = new Set([...view.matchAll(/\$mateuListeners\.(\w+)/g)].map((m) => m[1]))
  const declared = new Set(JSON.parse(files['mateu-ui-descriptors.js'].replace(/^[\s\S]*?define\(\[\], \(\) => \(/, '').replace(/\)\);\s*$/, '')).pages.flatMap((p) => Object.keys(p.eventListeners || {})))
  for (const l of listeners) assert.ok(declared.has(l), 'listener ' + l)
})

test('a variable whose default is an expression is evaluated, follows its references and stops once written', () => {
  const vals = []
  const observable = (initial) => { let v = initial; const f = (n) => { if (n === undefined) return v; v = n; vals.push(n) }; return f }
  const adpFactory = () => { const provider = { fetchFirst() {}, isEmpty: () => 'no' }; return { provider, setData() {}, add() {}, remove() {}, refresh() {} } }
  const rt = createVbRuntime({
    app: { variables: { header: { type: 'any', defaultValue: { label: 'Artwork' } } } },
    pages: [{ variables: {
      switcherADP: { type: 'vb/ArrayDataProvider2', defaultValue: { keyAttributes: 'id' } },
      switcher: { type: 'any', defaultValue: { data: '{{ $page.variables.switcherADP }}', itemText: 'label', labelHint: '{{ $application.variables.header.label }}' } },
    } }],
    chains: {}, observable, adpFactory,
  })
  const s = rt.$page.variables.switcher
  assert.equal(typeof s.data.isEmpty, 'function', 'data is the DataProvider, not the "{{ }}" text')
  assert.equal(s.labelHint, 'Artwork')
  rt.$application.variables.header = { label: 'Museum' }
  assert.equal(rt.$page.variables.switcher.labelHint, 'Museum', 'follows what it reads')
  rt.$page.variables.switcher = { data: null, labelHint: 'mine' }
  rt.$application.variables.header = { label: 'Again' }
  assert.equal(rt.$page.variables.switcher.labelHint, 'mine', 'a written variable keeps what was written')
  assert.ok(hasDescriptorExpression({ a: ['{{ x }}'] }) && !hasDescriptorExpression({ a: 'plain' }))
  assert.deepEqual(descriptorReferencesOf({ a: '{{ $variables.x }}', b: '{{ $application.variables.y.z }}' }).sort(), ['app.y', 'page.x'])
})

test('base-url and route typed with spaces (a VB Properties pane) are trimmed', () => {
  const c = embeddedConfigOf({ baseUrl: 'https://museums.ec1.mateu.io ', route: ' artworks ' })
  assert.equal(c.baseUrl, 'https://museums.ec1.mateu.io')
  assert.equal(c.route, 'artworks')
  assert.equal(embeddedConfigOf({ baseUrl: '  https://x.io/mateu/ \n' }).baseUrl, 'https://x.io/mateu')
})

// ── design time: the Visual Builder designer ──────────────────────────────────────────────

const designerCanvas = { search: '?vbdt:editModeComChannelUrl=https%3A%2F%2Fvb.example.com%2Fic%2Fbuilder%2Fdesign%2Fx&vbdt:editModeComChannelClass=vbdt%2Fx', pathname: '/ic/builder/rt/app/1.0/webApps/web/', origin: 'https://vb.example.com' }
const designerPath = { search: '', pathname: '/ic/builder/design/app/1.0/preview/webApps/web/', origin: 'https://vb.example.com' }
const runningPage = { search: '?x=1', pathname: '/host/index.html', origin: 'https://erp.acme.com' }

test('design time: the VB designer is told by its vbdt: parameters (or its /ic/builder/design/ path)', () => {
  assert.equal(isVbDesignTime(designerCanvas), true)
  assert.equal(isVbDesignTime({ search: '?vbdt%3ApreferExtensionVersion=1' }), true, 'an encoded key counts')
  assert.equal(isVbDesignTime({ search: '?route=vbdt' }), false, 'a VALUE named vbdt does not')
  assert.equal(isVbDesignTime(runningPage), false)
  assert.equal(isVbDesignTime(null), false)
  assert.equal(isVbDesignerPage(designerPath), true)
  assert.equal(isVbDesignerPage(runningPage), false)
  assert.equal(isVbDesignerPage(undefined), false)
})

test("design time survives VB's router dropping the vbdt: parameters: the runtime's environment class is the designer's", () => {
  const envWith = (mapped, own) => ({
    requirejs: { s: { contexts: { _: { config: { map: { '*': mapped ? { vbRuntimeEnvironmentClass: mapped } : {} } } } } } },
    vbInitConfig: own ? { RUNTIME_ENV_CLASS: own } : {},
  })
  const rewritten = { search: '?baseUrl=%20', pathname: '/ic/builder/rt/app/live/webApps/web/' }
  assert.equal(isVbDesignTime(rewritten, envWith('vbdt/designerEnvironment')), true)
  assert.equal(isVbDesignTime(rewritten, envWith(VB_RUNTIME_ENVIRONMENT_CLASS)), false, 'the runtime\'s own class')
  assert.equal(isVbDesignTime(rewritten, envWith('acme/env', 'acme/env')), false, 'an app\'s own RUNTIME_ENV_CLASS is not the designer')
  assert.equal(isVbDesignTime(rewritten, envWith(null)), false, 'no mapping: not VB')
  assert.equal(isVbDesignTime(rewritten, {}), false, 'a plain JET page')
  assert.equal(isVbDesignTime(rewritten, undefined), false)
  assert.deepEqual(embeddedStartOf(embeddedConfigOf({}), rewritten, envWith('vbdt/designerEnvironment')), { start: 'placeholder' })
})

test('the start rule: a base-url boots; none boots on the page\'s origin, except in the designer (placeholder)', () => {
  const none = embeddedConfigOf({ baseUrl: '   ' })
  const some = embeddedConfigOf({ baseUrl: 'https://erp.acme.com/mateu' })
  assert.deepEqual(embeddedStartOf(none, designerCanvas), { start: 'placeholder' })
  assert.deepEqual(embeddedStartOf(none, designerPath), { start: 'placeholder' })
  assert.deepEqual(embeddedStartOf(none, runningPage), { start: 'boot' }, 'a real same-origin deployment still calls its origin')
  assert.deepEqual(embeddedStartOf(some, designerCanvas), { start: 'boot' })
  assert.deepEqual(embeddedStartOf(some, runningPage), { start: 'boot' })
  assert.deepEqual(embeddedStartOf(undefined, undefined), { start: 'boot' })
  assert.equal(embeddedPlaceholderVarsOf('').mateuEmbeddedPlaceholderDetail, '')
  assert.equal(embeddedPlaceholderVarsOf('Not found').mateuEmbeddedPlaceholderDetail, 'Could not load the screen: Not found')
})

/** A bridge stand-in for startEmbedded/bootEmbedded: records what it is asked, fails on demand. */
function fakeBridge(failWith) {
  const asked = []
  return {
    asked,
    bootstrapShell: async (base) => {
      asked.push(['bootstrapShell', base])
      if (failWith) throw failWith
      return { fragments: [] }
    },
    bootstrapHasApp: () => true,
    setMountWithoutApp: () => {},
    reduceContexts: () => ({ contexts: {}, stack: [], shell: null }),
    shellNavOf: () => ({ homeRoute: '/home', menuTree: [] }),
    routeUnderMount: (r) => r,
  }
}
const startRuntime = () => {
  const chains = []
  const rt = createVbRuntime({
    app: { variables: { ...EMBEDDED_VARIABLES, mateuLastError: { type: 'string' }, mateuAppState: { type: 'object' }, mateuRegistry: { type: 'object' }, mateuShellSST: { type: 'string' }, mateuHomeRoute: { type: 'string' } } },
    pages: [], observable, adpFactory,
    chains: { onMateuNavigate: class { run(ctx, params) { chains.push(params.event.detail.route) } } },
  })
  return { rt, chains }
}

test('designer + no base-url: NO request, the placeholder; a base-url set later boots and hides it', async () => {
  const b = fakeBridge()
  const { rt, chains } = startRuntime()
  const decision = await startEmbedded(b, rt, embeddedConfigOf({ baseUrl: '' }), designerCanvas)
  assert.equal(decision.start, 'placeholder')
  assert.deepEqual(b.asked, [], 'nothing is called')
  assert.deepEqual(chains, [])
  assert.equal(rt.$application.variables.mateuEmbeddedPlaceholder, true)
  assert.equal(rt.$application.variables.mateuEmbeddedPlaceholderDetail, '')
  await startEmbedded(b, rt, embeddedConfigOf({ baseUrl: 'https://erp.acme.com/mateu' }), designerCanvas)
  assert.deepEqual(b.asked, [['bootstrapShell', 'https://erp.acme.com/mateu']])
  assert.deepEqual(chains, ['/home'])
  assert.equal(rt.$application.variables.mateuEmbeddedPlaceholder, false)
})

test('a running page with no base-url still calls its own origin (same-origin deployments)', async () => {
  const b = fakeBridge()
  const { rt, chains } = startRuntime()
  const decision = await startEmbedded(b, rt, embeddedConfigOf({}), runningPage)
  assert.equal(decision.start, 'boot')
  assert.deepEqual(b.asked, [['bootstrapShell', '']])
  assert.deepEqual(chains, ['/home'])
  assert.equal(rt.$application.variables.mateuEmbeddedPlaceholder, false)
})

test('designer + a base-url that fails: the placeholder with the reason, not the error band; at run time it throws', async () => {
  const failure = Object.assign(new Error('x'), { failure: { kind: 'notFound', message: 'This is no longer available.', status: 404 } })
  const { rt } = startRuntime()
  await startEmbedded(fakeBridge(failure), rt, embeddedConfigOf({ baseUrl: 'https://wrong.example.com' }), designerCanvas)
  assert.equal(rt.$application.variables.mateuEmbeddedPlaceholder, true)
  assert.equal(rt.$application.variables.mateuEmbeddedPlaceholderDetail, 'Could not load the screen: This is no longer available.')
  assert.equal(rt.$application.variables.mateuLastError, '')
  // a failure without a classified reason still says something
  await startEmbedded(fakeBridge(new Error('boom')), rt, embeddedConfigOf({ baseUrl: 'https://wrong.example.com' }), designerPath)
  assert.equal(rt.$application.variables.mateuEmbeddedPlaceholderDetail, 'Could not load the screen: boom')
  // a stale boot (a newer one took over) is not a failure to show
  await assert.rejects(startEmbedded(fakeBridge({ stale: true }), rt, embeddedConfigOf({ baseUrl: 'https://x.io' }), designerCanvas))
  // run time: reported as always (the component's mateuError), no placeholder
  const run = startRuntime().rt
  await assert.rejects(startEmbedded(fakeBridge(failure), run, embeddedConfigOf({ baseUrl: 'https://wrong.example.com' }), runningPage))
  assert.equal(run.$application.variables.mateuEmbeddedPlaceholder, false)
})

test('a request that fails in the designer feeds the placeholder through the transport hooks; at run time the error band', async () => {
  let hooks = null
  const b = { setTransportHooks: (h) => { hooks = h } }
  const { rt } = startRuntime()
  const vars = rt.$application.variables
  installEmbeddedContentRuntime(b, rt)
  await startEmbedded(fakeBridge(), rt, embeddedConfigOf({ baseUrl: 'https://erp.acme.com/mateu' }), designerCanvas)
  hooks.onSettle({ failure: { kind: 'notFound', message: 'Gone' } })
  assert.equal(vars.mateuEmbeddedPlaceholder, true)
  assert.equal(vars.mateuEmbeddedPlaceholderDetail, 'Could not load the screen: Gone')
  assert.equal(vars.mateuLastError, '')
  await startEmbedded(fakeBridge(), rt, embeddedConfigOf({ baseUrl: 'https://erp.acme.com/mateu' }), runningPage)
  hooks.onSettle({ failure: { kind: 'notFound', message: 'Gone' } })
  assert.equal(vars.mateuEmbeddedPlaceholder, false)
  assert.equal(vars.mateuLastError, 'Gone')
  hooks.onSettle({ failure: { kind: 'cancelled', message: 'x' } })
  assert.equal(vars.mateuLastError, 'Gone')
})

test('the view carries the placeholder (chrome text, six languages) and hides the frame while it shows', () => {
  const view = componentFiles().files['mateu-ui-view.html']
  assert.ok(view.includes('class="mateu-embedded-placeholder"'))
  assert.ok(view.includes('$mateuApplication.translations.appBundle.embeddedPlaceholderHint'))
  assert.ok(view.includes('<div class="mateu-embedded-scroller" :hidden="[[ $mateuApplication.variables.mateuEmbeddedPlaceholder ]]">'))
  assert.ok(view.indexOf('mateu-embedded-placeholder') < view.indexOf('mateu-embedded-scroller'))
  assert.ok(EMBEDDED_VARIABLES.mateuEmbeddedPlaceholder && EMBEDDED_VARIABLES.mateuEmbeddedPlaceholderDetail)
  for (const lang of FULL_LANGUAGES) {
    assert.ok(CHROME_TEXTS[lang].embeddedPlaceholderHint, lang + ' hint')
    assert.ok(CHROME_TEXTS[lang].embeddedPlaceholderFailed.includes('{reason}'), lang + ' failure')
  }
  assert.ok(componentFiles().files['mateu-ui-styles.css'].includes('mateu-ui .mateu-embedded-placeholder {'))
})

// ── the REAL bridge and chains on the embedded runtime ────────────────────────────────────

/** The generated bridge (the one both modes ship), loaded with stand-ins for its JET modules. */
function loadBridge() {
  let api
  const define = (deps, factory) => {
    const stub = function Stub() {}
    stub.IntlNumberConverter = function () {}
    stub.KeySetImpl = function () {}
    stub.RowDataGridProvider = function () {}
    api = factory((ids, ok) => ok && ok(), stub, stub, stub, stub, stub, stub)
  }
  new Function('define', readFileSync(webApp('resources', 'js', 'mateu-bridge.js'), 'utf8'))(define)
  return api
}

/** The generated chains bundle over that bridge. */
function loadChains(bridge) {
  let chains
  new Function('define', componentFiles().files['mateu-ui-chains.js'])((deps, factory) => { chains = factory(bridge) })
  return chains
}

test('end to end in Node: the properties become the requests the real chains send', async () => {
  // the little of a browser the chains touch (the page's language, its URL — that they must NOT
  // change —, element lookups that find nothing in Node)
  const hadWindow = 'window' in globalThis
  const hadDocument = 'document' in globalThis
  const location = { href: 'https://vb.example.com/host/index.html', pathname: '/host/index.html', search: '', hash: '', origin: 'https://vb.example.com' }
  const history = { pushState: () => { throw new Error('the host URL was pushed') }, replaceState: () => { throw new Error('the host URL was replaced') } }
  const element = () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} } })
  globalThis.window = globalThis
  globalThis.location = location
  globalThis.history = history
  globalThis.document = {
    title: 'Host title',
    documentElement: { lang: 'en' },
    body: element(),
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: element,
    addEventListener() {},
    dispatchEvent: () => true,
  }
  const bridge = loadBridge()
  const chains = loadChains(bridge)
  const fixture = (name) => readFileSync(join(here, 'fixtures', 'real', name), 'utf8')
  const original = globalThis.fetch
  const sent = []
  globalThis.fetch = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body || '{}'), headers: init.headers })
    const body = sent[sent.length - 1].body.actionId === '__load__' ? fixture('app.json') : fixture('load-form.json')
    return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  const emitted = []
  const app = readJson(webApp('app-flow.json'))
  const pages = [readJson(webApp('flows', 'main', 'pages', 'main-start-page.json')), readJson(webApp('pages', 'shell-page.json'))]
  const rt = bridge.createVbRuntime({
    app, pages, chains, observable, adpFactory,
    constants: { mateuBaseUrl: '' },
    translations: { appBundle: bridge.chromeTextsOf('en') },
    emit: (name, detail) => { emitted.push([name, detail]); return true },
    policy: () => 'internal',
  })
  bridge.setEmbeddedHost({ emit: (name, detail) => { emitted.push([name, detail]); return true } })
  const quiet = { warn: console.warn, error: console.error, debug: console.debug }
  console.warn = () => {}
  console.debug = () => {}
  try {
    const config = bridge.embeddedConfigOf({
      baseUrl: 'https://erp.acme.com/mateu', route: 'person/:id', params: { id: 7, tab: 'main' },
      initialState: { name: 'Seeded' }, appContext: { hotel: 'H1' }, token: 'host-token',
    })
    await bridge.bootEmbedded(bridge, rt, config)
    // 1. the App of the mount: the bootstrap, with the host's identity
    assert.equal(sent[0].url, 'https://erp.acme.com/mateu/mateu/v3/sync/_no_route')
    assert.equal(sent[0].body.actionId, '__load__')
    assert.equal(sent[0].headers.Authorization, 'Bearer host-token')
    assert.deepEqual(sent[0].body.appState, { hotel: 'H1' }, 'the app context rides the shell\'s first load too')
    // 2. the screen: the composed route, the seed and the app context, with the same identity
    const load = sent.find((s) => s.url.includes('/mateu/v3/sync/') && s.body.actionId !== '__load__')
    // …with the params that are not path params as its URL's query, which the server seeds
    // (query > defaults); the route itself stays clean
    assert.equal(load.url, 'https://erp.acme.com/mateu/mateu/v3/sync/person/7?tab=main')
    assert.equal(load.body.route, '/person/7')
    assert.deepEqual(load.body.componentState, { name: 'Seeded' })
    assert.deepEqual(load.body.appState, { hotel: 'H1' })
    assert.equal(load.headers.Authorization, 'Bearer host-token')
    // 3. painted: the content variables the page binds, and the host told
    assert.equal(rt.$application.variables.mateuHostTitle, 'Person')
    assert.ok(rt.$application.variables.mateuFormFieldsList.length > 0, 'the form fields are projected')
    assert.deepEqual(emitted.filter(([n]) => n === EMBEDDED_EVENTS.ready), [[EMBEDDED_EVENTS.ready, { route: '/person/7?tab=main' }]])
    assert.ok(emitted.some(([n, d]) => n === EMBEDDED_EVENTS.title && d.title === 'Person'))
    // the seed was for the FIRST load only
    const before = sent.length
    await bridge.navigateEmbedded(rt, { ...config, initialState: null, route: 'person/:id', params: { id: 8 } })
    const next = sent.slice(before).find((s) => s.url.includes('/sync/person/8'))
    assert.ok(next, 'a property change loads the new route')
    assert.deepEqual(next.body.componentState, {})
    // the host page is untouched: its title (history would have thrown)
    assert.equal(document.title, 'Host title')
  } finally {
    globalThis.fetch = original
    if (!hadWindow) delete globalThis.window
    if (!hadDocument) delete globalThis.document
    delete globalThis.location
    delete globalThis.history
    Object.assign(console, quiet)
    bridge.setEmbeddedHost(null)
    bridge.setHostHeaderProvider(null)
  }
})

for (const [name, fn] of tests) {
  try {
    await fn()
    passed++
    console.log('  ✓ ' + name)
  } catch (e) {
    console.error('  ✗ ' + name)
    console.error(e)
    process.exit(1)
  }
}
{
  const { watchNarrowElement } = await import('./viewport.mjs')
  let report, off = false
  class FakeObserver { constructor(cb) { report = cb } observe() {} disconnect() { off = true } }
  const element = { getBoundingClientRect: () => ({ width: 360 }) }
  const said = []
  const stop = watchNarrowElement(element, (n) => said.push(n), FakeObserver)
  report([{ contentRect: { width: 900 } }])
  report([{ contentRect: { width: 0 } }]) // hidden: no width is not a phone
  report([{ contentRect: { width: 599 } }])
  stop()
  assert.deepEqual([said, off], [[true, false, true], true])
  const viewModel = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../embedded/mateu-ui/mateu-ui-viewModel.js'), 'utf-8')
  assert.match(viewModel, /watchNarrowElement\(this\._element[\s\S]*mateuNarrow/)
  passed++
  console.log('  ✓ embedded: the phone layouts follow the width of the component, not of the window')
}
console.log(`${passed} embedded tests OK`)
