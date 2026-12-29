import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Model, stateOf, viewsOnPage } from '../core/model.js'
import { labelOf, matchTree, NOT_SEEN } from '../core/match.js'

const client = (type, id, children = [], meta = {}) => ({ type: 'ClientSide', id, metadata: { type, ...meta }, children })
const server = (id, serverSideType, children, more = {}) => ({ type: 'ServerSide', id, serverSideType, children, ...more })
let seq = 0
const answer = (fragments, sent = {}) => ({ seq: ++seq, sent, increments: [{ fragments: [].concat(fragments) }] })
const to = (targetComponentId, component, more = {}) => ({ targetComponentId, component, action: 'Replace', ...more })

let handle = 0
const el = (type, id, ...children) => ({ h: 'c' + ++handle, kind: 'component', type, id: id ?? '', tag: 'div', children })
const view = (id, ...children) => ({ h: 'v' + ++handle, kind: 'view', type: '', id, tag: 'mateu-component', children })
const model = (...answers) => { const m = new Model(); answers.forEach((a) => m.apply(a)); return m }

test('an id that is on one component is certain', () => {
  const total = client('FormField', 'total')
  const dom = el('FormField', 'total')
  const m = matchTree([view('v1', dom)], model(answer(to('v1', server('v1', 'Order', [client('Form', null, [total])])))))
  assert.equal(m.get(dom.h).json, total)
  assert.equal(m.get(dom.h).level, 'certain')
})

test('the same id in two views goes to each its own', () => {
  const [a, b] = [client('FormField', 'name'), client('FormField', 'name')]
  const [da, db] = [el('FormField', 'name'), el('FormField', 'name')]
  const m = matchTree([view('v1', da, view('v2', db))], model(answer(to('v1', server('v1', 'A', [a, server('v2', 'B', [b])])))))
  assert.equal(m.get(da.h).json, a)
  assert.equal(m.get(db.h).json, b)
})

test('without ids: the only one is certain, several go by order and say so', () => {
  const [x, y] = [client('Card', null), client('Card', null)]
  const form = client('Form', null, [x, y])
  const [f, d1, d2] = [el('Form'), el('Card'), el('Card')]
  f.children = [d1, d2]
  const m = matchTree([view('v1', f)], model(answer(to('v1', server('v1', 'A', [form])))))
  assert.deepEqual([m.get(f.h).level, m.get(d1.h).level, m.get(d2.h).level], ['certain', 'position', 'position'])
  assert.deepEqual([m.get(d1.h).json, m.get(d2.h).json], [x, y])
})

test('when the counts differ no JSON is chosen: the candidates are given', () => {
  const dom = el('Card')
  const m = matchTree([view('v1', dom)], model(answer(to('v1', server('v1', 'A', [client('Card', null), client('Card', null)])))))
  assert.equal(m.get(dom.h).level, 'ambiguous')
  assert.equal(m.get(dom.h).json, undefined)
  assert.equal(m.get(dom.h).candidates.length, 2)
})

test('on a page that does not mark its views the only one is not certain', () => {
  const dom = el('Form')
  const m = matchTree([dom], model(answer(to('ux_main', server('v1', 'A', [client('Form', null)])))))
  assert.equal(m.get(dom.h).level, 'position')
})

test('a view that was not recorded has no JSON and says why', () => {
  const dom = el('Card', 'x')
  const m = matchTree([view('other', dom)], model())
  assert.deepEqual([m.get(dom.h).level, m.get(dom.h).why], ['missing', NOT_SEEN])
})

test('the "no id" placeholder of the backends is not an id', () => {
  const dom = el('Text')
  const text = client('Text', 'fieldId')
  assert.equal(matchTree([view('v1', dom)], model(answer(to('v1', server('v1', 'A', [text]))))).get(dom.h).json, text)
})

test('an action answered with the view again: the element keeps the first id, the JSON is the new one', () => {
  const after = client('Text', 't')
  const dom = el('Text', 't')
  const m = model(answer(to('v1', server('v1', 'A', [client('Text', 't')]))), answer(to('v1', server('fresh', 'A', [after]))))
  assert.equal(matchTree([view('v1', dom)], m).get(dom.h).json, after)
})

