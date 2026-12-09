import { test } from 'node:test'
import assert from 'node:assert/strict'
import { afterCommit, gridKeyIntent, movedFocus } from './matrixKeys.ts'

test('arrows move, Shift+arrows extend', () => {
  assert.deepEqual(gridKeyIntent({ key: 'ArrowDown' }), { kind: 'move', dr: 1, dc: 0, extend: false })
  assert.deepEqual(gridKeyIntent({ key: 'ArrowLeft', shiftKey: true }), { kind: 'move', dr: 0, dc: -1, extend: true })
})

test('Space selects, Ctrl/⌘+Space toggles, Escape clears, Enter/F2 edit, a character types', () => {
  assert.deepEqual(gridKeyIntent({ key: ' ' }), { kind: 'select' })
  assert.deepEqual(gridKeyIntent({ key: ' ', ctrlKey: true }), { kind: 'toggle' })
  assert.deepEqual(gridKeyIntent({ key: ' ', metaKey: true }), { kind: 'toggle' })
  assert.deepEqual(gridKeyIntent({ key: 'Escape' }), { kind: 'clear' })
  assert.deepEqual(gridKeyIntent({ key: 'Enter' }), { kind: 'edit' })
  assert.deepEqual(gridKeyIntent({ key: 'F2' }), { kind: 'edit' })
  assert.deepEqual(gridKeyIntent({ key: '7' }), { kind: 'type', char: '7' })
  assert.deepEqual(gridKeyIntent({ key: '-' }), { kind: 'type', char: '-' })
  assert.deepEqual(gridKeyIntent({ key: 'v', ctrlKey: true }), { kind: 'none' }) // paste is the clipboard's
  assert.deepEqual(gridKeyIntent({ key: 'Tab' }), { kind: 'none' })
})

test('focus stays inside the grid; Enter commits down, Tab right', () => {
  assert.deepEqual(movedFocus({ r: 0, c: 0 }, -1, -1, 3, 4), { r: 0, c: 0 })
  assert.deepEqual(movedFocus({ r: 2, c: 3 }, 1, 1, 3, 4), { r: 2, c: 3 })
  assert.deepEqual(afterCommit({ r: 1, c: 1 }, 'enter', 3, 4), { r: 2, c: 1 })
  assert.deepEqual(afterCommit({ r: 1, c: 1 }, 'tab', 3, 4), { r: 1, c: 2 })
  assert.deepEqual(afterCommit({ r: 1, c: 1 }, 'shiftTab', 3, 4), { r: 1, c: 0 })
  assert.deepEqual(afterCommit({ r: 1, c: 1 }, 'blur', 3, 4), { r: 1, c: 1 })
})
