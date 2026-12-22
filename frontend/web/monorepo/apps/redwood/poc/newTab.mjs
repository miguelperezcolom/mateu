// "Open in a new tab / window" for every navigation of the app — the twin of libs/mateu
// infra/ui/newTab.ts (same names, same rule; the rule is pinned by
// conformance/client/new-tab-gestures.json, replayed by test-newtab.mjs).
//
// A back-office user works with several screens at once. The browser already knows how — Ctrl/⌘-click,
// Shift-click, a middle click and the context menu's "Open link in new tab" — but only on a real
// <a href>. So every navigation Redwood draws (the side navigator and the sections list, the
// subheader's and the header bar's entries, a listing's row link, breadcrumbs, links to records) is an
// anchor whose href is the URL the navigation would put in the address bar (appHrefOfRoute: the path
// under the mount, or `#route` in hash mode), and:
//  - a PLAIN left click stays in the app: preventDefault() and the shell's own navigation;
//  - any other click is the browser's (installNavLinkGuard keeps the oj-* components from turning it
//    into a selection).
// An ACTION is not a link: where it goes is only known once the server answers. When that answer is a
// NavigateTo and the click that ran the action asked for another tab (Ctrl/⌘ or a middle click), the
// destination opens in a new tab instead (the intent is taken when the request leaves —
// newTabIntentOfInput in transport.mjs — and kept with its answer: noteNewTabNavigation /
// takeNewTabNavigation where onMateuNavigate applies it). What a JET component draws as a button or an
// option (a group's oj-menu, the TABS bar, a card menu) follows the same last-click rule.
//
// Dependency-free but for the route → URL rule (mount.mjs) and the menu rule ids' prefix (shellNav.mjs).
// Everything here falls into the bridge's single scope (make-amd.mjs): private names carry `nt`.

import { urlOfRoute, isPathMode } from './mount.mjs'
import { MENU_RULE_PREFIX } from './core/shellNav.mjs'

/** The button a middle click reports (`auxclick`, `mousedown`, `mouseup`). */
export const MIDDLE_BUTTON = 1

/**
 * A plain primary click, nobody has handled yet: the app navigates itself. Everything else on an
 * anchor (Ctrl/⌘, Shift, Alt — the browser's "download" —, a middle click) belongs to the browser.
 */
export function isPlainClick(e) {
  if (!e) return true
  if (e.defaultPrevented) return false
  if ((e.button ?? 0) !== 0) return false
  return !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
}

/**
 * Whether a click that runs an ACTION asks for its destination in a new tab: Ctrl (⌘ on a Mac) with
 * the primary button, or the middle button. Shift alone (the browser's new WINDOW) and Alt are not.
 */
export function wantsNewTab(e) {
  if (!e) return false
  const button = e.button ?? 0
  if (button === MIDDLE_BUTTON) return true
  return button === 0 && !!(e.ctrlKey || e.metaKey)
}

/**
 * The click handler of an app link: a plain click is turned into the app's own navigation
 * (`navigate`, after preventDefault()); any other click is left to the browser. Returns whether the
 * app took the click.
 */
export function followAppLink(e, navigate) {
  if (!isPlainClick(e)) return false
  if (e && typeof e.preventDefault === 'function') e.preventDefault()
  navigate()
  return true
}

/**
 * Opens `href` in a new tab without handing it this page (`noopener`). Anything that is not http(s)
 * or relative is refused. Returns false when nothing was opened.
 */
export function openInNewTab(href, win = (typeof window !== 'undefined' ? window : undefined)) {
  if (!href || !win || typeof win.open !== 'function') return false
  const value = String(href).trim()
  if (!value) return false
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)
  if (scheme && !/^https?$/i.test(scheme[1])) return false
  win.open(value, '_blank', 'noopener')
  return true
}

// ── the intent of the user's last click, for actions ───────────────────────────────────────────────

/** How long after the click an action still counts as asked for by it, in ms (actionOrigin's window). */
export const NEW_TAB_WINDOW_MS = 400

let ntLastClick
let ntScoped
let ntInstalled = false
/** true while a middle click is replayed as a click */
let ntReplaying = false

const ntNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/**
 * Remembers whether the user's last click asked for a new tab — capture phase, so no component can
 * hide it. A middle click never produces a `click`; its `auxclick` counts.
 */
