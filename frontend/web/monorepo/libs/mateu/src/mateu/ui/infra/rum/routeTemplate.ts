/**
 * A Mateu route as RUM reports it: its TEMPLATE, never the raw route — every segment that looks like
 * an id becomes `:id`, the query and fragment are dropped. The same rules as the server's request
 * metric (Java `TelemetryNames.routeTemplate`, .NET/Python/TypeScript equivalents), which templates
 * again on arrival: an id never leaves the browser, and a client cannot smuggle one in.
 *
 *   /orders/42/edit?tab=2  →  /orders/:id/edit
 */

const NUMERIC = /^-?\d+$/
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
const HEX = /^[0-9a-fA-F]{12,}$/
const DIGIT = /\d/

export const idLike = (segment: string): boolean =>
    NUMERIC.test(segment) || UUID.test(segment) || HEX.test(segment)
    || (segment.length >= 8 && DIGIT.test(segment)) || segment.length > 64

export const routeTemplateOf = (route: string | undefined | null): string => {
    if (!route || route.trim() === '' || route === '_empty' || route === '_no_route') return '/'
    let path = route
    const cut = path.search(/[?#]/)
    if (cut >= 0) path = path.slice(0, cut)
    const segments = path.split('/').filter((s) => s !== '').map((s) => (idLike(s) ? ':id' : s))
    return segments.length ? '/' + segments.join('/') : '/'
}
