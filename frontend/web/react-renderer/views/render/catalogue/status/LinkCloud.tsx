import React, { useState } from 'react'
import { Heading, Link, Text, ToggleSwitch } from '@kit'
import { cloudColumnsFor, cloudHeading, linkCloudView, type LinkCloudMeta } from '@rn/renderer/linkCloud'
import { useController } from '@mr/render/ViewHost'
import { type CatalogueProps } from './common'
import { tx } from '@mr/i18n/texts'

// Split out like Directory.tsx: a design system with its own markup for it overrides only this file.

/**
 * The INLINE action panel (`ActionPanel` with `inline: true`): the link cloud of a record page —
 * a <nav> with one block per category (heading + list) in up to `columns` columns (fewer on
 * narrow screens, CSS), populated links first and bold with their count, empty ones dimmed,
 * "Show more" and the "Hide empty" switch. A link runs its action like the overlay's items.
 */
export function LinkCloud({ metadata: m, component }: CatalogueProps) {
  const controller = useController()
  const meta = m as unknown as LinkCloudMeta
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [hide, setHide] = useState(false)
  const blocks = linkCloudView(meta, { expanded, hideEmpty: hide })
  const heading = cloudHeading(meta)
  const id = `mateu-lc-${String((component as { id?: unknown })?.id ?? 'related').replace(/[^A-Za-z0-9_-]/g, '_')}`
  return (
    <nav className="mateu-lc" aria-label={heading || tx('relatedLinks')}
      style={{ ['--mateu-link-cloud-columns' as string]: String(cloudColumnsFor(meta)) } as React.CSSProperties}>
      {(heading || meta.hideUnpopulatedToggle) && (
        <div className="mateu-lc-head">
          {heading ? <Heading as="h2" className="mateu-st-h">{heading}</Heading> : <span />}
          {meta.hideUnpopulatedToggle && (
            <div className="mateu-st-row">
              <ToggleSwitch size="small" checked={hide} onClick={() => setHide(!hide)} aria-labelledby={`${id}-hide`} />
              <Text id={`${id}-hide`} size="small">{tx('hideEmpty')}</Text>
            </div>
          )}
        </div>
      )}
      <div className="mateu-lc-blocks">
        {blocks.map((b) => (
          <section key={b.index} aria-labelledby={`${id}-h${b.index}`}>
            <Heading as="h3" id={`${id}-h${b.index}`} className="mateu-lc-title">{b.title}</Heading>
            <ul className="mateu-lc-list">
              {b.links.map((l, i) => (
                <li key={i} className={l.populated ? 'mateu-lc-populated' : 'mateu-lc-empty'}>
                  {l.disabled
                    ? <span className="mateu-lc-disabled" aria-disabled="true">{l.label}</span>
                    : (
                      <Link as="button" type="button" onClick={() => void controller.runAction(l.actionId, l.parameters)}>
                        {l.label}
                        {l.countText && <span className="mateu-lc-count"><span className="mateu-lc-sr">(</span>{l.countText}<span className="mateu-lc-sr">)</span></span>}
                      </Link>
                    )}
                </li>
              ))}
            </ul>
            {b.hiddenCount > 0 && (
              <Link as="button" type="button" className="mateu-lc-more" onClick={() => setExpanded(new Set([...expanded, b.index]))}>
                {tx('showMore')} ({b.hiddenCount})
              </Link>
            )}
          </section>
        ))}
      </div>
    </nav>
  )
}
