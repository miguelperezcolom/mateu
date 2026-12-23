import { useRef } from 'react'
import { Stack, TextInput } from '@kit'
import { SearchIcon } from '@kit/icons'
import { splitFilters } from '@rn/core/listingControls'
import { useController } from '@mr/render/ViewHost'
import { type Dict, type Row } from '@mr/listing/rows'
import { FilterPanel, QuickFilters, activeIn } from './listing/filters'
import { SavedViews } from './listing/SavedViews'
import { ColumnChooser, useColumnPrefs } from './listing/ColumnChooser'
import { Model, Listing, useAutoFocus, useDebounced } from './CrudRenderer'
import { tx } from '@mr/i18n/texts'
import { layoutValuesOf } from '@infra/savedViewsStore.ts'
import { gridLayoutForView } from '@mr/listing/gridLayout'
import { GridLayoutSwitcher } from './listing/GridLayoutSwitcher'
// Split out of CrudRenderer.tsx: a design system with its own markup for it overrides only this file.

/** Above the rows: the search box, Filter, saved views, View as and Columns, in a row of their own (the
 *  listing's own actions sit beside its title — ListingButtons). */
export function ListingActions({ m, listing, scope, columnPrefs }: {
  m: Model; listing: Listing; scope: string; columnPrefs: ReturnType<typeof useColumnPrefs>; state: Dict; selected: Row[]
  /** The title's id and the row count (a design system whose toolbar carries the title uses them). */
  titleId?: string; total?: number
}) {
  const controller = useController()
  const offersViews = (m.searchable || m.filters.length > 0) && !controller.windowless
  const tableLike = m.layout !== 'tree' && !m.navigation && m.defs.length > 1
  const switches = listing.gridLayout.offered.length > 1
  if (!offersViews && !tableLike && !switches && !m.searchable && !m.filters.length) return null
  return (
    <Stack direction="horizontal" gap="condensed" wrap="wrap" align="center" className="mateu-listing-search">
      <ListingSearch m={m} listing={listing} scope={scope} offersViews={offersViews} columnPrefs={columnPrefs} />
      <ListingLayoutSwitcher listing={listing} />
      {tableLike && <ColumnChooser defs={m.defs} prefs={columnPrefs.prefs} onChange={columnPrefs.update} />}
    </Stack>
  )
}

/**
 * The search box, Filter and saved views: what every design system puts above a listing's rows the
 * same way (its own toolbar arranges them; this part is shared — ListingToolbar overrides keep it).
 */
export function ListingSearch({ m, listing, scope, offersViews, columnPrefs }: { m: Model; listing: Listing; scope: string; offersViews: boolean; columnPrefs?: ReturnType<typeof useColumnPrefs> }) {
  const searchBox = useRef<HTMLInputElement>(null)
  useAutoFocus(m.autoFocus && m.searchable, searchBox)
  const typed = useDebounced((text: string) => listing.search(listing.filterValues, text), 300)
  // quick filters (mainFilter) inline with their Search; the panel offers the rest
  const { inline: quick, panel } = splitFilters(m.filters)
  // a view keeps the conditions AND the layout: sort, columns (order + hidden), page size, result view
  const viewValues: Dict = {
    ...(listing.searchText ? { searchText: listing.searchText } : {}), ...listing.filterValues,
    ...layoutValuesOf({
      sort: ((listing.initialSort as Array<{ fieldId?: string; field?: string; direction: string }> | undefined) ?? [])
        .map((x) => ({ fieldId: String(x.fieldId ?? x.field ?? ''), direction: x.direction })),
      columnOrder: columnPrefs?.prefs?.order, hiddenColumns: columnPrefs?.prefs?.hidden,
      pageSize: listing.pageSize as number | undefined,
      gridLayout: gridLayoutForView(listing.gridLayout, listing.gridLayout.active),
    }, m.pageSize, listing.gridLayout.wireDefault),
  }
  return (
    <>
      {m.searchable && (
        <form role="search" onSubmit={(e) => { e.preventDefault(); listing.search() }}>
          <TextInput
            ref={searchBox}
            leadingVisual={SearchIcon}
            aria-label={tx('searchNamed', { name: m.title || tx('theList') })}
            placeholder={tx('search')}
            value={listing.searchText}
            onChange={(e) => {
              listing.setSearchText(e.target.value)
              if (m.searchAsYouType) typed(e.target.value)
            }}
          />
        </form>
      )}
      <QuickFilters filters={quick} values={listing.filterValues} set={listing.setFilterValue} onSearch={() => listing.search()} />
      {panel.length > 0 && <FilterPanel filters={panel} values={listing.filterValues} onApply={listing.setFilters} active={activeIn(panel, listing.filterValues)} />}
      {offersViews && <SavedViews scope={scope} values={viewValues} onApply={(values, name) => listing.applyView(values, name, columnPrefs)} />}
    </>
  )
}

/** View as (gridLayouts): the listing's result views, when it offers two or more (ListingToolbar overrides keep it). */
export function ListingLayoutSwitcher({ listing }: { listing: Listing }) {
  const g = listing.gridLayout
  return <GridLayoutSwitcher offered={g.offered} active={g.active} onChoose={g.choose} />
}
