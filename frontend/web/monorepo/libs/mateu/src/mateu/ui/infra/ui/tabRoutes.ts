/**
 * Tabs that are URLs: a tab with a route key (`@Tab(key = "gateways")`) is opened by the page URL
 * naming that key (`/vcns/7/gateways`) and selecting it pushes that URL as a history entry, so
 * back/forward walk the tabs and a reload or a pasted link opens the same tab.
 *
 * Nested strips: the keys are a SUFFIX of the record level, outermost first —
 * `/hotels/42/conditions/prices` opens `conditions` in the outer strip and `prices` in the strip
 * that tab holds. A strip knows its own keys and its `ancestors`: the keys of the tabs that hold it,
 * outermost first (a holding tab without a key is skipped).
 *
 * Pure functions, shared by every renderer's tab strip. The rule is pinned by
 * conformance/client/tab-paths.json (Redwood, React Native/React web and IntelliJ run it too).
 */

const segmentsOf = (pathname: string | undefined | null): string[] =>
    (pathname || '').split('?')[0].split('#')[0].split('/').filter(s => s.length > 0)

/** `ancestors` sits in `segments` ending right before `at` (exclusive). */
const precededBy = (segments: string[], at: number, ancestors: string[]): boolean => {
    if (at - ancestors.length < 0) return false
    for (let i = 0; i < ancestors.length; i++) {
        if (segments[at - ancestors.length + i] !== ancestors[i]) return false
    }
    return true
}

const keyed = (keys: (string | undefined | null)[]): string[] => keys.filter((k): k is string => !!k)

/** Where the strip's tab suffix starts in `segments` (the whole length when the path has none). */
const suffixStart = (segments: string[], ancestors: string[], keys: string[]): number => {
    for (let i = segments.length - 1; i >= 0; i--) {
        if (keys.includes(segments[i]) && precededBy(segments, i, ancestors)) return i - ancestors.length
    }
    if (ancestors.length) {
        for (let end = segments.length; end >= ancestors.length; end--) {
            if (precededBy(segments, end, ancestors)) return end - ancestors.length
        }
    }
    return segments.length
}

/**
 * The index of the strip's tab the path names — the key ending the LAST occurrence of
 * `ancestors + key` — or -1.
 */
export const tabPathIndex = (pathname: string, ancestors: (string | undefined | null)[], keys: (string | undefined | null)[]): number => {
    const segments = segmentsOf(pathname)
    const outer = keyed(ancestors)
    for (let i = segments.length - 1; i >= 0; i--) {
        const index = keys.findIndex(key => !!key && key === segments[i])
        if (index >= 0 && precededBy(segments, i, outer)) return index
    }
    return -1
}

/**
 * The path that opens `key` of a strip held by the tabs `ancestors`: what comes before the strip's
 * tab suffix, then the ancestors, then the key (a deeper key goes with the one it replaces).
 */
export const tabPathRoute = (pathname: string, ancestors: (string | undefined | null)[], keys: (string | undefined | null)[], key: string): string => {
    const segments = segmentsOf(pathname)
    const outer = keyed(ancestors)
    const start = suffixStart(segments, outer, keyed(keys))
    return '/' + [...segments.slice(0, start), ...outer, key].join('/')
}

/** The path that opens `key`: the page path with the strip's current key (if any) replaced. */
export const tabRoutePath = (pathname: string, keys: string[], key: string): string =>
    tabPathRoute(pathname, [], keys, key)

/** The index of the tab the path names (a strip with no holding tabs), or -1. */
export const tabIndexFromPath = (pathname: string, keys: (string | undefined)[]): number =>
    tabPathIndex(pathname, [], keys)

/**
 * Pushes the URL of the tab at `index` — when it has a route key and the URL is not already it.
 * Goes through `url-update-requested`, the event mateu-ui turns into a history entry (and that keeps
 * its record of the URL on screen, which back/forward compares against).
 */
export const announceTabRoute = (source: EventTarget, keys: (string | undefined)[], index: number, ancestors: (string | undefined | null)[] = []) => {
    const key = keys[index]
    if (!key || typeof window === 'undefined') return
    const path = tabPathRoute(window.location.pathname, ancestors, keys, key)
    if (path === window.location.pathname) return
    source.dispatchEvent(new CustomEvent('url-update-requested', {
        detail: { route: path },
        bubbles: true,
        composed: true,
    }))
}

/**
 * Keys of the tabs holding the strip being rendered, outermost first. Lit evaluates the panel
 * templates synchronously (like tabIds' scope), so a stack is enough.
 */
const keyScope: (string | undefined)[] = []

export const enclosingTabKeys = (): string[] => keyed(keyScope)

export const withinTabKey = <T>(key: string | undefined | null, render: () => T): T => {
    keyScope.push(key ?? undefined)
    try {
        return render()
    } finally {
        keyScope.pop()
    }
}

/** The enclosing keys as they are now — for a panel rendered LATER (a lazy tab, see lazyTabPanel.ts). */
export const tabKeyScopeSnapshot = (): (string | undefined)[] => [...keyScope]

/** Renders with `snapshot` as the enclosing keys (a deferred render outside the strip's own). */
export const withinTabKeyScope = <T>(snapshot: (string | undefined)[], render: () => T): T => {
    const saved = keyScope.splice(0, keyScope.length, ...snapshot)
    try {
        return render()
    } finally {
        keyScope.splice(0, keyScope.length, ...saved)
    }
}
