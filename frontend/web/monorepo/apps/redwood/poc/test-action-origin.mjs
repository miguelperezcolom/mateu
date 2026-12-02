// The request's origin (actionOrigin.mjs): what the last input says, the caller's own word, an
// agent's hold — the port of libs/mateu infra/ui/actionOrigin.test.ts.
import assert from 'node:assert/strict'
import { actionOriginOf, controlIdOf, fieldIdOf, holdOriginKind, installActionOriginTracker, kindOfInput, resetActionOrigin, withOriginKind, INPUT_WINDOW_MS } from './actionOrigin.mjs'

let passed = 0
const test = (name, fn) => { resetActionOrigin(); fn(); passed++; console.log('  ✓', name) }
const el = (attrs) => ({ id: attrs.id || '', getAttribute: (k) => attrs[k] ?? null, closest: () => null })

test('a click just before is a click, a key alone a shortcut', () => {
  assert.equal(kindOfInput({ kind: 'pointer', at: 100 }, 150), 'click')
  assert.equal(kindOfInput({ kind: 'keyboard', at: 100 }, 150), 'shortcut')
  assert.equal(kindOfInput({ kind: 'pointer', at: 100 }, 100 + INPUT_WINDOW_MS + 1), null)
})
test('the control is its id, else its action', () => {
  assert.equal(controlIdOf(el({ id: 'save' })), 'save')
  assert.equal(controlIdOf(el({ 'data-action-id': 'translate' })), 'translate')
})
test('the caller\'s word wins; a click carries its control', () => {
  assert.deepEqual(actionOriginOf({ kind: 'trigger' }, {}, 150, { kind: 'pointer', at: 100 }), { kind: 'trigger' })
  assert.deepEqual(actionOriginOf(null, { _fieldId: 'name' }, 150, { kind: 'pointer', at: 100, target: el({ id: 'b1' }) }),
    { kind: 'click', controlId: 'b1', fieldId: 'name' })
  assert.equal(actionOriginOf(null, {}, 150, null), undefined)
})
test('an agent scope or hold marks everything as the agent\'s', () => {
  assert.deepEqual(withOriginKind('agent', () => actionOriginOf(null, {}, 150, null)), { kind: 'agent' })
  const release = holdOriginKind('agent')
  assert.deepEqual(actionOriginOf(null, {}, 150, null), { kind: 'agent' })
  release()
  assert.equal(actionOriginOf(null, {}, 150, null), undefined)
})
test('the tracker remembers the last click or key and the first identified control on its path', () => {
  const on = {}
  const doc = { addEventListener: (type, l) => { assert.ok(!on[type], 'installed once'); on[type] = l } }
  installActionOriginTracker(doc)
  installActionOriginTracker(doc)
  on.click({ composedPath: () => [el({}), el({ 'data-action-id': 'save' })] })
  assert.deepEqual(actionOriginOf(null, {}), { kind: 'click', controlId: 'save' })
  on.keydown({ composedPath: () => [] })
  assert.deepEqual(actionOriginOf(null, {}), { kind: 'shortcut' })
  on.click({})
  assert.deepEqual(actionOriginOf(null, {}), { kind: 'click' })
})
test('the field is the declared one, else the control\'s nearest field', () => {
  assert.equal(fieldIdOf({ _fieldId: ' name ' }, null), 'name')
  assert.equal(fieldIdOf({}, { closest: () => ({ getAttribute: () => 'email' }) }), 'email')
  assert.equal(fieldIdOf({}, null), undefined)
})
console.log(`test-action-origin: ${passed} passed`)
