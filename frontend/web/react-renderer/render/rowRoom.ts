/**
 * The room a row of buttons can take, in px: how wide it MAY grow, not how wide it is. A row that
 * shrinks to its content (a dialog's footer is a flex row, and a flex item is as wide as what it
 * holds) measured its own width: once the buttons went under "More" the row was as wide as "More",
 * so they never came out again. Such a row is measured in what holds it, less its siblings.
 *
 * Plain TypeScript: the elements and their computed styles come in, so it is tested without a DOM.
 */
export interface BoxLike {
  clientWidth: number
  offsetWidth: number
  children: ArrayLike<unknown>
}

export interface BoxStyle {
  display: string
  position: string
  flexDirection: string
  flexGrow: string
  flexWrap: string
  columnGap: string
  alignItems: string
  alignSelf: string
  paddingLeft: string
  paddingRight: string
  marginLeft: string
  marginRight: string
}

const px = (v: string): number => Number.parseFloat(v) || 0

const contentWidth = (el: BoxLike, s: BoxStyle): number => el.clientWidth - px(s.paddingLeft) - px(s.paddingRight)

const STRETCHES = new Set(['', 'auto', 'normal', 'stretch'])

/** Whether `el` is as wide as its content (and not as its container) by the layout it is in. */
function shrinks(style: BoxStyle, parent: BoxStyle): boolean {
  if (style.display.startsWith('inline')) return true
  if (!/flex$/.test(parent.display)) return false
  if (!parent.flexDirection.startsWith('column')) return px(style.flexGrow) === 0
  const align = STRETCHES.has(style.alignSelf) && style.alignSelf !== 'stretch' ? parent.alignItems : style.alignSelf
  return !STRETCHES.has(align)
}

/** What the page says of an element: its computed style, and the box it is laid out in. */
export interface Layout<E> { styleOf: (el: E) => BoxStyle; parentOf: (el: E) => E | null }

/**
 * The page's own: the box holding an element is its parent in the FLAT tree (a UI5 dialog's footer is
 * slotted into bars in shadow roots), past the slots and wrappers that make no box (display: contents).
 */
export const pageLayout: Layout<HTMLElement> = {
  styleOf: (el) => getComputedStyle(el),
  parentOf: (el) => {
    let up: HTMLElement | null = el
    do {
      const root = up.getRootNode() as { host?: Element }
      up = (up.assignedSlot ?? up.parentElement ?? root.host ?? null) as HTMLElement | null
    } while (up && getComputedStyle(up).display === 'contents')
    return up
  },
}

/** The px `row` can grow to, and the elements whose resize changes it. */
export function rowRoom<E extends BoxLike>(row: E, layout: Layout<E>): { width: number; watch: E[] } {
  const { styleOf, parentOf } = layout
  const style = styleOf(row)
  const parent = parentOf(row)
  const own = contentWidth(row, style)
  if (!parent) return { width: own, watch: [row] }
  const parentStyle = styleOf(parent)
  if (!shrinks(style, parentStyle)) return { width: own, watch: [row] }
  const outer = rowRoom(parent, layout)
  let taken = px(style.paddingLeft) + px(style.paddingRight) + px(style.marginLeft) + px(style.marginRight)
  // in a flex row its siblings take their part (unless it may wrap onto a line of its own)
  if (/flex$/.test(parentStyle.display) && !parentStyle.flexDirection.startsWith('column') && parentStyle.flexWrap === 'nowrap') {
    for (const sibling of Array.from(parent.children) as E[]) {
      if (sibling === row) continue
      const s = styleOf(sibling)
      if (s.display === 'none' || s.position === 'absolute' || s.position === 'fixed') continue
      // one that GROWS fills the room left over: it only keeps what it holds (a bar's empty middle, nothing)
      const width = px(s.flexGrow) > 0 ? (Array.from(sibling.children) as E[]).reduce((sum, c) => sum + (c.offsetWidth || 0), 0) : sibling.offsetWidth
      taken += width + px(s.marginLeft) + px(s.marginRight) + px(parentStyle.columnGap)
    }
  }
  // never its own width: a row overflowing what holds it must read as too wide, not as having room
  return { width: Math.max(1, outer.width - taken), watch: outer.watch }
}
