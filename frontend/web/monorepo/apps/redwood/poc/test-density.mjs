// Density and hierarchy: row actions, a listing on a phone, the working context in the header, the
// figures of a grid edited in its rows, weekends and the type of titles.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listingCardsOf, listItemsOnPhone, columnSizingOf, columnFitOf } from './core/listing.mjs'
import { columnWidthsIn, columnsAtWidth, listingColumnsAt, SNAP_CLASS } from './core/columnFit.mjs'
import { textPx, withSlack } from './core/textWidth.mjs'
import { watchTableWidth } from './tableWidth.mjs'
import { cutTextOf, cutCellsOf } from './hover.mjs'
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
  assert.match(body, /mateuListing\.showCards \|\| \$application\.variables\.mateuListing\.listLayout \|\| \(\$application\.variables\.mateuListing\.phoneItems && \$application\.variables\.mateuNarrow\)/)
  assert.match(body, /!\$application\.variables\.mateuListing\.cardLayout && !\(\$application\.variables\.mateuListing\.phoneItems && \$application\.variables\.mateuNarrow\) && !\$application\.variables\.mateuListing\.listLayout/)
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

const size = (kind, min, ideal = min, weight = 1) => ({ kind, min, ideal, weight })
const total = (w) => w.reduce((a, b) => a + b, 0)

test('with room, the identity and the texts take their content first, then share what is left; figures keep theirs', () => {
  const sizes = [size('identity', 96, 200), size('text', 100, 140), size('whole', 90), size('text', 100, 100, 3)]
  // between the minimums and the contents: the row's name is whole, the text gets what is left
  assert.deepEqual(columnWidthsIn(sizes, 510), { widths: [200, 120, 90, 100], starts: [] })
  const wide = columnWidthsIn(sizes, 1000)
  assert.deepEqual([total(wide.widths), wide.widths[2]], [1000, 90])
  assert.ok(wide.widths[3] - 100 > 2 * (wide.widths[1] - 140), 'by weight')
  // a long name gives way before the table scrolls, but keeps more than the other texts
  assert.deepEqual(columnWidthsIn([size('identity', 96, 320), size('text', 100, 300), size('whole', 90)], 340), { widths: [150, 100, 90], starts: [] })
  assert.equal(columnWidthsIn([size('identity', 96, 320), size('text', 100, 300), size('whole', 90)], 320).starts.length, 2)
  // only figures: they share the width instead of leaving a gap
  assert.deepEqual(columnWidthsIn([size('whole', 100), size('whole', 300)], 800).widths, [200, 600])
})

test('without room the table scrolls by whole columns: every view is filled exactly', () => {
  const sizes = [size('identity', 96, 180), size('whole', 120), size('text', 100, 200), size('whole', 130), size('whole', 110), size('text', 96, 150), size('whole', 90)]
  for (const room of [250, 300, 333, 420, 500, 640, 700]) {
    const { widths, starts } = columnWidthsIn(sizes, room)
    sizes.forEach((s, i) => assert.ok(widths[i] >= (s.kind === 'identity' ? s.ideal : s.min), room + ' ' + i))
    const edges = widths.reduce((e, w) => e.concat(e[e.length - 1] + w), [0])
    assert.equal(starts[0], 0)
    // a view goes from the start of a column to the end of another, and the last one ends the table
    for (const at of starts) assert.ok(edges.includes(edges[at] + room), room + ' from ' + at + ' ' + JSON.stringify(edges))
    assert.equal(edges[starts[starts.length - 1]] + room, total(widths))
  }
})

