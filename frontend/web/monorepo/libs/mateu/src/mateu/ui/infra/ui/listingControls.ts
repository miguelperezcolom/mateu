/**
 * The listing's two controls every renderer draws the same way (corpus
 * conformance/client/listing-controls.json — this module is its reference):
 *
 * - the PAGE SIZE a search asks for: the user's pick (the listing state's `size`, from the pager's
 *   size picker or a saved view) > the URL's `size` > the declared default (CrudlDto.pageSize) >
 *   the size the last answer was served at > 10, clamped to the server's maximum;
 * - the QUICK FILTERS (FormFieldDto.mainFilter): inline fields above the grid, kept out of the
 *   smart search bar's "Filter by" panel and chips.
 *
 * Pure: no DOM, no lit. Redwood (poc/listingControls.mjs), React Native (src/core/listingControls.ts)
 * and IntelliJ (ui/ListingControls.kt) run the same corpus.
 */

/** The size of a listing that says nothing about it. */
export const PAGE_SIZE_FALLBACK = 10
/** The server's default `mateu.listing.max-page-size`: no client asks for more. */
export const MAX_PAGE_SIZE = 500
/** What the pager's size picker always offers. */
export const STANDARD_PAGE_SIZES: readonly number[] = [10, 20, 50, 100]

/** A positive integer, clamped to the maximum; anything else is no value. */
function sizeOf(value: unknown): number | undefined {
    if (value === undefined || value === null || value === '') return undefined
    const n = typeof value === 'number' ? value : Number(value)
    if (!Number.isInteger(n) || n <= 0) return undefined
    return Math.min(n, MAX_PAGE_SIZE)
}

/** A URL value counts only when it is all digits. */
function urlSizeOf(value: string | null | undefined): number | undefined {
    if (value === undefined || value === null || !/^\d+$/.test(value)) return undefined
    return sizeOf(Number(value))
}

export interface PageSizeInputs {
    /** the user's pick: the listing state's `size` */
    asked?: unknown
    /** this listing's `size` URL param, as read */
    url?: string | null
    /** the declared default (CrudlDto.pageSize) */
    declared?: unknown
    /** the size the last answer was served at (page.pageSize) */
    served?: unknown
}

/** The size a search of this listing asks for. */
export function effectivePageSize({ asked, url, declared, served }: PageSizeInputs): number {
    return sizeOf(asked) ?? urlSizeOf(url) ?? sizeOf(declared) ?? sizeOf(served) ?? PAGE_SIZE_FALLBACK
}

/** The listing's default size: the declared one, else 10. */
export function defaultPageSize(declared?: unknown): number {
    return sizeOf(declared) ?? PAGE_SIZE_FALLBACK
}

/** The picker's options: the standard ones + the declared default + the current size, ascending. */
export function pageSizeOptions(declared?: unknown, current?: unknown): number[] {
    const options = new Set<number>(STANDARD_PAGE_SIZES)
    for (const candidate of [declared, current]) {
        const n = typeof candidate === 'number' ? candidate : Number(candidate)
        if (Number.isInteger(n) && n > 0 && n <= MAX_PAGE_SIZE) options.add(n)
    }
    return [...options].sort((a, b) => a - b)
}

/** The URL's `size` for this size: only when it differs from the listing's default (else null). */
export function pageSizeUrlParam(size: unknown, declared?: unknown): string | null {
    const n = sizeOf(size)
    if (n === undefined || n === defaultPageSize(declared)) return null
    return String(n)
}

/** The bits of a filter the split reads (FormField on the wire). */
export interface QuickFilterField {
    fieldId: string
    mainFilter?: boolean
    stereotype?: string
}

export function isRangeFilter(field: QuickFilterField): boolean {
    return field.stereotype === 'dateRange' || field.stereotype === 'numberRange'
}

/** The state keys a filter keeps its value under (a range: `<id>_from`, `<id>_to`). */
export function filterKeys(field: QuickFilterField): string[] {
    return isRangeFilter(field) ? [`${field.fieldId}_from`, `${field.fieldId}_to`] : [field.fieldId]
}

function hasValue(value: unknown): boolean {
    if (value === undefined || value === null || value === '') return false
    if (typeof value === 'number' && Number.isNaN(value)) return false
    if (Array.isArray(value)) return value.length > 0
    return true
}

/** True when the filter carries a condition in `state`. */
export function isFilterSet(field: QuickFilterField, state: Record<string, unknown> | undefined): boolean {
    return filterKeys(field).some(key => hasValue(state?.[key]))
}

export interface QuickFilterSplit<F extends QuickFilterField> {
    /** quick filters, drawn inline above the grid (declaration order) */
    inline: F[]
    /** the state keys the inline fields write */
    inlineKeys: string[]
    /** the rest, offered in the "Filter by" panel (declaration order) */
    panel: F[]
    /** the panel filters that carry a condition: the chips (quick filters draw none) */
    chips: F[]
}

/** Splits a listing's filters into the quick (inline) ones and the panel's. */
export function splitQuickFilters<F extends QuickFilterField>(filters: readonly F[] | undefined,
                                                              state?: Record<string, unknown>): QuickFilterSplit<F> {
    const inline = (filters ?? []).filter(f => f.mainFilter === true)
    const panel = (filters ?? []).filter(f => f.mainFilter !== true)
    return {
        inline,
        inlineKeys: inline.flatMap(filterKeys),
        panel,
        chips: panel.filter(f => isFilterSet(f, state)),
    }
}
