import { Page } from "@mateu/shared/apiClients/dtos/Page";

/**
 * Per-group summary the server sends next to the page when the listing is grouped
 * (`Crud.groupBy`): one entry per group, in listing order, with the aggregates of each
 * aggregated column over the WHOLE filtered set of that group (not just the current page).
 */
export interface GroupSummary {
    value: string
    count: number
    aggregates: Record<string, number>
    /** Ids of the @GroupAction buttons this group must NOT show (absent = all visible). */
    hiddenActions?: string[]
}

/**
 * The listing/search result envelope the crud stores as its rows source (`data[crudId]`
 * in the search response). `aggregates` carries the totals of each aggregated column
 * (`GridColumn.aggregate`) over the WHOLE filtered set; `groups` the per-group summaries.
 */
export interface ListingData {
    page?: Page
    /** What an empty result says (`ListingData.emptyStateMessage` on the server); null = the default. */
    emptyStateMessage?: string | null
    aggregates?: Record<string, number>
    groups?: GroupSummary[]
    /** The always-visible summary band (@Summary / Listing.summary): computed with every search,
     *  so it follows the filters; absent = no band. */
    summary?: ListingSummaryBand | null
}

/** The summary band of a search answer: one line per key (e.g. per currency). */
export interface ListingSummaryBand {
    lines: SummaryLine[]
}

/** A line of the band; no `label` = a single totals line. */
export interface SummaryLine {
    label?: string | null
    values: SummaryValue[]
}

/** «Label value» — `dataType` money | integer | number; `value` absent = no value ("—"). */
export interface SummaryValue {
    label: string
    value?: number | null
    dataType: string
    tone?: string | null
}
