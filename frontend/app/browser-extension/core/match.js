// Ties each element of the page to the JSON it was painted from, and says how sure that is. Pure.
//
//   certain    the id is on the element and on exactly one component of its view, or it is the only
//              component of its type there
//   position   no id (or a repeated one): as many elements as components of that type, taken in order; or
//              the only one, on a page that does not mark its views (every renderer but the Vaadin ones)
//   ambiguous  the counts differ: the candidates are listed, none is chosen
//   missing    no answer holding it was recorded, or the browser drew it by itself
//
// The page (page/agent.js) gives a tree of {h, kind: 'component' | 'view', type, id, tag, children}.
import { isComponent, isInstanceId } from './model.js'

const NO_ID = new Set(['', 'fieldId']) // what the backends write when a component has no id
const idOf = (json) => (typeof json.id === 'string' && !NO_ID.has(json.id) ? json.id : '')
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

const indexes = new WeakMap()

/** The components of one view in document order, each with the position where its subtree ends. */
export function indexOf(root) {
  let index = indexes.get(root)
  if (index) return index
  index = []
  const visit = (json, isRoot) => {
    if (Array.isArray(json)) { for (const item of json) visit(item, false); return }
    if (!isObject(json)) return
    if (json.type === 'ServerSide' && isComponent(json) && !isRoot) return // a view of its own
    let node
    if (json.type === 'ClientSide' && typeof json.metadata?.type === 'string') {
      node = { json, type: json.metadata.type, id: idOf(json), at: index.length, end: 0 }
      index.push(node)
      visit(Object.fromEntries(Object.entries(json.metadata).filter(([k]) => k !== 'type')), false)
      visit(json.children, false)
      node.end = index.length
      return
    }
    // a button of a form or a toolbar is no component of its own on the wire, but renderers do mark it
    if (json.type === 'Button' && !isRoot) {
      node = { json, type: 'Button', id: idOf(json) || (typeof json.actionId === 'string' ? json.actionId : ''), at: index.length, end: 0, part: true }
      index.push(node)
    }
    for (const value of Object.values(json)) if (value && typeof value === 'object') visit(value, false)
    if (node) node.end = index.length
  }
  visit(root, true)
  indexes.set(root, index)
  return index
}

/**
 * Map handle → {level, json, view, why, candidates}. `view` is the recorded view the JSON is part of.
 */
export function matchTree(tree, model) {
  const result = new Map()
  const pageKeepsViews = hasView(tree)
  const start = pageKeepsViews ? undefined : liveScopes(model)
  matchScope(tree, start, undefined, pageKeepsViews)
  return result

  // The elements of ONE view: `scopes` are the recorded views they can come from (one, when it is known)
  function matchScope(nodes, scopes, viewId, known) {
    const elements = []
    const collect = (list, parent) => {
      for (const node of list) {
        if (node.kind === 'view') {
          const view = model.views.get(node.id)
          result.set(node.h, view
            ? { level: 'certain', json: view.root, view, why: 'Its id is the one the server addresses this view by.' }
            : { level: 'missing', why: node.id ? NOT_SEEN : 'This view has no id.' })
          matchScope(node.children, view ? [view] : [], node.id, true)
          continue
        }
        const element = { node, parent, end: 0, at: elements.length }
        elements.push(element)
        collect(node.children, element)
        element.end = elements.length
      }
    }
    collect(nodes, undefined)
    if (!elements.length) return
    const pool = (scopes ?? []).flatMap((view) => indexOf(view.root).map((c) => ({ ...c, view })))
    if (!known) keepOnlyShown(pool, elements)
    for (const element of elements) {
      result.set(element.node.h, matchOne(element, elements, pool, known && scopes?.length ? '' : scopes?.length ? 'global' : 'none', known))
    }
  }

  function matchOne(element, elements, pool, where, known) {
    const { type, id } = element.node
    const instance = isInstanceId(id) ? model.instances.get(id) : undefined
    if (instance) {
      const c = indexOf(instance.view.root).find((n) => n.json === instance.json)
      if (c?.type === type) return hit('certain', { ...c, view: instance.view }, 'Its id was given to one component only.')
    }
    // the nearest element above whose JSON is certain: what is inside one is inside the other
    let above = element.parent
    while (above && !(result.get(above.node.h)?.level === 'certain' && result.get(above.node.h).at !== undefined)) above = above.parent
    const anchor = above && result.get(above.node.h)
    const inside = anchor && below(anchor, known)
    if (where === 'none' && !inside) return { level: 'missing', why: NOT_SEEN }
    const isPeer = (e) => e.node.type === type && e.node.id === id && (!above || (e.at > above.at && e.at < above.end))
    if (id) {
      const same = (c) => c.id === id && c.type === type
      const near = inside?.filter(same) ?? []
      const found = near.length ? near : pool.filter(same)
      if (found.length === 1) return hit('certain', found[0], 'Its type and id are on one component only.')
      if (!found.length) return { level: 'missing', why: NOT_IN_ANSWER }
      return byOrder(found, elements.filter(near.length ? isPeer : (e) => e.node.id === id && e.node.type === type), element, `${found.length} components have this type and id`)
    }
    const found = (inside ?? pool).filter((c) => !c.id && c.type === type)
    const peers = elements.filter(isPeer)
    if (!found.length) return { level: 'missing', why: NOT_IN_ANSWER }
    if (found.length === 1 && peers.length === 1) {
      const why = `It is the only ${type} without an id in this part of the view.`
      // where the page does not say which view an element is in, the only one recorded can be of another view
      return known ? hit('certain', found[0], why) : hit('position', found[0], why + ' This renderer does not mark its views, so it can be one of another view.')
    }
    return byOrder(found, peers, element, `${found.length} components of this type have no id`)
  }

  /** The components inside a matched one; with those of the views it holds when the page does not mark views. */
  function below(anchor, known) {
    const own = indexOf(anchor.view.root).slice(anchor.at + 1, anchor.end).map((c) => ({ ...c, view: anchor.view }))
    if (known) return own
    const views = new Set()
    addNested(anchor.json, model, views)
    return own.concat([...views].flatMap((view) => indexOf(view.root).map((c) => ({ ...c, view }))))
  }

  function byOrder(found, peers, element, what) {
    const n = peers.indexOf(element)
    if (found.length === peers.length) {
      return { ...hit('position', found[n], `${what}: this is number ${n + 1} of ${found.length}, in order. It can be another one if the page shows them in a different order.`), candidates: found.map((c) => c.json) }
    }
    return {
      level: 'ambiguous', candidates: found.map((c) => c.json), view: found.every((c) => c.view === found[0].view) ? found[0].view : undefined,
      why: `Here the page has ${count(peers.length, 'element')} like this and the JSON ${count(found.length, 'component')}: which one it is cannot be told. A list paints the same component once per row, for example.`,
    }
  }
}

