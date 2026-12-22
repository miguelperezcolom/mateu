// Transport resilience — the same contract as the web renderers (libs/mateu:
// requestPolicy + retryPolicy + connectivity + pendingActions), rewritten for THIS core,
// which shares nothing with them: here the transport is bare `fetch`, not axios.
//
// The differences fetch forces, and which are the reason this is not a copy-paste:
//   - fetch has NO timeout. Without an AbortController a request can hang
//     forever; the user sees the screen frozen with no error and no end.
//   - fetch does NOT reject on a 4xx/5xx: it resolves with `res.ok === false`. The status has to be
//     read and attached to the error by hand, or further down there is no way to tell a 500 from an
//     unplugged cable.
//   - a network failure is a generic `TypeError` ("Failed to fetch"), and an abort is a
//     `DOMException` with `name === 'AbortError'`. Neither carries its own code.
//
// Everything here is pure except `fetchWithPolicy`, so that test.mjs can exercise it in
// Node with no browser and no backend.

import { clientErrors } from './clientLog.mjs'
import { noteRumHeaders, rumTraceparent } from './rum.mjs'
import { chromeText } from './i18n.mjs'
import { withRendererHeader, isMateuEndpoint, buildOfHeaders, noteResponseBuild, reportAppUpdated, staleScreenMessage } from './versionSkew.mjs'
import { readStoredToken } from './authStore.mjs'
import { hostHeadersFor, lastHostHeadersOf, hostAuthorizes, hostCredentials, storedTokenMayGoTo, hasHostHeaderProvider } from './hostHeaders.mjs'

// ── classification ────────────────────────────────────────────────────────────────────────

/** Default ceiling of a request, in ms. Overridden by `@Action(timeoutMillis = …)`. */
export const DEFAULT_TIMEOUT_MS = 60000

// the texts, in the interface's language (i18n.mjs)
const MESSAGES = {
  offline: () => chromeText('errOffline'),
  timeout: () => chromeText('errTimeout'),
  server: (s) => (s ? chromeText('errServerStatus', { status: s }) : chromeText('errServer')),
  unauthorized: () => chromeText('errUnauthorized'),
  // A 403 is NOT the session: the server knows who you are and says no to THIS (an action the
  // view does not declare, a missing role). Saying "sign in again" sent the user to a login that
  // fixes nothing.
  forbidden: () => chromeText('errForbidden'),
  notFound: () => chromeText('errNotFound'),
  client: (s) => (s ? chromeText('errClientStatus', { status: s }) : chromeText('errClient')),
  cancelled: () => '',
  unknown: () => chromeText('errUnknown'),
}

function isMateuRefusalBody(body) {
  if (body && typeof body === 'object') return Array.isArray(body.messages)
  const text = String(body == null ? '' : body).trim()
  if (text === 'Forbidden') return true
  try { const parsed = JSON.parse(text); return !!parsed && Array.isArray(parsed.messages) } catch (e) { return false }
}

/** Kinds worth retrying: either it did not arrive, or the server had a bad moment. */
const RETRYABLE = new Set(['offline', 'timeout', 'server'])

/**
 * Translates a transport failure into `{ kind, message, retryable, status }`.
 *
 * `online` is injected so it can be tested and because the caller has a better signal than
 * `navigator.onLine` (which lies on captive portals).
 */
