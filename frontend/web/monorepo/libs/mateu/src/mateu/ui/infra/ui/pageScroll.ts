/**
 * Where a page is scrolled when the app moves to another one. The shell scrolls an element of its
 * own, not the window, so it kept the position of the page being left: on a phone, a hotel opened
 * from a card low on the home page appeared in the middle of its room list. A page opened by
 * navigation starts at the top; Back puts the one it returns to where it was.
 */

const left = new Map<string, number>()

const parentOf = (node: Node): Node | null =>
    (node as Element).assignedSlot ?? node.parentNode ?? (node as ShadowRoot).host ?? null

const contentViewsIn = (root: ParentNode, found: Element[] = []): Element[] => {
    root.querySelectorAll('*').forEach(el => {
        if (el.hasAttribute('data-content-view')) found.push(el)
        if (el.shadowRoot) contentViewsIn(el.shadowRoot, found)
    })
    return found
}

/** What scrolls the page: everything around the shell's content (or around the app without one). */
const scrollersOf = (host: Element): Element[] => {
    const views = contentViewsIn((host.shadowRoot ?? host) as ParentNode)
    const out = new Set<Element>()
    for (const from of views.length ? views : [host]) {
        for (let node: Node | null = from; node; node = parentOf(node)) {
            if (node instanceof Element) out.add(node)
        }
    }
    if (document.scrollingElement) out.add(document.scrollingElement)
    return [...out]
}

/** Before a navigation: remembers where `href` was left, and puts the page at its top. */
export const leavePage = (host: Element, href: string): void => {
    const scrollers = scrollersOf(host)
    left.set(href, Math.max(0, ...scrollers.map(s => s.scrollTop || 0)))
    for (const s of scrollers) if (s.scrollTop) s.scrollTop = 0
}

const USER_MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown']

/**
 * Back or forward to `href`: puts it where it was left, once it is drawn again and tall enough.
 * Gives up after a few seconds, or as soon as the user moves.
 */
export const returnToPage = (host: Element | (() => Element), href: string, current?: string): void => {
    // a renderer whose content region is rebuilt on the way hands how to find it
    const hostNow = typeof host === 'function' ? host : () => host
    if (current) left.set(current, Math.max(0, ...scrollersOf(hostNow()).map(s => s.scrollTop || 0)))
    const top = left.get(href) ?? 0
    const give = new AbortController()
    for (const type of USER_MOVES) window.addEventListener(type, () => give.abort(), { signal: give.signal, capture: true })
    let tries = 30
    // a page can be rebuilt under the place just given (a renderer that draws it twice): it is given
    // again until it has held for a few looks
    let held = 0
    const put = () => {
        if (give.signal.aborted) return
        const scrollers = scrollersOf(hostNow())
        // every box that is taller than itself: which of them really scrolls only shows by trying
        const rooms = scrollers.filter(s => s.scrollHeight - s.clientHeight >= top)
        if (top === 0) {
            for (const s of scrollers) if (s.scrollTop) s.scrollTop = 0
            give.abort()
            return
        }
        held = rooms.some(s => Math.abs(s.scrollTop - top) < 2) ? held + 1 : 0
        if (!held) for (const s of rooms) s.scrollTop = top
        if (held < 5 && --tries > 0) setTimeout(put, 100)
        else give.abort()
    }
    // after the tree has been rebuilt for the page being returned to
    setTimeout(put, 50)
}

/** Tests only. */
export const resetPageScrollForTests = (): void => left.clear()
