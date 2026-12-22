import { safeSessionStorage, SafeStorage } from '@infra/safeStorage.ts'
import { FetchedPage, isAmong, normalizeRoute, RememberedPage } from './sideways.ts'

/**
 * What the client remembers about the collections the user opened rows from
 * (design/navigation-in-depth.md §5–§6), kept for the tab's session (sessionStorage):
 *
 * - per collection — keyed by its URL including its own query (filters, search, page, sort) and the
 *   listing's id — the page as it was on screen ({@link RememberedPage}), the scroll position and
 *   the row opened. Back restores the scroll and the row once ({@link takeRestore});
 * - which record route was reached from which collection (opened from it, or through the automatic
 *   previous / next arrows): the record page asks {@link collectionOfRecord} for its siblings. A
 *   record opened by the `view` action does not know its route when it is opened: the opening is
 *   pending until the first record page whose route holds the opened row claims it;
 * - in memory only, a page LOADER per collection — how to ask the collection's own search for
 *   another page (its REST source, or the server's `search`). A reload forgets it: the arrows then
 *   stay within the page remembered.
 *
 * A cold deep link was reached from no collection, so nothing is shown for it (decision 4).
 */

/** One remembered collection. */
export interface RememberedCollection {
    page: RememberedPage
    /** The scroll position of the page around the listing when the row was opened. */
    scrollTop?: number
    /** The id of the row opened. */
    openedId?: string
    /** Back has not restored it yet. */
    restore?: boolean
    at: number
}

interface Memory {
    collections: Record<string, RememberedCollection>
    /** Record route (normalized, mount-relative) → collection key. */
    links: Record<string, string>
    /** An opening whose record route is not known yet (a row opened by the `view` action). */
    pending?: { key: string, id: string, at: number }
}

const STORAGE_KEY = 'mateu-collections'
const MAX_COLLECTIONS = 20
const MAX_LINKS = 200
const PENDING_TTL_MS = 30_000

let storage: SafeStorage = safeSessionStorage

/** Tests: another storage. */
export function useCollectionStorage(s: SafeStorage): void {
    storage = s
}

const read = (): Memory => {
    const m = storage.getJson<Memory | null>(STORAGE_KEY, null)
    return m && typeof m === 'object' && m.collections && m.links ? m : { collections: {}, links: {} }
}

const write = (m: Memory): void => {
    const keys = Object.keys(m.collections)
    if (keys.length > MAX_COLLECTIONS) {
        keys.sort((a, b) => (m.collections[a].at ?? 0) - (m.collections[b].at ?? 0))
            .slice(0, keys.length - MAX_COLLECTIONS)
            .forEach(k => delete m.collections[k])
    }
    // a link to a forgotten collection is no link
    for (const [route, key] of Object.entries(m.links)) if (!m.collections[key]) delete m.links[route]
    const links = Object.keys(m.links)
    if (links.length > MAX_LINKS) links.slice(0, links.length - MAX_LINKS).forEach(r => delete m.links[r])
    storage.setJson(STORAGE_KEY, m)
}

/** A listing's key: the URL it is on (path + query, its own filters/page/sort among them) + its id. */
export function collectionKeyOf(listingId: string | undefined, where?: { pathname: string, search: string }): string {
    const loc = where ?? (globalThis as { location?: Location }).location ?? { pathname: '', search: '' }
    // the query in one order: the same filters spelled in another order are the same collection
    const params = new URLSearchParams(loc.search ?? '')
    params.sort()
    const query = params.toString()
    const path = (loc.pathname ?? '').replace(/\/+$/, '') || '/'
    return path + (query ? '?' + query : '') + '#' + (listingId ?? '')
}

/** A row of `key` was opened: remember the page, the scroll and the row; the record claims it. */
export function rememberOpening(key: string, page: RememberedPage, openedId: string | undefined,
                                scrollTop: number | undefined, recordRoute?: string, now = Date.now()): void {
    const m = read()
    m.collections[key] = { page, scrollTop, openedId, restore: true, at: now }
    if (recordRoute) {
        m.links[normalizeRoute(recordRoute)] = key
        delete m.pending
    } else if (openedId !== undefined) {
        m.pending = { key, id: openedId, at: now }
    }
    write(m)
}

/** Back on `key`: the scroll and the row to restore, once. */
export function takeRestore(key: string): { scrollTop?: number, openedId?: string } | undefined {
    const m = read()
    const c = m.collections[key]
    if (!c?.restore) return undefined
    c.restore = false
    write(m)
    return { scrollTop: c.scrollTop, openedId: c.openedId }
}

/** Whether Back on `key` has a restore waiting (without taking it). */
export function hasRestore(key: string): boolean {
    return !!read().collections[key]?.restore
}

/**
 * The collection the record on screen (`route`, mount-relative) was reached from, or undefined (a
 * cold deep link). A pending opening is claimed by the first record route that holds its row.
 */
export function collectionOfRecord(route: string, now = Date.now()): { key: string, page: RememberedPage } | undefined {
    const m = read()
    const here = normalizeRoute(route)
    const linked = m.links[here]
    if (linked && m.collections[linked] && isAmong(m.collections[linked].page, here)) {
        // shown again by a Forward after a return: the next Back restores as the first did
        if (m.collections[linked].restore === false) {
            m.collections[linked].restore = true
            write(m)
        }
        return { key: linked, page: m.collections[linked].page }
    }
    const pending = m.pending
    if (pending && now - pending.at <= PENDING_TTL_MS) {
        const c = m.collections[pending.key]
        if (c && isAmong(c.page, here)) {
            m.links[here] = pending.key
            delete m.pending
            write(m)
            return { key: pending.key, page: c.page }
        }
    }
    return undefined
}

/** The record `route` was reached from collection `key` (an automatic previous / next). */
export function linkRecord(route: string, key: string): void {
    const m = read()
    if (!m.collections[key]) return
    m.links[normalizeRoute(route)] = key
    write(m)
}

/** The collection `key` moved to another page (an automatic previous / next crossed its edge). */
export function rememberPage(key: string, page: RememberedPage, now = Date.now()): void {
    const m = read()
    const c = m.collections[key]
    if (!c) return
    c.page = page
    c.at = now
    write(m)
}

/**
 * How to ask a collection's own search for another page — and, for the level switcher (§7), for the
 * rows matching a text (`searchText`, as the listing's own search box would send it).
 */
export type PageLoader = (page: number, searchText?: string) => Promise<FetchedPage>

const loaders = new Map<string, PageLoader>()

export function registerPageLoader(key: string, loader: PageLoader | undefined): void {
    if (loader) loaders.set(key, loader)
    else loaders.delete(key)
    if (loaders.size > MAX_COLLECTIONS) loaders.delete(loaders.keys().next().value as string)
}

export function pageLoaderOf(key: string): PageLoader | undefined {
    return loaders.get(key)
}

/** Tests. */
export function forgetCollections(): void {
    storage.remove(STORAGE_KEY)
    loaders.clear()
}