export function classifyRequestFailure(error, options = {}) {
  const err = error || {}
  const status = err.status != null ? err.status : (err.response && err.response.status)
  const name = err.name || ''
  const message = err.message || ''
  const online = options.online !== undefined
    ? options.online
    : (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true)

  const failure = (kind) => ({
    kind,
    message: MESSAGES[kind](status),
    retryable: RETRYABLE.has(kind),
    status,
  })

  // An abort is OUR decision (navigation, our own timeout): never news for the
  // user… except when the timeout fired it, which is. The marker tells them apart.
  if (name === 'AbortError' || err.code === 'ERR_CANCELED') {
    return failure(err.__mateuTimedOut ? 'timeout' : 'cancelled')
  }
  if (err.__mateuTimedOut || /timeout/i.test(message)) return failure('timeout')

  if (status == null) {
    // No response: either we know there is no network, or the request died before arriving.
    if (!online) return failure('offline')
    // fetch resolves a network failure as a TypeError with no further details.
    if (name === 'TypeError' || /failed to fetch|networkerror|load failed/i.test(message)) {
      return failure('offline')
    }
    return failure('unknown')
  }
  if (status === 401) return failure('unauthorized')
  if (status === 403) {
    // Mateu's own refusal (the Java adapters' plain "Forbidden", the ports' increment with
    // messages) vs a 403 the host's security layer sent before Mateu saw the request (CSRF, a
    // framework rule, a proxy): "you're not allowed" would send everyone looking in the wrong place
    const refused = failure('forbidden')
    return isMateuRefusalBody(err.body !== undefined ? err.body : (err.response && err.response.data))
      ? refused : { ...refused, message: chromeText('errSecurityRefused') }
  }
  if (status === 404 || status === 410) return failure('notFound')
  if (status === 408 || status === 429) return failure('timeout')
  if (status >= 500) return failure('server')
  if (status >= 400) return failure('client')
  return failure('unknown')
}

// ── retry policy ────────────────────────────────────────────────────────────────

/** Framework action ids that only READ. '' is the route load. */
const ALWAYS_SAFE = new Set(['', '__load__', 'search', '_globalsearch', '_notifications-list'])
const SAFE_PREFIXES = ['_appcontext-search-', 'search-']

/**
 * Whether repeating `actionId` cannot apply the same change twice.
 *
 * By default NO: when a request times out we do not know whether the server processed it, so
 * repeating a `create` risks a silent duplicate. `declared` is the wire's opt-in
 * (`@Action(idempotent = true)`), which never takes a known read off the list.
 */
export function isIdempotentAction(actionId, declared) {
  if (declared === true) return true
  // An ABSENT id is unknown work; an EMPTY one is the route load. They are not the same.
  if (actionId === undefined || actionId === null) return false
  if (ALWAYS_SAFE.has(actionId)) return true
  return SAFE_PREFIXES.some((p) => actionId.startsWith(p))
}

/** Attempts IN ADDITION to the first. */
export const MAX_RETRIES = 2

/** Wait before retry `attempt` (1-based): exponential with ±25% jitter. */
export function retryDelayMs(attempt, random = Math.random) {
  const base = 300 * Math.pow(3, Math.max(0, attempt - 1))
  return Math.round(base * (0.75 + random() * 0.5))
}

/**
 * The decision. `offline` is deliberately left out: resending after 300 ms with the network down
 * only burns the attempt budget — reconnection is `connectivity`'s job.
 */
export function shouldRetry(failure, attempt, options = {}) {
  if (!options.idempotent) return false
  if (attempt > MAX_RETRIES) return false
  if (!failure.retryable) return false
  return failure.kind === 'timeout' || failure.kind === 'server'
}

// ── conectividad ─────────────────────────────────────────────────────────────────────────

/**
 * An honest answer to "do we get through?".
 *
 * `navigator.onLine` reports the link, not the path: it says true on a captive portal and with
 * a VPN that lost its route. It serves as a hard negative; the positive comes from our own
 * traffic coming back.
 */
