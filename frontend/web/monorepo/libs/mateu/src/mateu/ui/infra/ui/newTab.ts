/**
 * "Open in a new tab / window" for every navigation of the app.
 *
 * <p>A back-office user works with several screens at once: a listing in one tab, three records in
 * three more. The browser already knows how — Ctrl/⌘-click, Shift-click, a middle click and the
 * context menu's "Open link in new tab" — but only on a real `<a href>`. So every navigation Mateu
 * draws (menu entries, a listing's row link, breadcrumbs, links to records) is an anchor whose href
 * is the URL the navigation would put in the address bar, and:
 *
 *  - a PLAIN left click stays in the app: `preventDefault()` and the shell's own navigation (no
 *    reload, the dirty guard, the drawer closing…) — {@link followAppLink};
 *  - any other click is the browser's: the modified click, the middle click (`auxclick`, which never
 *    reaches a `click` handler), the context menu. Nothing to do.
 *
 * <p>An ACTION is not a link: where it goes is only known once the server answers. When that answer
 * is a `NavigateTo` and the click that ran the action asked for another tab (Ctrl/⌘ or a middle
 * click — {@link wantsNewTab}), the destination opens in a new tab instead of replacing the screen.
 * The intent travels with the request ({@link newTabIntentOfInput} when it is sent,
 * {@link withNewTabIntent} around applying its answer); nothing else about the action changes.
 *
 * <p>Dependency-free and alias-free on purpose: the React renderers (Primer, UI5, SLDS) import it as
 * it is. The rule is pinned by conformance/client/new-tab-gestures.json (Redwood `poc/newTab.mjs`
 * says the same).
 */

/** The part of a mouse event the rule reads (also a React synthetic event or a plain object). */
export interface ClickLike {
    button?: number
    ctrlKey?: boolean
    metaKey?: boolean
    shiftKey?: boolean
    altKey?: boolean
    defaultPrevented?: boolean
}

/** The button a middle click reports (`auxclick`, `mousedown`, `mouseup`). */
export const MIDDLE_BUTTON = 1

/**
 * A plain primary click, nobody has handled yet: the app navigates itself. Everything else on an
 * anchor (Ctrl/⌘, Shift, Alt — the browser's "download" —, a middle click) belongs to the browser.
 */
export function isPlainClick(e: ClickLike | null | undefined): boolean {
    if (!e) return true
    if (e.defaultPrevented) return false
    if ((e.button ?? 0) !== 0) return false
    return !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
}

/**
 * Whether a click that runs an ACTION asks for its destination in a new tab: Ctrl (⌘ on a Mac)
 * with the primary button, or the middle button. Shift alone (the browser's new WINDOW) and Alt are
 * not: an action button has no "window" to offer, and Alt-click is a download.
 */
export function wantsNewTab(e: ClickLike | null | undefined): boolean {
    if (!e) return false
    const button = e.button ?? 0
    if (button === MIDDLE_BUTTON) return true
    return button === 0 && !!(e.ctrlKey || e.metaKey)
}

/**
 * The click handler of an app link: a plain click is turned into the app's own navigation
 * (`navigate`, after `preventDefault()`); any other click is left to the browser, which follows the
 * href in a new tab / window. Returns whether the app took the click.
 */
export function followAppLink(e: (ClickLike & { preventDefault?: () => void }) | null | undefined,
                              navigate: () => void): boolean {
    if (!isPlainClick(e)) return false
    e?.preventDefault?.()
    navigate()
    return true
}

interface OpenerWindow {
    open?: (url?: string, target?: string, features?: string) => unknown
}

/**
 * Opens `href` in a new tab, without handing it this page (`noopener`). The href is the app's own
 * (a same-origin route) or a URL the caller has already checked; anything that is not http(s) or
 * relative is refused. Returns false when nothing was opened.
 */
export function openInNewTab(href: string | null | undefined, win: OpenerWindow | undefined =
    (typeof window !== 'undefined' ? window as unknown as OpenerWindow : undefined)): boolean {
    if (!href || !win?.open) return false
    const value = href.trim()
    if (!value) return false
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value)
    if (scheme && !/^https?$/i.test(scheme[1])) return false
    win.open(value, '_blank', 'noopener')
    return true
}

// ── the intent of the user's last click, for actions ───────────────────────────────────────────────

/** How long after the click an action still counts as asked for by it, in ms (actionOrigin's window). */
export const NEW_TAB_WINDOW_MS = 400

interface LastClick {
    newTab: boolean
    at: number
}

let lastClick: LastClick | undefined
let scoped: boolean | undefined
let installed = false
/** true while {@link middleClickAsClick} replays a middle click as a click */
let replayingMiddleClick = false

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/**
 * Remembers whether the user's last click asked for a new tab — capture phase, so no component can
 * hide it. A middle click never produces a `click`; its `auxclick` counts (a component that runs an
 * action on a middle click does so from that same event, see {@link middleClickAsClick}).
 */
export function installNewTabTracker(doc: Pick<Document, 'addEventListener'> | undefined =
    (typeof document !== 'undefined' ? document : undefined)): void {
    if (installed || !doc) return
    installed = true
    const note = (e: Event) => { lastClick = { newTab: replayingMiddleClick || wantsNewTab(e as MouseEvent), at: now() } }
    doc.addEventListener('click', note, true)
    doc.addEventListener('auxclick', note, true)
    // a key press is not a click: an action run from the keyboard right after a Ctrl-click
    // does not inherit it
    doc.addEventListener('keydown', () => { lastClick = undefined }, true)
}

/** Whether an action requested `at` was asked for by a new-tab click (within the window). */
export function newTabIntentOfInput(at: number = now(), input: LastClick | undefined = lastClick): boolean {
    if (!input || !input.newTab) return false
    return at >= input.at && at - input.at <= NEW_TAB_WINDOW_MS
}

/** Runs `body` (applying an action's answer) with that action's new-tab intent in scope. */
export function withNewTabIntent<T>(newTab: boolean | undefined, body: () => T): T {
    const previous = scoped
    scoped = !!newTab
    try {
        return body()
    } finally {
        scoped = previous
    }
}

/**
 * Whether a navigation happening NOW should open a new tab: inside {@link withNewTabIntent}, that
 * request's intent; outside it (a client-side flow run straight from the click), the last click.
 */
export function navigationWantsNewTab(): boolean {
    if (scoped !== undefined) return scoped
    return newTabIntentOfInput()
}

/**
 * A middle click on an action control runs it like a click, with the new-tab intent: browsers send
 * a middle click on a `<button>` to `auxclick` only, so without this the gesture did nothing.
 * Usage: `@auxclick=${middleClickAsClick}` on the control.
 */
export function middleClickAsClick(e: MouseEvent): void {
    if (e.button !== MIDDLE_BUTTON || e.defaultPrevented) return
    const target = e.currentTarget as (HTMLElement & { disabled?: boolean }) | null
    if (!target || target.disabled || target.getAttribute?.('aria-disabled') === 'true') return
    e.preventDefault()
    // target.click() fires a synthetic PLAIN click: the tracker notes it as what the user did, a
    // middle click
    replayingMiddleClick = true
    try {
        lastClick = { newTab: true, at: now() }
        target.click()
    } finally {
        replayingMiddleClick = false
    }
}

/** Test hook: forget the last click, the scope and the installation. */
export function resetNewTabIntent(): void {
    lastClick = undefined
    scoped = undefined
    installed = false
    replayingMiddleClick = false
}

/** Test hook: pretend the user's last click was (or was not) a new-tab one. */
export function noteClickForTest(newTab: boolean, at: number = now()): void {
    lastClick = { newTab, at }
}
