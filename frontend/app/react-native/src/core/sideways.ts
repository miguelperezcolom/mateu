/**
 * Sideways navigation from a remembered collection: the automatic previous / next record.
 *
 * <p>When a row is opened from a collection, the client remembers that collection's page as it was
 * on screen — the ordered ids of its rows (and each row's route, when the listing opens rows by a
 * `rowRoute`), the page number, the page size and the total when the listing knows it. A record
 * page that declares no peer navigation of its own (`PeerNavigationSupplier`, `peerNav:`) then gets
 * previous / next from it: the rows on either side of the one on screen, or — at the edge of the
 * page — a step to the adjacent page, which the renderer asks the collection's own search for and
 * then lands on its first (next) or last (previous) row ({@link landingOf}).
 *
 * <p>Pure on purpose: THE rule, pinned by conformance/client/sideways.json and run by every renderer
 * (libs/mateu `infra/ui/sideways.ts` — the reference —, Redwood `poc/core/sideways.mjs`, React
 * Native — this file, a 1:1 port, also used by the React web renderers —, IntelliJ `ui/Sideways.kt`).
 *
 * <p>How the record on screen is found among the remembered rows:
 * - by its route, when the rows carry routes (a `rowRoute` listing): the row whose route is the
 *   route on screen (query and trailing `/` ignored, a leading `/` implied);
 * - else by its id: the LAST path segment of the route on screen that equals one of the ids (a CRUD
 *   record `/orders/1002`, `/orders/1002/edit`). A peer's route is then the route on screen with that
 *   segment replaced by the peer's id, percent-encoded.
 * Not found → no sideways navigation at all (the page on screen is not one of those rows).
 */

/** A collection's page as it was on screen when a row was opened. */
export interface RememberedPage {
    /** The rows' ids, in the order they were shown. */
    ids: string[]
    /** Each row's route (a `rowRoute` listing), aligned with `ids`; absent when rows open by action. */
    routes?: (string | null)[] | null
    /** Each row's label (its identifier column), aligned with `ids`. */
    labels?: (string | null)[] | null
    /** The page number, from 0. */
    page: number
    /** The page size the listing asked for. */
    size: number
    /** How many rows match in all, when the listing knows. */
    total?: number | null
}

/** One way to move sideways: a record's route, or the adjacent page (then {@link landingOf}). */
export type SidewaysStep =
    | { route: string, label: string | null }
    | { page: number, pick: 'first' | 'last' }

export interface Sideways {
    prev: SidewaysStep | null
    next: SidewaysStep | null
}

/** Where the record on screen sits among the remembered rows. */
interface Match {
    index: number
    /** The path segment holding the id (by-id match), else -1 (by-route match). */
    segment: number
}

const segmentsOf = (route: string): string[] =>
    route.split(/[?#]/)[0].split('/').filter(s => s !== '')

/** A route spelled one way: `/a/b`, no query, no trailing `/`. */
export function normalizeRoute(route: string | null | undefined): string {
    return '/' + segmentsOf(String(route ?? '')).join('/')
}

const decoded = (segment: string): string => {
    try {
        return decodeURIComponent(segment)
    } catch {
        return segment
    }
}

function matchOf(page: RememberedPage, current: string): Match | undefined {
    const here = normalizeRoute(current)
    const routes = page.routes ?? []
    for (let i = 0; i < page.ids.length; i++) {
        const route = routes[i]
        if (route && normalizeRoute(route) === here) return { index: i, segment: -1 }
    }
    const segments = segmentsOf(current)
    for (let s = segments.length - 1; s >= 0; s--) {
        const index = page.ids.indexOf(decoded(segments[s]))
        if (index >= 0) return { index, segment: s }
    }
    return undefined
}

/** The route of the row at `index`: its own, else the route on screen with the id segment replaced. */
function routeAt(page: RememberedPage, index: number, current: string, segment: number): string | null {
    const own = page.routes?.[index]
    if (own) return normalizeRoute(own)
    if (segment < 0) return null
    const segments = segmentsOf(current)
    segments[segment] = encodeURIComponent(page.ids[index])
    return '/' + segments.join('/')
}

const labelAt = (page: RememberedPage, index: number): string | null => {
    const label = page.labels?.[index]
    return label === undefined || label === null || label === '' ? null : String(label)
}

/** Whether the route on screen is one of the remembered rows (by route, or by an id segment). */
export function isAmong(page: RememberedPage | null | undefined, current: string): boolean {
    return !!page && Array.isArray(page.ids) && matchOf(page, current) !== undefined
}

/** Whether pages follow this one. */
export function hasNextPage(page: RememberedPage): boolean {
    if (page.size <= 0) return false
    if (page.total !== undefined && page.total !== null) return (page.page + 1) * page.size < page.total
    return page.ids.length >= page.size
}

/** Previous / next of the record on screen (`current`, mount-relative), from the remembered page. */
export function sidewaysOf(page: RememberedPage | null | undefined, current: string): Sideways {
    const none: Sideways = { prev: null, next: null }
    if (!page || !Array.isArray(page.ids) || page.ids.length === 0) return none
    const match = matchOf(page, current)
    if (!match) return none
    const step = (index: number): SidewaysStep | null => {
        const route = routeAt(page, index, current, match.segment)
        return route ? { route, label: labelAt(page, index) } : null
    }
    const prev: SidewaysStep | null = match.index > 0
        ? step(match.index - 1)
        : page.page > 0 ? { page: page.page - 1, pick: 'last' } : null
    const next: SidewaysStep | null = match.index < page.ids.length - 1
        ? step(match.index + 1)
        : hasNextPage(page) ? { page: page.page + 1, pick: 'first' } : null
    return { prev, next }
}

/** The rows of the adjacent page, as the collection's search answered them. */
export interface FetchedPage {
    ids: string[]
    routes?: (string | null)[] | null
    labels?: (string | null)[] | null
    total?: number | null
}

/**
 * After a page step: the page now remembered and the route of the record to land on (its first row
 * going forward, its last going back) — or null when the page came back empty, or the record on
 * screen is no longer among the remembered rows.
 */
export function landingOf(
    page: RememberedPage,
    current: string,
    step: { page: number, pick: 'first' | 'last' },
    fetched: FetchedPage,
): { route: string, page: RememberedPage } | null {
    const match = matchOf(page, current)
    if (!match || !fetched || !Array.isArray(fetched.ids) || fetched.ids.length === 0) return null
    const next: RememberedPage = {
        ids: fetched.ids.map(String),
        routes: fetched.routes ?? null,
        labels: fetched.labels ?? null,
        page: step.page,
        size: page.size,
        total: fetched.total ?? page.total ?? null,
    }
    const index = step.pick === 'first' ? 0 : next.ids.length - 1
    const route = routeAt(next, index, current, match.segment)
    return route ? { route, page: next } : null
}
