/**
 * The way back of a `@SplitCrud` for a renderer that shows one pane at a time: the list, or a record
 * in its place. The record is then the only thing on screen and needs a button back to its list.
 */
const path = (route: string) => route.split('?')[0].replace(/\/+$/, '')

/** The split list (of those met, by route) that `route` is, or is a record of. */
export const splitListOf = <T>(
    lists: ReadonlyMap<string, T>,
    route: string | undefined,
): { route: string, list: T, record: boolean } | undefined => {
    const at = path(route ?? '')
    for (const [key, list] of lists) {
        const own = path(key)
        if (own && (at === own || at.startsWith(own + '/'))) return { route: key, list, record: at !== own }
    }
    return undefined
}

/**
 * A back/forward between two places of one split list (the list, or a record of it): the record's
 * inner route there (`''` for the list itself), else undefined. The paths are the browser's, which
 * may carry the mount in front.
 */
export const splitMoveOf = (fromPath: string, toPath: string, listRoute: string): string | undefined => {
    const list = path(listRoute)
    if (!list) return undefined
    const inner = (pathname: string) => {
        const at = path(pathname)
        const i = (at + '/').indexOf(list + '/')
        return i < 0 ? undefined : { mount: at.slice(0, i), record: at.slice(i + list.length) }
    }
    const from = inner(fromPath)
    const to = inner(toPath)
    return from && to && from.mount === to.mount && from.record !== to.record ? to.record : undefined
}

/** A split on screen: takes a back/forward that stays on its list (true), else leaves it. */
type SplitMove = (fromPath: string, toPath: string) => boolean
const splits = new Set<SplitMove>()

export const registerSplit = (move: SplitMove): (() => void) => {
    splits.add(move)
    return () => { splits.delete(move) }
}

export const takeSplitMove = (fromHref: string | undefined, toPath: string): boolean => {
    if (!fromHref) return false
    const fromPath = new URL(fromHref, 'http://x').pathname
    return [...splits].some(move => move(fromPath, toPath))
}
