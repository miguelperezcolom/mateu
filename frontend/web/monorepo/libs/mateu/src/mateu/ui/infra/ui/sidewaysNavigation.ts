import { collectionOfRecord, linkRecord, pageLoaderOf, rememberPage } from './collectionMemory.ts'
import { landingOf, sidewaysOf, SidewaysStep } from './sideways.ts'

/**
 * The automatic previous / next of a record page (design/navigation-in-depth.md §6): the siblings of
 * the record on screen in the collection it was reached from. Only for a record reached from a
 * collection — a cold deep link gets nothing — and only when the page declares no peer navigation
 * of its own (the header decides that). The rule is sideways.ts; this wires it to the memory.
 */
export interface AutomaticPeers {
    key: string
    prev: SidewaysStep | null
    next: SidewaysStep | null
}

/** The automatic previous / next for the record on screen (`route`, mount-relative), if any. */
export function automaticPeersOf(route: string): AutomaticPeers | undefined {
    const collection = collectionOfRecord(route)
    if (!collection) return undefined
    const { prev, next } = sidewaysOf(collection.page, route)
    if (!prev && !next) return undefined
    const loader = pageLoaderOf(collection.key)
    // a step to another page needs the collection's search, which a reload forgot: that side stays off
    const usable = (step: SidewaysStep | null) => step && ('route' in step || loader) ? step : null
    const peers = { key: collection.key, prev: usable(prev), next: usable(next) }
    return peers.prev || peers.next ? peers : undefined
}

/**
 * Follows a step: a record's route at once; another page after asking the collection's search for
 * it, landing on its first (next) or last (previous) row. `navigate` performs the navigation (it may
 * refuse — unsaved changes). Resolves with the route navigated to, or undefined.
 */
export async function followSideways(route: string, peers: AutomaticPeers, step: SidewaysStep,
                                     navigate: (route: string) => boolean | void): Promise<string | undefined> {
    if ('route' in step) {
        linkRecord(step.route, peers.key)
        return navigate(step.route) === false ? undefined : step.route
    }
    const collection = collectionOfRecord(route)
    const loader = pageLoaderOf(peers.key)
    if (!collection || !loader) return undefined
    let fetched
    try {
        fetched = await loader(step.page)
    } catch (e) {
        console.warn('mateu: the collection could not be asked for another page', e)
        return undefined
    }
    const landing = landingOf(collection.page, route, step, fetched)
    if (!landing) return undefined
    rememberPage(peers.key, landing.page)
    linkRecord(landing.route, peers.key)
    return navigate(landing.route) === false ? undefined : landing.route
}
