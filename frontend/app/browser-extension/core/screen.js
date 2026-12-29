// The current screen as a tree of its JSON, for pages whose elements carry no marks: Redwood draws whole pages (a
// listing, a detail) without them, and then there is nothing on the page to find a component by. Pure.
import { isComponent, viewsOnPage } from './model.js'

const UNPLACED = 'It is in what the page was given for this screen. This renderer does not mark where it is drawn, so it cannot be shown in the page.'

const numbers = new WeakMap() // view → its number: another screen's components have other handles
let views = 0

const hasViewMarks = (nodes) => nodes.some((n) => n.kind === 'view' || hasViewMarks(n.children))

/** The outermost components inside a component: its children, and those its metadata holds. */
function inside(json) {
  const found = []
  const visit = (value) => {
    if (Array.isArray(value)) value.forEach(visit)
    else if (isComponent(value)) found.push(value)
    else if (value !== null && typeof value === 'object') Object.values(value).forEach(visit)
  }
  Object.values(json).forEach(visit)
  return found
}

/** Adds the model's current screen to the page's tree when no mark of the page leads to it. Returns the roots to show. */
export function withScreen(roots, matches, model) {
  const { screen } = model
  if (!screen || hasViewMarks(roots) || viewsOnPage(roots, matches).some((v) => v.view === screen)) return roots
  if (!numbers.has(screen)) numbers.set(screen, ++views)
  let next = 0
  const nodeOf = (json, owner) => {
    const own = json === screen.root ? screen : json.type === 'ServerSide' ? model.views.get(json.id) : undefined
    const view = own?.root === json ? own : owner
    const isView = json === screen.root || json.type === 'ServerSide'
    // not a handle of an element: the page finds nothing under it
    const node = { h: `json-${numbers.get(screen)}-${next++}`, kind: isView ? 'view' : 'component', type: isView ? '' : json.metadata?.type ?? '', id: json.id ?? '', tag: '', unplaced: true, children: [] }
    matches.set(node.h, { json, view, level: 'certain', why: UNPLACED })
    node.children = inside(json).map((c) => nodeOf(c, view))
    return node
  }
  return [...roots, nodeOf(screen.root, screen)]
}