export const connectivity = {
  _linkUp: true,
  _reachable: undefined,
  _listeners: new Set(),
  _started: false,

  start() {
    if (this._started || typeof window === 'undefined') return
    this._started = true
    this._linkUp = typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine : true
    window.addEventListener('online', () => {
      this._linkUp = true
      this._reachable = undefined   // the link is back, the path remains to be proven
      this._emit()
    })
    window.addEventListener('offline', () => { this._linkUp = false; this._emit() })
  },

  isOnline() {
    if (!this._linkUp) return false
    return this._reachable !== false
  },

  noteReachable() {
    const was = this.isOnline()
    this._reachable = true
    if (!was) this._emit()
  },

  noteUnreachable() {
    const was = this.isOnline()
    this._reachable = false
    if (was) this._emit()
  },

  subscribe(listener) {
    this._listeners.add(listener)
    return () => this._listeners.delete(listener)
  },

  reset() { this._linkUp = true; this._reachable = undefined },

  _emit() {
    const online = this.isOnline()
    this._listeners.forEach((l) => l(online))
  },
}

// ── double-submit guard ─────────────────────────────────────────────────────────────────

/** Safety valve: after this time an entry is considered dead and released. */
const STALE_MS = 120000

export const pendingActions = {
  _started: new Map(),

  /** The slot of an action of a component. With `parameters`, the slot is per parameter set: two
   *  inline edits of DIFFERENT rows (update-row with another _editedRow) are two writes, not a
   *  double click (R-4); the same parameters twice are one. */
  key(componentId, actionId, parameters) {
    const base = `${componentId || '_'}::${actionId}`
    if (!parameters || typeof parameters !== 'object' || !Object.keys(parameters).length) return base
    let tag
    try { tag = JSON.stringify(parameters) } catch { tag = '' }
    return tag ? `${base}::${tag}` : base
  },

  /** Claims the slot. false = an identical one is already in flight and this is a duplicate. */
  begin(key, now = Date.now()) {
    const startedAt = this._started.get(key)
    if (startedAt !== undefined && now - startedAt < STALE_MS) return false
    this._started.set(key, now)
    return true
  },

  end(key) { this._started.delete(key) },

  isPending(key, now = Date.now()) {
    const startedAt = this._started.get(key)
    return startedAt !== undefined && now - startedAt < STALE_MS
  },

  reset() { this._started.clear() },
}

/** Whether the error band offers Retry for a failure: what can succeed on a second try (offline,
 *  a timeout, a 5xx — `retryable`). A refusal (403, another 4xx) never: a Retry on «You're not
 *  allowed to do this» can never succeed (Explorer F3). */
export function offersRetry(failure) {
  return !!(failure && failure.retryable)
}

/**
 * What a DUPLICATE action answers (a second press while the first is in flight): an increment
 * that changes nothing — never null, which the chains passed to the reducer and threw on, leaving a
 * retry for an action that never failed, and which the proxied REST leg read as a success (R-4,
 * R-5). Marked, not by content: isDuplicateAnswer tells it from a real empty answer.
 */
export function duplicateAnswer() {
  const inc = { fragments: [], commands: [], messages: [] }
  Object.defineProperty(inc, '__mateuDuplicate', { value: true, enumerable: false })
  return inc
}

/** The same for a stream (runMateuActionSse answers its increments): none, marked. */
export function duplicateStream() {
  const increments = []
  Object.defineProperty(increments, '__mateuDuplicate', { value: true, enumerable: false })
  return increments
}

/** Whether an answer (an increment, or a stream's increments) is a dropped duplicate's: the chain
 *  that asked stops there — the first press is the one that answers. */
export function isDuplicateAnswer(inc) { return !!(inc && inc.__mateuDuplicate) }

// ── lifecycle hooks ─────────────────────────────────────────────────────────────

/**
 * How the app (VB) learns there is work in flight, without the core knowing anything about VB.
 * `onStart` receives {actionId}; `onSettle` receives {actionId, failure} (failure null if it went well).
 */
/**
 * Requests a component makes FOR ITSELF and that already show their own loading: they never turn on the
 * page's busy bar (the same rule as the web renderer, localRequests.ts).
 * `search-<field>`: a lookup's options search (and the empty one that fills a select);
 * `code-<field>`: the label of a typed code; `__restfetch__`: a @RestOptions through the server.
 */
