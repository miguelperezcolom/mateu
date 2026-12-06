import { mateuApiClient } from '@infra/http/AxiosMateuApiClient.ts'
import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement'

/**
 * The last `search` each server listing sent, as mateu-ux sent it — so that, once the user has left
 * the listing for one of its records, the automatic previous / next can ask the SAME search for the
 * adjacent page (design/navigation-in-depth.md §6). In memory: a reload forgets it.
 */
export interface ListingSearchRequest {
    baseUrl: string
    route: string
    consumedRoute: string
    initiatorComponentId: string
    appState: Record<string, unknown> | undefined
    serverSideType: string | undefined
    componentState: Record<string, unknown> | undefined
    parameters: Record<string, unknown>
}

const searches = new Map<string, ListingSearchRequest>()

/** mateu-ux sent a `search` for listing `crudId`. */
export function noteListingSearch(crudId: string, request: ListingSearchRequest): void {
    searches.delete(crudId)
    searches.set(crudId, request)
    if (searches.size > 50) searches.delete(searches.keys().next().value as string)
}

export function listingSearchOf(crudId: string): ListingSearchRequest | undefined {
    return searches.get(crudId)
}

/**
 * Where a `search` that names no listing is kept: the page it ran on. A component's OnLoad trigger
 * runs the search that fills its listing without saying which (a CRUD's first page).
 */
export function pageSearchKey(where?: { pathname: string }): string {
    const loc = where ?? (globalThis as { location?: Location }).location
    return '@' + (loc?.pathname ?? '')
}

/** The listing data (`{page: {content, totalElements…}}`) of `crudId` in an answer. */
export function listingDataIn(increment: UIIncrement | undefined, crudId: string): { page?: { content?: Record<string, unknown>[], totalElements?: number } } | undefined {
    for (const f of increment?.fragments ?? []) {
        const listing = f?.data?.[crudId] as { page?: { content?: Record<string, unknown>[] } } | undefined
        if (listing?.page) return listing
    }
    const app = increment?.appData?.[crudId] as { page?: unknown } | undefined
    return app?.page ? app as never : undefined
}

/** Runs the remembered search again for another page; the rows it answers. */
export async function searchPage(crudId: string, request: ListingSearchRequest, page: number,
                                 searchText?: string): Promise<{ rows: Record<string, unknown>[], total: number | null }> {
    // a text asked for (the level switcher's search) replaces the one the listing had
    const text = searchText !== undefined ? { searchText } : {}
    const searchState = { ...((request.parameters._searchState as Record<string, unknown> | undefined) ?? {}), page, ...text }
    const answer = await mateuApiClient.runAction(request.baseUrl, request.route, request.consumedRoute, 'search',
        request.initiatorComponentId, request.appState, request.serverSideType,
        { ...(request.componentState ?? {}), page, ...text },
        { ...request.parameters, _searchState: searchState },
        // nobody on screen waits for it: its answer is read here and never painted
        document.createElement('span'), true)
    const listing = listingDataIn(answer, crudId)
    const total = Number(listing?.page?.totalElements)
    return { rows: listing?.page?.content ?? [], total: Number.isFinite(total) ? total : null }
}
