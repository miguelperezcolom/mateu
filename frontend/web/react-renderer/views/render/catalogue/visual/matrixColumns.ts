import { useEffect, useRef, type RefObject } from 'react'
import { cutColumns, wholeColumnWidth } from './wholeColumns'

/**
 * A matrix wider than its place scrolls sideways under its fixed heading, and no figure may be read
 * by half: a 12 cut by the heading reads as a 2, cut by the right edge as a 1. So the columns are
 * widened until a whole number of them fits, the scroll comes to rest at a column's edge
 * (scroll-snap), and while a column is passing under an edge its figures are not drawn.
 */

export function useWholeColumns(ref: RefObject<HTMLDivElement | null>, layout: string): void {
  const hide = useRef(() => {})
  useEffect(() => {
    const box = ref.current
    if (!box) return
    const heads = () => Array.from(box.querySelectorAll<HTMLElement>('thead th.mv-matrix-col'))
    const band = () => {
      const { left } = box.getBoundingClientRect()
      const fixed = Array.from(box.querySelectorAll<HTMLElement>('thead tr:last-child > :is(.mv-rowhead, .mv-matrix-attr)')).filter((h) => getComputedStyle(h).position === 'sticky')
      const start = left + box.clientLeft
      return { from: start + fixed.reduce((sum, h) => sum + h.getBoundingClientRect().width, 0), to: start + box.clientWidth, start }
    }
    hide.current = () => {
      const { from, to } = band()
      const cut = box.scrollWidth > box.clientWidth + 1 ? new Set(cutColumns(heads().map((h) => h.getBoundingClientRect()), from, to).map(String)) : new Set<string>()
      box.querySelectorAll<HTMLElement>('[data-c]').forEach((cell) => cell.toggleAttribute('data-cut', cut.has(cell.dataset.c!)))
    }
    const fit = () => {
      box.style.removeProperty('--mv-matrix-col-w')
      if (box.scrollWidth > box.clientWidth + 1) {
        const { from, to, start } = band()
        const width = wholeColumnWidth(to - from, Math.max(...heads().map((h) => h.getBoundingClientRect().width)))
        if (width) box.style.setProperty('--mv-matrix-col-w', `${width}px`)
        box.style.scrollPaddingInlineStart = `${Math.round(from - start)}px`
      }
      hide.current()
    }
    fit()
    const resizes = new ResizeObserver(fit)
    resizes.observe(box)
    // its own table too: the page's font arrives after the first drawing and changes every width
    if (box.firstElementChild) resizes.observe(box.firstElementChild)
    const onScroll = () => hide.current()
    box.addEventListener('scroll', onScroll, { passive: true })
    return () => { resizes.disconnect(); box.removeEventListener('scroll', onScroll) }
  }, [ref, layout])
  // cells drawn since (a filter, a section unfolded) are hidden with the rest of their column
  useEffect(() => hide.current())
}