export function isLocalRequest(actionId) {
  return !!actionId && (actionId.indexOf('search-') === 0 || actionId.indexOf('code-') === 0 || actionId === '__restfetch__')
}

export const transportHooks = { onStart: null, onSettle: null }

export function setTransportHooks(hooks) {
  transportHooks.onStart = (hooks && hooks.onStart) || null
  transportHooks.onSettle = (hooks && hooks.onSettle) || null
}

const notify = (which, payload) => {
  const fn = transportHooks[which]
  if (!fn) return
  try { fn(payload) } catch (e) { /* the UI cannot bring the transport down */ }
}

// ── the current screen ─────────────────────────────────────────────────────────────────

/**
 * Which screen is showing: a counter navigation bumps when it starts loading another (beginView). A
 * request of the screen (callMateu stamps it on its own; not the background ones: header widgets, remote
 * menus, the chat) remembers the screen it went out for, and its response — good or bad — that
 * arrives when another one is showing dies silently: it is not painted, it raises no error band and does not ask to
 * reauthenticate; it only releases the busy state (onSettle without failure). It is the same rule as the web renderer
 * (staleViewGuard.ts): a request that went out with screen A and comes back with B belongs to nobody.
 */
export const viewGuard = { generation: 0 }

/** Another screen starts: whatever of the previous one is still in flight will no longer be applied. */
export function beginView() { return ++viewGuard.generation }

/** The current screen (to stamp a request on its way out). */
export function currentView() { return viewGuard.generation }

/** Is the view a request went out for no longer on screen? (undefined: not tied to any) */
export function isViewStale(view) { return view != null && view !== viewGuard.generation }

/** The rejection of a response that arrived for a screen that is gone. */
export function staleResponseError(actionId) {
  const error = new Error(`respuesta a '${actionId || ''}' para una pantalla que ya no está`)
  error.stale = true
  error.code = 'ERR_CANCELED'
  error.failure = { kind: 'cancelled', message: '', retryable: false, status: undefined }
  return error
}

export function isStaleResponse(error) { return !!(error && error.stale === true) }

// ── fetch with policy ───────────────────────────────────────────────────────────────────

const delay = (ms) => new Promise((r) => setTimeout(r, ms))

/** A request's traceparent header, if it carried one. */
function traceparentOf(init) {
  const h = init && init.headers
  if (!h) return undefined
  if (typeof h.get === 'function') return h.get('traceparent') || undefined
  return h.traceparent || h.Traceparent || undefined
}

/** The request init with a traceparent added — a Mateu endpoint of a trusted origin, in a tab that
 *  propagates traces (or with the caller's own); a traceparent the caller already set is kept. */
export function withRumTraceparent(url, init, own) {
  if (!isMateuEndpoint(url) || !storedTokenMayGoTo(url) || traceparentOf(init)) return init
  const traceparent = own || rumTraceparent()
  if (!traceparent) return init
  const headers = (init && init.headers) || {}
  if (typeof headers.set === 'function') {
    headers.set('traceparent', traceparent)
    return init
  }
  return { ...(init || {}), headers: { ...headers, traceparent } }
}

/**
 * One send: applies the timeout (fetch has none) and turns a 4xx/5xx into an error that
 * CARRIES the status, because fetch resolves those as success and further down there would be no way to know.
 */
