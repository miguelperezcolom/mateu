// What the server has sent for each view, built only from the answers recorded. Pure: no browser API.
//
// A VIEW is a tree the server addresses: an answer's fragment names the element it is for
// (targetComponentId), and every server-side component inside a tree has an id of its own. On the page the
// Vaadin renderers keep those ids on <mateu-ux> and <mateu-component>.

const MAX_VIEWS = 400
const MAX_STRUCTURES = 200
const MAX_INSTANCES = 20000

/** A uuid is given to one component of one answer: finding it is enough, whatever view it is in. */
export const isInstanceId = (id) => typeof id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export const isComponent = (v) => isObject(v) && (v.type === 'ServerSide' || v.type === 'ClientSide')

/** Visits every component under `json` (children, and those held by metadata: a header, a content…). */
export function eachComponent(json, visit) {
  if (Array.isArray(json)) { for (const item of json) eachComponent(item, visit); return }
  if (!isObject(json)) return
  if (isComponent(json) && visit(json) === false) return
  for (const value of Object.values(json)) if (value && typeof value === 'object') eachComponent(value, visit)
}

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)

/**
 * What a view (or the app) holds after an answer. The browser keeps the values an answer does not name.
 * `changed`: key → the value before, for those the answer changed; none the first time.
 */
export function mergeValues(held, json, source, seeds = {}) {
  const before = { ...seeds, ...held?.json }
  const known = held !== undefined || hasContent(seeds)
  const changed = new Map(known ? Object.keys(json).filter((k) => !same(before[k], json[k])).map((k) => [k, before[k]]) : [])
  return { json: { ...before, ...json }, source, changed }
}

export const hasContent = (v) => isObject(v) ? Object.keys(v).length > 0 : v !== null && v !== undefined

export class Model {
  constructor() {
    this.structures = new Map() // structureHash → {component, source}: survives a page load, the app keeps them too
    this.reset()
  }

  /** The page was loaded again: its views are gone. */
  reset() {
    this.views = new Map() // id → view
    // target + server-side type → view: for renderers that keep no view ids on the page, and which use one
    // target (or none) for the page, its shell and what is embedded in it
    this.targets = new Map()
    this.screen = undefined // the view the page shows: the last one that was for no element in particular
    this.app = {} // {state, data}: what every screen of the app shares
    this.instances = new Map() // uuid of a component → {json, view}
    this.version = (this.version ?? 0) + 1
  }

  hasApp() { return [...this.targets.values()].some((v) => v.root.metadata?.type === 'App') }

  /** Applies one recorded request (core/requests.js), in the order the answers arrived. */
  apply(request) {
    // the app's state goes with every request: what the browser holds, also what no recorded answer said
    const sent = request.sent?.appState
    if (isObject(sent) && hasContent(sent) && !same(sent, this.app.state?.json)) {
      this.app.state = { ...mergeValues(this.app.state, sent, request.seq), json: sent, sent: true }
    }
    for (const increment of request.increments) {
      if (!isObject(increment)) continue
      // these two are replaced whole
      if (hasContent(increment.appState)) this.app.state = { ...mergeValues(this.app.state, increment.appState, request.seq), json: increment.appState }
      if (hasContent(increment.appData)) this.app.data = { ...mergeValues(this.app.data, increment.appData, request.seq), json: increment.appData }
      if (!Array.isArray(increment.fragments)) continue
      for (const fragment of increment.fragments) if (isObject(fragment)) this.#fragment(fragment, request)
    }
    this.version++
  }

  /** A view read from the page itself: its answer was not recorded, or it was edited in the panel. */
  adopt(id, json) {
    if (!isComponent(json)) return
    const old = this.views.get(id)
    const view = this.#newView(json, old?.source, id)
    if (old) {
      view.state = old.state
      view.data = old.data
      for (const [key, value] of this.views) if (value === old) this.views.set(key, view)
      for (const [key, value] of this.targets) if (value === old) this.targets.set(key, view)
      if (this.screen === old) this.screen = view
    }
    this.version++
  }

