import { useLayoutEffect, useState, type RefObject } from 'react'

export type Dock = 'top' | 'bottom'
interface Band { top: number; bottom: number; left: number; right: number }

const cross = (a: Band, b: Band) => a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right

/** Top, as Lightning shows its toasts, unless they would lie over the field being filled in. */
export const dockOf = (atTop: Band, field: Band | null): Dock => (field && cross(atTop, field) ? 'bottom' : 'top')

/** The field that has the focus — its label and its error with it. */
function focusedField(): Element | null {
  const el = document.activeElement
  if (!el?.matches('input, textarea, select, [contenteditable], [role=combobox], [role=textbox]')) return null
  return el.closest('.slds-form-element') ?? el
}

/** Where the toasts go now: read before they are painted, and again as the focus or the page moves. */
export function useToastDock(ref: RefObject<HTMLElement | null>, toasts: unknown): Dock {
  const [dock, setDock] = useState<Dock>('top')
  useLayoutEffect(() => {
    const place = () => {
      const box = ref.current
      if (!box) return
      const field = focusedField()?.getBoundingClientRect() ?? null
      const height = box.getBoundingClientRect().height
      const top = parseFloat(getComputedStyle(box).getPropertyValue('--mateu-toasts-top')) * parseFloat(getComputedStyle(document.documentElement).fontSize)
      const items = Array.from(box.children, (c) => c.getBoundingClientRect())
      setDock(dockOf({ top, bottom: top + height, left: Math.min(...items.map((r) => r.left)), right: Math.max(...items.map((r) => r.right)) }, field))
    }
    place()
    document.addEventListener('focusin', place)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('focusin', place)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [ref, toasts])
  return dock
}
