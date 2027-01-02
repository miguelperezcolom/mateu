// A grid field edited in its rows (core/gridRows.mjs): the server's inlineEditing draws an editor
// per cell (no dialog), a cell's edit is the list's new value, a refused save marks the broken cells
// and leaves alone a row just added and still empty. The corpus rules run in test-conformance.mjs.
// Run: node test-grid-rows.mjs (npm test runs it with the other suites).
import './test-locale.mjs'
import assert from 'node:assert/strict'
import { hostCellEditOf, rowsRefusalOf, rowsInPlaceAtomOf, isModalRowEditor } from './reduceContexts.mjs'
import { stackRowsInPlace, installRowsInPlace } from './core/gridRows.mjs'
import { makeDom, sleep } from './test-harness-dom.mjs'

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
  assert.deepEqual([amount.isInRowValue, amount.text], [true, '13.50'])
  assert.equal(atom.addActionId, 'lines_add')
  assert.equal(atom.rows[0].removeActionId, 'lines_remove')
  const fixed = rowsInPlaceAtomOf({ ...lines, rowsNotCreatable: true, rowsNotDeletable: true }, [{ _rowNumber: 'a' }])
  assert.deepEqual([fixed.addActionId, fixed.rows[0].removeActionId], ['', ''], 'fixed rows: neither button')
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

test('every in-cell editor: a choice with its options, a switch, a date; a grid with no name says there is no data', () => {
  const field = { ...lines, label: '', columns: [
    { type: 'ClientSide', metadata: { type: 'GridColumn', id: 'kind', label: 'Kind', editable: true, editorType: 'select', editorOptions: [{ value: 'A' }, { value: 'B', label: 'Bee' }] } },
    { type: 'ClientSide', metadata: { type: 'GridColumn', id: 'paid', label: 'Paid', editable: true, editorType: 'boolean' } },
    { type: 'ClientSide', metadata: { type: 'GridColumn', id: 'on', label: 'On', editable: true, editorType: 'date' } },
    { type: 'ClientSide', metadata: { type: 'GridColumn', id: 'price', label: 'Price', editable: true, editorType: 'number' } },
  ] }
  const atom = rowsInPlaceAtomOf(field, [{ kind: { value: 'B' }, paid: 1, on: '2026-12-21', price: '' }])
  const [kind, paid, on, price] = atom.rows[0].cells
  assert.deepEqual([kind.isInRowSelect, kind.value, kind.options], [true, 'B', [{ value: 'A', label: 'A' }, { value: 'B', label: 'Bee' }]])
  assert.deepEqual([paid.isInRowBoolean, paid.value], [true, true])
  assert.deepEqual([on.isInRowDate, on.value], [true, '2026-12-21'])
  assert.equal(price.value, null)
  assert.equal(rowsInPlaceAtomOf(field, []).emptyText, 'No data')
})

test('a cell edit for a list that is not there, or a refusal with no tree, changes nothing', () => {
  assert.equal(hostCellEditOf('lines#0#concept', null, null, 'C'), null)
  assert.deepEqual(rowsRefusalOf(null, null), { missing: [], messages: {} })
})

// ── in the page ────────────────────────────────────────────────────────────────────────────────

/** A drawn grid edited in its rows: one row per entry of `values` (its concept cell's input). */
function drawnGrid(dom, values, { below = 600, width = 400 } = {}) {
  const { el, doc } = dom
  const host = el('div', { 'data-rows-in-place': 'lines', 'data-stack-below': String(below), box: { width } })
  for (const v of values) host.appendChild(rowOf(dom, v))
  host.appendChild(el('button', { class: 'mateu-rows-in-place-add' }))
  doc.body.appendChild(host)
  return host
}
function rowOf({ el }, value) {
  const input = el('input', { value })
  input.value = value
  const editor = el('oj-input-text', { 'data-field-id': 'x' }, input)
  return el('div', { class: 'mateu-rows-in-place-row' }, el('div', { class: 'mateu-rows-in-place-cell', 'data-col': 'concept' }, editor))
}
function domWithObservers() {
  const dom = makeDom()
  const observers = { mutation: null, resized: [] }
  dom.win.MutationObserver = class { constructor(cb) { observers.mutation = cb } observe() {} }
  dom.win.ResizeObserver = class { constructor(cb) { this.cb = cb; observers.resize = cb } observe(t) { observers.resized.push(t) } }
  dom.win.requestAnimationFrame = (fn) => setTimeout(fn, 0)
  return { dom, observers }
}