async function sendOnce(url, init, timeoutMillis, { httpErrors = true } = {}) {
  // Negative = NO ceiling, for a stream that lasts as long as it lasts (LongTask). Different from 0 /
  // absent, which means "use the default one".
  const noCeiling = timeoutMillis != null && timeoutMillis < 0
  const ms = timeoutMillis && timeoutMillis > 0 ? timeoutMillis : DEFAULT_TIMEOUT_MS
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  let timedOut = false
  const timer = noCeiling ? null : setTimeout(() => {
    timedOut = true
    if (controller) controller.abort()
  }, ms)
  let bodyPending = false
  try {
    const res = await fetch(url, controller ? { ...init, signal: controller.signal } : init)
    // Real User Monitoring on? Every Mateu answer — refusals and errors included — may carry
    // X-Mateu-Rum; the first one of the page's own backend decides for the tab (rum.mjs)
    if (isMateuEndpoint(url)) noteRumHeaders(url, res && res.headers)
    if (!res.ok && httpErrors) {
      const text = await res.text().catch(() => '')
      const error = new Error(`Mateu → HTTP ${res.status}${text ? `: ${text}` : ''}`)
      error.status = res.status
      error.body = text
      // the deployment that refused (versionSkew.mjs): a 403 from ANOTHER build is a stale screen
      error.build = buildOfHeaders(res.headers)
      throw error
    }
    if (!timer) return res
    // The ceiling covers the BODY too (R-8): a server that sends its headers and then stalls held
    // the chain and its double-submit slot for ever. The timer keeps running until the body is
    // read (json/text/…); our abort then fails that read, marked as a timeout.
    bodyPending = true
    // a body nobody reads (a 204, a stream read by hand) must not keep a Node test process alive
    if (typeof timer === 'object' && timer && typeof timer.unref === 'function') timer.unref()
    return bodyBoundBy(res, () => { clearTimeout(timer) }, () => timedOut)
  } catch (e) {
    // An abort fired by OUR timeout must read as a timeout, not as a cancellation:
    // the user does need to find out.
    if (timedOut && e) e.__mateuTimedOut = true
    throw e
  } finally {
    if (timer && !bodyPending) clearTimeout(timer)
  }
}

/**
 * A request to a REST source in the browser (the direct leg, restSources.fetchRestJson): fetch has
 * no timeout, so a stalled API hung the page for ever — this one has the transport's ceiling (body
 * included) and, for a WRITE, the busy state of the press (the transport hooks). It carries none of
 * Mateu's credentials or headers (a third party's endpoint) and answers the Response as it is,
 * 4xx/5xx included: the REST code reads the service's error body itself (R-6). A timeout rejects
 * marked `__mateuTimedOut`.
 */
export async function fetchDirect(url, init, options = {}) {
  const method = String((init && init.method) || 'GET').toUpperCase()
  const quiet = options.quiet != null ? !!options.quiet : (method === 'GET' || method === 'HEAD')
  if (!quiet) notify('onStart', { actionId: options.actionId })
  try {
    return await sendOnce(url, init, options.timeoutMillis, { httpErrors: false })
  } finally {
    // a REST failure is shown by the REST code (its toast): the busy state only goes off
    if (!quiet) notify('onSettle', { actionId: options.actionId, failure: null })
  }
}

const BODY_READERS = new Set(['json', 'text', 'arrayBuffer', 'blob', 'formData'])

/** `res` whose body was already read as `value`: its `json()` answers that value. */
function withParsedJson(res, value) {
  return new Proxy(res, {
    get(target, prop) {
      if (prop === 'json') return () => Promise.resolve(value)
      const v = Reflect.get(target, prop, target)
      return typeof v === 'function' ? v.bind(target) : v
    },
  })
}

/** `res` whose body readers stop the request's timer when they settle, and whose read cut by our
 *  timeout carries `__mateuTimedOut` like the request itself would. Everything else is `res`'s. */
