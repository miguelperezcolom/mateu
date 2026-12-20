// A grid field edited in its rows (core/gridRows.mjs): the server's inlineEditing draws an editor
// per cell (no dialog), a cell's edit is the list's new value, a refused save marks the broken cells
// and leaves alone a row just added and still empty. The corpus rules run in test-conformance.mjs.
// Run: node test-grid-rows.mjs (npm test runs it with the other suites).
import './test-locale.mjs'
import assert from 'node:assert/strict'
import { hostCellEditOf, rowsRefusalOf, rowsInPlaceAtomOf, isModalRowEditor } from './reduceContexts.mjs'

let passed = 0
const test = (name, fn) => { fn(); passed++; console.log('  ✓ ' + name) }

const lines = {
  type: 'FormField', fieldId: 'lines', label: 'Lines', dataType: 'array', stereotype: 'grid', inlineEditing: true,
  columns: [
    { type: 'ClientSide', metadata: { type: 'GridColumn', id: 'concept', label: 'Concept', editable: true, editorType: 'text' } },
    { type: 'ClientSide', metadata: { type: 'GridColumn', id: 'quantity', label: 'Quantity', editable: true, editorType: 'integer' } },
    { type: 'ClientSide', metadata: { type: 'GridColumn', id: 'amount', label: 'Amount', dataType: 'money' } },
  ],
  attributes: [{ key: 'rowValidations', value: [
    { fieldId: 'concept', condition: "state['concept']", message: 'Cannot be empty' },
    { fieldId: 'quantity', condition: 'state.quantity >= 1', message: 'Must be at least 1' },
  ] }],
}

test('a grid edited in its rows is not the dialog editor: an editor per editable cell, values for the rest', () => {
  assert.equal(isModalRowEditor(lines), false)
  const atom = rowsInPlaceAtomOf(lines, [{ _rowNumber: 'a', concept: 'Minibar', quantity: 3, amount: 13.5 }])
  assert.equal(atom.isRowsInPlace, true)
  assert.deepEqual(atom.headers.map((h) => h.label), ['Concept', 'Quantity', 'Amount'])
  const [concept, quantity, amount] = atom.rows[0].cells
  assert.deepEqual([concept.fieldId, concept.isInRowText, concept.value], ['lines#0#concept', true, 'Minibar'])
  assert.deepEqual([quantity.isInRowNumber, quantity.value], [true, 3])
  assert.deepEqual([amount.isInRowValue, amount.text], [true, '13.5'])
  assert.equal(atom.addActionId, 'lines_add')
  assert.equal(atom.rows[0].removeActionId, 'lines_remove')
  assert.equal(Number(atom.stackBelow), (9 + 6 + 5 + 3.5) * 16)
})

test('says there are no rows yet, by the grid\'s name', () => {
  assert.equal(rowsInPlaceAtomOf(lines, []).emptyText, 'No lines added yet.')
})

test('a cell\'s edit is the list\'s new rows, the draft\'s if it has them', () => {
  const state = { lines: [{ concept: 'A' }, { concept: 'B' }] }
  assert.deepEqual(hostCellEditOf('lines#1#concept', {}, state, 'C'), { fieldId: 'lines', value: [{ concept: 'A' }, { concept: 'C' }] })
  assert.deepEqual(hostCellEditOf('lines#0#concept', { lines: [{ concept: 'X' }] }, state, ''), { fieldId: 'lines', value: [{ concept: null }] })
  assert.equal(hostCellEditOf('concept', {}, state, 'C'), null)
  assert.equal(hostCellEditOf('lines#7#concept', {}, state, 'C'), null)
})

test('a refused save names the broken cells by their editors, and skips a row just added and empty', () => {
  const tree = { type: 'ServerSide', children: [lines] }
  const refusal = rowsRefusalOf(tree, { lines: [
    { _rowNumber: 'a', concept: 'Minibar', quantity: 3 },
    { _rowNumber: 'b', concept: '', quantity: 0 },
    { _rowNumber: 'c', concept: '', quantity: 0, _initial: {} },
  ] })
  assert.deepEqual(refusal.missing, ['lines#1#concept', 'lines#1#quantity'])
  assert.deepEqual(refusal.messages, { 'lines#1#concept': 'Cannot be empty', 'lines#1#quantity': 'Must be at least 1' })
  assert.deepEqual(rowsRefusalOf(tree, { lines: [{ concept: '' }] }, ['other']).missing, [])
})

console.log(`\n${passed} grid-rows tests OK`)
