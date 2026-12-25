// Offline operation on the Redwood renderer (offline-sync.md §10.1) — the EAGER half, in the bridge:
// small, it imports nothing of the offline machinery. The machinery is the web's own (libs/mateu
// infra/offline: the phone's OfflineSession over SQLite in WebAssembly, WebCrypto at rest, the
// leader tab, the Sync panel), built as ONE module of the VB app (resources/offline/mateu-offline.js,
// libs/mateu `vite.redwood-offline.config.ts`) and loaded the first time either
//  - an answer carries an App shell with `offline: true` (AppDto.offline), or
//  - this browser remembers the app at this base url works offline (the Vaadin and React renderers
//    remember it under the same key: the copy is the same one).
// Then callMateu (transport.mjs) does what libs/mateu offlineHook.ts does: ONLINE the server is always
// asked first and its answer observed (the shell kept, rows changed here marked); a request the copy
// covers is answered on the device when the connection is known to be down, or when the server cannot
// be reached (offline / timeout). An app that never declared offline data pays one localStorage read.

/** localStorage: base url → the app that said it works offline (libs/mateu rememberedApps.ts). */
export const REMEMBERED_OFFLINE_KEY = 'mateu.offline.web.apps'

function offlineStorage() {
  try { return globalThis.localStorage || null } catch (e) { return null }
}