/**
 * Without view ids nothing says which recorded views are still on the page: those with ids of their own
 * and none of them on it are not.
 */
function keepOnlyShown(pool, elements) {
  const onPage = new Set(elements.map((e) => e.node.type + '#' + e.node.id))
  const shown = new Map()
  for (const c of pool) {
    const seen = shown.get(c.view) ?? { ids: 0, found: 0 }
    if (c.id && !c.part) { seen.ids++; if (onPage.has(c.type + '#' + c.id)) seen.found++ }
    shown.set(c.view, seen)
  }
  for (let i = pool.length - 1; i >= 0; i--) { const s = shown.get(pool[i].view); if (s.ids && !s.found) pool.splice(i, 1) }
}

export const NOT_SEEN = 'The answer that drew this view was not recorded.'
export const NOT_IN_ANSWER = 'The recorded answers of this view do not have it: the browser drew it by itself, or got it in a way this panel does not see.'

const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`

const hit = (level, c, why) => ({ level, json: c.json, view: c.view, at: c.at, end: c.end, why, part: c.part })

const hasView = (nodes) => nodes.some((n) => n.kind === 'view' || hasView(n.children))

/** Without view ids on the page: every view an answer was addressed to, and those inside them. */
function liveScopes(model) {
  const views = new Set()
  for (const view of model.targets.values()) { views.add(view); addNested(view.root, model, views) }
  return [...views]
}

/** Adds to `views` the recorded views inside `json`, at any depth. */
function addNested(json, model, views) {
  const visit = (value, isRoot) => {
    if (Array.isArray(value)) { value.forEach((v) => visit(v, false)); return }
    if (!isObject(value)) return
    if (!isRoot && value.type === 'ServerSide' && value.id) {
      const view = model.views.get(value.id)
      if (view && !views.has(view)) { views.add(view); visit(view.root, true) }
      return
    }
    Object.values(value).forEach((v) => { if (v && typeof v === 'object') visit(v, false) })
  }
  visit(json, true)
}

/** A short text that tells one component from another in the tree: its label or title. */
export function labelOf(json) {
  const meta = json?.type === 'ServerSide' ? json : json?.metadata ?? json
  for (const key of ['label', 'title', 'text', 'name', 'serverSideType']) {
    const value = meta?.[key]
    if (typeof value === 'string' && value.trim()) {
      const text = key === 'serverSideType' ? value.split('.').pop() : value.trim().replace(/\s+/g, ' ')
      return text.length > 60 ? text.slice(0, 59) + '…' : text
    }
  }
  return ''
}