test('the table\'s columns: the pinned ⋮ takes its button, and nothing changes when it cannot be fitted', () => {
  const columns = [{ id: 'name', weight: 1, minWidth: '96px' }, { id: 'n', width: '90px', headerClassName: 'x' }, { id: 'ops', width: '48px', frozenEdge: 'end' }]
  const sizes = { name: size('identity', 96, 200), n: size('whole', 90), ops: size('whole', 48) }
  assert.deepEqual(columnsAtWidth(columns, sizes, 384, true).map((c) => [c.width, c.weight]), [['210px', undefined], ['90px', undefined], ['48px', undefined]])
  const tight = columnsAtWidth(columns, sizes, 258)
  assert.deepEqual(tight.map((c) => c.headerClassName), [SNAP_CLASS, 'x ' + SNAP_CLASS, undefined])
  assert.deepEqual(columnsAtWidth([{ ...columns[1], frozenEdge: 'start' }, columns[0], columns[2]], sizes, 340).map((c) => c.headerClassName), ['x', undefined, undefined])
  for (const [s, w] of [[null, 500], [sizes, 0], [{ name: sizes.name }, 500], [sizes, 100]]) assert.equal(columnsAtWidth(columns, s, w), columns)
  // the binding keeps the array while nothing changes: a new one would redraw the table
  const listing = { columns, columnFit: sizes, selectionMode: { row: 'multiple' } }
  assert.equal(listingColumnsAt(listing, 384), listingColumnsAt({ ...listing }, 384))
  assert.notEqual(listingColumnsAt(listing, 384), listingColumnsAt(listing, 500))
  assert.equal(listingColumnsAt(null, 384), undefined)
  // the grid look rules every column: its 3 px are part of the room
  const total = (l) => listingColumnsAt(l, 384).reduce((n, c) => n + parseInt(c.width, 10), 0)
  assert.equal(total({ ...listing, display: 'list' }) - total({ ...listing, display: 'grid' }), 3)
  // and each view of a table that scrolls by whole columns keeps its own, so it still ends at a column's end
  const wide = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
  const each = Object.fromEntries(wide.map((c) => [c.id, size('whole', 100)]))
  assert.deepEqual(columnsAtWidth(wide, each, 210, false, 1).map((c) => c.width), ['104px', '104px', '104px', '104px'])
  // a table that fits but for its rules is not split into views for those few px
  const justFits = { columns: wide, columnFit: each, display: 'grid' }
  const loose = listingColumnsAt(justFits, 402)
  assert.ok(!loose.some((c) => String(c.headerClassName || '').includes(SNAP_CLASS)))
  assert.equal(loose.reduce((n, c) => n + parseInt(c.width, 10), 0), 402)
  assert.equal(listingColumnsAt(justFits, 404).reduce((n, c) => n + parseInt(c.width, 10), 0), 400)
})

test('what each column needs: figures whole, the row\'s name first, the other texts from header to content', () => {
  const rows = [{ name: 'db-replica-12', note: 'A longer note that nobody needs to read whole in a table of many columns', cores: '24', created: '12/13/2025', ops: { actions: [{ label: 'Stop' }, { label: 'Boot' }] } }]
  const fit = (cols) => {
    const sizings = Object.fromEntries(cols.map((c) => [c.id, columnSizingOf(c, rows)]))
    return columnFitOf(cols, sizings, rows, {})
  }
  const cols = [{ id: 'name', label: 'Name' }, { id: 'note', label: 'Note' }, { id: 'cores', label: 'Cores', dataType: 'integer' }, { id: 'created', label: 'Created', dataType: 'date' }, { id: 'ops', dataType: 'actionGroup' }]
  const f = fit(cols)
  assert.deepEqual(Object.values(f).map((s) => s.kind), ['identity', 'text', 'whole', 'whole', 'whole'])
  assert.ok(f.name.ideal > f.name.min && f.note.ideal === 320)
  assert.equal(f.ops.ideal, 48)
  assert.equal(fit([cols[0], { id: 'code', label: 'Code', identifier: true }]).code.kind, 'identity')
  assert.equal(fit([cols[0], { ...cols[1], stereotype: 'primary' }]).note.kind, 'identity')
  assert.deepEqual(fit([cols[0], { ...cols[1], width: '10rem' }]).note, { kind: 'declared', min: 160, ideal: 160 })
  assert.equal(fit([cols[0], { ...cols[1], width: '20%' }]), null)
})

