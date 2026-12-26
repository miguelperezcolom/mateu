import React from 'react'
import { Stack } from '@kit'
import { interpolate } from '@rn/core/expressions'
import { childrenOf, metaOf as meta, type Dict } from '@mr/render/wire'
import { usePanelState } from '@mr/render/AccordionState'
import { ComponentRenderer } from './ComponentRenderer'

/**
 * One accordion panel (AccordionLayout's, or a TabLayout's tab degraded to one on a narrow screen):
 * its label as the disclosure, its children inside, open when the wire says `active` / `open`; `index` is its place in an
 * accordion, which keeps one panel open (AccordionState). Its own
 * module so a design system with an expandable-panel component draws it (an override of this file:
 * UI5's ui5-panel, SLDS's slds-accordion).
 */
export function AccordionPanel({ panel, index, state, data }: { panel: unknown; index?: number; state: Dict; data?: unknown }) {
  const m = meta(panel)
  const { open, opened, disabled, toggle } = usePanelState(panel, index)
  // a lazy tab drawn as a panel (@Tab(load = ON_OPEN)): its content waits until first opened, then stays
  const drawn = m['lazy'] !== true || opened
  return (
    <details open={open} onToggle={(e) => { if (e.target === e.currentTarget) toggle((e.currentTarget as HTMLDetailsElement).open) }}
      style={{ border: 'var(--borderWidth-thin) solid var(--borderColor-default)', borderRadius: 'var(--borderRadius-medium)', padding: 'var(--base-size-8) var(--base-size-16)' }}>
      <summary aria-disabled={disabled || undefined} tabIndex={disabled ? -1 : undefined} onClick={disabled ? (e) => e.preventDefault() : undefined}
        style={{ cursor: disabled ? 'default' : 'pointer', fontWeight: 600, color: disabled ? 'var(--fgColor-disabled, var(--fgColor-muted))' : undefined }}>{interpolate(String(m['label'] ?? ''), { state, data })}</summary>
      <div style={{ paddingTop: 'var(--base-size-12)' }}>
        {drawn && childrenOf(panel).map((c, i) => <ComponentRenderer key={i} component={c} state={state} data={data} />)}
      </div>
    </details>
  )
}

/** The accordion's panels, stacked (a design system with an accordion container wraps them in it). */
export function AccordionGroup({ children }: { children: React.ReactNode }) {
  return <Stack gap="condensed">{children}</Stack>
}
