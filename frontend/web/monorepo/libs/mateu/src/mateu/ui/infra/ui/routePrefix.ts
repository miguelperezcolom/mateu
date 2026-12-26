/**
 * Strip a path PREFIX from a route only at a SEGMENT BOUNDARY.
 *
 * The client used to remove a mount / public-base prefix with a plain `startsWith` + `substring`,
 * which cut inside a segment: with prefix `/shop`, the route `/shopItems` became `Items` (issue
 * #1661 — opening `/shop/shopItems` by its address asked the server for `/Items`). A prefix only
 * owns `path` when `path` IS it or continues with `/` (or with its query or hash).
 *
 * Returns `path` unchanged when `prefix` is empty or does not own it. The leading `/` of the
 * remainder is kept (`/shop/orders` → `/orders`); an exact match yields `''` (the mount root).
 */
export function stripRoutePrefix(path: string, prefix: string | undefined | null): string {
    if (!prefix) return path
    // a prefix authored WITH a trailing slash (some context paths) owns everything under it
    if (prefix.endsWith('/')) return path.startsWith(prefix) ? '/' + path.substring(prefix.length) : path
    if (path === prefix) return ''
    // `path` may carry its query or hash (a listing's filters on the mount itself: `/shop?page=2`)
    if (['/', '?', '#'].includes(path.charAt(prefix.length)) && path.startsWith(prefix)) return path.substring(prefix.length)
    return path
}
