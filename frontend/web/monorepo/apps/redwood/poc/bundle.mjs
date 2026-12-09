// Static-bundle "no backend" mode for the VB/Redwood renderer — the same contract as the web
// renderers' libs/mateu (bundleStore.ts), rewritten for THIS core (which shares nothing with them:
// here the transport is `fetch` in transport.mjs, not axios). A build-time exporter (Mateu's
// `mateu:bundle` goal) OR the runtime endpoint (GET /mateu/v3/bundle) renders each declared route's
// initial load (actionId '') to wire JSON and writes a manifest.json; when a bundle is present we
// answer route LOADS from it instead of POSTing to the server, so the VB app runs from static
// assets with no backend. Live data still comes from external endpoints; ACTIONS still need a
// backend (they fall through to the normal transport).
//
// Pure except loadBundleManifest, so test.mjs can exercise it in Node with a fetch double.
import { adoptManifestSources } from './restSources.mjs'

// syncPath → parsed increment, for the routes that exported OK. undefined = no bundle loaded.
let increments
// syncPath → the route's CONTENT load, for the routes under an app shell: under a mount whose root
// is an app shell the exporter's `json` is the SHELL aimed at the route (the fresh load of a deep
// link) and `contentJson` the route's own screen. This core always loads a route INTO the shell it
// already booted, so answering that with `json` would paint a shell inside the shell (#557).
let contents = new Map()
// :param route TEMPLATES: a compiled matcher + param names + the pre-rendered structure.
let templates = []
// The in-flight manifest load (if any), so a route load can await it before hitting the backend.
let pending
// The mount's authored route registry, as shipped in the manifest: a statically deployed mount has
// no server left to ask what a URL means, so the parameters a route pins or seeds travel as data.
let routeEntries = []

/** The `:name` segments of a route pattern, in order. */
const paramNamesOf = (route) =>
  route.split('/').filter((s) => s.startsWith(':') && s.length > 1).map((s) => s.substring(1))

const normRoute = (s) => (s || '').replace(/^\/+/, '').replace(/\/+$/, '')

/** The registry entry answering a concrete path, plus the path params read off it. Static routes
 *  before parameterised ones (so `orders/new` is never swallowed by `orders/:id`) and, among
 *  parameterised matches, the most specific — matching must not depend on declaration order.
 *  Mirrors the server's RouteTable.match and the web's bundleStore. */
