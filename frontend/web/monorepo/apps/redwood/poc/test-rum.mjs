// Real User Monitoring on the Redwood renderer (rum.mjs — the port of libs/mateu infra/rum, see
// design/rum.md): off until the server's header says so, one roll per tab, nothing installed when
// not sampled, action phases split at answer and paint, one traceparent per action that rides on
// its Mateu requests (and on its client-error report), batched sends that stop on a missing
// endpoint, the Web Vitals reducer, and no text the user typed in a report.
// Run: node test-rum.mjs (npm test runs it).
import assert from 'node:assert/strict'
import {
  CLIENT_METRICS_PATH, RUM_STORAGE_KEY, clientMetricsEndpointOf, createRumController, createVitalsCollector,
  newRumTraceparent, parseRumHeader, parseRumTraceparent, rumHeaderOf, rumRouteTemplateOf, noteRumHeaders,
  rumTraceparent, setRumController, startActionTiming,
} from './rum.mjs'
import { fetchWithPolicy, connectivity, withRumTraceparent } from './resilience.mjs'
import { callMateu, loadRoute } from './transport.mjs'
import { clientErrors } from './clientLog.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

let passed = 0
const queue = []
const test = (name, fn) => queue.push({ name, fn })

const memoryStorage = () => {
  const data = new Map()
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, v) } }
}

const harness = (over = {}) => {
  const clock = { t: 1000, epoch: 1_766_400_000_000 }
  const sent = []
  const observed = new Map()
  const listeners = new Map()
  const paints = []
  const timers = []
  const status = { value: 204 }
  const storage = memoryStorage()
  let n = 0
  const deps = {
    send: (url, body, { final }) => { sent.push({ url, body: JSON.parse(body), final }); return status.value },
    endpoint: () => '/app/mateu/v3/client-metrics',
    now: () => clock.t,
    epochNow: () => clock.epoch + clock.t,
    random: () => 0.05,
    storage,
    schedule: (fn) => { timers.push(fn); return timers.length },
    cancel: () => undefined,
    nextPaint: (fn) => { paints.push(fn) },
    observe: (type, _options, cb) => { observed.set(type, cb) },
    listen: (target, type, handler) => { listeners.set(target + ':' + type, handler) },
    isHidden: () => true,
    newTraceparent: () => `00-${'a'.repeat(31)}${++n}-${'b'.repeat(16)}-01`,
    ...over,
  }
  return { deps, clock, sent, observed, listeners, paints, timers, status, storage }
}

const longtasks = (count) => Array.from({ length: count }, () => ({ entryType: 'longtask', startTime: 1, duration: 60 }))

// ── X-Mateu-Rum ─────────────────────────────────────────────────────────────────────────────

test('X-Mateu-Rum: parses the rate and the trace switch, and nothing else', () => {
  assert.deepEqual(parseRumHeader('sample=0.1;traces=1'), { sample: 0.1, traces: true })
  assert.deepEqual(parseRumHeader(' sample = 0.25 ; traces=0'), { sample: 0.25, traces: false })
  assert.deepEqual(parseRumHeader('sample=7'), { sample: 1, traces: false })
  assert.equal(parseRumHeader('traces=1'), undefined)
  assert.equal(parseRumHeader('sample=x'), undefined)
  assert.equal(parseRumHeader(undefined), undefined)
  assert.equal(parseRumHeader(''), undefined)
})

test('X-Mateu-Rum: read from fetch Headers and plain objects, case-insensitively', () => {
  assert.equal(rumHeaderOf({ 'x-mateu-rum': 'sample=1' }), 'sample=1')
  assert.equal(rumHeaderOf(new Headers({ 'X-Mateu-Rum': 'sample=1' })), 'sample=1')
  assert.equal(rumHeaderOf({ get: () => null, 'X-Mateu-Rum': 'sample=0.5' }), 'sample=0.5')
  assert.equal(rumHeaderOf(null), undefined)
})