test('a cell cut with an ellipsis says its whole text on hover or focus', () => {
  const cell = (scrollWidth, extra = {}) => ({ scrollWidth, clientWidth: 100, textContent: ' bastion-06 ', querySelector: () => null, querySelectorAll: () => [], ...extra })
  assert.equal(cutTextOf(cell(140)), 'bastion-06')
  assert.equal(cutTextOf(cell(100)), '')
  assert.equal(cutTextOf(cell(140, { querySelector: () => ({}) })), '', 'it has a title or a control of its own')
  assert.equal(cutTextOf(cell(100, { querySelectorAll: () => [{ scrollWidth: 90, clientWidth: 60 }] })), 'bastion-06')
  assert.equal(cutTextOf(null), '')
  // by keyboard, the current row's
  const cells = [cell(100), cell(140), cell(150)]
  assert.deepEqual(cutCellsOf({ querySelectorAll: () => cells }), cells.slice(1))
  assert.deepEqual(cutCellsOf(null), [])
})

test('the table\'s width is followed as tables come, change and go', () => {
  const seen = []
  let resize; let mutate; let table = null
  const observed = []
  const win = {
    ResizeObserver: class { constructor(cb) { resize = cb } observe(t) { observed.push(t) } unobserve(t) { observed.splice(observed.indexOf(t), 1) } disconnect() { observed.length = 0 } },
    MutationObserver: class { constructor(cb) { mutate = cb } observe() {} disconnect() { mutate = null } },
    requestAnimationFrame: (f) => f(),
  }
  const doc = { body: {}, getElementById: () => table }
  const stop = watchTableWidth((px) => seen.push(px), doc, win)
  const make = (clientWidth, scroller) => ({ clientWidth, querySelector: () => scroller || null })
  table = make(900); mutate()
  table.clientWidth = 700; resize(); resize()
  table.clientWidth = 0; resize()
  table = make(900, { clientWidth: 885 }); mutate()
  assert.deepEqual(seen, [900, 700, 885])
  assert.deepEqual(observed, [table])
  stop()
  assert.equal(mutate, null)
  assert.equal(typeof watchTableWidth(() => {}, null), 'function')
})

test('texts are measured with the font that paints them, once it is there', () => {
  const estimated = [textPx('Created', 'header'), withSlack(100)]
  const context = { font: '', measureText: (t) => ({ width: t.length * (context.font.startsWith('600') ? 9 : 8) }) }
  let loaded = false
  globalThis.document = { fonts: { check: () => loaded }, createElement: () => ({ getContext: () => context }) }
  try {
    assert.deepEqual([textPx('Created', 'header'), withSlack(100)], estimated, 'the font is still on its way')
    loaded = true
    assert.deepEqual([textPx('Created', 'header'), textPx('Created', 'cell'), withSlack(100.2), textPx(null, 'cell')], [63, 56, 103, 0])
    globalThis.document.fonts.check = () => { throw new Error('no fonts') }
    assert.equal(textPx('Created', 'header'), estimated[0])
  } finally { delete globalThis.document }
})

test('the reader\'s text spacing (WCAG 1.4.12) widens a column\'s texts, and a change projects the screen again', async () => {
  const { currentTextSpacing, setDenseListener } = await import('./density.mjs')
  const plain = textPx('Room type', 'header')
  let css = { letterSpacing: '2px', wordSpacing: '3px', lineHeight: '15px' }
  let probe = null
  let resized = null
  let projected = 0
  globalThis.document = {
    body: { appendChild: (e) => { probe = e } },
    createElement: () => ({ style: {}, setAttribute() {}, offsetWidth: 18, offsetHeight: 11 }),
    getElementById: (id) => (probe && id === probe.id ? probe : null),
    defaultView: { getComputedStyle: () => css, ResizeObserver: class { constructor(fn) { resized = fn } observe() {} } },
  }
  setDenseListener(() => { projected++ })
  try {
    // 9 characters and one space, read on 10px text: a 16px header takes 1.6 times as much
    assert.equal(textPx('Room type', 'header'), plain + (9 * 2 + 3) * 1.6)
    resized()
    css = { letterSpacing: '0px', wordSpacing: '0px', lineHeight: '15px' }
    assert.equal(textPx('Room type', 'header'), plain + 21 * 1.6, 'read once, until it changes')
    probe.offsetWidth = 12
    resized()
    assert.equal(projected, 1, 'in the ordinary density too')
    assert.deepEqual(currentTextSpacing(), { letter: 0, word: 0, line: 1.5 })
    assert.equal(textPx('Room type', 'header'), plain)
  } finally { setDenseListener(null); delete globalThis.document }
})
