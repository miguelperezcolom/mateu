/**
 * A listing that does not say its layout is a table, and on a phone a table pushes columns off the
 * screen: there its rows are drawn as cards. One that needs its columns (cells edited in place,
 * totals, groups, a detail under the row) keeps the table, as does one that declares `table`.
 */
type ColumnLike = { id?: string, editable?: boolean, aggregate?: string | null, sortable?: boolean, sortingProperty?: string | null, label?: string | null }
type ListingLike = { groupBy?: string | null, groupDisplay?: string | null, summaryPosition?: string | null, detailPath?: string | null }

/** The width of window below which an undeclared listing is cards (not a narrow column on a desk). */
export const PHONE_MEDIA = '(max-width: 640px)'

export const onAPhone = () => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_MEDIA).matches

export const needsItsColumns = (listing: ListingLike, columns: ColumnLike[]): boolean =>
    !!(listing.groupBy || listing.groupDisplay || listing.summaryPosition || listing.detailPath)
    || columns.some(c => c.editable || c.aggregate)

export type SortChoice = { value: string, label: string, fieldId: string, direction: 'ascending' | 'descending' }

/** What cards can be ordered by: a table's sortable headers, which cards do not have. */
export const sortChoices = (columns: ColumnLike[], labelOf: (c: ColumnLike) => string): SortChoice[] =>
    columns.filter(c => c.sortable && (c.sortingProperty || c.id)).flatMap(c => {
        const fieldId = (c.sortingProperty || c.id) as string
        return (['ascending', 'descending'] as const).map(direction => ({
            value: `${fieldId}:${direction}`,
            label: `${labelOf(c)} ${direction === 'ascending' ? '↑' : '↓'}`,
            fieldId,
            direction,
        }))
    })
