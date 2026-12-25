import React from 'react'
import { Panel } from '@ui5/webcomponents-react'
import { interpolate } from '@rn/core/expressions'
import { childrenOf, metaOf as meta, type Dict } from '@mr/render/wire'
import { usePanelState } from '@mr/render/AccordionState'
import { ComponentRenderer } from '@mr/views/render/ComponentRenderer'

/** An accordion panel: Fiori's expandable panel (ui5-panel), open when the wire says so. */
export function AccordionPanel({ panel, index, state, data }: { panel: unknown; index?: number; state: Dict; data?: unknown }) {
  const m = meta(panel)
  const { open, opened, disabled, toggle } = usePanelState(panel, index)
  return (
    <Panel headerText={interpolate(String(m['label'] ?? ''), { state, data })} collapsed={!open || undefined} headerLevel="H3"
      // disabled: `fixed` takes its toggle away
      fixed={disabled || undefined}
      // a panel inside this one bubbles its own toggle
      onToggle={(e: Event) => { if (e.target === e.currentTarget) toggle(!(e.target as unknown as { collapsed: boolean }).collapsed) }}>
      {opened && childrenOf(panel).map((c, i) => <ComponentRenderer key={i} component={c} state={state} data={data} />)}
    </Panel>
  )
}

// the panels stack as the shared view stacks them
export { AccordionGroup } from '@mr/views/render/AccordionPanel'
