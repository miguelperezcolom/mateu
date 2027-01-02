import type React from 'react'
import { useRef } from 'react'
import { boxesToPress } from './shiftChecks'

// a design system's checkbox may be a custom element whose press lands inside its shadow root
const BOXES = 'input[type="checkbox"], [role="checkbox"], ui5-checkbox'
const HEADERS = ['TH', 'THEAD', 'UI5-TABLE-HEADER-CELL']

/** Whether a box is the header's "all rows" one, not a row's. */
const inHeader = (el: Element): boolean =>
  !!el.closest('thead, [role="columnheader"]') || HEADERS.includes(el.parentElement?.tagName ?? '')

const isChecked = (el: Element): boolean => {
  const own = (el as Element & { checked?: boolean }).checked
  return own ?? el.getAttribute('aria-checked') === 'true'
}

const press = (el: Element): void => (el.shadowRoot?.querySelector<HTMLElement>('[role="checkbox"]') ?? (el as HTMLElement)).click()

/** The rows' boxes under `root`, in the order drawn, through shadow roots. */
function boxesUnder(root: ParentNode, found: Element[] = []): Element[] {
  for (const el of root.querySelectorAll('*')) {
    if (el.matches(BOXES)) { if (!inHeader(el)) found.push(el) }
    else if (el.shadowRoot) boxesUnder(el.shadowRoot, found)
  }
  return found
}

export function useShiftChecks(): { onClickCapture: (e: React.MouseEvent) => void } {
  const last = useRef<Element | null>(null)
  return {
    onClickCapture: (e) => {
      // the presses made here are not the person's
      if (!e.nativeEvent.isTrusted) return
      const path = e.nativeEvent.composedPath().filter((t): t is Element => t instanceof Element)
      const custom = path.find((el) => el.tagName === 'UI5-CHECKBOX')
      const label = path.find((el): el is HTMLLabelElement => el.tagName === 'LABEL')
      const box = custom ?? path.find((el) => el.matches(BOXES)) ?? (label?.control?.matches(BOXES) ? label.control : undefined)
      if (!box || inHeader(box)) return
      const all = e.currentTarget
      const from = last.current
      const shift = e.shiftKey
      last.current = box
      if (!shift || !from || from === box || !from.isConnected) return
      // a browser does not pass a Shift press on a label on to its box
      if (!path.includes(box)) {
        e.preventDefault()
        press(box)
      }
      setTimeout(() => {
        for (const other of boxesToPress(boxesUnder(all), isChecked, box, from)) press(other)
      })
    },
  }
}
