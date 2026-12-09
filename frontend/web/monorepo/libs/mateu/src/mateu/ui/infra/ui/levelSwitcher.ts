import { normalizeRoute, RememberedPage } from './sideways.ts'

/**
 * The switcher on a record level of the trail (design/navigation-in-depth.md §7) — GitHub's
 * `owner / repo ▾`: a record crumb opens a list of the other records of that level, and picking
 * one replaces that level's segment, keeping the deeper path when it still exists
 * (`/customers/acme/orders` → `/customers/globex/orders`).
 *
 * <p>Pure on purpose: THE rule, pinned by conformance/client/level-switcher.json and run by every
 * renderer (libs/mateu — this file, the reference —, Redwood `poc/core/levelSwitcher.mjs`, React
 * Native `src/core/levelSwitcher.ts`, IntelliJ `ui/LevelSwitcher.kt`).
 *
 * <p>The rules:
 * - **Which levels switch** ({@link switchableLevels}): a `record` level right below a `collection`
 *   level (its siblings are that collection's rows), or any level the server gave `siblings` of its
 *   own (a GeneralOverview's records).
 * - **Where a pick goes** ({@link switchTarget}): the picked record's route, plus every deeper level
 *   that is a `collection` — the same for any record (`/orders` of ACME is `/orders` of Globex) —
 *   up to the first deeper `record` level, which belonged to the old record and is dropped. The
 *   picked route's query is kept (a GeneralOverview's `?record=`); the old URL's query is not (its
 *   filters belonged to the old record's collection).
 * - **The siblings** ({@link siblingsOf}): the rows of the page remembered for the collection the
 *   record was opened from (navigation in depth §6), each at its own route, else at the level's route
 *   with its LAST segment (the record's id) replaced by the row's id, percent-encoded.
 * - **What the list shows** ({@link switcherEntries}): the server's siblings, then the remembered
 *   ones, then the recent records of that level, each route once (first wins), filtered by the text
 *   typed (case-insensitive, label or id), the one on screen marked `current`.
 * - **Recent records** ({@link withRecent}): per level — keyed by the route of the collection above
 *   it ({@link levelKeyOf}) — newest first, each route once, at most {@link MAX_RECENTS}.
 */

/** One level of the server's trail, as far as the switcher reads it. */
export interface SwitchLevel {
    route: string
    label?: string | null
    kind?: string | null
    /** Records of this level the server named itself (a GeneralOverview's switcher). */
    siblings?: { route: string, label?: string | null }[] | null
}

/** A record the switcher can go to. */
export interface SwitcherOption {
    route: string
    label: string | null
    id: string
}

/** One line of the switcher's list. */
export interface SwitcherEntry {
    route: string
    /** What the line reads: the label, else the id. */
    text: string
    current: boolean
    /** It is there because it was visited recently (not a sibling). */
    recent: boolean
}

export const MAX_RECENTS = 8

