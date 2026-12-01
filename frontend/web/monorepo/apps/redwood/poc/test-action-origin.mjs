// The request's origin (actionOrigin.mjs): what the last input says, the caller's own word, an
// agent's hold — the port of libs/mateu infra/ui/actionOrigin.test.ts.
import assert from 'node:assert/strict'
import { actionOriginOf, controlIdOf, holdOriginKind, kindOfInput, resetActionOrigin, withOriginKind, INPUT_WINDOW_MS } from './actionOrigin.mjs'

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
console.log(`test-action-origin: ${passed} passed`)