export function installNewTabTracker(doc = (typeof document !== 'undefined' ? document : undefined)) {
  if (ntInstalled || !doc) return
  ntInstalled = true
  const note = (e) => { ntLastClick = { newTab: ntReplaying || wantsNewTab(e), at: ntNow() } }
  doc.addEventListener('click', note, true)
  doc.addEventListener('auxclick', note, true)
  // a key press is not a click: an action run from the keyboard right after a Ctrl-click does not
  // inherit it
  doc.addEventListener('keydown', () => { ntLastClick = undefined }, true)
}

/** Whether an action requested `at` was asked for by a new-tab click (within the window). */
export function newTabIntentOfInput(at = ntNow(), input = ntLastClick) {
  if (!input || !input.newTab) return false
  return at >= input.at && at - input.at <= NEW_TAB_WINDOW_MS
}

/** Runs `body` (applying an action's answer) with that action's new-tab intent in scope. */
export function withNewTabIntent(newTab, body) {
  const previous = ntScoped
  ntScoped = !!newTab
  try {
    return body()
  } finally {
    ntScoped = previous
  }
}

/**
 * Whether a navigation happening NOW should open a new tab: inside withNewTabIntent, that request's
 * intent; outside it (a client-side flow, a menu option, run straight from the click), the last click.
 */
export function navigationWantsNewTab() {
  if (ntScoped !== undefined) return ntScoped
  return newTabIntentOfInput()
}

/** Replays a middle click on `target` as a click with the new-tab intent (a synthetic PLAIN click). */
function ntReplayAsClick(target) {
  ntReplaying = true
  try {
    ntLastClick = { newTab: true, at: ntNow() }
    target.click()
  } finally {
    ntReplaying = false
  }
}

/**
 * A middle click on an action control runs it like a click, with the new-tab intent: browsers send a
 * middle click on a <button> to `auxclick` only, so without this the gesture did nothing.
 */
export function middleClickAsClick(e) {
  if (!e || e.button !== MIDDLE_BUTTON || e.defaultPrevented) return
  const target = e.currentTarget
  if (!target || target.disabled || (target.getAttribute && target.getAttribute('aria-disabled') === 'true')) return
  e.preventDefault()
  ntReplayAsClick(target)
}

/** Test hook: forget the last click, the scope, the pending navigation and the installation. */
export function resetNewTabIntent() {
  ntLastClick = undefined
  ntScoped = undefined
  ntInstalled = false
  ntReplaying = false
  ntPendingNavigation = null
  ntGuardInstalled = false
}

/** Test hook: pretend the user's last click was (or was not) a new-tab one. */
export function noteClickForTest(newTab, at = ntNow()) {
  ntLastClick = { newTab, at }
}

// ── Redwood: the per-request intent of an action whose answer navigates ────────────────────────────

/** How long an answered NavigateTo keeps the new-tab intent of its request until the shell applies it. */
const NT_PENDING_MS = 60000
let ntPendingNavigation = null

const ntRouteKey = (route) => String(route == null ? '' : route).trim().replace(/^\/+/, '')

/**
 * The answer of a request that was asked for by a new-tab click: its NavigateTo (an app route; a whole
 * URL already opens in another tab) is remembered so that applying it opens a tab instead. Returns the
 * increment untouched.
 */
export function noteNewTabNavigation(increment, newTab, at = ntNow()) {
  if (!newTab || !increment) return increment
  for (const c of increment.commands || []) {
    if (c && c.type === 'NavigateTo' && typeof c.data === 'string' && !/^https?:/i.test(c.data)) {
      ntPendingNavigation = { route: ntRouteKey(c.data), at }
    }
  }
  return increment
}

/** Whether the navigation to `route` being applied now is that of a request asked for in a new tab
 *  (consumed: the next one to the same route is an ordinary one). */
export function takeNewTabNavigation(route, at = ntNow()) {
  const pending = ntPendingNavigation
  if (!pending) return false
  if (at - pending.at > NT_PENDING_MS || at < pending.at) { ntPendingNavigation = null; return false }
  if (pending.route !== ntRouteKey(route)) return false
  ntPendingNavigation = null
  return true
}

