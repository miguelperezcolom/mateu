// What the back-office cases added in Vaadin, on Redwood: free values in a combobox, the boxes of a
// card listing, a tree row's action, the fixed widths of a read-only list.
// Usage: node test-cases.mjs
import './test-locale.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HOST_ID, islandContentOf, nestedListingAtomOf, setUiValue, toggleNestedSelection, withNestedSelection, nestedListingKeyOf, subresourceLayoutOf } from './reduceContexts.mjs'
import { outboundActionOf } from './actionPlan.mjs'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const node = (metadata, extra = {}) => ({ type: 'ClientSide', metadata, ...extra })
const field = (m) => node({ type: 'FormField', ...m }, { id: m.fieldId })
const hostOf = (children, state = {}, data = {}) => ({ id: HOST_ID, state, data, tree: node({ type: 'VerticalLayout' }, { children }) })
const atomsOf = (ctx) => (islandContentOf(ctx) || []).flatMap((b) => b.items)
const formOf = (fields, state) => hostOf([node({ type: 'FormLayout' }, { children: fields })], state)
const fieldsOf = (ctx) => atomsOf(ctx).flatMap((a) => (a.isFormLayout ? a.fields : []))

const pending = []
const test = (name, fn) => pending.push([name, fn])

const options = [{ value: 'ann', label: 'Ann' }]
test('a combobox that takes free values is drawn with one (single and multi)', () => {
  const ctx = formOf([
    field({ fieldId: 'to', label: 'To', dataType: 'string', stereotype: 'combobox', allowCustomValue: true, options }),
    field({ fieldId: 'cc', label: 'Cc', dataType: 'array', stereotype: 'combobox', allowCustomValue: true, options }),
    field({ fieldId: 'free', label: 'Free', dataType: 'array', stereotype: 'combobox', allowCustomValue: true }),
    field({ fieldId: 'plain', label: 'Plain', dataType: 'string', options }),
  ], { to: 'bob@y.org', cc: ['ann', 'x@y.org'] })
  const [to, cc, free, plain] = fieldsOf(ctx)
  assert.deepEqual([to.isFreeCombo, !!to.isSelect, to.value], [true, false, 'bob@y.org'])
  assert.deepEqual([cc.isFreeMulti, !!cc.isMultiSelect, cc.value], [true, false, ['ann', 'x@y.org']])
  assert.equal(free.isFreeMulti, true, 'with no suggestions at all it is still typed into')
  assert.deepEqual([!!plain.isFreeCombo, plain.isSelect], [false, true])
})

test('what was typed travels with the action, an option label as its option', () => {
  const ctx = hostOf([
    field({ fieldId: 'to', dataType: 'string', stereotype: 'combobox', allowCustomValue: true, options }),
    field({ fieldId: 'cc', dataType: 'array', stereotype: 'combobox', allowCustomValue: true, options }),
  ])
  const sent = outboundActionOf({ contexts: { [HOST_ID]: ctx }, stack: [] }, 'send', { draft: { to: ' bob@y.org ', cc: ['Ann', ' x@y.org ', 'ann', '  '] } })
  assert.deepEqual([sent.componentState.to, sent.componentState.cc], ['bob@y.org', ['ann', 'x@y.org']])
})

test('the atoms template draws the free-value controls', () => {
  const partial = read('./templates/fields-extra.html')
  assert.match(partial, /<oj-combobox-one[\s\S]*isFreeCombo|isFreeCombo[\s\S]*<oj-combobox-one/)
  assert.match(partial, /<oj-combobox-many/)
  assert.match(read('../webApps/vbredwoodapp/flows/main/pages/main-start-page.json'), /"oj-combobox-one"[\s\S]*ojselectcombobox/)
})

const crud = (gridLayout) => node({ type: 'Crud', rowsSource: {}, gridLayout, rowsSelectionEnabled: true,
  columns: [{ id: 'id', label: 'Id', identifier: true }, { id: 'name', label: 'Name', priority: 1 }],
  toolbar: [{ actionId: 'delete', label: 'Delete', rowsSelectedRequired: true }] }, { id: 'docs' })