test('the endpoint is the page origin only, under the base', () => {
  assert.equal(CLIENT_METRICS_PATH, '/mateu/v3/client-metrics')
  assert.equal(clientMetricsEndpointOf('/app/', 'https://a.example'), '/app/mateu/v3/client-metrics')
  assert.equal(clientMetricsEndpointOf('', 'https://a.example'), '/mateu/v3/client-metrics')
  assert.equal(clientMetricsEndpointOf('https://a.example/app', 'https://a.example'), 'https://a.example/app/mateu/v3/client-metrics')
  assert.equal(clientMetricsEndpointOf('https://other.example/app', 'https://a.example'), null)
})

// ── sampling ────────────────────────────────────────────────────────────────────────────────

test('RUM off (no header): nothing at all', () => {
  const h = harness()
  const rum = createRumController(h.deps)
  rum.configure(undefined)
  assert.equal(rum.active(), false)
  assert.equal(rum.traceparent(), undefined)
  assert.equal(rum.startAction({ actionId: 'save', route: '/orders' }), undefined)
  assert.equal(h.observed.size, 0)
  assert.equal(h.listeners.size, 0)
  assert.equal(h.timers.length, 0)
})

test('an unsampled tab installs no observer, no listener, no timer — and remembers it', () => {
  const h = harness({ random: () => 0.9 })
  const rum = createRumController(h.deps)
  rum.configure('sample=0.1;traces=1')
  assert.equal(rum.active(), false)
  assert.equal(rum.traceparent(), undefined)
  assert.equal(rum.startAction({ actionId: 'save', route: '/x' }), undefined)
  assert.equal(h.observed.size, 0)
  assert.equal(h.listeners.size, 0)
  assert.equal(h.timers.length, 0)
  assert.deepEqual(JSON.parse(h.storage.data.get(RUM_STORAGE_KEY)), { rate: 0.1, sampled: false })
})

test('a sampled tab observes vitals and long tasks; the roll survives a reload, a new rate rolls again', () => {
  const h = harness()
  const rum = createRumController(h.deps)
  rum.configure('sample=0.1;traces=1')
  assert.equal(rum.active(), true)
  for (const type of ['largest-contentful-paint', 'layout-shift', 'event', 'first-input', 'paint', 'navigation', 'longtask']) {
    assert.ok(h.observed.has(type), type)
  }
  for (const l of ['window:pointerdown', 'window:keydown', 'window:submit', 'document:visibilitychange', 'window:pagehide']) {
    assert.ok(h.listeners.has(l), l)
  }
  const reloaded = createRumController({ ...h.deps, random: () => 0.99 })
  reloaded.configure('sample=0.1;traces=1')
  assert.equal(reloaded.active(), true, 'sessionStorage keeps the decision')
  const newRate = createRumController({ ...h.deps, random: () => 0.99 })
  newRate.configure('sample=0.5;traces=1')
  assert.equal(newRate.active(), false, 'a new rate rolls again')
  assert.deepEqual(JSON.parse(h.storage.data.get(RUM_STORAGE_KEY)), { rate: 0.5, sampled: false })
})

test('decides once: a later header changes nothing; sample=0 never reports', () => {
  const h = harness()
  const rum = createRumController(h.deps)
  rum.configure('sample=1;traces=0')
  rum.configure('sample=1;traces=1')
  assert.equal(rum.traceparent(), undefined)
  const zero = createRumController({ ...harness().deps, random: () => 0 })
  zero.configure('sample=0;traces=1')
  assert.equal(zero.active(), false)
})

// ── action timing ───────────────────────────────────────────────────────────────────────────