/** The apps this browser knows work offline (plain metadata, never a record value). */
export function rememberedOfflineApps() {
  try {
    const parsed = JSON.parse((offlineStorage() && offlineStorage().getItem(REMEMBERED_OFFLINE_KEY)) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch (e) {
    return {}
  }
}

/** The app at `base` works offline (or, with null, no longer does). */
export function rememberOfflineApp(base, app) {
  const all = rememberedOfflineApps()
  if (app) all[base] = { route: app.route || '', serverSideType: app.serverSideType || null }
  else delete all[base]
  try { offlineStorage() && offlineStorage().setItem(REMEMBERED_OFFLINE_KEY, JSON.stringify(all)) } catch (e) { /* blocked: learnt again */ }
}

/** The app of an answer whose App shell declares offline data (`AppDto.offline`), else null. */
export function offlineAppOf(increment) {
  for (const f of (increment && increment.fragments) || []) {
    const meta = f && f.component && f.component.metadata
    if (meta && meta.type === 'App' && meta.offline === true) {
      return { route: typeof meta.rootRoute === 'string' ? meta.rootRoute : '', serverSideType: meta.serverSideType || null }
    }
  }
  return null
}

/** What the session needs of a Mateu request (libs/mateu offlineCall.ts `OfflineCall`). */
export function offlineCallOf(body) {
  return {
    route: body.route || '',
    consumedRoute: body.consumedRoute || '',
    actionId: body.actionId || '',
    serverSideType: body.serverSideType || null,
    initiatorComponentId: body.initiatorComponentId || '',
    componentState: body.componentState || {},
    parameters: body.parameters || {},
  }
}

// The machinery's loader (loadMateuShell: a dynamic import of resources/offline/mateu-offline.js) and
// the ports it is started with (transport.mjs: the bridge's own Mateu calls, notices, router).
let offlineModuleLoader = null
let offlinePortsOf = null
let offlineModule = null

/** Where the offline module comes from (null: offline operation is off on this page). */
export function setOfflineModuleLoader(loader) {
  offlineModuleLoader = typeof loader === 'function' ? loader
    : typeof loader === 'string' && loader ? () => loadOfflineModule(loader) : null
}

/**
 * Loads the offline module (an ES module) with a `<script type="module" src>` — not a dynamic
 * `import()`, which the VB build's optimizer cannot parse — and takes what it hands over on `window`.
 */
export function loadOfflineModule(url, doc = typeof document !== 'undefined' ? document : null) {
  const ready = () => (typeof window !== 'undefined' && window.__mateuRedwoodOffline) || null
  if (ready()) return Promise.resolve(ready())
  return new Promise((resolve, reject) => {
    if (!doc) { reject(new Error('no document')); return }
    const script = doc.createElement('script')
    script.type = 'module'
    script.src = url
    script.addEventListener('load', () => (ready() ? resolve(ready()) : reject(new Error('the offline module did not load'))))
    script.addEventListener('error', () => reject(new Error('the offline module did not load')))
    doc.head.appendChild(script)
  })
}

/** The ports a session of `base` is started with (`(base) => RedwoodOfflinePorts`). */
export function setOfflinePorts(factory) { offlinePortsOf = typeof factory === 'function' ? factory : null }

// What the shell shows: whether an app of this page works offline (the header's sync indicator) and
// the offline line's words while there is no connection ("Offline — data from 2 h ago").
const offlineListeners = new Set()
let offlineView = { capable: false, text: null }

function setOfflineView(next) {
  offlineView = { ...offlineView, ...next }
  for (const l of [...offlineListeners]) { try { l(offlineView) } catch (e) { /* a listener cannot break the others */ } }
}

/** Subscribes to `{capable, text}` (called at once); returns the unsubscriber. */
export function subscribeOffline(listener) {
  offlineListeners.add(listener)
  listener(offlineView)
  return () => offlineListeners.delete(listener)
}

/** Opens the Sync panel (the header indicator's click). */
export function openOfflineSyncPanel() {
  if (offlineModule && offlineModule.openSyncPanel) offlineModule.openSyncPanel()
}

let offlineBannerOf = null
const offlineAnswerers = new Map()
const offlineStarting = new Map()

/** Somebody else is signed in now: the copy that was open is not theirs, and theirs is opened instead. */
function dropIfSomebodyElses(base) {
  const ready = offlineAnswerers.get(base)
  if (!ready || !ready.belongsTo || ready.belongsTo() !== 'somebody-else') return
  offlineAnswerers.delete(base)
  offlineStarting.delete(base)
}

function startOffline(base, app) {
  dropIfSomebodyElses(base)
  let s = offlineStarting.get(base)
  if (!s) {
    s = (async () => {
      if (!offlineModuleLoader || !offlinePortsOf) return null
      const mod = await offlineModuleLoader()
      offlineModule = mod
      const answerer = await mod.startRedwoodOffline(base, app, offlinePortsOf(base))
      if (!answerer) return null
      rememberOfflineApp(base, app)
      if (offlineBannerOf !== mod) {
        offlineBannerOf = mod
        mod.onOfflineBannerText(() => setOfflineView({ text: mod.offlineBannerText() }))
      }
      setOfflineView({ capable: true, text: mod.offlineBannerText() })
      return answerer
    })().then((a) => {
      if (a) offlineAnswerers.set(base, a)
      else offlineStarting.delete(base)
      return a
    }, (e) => {
      if (typeof console !== 'undefined') console.warn('[Mateu] offline: could not start — the app works online only', (e && e.name) || '')
      offlineStarting.delete(base)
      return null
    })
    offlineStarting.set(base, s)
  }
  return s
}

/** The answerer of `base`, starting it first when this browser remembers the app works offline. */
export async function offlineAnswererFor(base) {
  dropIfSomebodyElses(base)
  const ready = offlineAnswerers.get(base)
  if (ready) return ready
  const pending = offlineStarting.get(base)
  if (pending) return pending
  const app = rememberedOfflineApps()[base]
  return app && offlineModuleLoader ? startOffline(base, app) : null
}

// A notice raised while the shell loads is never painted, and the first screen takes the earlier ones
// away: one that must be seen waits for a screen's own answer, and a moment more for it to be painted.
const CONTENT_PAINT_MS = 1500
let contentAnswered = false
let afterContent = []

/** Runs `tell` once a screen of the app (not the shell) has been answered on this page. */
export function afterFirstContent(tell) {
  if (contentAnswered) setTimeout(tell, CONTENT_PAINT_MS)
  else afterContent.push(tell)
}

function noteContent(call) {
  if (contentAnswered || !call || call.consumedRoute === '_empty') return
  contentAnswered = true
  for (const tell of afterContent.splice(0)) setTimeout(tell, CONTENT_PAINT_MS)
}

/**
 * One Mateu call of `base` through its offline copy (see the header). `send(covered)` is the network
 * call as it would have run (`covered`: the copy answers it if the server cannot be reached — its
 * failure is not reported to the user); `isUnreachable` tells a failure that means "the server cannot
 * be reached".
 */
export async function viaOffline(base, call, send, isUnreachable) {
  if (String(call.actionId || '').startsWith('_offline-')) return send(false)
  const answerer = await offlineAnswererFor(base)
  const covered = !!answerer && answerer.covers(call)
  if (answerer && covered && answerer.offlineNow()) {
    const local = await answerer.answer(call)
    if (local) return local
  }
  let increment
  try {
    increment = await send(covered)
  } catch (error) {
    if (answerer && covered && isUnreachable(error)) {
      const local = await answerer.answer(call)
      if (local) return local
    }
    throw error
  }
  noteContent(call)
  if (answerer) return answerer.observe(call, increment).catch(() => increment)
  const app = offlineModuleLoader ? offlineAppOf(increment) : null
  if (app) {
    rememberOfflineApp(base, app)
    // started in the background: this answer is not held back; the session keeps it (the shell)
    startOffline(base, app).then((a) => a && a.observe(call, increment)).catch(() => undefined)
  }
  return increment
}

/** Tests: back to a page that never started anything. */
export function resetOfflineForTests() {
  offlineAnswerers.clear()
  offlineStarting.clear()
  offlineModuleLoader = null
  offlinePortsOf = null
  offlineModule = null
  offlineBannerOf = null
  contentAnswered = false
  afterContent = []
  offlineListeners.clear()
  offlineView = { capable: false, text: null }
}
