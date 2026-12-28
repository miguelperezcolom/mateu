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

const hasContent = (v) => isObject(v) ? Object.keys(v).length > 0 : v !== null && v !== undefined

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
    this.instances = new Map() // uuid of a component → {json, view}
    this.version = (this.version ?? 0) + 1
  }

  /** Applies one recorded request (core/requests.js), in the order the answers arrived. */
  apply(request) {
    for (const increment of request.increments) {
      if (!isObject(increment) || !Array.isArray(increment.fragments)) continue
      for (const fragment of increment.fragments) if (isObject(fragment)) this.#fragment(fragment, request)
    }
    this.version++
  }

  #fragment(fragment, request) {
    const target = typeof fragment.targetComponentId === 'string' ? fragment.targetComponentId : ''
    const type = request.sent?.serverSideType
    let view = this.views.get(target)
    if (type && view?.root.serverSideType !== type) view = this.targets.get(target + '|' + type) ?? view
    const component = isComponent(fragment.component) ? fragment.component : undefined
    if (component && fragment.action === 'Add') {
      if (!view) return // added to a view whose own answer was not seen
      const children = [...(view.root.children ?? [])]
      const same = component.id ? children.findIndex((c) => c?.id === component.id) : -1
      if (same >= 0) children[same] = component; else children.push(component)
      view.root = { ...view.root, children }
      view.later.set(component, request.seq)
      this.#nested(component, request.seq, view)
    } else if (component) {
      // a client-side answer to a view's own action takes the place of what the view holds
      const inside = component.type === 'ClientSide' && view?.root.type === 'ServerSide' && view.root.serverSideType === type
      view = this.#newView(inside ? { ...view.root, children: [component] } : component, request.seq, target)
      if (component.structureHash) this.#remember(component, request.seq)
    } else if (request.sent?.knownStructureHash && target === request.sent.initiatorComponentId) {
      // the server left the structure out because the app said it holds it: it is the one with that hash
      const kept = this.structures.get(request.sent.knownStructureHash)
      if (kept) view = this.#newView(kept.component, kept.source, target)
      else { this.views.delete(target); view = undefined }
    }
    if (!view) return
    if (hasContent(fragment.state)) view.state = { json: fragment.state, source: request.seq }
    if (hasContent(fragment.data)) view.data = { json: fragment.data, source: request.seq }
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
