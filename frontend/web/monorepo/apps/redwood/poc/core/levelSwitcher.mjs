// The switcher on a record level of the trail (design/navigation-in-depth.md §7) — GitHub's
// `owner / repo ▾`: a record crumb opens a list of the other records of that level, and picking one
// replaces that level's segment, keeping the deeper path when it still exists
// (`/customers/acme/orders` → `/customers/globex/orders`).
//
// A 1:1 port of libs/mateu `infra/ui/levelSwitcher.ts` (the reference), held to the same corpus,
// conformance/client/level-switcher.json (run by test-conformance.mjs). Pure: no DOM, no storage.
//
// The rules:
// - Which levels switch (switchableLevels): a `record` level right below a `collection` level (its
//   siblings are that collection's rows), or any level the server gave `siblings` of its own.
// - Where a pick goes (switchTarget): the picked record's route, plus every deeper level that is a
//   `collection`, up to the first deeper `record` level (dropped: it belonged to the old record).
//   The picked route's query is kept; the old URL's is not.
// - The siblings (siblingsOf): the rows of the page remembered for the collection the record was
//   opened from, each at its own route, else at the level's route with its LAST segment replaced by
//   the row's id, percent-encoded.
// - What the list shows (switcherEntries): the server's siblings, then the remembered ones, then the
//   recent records of that level, each route once (first wins), filtered by the text typed
//   (case-insensitive, label or id), the one on screen marked `current`.
// - Recent records (withRecent): per level — keyed by the route of the collection above it
//   (levelKeyOf) — newest first, each route once, at most LEVEL_MAX_RECENTS.
//
// The private helpers carry a `level` prefix: every bridge module falls into ONE scope.

import { normalizeRoute } from './sideways.mjs'

export const LEVEL_MAX_RECENTS = 8

