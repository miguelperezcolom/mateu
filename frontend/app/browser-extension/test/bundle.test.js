import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isManifestUrl, readBundle } from '../core/bundle.js'
import { matchTree } from '../core/match.js'
import { Model, viewsOnPage } from '../core/model.js'
import { withScreen } from '../core/screen.js'

const client = (type, id, extra = {}) => ({ type: 'ClientSide', id, metadata: { type, ...extra }, children: [] })
const answer = (component, more = {}) => ({ commands: [], messages: [], fragments: [{ targetComponentId: null, component, action: 'Replace', ...more }] })
const shell = answer(client('App', 'app'))
const entry = (route, content, more = {}) => ({ route, syncPath: route.slice(1) || '_no_route', ok: true, json: JSON.stringify(shell), contentJson: content && JSON.stringify(content), ...more })
const URL_ = 'https://a.com/ui/manifest.json'
const bundle = (entries, routes = []) => readBundle(URL_, JSON.stringify({ entries, routes: { routes } }))
const list = answer({ type: 'ServerSide', id: 'v1', serverSideType: 'Orders', initialData: {}, children: [client('Crud', 'crud')] }, { state: { size: 10 } })

test('a manifest is told from the web app manifest of the same name', () => {
  assert.ok(isManifestUrl(URL_ + '?v=1'))
  assert.ok(!isManifestUrl('https://a.com/mateu/v3/manifest'))
  assert.equal(readBundle(URL_, '{"name":"App","icons":[]}'), null)
  assert.equal(readBundle(URL_, 'not json'), null)
})

test('a page under the bundle has a path in it; another does not', () => {
  const b = bundle([entry('/')])
  assert.deepEqual(b.pathOf('https://a.com/ui/orders/?q=x#top'), { path: '/orders', query: { q: 'x' } })
  assert.equal(b.pathOf('https://a.com/uiother/orders'), null)
  assert.equal(b.pathOf('https://b.com/ui/orders'), null)
})

test('a route answers the shell and its screen, with the values of the path and the query', () => {
  const b = bundle([entry('/'), entry('/orders/:id', list), entry('/orders/new', answer(client('Form', 'new')))],
    [{ route: '/orders/:id', defaultParams: { size: 5, tab: 'lines' }, fixedParams: { kind: 'sale' } }])
  const [first, screen] = b.answers({ path: '/orders/a%20b', query: { q: 'x', id: 'not this' } })
  assert.equal(first.fragments[0].component.metadata.type, 'App')
  assert.deepEqual(screen.fragments[0].state, { size: 10, tab: 'lines', q: 'x', id: 'a b', kind: 'sale' })
  assert.deepEqual(screen.fragments[0].component.initialData, { id: 'a b' })
  assert.equal(b.answers({ path: '/orders/new', query: {} })[1].fragments[0].component.id, 'new')
  assert.deepEqual(b.answers({ path: '/nothing/here/at/all', query: {} }), [])
})

test('a route that was not exported is not answered', () => {
  assert.deepEqual(bundle([entry('/orders', undefined, { ok: false, json: null }), entry('/x')]).answers({ path: '/orders', query: {} }), [])
})

const loaded = (...answers) => {
  const model = new Model()
  answers.forEach((a, i) => model.apply({ seq: i + 1, increments: [a], sent: {} }))
  return model
}
const shown = (model, roots) => { const matches = matchTree(roots, model); return { roots: withScreen(roots, matches, model), matches } }

test('a screen without marks is shown from its JSON, and its values with it', () => {
  const model = loaded(shell, list)
  const { roots, matches } = shown(model, [])
  assert.deepEqual([roots.length, roots[0].kind, roots[0].id, roots[0].children[0].type], [1, 'view', 'v1', 'Crud'])
  assert.ok(roots[0].unplaced && roots[0].children[0].unplaced)
  assert.equal(matches.get(roots[0].children[0].h).json.id, 'crud')
  assert.deepEqual(viewsOnPage(roots, matches).map((v) => v.view), [model.screen])
})

test('a screen the marks lead to is not shown twice', () => {
  const mark = { h: 'c1', kind: 'component', type: 'Crud', id: 'crud', tag: 'div', children: [] }
  assert.equal(shown(loaded(shell, list), [mark]).roots.length, 1)
})

test('an answer to an action of the screen takes its place; one for another element does not', () => {
  const model = loaded(shell, list)
  const next = answer({ type: 'ServerSide', id: 'v2', serverSideType: 'Orders', children: [] }, { targetComponentId: 'v1' })
  model.apply({ seq: 3, increments: [next], sent: {} })
  assert.equal(model.screen.root.id, 'v2')
  model.apply({ seq: 4, increments: [answer(client('Text', 't'), { targetComponentId: 'island' })], sent: {} })
  assert.equal(model.screen.root.id, 'v2')
})