test('rows stack where the cells do not fit, and unstack where they do', () => {
  const dom = makeDom()
  const host = drawnGrid(dom, ['A'], { below: 600, width: 400 })
  stackRowsInPlace(host)
  assert.equal(host.classList.contains('mateu-rows-stacked'), true)
  host.box({ width: 900 })
  stackRowsInPlace(host)
  assert.equal(host.classList.contains('mateu-rows-stacked'), false)
  stackRowsInPlace(null)
})

const asyncTests = []
const testAsync = (name, fn) => asyncTests.push([name, fn])

testAsync('"+" puts the focus in the new row\'s first cell once the row is drawn; installing twice is once', async () => {
  const { dom, observers } = domWithObservers()
  const host = drawnGrid(dom, ['A'])
  installRowsInPlace(dom.doc)
  installRowsInPlace(dom.doc)
  assert.deepEqual(observers.resized, [host])
  assert.equal(host.classList.contains('mateu-rows-stacked'), true)
  observers.resize([{ target: host }])
  host.querySelector('.mateu-rows-in-place-add').click()
  host.insertBefore(rowOf(dom, ''), host.querySelector('.mateu-rows-in-place-add'))
  observers.mutation()
  const rows = host.querySelectorAll('.mateu-rows-in-place-row')
  assert.equal(dom.doc.activeElement, rows[1].querySelector('input'))
})

testAsync('"+" waits frames for an editor JET draws late', async () => {
  const { dom, observers } = domWithObservers()
  const host = drawnGrid(dom, ['A'])
  installRowsInPlace(dom.doc)
  host.querySelector('.mateu-rows-in-place-add').click()
  const late = dom.el('div', { class: 'mateu-rows-in-place-row' })
  host.insertBefore(late, host.querySelector('.mateu-rows-in-place-add'))
  observers.mutation()
  const input = dom.el('input')
  late.appendChild(input)
  await sleep(5)
  assert.equal(dom.doc.activeElement, input)
})

testAsync('Enter goes down the column, adds a row after a filled last one, not after an empty one; Escape resets', async () => {
  const { dom } = domWithObservers()
  const host = drawnGrid(dom, ['A', 'B'])
  installRowsInPlace(dom.doc)
  let added = 0
  host.querySelector('.mateu-rows-in-place-add').addEventListener('click', () => added++)
  const inputs = host.querySelectorAll('input')
  dom.fire(inputs[0], 'keydown', { key: 'Enter' })
  await sleep(5)
  assert.equal(dom.doc.activeElement, inputs[1])
  dom.fire(inputs[1], 'keydown', { key: 'Enter' })
  await sleep(5)
  assert.equal(added, 1)
  inputs[1].value = ''
  dom.fire(inputs[1], 'keydown', { key: 'Enter' })
  await sleep(5)
  assert.equal(added, 1)
  let reset = 0
  inputs[0].parentNode.reset = () => reset++
  dom.fire(inputs[0], 'keydown', { key: 'Escape' })
  dom.fire(inputs[0], 'keydown', { key: 'Tab' })
  dom.fire(dom.doc.body, 'keydown', { key: 'Enter' })
  assert.equal(reset, 1)
})

testAsync('without a document there is nothing to install', async () => {
  installRowsInPlace(null)
})

for (const [name, fn] of asyncTests) { await fn(); passed++; console.log('  ✓ ' + name) }

console.log(`\n${passed} grid-rows tests OK`)