test('an answer with values only changes the values', () => {
  const m = model(answer(to('v1', server('v1', 'A', []), { state: { a: 1 }, data: { d: 1 } })), answer({ targetComponentId: 'v1', state: { a: 2 } }))
  assert.deepEqual([m.views.get('v1').state.json, m.views.get('v1').data.json], [{ a: 2 }, { d: 1 }])
  assert.notEqual(m.views.get('v1').state.source, m.views.get('v1').source)
})

test('an overlay added by a later answer belongs to the view, and replaces the one with its id', () => {
  const drawer = client('Drawer', 'd')
  const m = model(answer(to('v1', server('v1', 'A', []))), answer(to('v1', client('Drawer', 'd'), { action: 'Add' })), answer(to('v1', drawer, { action: 'Add' })))
  assert.deepEqual(m.views.get('v1').root.children, [drawer])
})

test('a structure the server left out is the one seen with that hash, also after a page load', () => {
  const m = model(answer(to('ux', server('v1', 'A', [client('Text', 't')], { structureHash: 'h1' }))))
  m.reset()
  m.apply(answer({ targetComponentId: 'ux', component: null, state: { a: 1 } }, { knownStructureHash: 'h1', initiatorComponentId: 'ux' }))
  assert.equal(m.views.get('v1').root.children[0].id, 't')
  m.apply(answer({ targetComponentId: 'ux', component: null }, { knownStructureHash: 'never seen', initiatorComponentId: 'ux' }))
  assert.equal(m.views.has('ux'), false)
})

test('a malformed answer is passed over', () => {
  const m = new Model()
  m.apply({ seq: 1, sent: null, increments: [null, 3, { fragments: 'x' }, { fragments: [null, { targetComponentId: 4 }, { targetComponentId: 'a', component: { type: 'ServerSide', children: 'no' } }] }] })
  assert.deepEqual([...matchTree([view('a', el('Card'))], m).values()].map((r) => r.level), ['certain', 'missing'])
})

test('labels come from what the reader sees', () => {
  assert.equal(labelOf(client('Button', 'x', [], { label: 'Save' })), 'Save')
  assert.equal(labelOf(server('x', 'io.acme.OrderPage', [])), 'OrderPage')
})

test('an answer changes the values it names, keeps the rest and says what they were', () => {
  const m = model(answer(to('v1', server('v1', 'A', [], { initialData: { a: 1, b: 2 } }))))
  assert.deepEqual(stateOf(m.views.get('v1')).json, { a: 1, b: 2 })
  m.apply(answer({ targetComponentId: 'v1', state: { a: 1, b: 3 } }))
  m.apply(answer({ targetComponentId: 'v1', data: { rows: [1] } }))
  const v = m.views.get('v1')
  assert.deepEqual([v.state.json, [...v.state.changed]], [{ a: 1, b: 3 }, [['b', 2]]])
  assert.deepEqual([v.data.json, v.data.changed.size], [{ rows: [1] }, 0])
  m.apply(answer({ targetComponentId: 'v1', state: { a: 9 } }))
  assert.deepEqual([v.state.json, [...v.state.changed]], [{ a: 9, b: 3 }, [['a', 1]]])
})

test('a view drawn again keeps its values, another in its place does not', () => {
  const m = model(answer(to('v1', server('v1', 'A', []), { state: { a: 1 } })), answer(to('v1', server('v1', 'A', []))))
  assert.deepEqual(m.views.get('v1').state.json, { a: 1 })
  m.apply(answer(to('v1', server('v1', 'B', []))))
  assert.equal(stateOf(m.views.get('v1')), undefined)
})

test('the state and data of the app are replaced whole; what the browser sends counts too', () => {
  const m = new Model()
  m.apply({ seq: 1, sent: { appState: { hotel: 'A' } }, increments: [{ appData: { badge: 1 }, fragments: [] }] })
  assert.deepEqual([m.app.state.json, m.app.state.sent, m.app.data.json], [{ hotel: 'A' }, true, { badge: 1 }])
  m.apply({ seq: 2, sent: {}, increments: [{ appState: { user: 'x' } }] })
  assert.deepEqual([m.app.state.json, m.app.state.sent], [{ user: 'x' }, undefined])
})

test('the views on the page, outermost first', () => {
  const inner = view('v2', el('Card'))
  const m = model(answer(to('v1', server('v1', 'A', [server('v2', 'B', [client('Card', null)])]))))
  const roots = [view('v1', inner)]
  assert.deepEqual(viewsOnPage(roots, matchTree(roots, m)).map((v) => [v.view.root.id, v.depth]), [['v1', 0], ['v2', 1]])
})
