// The mount path of the packaged app (the jar io.mateu:mateu-redwood served by a Mateu backend).
//
// The controller the annotation processor generates for an @UI serves _index.html at the UI's
// path and injects a hidden <mateu-ui baseUrl="/console" pathPrefix="/console">. That element is
// two things at once:
//   - the SIGNAL that the app is served by a Mateu backend → URLs are PATHS (/console/orders),
//     not hashes (#/orders, the static serving of vb-serve / VB hosted at Oracle, where the
//     server cannot rewrite arbitrary paths to the index);
//   - the MOUNT: the API of that UI lives at <mount>/mateu/v3/... (the root /mateu/v3 is ANOTHER
//     UI's, or nothing at all when no @UI sits at "").
// Routes are RELATIVE to the mount, as on the web renderer (mateu-ui strips its pathPrefix): an
// App @UI("/app") lists its menu as '/section1', and the browser shows /app/section1. The mount
// itself is the HOME of the UI (the menu's home for an App; the page or crud itself otherwise).
// One wrinkle: a crud's inner routes come back from the server already carrying the crud's own
// path ('/products/new' for @UI("/products")), so a route that already starts with the mount is
// not prefixed twice.
// Before this module the packaged app called /mateu/v3 on the ROOT whatever the mount: it booted
// the root app's shell at /products, and with no @UI at "" it did not boot at all.
//
// The pure functions are what the tests pin; initMount/mateuBase/urlOfRoute/currentRouteOf keep
// the mount read once at boot (loadMateuShell) for the chains.

/** '' (root) or '/segment(s)' without a trailing slash. */
import { isEmbedded } from './embedded.mjs'
import { isExternalRoute } from './core/content.mjs'
import { safeHref } from './core/display.mjs'
import { HOST_ID } from './core/tree.mjs'
import { navigationRouteOfEvent, pendingReturnOf } from './collectionMemory.mjs'
import { stepSideways } from './collectionReturn.mjs'
// trailing '/'s off, in linear time (a /\/+$/ regex backtracks on a long run of slashes)
const trimSlashesAtEnd = (s) => {
  let end = s.length
  while (end > 0 && s.codePointAt(end - 1) === 47) end--
  return s.slice(0, end)
}

export function normalizeMount(value) {
  let v = String(value == null ? '' : value).trim()
  if (!v || v === '/') return ''
  if (v.charAt(0) !== '/') v = '/' + v
  return v.replace(/\/+$/, '')
}

/**
 * The base for /mateu/v3/... calls: the mount the <mateu-ui> carries when there is one (its
 * attributes as a plain object, or null when the page has no such element), else the development
 * default (the app-flow constant mateuBaseUrl — an absolute backend URL under vb-serve; '' in the
 * jar). A static page's <meta name="mateu-backend"> comes before that default (mateuBase).
 */
export function baseUrlOf(attrs, devDefault) {
  if (!attrs) return devDefault
  return normalizeMount(attrs.baseUrl != null ? attrs.baseUrl : attrs.baseurl)
}

/** The Mateu route of a browser path under the mount: '/console/orders' → '/orders', the mount
 *  itself ('/console', '/console/', '/' at the root) → '' (the home). A path outside the mount is
 *  returned as is. */
export function routeOfPath(pathname, mount) {
  const m = normalizeMount(mount)
  let p = pathname || '/'
  if (m) {
    if (p === m || p === m + '/') return ''
    if (p.startsWith(m + '/')) p = p.slice(m.length)
  }
  return p === '/' ? '' : p
}

/** The browser path of a Mateu route under the mount: '/orders' → '/console/orders', the home
 *  ('' or '/') → '/console' ('/' at the root). A route may carry its ?query; one that already
 *  starts with the mount (a crud's inner route) is not prefixed again. */
export function pathOfRoute(route, mount, base = publicBasePath) {
  const m = normalizeMount(mount)
  let r = route == null ? '' : String(route)
  if (r.charAt(0) === '?') r = '/' + r
  if (r === '' || r === '/') return m || '/'
  if (r.startsWith('/?')) return (m || '') + r.slice(m ? 1 : 0)
  if (r.charAt(0) !== '/') r = '/' + r
  r = spelledWithTheBase(r, m, base)
  const path = r.split('?')[0]
  if (m && (path === m || path.startsWith(m + '/'))) return r
  return m + r
}

