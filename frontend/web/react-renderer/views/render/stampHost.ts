/**
 * `data-mateu-type` / `data-mateu-id` on the root element of every component the React renderers
 * (Primer, UI5, SLDS) draw — the renderer-neutral hook a test or a recording script finds a component
 * by (`[data-mateu-type="Stat"]` reads the same on Lumo, Aura, Redwood and here).
 *
 * React 19 has no findDOMNode and a wrapper element would change the markup every view and design
 * system styles (child combinators, grid and flex children). So the stamp reads its OWN fiber: the
 * first host element under it is the component's root. A nested stamp's subtree belongs to that
 * component: when the first element under a stamp is another component's root, the INNERMOST
 * component wins (as on Lumo and Aura), and the outer one carries no attribute.
 *
 * Plain TypeScript (no React import): the walk is tested with fake fibers (stampHost.test.ts).
 */

/** The part of a React fiber the walk reads. */
export interface FiberLike {
  tag: number
  type?: unknown
  stateNode?: unknown
  child?: FiberLike | null
  sibling?: FiberLike | null
  alternate?: FiberLike | null
}

// React's work tags for host nodes: HostComponent, HostHoistable, HostSingleton (an element); HostText
const HOST_ELEMENT_TAGS = new Set([5, 26, 27])

/**
 * The first host element under `self` (depth first, in document order), or null when there is none
 * or when the first one belongs to a nested fiber whose type is `stampType` (another component).
 */
export function firstHostElement(self: FiberLike, stampType: unknown): Element | null {
  const visit = (fiber: FiberLike | null | undefined): Element | null | 'nested' => {
    for (let f = fiber; f; f = f.sibling) {
      if (f.type === stampType) return 'nested'
      if (HOST_ELEMENT_TAGS.has(f.tag) && isElement(f.stateNode)) return f.stateNode
      const below = visit(f.child)
      if (below) return below
    }
    return null
  }
  const found = visit(self.child)
  return found === 'nested' ? null : found
}

const isElement = (v: unknown): v is Element =>
  !!v && typeof v === 'object' && (v as { nodeType?: number }).nodeType === 1 && typeof (v as Element).setAttribute === 'function'

/** Sets the attribute when it differs, removes it when there is no value. */
export function setOrDrop(el: Element, name: string, value: string | undefined): void {
  if (value) { if (el.getAttribute(name) !== value) el.setAttribute(name, value) }
  else if (el.hasAttribute(name)) el.removeAttribute(name)
}

/**
 * Tags the root element under `self` with the component's type and id. A class instance keeps the
 * fiber it was mounted with, which after an update may be the ALTERNATE (the previous tree): both are
 * read, and the root that is in the document wins.
 */
export function stampHost(self: FiberLike | undefined, stampType: unknown, type: string, id: string | undefined): Element | null {
  if (!self) return null
  const roots = [self, self.alternate].filter((f): f is FiberLike => !!f).map((f) => firstHostElement(f, stampType))
  const el = roots.find((r) => r && (r as { isConnected?: boolean }).isConnected !== false) ?? null
  if (el) { setOrDrop(el, 'data-mateu-type', type); setOrDrop(el, 'data-mateu-id', id) }
  return el
}
