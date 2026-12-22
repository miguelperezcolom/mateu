// Real User Monitoring — opt-in, server-decided, sampled per tab (design/rum.md). A plain-JS port of
// the web renderers' libs/mateu infra/rum (rum.ts + vitals.ts + traceContext.ts + routeTemplate.ts):
// same behaviour, same body shape, renderer `redwood`.
//
// Nothing happens until an answer of the page's own backend carries `X-Mateu-Rum: sample=…;traces=…`
// (the server's `mateu.rum.enabled`). Then the tab rolls ONCE (kept in sessionStorage under
// `mateu.rum`, so a reload keeps the decision; a new rate rolls again) whether it reports. An
// unsampled tab — and every tab of an app without RUM — installs no observer, no listener, no timer.
//
// A sampled tab measures:
//  - Web Vitals (LCP, INP, CLS, TTFB, FCP — the pure reducer below), reported once, on hide;
//  - each foreground action and route load: user input → answer → applied → next paint, split into
//    network and render (startActionTiming; transport.callMateu calls it);
//  - long tasks;
// and, with `traces=1`, gives every Mateu request a fresh W3C `traceparent` (resilience.fetchWithPolicy
// adds it) — the server's span joins that trace, and the RUM report and any client-error report carry
// the same id.
//
// Reports go in batches to `POST <base>/mateu/v3/client-metrics` with the client-log sender
// (clientLog.mjs: fetch keepalive WITH the Bearer; sendBeacon only as a last resort on pagehide
// without a token): every 10 s or 30 events, and when the page is hidden. At most 200 events a minute
// leave the page, 50 per body; an answer saying there is no endpoint (404/405…, endpointIsMissing)
// turns it off for the page. Nothing in a report is text the user typed: routes are templated,
// action ids are the app's own names.
//
// Pure except installRum (which touches window): test-rum.mjs exercises createRumController with
// injected clock, timers, storage, observers and listeners.
//
// Every top-level name carries a rum/Rum prefix: make-amd.mjs concatenates all modules into ONE scope.

import { clientLogSender, endpointIsMissing } from './clientLog.mjs'

export const RUM_HEADER = 'X-Mateu-Rum'
export const CLIENT_METRICS_PATH = '/mateu/v3/client-metrics'
export const RUM_STORAGE_KEY = 'mateu.rum'
export const RUM_RENDERER = 'redwood'

const RUM_FLUSH_EVERY_MS = 10000
const RUM_FLUSH_AT_EVENTS = 30
const RUM_MAX_EVENTS_PER_BODY = 50
const RUM_MAX_EVENTS_PER_MINUTE = 200
// An input this close before a request is what started it.
const RUM_INPUT_WINDOW_MS = 1000

// ── route templates (routeTemplate.ts) ──────────────────────────────────────────────────────
// Every segment that looks like an id becomes `:id`, the query and fragment are dropped — the same
// rules as the server's request metric, which templates again on arrival.

const RUM_NUMERIC = /^-?\d+$/
const RUM_UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
const RUM_HEX = /^[0-9a-fA-F]{12,}$/
const RUM_DIGIT = /\d/

/** Whether a route segment looks like an id. */
export function rumIdLike(segment) {
  return RUM_NUMERIC.test(segment) || RUM_UUID.test(segment) || RUM_HEX.test(segment)
    || (segment.length >= 8 && RUM_DIGIT.test(segment)) || segment.length > 64
}

