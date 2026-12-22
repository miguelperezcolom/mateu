// Two listing controls every renderer draws the same way (conformance/client/listing-controls.json,
// run by test-conformance.mjs): the PAGE SIZE a search asks for and the QUICK FILTERS.
// Pure (no imports, no DOM): it falls into the bridge's shared scope (make-amd.mjs), before the
// core pieces that use it. The reference is libs/mateu listingControls.ts.
//
// Page size: the user's pick (the pager's size picker, a saved view, the URL's ?size=) > the
// listing's declared default (CrudlDto.pageSize ← @PageSize / PageSizeSupplier / fluent+YAML
// pageSize) > the size the last answer was served at > 10. The URL carries `size` only when it
// differs from the listing's default.
//
// Quick filters: a filter with `mainFilter` is drawn as an inline field above the table, with one
// Search button; it is kept out of the "Filter by" panel and draws no chip.

export const LISTING_PAGE_SIZE_FALLBACK = 10
export const LISTING_PAGE_SIZE_MAX = 500
export const STANDARD_PAGE_SIZES = [10, 20, 50, 100]

const positiveIntOf = (v) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0)
const urlSizeOf = (v) => (v != null && /^\d+$/.test(String(v)) ? positiveIntOf(parseInt(String(v), 10)) : 0)

/**
 * The size a search asks for: `asked` (the user's pick) > `url` (the URL's raw `size` value) >
 * `declared` (CrudlDto.pageSize) > `served` (page.pageSize of the last answer) > 10, clamped to `max`.
 */
export function effectivePageSize({ asked, url, declared, served, max } = {}) {
  const cap = positiveIntOf(max) || LISTING_PAGE_SIZE_MAX
  const size = positiveIntOf(asked) || urlSizeOf(url) || positiveIntOf(declared) || positiveIntOf(served)
    || LISTING_PAGE_SIZE_FALLBACK
  return Math.min(size, cap)
}

/** The listing's default size: the declared one, else 10. */
export function defaultPageSizeOf(declared) {
  return positiveIntOf(declared) || LISTING_PAGE_SIZE_FALLBACK
}

/** What the pager's size picker offers: the standard sizes + the declared default + the current
 *  size, each once, ascending, none above `max`. */
export function pageSizeOptionsOf({ declared, current, max } = {}) {
  const cap = positiveIntOf(max) || LISTING_PAGE_SIZE_MAX
  const all = STANDARD_PAGE_SIZES.concat([positiveIntOf(declared), positiveIntOf(current)])
    .filter((n) => n > 0 && n <= cap)
  return [...new Set(all)].sort((a, b) => a - b)
}

/** The URL's `size` value for a listing at `size`: null when it is the listing's default (a link to
 *  a listing at its default size stays clean). */
export function pageSizeUrlParamOf(size, declared) {
  const n = positiveIntOf(size)
  return !n || n === defaultPageSizeOf(declared) ? null : String(n)
}

/** The URL's raw `size` value read as a pick: a positive all-digits integer, else 0 (no pick). */
export function pageSizeOfUrlValue(value) {
  return Math.min(urlSizeOf(value), LISTING_PAGE_SIZE_MAX)
}

// The user's pick for the listing on screen: set by the pager's picker, a saved view or the URL a
// navigation lands on (onMateuNavigate), forgotten by a navigation that names no size.
let listingSizePick = 0
export function pickListingPageSize(size) {
  listingSizePick = Math.min(positiveIntOf(Number(size)), LISTING_PAGE_SIZE_MAX)
  return listingSizePick
}
export function pickedListingPageSize() { return listingSizePick }

// ── quick filters ────────────────────────────────────────────────────────────────────────────────

const quickFilterIdOf = (f) => (f && f.fieldId) || ''
const isRangeFilter = (f) => !!f && (f.isRange || f.stereotype === 'dateRange' || f.stereotype === 'numberRange')
const blankFilterValue = (v) => v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '')

/** A filter drawn inline above the table (FormFieldDto.mainFilter). Works on the wire's FormField
 *  and on the projected filter descriptor alike. */
export function isQuickFilter(f) {
  return !!f && f.mainFilter === true
}

/** The state keys a filter reads: `<id>_from`/`<id>_to` for a range, else its id. */
export function filterStateKeysOf(f) {
  const id = quickFilterIdOf(f)
  if (!id) return []
  return isRangeFilter(f) ? [id + '_from', id + '_to'] : [id]
}

/** Whether a filter has a value in the state (a range: either end). */
export function filterAppliedIn(f, state) {
  const s = state || {}
  return filterStateKeysOf(f).some((k) => !blankFilterValue(s[k]))
}

/**
 * The listing's filters split as the bar draws them: `inline` (the quick filters, in declaration
 * order), `panel` (the rest, the "Filter by" panel), `inlineKeys` (the state keys the inline fields
 * write) and `chips` (the panel filters applied in `state` — a quick filter never draws one).
 */
export function quickFiltersSplitOf(filters, state) {
  const all = (filters || []).filter((f) => quickFilterIdOf(f))
  const inline = all.filter(isQuickFilter)
  const panel = all.filter((f) => !isQuickFilter(f))
  return {
    inline,
    panel,
    inlineKeys: inline.flatMap(filterStateKeysOf),
    chips: panel.filter((f) => filterAppliedIn(f, state)),
  }
}

// The filter values the rows on screen were searched with: noted by a search and by a navigation
// (runMateuSearch, onMateuNavigate) before the listing is projected.
let appliedFilterValues = {}
export function noteAppliedFilters(values) { appliedFilterValues = Object.assign({}, values || {}) }

/**
 * The quick filters declared to fold (`foldsToChip`: @MainFilter(foldsToChip = true)) are fields
 * BEFORE a search and chips afterwards: once a search applied any of them, all of them move to the
 * smart search — the applied ones as chips, the rest among its suggestions — and leave their room to
 * the rows; with none applied they are fields again. By what was SEARCHED, not by what is being
 * typed: a field must not vanish under the user's hands. Every other filter comes back untouched.
 */
export function foldedFiltersOf(filters, applied = appliedFilterValues) {
  const folds = (f) => isQuickFilter(f) && f.foldsToChip === true
  if (!(filters || []).some((f) => folds(f) && filterAppliedIn(f, applied))) return filters || []
  return filters.map((f) => (folds(f) ? Object.assign({}, f, { mainFilter: false }) : f))
}

/** The filter values with every quick filter's keys cleared (the bar's clear-all). */
export function withoutQuickFilterValues(values, quickFilters) {
  const out = Object.assign({}, values || {})
  for (const f of quickFilters || []) for (const k of filterStateKeysOf(f)) delete out[k]
  return out
}

/** The quick filters' values out of a filter-value map (what the panel's own changes must keep). */
export function quickFilterValuesOf(values, quickFilters) {
  const v = values || {}
  const out = {}
  for (const f of quickFilters || []) for (const k of filterStateKeysOf(f)) if (!blankFilterValue(v[k])) out[k] = v[k]
  return out
}
