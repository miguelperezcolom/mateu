import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Model, pathOf } from '../core/model.js'
import { HIDDEN, isWhole } from '../core/redact.js'
import { readFileSync } from 'node:fs'
import { behaviourOf } from '../core/behaviour.js'
import { aboutValue, readValue } from '../core/schema.js'
import { pageAgent } from '../page/agent.js'

test('a text stays a text; the rest is read as JSON', () => {
  assert.deepEqual(readValue('12', 'a'), { value: '12' })
  assert.deepEqual([readValue('12', 1), readValue('false', true), readValue('[1]', [])], [{ value: 12 }, { value: false }, { value: [1] }])
  assert.deepEqual([readValue('hello', null), readValue('3', null)], [{ value: 'hello' }, { value: 3 }])
  assert.ok(readValue('x', 1).error)
})

test('what hides something is not whole', () => {
  assert.deepEqual([isWhole('a'), isWhole(null), isWhole(HIDDEN), isWhole(`Bearer ${HIDDEN}`)], [true, true, false, false])
})

test('the path to a component', () => {
  const field = { type: 'ClientSide' }
  const root = { children: [{}, { metadata: { content: field } }] }
  assert.deepEqual(pathOf(root, field), ['children', 1, 'metadata', 'content'])
  assert.equal(pathOf(root, {}), undefined)
})

test('a view read from the page takes the place of the recorded one and keeps its values', () => {
  const m = new Model()
  m.adopt('v1', { type: 'ServerSide', id: 'v1', serverSideType: 'A', children: [] })
  assert.equal(m.views.get('v1').source, undefined)
  m.apply({ seq: 4, increments: [{ fragments: [{ targetComponentId: 'v1', state: { a: 1 } }] }] })
  const edited = { type: 'ServerSide', id: 'v1', serverSideType: 'A', children: [], title: 'new' }
  m.adopt('v1', edited)
  assert.deepEqual([m.views.get('v1').root, m.views.get('v1').state.json], [edited, { a: 1 }])
})

// the agent as it runs in the page, over a page of one view
function pageOf(view) {
  const el = { nodeType: 1, localName: 'mateu-component', id: 'v1', isConnected: true, children: [], hasAttribute: () => false, getAttribute: () => null, ...view }
  globalThis.window = {}
  globalThis.document = { documentElement: {}, children: [el], querySelector: () => null }
  const h = JSON.parse(pageAgent('tree')).roots[0].h
  return { el, set: (change) => JSON.parse(pageAgent('set', { handles: [h], type: 'A', ...change })), holds: (e) => JSON.parse(pageAgent('holds', [{ handles: [h], type: 'A', ...e }]))[0] }
}

test('an edit reaches the page, copying only what is on the way', () => {
  const other = {}
  const component = { serverSideType: 'A', initialData: { a: 1, b: 2 }, children: [{ label: 'x' }, other] }
  const typed = []
  const { el, set, holds } = pageOf({ component, state: { b: 3 }, data: { rows: [1] }, adoptEditedState(key, next) { typed.push(key); this.state = next } })
  assert.equal(set({ kind: 'metadata', path: ['children', 0, 'label'], before: 'x', after: 'y' }), true)
  assert.deepEqual([el.component.children[0].label, component.children[0].label, el.component.children[1] === other], ['y', 'x', true])
  assert.equal(set({ kind: 'state', path: ['a'], before: 1, after: 5 }), true)
  assert.deepEqual([el.state, typed], [{ a: 5, b: 3 }, ['a']])
  assert.equal(set({ kind: 'data', path: ['rows', 0], before: 1, after: 9 }), true)
  assert.deepEqual(el.data, { rows: [9] })
  assert.deepEqual([holds({ kind: 'state', path: ['a'], after: 5 }), holds({ kind: 'state', path: ['a'], after: 1 })], [true, false])
})

test('an edit of something the page no longer holds is not applied', () => {
  const { el, set } = pageOf({ component: { serverSideType: 'A', children: [] }, state: { a: 1 }, data: {} })
  assert.equal(set({ kind: 'state', path: ['a'], before: 2, after: 3 }), false)
  assert.equal(set({ kind: 'state', path: ['a'], before: 1, after: 3, type: 'B' }), false)
  assert.deepEqual(el.state, { a: 1 })
})

const schema = JSON.parse(readFileSync(new URL('../schema/wire.json', import.meta.url)))

test('the schema is the one of Mateu', () => {
  assert.equal(readFileSync(new URL('../schema/wire.json', import.meta.url), 'utf8'), readFileSync(new URL('../../../../backend/shared/uidl/wire-schema.json', import.meta.url), 'utf8'))
})

test('the schema says which values a property takes', () => {
  const button = { type: 'ClientSide', metadata: { type: 'Button', buttonStyle: 'primary', disabled: false, label: 'x' } }
  const root = { type: 'ServerSide', children: [button] }
  const about = (...path) => aboutValue(schema, root, ['children', 0, 'metadata', ...path])
  assert.ok(about('buttonStyle').options.includes('tertiary'))
  assert.deepEqual(about('disabled').options, [true, false])
  assert.equal(about('label').type, 'string')
  assert.equal(about('nothing'), undefined)
  assert.deepEqual([readValue('12', null, { type: 'string' }), readValue('null', null, { type: 'string' })], [{ value: '12' }, { value: null }])
  assert.ok(readValue('1.5', null, { type: 'integer' }).error)
  assert.ok(readValue('12', null, { type: 'array' }).error)
})

test('what a view does', () => {
  const does = behaviourOf({ type: 'ServerSide', id: 'v',
    actions: [{ id: 'save', validationRequired: true }, { id: 'ping', restAction: { source: { url: '/ping', method: 'post' } } }],
    triggers: [{ type: 'OnValueChange', propertyName: 'city', actionId: 'save', condition: 'state.city' }],
    children: [{ type: 'ClientSide', metadata: { type: 'FormField', fieldId: 'city', optionsSource: { ref: 'cities' } } }, { type: 'ServerSide', id: 'inner', actions: [{ id: 'other' }], children: [] }],
  })
  assert.deepEqual(does.actions.map((a) => [a.title, a.note]), [['save', 'Runs on the server · validates first'], ['ping', 'REST call: POST /ping']])
  assert.deepEqual(does.triggers.map((t) => [t.title, t.note, t.action]), [['When city changes', 'if state.city', 'save']])
  assert.deepEqual(does.sources.map((x) => [x.title, x.note]), [['Action ping', 'POST /ping'], ['FormField #city, optionsSource', 'source “cities”']])
})