/** `/orders/42/edit?tab=2` → `/orders/:id/edit`. */
export function rumRouteTemplateOf(route) {
  if (!route || String(route).trim() === '' || route === '_empty' || route === '_no_route') return '/'
  let path = String(route)
  const cut = path.search(/[?#]/)
  if (cut >= 0) path = path.slice(0, cut)
  const segments = path.split('/').filter((s) => s !== '').map((s) => (rumIdLike(s) ? ':id' : s))
  return segments.length ? '/' + segments.join('/') : '/'
}

// ── W3C trace context (traceContext.ts) ─────────────────────────────────────────────────────

const rumHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

function rumDefaultFill(bytes) {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
  if (c && typeof c.getRandomValues === 'function') return c.getRandomValues(bytes)
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  return bytes
}

function rumNonZeroId(length, fill) {
  for (;;) {
    const id = rumHex(fill(new Uint8Array(length)))
    if (!/^0+$/.test(id)) return id
  }
}

/** A new, sampled traceparent: a fresh trace whose root is the browser's action span. */
export function newRumTraceparent(fill = rumDefaultFill) {
  return `00-${rumNonZeroId(16, fill)}-${rumNonZeroId(8, fill)}-01`
}

const RUM_TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/

/** {traceId, spanId, sampled} of a valid traceparent, else undefined. */
export function parseRumTraceparent(value) {
  const m = RUM_TRACEPARENT.exec(value == null ? '' : String(value))
  if (!m || /^0+$/.test(m[1]) || /^0+$/.test(m[2])) return undefined
  return { traceId: m[1], spanId: m[2], sampled: (parseInt(m[3], 16) & 1) === 1 }
}

// ── Web Vitals (vitals.ts): a PURE reducer over PerformanceEntry-shaped objects ─────────────
//  TTFB: responseStart of the navigation entry (minus activationStart); FCP: the
//  first-contentful-paint paint entry; LCP: the last largest-contentful-paint before the first input
//  or hide; CLS: the largest session window (1 s gap, 5 s cap) of layout-shifts without recent input;
//  INP: the worst interaction latency ignoring one per 50 interactions (≈ p98), by interactionId.

const RUM_MAX_INP_CANDIDATES = 10

export function createVitalsCollector() {
  let ttfb
  let fcp
  let lcp
  let lcpFinal = false
  let clsMax = 0
  let clsSeen = false
  let windowValue = 0
  let windowFirst = -Infinity
  let windowLast = -Infinity
  const latencyById = new Map()
  let interactions = 0
  let longest = []

  const addInteraction = (id, latency) => {
    const known = latencyById.get(id)
    if (known === undefined) {
      interactions++
      latencyById.set(id, latency)
    } else if (latency > known) {
      latencyById.set(id, latency)
    } else {
      return
    }
    // keep only the longest few: memory stays flat whatever the page lives
    longest = longest.filter((c) => c.id !== id)
    longest.push({ id, latency: latencyById.get(id) })
    longest.sort((a, b) => b.latency - a.latency)
    if (longest.length > RUM_MAX_INP_CANDIDATES) {
      for (const dropped of longest.splice(RUM_MAX_INP_CANDIDATES)) latencyById.delete(dropped.id)
    }
  }

  const add = (entries) => {
    for (const e of entries || []) {
      switch (e && e.entryType) {
        case 'navigation':
          if (typeof e.responseStart === 'number' && e.responseStart > 0) ttfb = Math.max(0, e.responseStart - (e.activationStart || 0))
          break
        case 'paint':
          if (e.name === 'first-contentful-paint') fcp = Math.max(0, e.startTime)
          break
        case 'largest-contentful-paint':
          if (!lcpFinal) lcp = Math.max(0, e.renderTime || e.loadTime || e.startTime)
          break
        case 'layout-shift':
          if (e.hadRecentInput || typeof e.value !== 'number') break
          clsSeen = true
          if (e.startTime - windowLast < 1000 && e.startTime - windowFirst < 5000) {
            windowValue += e.value
          } else {
            windowValue = e.value
            windowFirst = e.startTime
          }
          windowLast = e.startTime
          clsMax = Math.max(clsMax, windowValue)
          break
        case 'event':
        case 'first-input':
          if (e.interactionId && e.interactionId > 0 && typeof e.duration === 'number') addInteraction(e.interactionId, e.duration)
          break
        default:
          break
      }
    }
  }

  const values = () => {
    const out = {}
    if (ttfb !== undefined) out.TTFB = ttfb
    if (fcp !== undefined) out.FCP = fcp
    if (lcp !== undefined) out.LCP = lcp
    if (clsSeen) out.CLS = clsMax
    if (longest.length) out.INP = longest[Math.min(longest.length - 1, Math.floor(interactions / 50))].latency
    return out
  }

  return {
    add,
    input: () => { if (lcp !== undefined) lcpFinal = true },
    hidden: () => { lcpFinal = true },
    values,
  }
}

/** The entry types the collector reads, with the observe() options each needs. */
export const VITAL_OBSERVATIONS = [
  { type: 'navigation', options: { buffered: true } },
  { type: 'paint', options: { buffered: true } },
  { type: 'largest-contentful-paint', options: { buffered: true } },
  { type: 'layout-shift', options: { buffered: true } },
  { type: 'event', options: { buffered: true, durationThreshold: 40 } },
  { type: 'first-input', options: { buffered: true } },
]

// ── header + endpoint ───────────────────────────────────────────────────────────────────────

/** `sample=0.1;traces=1` → {sample, traces}; anything unreadable → undefined (= off). */
export function parseRumHeader(value) {
  if (!value || typeof value !== 'string') return undefined
  const fields = new Map()
  for (const part of value.split(';')) {
    const eq = part.indexOf('=')
    if (eq > 0) fields.set(part.slice(0, eq).trim().toLowerCase(), part.slice(eq + 1).trim())
  }
  const sample = Number(fields.get('sample'))
  if (!fields.has('sample') || !Number.isFinite(sample)) return undefined
  return { sample: Math.max(0, Math.min(1, sample)), traces: fields.get('traces') === '1' }
}

/** A header from a fetch Headers or a plain object (case-insensitive). */
export function rumHeaderOf(headers, name = RUM_HEADER) {
  if (!headers || typeof headers !== 'object') return undefined
  let value
  if (typeof headers.get === 'function') {
    try { value = headers.get(name) } catch (e) { value = undefined }
  }
  if (value === undefined || value === null) {
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase())
    value = key ? headers[key] : undefined
  }
  return typeof value === 'string' ? value : undefined
}

/** Only same-origin, like client-log: another origin would get neither our token nor CORS. */
export function clientMetricsEndpointOf(base, origin) {
  const b = base || ''
  if (/^https?:\/\//i.test(b) && (!origin || b.indexOf(origin) !== 0)) return null
  return b.replace(/\/+$/, '') + CLIENT_METRICS_PATH
}

// ── the controller ──────────────────────────────────────────────────────────────────────────

const rumRound = (ms) => Math.max(0, Math.round(ms * 10) / 10)

/** Calls back once the browser has painted the current DOM: rAF, then a task (web-vitals' idiom). */
export function rumNextPaint(fn) {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(fn, 0))
  else setTimeout(fn, 0)
}

function rumDefaultObserve(type, options, onEntries) {
  try {
    const PO = typeof globalThis !== 'undefined' ? globalThis.PerformanceObserver : undefined
    if (!PO || !(PO.supportedEntryTypes || []).includes(type)) return
    const observer = new PO((list) => onEntries(list.getEntries()))
    observer.observe({ type, ...options })
  } catch (e) {
    // an observer the browser refuses measures nothing — never breaks the page
  }
}

/**
 * A controller. `deps`: { send(url, body, {final}) → status | Promise, endpoint() → url | null,
 * renderer(), now() (monotonic, Event.timeStamp's base), epochNow(), random(), storage
 * ({getItem,setItem}|null), schedule(fn, ms), cancel(h), nextPaint(fn), observe(type, options, cb),
 * listen('window'|'document', type, handler), isHidden(), newTraceparent() }. Only send/endpoint are
 * required.
 */
export function createRumController(deps = {}) {
  const now = deps.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()))
  const epochNow = deps.epochNow || (() => Date.now())
  const random = deps.random || Math.random
  const schedule = deps.schedule || ((fn, ms) => setTimeout(fn, ms))
  const cancel = deps.cancel || ((h) => clearTimeout(h))
  const nextPaint = deps.nextPaint || rumNextPaint
  const observe = deps.observe || rumDefaultObserve
  const renderer = deps.renderer || (() => RUM_RENDERER)
  const makeTraceparent = deps.newTraceparent || (() => newRumTraceparent())

  let config
  let decided = false
  let sampled = false
  let disabled = false
  let queue = []
  let sentAt = []
  let dropped = 0
  let timer = null
  let lastInputAt = -Infinity
  let landingRoute
  let currentRoute = '/'
  let vitalsReported = false
  const vitals = createVitalsCollector()

  const decide = (c) => {
    // one roll per tab and rate: a reload keeps it, a new rate rolls again
    try {
      const stored = deps.storage && deps.storage.getItem(RUM_STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        if (parsed && parsed.rate === c.sample && typeof parsed.sampled === 'boolean') return parsed.sampled
      }
    } catch (e) { /* unreadable storage: roll */ }
    const rolled = c.sample > 0 && random() < c.sample
    try { if (deps.storage) deps.storage.setItem(RUM_STORAGE_KEY, JSON.stringify({ rate: c.sample, sampled: rolled })) } catch (e) { /* in memory only */ }
    return rolled
  }

  const enqueue = (event) => {
    if (disabled || !sampled) return
    queue.push(event)
    if (queue.length >= RUM_FLUSH_AT_EVENTS) flush(false)
    else if (timer === null) timer = schedule(() => { timer = null; flush(false) }, RUM_FLUSH_EVERY_MS)
  }

  const reportVitals = () => {
    if (vitalsReported) return
    vitalsReported = true
    const values = vitals.values()
    const route = landingRoute !== undefined ? landingRoute : currentRoute
    for (const name of ['TTFB', 'FCP', 'LCP', 'CLS', 'INP']) {
      const value = values[name]
      if (value === undefined) continue
      enqueue({ t: 'vital', name, value: name === 'CLS' ? Math.round(value * 10000) / 10000 : rumRound(value), route })
    }
  }

  const activate = () => {
    for (const { type, options } of VITAL_OBSERVATIONS) observe(type, options, (entries) => vitals.add(entries))
    observe('longtask', { buffered: true }, (entries) => {
      for (const e of entries) enqueue({ t: 'longtask', route: currentRoute, value: rumRound(e.duration || 0) })
    })
    const onInput = (e) => {
      lastInputAt = e && typeof e.timeStamp === 'number' && e.timeStamp > 0 ? e.timeStamp : now()
      vitals.input()
    }
    if (deps.listen) {
      deps.listen('window', 'pointerdown', onInput)
      deps.listen('window', 'keydown', onInput)
      deps.listen('window', 'submit', onInput)
      deps.listen('document', 'visibilitychange', () => { if (deps.isHidden && deps.isHidden()) hide() })
      deps.listen('window', 'pagehide', () => hide())
    }
  }

  const configure = (header) => {
    if (decided || disabled) return
    const parsed = parseRumHeader(header)
    if (!parsed) return
    config = parsed
    decided = true
    sampled = decide(parsed)
    if (sampled) activate()
  }

  const hide = () => {
    if (!sampled || disabled) return
    vitals.hidden()
    reportVitals()
    flush(true)
  }

  const flush = (final = false) => {
    try {
      if (timer !== null) { cancel(timer); timer = null }
      if (disabled || !queue.length) return
      const url = deps.endpoint()
      if (!url) { queue = []; return }
      const t = epochNow()
      sentAt = sentAt.filter((s) => t - s < 60000)
      const room = Math.max(0, RUM_MAX_EVENTS_PER_MINUTE - sentAt.length)
      const out = queue.slice(0, room)
      dropped += queue.length - out.length
      queue = []
      for (let i = 0; i < out.length; i += RUM_MAX_EVENTS_PER_BODY) {
        const events = out.slice(i, i + RUM_MAX_EVENTS_PER_BODY)
        events.forEach(() => sentAt.push(t))
        const body = { v: 1, renderer: renderer(), events }
        if (dropped) { body.dropped = dropped; dropped = 0 }
        let sent
        try { sent = deps.send(url, JSON.stringify(body), { final }) } catch (e) { sent = undefined }
        Promise.resolve(sent).then((status) => {
          if (endpointIsMissing(status)) { disabled = true; queue = [] }
        }, () => { /* a lost batch is not retried */ })
      }
    } catch (e) {
      // measuring can never break the page
    }
  }

  const traceparent = () => (sampled && !disabled && config && config.traces ? makeTraceparent() : undefined)

  const startAction = ({ actionId, route, background } = {}) => {
    if (!sampled || disabled || background) return undefined
    const id = actionId == null ? '' : String(actionId)
    const sent = now()
    const start = sent - lastInputAt <= RUM_INPUT_WINDOW_MS && lastInputAt <= sent ? lastInputAt : sent
    const startEpoch = epochNow() - (sent - start)
    const template = rumRouteTemplateOf(route)
    const tp = traceparent()
    let answeredAt
    let settled = false
    return {
      traceparent: tp,
      answered: () => { if (answeredAt === undefined) answeredAt = now() },
      settle: (outcome) => {
        if (settled) return
        settled = true
        nextPaint(() => {
          const paintedAt = now()
          const answer = answeredAt !== undefined ? answeredAt : paintedAt
          if (id === '') {
            currentRoute = template
            if (landingRoute === undefined) landingRoute = template
          }
          const event = {
            t: 'action', route: template, action: id,
            total: rumRound(paintedAt - start), network: rumRound(answer - sent), render: rumRound(paintedAt - answer),
            outcome, start: Math.round(startEpoch),
          }
          if (tp) event.traceparent = tp
          enqueue(event)
        })
      },
    }
  }

  return {
    configure,
    active: () => sampled && !disabled,
    traceparent,
    startAction,
    hide,
    flush,
    pending: () => queue,
    isDisabled: () => disabled,
  }
}

