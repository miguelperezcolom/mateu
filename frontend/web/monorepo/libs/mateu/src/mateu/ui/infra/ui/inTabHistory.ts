/**
 * A list inside a tab moves inside its tab (a record opens where the list was, Back to list brings
 * it back) and the page's address stays the same. The browser's Back is still the user's way back:
 * opening a record from the list writes one history entry with the same address, so Back leaves the
 * record for the tab's list (the page is loaded again, and its list with it) instead of leaving the
 * page. Going back to the list with the page's own button takes that entry away again, so the next
 * Back leaves the page as it should.
 *
 * <p>Only what the tab shows is watched — its list or anything else (a record, a form) — so it holds
 * for every server, whichever way it answers (the next page of the crud, or the inner route).
 */

type Win = Pick<Window, 'history' | 'location'>

/** The mark of the entry written when a tab left its list: the tab it belongs to. */
export const TAB_ENTRY = '__mateuTab'

/** The tabs showing something other than their list, with an entry of their own on top. */
const open = new Set<string>()
/** The tabs that have shown their list since they were drawn: before that, nothing is a move. */
const armed = new Set<string>()
/** The popstate our own `history.back()` fires: not the user's. */
let swallow = 0

const stateOf = (win: Win): Record<string, unknown> => {
    const s = win.history.state
    return s && typeof s === 'object' ? { ...(s as Record<string, unknown>) } : {}
}

/** What the tab `key` shows now: its list, or something else. Writes or takes away its entry. */
export const noteTabShows = (key: string, showsList: boolean, win: Win = window): void => {
    if (!key) return
    if (showsList) armed.add(key)
    else if (!armed.has(key)) return
    if (!showsList && !open.has(key)) {
        open.add(key)
        const state = stateOf(win)
        // the entry is the tab's, not the listing's (its filters, page, sort) nor a copy of its index
        delete state['__mateuListing']
        delete state['__mateuIdx']
        win.history.pushState({ ...state, [TAB_ENTRY]: key }, '', win.location.href)
        return
    }
    if (showsList && open.has(key)) {
        open.delete(key)
        if (stateOf(win)[TAB_ENTRY] === key) {
            swallow++
            win.history.back()
        }
    }
}

/** Whether a popstate is the one our own `history.back()` fired. Asked before anything else, once per popstate. */
export const isOwnTabPop = (): boolean => {
    if (swallow === 0) return false
    swallow--
    return true
}

/**
 * A popstate: `ours` when it is the one our own `history.back()` fired (nothing to load); `left`
 * when the user left a tab's entry (Back from a record): the page is drawn again, its list with it;
 * `none` for any other move.
 */
export const noteTabPop = (state: unknown): 'ours' | 'left' | 'none' => {
    if (isOwnTabPop()) return 'ours'
    const key = state && typeof state === 'object' ? (state as Record<string, unknown>)[TAB_ENTRY] : undefined
    let left = false
    for (const k of [...open]) if (k !== key) { open.delete(k); left = true }
    return left ? 'left' : 'none'
}

/** The tab is no longer drawn (the page loaded again): its next list is where it starts. */
export const forgetTab = (key: string): void => {
    armed.delete(key)
}

/** For tests. */
export const resetInTabHistoryForTests = (): void => {
    open.clear()
    armed.clear()
    swallow = 0
}

/** The first visible element named `tag` in `root`'s tree, shadow roots included. */
const hasVisible = (root: Element | ShadowRoot, tag: string, depth = 0): boolean => {
    if (depth > 40) return false
    for (const el of Array.from(root.querySelectorAll('*'))) {
        if (el.tagName === tag && (typeof (el as HTMLElement).checkVisibility !== 'function' || (el as HTMLElement).checkVisibility())) return true
        if (el.shadowRoot && hasVisible(el.shadowRoot, tag, depth + 1)) return true
    }
    return false
}

/** Whether the island (a list in a tab: its mediator app) shows its list now. */
export const islandShowsList = (island: Element): boolean =>
    hasVisible(island.shadowRoot ?? island, 'MATEU-TABLE-CRUD') || (!!island.shadowRoot && hasVisible(island, 'MATEU-TABLE-CRUD'))
