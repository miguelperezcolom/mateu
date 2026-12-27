import { useEffect, type RefObject } from 'react'
import { moreToTheRight } from './moreToTheRight'

/**
 * A table wider than its place is cut wherever the edge falls — between two columns it looks whole.
 * While there is more on the right, its frame carries `data-more` (listing.css draws a shadow there).
 */
export function useMoreColumns(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const frame = ref.current
    const table = frame?.querySelector('table')
    if (!frame || !table) return
    // each design system scrolls its table in a box of its own: the scroll is heard on its way down
    const read = () => {
      let box = table.parentElement
      while (box && box !== frame && box.scrollWidth <= box.clientWidth + 1) box = box.parentElement
      frame.toggleAttribute('data-more', !!box && box !== frame && moreToTheRight(box.scrollLeft, box.clientWidth, box.scrollWidth))
    }
    read()
    const resizes = new ResizeObserver(read)
    resizes.observe(frame)
    resizes.observe(table)
    frame.addEventListener('scroll', read, { capture: true, passive: true })
    return () => { resizes.disconnect(); frame.removeEventListener('scroll', read, true) }
  })
}
