// Offline operation on the Redwood renderer, the bridge's half (offline.mjs + transport.callMateu):
// the choke point's rules — the server first, a covered request answered by the copy when the
// connection is down or the server cannot be reached, an offline-capable shell starting the
// machinery, a remembered app starting it before the first request — over a fake machinery.
// Run: node test-offline.mjs (npm test runs it).
import assert from 'node:assert/strict'
import {
  REMEMBERED_OFFLINE_KEY, offlineAppOf, offlineCallOf, rememberedOfflineApps, rememberOfflineApp, resetOfflineForTests,
  loadOfflineModule, openOfflineSyncPanel, setOfflineModuleLoader, setOfflinePorts, subscribeOffline, viaOffline, offlineAnswererFor,
} from './offline.mjs'
import { SIGN_IN_KIND_KEY, offlineIdentityOf, noteAnsweredNobody, noteUnauthorized, resetOfflineIdentityForTests } from './offlineIdentity.mjs'
import { readFileSync } from 'node:fs'
import { callMateu, isUnreachableFailure, offlinePortsFor } from './transport.mjs'
import { connectivity, setBuiltInReauthentication } from './resilience.mjs'

let passed = 0
const queue = []
const test = (name, fn) => queue.push({ name, fn })

class MemoryStorage {
  constructor() { this.map = new Map() }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null }
  setItem(k, v) { this.map.set(k, String(v)) }
  removeItem(k) { this.map.delete(k) }
}
globalThis.localStorage = new MemoryStorage()

const shellAnswer = { fragments: [{ component: { metadata: { type: 'App', offline: true, rootRoute: '', serverSideType: 'app.Shell' } } }] }
const plainAnswer = { fragments: [{ component: { metadata: { type: 'Page' } } }] }

/** A fake machinery: covers /orders, answers locally with a marker, records what it observed. */
function fakeMachinery({ offlineNow = false } = {}) {
  const seen = { observed: [], answered: [], started: [] }
  const answerer = {
    covers: (call) => call.route.startsWith('/orders'),
    offlineNow: () => offlineNow,
    observe: async (call, inc) => { seen.observed.push(call.actionId); return { ...inc, observed: true } },
    answer: async (call) => { seen.answered.push(call.actionId); return { local: true, route: call.route } },
  }
  const mod = {
    startRedwoodOffline: async (base, app, ports) => { seen.started.push({ base, app, ports }); return answerer },
    offlineBannerText: () => 'Offline — data from 2 h ago',
    onOfflineBannerText: () => () => undefined,
    openSyncPanel: () => undefined,
  }
  setOfflineModuleLoader(async () => mod)
  setOfflinePorts((base) => ({ base }))
  return seen
}

const offlineError = () => Object.assign(new TypeError('Failed to fetch'), { failure: { kind: 'offline' } })

test('the shape a request is handed to the copy in', () => {
  assert.deepEqual(offlineCallOf({ route: '/orders', actionId: 'save', componentState: { a: 1 } }), {
    route: '/orders', consumedRoute: '', actionId: 'save', serverSideType: null, initiatorComponentId: '', componentState: { a: 1 }, parameters: {},
  })
  assert.deepEqual(offlineAppOf(shellAnswer), { route: '', serverSideType: 'app.Shell' })
  assert.equal(offlineAppOf(plainAnswer), null)
  assert.equal(isUnreachableFailure(offlineError()), true)
  assert.equal(isUnreachableFailure({ failure: { kind: 'forbidden' } }), false)
})

test('an app that never said it works offline: straight to the server, nothing started', async () => {
  resetOfflineForTests()
  globalThis.localStorage = new MemoryStorage()
  const seen = fakeMachinery()
  const answer = await viaOffline('', offlineCallOf({ route: '/orders' }), async () => plainAnswer, isUnreachableFailure)
  assert.equal(answer, plainAnswer)
  assert.equal(seen.started.length, 0)
  await assert.rejects(viaOffline('', offlineCallOf({ route: '/orders' }), async () => { throw offlineError() }, isUnreachableFailure))
})