  #fragment(fragment, request) {
    const target = typeof fragment.targetComponentId === 'string' ? fragment.targetComponentId : ''
    const type = request.sent?.serverSideType
    const shown = this.screen
    let view = this.views.get(target)
    if (type && view?.root.serverSideType !== type) view = this.targets.get(target + '|' + type) ?? view
    const before = view
    const component = isComponent(fragment.component) ? fragment.component : undefined
    if (component && fragment.action === 'Add') {
      if (!view) return // added to a view whose own answer was not seen
      const children = [...(view.root.children ?? [])]
      const at = component.id ? children.findIndex((c) => c?.id === component.id) : -1
      if (at >= 0) children[at] = component; else children.push(component)
      view.root = { ...view.root, children }
      view.later.set(component, request.seq)
      this.#nested(component, request.seq, view)
    } else if (component) {
      // a client-side answer to a view's own action takes the place of what the view holds
      const inside = component.type === 'ClientSide' && view?.root.type === 'ServerSide' && view.root.serverSideType === type
      const old = view
      view = this.#newView(inside ? { ...view.root, children: [component] } : component, request.seq, target)
      if (component.structureHash) this.#remember(component, request.seq)
      this.#carry(old, view, fragment)
    } else if (request.sent?.knownStructureHash && target === request.sent.initiatorComponentId) {
      // the server left the structure out because the app said it holds it: it is the one with that hash
      const kept = this.structures.get(request.sent.knownStructureHash)
      if (kept) { const old = view; view = this.#newView(kept.component, kept.source, target); this.#carry(old, view, fragment) }
      else { this.views.delete(target); view = undefined }
    }
    if (!view) return
    if (view !== before && view.root.metadata?.type !== 'App' && (!target || (shown && before === shown))) this.screen = view
    if (hasContent(fragment.state)) view.state = mergeValues(view.state, fragment.state, request.seq, view.root.initialData)
    if (hasContent(fragment.data)) view.data = mergeValues(view.data, fragment.data, request.seq)
  }

  /** A view drawn again keeps its values; one that takes another's place starts with none. */
  #carry(old, view, fragment) {
    const again = old?.root.serverSideType && old.root.serverSideType === view.root.serverSideType
    if (!old || !(again || fragment.action === 'ReplaceKeepData')) return
    view.state = old.state
    view.data = old.data
  }

  #newView(root, source, target) {
    const view = { root, source, later: new Map() }
    this.#set(target, view)
    const key = target + '|' + (root.serverSideType ?? root.metadata?.type ?? '')
    this.targets.delete(key)
    this.targets.set(key, view)
    if (root.type === 'ServerSide' && root.id) this.#set(root.id, view)
    this.#nested(root, source, view)
    return view
  }

  /** Every server-side component inside is a view of its own, with the values it was born with. */
  #nested(root, source, owner) {
    const visit = (json, view) => eachComponent(json, (c) => {
      if (c === json && c !== root) return
      if (c.type === 'ClientSide' && isInstanceId(c.id)) this.#instance(c, view)
      if (c.type !== 'ServerSide' || c === owner.root || !c.id) return
      const own = { root: c, source, later: new Map() }
      this.#set(c.id, own)
      visit(c, own)
      return false
    })
    visit(root, owner)
  }

  #instance(json, view) {
    this.instances.delete(json.id)
    this.instances.set(json.id, { json, view })
    if (this.instances.size > MAX_INSTANCES) this.instances.delete(this.instances.keys().next().value)
  }

  #set(id, view) {
    this.views.delete(id)
    this.views.set(id, view)
    if (this.views.size > MAX_VIEWS) this.views.delete(this.views.keys().next().value)
  }

  #remember(component, source) {
    this.structures.delete(component.structureHash)
    this.structures.set(component.structureHash, { component, source })
    if (this.structures.size > MAX_STRUCTURES) this.structures.delete(this.structures.keys().next().value)
  }
}

/** The state a view holds: the values it was born with, and what the answers said since. */
export const stateOf = (view) => view.state ?? (hasContent(view.root.initialData) ? { json: view.root.initialData, source: view.source, changed: new Map() } : undefined)

/** The views on the page, outermost first, with how deep each is: [{view, depth, h}]. `matches`: core/match.js. */
export function viewsOnPage(roots, matches) {
  const found = new Map()
  const visit = (nodes, depth) => {
    for (const node of nodes) {
      const view = matches.get(node.h)?.view
      const fresh = view && !found.has(view)
      if (fresh) found.set(view, { view, depth, h: node.h })
      visit(node.children, fresh ? depth + 1 : depth)
    }
  }
  visit(roots, 0)
  return [...found.values()]
}

/** The keys that lead from `root` to the object `json` inside it, or undefined. */
export function pathOf(root, json) {
  if (root === json) return []
  if (root === null || typeof root !== 'object') return undefined
  for (const [key, value] of Object.entries(root)) {
    const below = value && typeof value === 'object' ? pathOf(value, json) : undefined
    if (below) return [Array.isArray(root) ? Number(key) : key, ...below]
  }
  return undefined
}
