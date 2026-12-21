// Density and hierarchy: row actions, a listing on a phone, the working context in the header, the
// figures of a grid edited in its rows, weekends and the type of titles.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listingCardsOf, listItemsOnPhone } from './core/listing.mjs'
import { contextSummaryOf } from './core/shellNav.mjs'
import { rowsInPlaceAtomOf } from './core/gridRows.mjs'
import { amountConverterOf } from './core/rowEditor.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(join(here, '../webApps/vbredwoodapp/resources/css/app.css'), 'utf-8')
const body = readFileSync(join(here, 'templates/listing-body.html'), 'utf-8')
const cols = [{ id: 'name', label: 'Name', identifier: true }, { id: 'zone', label: 'Zone' }, { id: 'size', label: 'Size' }, { id: 'ops', dataType: 'actionGroup' }]

test('on a phone a table listing is drawn as list items, unless it needs its columns', () => {
  assert.equal(listItemsOnPhone({ columns: cols }), true)
  assert.equal(listItemsOnPhone({ columns: cols.map((metadata) => ({ metadata })) }), true)
  assert.equal(listItemsOnPhone({ columns: cols.slice(0, 2) }), false, 'two columns fit')
  assert.equal(listItemsOnPhone({ columns: cols, gridLayout: 'cards' }), false, 'already cards')
  assert.equal(listItemsOnPhone({ columns: cols, gridLayout: 'table' }), false, 'the table was asked for')
  assert.equal(listItemsOnPhone({ columns: cols, groupBy: 'zone' }), false)
  assert.equal(listItemsOnPhone({ columns: cols.concat({ id: 'q', editable: true }) }), false)
  assert.equal(listItemsOnPhone({ columns: cols }, { tree: true }), false)
  assert.equal(listItemsOnPhone({ columns: cols }, { collection: true }), false)
  assert.equal(listItemsOnPhone({ columns: cols }, { totals: { size: '3' } }), false)
  assert.equal(listItemsOnPhone({}), false)
  // the table and the items never at once
  assert.match(body, /mateuListing\.showCards \|\| \(\$application\.variables\.mateuListing\.phoneItems && \$application\.variables\.mateuNarrow\)/)
  assert.match(body, /!\$application\.variables\.mateuListing\.cardLayout && !\(\$application\.variables\.mateuListing\.phoneItems && \$application\.variables\.mateuNarrow\)/)
})

test('a card\'s row actions follow the table\'s rule', () => {
  const row = (actions) => ({ _rowNumber: 0, id: 'i1', name: 'api-01', zone: 'z', size: 'S', ops: { actions } })
  const [several] = listingCardsOf([row([{ methodNameInCrud: 'stop', label: 'Stop' }, { methodNameInCrud: 'boot', label: 'Reboot', disabled: true, disabledReason: 'Stopped' }])], cols)
  assert.equal(several.hasActions, false)
  assert.deepEqual(several.menus.map((m) => [m.column, m.items.map((i) => i.label)]), [['ops', ['Stop', 'Reboot']]])
  const [one] = listingCardsOf([row([{ methodNameInCrud: 'stop', label: 'Stop', confirm: 'Stop it?' }])], cols)
  assert.deepEqual([one.menus, one.actions[0].confirm], [[], 'Stop it?'])
})

test('the header says the working context: label and value, two at most', () => {
  const s = (fieldName, label, value) => ({ fieldName, label, value, options: [{ value: 'a', label: 'Production' }, { value: 2, label: 'Iberia' }] })
  assert.deepEqual(contextSummaryOf([]), [])
  assert.deepEqual(contextSummaryOf(null), [])
  assert.deepEqual(contextSummaryOf([s('p', 'Project', 'a')]), [{ text: 'Project: Production', short: 'Production' }])
  assert.deepEqual(contextSummaryOf([s('p', 'Project', 'a'), s('u', 'Unit', '2')]), [{ text: 'Project: Production · Unit: Iberia', short: 'Production · Iberia' }])
  // nothing chosen: the label; a value outside the options (a searched one): as it is; the rest: counted
  assert.deepEqual(contextSummaryOf([s('p', '', null), s('u', 'Unit', 'zz'), s('x', 'X', 'a')]), [{ text: 'p · Unit: zz +1', short: 'p · zz +1' }])
})

test('a grid edited in its rows lines its figures up: two decimals, at the end edge, integers whole', () => {
  const lines = { fieldId: 'lines', label: 'Lines', inlineEditing: true, columns: [
    { id: 'text', label: 'Text', editable: true }, { id: 'qty', label: 'Qty', editable: true, editorType: 'integer' },
    { id: 'price', label: 'Price', editable: true, editorType: 'number' }, { id: 'amount', label: 'Amount', dataType: 'string', stereotype: 'money', align: 'end' },
    { id: 'year', label: 'Year', dataType: 'integer' }, { id: 'code', label: 'Code', dataType: 'string', align: 'end' }, { id: 'odd', label: 'Odd', dataType: 'number' }] }
  const atom = rowsInPlaceAtomOf(lines, [{ text: 'a', qty: 40, price: 24.9, amount: 1996, year: 2026, code: 'X', odd: 'n/a' }])
  assert.deepEqual(atom.headers.map((h) => h.cls), ['', 'mateu-num', 'mateu-num', 'mateu-num', 'mateu-num', 'mateu-num', 'mateu-num'])
  const cells = Object.fromEntries(atom.rows[0].cells.map((c) => [c.column, c]))
  assert.match(cells.amount.text, /1.?996[.,]00/)
  assert.equal(cells.year.text, '2026')
  assert.equal(cells.odd.text, 'n/a')
  assert.equal(cells.text.converter, null)
  assert.equal(amountConverterOf(), amountConverterOf(), 'one instance: JET is not handed a new one on every keystroke')
})

test('titles are regular, weekday cells plain and marked days darker', () => {
  assert.match(css, /\.mateu-content h1\[class\*="oj-sp-header-"\] \{ font-weight: 400; \}/)
  assert.match(css, /\.mateu-matrix \.mateu-matrix-cell \{ background-color: transparent; \}[\s\S]*\.mateu-matrix-neutral \{ background-color: rgba\(22, 21, 19, 0\.07\)/)
})