test('an offline-capable shell starts the machinery (remembered for the next visit) and then the copy answers', async () => {
  resetOfflineForTests()
  globalThis.localStorage = new MemoryStorage()
  const seen = fakeMachinery()
  const views = []
  subscribeOffline((v) => views.push(v))
  const first = await viaOffline('', offlineCallOf({ route: '', consumedRoute: '_empty' }), async () => shellAnswer, isUnreachableFailure)
  assert.equal(first, shellAnswer, 'the shell is not held back')
  await offlineAnswererFor('')
  assert.equal(seen.started.length, 1)
  assert.deepEqual(rememberedOfflineApps()[''], { route: '', serverSideType: 'app.Shell' })
  assert.ok(JSON.parse(localStorage.getItem(REMEMBERED_OFFLINE_KEY))[''])
  assert.deepEqual(views.at(-1), { capable: true, text: 'Offline — data from 2 h ago' })

  // online: the server first, the answer observed
  const online = await viaOffline('', offlineCallOf({ route: '/orders', actionId: 'search' }), async () => plainAnswer, isUnreachableFailure)
  assert.equal(online.observed, true)
  // the server cannot be reached: a covered request is answered by the copy, with `covered` told to the sender
  let coveredFlag = null
  const local = await viaOffline('', offlineCallOf({ route: '/orders', actionId: 'save' }), async (covered) => { coveredFlag = covered; throw offlineError() }, isUnreachableFailure)
  assert.deepEqual(local, { local: true, route: '/orders' })
  assert.equal(coveredFlag, true)
  // not covered: the failure stands
  await assert.rejects(viaOffline('', offlineCallOf({ route: '/elsewhere' }), async () => { throw offlineError() }, isUnreachableFailure))
  // a refusal is not "unreachable": it stands even on a covered screen
  await assert.rejects(viaOffline('', offlineCallOf({ route: '/orders' }), async () => { throw { failure: { kind: 'forbidden' } } }, isUnreachableFailure))
  // the sync's own calls never go through the copy
  let sent = false
  await viaOffline('', offlineCallOf({ route: '', actionId: '_offline-pull' }), async (covered) => { sent = covered === false; return plainAnswer }, isUnreachableFailure)
  assert.ok(sent)
})

test('a remembered app starts before its first request, and with the connection known down nothing is sent', async () => {
  resetOfflineForTests()
  globalThis.localStorage = new MemoryStorage()
  rememberOfflineApp('', { route: '', serverSideType: 'app.Shell' })
  const seen = fakeMachinery({ offlineNow: true })
  let sent = 0
  const local = await viaOffline('', offlineCallOf({ route: '/orders' }), async () => { sent++; return plainAnswer }, isUnreachableFailure)
  assert.deepEqual(local, { local: true, route: '/orders' })
  assert.equal(sent, 0)
  assert.equal(seen.started.length, 1)
  rememberOfflineApp('', null)
  assert.equal(rememberedOfflineApps()[''], undefined)
})

test('callMateu: an offline-capable app\'s covered screen is answered by the copy when fetch fails', async () => {
  resetOfflineForTests()
  globalThis.localStorage = new MemoryStorage()
  rememberOfflineApp('', { route: '', serverSideType: 'app.Shell' })
  fakeMachinery()
  connectivity.reset()
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  try {
    const answer = await callMateu('', { route: '/orders', actionId: '' }, { view: null })
    assert.deepEqual(answer, { local: true, route: '/orders' })
    // another origin's island never goes through the copy
    await assert.rejects(callMateu('', { route: '/orders', actionId: '' }, { view: null, isolated: true }))
  } finally {
    globalThis.fetch = realFetch
    connectivity.reset()
  }
})

test('the ports: the machinery\'s calls go straight to the server with its headers (never through the copy)', async () => {
  resetOfflineForTests()
  const realFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (url, init) => {
    requests.push({ url, init })
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => plainAnswer }
  }
  const shell = { notified: [], opened: [] }
  try {
    const ports = offlinePortsFor('', { locale: () => 'es', notify: (t) => shell.notified.push(t), openRoute: (r) => shell.opened.push(r) })
    const answer = await ports.call({ route: '', actionId: '_offline-push', parameters: { dataset: 'orders' } }, { 'Idempotency-Key': 'k1' })
    assert.deepEqual(answer, plainAnswer)
    assert.match(requests[0].url, /\/mateu\/v3\/sync\/_no_route$/)
    assert.equal(requests[0].init.headers['Idempotency-Key'], 'k1')
    assert.equal(JSON.parse(requests[0].init.body).actionId, '_offline-push')
    assert.equal(ports.locale(), 'es')
    ports.notify('kept', 'info')
    ports.openRoute('/orders/1/edit')
    assert.deepEqual(shell, { notified: ['kept'], opened: ['/orders/1/edit'] })
    assert.equal(ports.classify(offlineError()).kind, 'offline')
  } finally {
    globalThis.fetch = realFetch
  }
})

