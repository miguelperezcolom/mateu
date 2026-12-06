/**
 * Which actions are READS — re-sending one cannot change server state twice (retryPolicy.ts
 * decides retries with it; WebMCP marks such a tool read-only). Dependency-free, so the React
 * renderers can use it too.
 */

/**
 * Framework action ids that only ever read.
 *
 * The empty id is the ROUTE LOAD — the request `mateu-ux` fires when a route is mounted, and the
 * one whose failure hurts most on a bad connection, because it leaves the user on a blank page
 * with nothing to retry. It is a pure read, so it recovers by itself.
 */
const ALWAYS_SAFE: ReadonlySet<string> = new Set([
    '',
    '__load__',
    'search',
    '_globalsearch',
    '_notifications-list',
])

/** Prefixes of generated read-only action ids (lookup and context-selector searches). */
const SAFE_PREFIXES: readonly string[] = [
    '_appcontext-search-',
    'search-',
]

/**
 * Whether re-sending `actionId` cannot change server state twice. `declared` is the wire flag
 * (`Action.idempotent`) — an explicit opt-in from the developer, which wins over the built-in
 * list but is never used to opt an action OUT of it.
 */
export const isIdempotentAction = (actionId: string | undefined, declared?: boolean): boolean => {
    if (declared === true) return true
    // An ABSENT id is unknown work; an EMPTY id is the route load. Do not conflate them.
    if (actionId === undefined || actionId === null) return false
    if (ALWAYS_SAFE.has(actionId)) return true
    return SAFE_PREFIXES.some((prefix) => actionId.startsWith(prefix))
}