// ── the page's controller ───────────────────────────────────────────────────────────────────

/** The page's controller (null until installRum) and the origin it judges "own" by. */
export const rumPage = { controller: null, origin: undefined }

/**
 * Hooks the page (idempotent, like installClientErrorReporting): costs nothing until a Mateu answer's
 * header turns RUM on. `options`: { headers() → the auth headers (bridge.authHeadersOf), send }.
 */
export function installRum(base, options = {}) {
  if (rumPage.controller || typeof window === 'undefined') return rumPage.controller
  rumPage.origin = window.location && window.location.origin
  rumPage.controller = createRumController({
    send: options.send || clientLogSender(options.headers || (() => ({}))),
    endpoint: () => clientMetricsEndpointOf(base, rumPage.origin),
    renderer: () => RUM_RENDERER,
    storage: (() => { try { return window.sessionStorage } catch (e) { return null } })(),
    listen: (target, type, handler) => {
      const t = target === 'window' ? window : document
      t.addEventListener(type, handler, { capture: true, passive: true })
    },
    isHidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  })
  return rumPage.controller
}

/** Whether a URL is the page's own origin (a relative one is). */
function rumOwnOrigin(url) {
  const text = String(url || '')
  return !/^https?:\/\//i.test(text) || (!!rumPage.origin && text.indexOf(rumPage.origin) === 0)
}

/** Every Mateu answer passes its headers here: the first `X-Mateu-Rum` of the page's own backend decides. */
export function noteRumHeaders(url, headers) {
  try {
    if (!rumPage.controller || !rumOwnOrigin(url)) return
    rumPage.controller.configure(rumHeaderOf(headers, RUM_HEADER))
  } catch (e) { /* measuring can never break the page */ }
}

/** A fresh traceparent for a Mateu request of this tab, or undefined (RUM off, unsampled, traces=0). */
export function rumTraceparent() {
  return rumPage.controller ? rumPage.controller.traceparent() : undefined
}

/** Times one action (undefined when this tab does not report, or for a background call). */
export function startActionTiming(input) {
  return rumPage.controller ? rumPage.controller.startAction(input) : undefined
}

/** For tests: replaces (or clears) the page's controller. */
export function setRumController(controller, origin) {
  rumPage.controller = controller || null
  rumPage.origin = origin
}