function bodyBoundBy(res, done, timedOut) {
  const guarded = (read) => Promise.resolve().then(read).then(
    (v) => { done(); return v },
    (e) => { done(); if (timedOut() && e) e.__mateuTimedOut = true; throw e })
  return new Proxy(res, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target)
      if (BODY_READERS.has(prop) && typeof value === 'function') return (...args) => guarded(() => value.apply(target, args))
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

/**
 * The header with the token, if the bootstrap left one.
 *
 * The bootstrap page authenticates against Keycloak and stores the token in
 * the `__mateu_auth_token` store (authStore.mjs: a cookie by default), refreshing it when it expires. Until this existed, NOTHING
 * read it: the bridge made every call without the header, the gateway answered 401 and the classifier
 * below translated it into "Tu sesión ya no es válida" — a message true about the 401 and misleading
 * about the cause, because the session was perfectly alive and the request simply did not
 * present it. The console loaded, was left without a single menu, and the chat panel did not
 * answer either.
 *
 * It goes here and not in the three places that build headers in transport.mjs, for the same reason that in
 * the other renderer it is an axios interceptor and not a parameter of each call: a single point
 * that a fourth place cannot forget.
 *
 * Neither cookies nor `localStorage` exist in Node, where test.mjs runs, so the store reads behind guards; and an
 * `Authorization` the caller has already set wins over this one, which is what allows testing
 * the path without touching storage.
 */
function authHeaders(init) {
  const already = init && init.headers &&
    (init.headers.Authorization || init.headers.authorization)
  if (already) return null
  const token = storedToken()
  return token ? { Authorization: 'Bearer ' + token } : null
}

/**
 * The token the bootstrap left, or null: the `__mateu_auth_token` cookie first, then web storage
 * (authStore.mjs — the same read order as the web renderers). Never throws: without a token it
 * carries on and the backend says no, which is better than not calling.
 */
function storedToken() {
  return readStoredToken()
}

/**
 * The header with the token for a call that does NOT go through fetchWithPolicy: the agent's chat
 * stream (SSE, its own fetch that reads the body in chunks). Without it the agent answers
 * 401 and the panel shows "Servidor respondió 401". {} if there is no token.
 */
export function authHeadersOf() {
  // embedded mode (hostHeaders.mjs): the host's headers, as last answered by its provider, win
  const host = lastHostHeadersOf()
  return { ...((hasHostHeaderProvider() || hostAuthorizes(host) ? null : authHeaders(null)) || {}), ...host }
}

/** The refresh in progress, if any: 401s arriving meanwhile wait for this one. */
let reauthInFlight = null

/**
 * Asks the page to reauthenticate after a 401, with the same contract as the Vaadin renderer
 * (sessionGuard.ts): the cancelable 'mateu-session-expired' event on document, with
 * {retry, giveUp} in the detail. Mateu's bootstrap handles it — it forces the Keycloak token
 * refresh and calls retry, or sends to the login if the session no longer exists. Resolves true if
 * the request must be resent; false if nobody claimed it or the page gave up.
 *
 * ONE refresh for all: the tab comes back from the background with the token expired and the inbox badge,
 * the banner sync and the user's action come back 401 at the same time. Each one firing its
 * event meant N forced refreshes in parallel (and N keycloak.login() if it failed); now the 401s
 * arriving while one is in progress wait for that one and share its answer.
 *
 * `sentToken` (optional): the token the rejected request went out with. If the current one is
 * different, the refresh already happened while the request was in flight — the visibilitychange one, typically
 * — and resending is enough: forcing another would throw away a freshly issued one.
 */
export function askForReauthentication(sentToken) {
  if (sentToken !== undefined) {
    const current = storedToken()
    if (current && current !== sentToken) return Promise.resolve(true)
  }
  if (!reauthInFlight) {
    reauthInFlight = raiseSessionExpired().finally(() => { reauthInFlight = null })
  }
  return reauthInFlight
}

function raiseSessionExpired() {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof CustomEvent === 'undefined') {
      resolve(false)
      return
    }
    let settled = false
    const settle = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const detail = { retry: () => settle(true), giveUp: () => settle(false) }
    const claimed = !document.dispatchEvent(
      new CustomEvent('mateu-session-expired', { detail, cancelable: true, bubbles: false }))
    if (claimed) return
    // nobody else re-authenticates: the built-in sign-in does when the page declares providers
    // (signIn.mjs); without it the request fails as always
    if (builtInReauthentication) builtInReauthentication(detail)
    else settle(false)
  })
}

