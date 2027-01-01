import React from 'react'
import { Text } from '@kit'
import { type ColDef } from '@rn/renderer/crudListing'
import { type Row } from '@mr/listing/rows'
import { linesOfRow } from './lines'
import { RowLines } from './RowLines'
import { RowPick, type Pick } from './RowPick'
import { rowCellText } from '@rn/renderer/cellText'

type Meta = Record<string, unknown>

/**
 * A multi-line listing (`@Line(n)`) on a narrow screen: a card list built from the same declaration —
 * line 1 is the card's main fields (the first as its title, the rest under it), lines 2+ its
 * «Label: value» pairs. The cells are the table's own (cellOf), so icons, tones, the row's link and
 * the row's look are the same.
 */
export function LinesCards({ rows, first, extra, cellOf, metaOf, actionsOf, pick }: {
  pick?: Pick
  rows: Row[]; first: ColDef[]; extra: ColDef[]
  cellOf: (r: Row, c: ColDef) => React.ReactNode
  metaOf: (fieldId: string) => Meta | undefined
  actionsOf?: (r: Row) => React.ReactNode
}) {
  const [head, ...rest] = first
  return (
    <ul className="mateu-lines-cards" style={{ gridArea: 'table' }}>
      {rows.map((row) => (
        <li key={String(row['__mateuRowKey'])} className="mateu-record mateu-lines-card">
          <div className="mateu-lines-card__main">
            {pick && <RowPick pick={pick} row={row} name={head ? rowCellText(row, head) : ''} />}
            {head && <Text weight="semibold" className="mateu-lines-card__title">{cellOf(row, head)}</Text>}
            {actionsOf && <span className="mateu-lines-card__actions">{actionsOf(row)}</span>}
          </div>
          {rest.length > 0 && (
            <div className="mateu-lines-card__fields">
              {rest.map((c) => <span key={c.fieldId} className="mateu-lines-card__field">{cellOf(row, c)}</span>)}
            </div>
          )}
          <RowLines lines={linesOfRow(extra, row, metaOf)} />
        </li>
      ))}
    </ul>
  )
}
