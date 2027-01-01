import React, { useState } from 'react'
import { Button, Text } from '@kit'
import { Table as Ui5Table, TableCell, TableGrowing, TableHeaderCell, TableHeaderRow, TableRow, TableSelectionMulti } from '@ui5/webcomponents-react'
import { buildAggregateFooters, groupLabelColumnId, interleaveGroupRows, isGroupRow, type ListingData } from '@rn/core/listingGroups'
import { emptyMessageOf, extractListing, pagingOf } from '@rn/renderer/crudListing'
import { initialSortOf, type Dict, type Row } from '@mr/listing/rows'
import { columnGeometry } from '@mr/views/render/listing/geometry'
import { aggregatable, BodyProps, GroupCell } from '@mr/views/render/CrudRenderer'
import { linesOfRow, splitDefs } from '@mr/views/render/listing/lines'
import { RowLines } from '@mr/views/render/listing/RowLines'

import { tx } from '@mr/i18n/texts'
import { useEndReached } from '@mr/views/render/ListingPager'
import { nextRowsPage } from '@infra/ui/infiniteRows.ts'
/**
 * A table: Fiori's responsive table (ui5-table) — sortable column headers, the multi-selection
 * feature, group header rows (and their actions), the totals under it and growing with "More".
 */
export function ListingTable({ m, defs: allDefs, rows, live, cellOf, titleId, sort, onSort, selection, actionsOf, metadata, opensRow, openRow, onMore }: BodyProps & { actionsOf?: (r: Row) => React.ReactNode }) {
  const metaOf = (fieldId: string) => m.columnMetas.find((cm) => String(cm['id'] ?? '') === fieldId) ?? {}
  // @Line: line 1 is the table's columns; lines 2+ are one more cell of the row, spanning from the
  // first data column to the end on a grid row of its own (as Fiori's own pop-in does)
  const { first: defs, extra } = splitDefs(allDefs, metaOf)
  const listing = extractListing<ListingData>(live)
  const paging = pagingOf(live)
  const displayRows = interleaveGroupRows(rows, m.groupBy, listing?.groups) as Row[]
  const labelColumnId = groupLabelColumnId(m.groupBy, defs.map((c) => c.fieldId))
  const lastColumnId = defs[defs.length - 1]?.fieldId ?? ''
  const footers = buildAggregateFooters(allDefs.map(aggregatable), listing, m.groupBy)
  const sorted = initialSortOf(sort, defs) as { initialSortColumn?: string; initialSortDirection?: 'ASC' | 'DESC' }
  const [sortState, setSortState] = useState<{ col?: string; dir?: 'ASC' | 'DESC' }>({ col: sorted.initialSortColumn, dir: sorted.initialSortDirection })
  const keyOf = (r: Row) => String(isGroupRow(r) ? `g:${(r as unknown as Dict)['_rowNumber']}` : r['__mateuRowKey'])
  const selectedKeys = selection.rows.map((r) => rows.find((x) => String(x['id'] ?? '') === String(r['id'] ?? '') && String(r['id'] ?? '') !== '')).filter(Boolean).map((r) => keyOf(r!)).join(' ')
  const footerText = footers
    ? allDefs.filter((c) => footers[c.fieldId] !== undefined).map((c, i) => (i === 0 && !c.aggregate ? footers[c.fieldId] : `${c.label}: ${footers[c.fieldId]}`)).join(' · ')
    : ''
  const more = paging.totalElements > rows.length && paging.pageSize > 0
  // infiniteScrolling: reaching the end asks for the next page; the "Show more" stays for the keyboard
  const end = useEndReached(nextRowsPage({ infiniteScrolling: m.infinite, pageNumber: paging.pageNumber, loaded: rows.length, totalElements: paging.totalElements }), () => onMore(paging.pageNumber + 1))
  return (
    <div className={['mateu-listing-table', m.looks, m.contentHeight ? 'mateu-listing-scroll' : ''].filter(Boolean).join(' ')} style={m.contentHeight ? { maxHeight: m.contentHeight } : undefined}>
      <Ui5Table
        accessibleNameRef={m.title ? titleId : undefined}
        overflowMode="Popin"
        alternateRowColors={metadata['rowStripes'] === true || undefined}
        className={metadata['compact'] === true ? 'mateu-compact-table' : undefined}
        onRowClick={(e: CustomEvent<{ row: HTMLElement }>) => {
          const row = displayRows.find((r) => keyOf(r) === e.detail.row.getAttribute('row-key'))
          if (row && !isGroupRow(row) && opensRow(row)) openRow(row)
        }}
        features={(
          <>
            {selection.enabled && (
              <TableSelectionMulti slot="features" selected={selectedKeys}
                onChange={(e: Event) => {
                  const keys = new Set(String((e.target as unknown as { selected?: string }).selected ?? '').split(' ').filter(Boolean))
                  selection.change(rows.filter((r) => keys.has(keyOf(r))))
                }} />
            )}
            {more && (
              <TableGrowing slot="features" mode="Button" text={tx('showMore')} subtext={`[${rows.length}/${paging.totalElements}]`}
                onLoadMore={() => onMore(paging.pageNumber + 1)} />
            )}
          </>
        )}
        headerRow={(
          <TableHeaderRow slot="headerRow" sticky>
            {defs.map((col) => {
              const g = columnGeometry(metaOf(col.fieldId), col.dataType)
              const dir = sortState.col === col.fieldId ? sortState.dir : undefined
              // @Frozen (3.4): Fiori's responsive table never scrolls sideways — what does not fit
              // pops in under the row — so "stays in view" is importance: a frozen column is the
              // last to leave the row for the pop-in area
              const frozen = metaOf(col.fieldId)['frozen'] === true || metaOf(col.fieldId)['frozenToEnd'] === true
              return (
                <TableHeaderCell key={col.fieldId} importance={frozen ? 1 : undefined} width={g.width === 'grow' || g.width === 'growCollapse' ? undefined : g.width} minWidth={g.minWidth}
                  horizontalAlign={g.centered ? 'Center' : g.align === 'end' ? 'End' : 'Start'}
                  sortIndicator={dir === 'ASC' ? 'Ascending' : dir === 'DESC' ? 'Descending' : 'None'}
                  interactive={col.sortable || undefined}
                  onClick={col.sortable ? () => {
                    const next: 'ASC' | 'DESC' = dir === 'ASC' ? 'DESC' : 'ASC'
                    setSortState({ col: col.fieldId, dir: next })
                    onSort(col.fieldId, next)
                  } : undefined}
                  aria-sort={dir === 'ASC' ? 'ascending' : dir === 'DESC' ? 'descending' : undefined}>
                  {col.label}
                </TableHeaderCell>
              )
            })}
            {actionsOf && <TableHeaderCell width="auto" horizontalAlign="End"><span className="sr-only">{tx('actions')}</span></TableHeaderCell>}
          </TableHeaderRow>
        )}
        noData={<div slot="noData">{emptyMessageOf(live, metadata, tx('noData'))}</div>}
      >
        {displayRows.map((row) => {
          const group = isGroupRow(row)
          const lines = group ? [] : linesOfRow(extra, row, metaOf)
          return (
            <TableRow key={keyOf(row)} rowKey={keyOf(row)} interactive={(!group && opensRow(row)) || undefined}
              className={[group ? 'mateu-group-row' : '', lines.length > 0 ? 'mateu-row-has-lines' : ''].filter(Boolean).join(' ') || undefined}>
              {defs.map((col) => {
                const g = columnGeometry(metaOf(col.fieldId), col.dataType)
                return (
                  <TableCell key={col.fieldId} horizontalAlign={g.centered ? 'Center' : g.align === 'end' ? 'End' : 'Start'}>
                    {group ? <GroupCell row={row} col={col} m={m} labelColumnId={labelColumnId} lastColumnId={lastColumnId} /> : cellOf(row, col)}
                  </TableCell>
                )
              })}
              {actionsOf && <TableCell horizontalAlign="End">{group ? null : actionsOf(row)}</TableCell>}
              {lines.length > 0 && (
                <TableCell className="mateu-row-lines-cell" style={{ gridColumn: selection.enabled ? '2 / -1' : '1 / -1', gridRow: 2 }}>
                  <RowLines lines={lines} />
                </TableCell>
              )}
            </TableRow>
          )
        })}
      </Ui5Table>
      {m.infinite && <div ref={end} />}
      {/* the totals of the whole filtered set (Crud aggregates), under the rows */}
      {footerText && <Text as="p" weight="semibold" className="mateu-listing-totals">{footerText}</Text>}
    </div>
  )
}