/**
 * Whether onMateuNavigate should open `route` in a new tab instead of navigating: a REQUESTED
 * navigation (an action's answer, a RouteLink button, a row) when its request asked for one; a menu
 * PICK (an oj-menu option, a TABS tab, a card) when the click that picked it did.
 */
export function navigationOpensNewTab(route, requested) {
  if (!route) return false
  if (requested && takeNewTabNavigation(route)) return true
  return navigationWantsNewTab()
}

/** A menu GROUP's id (it expands, it does not navigate), at any depth of the shell's menu tree. */
function ntIsMenuGroup(nodes, route) {
  return (nodes || []).some((entry) => !!entry && ((entry.id === route && entry.hasChildren) || ntIsMenuGroup(entry.children, route)))
}

/**
 * What onMateuNavigate asks before navigating to another screen (`route`, with its query): when it was
 * asked for in a new tab (navigationOpensNewTab), that tab is opened at its URL and true is returned —
 * this screen stays. A menu option picked that way left its component (the TABS bar, a navigation
 * list) showing it selected: the selection of the screen still on show is put back. A menu GROUP only
 * expands: never a tab.
 */
export function openedInNewTab(route, requested, vars = {}, win = (typeof window !== 'undefined' ? window : undefined),
  later = (fn) => setTimeout(fn, 0)) {
  if (!route || ntIsMenuGroup(vars.mateuMenuTree, route)) return false
  if (!navigationOpensNewTab(route, requested)) return false
  if (!openInNewTab(appHrefOfRoute(route, vars.mateuHomeRoute || ''), win)) return false
  const selected = vars.mateuSelectedNavId
  if (selected != null) {
    vars.mateuSelectedNavId = ''
    later(() => { vars.mateuSelectedNavId = selected })
  }
  return true
}

// ── Redwood: the URL of a route, and of a menu entry ───────────────────────────────────────────────

/**
 * The URL a navigation to `route` puts in the address bar — the same rule as onMateuNavigate's
 * pushRouteToUrl: the path under the mount (the home is the mount itself) or `#route` in hash mode.
 */
export function appHrefOfRoute(route, home = '') {
  const r = String(route == null ? '' : route).trim()
  if (isPathMode()) {
    const path = !r || r === home || ntRouteKey(r) === ntRouteKey(home) ? '' : (r.charAt(0) === '/' ? r : '/' + r)
    return urlOfRoute(path)
  }
  return urlOfRoute(r && r.charAt(0) !== '/' ? '/' + r : r)
}

/**
 * The href of a menu entry whose id is its route: '' for what is no navigation (a rule leaf runs
 * actions; an id that is no route), a whole http(s) URL as it is, else appHrefOfRoute.
 */
export function menuHrefOf(id, home = '') {
  const r = String(id == null ? '' : id).trim()
  if (!r || r === 'null' || r.indexOf(MENU_RULE_PREFIX) === 0) return ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(r) || r.startsWith('//')) return /^https?:\/\//i.test(r) ? r : ''
  return appHrefOfRoute(r, home)
}

// ── Redwood: the DOM wiring ────────────────────────────────────────────────────────────────────────

/** The attribute an app-navigation anchor carries: its own handler (or its component) navigates. */
export const NAV_LINK_ATTR = 'data-mateu-nav'
/** The class of a listing row's link (its primary cell): the row's record, as a real anchor. */
export const ROW_LINK_CLASS = 'mateu-row-link'

const ntPathOf = (e) => (e && typeof e.composedPath === 'function' ? e.composedPath() : [])
const ntIsAnchor = (n) => !!n && typeof n.tagName === 'string' && n.tagName.toUpperCase() === 'A'
/** A navigation an anchor really offers: an href that is not this page's `#` (JET's placeholders). */
const ntRealHref = (a) => {
  const href = a && a.getAttribute ? a.getAttribute('href') : null
  return !!href && href.trim() !== '' && href.trim() !== '#' && !/^\s*javascript:/i.test(href)
}

/** The first anchor on the click's path, and whether it is an app-navigation one. */
export function navLinkOf(e) {
  for (const n of ntPathOf(e)) {
    if (ntIsAnchor(n)) return n.hasAttribute && n.hasAttribute(NAV_LINK_ATTR) && ntRealHref(n) ? n : null
  }
  return null
}

