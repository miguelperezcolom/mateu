import React, { useState } from 'react'
import { Checkbox, Table, Text } from '@kit'
import { ArrowDownIcon, ArrowUpIcon } from '@kit/icons'
import { buildAggregateFooters, groupLabelColumnId, interleaveGroupRows, isGroupRow, type ListingData } from '@rn/core/listingGroups'
import { extractListing, type ColDef } from '@rn/renderer/crudListing'
import { initialSortOf, type Dict, type Row } from '@mr/listing/rows'
import { tx } from '@mr/i18n/texts'
import { columnGeometry } from './geometry'
import { linesOfRow } from './lines'
import { RowLines } from './RowLines'
import { pressRow } from './rowPress'
import { aggregatable, GroupCell, type BodyProps } from '../CrudRenderer'

/**
 * A table whose rows have more than one line (`@Line(n)` on some columns): line 1 is the table's
 * columns (sortable headers, selection, group headers, totals — what the design system's DataTable
 * does), and each record is ONE block — a <tbody> holding its line-1 row and, under it, a row whose
 * single cell spans from the first data column to the end with the record's extra lines. The rule
 * is between records, hover and selection tint the whole block (listing.css). Built from the kit's
 * Table primitives because a DataTable row cannot carry a line of its own.
 */
export function LinesTable({ m, first, extra, rows, live, cellOf, linkColumn, titleId, sort, onSort, selection, actionsOf, metadata }: BodyProps & {
  first: ColDef[]; extra: ColDef[]; actionsOf?: (r: Row) => React.ReactNode
}) {
  const listing = extractListing<ListingData>(live)
  const displayRows = interleaveGroupRows(rows, m.groupBy, listing?.groups) as Row[]
  const labelColumnId = groupLabelColumnId(m.groupBy, first.map((c) => c.fieldId))
  const lastColumnId = first[first.length - 1]?.fieldId ?? ''
  const all = [...first, ...extra]
  const footers = buildAggregateFooters(all.map(aggregatable), listing, m.groupBy)
  const metaOf = (fieldId: string) => m.columnMetas.find((cm) => String(cm['id'] ?? '') === fieldId) ?? {}
  const sorted = initialSortOf(sort, all) as { initialSortColumn?: string; initialSortDirection?: 'ASC' | 'DESC' }
  const [sortState, setSortState] = useState<{ col?: string; dir?: 'ASC' | 'DESC' }>({ col: sorted.initialSortColumn, dir: sorted.initialSortDirection })
  const keyOf = (r: Row) => String(r['__mateuRowKey'])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const keys = new Set(rows.map(keyOf))
  const selected = new Set([...picked].filter((k) => keys.has(k)))
  const select = (next: Set<string>) => {
    setPicked(next)
    selection.change(rows.filter((r) => next.has(keyOf(r))))
  }
  const allOn = rows.length > 0 && rows.every((r) => selected.has(keyOf(r)))
  const someOn = !allOn && rows.some((r) => selected.has(keyOf(r)))
  const selectable = selection.enabled
  const template = [
    ...(selectable ? ['min-content'] : []),
    ...first.map((c) => {
      const g = columnGeometry(metaOf(c.fieldId), c.dataType)
      if (g.width === 'auto') return 'auto'
      if (g.width && g.width !== 'grow' && g.width !== 'growCollapse') return g.width
      return g.minWidth ? `minmax(${g.minWidth}, 1fr)` : 'minmax(max-content, 1fr)'
    }),
    ...(actionsOf ? ['min-content'] : []),
  ].join(' ')
  // the extra lines start under the first data column (after the selection column)
  const linesColumn = selectable ? '2 / -1' : '1 / -1'
  const footerText = footers
    ? all.filter((c) => footers[c.fieldId] !== undefined).map((c, i) => (i === 0 && !c.aggregate ? footers[c.fieldId] : `${c.label}: ${footers[c.fieldId]}`)).join(' · ')
    : ''
  const padding = metadata['compact'] === true ? 'condensed' : undefined
  return (
    <div role="presentation" onClick={pressRow} style={{ gridArea: 'table', ...(m.contentHeight ? { maxHeight: m.contentHeight } : {}) }}
      className={['mateu-listing-table', 'mateu-lines-table', m.looks, m.contentHeight ? 'mateu-listing-scroll' : ''].filter(Boolean).join(' ')}>
      <Table aria-labelledby={m.title ? titleId : undefined} gridTemplateColumns={template} cellPadding={padding}>
        <Table.Head>
          <Table.Row>
            {selectable && (
              <Table.Header>
                <Checkbox checked={allOn} indeterminate={someOn} aria-label={tx('selectNamed', { name: tx('rows') })}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => select(e.target.checked ? new Set(rows.map(keyOf)) : new Set())} />
              </Table.Header>
            )}
            {first.map((col) => {
              const g = columnGeometry(metaOf(col.fieldId), col.dataType)
              const dir = sortState.col === col.fieldId ? sortState.dir : undefined
              return (
                <Table.Header key={col.fieldId} align={g.align} aria-sort={col.sortable ? (dir === 'ASC' ? 'ascending' : dir === 'DESC' ? 'descending' : 'none') : undefined}>
                  {col.sortable ? (
                    <button type="button" className="mateu-lines-sort" data-sorted={dir ? dir.toLowerCase() : 'none'}
                      onClick={() => {
                        const next: 'ASC' | 'DESC' = dir === 'ASC' ? 'DESC' : 'ASC'
                        setSortState({ col: col.fieldId, dir: next })
                        onSort(col.fieldId, next)
                      }}>
                      {col.label}
                      {dir === 'DESC' ? <ArrowDownIcon size={12} /> : <ArrowUpIcon size={12} />}
                    </button>
                  ) : col.label}
                </Table.Header>
              )
            })}
            {actionsOf && <Table.Header><span className="sr-only">{tx('actions')}</span></Table.Header>}
          </Table.Row>
        </Table.Head>
        {displayRows.map((row, i) => {
          if (isGroupRow(row)) {
            return (
              <Table.Body key={`g${String((row as unknown as Dict)['_rowNumber'] ?? i)}`} className="mateu-record mateu-group-record">
                <Table.Row>
                  {selectable && <Table.Cell />}
                  {first.map((col) => (
                    <Table.Cell key={col.fieldId}><GroupCell row={row} col={col} m={m} labelColumnId={labelColumnId} lastColumnId={lastColumnId} /></Table.Cell>
                  ))}
                  {actionsOf && <Table.Cell />}
                </Table.Row>
              </Table.Body>
            )
          }
          const key = keyOf(row)
          const on = selected.has(key)
          const lines = linesOfRow(extra, row, metaOf)
          return (
            <Table.Body key={key} className={['mateu-record', lines.length > 0 ? 'has-lines' : '', on ? 'is-selected' : ''].filter(Boolean).join(' ')}>
              <Table.Row>
                {selectable && (
                  <Table.Cell>
                    <Checkbox checked={on} aria-label={tx('selectNamed', { name: String(i + 1) })}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                        const next = new Set(selected)
                        if (e.target.checked) next.add(key)
                        else next.delete(key)
                        select(next)
                      }} />
                  </Table.Cell>
                )}
                {first.map((col) => {
                  const g = columnGeometry(metaOf(col.fieldId), col.dataType)
                  const content = g.centered ? <span className="mateu-cell-centered">{cellOf(row, col)}</span> : cellOf(row, col)
                  return <Table.Cell key={col.fieldId} scope={col === linkColumn ? 'row' : undefined} align={g.align}>{content}</Table.Cell>
                })}
                {actionsOf && <Table.Cell align="end">{actionsOf(row)}</Table.Cell>}
              </Table.Row>
              {lines.length > 0 && (
                <Table.Row className="mateu-lines-row">
                  {selectable && <Table.Cell />}
                  <Table.Cell style={{ gridColumn: linesColumn }}><RowLines lines={lines} /></Table.Cell>
                </Table.Row>
              )}
            </Table.Body>
          )
        })}
      </Table>
      {/* the totals of the whole filtered set (Crud aggregates), under the rows */}
      {footerText && <Text as="p" weight="semibold" style={{ margin: 'var(--base-size-8) var(--base-size-16) 0', textAlign: 'end' }}>{footerText}</Text>}
    </div>
  )
}
