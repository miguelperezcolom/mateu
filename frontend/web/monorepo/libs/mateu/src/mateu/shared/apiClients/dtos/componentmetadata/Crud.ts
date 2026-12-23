import Component from "@mateu/shared/apiClients/dtos/Component";
import Table from "@mateu/shared/apiClients/dtos/componentmetadata/Table";
import Button from "@mateu/shared/apiClients/dtos/componentmetadata/Button.ts";
import FormField from "@mateu/shared/apiClients/dtos/componentmetadata/FormField.ts";
import RestDataSource from "@mateu/shared/apiClients/dtos/componentmetadata/RestDataSource.ts";
import type { ToneRule } from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn.ts";

export default interface Crud extends Table {

    crudlType: string
    id: string
    title: string
    subtitle: string
    searchable: boolean
    filters: FormField[]
    toolbar: Button[]
    /** Draw the toolbar actions that need a selection in a BULK BAR above the rows, shown while
     * rows are selected, instead of in the toolbar (design/backoffice-components.md §4). */
    bulkBar?: boolean
    clientSidePagination: boolean
    searchOnEnter: boolean
    autoFocusOnSearchText: boolean
    initialPage: number
    filtersLayout: 'auto' | 'inline' | 'popover' | 'drawer' | 'dialog'
    gridLayout: 'auto' | 'table' | 'list' | 'cards' | 'masterDetail' | 'tree'
    /** The layouts the USER may switch the rows between (gridLayout is the default); absent = no switcher. */
    gridLayouts?: Array<'table' | 'list' | 'cards' | 'masterDetail'>
    /** Row field id the listing is grouped by; rows arrive pre-sorted so groups are contiguous. */
    groupBy?: string
    // the row field whose value tones the whole row (@RowStatus): success | warning | danger | info | neutral
    rowStatusField?: string | null
    /** Row tone rules (@ToneWhen on the row class): the first whose expression holds for the row
     *  (evaluated with the row in scope as `row`) tones the whole row; see toneRules.ts. */
    rowToneWhen?: ToneRule[] | null
    /** `"span"` (@GroupBy(display = SPAN)): no group heading rows — the `groupColumns` cells are drawn
     *  once per group (blank on the rows that do not start one); absent = group heading rows. */
    groupDisplay?: 'span' | null
    /** With `groupDisplay: "span"`: the parent's columns, drawn once per group. */
    groupColumns?: string[] | null
    /** Where the summary band (ListingData.summary) is drawn: `"bottom"` = under the grid; absent = above it. */
    summaryPosition?: 'bottom' | null
    /** @DragRows: rows can be dragged onto a DropZone accepting this type */
    dragType?: string | null
    /** @GroupAction buttons rendered on every group header row (actionId = listing method name). */
    groupActions?: Button[]
    /** @RestListing: rows fetched CLIENT-SIDE from an arbitrary REST endpoint instead of the
     *  server `search` action. Each JSON item maps to a row keyed by column id. */
    rowsSource?: RestDataSource
    /** Shown in place of the results until the first search has run (the Redwood smart filter
     *  search `dashboard` slot). */
    preSearch?: Component[] | null

}