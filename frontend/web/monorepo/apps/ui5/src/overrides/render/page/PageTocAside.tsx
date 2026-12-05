import { Tab, TabContainer } from '@ui5/webcomponents-react'
import { type TocEntry } from '@mr/page/toc'
import { tx } from '@mr/i18n/texts'

/** Fiori: the index is the object page's anchor bar, pinned with the header. */
export const TOC_IN_HEADER = true

/**
 * The index as the object page's anchor bar (Fiori): one tab per section across the top, pinned
 * with the header, the section in view selected. A tab is the section's name alone, as a Fiori
 * anchor bar draws it: with its Ctrl+Alt shortcut as additional text the inline layout merged both
 * into "Guests (Ctrl+Alt+1)" — not the section's name, and the last sections fell into the
 * overflow; the shortcuts still work (aria-keyshortcuts).
 */
export function PageTocAside({ entries, active, onJump }: { entries: TocEntry[]; active: number; onJump: (i: number) => void }) {
  return (
    <nav className="mateu-page-toc" aria-label={tx('sections')}>
      <TabContainer collapsed noAutoSelection tabLayout="Inline" overflowMode="End"
        onTabSelect={(e: CustomEvent<{ tabIndex: number }>) => onJump(e.detail.tabIndex)}>
        {entries.map((e, i) => {
          const name = e.title || tx('sectionN', { n: i + 1 })
          return (
            <Tab key={i} text={name} selected={i === active || undefined}
              aria-keyshortcuts={i < 9 ? `Control+Alt+${i + 1}` /* i18n-ok: key names */ : undefined} />
          )
        })}
      </TabContainer>
    </nav>
  )
}