// the controls inside a listing row a click belongs to (not the row's): Ctrl-click on them is theirs
const NT_ROW_CONTROLS = 'a, button, oj-button, oj-c-button, input, select, textarea, label, oj-menu-button, oj-c-menu-button, '
  + 'oj-selector, oj-c-selector, oj-checkboxset, oj-switch, oj-input-text, oj-input-number, [role="checkbox"], [role="button"], [role="menuitem"], [data-method]'

/** The row link of the listing row a click landed on (outside the row's own controls), or null. */
export function rowLinkOf(target) {
  if (!target || typeof target.closest !== 'function') return null
  const row = target.closest('tr, [data-row-key]')
  if (!row) return null
  const control = target.closest(NT_ROW_CONTROLS)
  if (control && row.contains(control) && control !== row) return null
  const link = row.querySelector ? row.querySelector('a.' + ROW_LINK_CLASS) : null
  if (!link || !ntRealHref(link)) return null
  // a table you pick several rows on keeps Ctrl-click for its selection
  const table = row.closest ? row.closest('oj-table') : null
  if (table && table.getAttribute && /multiple/.test(String(table.getAttribute('data-selection-mode') || ''))) return null
  return link
}

// the action controls a middle click runs (with the new-tab intent), first on the click's path
const NT_ACTION_CONTROLS = '[data-action-id], [data-method], [data-route], [data-row-key], oj-option, [role="menuitem"], [role="tab"], oj-action-card'

let ntGuardInstalled = false

/**
 * The document-level wiring, once:
 *  - an app-navigation anchor (`data-mateu-nav`): a plain click is the app's — preventDefault, its own
 *    handler (the VB listener, the oj-navigation-list's selection, the row action) navigates —; any
 *    other click is the browser's: no component below hears it (the navigation list would select,
 *    the table would toggle the row, the listener would navigate here);
 *  - a listing row: Ctrl/⌘-click or a middle click outside its controls opens the row's link;
 *  - a middle click on an action control runs it like a click with the new-tab intent (a middle click
 *    on a link that leads somewhere stays the browser's).
 */
export function installNavLinkGuard(doc = (typeof document !== 'undefined' ? document : undefined), win) {
  if (ntGuardInstalled || !doc) return
  ntGuardInstalled = true
  installNewTabTracker(doc)
  const opener = () => win || (typeof window !== 'undefined' ? window : undefined)
  doc.addEventListener('click', (e) => {
    if (e.defaultPrevented) return
    const link = navLinkOf(e)
    if (link) {
      if (isPlainClick(e)) e.preventDefault()
      else stopHere(e)
      return
    }
    if (!wantsNewTab(e)) return
    const rowLink = rowLinkOf(e.target)
    if (rowLink && openInNewTab(rowLink.getAttribute('href'), opener())) {
      e.preventDefault()
      stopHere(e)
    }
  }, true)
  doc.addEventListener('auxclick', (e) => {
    if (e.button !== MIDDLE_BUTTON || e.defaultPrevented || ntReplaying) return
    const path = ntPathOf(e)
    let anchor = null
    for (const n of path) { if (ntIsAnchor(n)) { anchor = n; break } }
    // a link that leads somewhere: the browser opens it
    if (anchor && ntRealHref(anchor)) return
    const rowLink = rowLinkOf(e.target)
    if (rowLink) {
      if (openInNewTab(rowLink.getAttribute('href'), opener())) e.preventDefault()
      return
    }
    const control = e.target && typeof e.target.closest === 'function' ? e.target.closest(NT_ACTION_CONTROLS) : null
    if (!control || control.disabled || control.getAttribute('aria-disabled') === 'true' || control.hasAttribute('disabled')) return
    // the native button an oj-button draws inside (its own click handler), else the control itself
    let target = control
    for (const n of path) {
      if (n === control) break
      if (n && typeof n.tagName === 'string' && n.tagName.toUpperCase() === 'BUTTON') { target = n; break }
    }
    e.preventDefault()
    ntReplayAsClick(target)
  }, false)
}

function stopHere(e) {
  if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation()
  if (typeof e.stopPropagation === 'function') e.stopPropagation()
}
