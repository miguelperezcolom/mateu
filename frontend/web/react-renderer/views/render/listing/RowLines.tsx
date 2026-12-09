import React from 'react'
import { linePairTitle, type LinePair } from './lines'

/**
 * The extra lines of one row (`@Line(n)`, n > 1): each line its «Label: value» pairs — muted,
 * smaller, a long value cut with an ellipsis and its whole pair as the tooltip. Drawn by the
 * renderer's table in the row's own block (no rule between the row's lines).
 */
export function RowLines<T>({ lines }: { lines: LinePair<T>[][] }) {
  if (lines.length === 0) return null
  return (
    <div className="mateu-row-lines">
      {lines.map((line, i) => (
        <div className="mateu-row-line" key={i}>
          {line.map((p) => (
            <span className="mateu-row-line__pair" key={p.id} data-column={p.id} title={linePairTitle(p)}>
              {p.label && <span className="mateu-row-line__label">{p.label}:</span>}
              <span className="mateu-row-line__value">{p.text}</span>
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}