const segmentsOf = (route: string): string[] =>
    String(route ?? '').split(/[?#]/)[0].split('/').filter(s => s !== '')

const queryOf = (route: string): string => {
    const at = String(route ?? '').indexOf('?')
    if (at < 0) return ''
    return String(route).slice(at + 1).split('#')[0]
}

const decoded = (segment: string): string => {
    try {
        return decodeURIComponent(segment)
    } catch {
        return segment
    }
}

/** A route spelled one way, keeping its query: `/a/b?x=1`. */
const withQuery = (route: string): string => {
    const query = queryOf(route)
    return normalizeRoute(route) + (query ? '?' + query : '')
}

/** The trail levels that offer a switcher (indexes into the trail). */
export function switchableLevels(trail: SwitchLevel[] | null | undefined): number[] {
    const out: number[] = []
    for (let i = 0; i < (trail?.length ?? 0); i++) {
        const level = trail![i]
        if (Array.isArray(level.siblings) && level.siblings.length > 0) {
            out.push(i)
        } else if (level.kind === 'record' && i > 0 && trail![i - 1].kind === 'collection') {
            out.push(i)
        }
    }
    return out
}

/**
 * Where picking `chosen` at level `index` goes: the chosen route, plus the deeper levels that are
 * collections, up to the first deeper record level.
 */
export function switchTarget(trail: SwitchLevel[], index: number, chosen: string): string {
    const base = segmentsOf(chosen)
    const kept: string[] = []
    for (let j = index + 1; j < trail.length; j++) {
        if (trail[j].kind !== 'collection') break
        const parent = segmentsOf(trail[j - 1].route)
        const own = segmentsOf(trail[j].route)
        const extends_ = own.length > parent.length && parent.every((s, k) => own[k] === s)
        if (!extends_) break
        kept.push(...own.slice(parent.length))
    }
    const query = queryOf(chosen)
    return '/' + [...base, ...kept].join('/') + (query ? '?' + query : '')
}

/** The rows of a remembered page as records of the level whose record is at `levelRoute`. */
export function siblingsOf(page: Pick<RememberedPage, 'ids' | 'routes' | 'labels'> | null | undefined,
                           levelRoute: string): SwitcherOption[] {
    if (!page || !Array.isArray(page.ids)) return []
    const segments = segmentsOf(levelRoute)
    return page.ids.map((rawId, i) => {
        const id = String(rawId)
        const own = page.routes?.[i]
        let route: string
        if (own) {
            route = withQuery(own)
        } else {
            const swapped = [...segments]
            if (swapped.length === 0) swapped.push('')
            swapped[swapped.length - 1] = encodeURIComponent(id)
            route = '/' + swapped.join('/')
        }
        const label = page.labels?.[i]
        return { route, label: label === undefined || label === null || label === '' ? null : String(label), id }
    })
}

const idOfRoute = (route: string): string => {
    const segments = segmentsOf(route)
    return decoded(segments[segments.length - 1] ?? '')
}

/** The switcher's list: server siblings, remembered siblings, recents — once each, filtered. */
export function switcherEntries(p: {
    current: string
    declared?: { route: string, label?: string | null }[] | null
    siblings?: SwitcherOption[] | null
    recents?: { route: string, label?: string | null }[] | null
    query?: string | null
}): SwitcherEntry[] {
    const here = withQuery(p.current)
    const seen = new Set<string>()
    const out: SwitcherEntry[] = []
    const q = String(p.query ?? '').trim().toLowerCase()
    const add = (route: string, label: string | null | undefined, id: string, recent: boolean) => {
        const key = withQuery(route)
        if (seen.has(key)) return
        seen.add(key)
        const text = label === undefined || label === null || label === '' ? id : String(label)
        if (q && !text.toLowerCase().includes(q) && !id.toLowerCase().includes(q)) return
        out.push({ route: key, text, current: key === here, recent })
    }
    for (const d of p.declared ?? []) add(d.route, d.label, idOfRoute(d.route), false)
    for (const s of p.siblings ?? []) add(s.route, s.label, s.id, false)
    for (const r of p.recents ?? []) add(r.route, r.label, idOfRoute(r.route), true)
    return out
}

/** The recent records of a level with `visited` first (each route once, at most `max`). */
export function withRecent(recents: { route: string, label?: string | null }[] | null | undefined,
                           visited: { route: string, label?: string | null },
                           max = MAX_RECENTS): { route: string, label: string | null }[] {
    const key = withQuery(visited.route)
    const label = visited.label === undefined || visited.label === '' ? null : visited.label
    const rest = (recents ?? []).filter(r => withQuery(r.route) !== key)
        .map(r => ({ route: withQuery(r.route), label: r.label === undefined || r.label === '' ? null : r.label }))
    return [{ route: key, label }, ...rest].slice(0, Math.max(0, max))
}

/** The key a level's recents are kept under: the route of the level above it (its collection). */
export function levelKeyOf(trail: SwitchLevel[], index: number): string {
    if (index <= 0) return normalizeRoute(trail[index]?.route ?? '') + '#'
    return normalizeRoute(trail[index - 1].route)
}

/** Whether the switcher has anything to offer besides the record on screen. */
export function switcherHasChoices(entries: SwitcherEntry[], searchable: boolean): boolean {
    return searchable || entries.some(e => !e.current)
}