test('action: from the user input to the paint after the answer, split at the answer', () => {
  const h = harness()
  const rum = createRumController(h.deps)
  rum.configure('sample=1;traces=1')
  h.clock.t = 2000
  h.listeners.get('window:pointerdown')({ timeStamp: 1990 })
  h.clock.t = 2010
  const timing = rum.startAction({ actionId: 'save', route: 'orders/42' })
  assert.match(timing.traceparent, /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
  h.clock.t = 2310
  timing.answered()
  h.clock.t = 2330
  timing.settle('ok')
  timing.settle('error') // only the first counts
  assert.equal(h.paints.length, 1)
  assert.equal(rum.pending().length, 0, 'measured at the paint, not before')
  h.clock.t = 2400
  h.paints[0]()
  assert.deepEqual(rum.pending(), [{
    t: 'action', route: '/orders/:id', action: 'save', total: 410, network: 300, render: 90,
    outcome: 'ok', start: h.clock.epoch + 1990, traceparent: timing.traceparent,
  }])
})

test('action: without a recent input it starts when sent (a trigger, a timer); traces=0 carries none', () => {
  const h = harness()
  const rum = createRumController(h.deps)
  rum.configure('sample=1;traces=0')
  h.listeners.get('window:pointerdown')({ timeStamp: 100 })
  h.clock.t = 5000
  const timing = rum.startAction({ actionId: '', route: '/customers' })
  assert.equal(timing.traceparent, undefined)
  h.clock.t = 5100
  timing.answered()
  timing.settle('ok')
  h.clock.t = 5150
  h.paints[0]()
  const [event] = rum.pending()
  assert.equal(event.action, '')
  assert.equal(event.route, '/customers')
  assert.equal(event.total, 150)
  assert.equal(event.network, 100)
  assert.equal(event.render, 50)
  assert.equal('traceparent' in event, false)
})

test('action: background calls are not measured; error and cancelled outcomes are', () => {
  const h = harness()
  const rum = createRumController(h.deps)
  rum.configure('sample=1;traces=1')
  assert.equal(rum.startAction({ actionId: 'poll', route: '/', background: true }), undefined)
  const failed = rum.startAction({ actionId: 'save', route: '/a' })
  failed.settle('error') // never answered: network runs to the paint
  const gone = rum.startAction({ actionId: 'open', route: '/b' })
  gone.answered(); gone.settle('cancelled')
  h.paints.forEach((p) => p())
  assert.deepEqual(rum.pending().map((e) => e.outcome), ['error', 'cancelled'])
})

// ── vitals ──────────────────────────────────────────────────────────────────────────────────

test('vitals reducer: TTFB, FCP, LCP (frozen at input), CLS session windows, INP p98', () => {
  const v = createVitalsCollector()
  assert.deepEqual(v.values(), {})
  v.add([{ entryType: 'navigation', startTime: 0, responseStart: 130, activationStart: 10 }])
  v.add([{ entryType: 'paint', name: 'first-paint', startTime: 700 }, { entryType: 'paint', name: 'first-contentful-paint', startTime: 800 }])
  v.add([{ entryType: 'largest-contentful-paint', startTime: 900, renderTime: 950 }])
  v.input()
  v.add([{ entryType: 'largest-contentful-paint', startTime: 3000, renderTime: 3000 }])
  // window 1: 0.1 + 0.05 (< 1 s apart); a shift with recent input does not count; window 2 after a gap: 0.2
  v.add([
    { entryType: 'layout-shift', startTime: 100, value: 0.1 },
    { entryType: 'layout-shift', startTime: 600, value: 0.05 },
    { entryType: 'layout-shift', startTime: 700, value: 0.5, hadRecentInput: true },
    { entryType: 'layout-shift', startTime: 3000, value: 0.12 },
    { entryType: 'layout-shift', startTime: 3500, value: 0.08 },
  ])
  // one interaction, several entries: counted once, by the longest
  v.add([
    { entryType: 'event', startTime: 10, duration: 80, interactionId: 1 },
    { entryType: 'event', startTime: 10, duration: 120, interactionId: 1 },
    { entryType: 'event', startTime: 20, duration: 300 }, // no interactionId: not an interaction
    { entryType: 'first-input', startTime: 30, duration: 60, interactionId: 2 },
  ])
  const values = v.values()
  assert.equal(values.TTFB, 120)
  assert.equal(values.FCP, 800)
  assert.equal(values.LCP, 950)
  assert.ok(Math.abs(values.CLS - 0.2) < 1e-9, String(values.CLS))
  assert.equal(values.INP, 120)
  // ≥ 50 interactions: the worst one is skipped (≈ p98)
  const many = createVitalsCollector()
  many.add(Array.from({ length: 60 }, (_, i) => ({ entryType: 'event', startTime: i, duration: i === 0 ? 900 : 100 + i, interactionId: i + 1 })))
  assert.equal(many.values().INP, 159)
  // hidden freezes LCP too
  const hidden = createVitalsCollector()
  hidden.hidden()
  hidden.add([{ entryType: 'largest-contentful-paint', startTime: 1, renderTime: 1 }])
  assert.equal(hidden.values().LCP, undefined)
})

test('vitals go out once, on hide, under the landing route; long tasks under the current one', () => {
  const h = harness()
  const rum = createRumController(h.deps)
  rum.configure('sample=1;traces=0')
  const load = rum.startAction({ actionId: '', route: '/orders/7' })
  load.answered(); load.settle('ok'); h.paints[0]()
  h.observed.get('navigation')([{ entryType: 'navigation', startTime: 0, responseStart: 120.44 }])
  h.observed.get('paint')([{ entryType: 'paint', name: 'first-contentful-paint', startTime: 800 }])
  h.observed.get('largest-contentful-paint')([{ entryType: 'largest-contentful-paint', startTime: 1500, renderTime: 1500 }])
  h.observed.get('layout-shift')([{ entryType: 'layout-shift', startTime: 100, value: 0.05 }])
  h.observed.get('event')([{ entryType: 'event', startTime: 2000, duration: 180, interactionId: 1 }])
  h.observed.get('longtask')([{ entryType: 'longtask', startTime: 300, duration: 75 }])
  h.listeners.get('document:visibilitychange')({})
  h.listeners.get('window:pagehide')({})
  const events = h.sent.flatMap((s) => s.body.events)
  assert.deepEqual(events.filter((e) => e.t === 'vital'), [
    { t: 'vital', name: 'TTFB', value: 120.4, route: '/orders/:id' },
    { t: 'vital', name: 'FCP', value: 800, route: '/orders/:id' },
    { t: 'vital', name: 'LCP', value: 1500, route: '/orders/:id' },
    { t: 'vital', name: 'CLS', value: 0.05, route: '/orders/:id' },
    { t: 'vital', name: 'INP', value: 180, route: '/orders/:id' },
  ])
  assert.deepEqual(events.find((e) => e.t === 'longtask'), { t: 'longtask', route: '/orders/:id', value: 75 })
  assert.equal(h.sent[0].final, true, 'the hide flush is final (keepalive / beacon)')
  assert.equal(h.sent[0].body.v, 1)
  assert.equal(h.sent[0].body.renderer, 'redwood')
  assert.equal(h.sent[0].url, '/app/mateu/v3/client-metrics')
})

// ── sending ─────────────────────────────────────────────────────────────────────────────────

test('batching: at 30 events, or when the 10 s timer fires', () => {
  const h = harness()
  let delay
  const rum = createRumController({ ...h.deps, schedule: (fn, ms) => { delay = ms; h.timers.push(fn); return 1 } })
  rum.configure('sample=1;traces=0')
  h.observed.get('longtask')(longtasks(1))
  assert.equal(h.sent.length, 0)
  assert.equal(h.timers.length, 1)
  assert.equal(delay, 10000)
  h.timers[0]()
  assert.equal(h.sent.length, 1)
  h.observed.get('longtask')(longtasks(30))
  assert.equal(h.sent.length, 2)
  assert.equal(h.sent[1].body.events.length, 30)
  assert.equal(h.sent[1].final, false)
})

test('a missing endpoint (404/405) turns it off for the page; transient failures do not', async () => {
  for (const code of [404, 405]) {
    const h = harness()
    h.status.value = code
    const rum = createRumController(h.deps)
    rum.configure('sample=1;traces=1')
    h.observed.get('longtask')(longtasks(1))
    rum.flush()
    await Promise.resolve()
    assert.equal(rum.isDisabled(), true, String(code))
    assert.equal(rum.traceparent(), undefined, 'no traceparent once off')
    assert.equal(rum.startAction({ actionId: 'x', route: '/' }), undefined)
    h.observed.get('longtask')(longtasks(1))
    rum.flush()
    assert.equal(h.sent.length, 1)
  }
  for (const code of [503, 429, 401, undefined]) {
    const h = harness()
    h.status.value = code
    const rum = createRumController(h.deps)
    rum.configure('sample=1;traces=0')
    h.observed.get('longtask')(longtasks(1))
    rum.flush()
    await Promise.resolve()
    assert.equal(rum.isDisabled(), false, String(code))
  }
})

test('at most 200 events a minute leave the page, 50 per body; the rest are counted as dropped', () => {
  const h = harness()
  const rum = createRumController(h.deps)
  rum.configure('sample=1;traces=0')
  for (let i = 0; i < 10; i++) h.observed.get('longtask')(longtasks(30))
  assert.equal(h.sent.flatMap((s) => s.body.events).length, 200)
  assert.ok(h.sent.every((s) => s.body.events.length <= 50))
  h.clock.t += 61000
  h.observed.get('longtask')(longtasks(1))
  rum.flush()
  // the 100 that did not fit are reported as `dropped` (informational), never sent
  assert.equal(h.sent.reduce((n, s) => n + (s.body.dropped || 0), 0), 100)
  assert.equal(h.sent.at(-1).body.events.length, 1)
})

test('no endpoint (another origin): the queue is dropped, nothing sent', () => {
  const h = harness({ endpoint: () => null })
  const rum = createRumController(h.deps)
  rum.configure('sample=1;traces=0')
  h.observed.get('longtask')(longtasks(1))
  rum.flush()
  assert.equal(h.sent.length, 0)
  assert.equal(rum.pending().length, 0)
})

// ── privacy ─────────────────────────────────────────────────────────────────────────────────

test('route templating: no id, no query, no fragment (the libs examples)', () => {
  assert.equal(rumRouteTemplateOf('/orders/42/edit?tab=2'), '/orders/:id/edit')
  assert.equal(rumRouteTemplateOf('customers/3f2504e0-4f89-11d3-9a0c-0305e82c3301'), '/customers/:id')
  assert.equal(rumRouteTemplateOf('/inbox/INV2026X0042'), '/inbox/:id')
  assert.equal(rumRouteTemplateOf('/settings#profile'), '/settings')
  assert.equal(rumRouteTemplateOf('/hash/deadbeefcafe0'), '/hash/:id')
  assert.equal(rumRouteTemplateOf('/orders'), '/orders')
  assert.equal(rumRouteTemplateOf(''), '/')
  assert.equal(rumRouteTemplateOf(undefined), '/')
  assert.equal(rumRouteTemplateOf('_no_route'), '/')
  assert.equal(rumRouteTemplateOf('_empty'), '/')
})

test('a report carries no field value, no user and no URL', () => {
  const h = harness()
  const rum = createRumController(h.deps)
  rum.configure('sample=1;traces=1')
  const timing = rum.startAction({ actionId: 'save', route: '/patients/12345678?name=Ana%20Garcia' })
  timing.answered(); timing.settle('ok'); h.paints[0]()
  rum.flush()
  const text = JSON.stringify(h.sent)
  assert.doesNotMatch(text, /Ana/)
  assert.doesNotMatch(text, /12345678/)
  assert.doesNotMatch(text, /\?/)
})

// ── trace context ───────────────────────────────────────────────────────────────────────────

test('traceparent: a valid, sampled W3C value with non-zero random ids', () => {
  const tp = newRumTraceparent()
  assert.match(tp, /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
  assert.notEqual(newRumTraceparent(), tp)
  assert.equal(parseRumTraceparent(tp).sampled, true)
  let calls = 0
  const zeroFirst = (bytes) => { calls++; return calls === 1 ? bytes.fill(0) : bytes.fill(7) }
  assert.equal(newRumTraceparent(zeroFirst), `00-${'07'.repeat(16)}-${'07'.repeat(8)}-01`)
  assert.equal(parseRumTraceparent('00-' + '0'.repeat(32) + '-' + 'b'.repeat(16) + '-01'), undefined)
  assert.equal(parseRumTraceparent('garbage'), undefined)
})

// ── the transport: headers observed, traceparent on Mateu requests, timing of callMateu ─────

const sampledController = (over = {}) => {
  let n = 0
  const paints = []
  const controller = createRumController({
    send: () => 204, endpoint: () => '/mateu/v3/client-metrics', random: () => 0, storage: null,
    observe: () => undefined, nextPaint: (fn) => paints.push(fn),
    newTraceparent: () => `00-${'1'.repeat(31)}${++n}-${'2'.repeat(16)}-01`, ...over,
  })
  return { controller, paints }
}

const answering = (status = 200, headers = {}, body = { fragments: [], commands: [], messages: [] }) => {
  const sent = []
  globalThis.fetch = async (url, init) => {
    sent.push({ url, headers: { ...((init && init.headers) || {}) } })
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
    return {
      ok: status < 400, status,
      headers: { get: (n) => (lower[String(n).toLowerCase()] ?? null) },
      text: async () => '',
      json: async () => body,
    }
  }
  return sent
}

const originalFetch = globalThis.fetch
const withFetch = async (fn) => {
  connectivity.reset()
  try { await fn() } finally { globalThis.fetch = originalFetch; setRumController(null); clientErrors._reporter = null }
}

test('transport: RUM not installed / off — no traceparent, no timing', () => withFetch(async () => {
  const sent = answering()
  await callMateu('', { route: '/orders', actionId: 'save' })
  assert.equal('traceparent' in sent[0].headers, false)
  assert.equal(rumTraceparent(), undefined)
  assert.equal(startActionTiming({ actionId: 'x', route: '/' }), undefined)
  noteRumHeaders('/mateu/v3/sync/x', { 'x-mateu-rum': 'sample=1;traces=1' }) // nothing installed: ignored
  const { controller } = sampledController()
  setRumController(controller)
  await callMateu('', { route: '/orders', actionId: 'save' })
  assert.equal('traceparent' in sent[1].headers, false)
  assert.equal(controller.active(), false, 'a backend without RUM: no header, no decision')
}))

test('transport: the first answer turns it on (X-Mateu-Rum); then every Mateu request carries a fresh traceparent', () => withFetch(async () => {
  const { controller } = sampledController()
  setRumController(controller)
  const sent = answering(200, { 'X-Mateu-Rum': 'sample=1;traces=1' })
  await callMateu('', { route: '/orders', actionId: '' })
  assert.equal('traceparent' in sent[0].headers, false, 'the first request of the page carries none')
  assert.equal(controller.active(), true)
  await fetchWithPolicy('/mateu/v3/sync/x', { headers: {} }, { actionId: 'search', quiet: true })
  await fetchWithPolicy('/mateu/v3/sync/x', { headers: {} }, { actionId: 'search', quiet: true })
  assert.match(sent[1].headers.traceparent, /^00-1{31}1-2{16}-01$/)
  assert.match(sent[2].headers.traceparent, /^00-1{31}2-2{16}-01$/)
  // never on a request that is not Mateu's own (a REST source), never to an untrusted origin
  await fetchWithPolicy('/api/rest/things', { headers: {} }, { actionId: 'search', quiet: true })
  assert.equal('traceparent' in sent[3].headers, false)
  assert.equal('traceparent' in withRumTraceparent('https://elsewhere.example/mateu/v3/sync/x', { headers: {} }).headers, false)
  // a traceparent the caller set is kept
  assert.equal(withRumTraceparent('/mateu/v3/sync/x', { headers: { traceparent: 'mine' } }).headers.traceparent, 'mine')
}))

test('transport: an error answer (403) carrying X-Mateu-Rum decides too', () => withFetch(async () => {
  const { controller } = sampledController()
  setRumController(controller)
  answering(403, { 'x-mateu-rum': 'sample=1;traces=0' })
  await assert.rejects(fetchWithPolicy('/mateu/v3/sync/x', {}, { actionId: 'save', quiet: true }))
  assert.equal(controller.active(), true)
  assert.equal(controller.traceparent(), undefined, 'traces=0')
}))

test("transport: another origin's X-Mateu-Rum does not decide for the page; its request carries no traceparent", () => withFetch(async () => {
  const { controller } = sampledController()
  setRumController(controller)
  const sent = answering(200, { 'x-mateu-rum': 'sample=1;traces=1' })
  await callMateu('https://elsewhere.example/app', { route: '/x', actionId: '' })
  assert.equal(controller.active(), false)
  controller.configure('sample=1;traces=1')
  await callMateu('https://elsewhere.example/app', { route: '/x', actionId: 'save' })
  assert.equal('traceparent' in sent[1].headers, false)
}))

test("transport: a foreground action is timed; its own traceparent rides on its request and on the report", () => withFetch(async () => {
  let t = 100
  const { controller, paints } = sampledController({ now: () => t, epochNow: () => 1_766_400_000_000 + t })
  controller.configure('sample=1;traces=1')
  setRumController(controller)
  const sent = answering(200)
  const pending = callMateu('', { route: '/orders/42', actionId: 'save' })
  t = 400
  await pending
  assert.equal(paints.length, 1, 'settled once the answer is handed over')
  t = 450
  paints[0]()
  const [event] = controller.pending()
  assert.equal(event.t, 'action')
  assert.equal(event.route, '/orders/:id')
  assert.equal(event.action, 'save')
  assert.equal(event.outcome, 'ok')
  assert.equal(event.network, 300)
  assert.equal(event.render, 50)
  assert.equal(event.total, 350)
  assert.equal(event.traceparent, sent[0].headers.traceparent, 'one click, one trace')
  assert.match(event.traceparent, /^00-1{31}1-2{16}-01$/)

  // a route load is the action '' (loadRoute → callMateu)
  await loadRoute('', '/customers/9')
  paints[1]()
  assert.deepEqual([controller.pending()[1].action, controller.pending()[1].route], ['', '/customers/:id'])

  // background (quiet), isolated and a component's own local request are not timed (but traced)
  await callMateu('', { route: '/x', actionId: 'refresh' }, { quiet: true })
  await callMateu('', { route: '/x', actionId: 'search-hotel' })
  assert.equal(paints.length, 2)
  assert.match(sent.at(-1).headers.traceparent, /^00-/)

  // an error answer (the error boundary) is outcome error
  answering(200, {}, { fragments: [], commands: [], messages: [{ variant: 'error', text: 'boom' }] })
  await callMateu('', { route: '/x', actionId: 'save' })
  paints[2]()
  assert.equal(controller.pending()[2].outcome, 'error')

  // a transport failure: outcome error, and the client-error report carries the action's traceparent
  const reports = []
  clientErrors._reporter = { report: (e) => reports.push(e) }
  const failing = answering(500)
  await assert.rejects(callMateu('', { route: '/x', actionId: 'save' }))
  paints[3]()
  const failed = controller.pending()[3]
  assert.equal(failed.outcome, 'error')
  assert.equal(reports.length, 1)
  assert.equal(reports[0].traceparent, failing[0].headers.traceparent)
  assert.equal(reports[0].traceparent, failed.traceparent)
}))

test('transport: a caller-provided traceparent wins over the timing\'s', () => withFetch(async () => {
  const { controller } = sampledController()
  controller.configure('sample=1;traces=1')
  setRumController(controller)
  const sent = answering(200)
  const tp = '00-' + 'c'.repeat(32) + '-' + 'd'.repeat(16) + '-01'
  await callMateu('', { route: '/x', actionId: 'save' }, { traceparent: tp })
  assert.equal(sent[0].headers.traceparent, tp)
}))

// ── the wiring ──────────────────────────────────────────────────────────────────────────────

test('the shell installs it next to client-log, and the bridge ships rum.mjs before its users', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const shell = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'pages', 'shell-page-chains', 'loadMateuShell.js'), 'utf8')
  const clientLog = shell.indexOf('bridge.installClientErrorReporting(')
  const rum = shell.indexOf('bridge.installRum(base, { headers: bridge.authHeadersOf })')
  assert.ok(clientLog > 0 && rum > clientLog, 'installRum right after installClientErrorReporting')
  const make = readFileSync(join(here, 'make-amd.mjs'), 'utf8')
  const order = ['clientLog.mjs', 'rum.mjs', 'resilience.mjs', 'transport.mjs'].map((m) => make.indexOf(`'${m}'`))
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), 'MODULES order: ' + order)
  const bridge = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'resources', 'js', 'mateu-bridge.js'), 'utf8')
  assert.match(bridge, /function createRumController\(/)
  assert.match(bridge, /^\s+installRum,$/m)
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
console.log(`test-rum: ${passed} OK`)