const levelSegmentsOf = (route) => String(route == null ? '' : route).split(/[?#]/)[0].split('/').filter((s) => s !== '')

const levelQueryOf = (route) => {
  const text = String(route == null ? '' : route)
  const at = text.indexOf('?')
  if (at < 0) return ''
  return text.slice(at + 1).split('#')[0]
}

const levelDecoded = (segment) => {
  try { return decodeURIComponent(segment) } catch (e) { return segment }
}

/** A route spelled one way, keeping its query: `/a/b?x=1`. */
const levelWithQuery = (route) => {
  const query = levelQueryOf(route)
  return normalizeRoute(route) + (query ? '?' + query : '')
}

const levelIdOfRoute = (route) => {
  const segments = levelSegmentsOf(route)
  return levelDecoded(segments[segments.length - 1] || '')
}

const levelLabelOrNull = (label) => (label === undefined || label === null || label === '' ? null : label)

/** The trail levels that offer a switcher (indexes into the trail). */
export function switchableLevels(trail) {
  const out = []
  const levels = Array.isArray(trail) ? trail : []
  for (let i = 0; i < levels.length; i++) {
    const level = levels[i] || {}
    if (Array.isArray(level.siblings) && level.siblings.length > 0) out.push(i)
    else if (level.kind === 'record' && i > 0 && (levels[i - 1] || {}).kind === 'collection') out.push(i)
  }
  return out
}

/**
 * Where picking `chosen` at level `index` goes: the chosen route, plus the deeper levels that are
 * collections, up to the first deeper record level.
 */
export function switchTarget(trail, index, chosen) {
  const base = levelSegmentsOf(chosen)
  const kept = []
  for (let j = index + 1; j < trail.length; j++) {
    if (trail[j].kind !== 'collection') break
    const parent = levelSegmentsOf(trail[j - 1].route)
    const own = levelSegmentsOf(trail[j].route)
    const extendsParent = own.length > parent.length && parent.every((s, k) => own[k] === s)
    if (!extendsParent) break
    kept.push(...own.slice(parent.length))
  }
  const query = levelQueryOf(chosen)
  return '/' + [...base, ...kept].join('/') + (query ? '?' + query : '')
}

/** The rows of a remembered page as records of the level whose record is at `levelRoute`. */
export function siblingsOf(page, levelRoute) {
  if (!page || !Array.isArray(page.ids)) return []
  const segments = levelSegmentsOf(levelRoute)
  return page.ids.map((rawId, i) => {
    const id = String(rawId)
    const own = page.routes ? page.routes[i] : null
    let route
    if (own) {
      route = levelWithQuery(own)
    } else {
      const swapped = [...segments]
      if (swapped.length === 0) swapped.push('')
      swapped[swapped.length - 1] = encodeURIComponent(id)
      route = '/' + swapped.join('/')
    }
    const label = page.labels ? page.labels[i] : undefined
    return { route, label: label === undefined || label === null || label === '' ? null : String(label), id }
  })
}

/** The switcher's list: server siblings, remembered siblings, recents — once each, filtered. */
export function switcherEntries(p) {
  const here = levelWithQuery(p.current)
  const seen = new Set()
  const out = []
  const q = String(p.query == null ? '' : p.query).trim().toLowerCase()
  const add = (route, label, id, recent) => {
    const key = levelWithQuery(route)
    if (seen.has(key)) return
    seen.add(key)
    const text = label === undefined || label === null || label === '' ? id : String(label)
    if (q && !text.toLowerCase().includes(q) && !id.toLowerCase().includes(q)) return
    out.push({ route: key, text, current: key === here, recent })
  }
  for (const d of p.declared || []) add(d.route, d.label, levelIdOfRoute(d.route), false)
  for (const s of p.siblings || []) add(s.route, s.label, s.id, false)
  for (const r of p.recents || []) add(r.route, r.label, levelIdOfRoute(r.route), true)
  return out
}

/** The recent records of a level with `visited` first (each route once, at most `max`). */
export function withRecent(recents, visited, max = LEVEL_MAX_RECENTS) {
  const key = levelWithQuery(visited.route)
  const label = visited.label === undefined || visited.label === '' ? null : visited.label
  const rest = (recents || []).filter((r) => levelWithQuery(r.route) !== key)
    .map((r) => ({ route: levelWithQuery(r.route), label: r.label === undefined || r.label === '' ? null : r.label }))
  return [{ route: key, label }, ...rest].slice(0, Math.max(0, max == null ? LEVEL_MAX_RECENTS : max))
}

/** The key a level's recents are kept under: the route of the level above it (its collection). */
export function levelKeyOf(trail, index) {
  if (index <= 0) return normalizeRoute((trail[index] && trail[index].route) || '') + '#'
  return normalizeRoute(trail[index - 1].route)
}

/** Whether the switcher has anything to offer besides the record on screen. */
export function switcherHasChoices(entries, searchable) {
  return !!searchable || (entries || []).some((e) => !e.current)
}

// ── beyond the reference: what the renderer adds around the rule ────────────────────────────────

/**
 * The list once the collection's own search ANSWERED the text typed: the answer's rows are not
 * filtered again (they ARE the answer to that text); the server's and the recent ones still are.
 * Same order and first-wins as switcherEntries.
 */
export function switcherEntriesAnswered(p) {
  const all = switcherEntries({ ...p, query: '' })
  const matching = new Set(switcherEntries(p).map((e) => e.route))
  const answered = new Set((p.siblings || []).map((s) => levelWithQuery(s.route)))
  return all.filter((e) => matching.has(e.route) || (!e.recent && answered.has(e.route)))
}

/** Whether the last level of a trail is a record (what the recents of a level remember). */
export function trailEndsOnRecord(trail) {
  const last = Array.isArray(trail) && trail.length ? trail[trail.length - 1] : null
  return !!last && (last.kind === 'record' || (Array.isArray(last.siblings) && last.siblings.length > 0))
}

/**
 * Which trail level a drawn crumb is, when the drawn trail is `crumbCount` crumbs long: the first
 * trail level may have been replaced by the menu path to it (breadcrumbs.mjs serverTrail), so the
 * crumbs before the trail's own are the menu's; the LAST of them stands for level 0. -1 = none.
 */
export function levelOfCrumb(crumbIndex, crumbCount, trailLength) {
  if (!(trailLength > 0) || crumbCount < trailLength) return -1
  const offset = crumbCount - trailLength
  const level = crumbIndex - offset
  return level >= 0 && level < trailLength ? level : -1
}
