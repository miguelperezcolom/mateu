// Sideways navigation from a remembered collection: the automatic previous / next record.
//
// A 1:1 port of libs/mateu `infra/ui/sideways.ts` (the reference), held to the same corpus,
// conformance/client/sideways.json (run by test-conformance.mjs). Pure: no DOM, no storage.
//
// When a row is opened from a collection, the client remembers that collection's page as it was on
// screen — the ordered ids of its rows (and each row's route, when the listing opens rows by a
// `rowRoute`), the page number, the page size and the total when the listing knows it. A record page
// that declares no peer navigation of its own (`PeerNavigationSupplier`, `peerNav:`) then gets
// previous / next from it: the rows on either side of the one on screen, or — at the edge of the
// page — a step to the adjacent page, which the renderer asks the collection's own search for and
// then lands on its first (next) or last (previous) row (landingOf).
//
// How the record on screen is found among the remembered rows:
// - by its route, when the rows carry routes (a `rowRoute` listing): the row whose route is the
//   route on screen (query and trailing `/` ignored, a leading `/` implied);
// - else by its id: the LAST path segment of the route on screen that equals one of the ids (a CRUD
//   record `/orders/1002`, `/orders/1002/edit`). A peer's route is then the route on screen with that
//   segment replaced by the peer's id, percent-encoded.
// Not found → no sideways navigation at all (the page on screen is not one of those rows).
//
// The private helpers carry a `sideways` prefix: every bridge module falls into ONE scope.

const sidewaysSegmentsOf = (route) => String(route).split(/[?#]/)[0].split('/').filter((s) => s !== '')

/** A route spelled one way: `/a/b`, no query, no trailing `/`. */
export function normalizeRoute(route) {
  return '/' + sidewaysSegmentsOf(String(route == null ? '' : route)).join('/')
}

const sidewaysDecoded = (segment) => {
  try {
    return decodeURIComponent(segment)
  } catch (e) {
    return segment
  }
}

function sidewaysMatchOf(page, current) {
  const here = normalizeRoute(current)
  const routes = page.routes || []
  for (let i = 0; i < page.ids.length; i++) {
    const route = routes[i]
    if (route && normalizeRoute(route) === here) return { index: i, segment: -1 }
  }
  const segments = sidewaysSegmentsOf(current)
  for (let s = segments.length - 1; s >= 0; s--) {
    const index = page.ids.indexOf(sidewaysDecoded(segments[s]))
    if (index >= 0) return { index, segment: s }
  }
  return undefined
}

/** The route of the row at `index`: its own, else the route on screen with the id segment replaced. */
function sidewaysRouteAt(page, index, current, segment) {
  const own = page.routes ? page.routes[index] : undefined
  if (own) return normalizeRoute(own)
  if (segment < 0) return null
  const segments = sidewaysSegmentsOf(current)
  segments[segment] = encodeURIComponent(page.ids[index])
  return '/' + segments.join('/')
}

const sidewaysLabelAt = (page, index) => {
  const label = page.labels ? page.labels[index] : undefined
  return label === undefined || label === null || label === '' ? null : String(label)
}

/** Whether pages follow this one. */
export function hasNextPage(page) {
  if (page.size <= 0) return false
  if (page.total !== undefined && page.total !== null) return (page.page + 1) * page.size < page.total
  return page.ids.length >= page.size
}

/** Previous / next of the record on screen (`current`, mount-relative), from the remembered page. */
export function sidewaysOf(page, current) {
  const none = { prev: null, next: null }
  if (!page || !Array.isArray(page.ids) || page.ids.length === 0) return none
  const match = sidewaysMatchOf(page, current)
  if (!match) return none
  const step = (index) => {
    const route = sidewaysRouteAt(page, index, current, match.segment)
    return route ? { route, label: sidewaysLabelAt(page, index) } : null
  }
  const prev = match.index > 0
    ? step(match.index - 1)
    : page.page > 0 ? { page: page.page - 1, pick: 'last' } : null
  const next = match.index < page.ids.length - 1
    ? step(match.index + 1)
    : hasNextPage(page) ? { page: page.page + 1, pick: 'first' } : null
  return { prev, next }
}

/**
 * After a page step: the page now remembered and the route of the record to land on (its first row
 * going forward, its last going back) — or null when the page came back empty, or the record on
 * screen is no longer among the remembered rows.
 */
export function landingOf(page, current, step, fetched) {
  const match = sidewaysMatchOf(page, current)
  if (!match || !fetched || !Array.isArray(fetched.ids) || fetched.ids.length === 0) return null
  const next = {
    ids: fetched.ids.map(String),
    routes: fetched.routes == null ? null : fetched.routes,
    labels: fetched.labels == null ? null : fetched.labels,
    page: step.page,
    size: page.size,
    total: fetched.total != null ? fetched.total : page.total != null ? page.total : null,
  }
  const index = step.pick === 'first' ? 0 : next.ids.length - 1
  const route = sidewaysRouteAt(next, index, current, match.segment)
  return route ? { route, page: next } : null
}

/** Redwood only (not in the reference): whether the record on screen is one of the remembered rows —
 *  what links a record opened by the crud's `view` action (its route known only once it shows). */
export function isAmongRemembered(page, current) {
  return !!page && Array.isArray(page.ids) && page.ids.length > 0 && !!sidewaysMatchOf(page, current)
}