let builtInReauthentication = null

/** The built-in sign-in's answer to a 401 nobody claimed ({retry, giveUp}); null removes it. */
export function setBuiltInReauthentication(handler) {
  builtInReauthentication = typeof handler === 'function' ? handler : null
}

/**
 * The single point ALL of this renderer's traffic goes through.
 *
 * And that is why it is where the token is attached: it is this renderer's Mateu client, just as
 * AxiosMateuApiClient is the other's.
 *
 * It resends while the failure is transient AND the action is safe to repeat; each resolved
 * attempt tells the connectivity tracker whether the backend answers — a response
 * proves the path better than any browser flag. The N attempts are ONE single
 * outcome as far as the UI is concerned: one loading state, one message.
 */
export async function fetchWithPolicy(url, init, options = {}) {
  // who is calling (X-Mateu-Renderer), on Mateu's own endpoints only (versionSkew.mjs)
  init = withRendererHeader(url, init)
  // one click, one trace (rum.mjs, design/rum.md §5): in a RUM-sampled tab with traces=1 a Mateu
  // request carries a W3C traceparent — the action's own (its RUM timing, options.traceparent) or a
  // fresh one; set ONCE here, so its retries share it and its client-error report carries it. Only to
  // an origin trusted with the user's credentials, never to a third party.
  init = withRumTraceparent(url, init, options.traceparent)
  // The token is read on EVERY send, not once: after a 401 the bootstrap leaves a new one in
  // the token store and the retry has to carry that one, not the expired one.
  // The token the LAST send went out with (undefined if it did not carry ours): on a 401
  // it tells whether the refresh already arrived while the request was in flight.
  let sentToken
  const withAuth = async () => {
    // embedded mode: the HOST app's identity (hostHeaders.mjs) — asked on every send, so a retry
    // after a 401 carries whatever the host has now; it wins over the stored token
    const host = await hostHeadersFor(url)
    const credentials = hostCredentials()
    // our stored token only to an origin trusted with it (hostHeaders.storedTokenMayGoTo), and
    // never while a host provider is configured: the host is AUTHORITATIVE for the identity — its
    // provider answering no Authorization (or failing) is "no session", and falling back to the
    // stored token would send the request as whoever last used the standalone app on this origin
    const auth = hasHostHeaderProvider() || hostAuthorizes(host) || !storedTokenMayGoTo(url) ? null : authHeaders(init)
    sentToken = auth ? auth.Authorization.slice('Bearer '.length) : undefined
    if (!auth && !Object.keys(host).length && !credentials) return init
    return {
      ...(init || {}),
      ...(credentials ? { credentials } : {}),
      headers: { ...((init && init.headers) || {}), ...(auth || {}), ...host },
    }
  }
  const actionId = options.actionId
  const idempotent = isIdempotentAction(actionId, options.idempotent)
  // `quiet`: a BACKGROUND request (the refresh of a header widget every few seconds) does not
  // notify the hooks — the busy bar and the error band are about what the user does.
  // Neither does one from a component that already shows its own loading (isLocalRequest): the combo searching
  // its options spins its own indicator, and the bar on top meant two waits for one keystroke
  // `local: false`: a request whose id reads local but is not — a proxied REST WRITE rides
  // `__restfetch__`, and the user pressed a button for it (R-6)
  const quiet = options.quiet || (options.local !== false && isLocalRequest(actionId))
  const notifyUnlessQuiet = (hook, payload) => { if (!quiet) notify(hook, payload) }
  // `isolated`: whatever happens to this request says nothing about the connection — a federated
  // pod's menu, often from another origin: a pod that is down is ITS section unavailable, not "offline"
  const isolated = !!options.isolated
  notifyUnlessQuiet('onStart', { actionId })
  // `view`: the screen it goes out for (currentView); its response dies if another one is showing
  const view = options.view
  const dropStale = () => {
    // the busy state goes off (this request turned it on), with no failure to show
    notifyUnlessQuiet('onSettle', { actionId, failure: null })
    if (typeof console !== 'undefined' && console.debug) {
      console.debug('mateu: respuesta descartada — su pantalla ya no está', actionId, url)
    }
    throw staleResponseError(actionId)
  }
  let attempt = 0
  let reauthenticated = false
  for (;;) {
    try {
      const res = await sendOnce(url, await withAuth(), options.timeoutMillis)
      if (!isolated) connectivity.noteReachable()
      // another deployment answered than the one this page started with: «app updated», once
      reportAppUpdated(noteResponseBuild(url, buildOfHeaders(res.headers), { ok: true }))
      // `readsPastStale`: a stream only knows what it is at its first event (runMateuActionSse)
      if (isViewStale(view) && !options.readsPastStale) dropStale()
      // `readsJson`: the BODY is part of the request (N-11) — read here, a body that stalls past
      // the ceiling is a timeout like any other: classified, retried when that is safe, reported;
      // read by the caller after the hooks settled, it failed in silence 60 s later
      const answer = options.readsJson ? withParsedJson(res, await res.json()) : res
      notifyUnlessQuiet('onSettle', { actionId, failure: null })
      return answer
    } catch (error) {
      if (isStaleResponse(error)) throw error
      // its screen is gone: no reauthenticating, no retrying, no band
      if (isViewStale(view)) dropStale()
      // A 401 is, almost always, the token expired between two refreshes. The page is asked to
      // reauthenticate and it is resent ONCE: the server rejected the request without executing it, so
      // repeating it is safe for a write too. With nobody to reauthenticate, or if the
      // retry gets 401 again, it fails as always.
      if (error && error.status === 401 && !reauthenticated) {
        reauthenticated = true
        if (await askForReauthentication(sentToken)) continue
      }
      let failure = classifyRequestFailure(error, { online: connectivity.isOnline() })
      // Mateu's refusal from ANOTHER build than this page's: the screen changed under the user,
      // it is not a permission problem — say so, and offer to reload (versionSkew.mjs)
      if (error && error.status != null && error.build) {
        const verdict = noteResponseBuild(url, error.build, {
          ok: false, status: error.status, mateuRefusal: error.status === 403 && isMateuRefusalBody(error.body),
        })
        if (verdict === 'stale') failure = { ...failure, message: staleScreenMessage(), staleScreen: true, reload: true }
      }
      if (failure.kind === 'offline' && !isolated) connectivity.noteUnreachable()
      // an ISOLATED request (another origin's island, a federated remote) that did not arrive says
      // that server is down, not that the user is offline — «You're offline» was wrong in its box
      if (failure.kind === 'offline' && isolated && connectivity.isOnline()) failure = { ...failure, message: chromeText('errUnreachable') }
      attempt++
      // a request the app's OFFLINE copy answers when the server cannot be reached (offline.mjs):
      // not news for the user — the screen is answered on the device, the band says it is offline
      if (options.offlineCovered && (failure.kind === 'offline' || failure.kind === 'timeout')) {
        error.failure = failure
        notifyUnlessQuiet('onSettle', { actionId, failure: null })
        throw error
      }
      if (!shouldRetry(failure, attempt, { idempotent })) {
        // The error travels CLASSIFIED: the UI shows `failure.message` instead of "Failed to
        // fetch", and decides whether to offer a retry.
        error.failure = failure
        notifyUnlessQuiet('onSettle', { actionId, failure })
        // to the server log (clientLog.mjs): what the user saw and what was underneath. A
        // 'cancelled' is not reported, and the call to the endpoint itself does not go through here.
        clientErrors.report({
          kind: failure.kind,
          message: failure.message,
          status: failure.status,
          detail: error && error.message,
          url,
          actionId,
          traceparent: traceparentOf(init),
        })
        throw error
      }
      await delay(retryDelayMs(attempt))
    }
  }
}
