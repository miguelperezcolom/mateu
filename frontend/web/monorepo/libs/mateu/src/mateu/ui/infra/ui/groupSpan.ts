/**
 * Parent-span grouping (wave 1 §2; corpus conformance/client/group-span.json — this module is its
 * reference): `Crud.groupDisplay: "span"` + `groupBy` + `groupColumns`. Rows arrive flat (one per
 * child item, sorted by the group column); a row STARTS a group when it is the page's first row or
 * its key differs from the previous row's, and on the other rows every `groupColumns` cell is drawn
 * BLANK — the parent's values are shown once. No heading rows; a group's first row carries a
 * stronger top rule (not the page's first row). Blank cells keep their row's data. Pure.
 */
export interface SpanRow {
    /** this row starts a group */
    start: boolean
    /** the group columns drawn blank on this row (in `groupColumns` order) */
    blank: string[]
}

const keyOf = (row: unknown, groupBy: string): string => {
    const value = row && typeof row === 'object' ? (row as Record<string, unknown>)[groupBy] : undefined
    return value === null || value === undefined ? '' : String(value)
}

/** One entry per row: whether it starts a group and which group columns it draws blank. */
export function spanRows(rows: unknown[] | null | undefined, groupBy: string | null | undefined,
                         groupColumns: string[] | null | undefined): SpanRow[] {
    const columns = groupColumns ?? []
    let previous: string | undefined
    return (rows ?? []).map((row, index) => {
        const key = groupBy ? keyOf(row, groupBy) : String(index)
        const start = index === 0 || key !== previous
        previous = key
        return { start, blank: start ? [] : [...columns] }
    })
}

/** True when the listing draws its groups as spans (`groupDisplay: "span"` with a group column). */
export const isSpanGrouping = (listing: { groupDisplay?: string | null, groupBy?: string | null } | null | undefined): boolean =>
    listing?.groupDisplay === 'span' && !!listing.groupBy
