// data-mateu-type / data-mateu-id on the painted page, EVERY page (not only the editor's): the
// renderer-neutral hook a test or a recording script finds a component by — `[data-mateu-type="Stat"]`
// reads the same here as on Lumo, Aura, Primer, UI5 and SLDS, where the markup (oj-*, Lit, React) differs.
//
// The projection tags what it makes from a wire node with that node's type and id (core/content.mjs,
// setWireTypeTags: mateuType / mateuId). The VB templates bind those objects to elements, so the
// element whose bound data ($current.data, read by `dataOf`) is a tagged object that its parent's is
// not is that component's root (the first such element per object): the OUTERMOST element of an atom carries the attribute, the elements
// of the same atom under it do not, and an atom nested in another (a text in a card) gets its own.
// What Redwood folds together (consecutive MetricCards into one scoreboard band, buttons into a
// toolbar) is drawn as one element: it carries the type of the node that element was made from.
//
// Pure but for installTypeStamping (DOM + window), so test-type-stamp.mjs runs it over a fake DOM.

const ATTR_TYPE = 'data-mateu-type'
const ATTR_ID = 'data-mateu-id'

const setOrDrop = (el, name, value) => {
  if (value) { if (el.getAttribute(name) !== value) el.setAttribute(name, value) }
  else if (el.hasAttribute && el.hasAttribute(name)) el.removeAttribute(name)
}

/**
 * Copies the projection's wire types onto the painted DOM under `root`; returns how many elements
 * carry one. An element re-used by a template for an untagged object loses a stale attribute.
 */
export function stampMateuTypes(root, dataOf) {
  let count = 0
  // one element per tagged object: a template drawing one object as several sibling elements (a
  // label and its bar) is still ONE component — the first of them, in document order, carries it
  const seen = new Set()
  const walk = (el, parentData) => {
    let data
    try { data = dataOf(el) } catch (e) { data = undefined }
    const own = data && typeof data === 'object' && data !== parentData && data.mateuType && !seen.has(data) ? data : null
    if (own) {
      seen.add(own)
      setOrDrop(el, ATTR_TYPE, String(own.mateuType))
      setOrDrop(el, ATTR_ID, own.mateuId ? String(own.mateuId) : '')
      count++
    } else if (el.hasAttribute && el.hasAttribute(ATTR_TYPE)) {
      el.removeAttribute(ATTR_TYPE)
      if (el.hasAttribute(ATTR_ID)) el.removeAttribute(ATTR_ID)
    }
    for (const child of Array.from(el.children || [])) walk(child, data && typeof data === 'object' ? data : parentData)
  }
  for (const child of Array.from((root && root.children) || [])) walk(child, undefined)
  return count
}

/**
 * Keeps the page stamped: after every change of the DOM (a navigation, an action's answer, a
 * template re-render), once per animation frame. `dataOf` is the element → bound data resolver
 * (knockout's contextFor(el).$current.data); without one nothing is stamped.
 */
export function installTypeStamping(win, dataOf) {
  if (!win || !win.document || typeof dataOf !== 'function' || win.__mateuTypeStamping) return null
  const doc = win.document
  let queued = false
  const stampSoon = () => {
    if (queued) return
    queued = true
    win.requestAnimationFrame(() => {
      queued = false
      stampMateuTypes(doc.body, dataOf)
    })
  }
  const observer = new win.MutationObserver(stampSoon)
  observer.observe(doc.body, { childList: true, subtree: true })
  win.__mateuTypeStamping = observer
  stampSoon()
  return observer
}