/**
 * Under a PUBLIC base (`/crm`: a servlet context path, a prefix-stripping proxy — the server's
 * io.mateu.core.infra.PublicBase) the page's mount carries it (`/crm/products`), but the server
 * spells its routes with the mount only (a crud's '/products/new', an App's homeRoute
 * '/console/home'): that spelling IS the mount, so it gets the base in front. Anything else is
 * returned as is.
 */
export function spelledWithTheBase(route, mount, base = publicBasePath) {
  const b = normalizeMount(base)
  const m = normalizeMount(mount)
  const r = String(route == null ? '' : route)
  if (!b || !m.startsWith(b + '/') || r.charAt(0) !== '/') return r
  const bare = m.slice(b.length)
  const path = r.split(/[?#]/)[0]
  return path === bare || path.startsWith(bare + '/') ? b + r : r
}

// ── the backend a static page names ─────────────────────────────────────────────────────────────
// The jar's DEPLOYABLE page (static/index.html, written by scripts/static-site-page.mjs at the repo
// root) is uploaded to a CDN or a static host, with no backend to write a <mateu-ui> into it: it runs
// in hash mode and names the backend in ONE place, <meta name="mateu-backend" content="…">. Empty or
// absent = the page's own origin (the host proxies /mateu/* to the backend — the recommended setup).
// The same tag and the same rule as libs/mateu pageBackend.ts (Vaadin).

/** The page's backend rule over the raw value: '' or an http(s) URL / a root-relative path, without
 *  trailing slashes; anything else is ignored (it would become the base of every call). */
export function normalizePageBackend(raw) {
  let v = trimSlashesAtEnd(String(raw == null ? '' : raw).trim())
  if (!v) return ''
  if (/^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i.test(v)) return v
  if (v.charAt(0) === '/' && v.charAt(1) !== '/' && v.charAt(1) !== '\\' && !/[\s?#]/.test(v)) return v
  if (typeof console !== 'undefined') console.warn('mateu: ignoring <meta name="mateu-backend" content="' + raw + '">: expected an http(s) URL or a path')
  return ''
}

/** The backend the page's <meta name="mateu-backend"> names ('' = same origin / no tag). */
export function pageBackendOf(doc) {
  const el = doc && typeof doc.querySelector === 'function' ? doc.querySelector('meta[name="mateu-backend"]') : null
  return normalizePageBackend(el ? el.getAttribute('content') : null)
}

/** Where a backend serves its STATIC things (images, logos, modules): its origin root for an
 *  absolute URL, the page's own root ('') for a path. */
export function assetRootOf(backend) {
  const m = /^(https?:\/\/[^/?#]+)/i.exec(String(backend || ''))
  return m ? m[1] : ''
}

// ── the mount read at boot ─────────────────────────────────────────────────────────────────────
let mountPath = null
// the public base ('' or '/crm') the page's <mateu-ui publicBase> names
let publicBasePath = ''
// hash mode: the backend the page names (null = no tag: the app constant decides, as under vb-serve)
let pageBackend = null

/** Reads the <mateu-ui> of the page once: the mount ('' at the root) or null (hash mode). */
export function initMount(doc) {
  const el = doc && typeof doc.querySelector === 'function' ? doc.querySelector('mateu-ui') : null
  mountPath = el ? baseUrlOf({ baseUrl: el.getAttribute('baseUrl') }, '') : null
  publicBasePath = el ? normalizeMount(el.getAttribute('publicBase') || el.getAttribute('publicbase')) : ''
  const meta = !el && doc && typeof doc.querySelector === 'function' ? doc.querySelector('meta[name="mateu-backend"]') : null
  pageBackend = meta ? pageBackendOf(doc) : null
  return mountPath
}

/** The static bundle's manifest URL, when the page's <mateu-ui> names one (`bundleUrl`, stamped
 *  by the mateu-bundle goal's index.html — the same attribute the web renderers read). '' = none. */
export function bundleUrlOf(doc) {
  const el = doc && typeof doc.querySelector === 'function' ? doc.querySelector('mateu-ui') : null
  const url = el ? el.getAttribute('bundleUrl') || el.getAttribute('bundleurl') : null
  return url || ''
}

/** Test hook / explicit setting: null = hash mode. */
export function setMount(value, base = '', backend = null) {
  mountPath = value == null ? null : normalizeMount(value)
  publicBasePath = normalizeMount(base)
  pageBackend = backend == null ? null : normalizePageBackend(backend)
}

/** The public base ('' at the root of a host, '/crm' under a context path / a proxy prefix). */
export function currentPublicBase() { return publicBasePath }

/** A ROOT-RELATIVE base the server names (a sibling / remote mount, '/orders') under the public
 *  base ('/crm/orders'); absolute, protocol-relative, relative, empty or already-under: as is. */
export function underPublicBase(url, base = publicBasePath) {
  const b = normalizeMount(base)
  const u = url == null ? url : String(url)
  if (!b || !u || u.charAt(0) !== '/' || u.charAt(1) === '/' || u.charAt(1) === '\\') return url
  if (u === b || u.startsWith(b + '/') || u.startsWith(b + '?')) return u
  return b + u
}

/** Path mode (served by a Mateu backend) vs hash mode (static serving). */
export function isPathMode() { return mountPath != null }

export function currentMount() { return mountPath || '' }

/** The base for API calls: the mount in path mode, the development constant otherwise. */
export function mateuBase(devDefault) {
  if (mountPath != null) return mountPath
  return pageBackend != null ? pageBackend : devDefault
}

/** The base for STATIC things the backend serves at its root (images, logos, web-component
 *  modules, the agent's sseUrl): the origin root in path mode — they are not under the mount, just
 *  as on the Vaadin renderer —, the development constant (the backend origin) otherwise. */
export function mateuAssetBase(devDefault) {
  if (mountPath != null) return publicBasePath
  return pageBackend != null ? assetRootOf(pageBackend) : devDefault
}

/** What goes in history.pushState for a route: its path under the mount, or '#route'. */
export function urlOfRoute(route) {
  return mountPath != null ? pathOfRoute(route, mountPath) : '#' + (route || '')
}

// query keys the host's login flow adds and no screen reads (Spring Security's ?continue after a
// form login): never a route parameter — same list as libs/mateu routeQuery.ts
const LOGIN_FLOW_QUERY_KEYS = ['continue']

/** The browser query as the route's: the login flow's artefacts dropped, the rest as written. */
export function routeQueryOf(search) {
  const raw = String(search || '').replace(/^\?/, '')
  if (!raw) return ''
  const kept = raw.split('&').filter((pair) => {
    if (!pair) return false
    let key = pair.split('=')[0]
    try { key = decodeURIComponent(key.replace(/\+/g, ' ')) } catch (e) { /* kept as written */ }
    return !LOGIN_FLOW_QUERY_KEYS.includes(key)
  })
  return kept.length ? '?' + kept.join('&') : ''
}

/** The route (with its ?query) the browser URL names. */
export function currentRouteOf(location) {
  if (!location) return ''
  if (mountPath == null) return (location.hash || '').replace(/^#/, '')
  return routeOfPath(location.pathname, mountPath) + routeQueryOf(location.search)
}

/** The mount's own screen is '/' in a menu and '' in the browser's URL: one spelling, to compare. */
export function sameScreenRoute(a, b) {
  const one = (r) => String(r || '').replace(/^\/(?=\?|$)/, '')
  return one(a) === one(b)
}

/**
 * A listing's search, filters, page or sort changed: `full` (its route + ?query) is what is on screen
 * now, and the URL says it as an entry of its own, so Back returns to the previous one. Only when the
 * URL is this listing's (a context prefix, a master with tabs: better untouched than wrong).
 */
export function pushListingUrl(full, win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false
  win.__mateuLoadedFull = full
  if (isPathMode()) {
    if (!sameScreenRoute(currentRoutePathOf(win.location), full.split('?')[0]) || sameScreenRoute(currentRouteOf(win.location), full)) return false
  } else if (win.location.hash === '#' + full) return false
  win.history.pushState(win.history.state, '', urlOfRoute(full))
  return true
}

/**
 * Whether the URL an action's answer asks for (PushStateToHistory) is the screen already there with
 * another selection in its query — a collection's item, an overview's record: `/approvals?item=2` on
 * `/approvals`. It is an entry of its own: Back returns to the item before. (A push that names another
 * route goes with that route's load.)
 */
export function isSelectionPush(urlPush, route) {
  const [path, query] = String(urlPush == null ? '' : urlPush).split('?')
  return !!query && sameScreenRoute(path, String(route || '').split('?')[0])
}

/** A route the server names in full (an App's homeRoute '/console/home') as a route under the mount
 *  ('/home'); unchanged in hash mode or when it is not under the mount. */
export function routeUnderMount(route) {
  if (mountPath == null || !route) return route || ''
  const [path, query] = String(route).split(/(?=\?)/)
  const r = routeOfPath(spelledWithTheBase(path, mountPath), mountPath)
  return (r || (query ? '/' : '')) + (query || '')
}

/** Every route a menu names (its entries and their children, at any depth). */
export function menuRoutesOf(menu) {
  const out = []
  const walk = (n) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) { n.forEach(walk); return }
    if (typeof n.route === 'string' && n.route) out.push(n.route)
    if (typeof n.routePrefix === 'string' && n.routePrefix) out.push(n.routePrefix)
    for (const k of ['children', 'submenus', 'menu', 'items']) if (n[k]) walk(n[k])
  }
  walk(menu)
  return out
}

/**
 * Where a server NavigateTo (an action answering `URI.create("/dashboard-demo")`) really goes when it
 * leaves THIS mount: the origin path to load, or null when it stays in the app. The web renderer
 * treats a NavigateTo as a browser path (safeNavigate → a full load of that URL), so from the
 * `/welcome-demo` mount `/dashboard-demo` is the OTHER mount — here it was taken as a route under
 * this one and the browser went to /welcome-demo/dashboard-demo. In the app: the root mount (every
 * path is its route), hash mode, a relative route, a path under the mount (a crud's '/products/new')
 * and a route the app's own menu names (an App @UI("/app") lists its sections as '/section1').
 */
export function pathLeavingMountOf(route, menuRoutes = []) {
  if (!mountPath) return null
  const r = String(route == null ? '' : route)
  // `/\host` is `//host` to a browser: another site, never a path to load here
  if (r.charAt(0) !== '/' || r.charAt(1) === '/' || r.charAt(1) === '\\') return null
  const path = spelledWithTheBase(r, mountPath).split(/[?#]/)[0]
  if (path === mountPath || path.startsWith(mountPath + '/')) return null
  const own = (m) => { const p = String(m).split('?')[0].replace(/\/+$/, '') || '/'; return path === p || (p !== '/' && path.startsWith(p + '/')) }
  if ((menuRoutes || []).some(own)) return null
  // another mount of the same app: under the public base too (the server names it without it)
  return publicBasePath && !(r === publicBasePath || r.startsWith(publicBasePath + '/')) ? publicBasePath + r : r
}

const mountPathOfBase = (base) => {
  if (typeof base !== 'string' || base === '') return ''
  if (/^https?:\/\//i.test(base)) {
    try { return trimSlashesAtEnd(new URL(base).pathname) } catch { return null }
  }
  if (!base.startsWith('/') || base.startsWith('//') || base.startsWith('/\\')) return null
  return trimSlashesAtEnd(base)
}

/**
 * The browser path of a route clicked inside a SURFACE embedded from ANOTHER mount of this app (a
 * MicroFrontend of `/yaml-mount` on a page of `/`): a route is relative to its own mount, so it
 * names `/yaml-mount/second` — the host navigated to its own `/second`, «Page not found»
 * (Explorer F4). Null when the surface is the page's own mount, a remote of another origin, not a
 * surface, or the route is a whole URL. The caller loads it in the browser (another app's page).
 */
export function surfaceMountPathOf(reg, surfaceId, route) {
  const contexts = (reg && reg.contexts) || {}
  const ctx = surfaceId ? contexts[surfaceId] : null
  if (!ctx || typeof route !== 'string' || !route.trim() || isExternalRoute(route)) return null
  const raw = ctx.outbound && ctx.outbound.baseUrl
  if (typeof raw !== 'string' || /^https?:\/\//i.test(raw) && typeof location !== 'undefined'
    && (() => { try { return new URL(raw).origin !== location.origin } catch { return true } })()) return null
  const base = mountPathOfBase(raw)
  const hostCtx = contexts[HOST_ID]
  const own = mountPathOfBase(hostCtx && hostCtx.outbound ? hostCtx.outbound.baseUrl : '')
  if (!base || base === own) return null
  return underPublicBase(base + '/' + route.trim().replace(/^\/+/, ''))
}

/** pathLeavingMountOf for a reducer's `navigate` effect, against the registry's shell menu. */
export function navigationLeavingMountOf(navigate, reg) {
  if (!navigate || navigate.url || !navigate.route) return null
  return pathLeavingMountOf(navigate.route, menuRoutesOf(((reg && reg.shell) || {}).menu))
}

/** Loads the page of a navigate effect that leaves this mount (navigationLeavingMountOf) and says
 *  whether it did — false: the navigation stays in the app, for the caller to do. */
export function leftMountFor(navigate, reg, win = typeof window !== 'undefined' ? window : null) {
  const path = navigationLeavingMountOf(navigate, reg)
  if (!path || !win || !win.location) return false
  win.location.assign(path)
  return true
}

/** A header arrow (`peerNav`): another mount's path loads in the browser, anything else navigates
 *  inside the app like a breadcrumb. */
export function requestPeerNavigation(route, reg, doc = typeof document !== 'undefined' ? document : null) {
  // an AUTOMATIC arrow (a record opened from a collection, collectionMemory.mjs) is resolved there
  if (stepSideways(route, doc)) return
  if (leftMountFor({ route }, reg)) return
  if (doc) doc.dispatchEvent(new CustomEvent('navigation-requested', { detail: { route }, bubbles: true, composed: true }))
}

/** The route part (no query) of the browser path — what to compare a route against. */
export function currentRoutePathOf(location) {
  if (!location) return ''
  return mountPath != null ? routeOfPath(location.pathname, mountPath) : (location.hash || '').replace(/^#/, '').split('?')[0]
}

/**
 * Another screen starts at its top. The window kept the scroll of the one before: leaving a long
 * wizard from its last step (its buttons are at the bottom), the reservation's page opened scrolled
 * down, its top under the pinned header. Not on back/forward or a deep link (fromUrl: the browser
 * restores its own position), nor going back to a collection a row was opened from (it gets its
 * remembered scroll — collectionReturn.mjs), nor a live reload (the same screen, where it was), nor embedded in a
 * host page (the scroll is the host's). True when it scrolled.
 */
export function scrollToTopOnNavigate({ fromUrl, liveState, event } = {}, win = typeof window !== 'undefined' ? window : null) {
  if (fromUrl || liveState || isEmbedded() || !win || typeof win.scrollTo !== 'function') return false
  // back to a collection a row was opened from: it gets its own scroll back (collectionReturn.mjs)
  if (returnsToRememberedCollection(event)) return false
  win.scrollTo(0, 0)
  return true
}

/** Whether a navigation (its event) goes back to a collection remembered with a return pending. */
export function returnsToRememberedCollection(event) {
  const route = navigationRouteOfEvent(event)
  return !!route && !!pendingReturnOf(route)
}

/**
 * Where the reader is, kept across an action that re-renders the SAME screen in place (an editor's
 * @Button answering its edit form: same component id and type, so the form is projected again). The
 * re-projection re-stamps the form's for-each: for a moment the page is shorter than the window, the
 * browser clamps the scroll to 0 and the reader — who pressed a button at the bottom of a long form
 * — lands back at its top. Taken BEFORE the action leaves: the window's scroll (and that of every
 * scrolled container holding the focus — a drawer's body), and what had the focus (by its
 * data-action-id / data-field-id: the element itself is replaced). `restore()` puts them back
 * once the new form is painted: VB binds asynchronously, so it retries over `settle` ms, and gives
 * up as soon as the reader scrolls, types or clicks — never fighting the user. A navigation is not
 * this: its screen starts at the top (scrollToTopOnNavigate), and the chain does not restore then
 * (keepsViewport).
 */
export function keepViewport(doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null) {
  const none = { restore: () => false, scrollers: [] }
  if (!doc || !win) return none
  const root = doc.scrollingElement || doc.documentElement
  const scrollers = []
  if (root) scrollers.push({ el: root, top: root.scrollTop, left: root.scrollLeft })
  const active = doc.activeElement
  for (let el = active && active.parentElement; el && el !== root && el !== doc.body; el = el.parentElement) {
    if (el.scrollTop > 0 || el.scrollLeft > 0) scrollers.push({ el, top: el.scrollTop, left: el.scrollLeft })
  }
  const focusSelector = focusSelectorOf(active)
  const restore = ({ settle = 1200, every = 80 } = {}) => {
    let stopped = false
    const stop = () => { stopped = true }
    const events = ['wheel', 'touchstart', 'keydown', 'mousedown']
    events.forEach((e) => doc.addEventListener(e, stop, { capture: true, passive: true, once: true }))
    const apply = () => {
      if (stopped) return
      for (const s of scrollers) {
        if (!s.el.isConnected) continue
        if (s.el.scrollTop !== s.top) s.el.scrollTop = s.top
        if (s.el.scrollLeft !== s.left) s.el.scrollLeft = s.left
      }
      // the focus, only if the action took it away (the pressed button was replaced): never steal it
      if (focusSelector && (!doc.activeElement || doc.activeElement === doc.body || !doc.activeElement.isConnected)) {
        const target = doc.querySelector(focusSelector)
        const focusable = target && (target.querySelector('button, input, textarea, [tabindex]') || target)
        if (focusable && typeof focusable.focus === 'function') {
          try { focusable.focus({ preventScroll: true }) } catch (e) { /* not focusable */ }
        }
      }
    }
    apply()
    const started = Date.now()
    const tick = () => {
      if (stopped) return
      apply()
      if (Date.now() - started < settle) win.setTimeout(tick, every)
      else events.forEach((e) => doc.removeEventListener(e, stop, { capture: true }))
    }
    win.setTimeout(tick, every)
    return true
  }
  return { restore, scrollers, focusSelector }
}

/** A selector that finds the focused control again once it is re-stamped: its data-action-id (a
 *  button) or data-field-id (a field), from the element itself or its nearest owner. '' if none. */
export function focusSelectorOf(active) {
  const owner = active && typeof active.closest === 'function' ? active.closest('[data-action-id], [data-field-id]') : null
  if (!owner) return ''
  const attr = owner.hasAttribute('data-action-id') ? 'data-action-id' : 'data-field-id'
  const value = owner.getAttribute(attr)
  if (!value) return ''
  return '[' + attr + '="' + String(value).replace(/["\\]/g, '\\$&') + '"]'
}

/** Does an action's answer keep the reader where they were? Not when it moved to another screen:
 *  a navigation, a route flip (a row click to its detail), a host replaced by another component —
 *  those start at the top. An in-place re-render, a state change or an overlay does. */
export function keepsViewport({ navigate, flipRoute, reRendered } = {}) {
  return !(navigate && (navigate.route || navigate.url)) && !flipRoute && !reRendered
}

/** How long the old screen stays on show once another starts loading (app.css mateu-stale-hide). */
export const STALE_SCREEN_HIDE_MS = 500

/**
 * scrollToTopOnNavigate, but not while the old screen is still on show: scrolled at once, the page
 * the user clicked in jumped to its top and only then did the new one arrive. It scrolls when the
 * old screen is hidden (after STALE_SCREEN_HIDE_MS) or when the new one is in place — the function
 * returned, called once the navigation lands — whichever comes first, and only once.
 */
export function scrollToTopWhenReplaced(params = {}, win = typeof window !== 'undefined' ? window : null,
    delay = STALE_SCREEN_HIDE_MS) {
  let done = false
  const scroll = () => {
    if (done) return false
    done = true
    return scrollToTopOnNavigate(params, win)
  }
  const timer = win && typeof win.setTimeout === 'function' ? win.setTimeout(scroll, delay) : null
  return () => {
    if (timer != null && typeof win.clearTimeout === 'function') win.clearTimeout(timer)
    return scroll()
  }
}


/**
 * A navigation to a route that is a whole URL (a rowRoute `${row.url}`, a RouteLink to
 * `https://…`) leaves the app: it opens in a new tab (noopener), never as a route of the mount. A
 * refused scheme (javascript:, data:…) goes nowhere. True when the route was external (handled).
 */
export function openExternalRoute(route, win = typeof window !== 'undefined' ? window : null) {
  if (!isExternalRoute(route)) return false
  const href = safeHref(route)
  if (href && /^(https?:|mailto:|tel:|\/\/)/i.test(href) && win && typeof win.open === 'function') {
    win.open(href, '_blank', 'noopener,noreferrer')
  } else {
    try { console.warn('mateu: refused to open a route that is not http(s):', route) } catch (e) { /* no console */ }
  }
  return true
}

/**
 * A load that only sends somewhere else (`reg.redirect`, transport.mjs): the address says where it
 * sends in its place — no step left in the history — and what to navigate to is returned, or null.
 */
export function redirectNavigationOf(reg, detail, win = typeof window !== 'undefined' ? window : null) {
  const hops = (detail && detail.redirectHops) || 0
  if (!reg || !reg.redirect || hops >= 5) return null
  if (win && !isEmbedded()) win.history.replaceState(win.history.state, '', win.__mateuUrlPathMode ? urlOfRoute(reg.redirect) : '#' + reg.redirect)
  return { route: reg.redirect, redirectHops: hops + 1 }
}
