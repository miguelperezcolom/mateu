import React from 'react'
import { summaryValueLabel, type SummaryLine } from '@rn/core/listingSummary'
import { tx } from '@mr/i18n/texts'

/**
 * The summary band of a listing (wave 1 §3): one line per `summary.lines` of the search answer — the
 * line's label emphasised, then each value as «Label value» joined by " · " — light and muted, above
 * the rows (or under them with `summaryPosition: "bottom"`). A group named "Summary"; NOT a live
 * region (it changes with every search and would talk over the results).
 */
export function SummaryBand({ lines, bottom }: { lines: SummaryLine[]; bottom?: boolean }) {
  if (lines.length === 0) return null
  return (
    <div role="group" aria-label={tx('summary')} className={'mateu-summary-band' + (bottom ? ' mateu-summary-band--bottom' : '')}>
      {lines.map((line, i) => (
        <div key={i} className="mateu-summary-line">
          {line.label && <span className="mateu-summary-line__label">{line.label}</span>}
          {line.values.map((v, j) => (
            <React.Fragment key={j}>
              {j > 0 && <span className="mateu-summary-sep" aria-hidden> · </span>}
              <span className="mateu-summary-value" title={summaryValueLabel(v)}>
                {v.label && <span className="mateu-summary-value__label">{v.label} </span>}
                <span className="mateu-summary-value__text" data-tone={v.tone ?? undefined}>{v.text}</span>
              </span>
            </React.Fragment>
          ))}
        </div>
      ))}
    </div>
  )
}