test('the ports: a change refused with 401 is sent again only if the same person signs in', async () => {
  resetOfflineForTests()
  const { fetch: realFetch, document: realDocument, CustomEvent: realEvent } = globalThis
  globalThis.document = { dispatchEvent: () => true }
  globalThis.CustomEvent = class {}
  try {
    for (const same of [true, false]) {
      let sent = 0
      let theirs = true
      globalThis.fetch = async () => (++sent === 1
        ? { ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' }
        : { ok: true, status: 200, headers: { get: () => null }, json: async () => plainAnswer })
      setBuiltInReauthentication(({ retry }) => { theirs = same; retry() })
      const push = offlinePortsFor('', {}).call({ route: '', actionId: '_offline-push', parameters: {} }, {}, () => theirs)
      if (same) assert.deepEqual(await push, plainAnswer)
      else await assert.rejects(push, (e) => e.status === 401)
      assert.equal(sent, same ? 2 : 1)
    }
  } finally {
    setBuiltInReauthentication(null)
    Object.assign(globalThis, { fetch: realFetch, document: realDocument, CustomEvent: realEvent })
  }
})

const jwt = (sub) => `x.${Buffer.from(JSON.stringify({ iss: 'https://idp.test', sub })).toString('base64url')}.x`

test('who the offline copy belongs to: the bridge\'s own token, asked each time; unknown is never "nobody"', () => {
  resetOfflineIdentityForTests()
  globalThis.localStorage.removeItem('__mateu_auth_token')
  // nothing answered yet: a sign-in may be coming
  assert.equal(offlineIdentityOf('/a').signedIn, true)
  assert.equal(offlineIdentityOf('/a').someone, false)
  // answered with nobody signed in: an app without a sign-in
  noteAnsweredNobody('/a/mateu/v3/sync/_no_route')
  assert.equal(offlineIdentityOf('/a').signedIn, false)
  assert.equal(offlineIdentityOf('/b').signedIn, true)
  // a 401: people sign in there, and a later public answer does not undo it
  noteUnauthorized('/a/mateu/v3/sync/rooms')
  noteAnsweredNobody('/a/mateu/v3/sync/_no_route')
  assert.equal(offlineIdentityOf('/a').signedIn, true)
  // remembered for the next visit, by address and never who
  assert.deepEqual(JSON.parse(globalThis.localStorage.getItem(SIGN_IN_KIND_KEY)), { '/a': 'signed' })
  resetOfflineIdentityForTests()
})

test('a notice that must be seen waits for a screen of the app, not the shell', async () => {
  resetOfflineForTests()
  const said = []
  const ports = offlinePortsFor('', { notify: (...a) => said.push(a) })
  const realTimeout = globalThis.setTimeout
  globalThis.setTimeout = (f) => { f(); return 0 }
  try {
    ports.notify('kept', 'warning', true)
    await viaOffline('/n', { actionId: '', consumedRoute: '_empty', route: '' }, async () => ({}), () => false)
    assert.deepEqual(said, [])
    await viaOffline('/n', { actionId: '', consumedRoute: '', route: '/rooms' }, async () => ({}), () => false)
    assert.deepEqual(said, [['kept', 'warning', true]])
  } finally {
    globalThis.setTimeout = realTimeout
    resetOfflineForTests()
  }
})

test('the built bridge carries the identity port (make-amd.mjs lists its modules by hand)', () => {
  const bridge = readFileSync(new URL('../webApps/vbredwoodapp/resources/js/mateu-bridge.js', import.meta.url), 'utf8')
  for (const name of ['offlineIdentityOf', 'noteUnauthorized', 'noteAnsweredNobody']) assert.match(bridge, new RegExp(`function ${name}\\(`))
})

test('another person on the page: the first one\'s copy is left and theirs is started', async () => {
  resetOfflineForTests()
  let now = 'ana'
  const started = []
  setOfflineModuleLoader(async () => ({
    startRedwoodOffline: async () => { const owner = now; started.push(owner); return { owner, belongsTo: () => (now === owner ? 'them' : now ? 'somebody-else' : 'nobody-known') } },
    offlineBannerText: () => null, onOfflineBannerText: () => () => {},
  }))
  setOfflinePorts(() => ({}))
  rememberOfflineApp('/two', { route: '' })
  assert.equal((await offlineAnswererFor('/two')).owner, 'ana')
  now = null // signed out: kept until it is known who comes
  assert.equal((await offlineAnswererFor('/two')).owner, 'ana')
  now = 'eva'
  assert.equal((await offlineAnswererFor('/two')).owner, 'eva')
  now = 'ana'
  assert.equal((await offlineAnswererFor('/two')).owner, 'ana')
  assert.deepEqual(started, ['ana', 'eva', 'ana'])
  rememberOfflineApp('/two', null)
  resetOfflineForTests()
})

/** A document whose scripts load (handing the module over) or fail when they are appended. */
function fakeDocument(outcome, handOver) {
  const scripts = []
  return {
    scripts,
    createElement: () => {
      const listeners = {}
      return { listeners, addEventListener: (type, l) => { listeners[type] = l } }
    },
    head: { appendChild: (s) => { scripts.push(s); if (handOver) handOver(); s.listeners[outcome]() } },
  }
}

test('the module is loaded with a module script, once; a script that fails or hands nothing over is an error', async () => {
  const realWindow = globalThis.window
  globalThis.window = {}
  try {
    await assert.rejects(loadOfflineModule('/o.js', null), /no document/)
    await assert.rejects(loadOfflineModule('/o.js', fakeDocument('error')), /did not load/)
    await assert.rejects(loadOfflineModule('/o.js', fakeDocument('load')), /did not load/)
    const mod = { startRedwoodOffline: () => null }
    const doc = fakeDocument('load', () => { globalThis.window.__mateuRedwoodOffline = mod })
    assert.equal(await loadOfflineModule('/o.js', doc), mod)
    assert.equal(doc.scripts[0].type, 'module')
    assert.equal(doc.scripts[0].src, '/o.js')
    assert.equal(await loadOfflineModule('/o.js', null), mod, 'already there: no second script')
    // a loader given as a url is that script
    resetOfflineForTests()
    globalThis.localStorage = new MemoryStorage()
    rememberOfflineApp('', { route: '' })
    setOfflineModuleLoader('/o.js')
    setOfflinePorts(() => ({}))
    assert.equal(await offlineAnswererFor(''), null, 'the machinery that answers nothing leaves the app online')
  } finally {
    globalThis.window = realWindow
  }
})

test('a machinery that cannot start leaves the app online; the indicator opens the Sync panel of one that did', async () => {
  resetOfflineForTests()
  globalThis.localStorage = new MemoryStorage()
  openOfflineSyncPanel() // nothing started: nothing happens
  rememberOfflineApp('', { route: '' })
  setOfflineModuleLoader(async () => { throw new Error('blocked') })
  setOfflinePorts(() => ({}))
  assert.equal(await viaOffline('', offlineCallOf({ route: '/orders' }), async () => plainAnswer, isUnreachableFailure), plainAnswer)

  let opened = 0
  let bannerChanged = null
  const views = []
  const unsubscribe = subscribeOffline((v) => views.push(v))
  setOfflineModuleLoader(async () => ({
    startRedwoodOffline: async () => ({ covers: () => false }),
    offlineBannerText: () => 'words',
    onOfflineBannerText: (l) => { bannerChanged = l },
    openSyncPanel: () => { opened++ },
  }))
  assert.ok(await offlineAnswererFor(''))
  openOfflineSyncPanel()
  assert.equal(opened, 1)
  bannerChanged()
  assert.deepEqual(views.at(-1), { capable: true, text: 'words' })
  const seen = views.length
  unsubscribe()
  bannerChanged()
  assert.equal(views.length, seen)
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
resetOfflineForTests()
console.log(`test-offline: ${passed} OK`)
