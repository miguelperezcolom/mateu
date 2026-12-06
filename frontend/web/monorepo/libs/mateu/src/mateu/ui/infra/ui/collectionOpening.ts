import { rowRouteOf } from './rowRoute.ts'
import { FetchedPage, normalizeRoute, RememberedPage } from './sideways.ts'

/**
 * A listing's side of navigating in depth (design/navigation-in-depth.md §5–§6): what it remembers
 * when one of its rows is opened, and how it finds that row again when Back brings it back. Pure
 * except {@link scrollerOf} / {@link focusOpenedRow}, which read the DOM.
 */

/** The listing as it is on screen. */
export interface ListingSnapshot {
    rows: Record<string, unknown>[]
    /** The field that identifies a row. */
    idField: string
    /** The field a row is called by (its identifier column), if any. */
    labelField?: string
    /** The listing's `rowRoute`, when rows open by route. */
    rowRoute?: string
    state?: Record<string, unknown>
    data?: Record<string, unknown>
    /** The route on screen (mount-relative): what a `./x` row route resolves under. */
    current: string
    page: number
    size: number
    total?: number | null
}

const isRecordRow = (row: unknown): row is Record<string, unknown> =>
    !!row && typeof row === 'object' && !(row as Record<string, unknown>).__mateuGroup

/** The rows as a page to remember: ids, routes, labels (undefined when a row has no id). */
export function fetchedPageOf(rows: unknown[], snapshot: Omit<ListingSnapshot, 'rows' | 'page' | 'size' | 'total'>,
                              total?: number | null): FetchedPage | undefined {
    const records = (rows ?? []).filter(isRecordRow)
    const ids = records.map(r => r[snapshot.idField])
    if (ids.some(id => id === undefined || id === null || id === '')) return undefined
    const routes = snapshot.rowRoute
        ? records.map(r => {
            const route = rowRouteOf(snapshot.rowRoute, r, snapshot.state, snapshot.data, snapshot.current)
            return route ? normalizeRoute(route) : null
        })
        : null
    const labels = snapshot.labelField
        ? records.map(r => {
            const v = r[snapshot.labelField!]
            return v === undefined || v === null || typeof v === 'object' ? null : String(v)
        })
        : null
    return { ids: ids.map(String), routes, labels, total: total ?? null }
}

/** The page to remember when a row of this listing is opened. */
export function rememberedPageOf(snapshot: ListingSnapshot): RememberedPage | undefined {
    const fetched = fetchedPageOf(snapshot.rows, snapshot, snapshot.total)
    if (!fetched || fetched.ids.length === 0) return undefined
    return {
        ids: fetched.ids, routes: fetched.routes, labels: fetched.labels,
        page: Math.max(0, Math.floor(snapshot.page || 0)),
        size: snapshot.size > 0 ? snapshot.size : fetched.ids.length,
        total: snapshot.total ?? null,
    }
}

/** The row a route leads to (a `route-changed` from inside the listing), by its row route. */
export function rowOfRoute(snapshot: ListingSnapshot, route: string): Record<string, unknown> | undefined {
    if (!snapshot.rowRoute) return undefined
    const target = normalizeRoute(route)
    return snapshot.rows.filter(isRecordRow).find(r => {
        const own = rowRouteOf(snapshot.rowRoute, r, snapshot.state, snapshot.data, snapshot.current)
        return !!own && normalizeRoute(own) === target
    })
}

const parentOf = (node: Node): Node | null => {
    if ((node as Element).assignedSlot) return (node as Element).assignedSlot
    if (node.parentNode instanceof ShadowRoot) return node.parentNode.host
    return node.parentNode
}

/** The element that scrolls the page around `el` (across shadow roots), or the document's. */
export function scrollerOf(el: Element): Element {
    let node: Node | null = parentOf(el)
    while (node && node instanceof Element) {
        const style = getComputedStyle(node)
        if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return node
        node = parentOf(node)
    }
    return document.scrollingElement ?? document.documentElement
}

/** Every element matching `selector` under `root`, piercing open shadow roots. */
function deepQuery(root: ParentNode, selector: string, out: Element[] = []): Element[] {
    root.querySelectorAll(selector).forEach(e => out.push(e))
    root.querySelectorAll('*').forEach(e => {
        if (e.shadowRoot) deepQuery(e.shadowRoot, selector, out)
    })
    return out
}

/**
 * Back on a listing: puts the focus on the row opened and marks it (`data-last-opened`), so the
 * user sees where they left off. A table draws its rows itself (a vaadin-grid): an element that
 * offers `focusRow(id)` is asked. Returns whether the row was found.
 */
export function focusOpenedRow(root: ParentNode, id: string): boolean {
    // compared as an attribute VALUE, not spliced into a selector: an id is data
    const hit = deepQuery(root, '[data-mateu-row-id]')
        .find(e => e.getAttribute('data-mateu-row-id') === id) as HTMLElement | undefined
    if (hit) {
        hit.setAttribute('data-last-opened', '')
        hit.focus({ preventScroll: true })
        hit.scrollIntoView?.({ block: 'nearest' })
        return true
    }
    for (const table of deepQuery(root, '[data-mateu-focus-row]')) {
        const focusRow = (table as unknown as { focusRow?: (id: string) => boolean }).focusRow
        if (focusRow?.call(table, id)) return true
    }
    return false
}