function matchRouteEntry(path) {
  // a query string is not part of the path: left on, `orders/pending?x=1` ended in a segment no
  // literal route equals and `orders/:id` swallowed it (the server's RouteTable.match strips it too)
  const target = normRoute(path === '_no_route' ? '' : String(path ?? '').split(/[?#]/)[0])
  const targetSegments = target === '' ? [] : target.split('/')
  let best
  for (const entry of routeEntries) {
    const pattern = normRoute(entry.route)
    const patternSegments = pattern === '' ? [] : pattern.split('/')
    if (patternSegments.length !== targetSegments.length) continue
    const pathParams = {}
    let matches = true
    for (let i = 0; i < patternSegments.length; i++) {
      const seg = patternSegments[i]
      if (seg.startsWith(':') && seg.length > 1) pathParams[seg.substring(1)] = targetSegments[i]
      else if (seg !== targetSegments[i]) { matches = false; break }
    }
    if (!matches) continue
    if (!best || paramNamesOf(pattern).length < paramNamesOf(normRoute(best.entry.route)).length) {
      best = { entry, pathParams }
    }
  }
  return best
}

/** `carried` with `defaults` filling every key it has no value for — a null is no value, as in the
 *  server's `putIfAbsent` (RouteSegmentUtils.addParameterValues). */
function bundleWithDefaults(defaults, carried) {
  const out = { ...defaults, ...(carried || {}) }
  for (const key of Object.keys(defaults)) if (out[key] === null || out[key] === undefined) out[key] = defaults[key]
  return out
}

/** Applies the registry's parameters to a pre-rendered increment, in the SAME order the server and
 *  the web renderers use — otherwise one route would behave differently depending on which renderer
 *  and whether a backend happens to be present:
 *
 *    fixed  >  path  >  what the increment already carries  >  state seeds  >  defaults
 *
 *  A route's `state:` seeds sit at the defaults' level (above defaultParams), and its `appState:`
 *  seeds go UNDER the app state the increment carries — both were ignored here, so a statically
 *  served Redwood page lost them. Pinned, with the web's, by conformance/client/route-params.json.
 *  Untouched (same reference) when no entry answers the path. */
export function applyRouteParams(syncPath, increment) {
  const match = matchRouteEntry(syncPath)
  if (!match) return increment
  const { entry, pathParams } = match
  const defaults = bundleWithDefaults(entry.defaultParams || {}, entry.state)
  const fixed = entry.fixedParams || {}
  const appSeed = entry.appState || {}
  if (!Object.keys(defaults).length && !Object.keys(fixed).length && !Object.keys(pathParams).length
    && !Object.keys(appSeed).length) {
    return increment
  }
  return {
    ...increment,
    ...(Object.keys(appSeed).length ? { appState: { ...appSeed, ...(increment.appState || {}) } } : {}),
    fragments: (increment.fragments || []).map((f) => ({
      ...f,
      state: { ...bundleWithDefaults(defaults, f.state), ...pathParams, ...fixed },
      data: bundleRouteScoped({ ...bundleWithDefaults(defaults, f.data), ...pathParams, ...fixed }, f, pathParams),
    })),
  }
}

/** The `route` scope of a view (`data._routeParams`, the server's RouteParamsData; libs/mateu
 *  withRouteParamsData): a bundle was rendered with PLACEHOLDERS, the real path params replace them;
 *  a fragment that draws no view gets none, like on the server. */
function bundleRouteScoped(data, fragment, params) {
  if (!fragment || !fragment.component || !Object.keys(params || {}).length) return data
  const rendered = data._routeParams
  return { ...data, _routeParams: { ...(rendered && typeof rendered === 'object' ? rendered : {}), ...params } }
}

/** The registry entry answering a path, for callers that need its definition or view model. */
export const getRouteEntry = (syncPath) => {
  const m = matchRouteEntry(syncPath)
  return m ? m.entry : undefined
}

/** The `/mateu/v3/sync/<seg>` path segment for a route — mirrors transport.callMateu and the web:
 *  leading slash stripped, blank/root → `_no_route`. */
export function toSyncPath(route) {
  // the query string is a listing's filters, page and sort — never part of the screen
  const path = route && route.includes('?') ? route.substring(0, route.indexOf('?')) : route
  const r = path && path.startsWith('/') ? path.substring(1) : (path || '')
  return r === '' ? '_no_route' : r
}

/** Load the bundle manifest once. A miss/malformed manifest silently leaves bundle mode OFF (the
 *  app falls back to the backend at baseUrl). */
export function loadBundleManifest(url, fetchImpl) {
  const f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null)
  pending = (async () => {
    try {
      if (!f) return
      const res = await f(url)
      if (!res || !res.ok) return
      const manifest = await res.json()
      const map = new Map()
      const contentMap = new Map()
      const tpls = []
      for (const e of (manifest.entries || [])) {
        if (!e.ok || !e.json) continue
        try {
          const inc = JSON.parse(e.json)
          const content = e.contentJson ? JSON.parse(e.contentJson) : undefined
          if (e.routePattern) {
            tpls.push({ regex: new RegExp(e.routePattern), paramNames: e.paramNames || [], increment: content || inc })
          } else {
            map.set(e.syncPath, inc)
            if (content) contentMap.set(e.syncPath, content)
          }
        } catch (err) {
          // skip a malformed entry, keep the rest
        }
      }
      increments = map
      contents = contentMap
      templates = tpls
      routeEntries = (manifest.routes && manifest.routes.routes) || []
      bundleTranslations = manifest.translations || {}
      // the REST source catalogue the bundle ships, and its sample-mode flag (mockSources)
      adoptManifestSources(manifest)
    } catch (e) {
      // leave bundle mode off
    }
  })()
  return pending
}

/** Await the in-flight manifest load (if any) — so a route load doesn't race the fetch and hit the
 *  backend before the bundle is ready. Resolves immediately when nothing is loading. */
export const awaitBundle = () => pending || Promise.resolve()

/** True once a non-empty bundle has been loaded (exact routes or :param templates). */
export const hasBundle = () =>
  (increments !== undefined && increments.size > 0) || templates.length > 0

/** The pre-rendered increment for a route's sync path, or undefined (→ fall back to the backend).
 *  The registry's parameters are applied on the way out, so a statically served route behaves like
 *  the same route served by the backend. */
export const getBundledIncrement = (syncPath, content = false) => {
  const own = content ? contents.get(syncPath) : undefined
  const inc = own !== undefined ? own : (increments ? increments.get(syncPath) : undefined)
  return inc === undefined ? undefined : applyRouteParams(syncPath, inc)
}

/** Match a concrete sync path (e.g. `orders/42`) against the :param TEMPLATES; on a hit, return the
 *  pre-rendered structure with the extracted params INJECTED into every fragment's state and data —
 *  so a `${state.<param>}` in a client-side data URL resolves to the real value. undefined = no hit. */
export function matchBundledTemplate(syncPath) {
  for (const t of templates) {
    const m = t.regex.exec(syncPath)
    if (!m) continue
    const params = {}
    t.paramNames.forEach((name, i) => { params[name] = m[i + 1] })
    const withPathParams = {
      ...t.increment,
      // params LAST so the real value wins over the render-time placeholder
      fragments: (t.increment.fragments || []).map((f) => ({
        ...f,
        component: bundleWithInitialData(f.component, params),
        state: { ...(f.state || {}), ...params },
        data: { ...(f.data || {}), ...params },
      })),
    }
    // …and then the registry's own, so a pinned parameter still outranks the path.
    return applyRouteParams(syncPath, withPathParams)
  }
  return undefined
}

/** A server-side component carries the path params it was rendered with in `initialData` too — at
 *  export time, the PLACEHOLDER. Overwrite them with the real ones, or a page that seeds its state
 *  from initialData would ask the API for `__mateu_param__` (as the web's bundleStore does). */
function bundleWithInitialData(component, params) {
  if (!component || !component.initialData || typeof component.initialData !== 'object') return component
  return { ...component, initialData: { ...component.initialData, ...params } }
}

/** The query parameters of a route string (`/people?dept=sales`), first value of each. */
export function queryOf(route) {
  const at = route ? route.indexOf('?') : -1
  if (at < 0) return {}
  const out = {}
  new URLSearchParams(route.substring(at + 1)).forEach((value, key) => {
    if (!(key in out)) out[key] = value
  })
  return out
}

/**
 * The route's query parameters on a screen the bundle answered, at the level the server gives them:
 * `fixed > path > query > what the pre-rendered answer carries` — the server seeds the query into
 * the load's state (RouteSegmentUtils.addParameterValues); a bundled answer was rendered with no
 * query and dropped it. Pinned (fixed) and path parameters are never overridden from the URL, and an
 * app shell is left alone. Same rule as libs/mateu's withQueryParams (conformance route-params.json).
 */
export function applyQueryParams(syncPath, increment, query) {
  if (!increment || !query || !Object.keys(query).length) return increment
  const first = increment.fragments && increment.fragments[0]
  if (first && first.component && first.component.metadata && first.component.metadata.type === 'App') return increment
  const m = matchRouteEntry(syncPath)
  const fixed = (m && m.entry.fixedParams) || {}
  const path = (m && m.pathParams) || {}
  const params = Object.fromEntries(Object.entries(query).filter(([k]) => !(k in fixed) && !(k in path)))
  if (!Object.keys(params).length) return increment
  return {
    ...increment,
    fragments: (increment.fragments || []).map((f) => ({
      ...f,
      state: { ...f.state, ...params },
      data: bundleRouteScoped({ ...f.data, ...params }, f, params),
    })),
  }
}

/** The bundled increment for a route (exact match then :param template), re-targeted so its
 *  fragments land on the loading surface: the exporter had no initiator, so a fragment's
 *  targetComponentId is null — reduceContexts routes null → HOST, but a load INTO an island must
 *  target that island, so stamp the initiator (matches the web intercept). undefined = not bundled. */
export function bundledIncrementFor(route, initiator, options = {}) {
  const syncPath = toSyncPath(route)
  // a route load INTO the booted shell takes the route's content (see `contents`); the shell's own
  // bootstrap (and a fresh load of a mount without an App) keeps the exported `json`
  const inc = localizeBundled(applyQueryParams(syncPath,
    getBundledIncrement(syncPath, !!options.content) || matchBundledTemplate(syncPath), queryOf(route)))
  if (!inc) return undefined
  return {
    ...inc,
    fragments: (inc.fragments || []).map((f) =>
      f.targetComponentId ? f : { ...f, targetComponentId: initiator || '' }),
  }
}

// ── translations (the manifest's `translations`, locale → key → text) ─────────────────────────
// Pre-rendered entries keep their `${i18n.key}` (the exporter renders RAW): with no server, the
// browser resolves them for the visitor's locale — exact → language → 'en' → first; a missing key
// shows as the key. Same rules as the server's TranslationRegistry and libs/mateu's bundleStore.
let bundleTranslations = {}
let bundleLocaleOverride

/** Chooses the bundle locale over the app's (AppDto.locale) and the browser's; undefined = those. */
export function setBundleLocale(locale) { bundleLocaleOverride = locale || undefined }

const bundleNormLocale = (l) => String(l || '').trim().replace(/_/g, '-').toLowerCase()

/** The catalogue locale for the preferred ones (most preferred first), or undefined when empty. */
export function pickBundleLocale(catalogue, preferred) {
  const keys = Object.keys(catalogue || {})
  if (!keys.length) return undefined
  const find = (l) => keys.find((k) => bundleNormLocale(k) === l)
  for (const p of preferred || []) {
    const n = bundleNormLocale(p)
    if (!n) continue
    const hit = find(n) || find(n.split('-')[0])
    if (hit) return hit
  }
  return find('en') || keys[0]
}

const BUNDLE_I18N = /\$\{\s*i18n\.([A-Za-z0-9_][A-Za-z0-9_.-]*)\s*\}/g

function bundleAppLocale() {
  const inc = increments ? increments.get('_no_route') : undefined
  const md = inc && inc.fragments && inc.fragments[0] && inc.fragments[0].component
    && inc.fragments[0].component.metadata
  return md && md.type === 'App' && md.locale ? md.locale : undefined
}

function bundleBrowserLocales() {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined
  return nav ? [...(nav.languages || []), nav.language].filter(Boolean) : []
}

/** `inc` with every `${i18n.…}` resolved (a copy), or `inc` itself when there is nothing to do. */
export function localizeBundled(inc) {
  if (!inc || !Object.keys(bundleTranslations).length) return inc
  const json = JSON.stringify(inc)
  if (!json.includes('i18n.')) return inc
  const locale = pickBundleLocale(bundleTranslations,
    [bundleLocaleOverride, bundleAppLocale(), ...bundleBrowserLocales()])
  const fallback = pickBundleLocale(bundleTranslations, [])
  const messages = (locale && bundleTranslations[locale]) || {}
  const fallbackMessages = (fallback && bundleTranslations[fallback]) || {}
  const walk = (v) => {
    if (typeof v === 'string') {
      return v.replace(BUNDLE_I18N, (all, key) => messages[key] ?? fallbackMessages[key] ?? key)
    }
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      const out = {}
      for (const k of Object.keys(v)) out[k] = walk(v[k])
      return out
    }
    return v
  }
  return walk(inc)
}

/** Test hook: seed/clear the in-memory bundle directly. */
export function __setBundleForTests(m, t, r, tr, c) {
  bundleTranslations = tr || {}
  bundleLocaleOverride = undefined
  increments = m
  contents = c || new Map()
  templates = t || []
  routeEntries = r || []
  pending = undefined
}
