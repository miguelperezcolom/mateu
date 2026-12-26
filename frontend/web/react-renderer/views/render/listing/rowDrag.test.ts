import { test } from 'node:test'
import assert from 'node:assert/strict'
import { carriedIds, makeRowDraggable, pressDrags, rowElementOf } from './rowDrag.ts'

const el = (tagName: string, o: object = {}) => ({ tagName, ...o })

test('a press anywhere in the row drags it: its text, a link, a button, a checkbox', () => {
  for (const pressed of [el('SPAN'), el('TD'), el('A'), el('BUTTON'), el('INPUT', { type: 'checkbox' })]) {
    assert.equal(pressDrags([pressed, el('TD')], 1), true, pressed.tagName)
  }
})

test('a press that means text does not: a field, an editable, a double click', () => {
  for (const pressed of [el('INPUT', { type: 'text' }), el('INPUT'), el('TEXTAREA'), el('SELECT'), el('UI5-INPUT'), el('DIV', { isContentEditable: true })]) {
    assert.equal(pressDrags([pressed, el('TD')], 1), false, pressed.tagName)
  }
  assert.equal(pressDrags([el('SPAN')], 2), false)
})

test('the row is the record of several lines when there is one, else the nearest row', () => {
  const found = (answers: Record<string, string>) => rowElementOf<string>({ closest: (s) => Object.entries(answers).find(([k]) => s.includes(k))?.[1] ?? null })
  assert.equal(found({ '.mateu-record': 'tbody', tr: 'tr' }), 'tbody')
  assert.equal(found({ tr: 'tr' }), 'tr')
  assert.equal(found({}), null)
})

test('the row element itself is the drag source and carries the selection', () => {
  const on: Record<string, (e: unknown) => void> = {}
  const row = { draggable: false, dataset: {} as Record<string, string>, addEventListener: (n: string, f: (e: unknown) => void) => { on[n] = f }, removeEventListener: (n: string) => { delete on[n] }, removeAttribute() { this.draggable = false } }
  const undo = makeRowDraggable(row as never, 'application/x-mateu-artwork', () => carriedIds('a1', ['a1', 'a2']))
  assert.equal(row.draggable, true)
  const data: Record<string, string> = {}
  on['dragstart']({ dataTransfer: { types: [], effectAllowed: '', setData: (k: string, v: string) => { data[k] = v } } })
  assert.deepEqual(JSON.parse(data['application/x-mateu-artwork']), ['a1', 'a2'])
  undo()
  assert.equal(row.draggable, false)
  assert.deepEqual(Object.keys(on), [])
  assert.deepEqual(carriedIds('a3', ['a1', 'a2']), ['a3'])
})
