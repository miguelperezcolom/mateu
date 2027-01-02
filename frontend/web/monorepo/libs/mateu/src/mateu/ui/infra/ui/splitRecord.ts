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
