/** The page an infinite listing asks for on reaching the end of its rows (pages from 0); null: there is no more. */
export const nextRowsPage = (listing: { infiniteScrolling?: boolean, pageNumber: number, loaded: number, totalElements: number }): number | null =>
    listing.infiniteScrolling && listing.loaded < listing.totalElements ? listing.pageNumber + 1 : null
