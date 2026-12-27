import React, { useEffect, useRef } from 'react'
import { UnderlineNav } from '@kit'
import { interpolate } from '@rn/core/expressions'
import { splitSections } from '@rn/core/pageSections'
import { tx } from '@mr/i18n/texts'
import { useHeaderPress } from './HeaderButtons'

type Dict = Record<string, unknown>
type Ctx = { state: Dict; data?: unknown; appState?: unknown }

// the part just chosen: the answer draws the page anew, and the tab pressed must keep the focus
let chosen: unknown

/** The page's parts (a MasterDetailView's) as the design system's tabs, over the content they change. */
export function SectionTabs({ toolbar, label, ctx }: { toolbar: Dict[]; label: string; ctx: Ctx }) {
  const press = useHeaderPress(ctx)
  const { sections, selected } = splitSections(toolbar)
  const ref = useRef<HTMLDivElement>(null)
  const current = sections[selected]?.['actionId']
  useEffect(() => {
    if (chosen === undefined || chosen !== current) return undefined
    chosen = undefined
    // a web component takes the focus only once it has drawn itself: a few frames later
    let frames = 30
    let frame = 0
    const focus = () => {
      if (document.activeElement && document.activeElement !== document.body) return
      ref.current?.querySelector<HTMLElement>('[aria-current="page"], ui5-tab[selected]')?.focus()
      if (--frames > 0) frame = requestAnimationFrame(focus)
    }
    focus()
    return () => cancelAnimationFrame(frame)
  }, [current])
  if (sections.length === 0) return null
  return (
    <div ref={ref} className="mateu-section-tabs">
    <UnderlineNav aria-label={label || tx('detail')}>
      {sections.map((b, i) => (
        <UnderlineNav.Item
          key={String(b['actionId'])}
          href="#"
          aria-current={i === selected ? 'page' : undefined}
          onSelect={(e: React.MouseEvent | React.KeyboardEvent) => {
            e.preventDefault()
            if (i === selected) return
            chosen = b['actionId']
            press(b).onPress()
          }}
        >
          {interpolate(String(b['label'] ?? ''), ctx)}
        </UnderlineNav.Item>
      ))}
    </UnderlineNav>
    </div>
  )
}
