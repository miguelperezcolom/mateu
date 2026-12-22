// Part of the Redwood bridge: the browser history of a list inside a tab (1:1 with libs/mateu
// inTabHistory.ts). The list moves inside its tab and the address stays the same; opening a record
// writes one history entry with that address, so the browser's Back leaves the record for the tab's
// list (the page is loaded again) instead of leaving the page. Back to list with the page's own
// button takes the entry away again. Only what the tab shows is watched: its list, or anything else.
import { findByType } from './core/listing.mjs'

/** The mark of the entry written when a tab left its list: the tab it belongs to. */
export const TAB_ENTRY = '__mateuTab'

const tabHistoryOpen = new Set()
const tabHistoryArmed = new Set()
let tabHistorySwallow = 0
let tabHistoryLeft = []

const tabHistoryStateOf = (win) => {
  const s = win && win.history ? win.history.state : null
  return s && typeof s === 'object' ? { ...s } : {}
}

/** What the tab `key` shows now: its list, or something else. Writes or takes away its entry. */
export function noteTabShows(key, showsList, win = globalThis.window) {
  if (!key || !win || !win.history) return
  if (showsList) tabHistoryArmed.add(key)
  else if (!tabHistoryArmed.has(key)) return
  if (!showsList && !tabHistoryOpen.has(key)) {
    tabHistoryOpen.add(key)
    const state = tabHistoryStateOf(win)
    delete state.__mateuListing
    delete state.__mateuIdx
    win.history.pushState({ ...state, [TAB_ENTRY]: key }, '', win.location.href)
    return
  }
  if (showsList && tabHistoryOpen.has(key)) {
    tabHistoryOpen.delete(key)
    if (tabHistoryStateOf(win)[TAB_ENTRY] === key) {
      tabHistorySwallow++
      win.history.back()
    }
  }
}

/** A popstate: 'ours' (our own history.back(): nothing to load), 'left' (the user left a tab's
 *  entry: the page is loaded again, its list with it) or 'none'. */
export function noteTabPop(state) {
  if (tabHistorySwallow > 0) {
    tabHistorySwallow--
    return 'ours'
  }
  const key = state && typeof state === 'object' ? state[TAB_ENTRY] : undefined
  tabHistoryLeft = [...tabHistoryOpen].filter((k) => k !== key)
  for (const k of tabHistoryLeft) tabHistoryOpen.delete(k)
  return tabHistoryLeft.length ? 'left' : 'none'
}

/** The registry without the tabs the user just left by Back: the page loaded again draws them
 *  afresh, at their list (their island is registered again from the page's answer). */
export function withoutLeftTabs(reg) {
  if (!reg || !reg.contexts || !tabHistoryLeft.length) return reg
  const contexts = { ...reg.contexts }
  for (const k of tabHistoryLeft) { delete contexts[k]; tabHistoryArmed.delete(k) }
  tabHistoryLeft = []
  return { ...reg, contexts }
}

/** The tab is no longer drawn (the page loaded again): its next list is where it starts. */
export function forgetTab(key) {
  tabHistoryArmed.delete(key)
}

/** For tests. */
export function resetInTabHistoryForTests() {
  tabHistoryOpen.clear()
  tabHistoryArmed.clear()
  tabHistorySwallow = 0
  tabHistoryLeft = []
}

/** Whether a surface is a list in a tab: an island the server marks as an embedded crud. */
export function isTabList(ctx) {
  const route = String((ctx && ctx.outbound && ctx.outbound.route) || '')
  return /[?&]_embeddedMediator=1(&|$)/.test(route) || !!(ctx && ctx.state && ctx.state._embeddedMediator === true)
}

/** After a surface's answer: what its tab shows now (its crud's list, or a record / a form). */
export function noteSurfaceMove(reg, surfaceId, win = globalThis.window) {
  const ctx = reg && reg.contexts ? reg.contexts[surfaceId] : null
  if (!ctx || !ctx.tree || !isTabList(ctx)) return
  noteTabShows(surfaceId, !!findByType(ctx.tree, 'Crud'), win)
}