const KEY = nestedListingKeyOf(crud('cards'))
const page = { content: [{ _rowNumber: 0, id: 'a', name: 'A' }, { _rowNumber: 1, id: 'b', name: 'B' }] }

for (const layout of ['cards', 'list']) {
  test(`a listing in a page with row selection has a box on each row in the ${layout} layout`, () => {
    const c = crud(layout)
    const atom = layout === 'cards'
      ? nestedListingAtomOf(c, { state: {}, data: { [KEY]: { page } } })
      : subresourceLayoutOf(c, { state: {}, data: {} }, page, { columns: [], label: '' }, 'isl')
    assert.equal(atom.selectable, true)
    assert.deepEqual(atom.cards.map((card) => [card.selectable, card.rowKey, card.checked]), [[true, '0', []], [true, '1', []]])
  })
}

test('a box checked on a card is what its toolbar action carries', () => {
  const host = hostOf([node({ type: 'Card' }, { children: [crud('cards')] })], {}, { [KEY]: { page } })
  toggleNestedSelection(KEY, '1', true)
  assert.deepEqual(withNestedSelection({}, host, 'delete', KEY).crud_selected_items.map((r) => r.id), ['b'])
  assert.deepEqual(nestedListingAtomOf(crud('cards'), host).cards.map((c) => c.checked), [[], ['selected']])
  toggleNestedSelection(KEY, '1', false)
  assert.deepEqual(withNestedSelection({}, host, 'delete', KEY).crud_selected_items, [])
})

test('the card of a nested listing carries its box beside it', () => {
  const atoms = read('./templates/atoms.html')
  assert.match(atoms, /nestedCardSelected/)
  assert.match(read('../webApps/vbredwoodapp/flows/main/pages/main-start-page.json'), /"nestedCardSelected"/)
})

test('a tree with an action on its first column keeps the caret and draws the text as a link', () => {
  const tree = node({ type: 'Grid', tree: true, content: [{ id: 'name', label: 'Name', actionId: 'open', type: 'GridColumn' }],
    page: { content: [{ id: 'src', name: 'src', children: [{ id: 'src/a', name: 'a' }] }] } }, { id: 'files' })
  const grid = atomsOf(hostOf([tree])).find((a) => a.isGrid)
  assert.equal(grid.columns[0].template, 'cellTreeAction')
  assert.deepEqual(grid.rows[0][grid.columns[0].field], { text: 'src', actionId: 'open', parameters: { id: 'src', name: 'src' } })
  assert.equal(grid.rows[0].__hasChildren, true)
  assert.match(read('./templates/atoms.html'), /slot="cellTreeAction"[\s\S]{0,900}gridTreeToggled[\s\S]{0,600}data-action-id/)
})

test('a read-only list keeps its fixed widths when another column has none', () => {
  const list = field({ fieldId: 'lines', dataType: 'array', readOnly: true, columns: [
    { id: 'line', label: 'Line', width: '70px', flexGrow: '0' }, { id: 'text', label: 'Text' }] })
  const grid = atomsOf(hostOf([list], { lines: [{ line: 1, text: 'x' }] })).find((a) => a.isGrid)
  assert.deepEqual(grid.columns.map((c) => [c.width, c.minWidth, c.maxWidth]), [['70px', '70px', '70px'], [undefined, undefined, undefined]])
  // a narrow fixed column has no room for a sort icon beside its header, unless it asks for sorting
  assert.deepEqual(grid.columns.map((c) => c.sortable), ['disabled', undefined])
})

test('on a phone the app title is whole (the tabs are the bottom bar)', () => {
  const css = read('../webApps/vbredwoodapp/resources/css/app.css')
  assert.match(css, /@media \(max-width: 600px\) \{\s*\.mateu-header-title \{ max-width: none; white-space: normal/)
})

let failed = 0
for (const [name, fn] of pending) {
  try { await fn(); console.log('ok - ' + name) } catch (e) { failed++; console.error("FAIL - " + name, e.stack) }
}
if (failed) process.exit(1)
