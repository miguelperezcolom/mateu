import React, { createContext, useContext, useState } from 'react'
import { tabHoldingField } from '@rn/core/tabRoutes'
import { useController } from './ViewHost'
import { metaOf } from './wire'
import { afterToggle, wireOpen } from './accordion'

interface Accordion { open: number | null; toggled: (index: number, open: boolean) => void }
const AccordionContext = createContext<Accordion | null>(null)

/**
 * Which panel of an accordion is open (accordion.ts), for the panels inside. It follows the server when
 * an answer moves the active panel (a wizard's next step), and opens the panel holding the first
 * invalid field of a rejected save, as a tab strip does.
 */
export function AccordionState({ panels, onOpen, children }: { panels: unknown[]; onOpen?: (index: number) => void; children: React.ReactNode }) {
  const controller = useController()
  const wire = wireOpen(panels.map(metaOf))
  const [open, setOpen] = useState(wire)
  const [seenWire, setSeenWire] = useState(wire)
  if (wire !== seenWire) { setSeenWire(wire); setOpen(wire) }
  const reveal = controller.revealRequest
  const [seenReveal, setSeenReveal] = useState<unknown>(undefined)
  if (reveal && reveal.seq !== seenReveal) {
    setSeenReveal(reveal.seq)
    const holding = controller.fieldErrors[reveal.fieldId] !== undefined ? tabHoldingField(panels, reveal.fieldId) : -1
    if (holding >= 0) setOpen(holding)
  }
  const toggled = (index: number, now: boolean) => {
    if (now && open !== index) onOpen?.(index)
    setOpen((current) => afterToggle(current, index, now))
  }
  return <AccordionContext.Provider value={{ open, toggled }}>{children}</AccordionContext.Provider>
}

export interface PanelState {
  open: boolean
  /** Whether its content is drawn: once opened it stays, closed, so nothing inside is lost. */
  opened: boolean
  disabled: boolean
  toggle: (open: boolean) => void
}

/** The state of one panel: its accordion's (`index`), or its own when it stands alone. */
export function usePanelState(panel: unknown, index?: number): PanelState {
  const m = metaOf(panel)
  const accordion = useContext(AccordionContext)
  const [own, setOwn] = useState(wireOpen([m]) === 0)
  const grouped = accordion && index !== undefined
  const open = grouped ? accordion.open === index : own
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  const disabled = m['disabled'] === true
  return {
    open, opened, disabled,
    toggle: (now) => { if (disabled) return; if (grouped) accordion.toggled(index, now); else setOwn(now) },
  }
}
