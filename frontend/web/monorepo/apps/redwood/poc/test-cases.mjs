// What the back-office cases added in Vaadin, on Redwood: free values in a combobox, the boxes of a
// card listing, a tree row's action, the fixed widths of a read-only list.
// Usage: node test-cases.mjs
import './test-locale.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HOST_ID, islandContentOf, nestedListingAtomOf, setUiValue, toggleNestedSelection, withNestedSelection, nestedListingKeyOf, subresourceLayoutOf } from './reduceContexts.mjs'
import { kanbanAtomOf, meterAtomOf, appendListingRows, withCheckedCards } from './reduceContexts.mjs'
import { listingBaseOf } from './core/listing.mjs'
import { matrixDrawnNumber } from './matrixModel.mjs'
import { markdownToHtml, sanitizeHtml } from './richtext.mjs'
import { outboundActionOf } from './actionPlan.mjs'
import { planningAtomOf, planningActionOf, kanbanMovePlanOf, kanbanKeyOf } from './reduceContexts.mjs'
import { chromeText } from './i18n.mjs'
import { redirectOfLoad } from './transport.mjs'
import { fillMessageBox, setMessageBoxActionSink, uploadMultipart, installConversations, followToEnd } from './conversation.mjs'
import { defineCodeView, highlightedCode } from './codeView.mjs'
import { treeToggleFor, boxesToPress, installTableKeys } from './tableKeys.mjs'
import { makeDom, FakeEvent, waitFor } from './test-harness-dom.mjs'
import { installSplitFolds, settleSplitFold } from './splitFold.mjs'
import { runQuietly, busyActionOf, busyPresentation } from './busy.mjs'
import { refusedByTheForm } from './core/reducer.mjs'
import { installChartActions, setChartActionSink } from './displayDom.mjs'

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

test('a Code component is an atom: its text is data, never interpolated', () => {
  const ctx = hostOf([node({ type: 'Code', code: 'const a = "${state.x}"', before: 'a', fileName: 'a.js', lineActionId: 'comment' })], { x: 1 })
  const [atom] = atomsOf(ctx)
  assert.equal(atom.isCode, true)
  const spec = JSON.parse(atom.spec)
  assert.deepEqual([spec.code, spec.before, spec.fileName, spec.lineActionId], ['const a = "${state.x}"', 'a', 'a.js', 'comment'])
})

test('Markdown: a fence keeps its language, task items are boxes', () => {
  const html = markdownToHtml('- [ ] one\n- [x] two\n\n```js\nconst a = 1\n```\n\n```\nplain\n```')
  assert.equal(html, '<ul><li>☐ one</li><li>☑ two</li></ul><pre><code class="language-js">const a = 1</code></pre><pre><code>plain</code></pre>')
  assert.equal(sanitizeHtml('<code class="evil">x</code>'), '<code>x</code>')
})

test('a field that holds a component carries its id, so a hidden rule finds it', () => {
  const ctx = hostOf([node({ type: 'CustomField' }, { id: 'extra', children: [node({ type: 'Text', text: 'x' })] })])
  assert.equal(atomsOf(ctx)[0].holderId, 'extra')
})

test('a Kanban column past its limit says so', () => {
  const k = kanbanAtomOf({ columns: [{ title: 'A', limit: 5, cards: [{ id: 'a' }] }, { title: 'B', limit: 1, cards: [{ id: 'a' }, { id: 'b' }] }] })
  assert.deepEqual(k.columns.map((c) => /oj-badge-warning/.test(c.countClass)), [false, true])
})

test('a meter writes decimals only with a currency or no unit', () => {
  assert.equal(meterAtomOf({ value: 53, max: 100, unit: 'pts' }).valueText, '53 pts')
  assert.equal(meterAtomOf({ value: 12.5, max: 100, unit: 'GB' }).valueText, '12.5 GB')
  assert.equal(meterAtomOf({ value: 53, max: 100, unit: 'EUR' }).valueText, '53.00 EUR')
})

test('the next page of an infinite listing is added under the rows that are there', () => {
  const reg = (pageNumber, names) => ({ contexts: { [HOST_ID]: { data: { crud: { page: { pageNumber, pageSize: 2, totalElements: 3, content: names.map((name) => ({ name })) } } } } } })
  const merged = appendListingRows(reg(0, ['a', 'b']), reg(1, ['c']))
  assert.deepEqual(merged.contexts[HOST_ID].data.crud.page.content.map((r) => r.name), ['a', 'b', 'c'])
})

test('cards drawn again keep what is checked', () => {
  const listing = withCheckedCards({ cards: [{ key: 0 }, { key: 1 }] }, { keys: [1] })
  assert.deepEqual(listing.cards.map((c) => c.checked), [undefined, ['selected']])
})

test('what only looks like a tag is shown, not dropped by the sanitiser', () => {
  assert.equal(sanitizeHtml('a List<String> <b>here</b><script>x()</script>'), 'a List&lt;String&gt; <b>here</b>')
})

test('a Markdown takes the values of the page outside its code', () => {
  const ctx = hostOf([node({ type: 'Markdown', markdown: 'There are ${state.n} of `${state.n}`, ${state.none}' })], { n: 3 })
  const html = atomsOf(ctx).find((a) => a.isRichText).html
  assert.equal(html, '<p>There are 3 of <code>${state.n}</code>, ${state.none}</p>')
})

const hourly = {
  slotMinutes: 30, dayStart: '06:00', dayEnd: '14:00', from: '2027-01-05', to: '2027-01-05', moveActionId: 'move', resizeActionId: 'resize', rangeSelectActionId: 'range',
  resources: [{ id: 'v1', label: 'Van 1' }, { id: 'v2', label: 'Van 2' }],
  blocks: [{ id: 'a', resourceId: 'v1', label: 'Airport', start: '2027-01-05T08:10', end: '2027-01-05T09:40' }],
}

test('a planning board by hours reads hours and keeps the minutes of a moved block', () => {
  const atom = planningAtomOf(hourly, 'p')
  assert.deepEqual([atom.minorScale, atom.start, atom.end], ['hours', '2027-01-05T06:00:00', '2027-01-05T14:00:00'])
  assert.deepEqual([atom.rows[0].tasks[0].start, atom.rows[0].tasks[0].end], ['2027-01-05T08:10:00', '2027-01-05T09:40:00'])
  const moved = planningActionOf(atom, 'move', { taskId: 'a', rowId: 'v2', start: '2027-01-05T09:12:00' })
  assert.deepEqual(moved, { actionId: 'move', parameters: { _blockId: 'a', _resourceId: 'v2', _start: '2027-01-05T09:10', _end: '2027-01-05T10:40' } })
  const resized = planningActionOf(atom, 'resize', { taskId: 'a', end: '2027-01-05T10:35:00' })
  assert.deepEqual(resized.parameters, { _blockId: 'a', _resourceId: 'v1', _start: '2027-01-05T08:10', _end: '2027-01-05T10:40' })
})

test('a board by hours is as tall as its stacked blocks, and says how wide its row names are', () => {
  const height = (blocks) => parseInt(planningAtomOf({ ...hourly, blocks }, 'p').ganttStyle.height, 10)
  const one = { id: 'a', resourceId: 'v1', start: '2027-01-05T08:10', end: '2027-01-05T09:40' }
  const apart = { id: 'b', resourceId: 'v1', start: '2027-01-05T10:00', end: '2027-01-05T11:00' }
  const over = { ...apart, start: '2027-01-05T09:00' }
  assert.equal(height([one, over]) - height([one, apart]), 48)
  assert.equal(planningAtomOf(hourly, 'p').rowAxisWidth, null)
  globalThis.matchMedia = () => ({ matches: true })
  assert.equal(planningAtomOf(hourly, 'p').rowAxisWidth, '88px')
  assert.equal(planningAtomOf({ ...hourly, resources: [{ id: 'v1', label: 'A coach of fifty seats and more' }] }, 'p').rowAxisWidth, '200px')
  delete globalThis.matchMedia
})

test('a move is told to a screen reader with the card, its column and its place', () => {
  const tree = node({ type: 'Kanban', moveActionId: 'm', columns: [{ id: 'todo', title: 'To do', cards: [{ id: 't1', title: 'Write' }] }, { id: 'done', title: 'Done', cards: [] }] }, { id: 'k' })
  const key = kanbanKeyOf(tree.metadata, tree.id)
  const plan = kanbanMovePlanOf({ tree, data: {} }, key, { cardId: 't1', fromColumnId: 'todo', toColumnId: 'done', toIndex: 0 })
  assert.equal(chromeText('kanbanMoved', plan.said, 'en'), 'Write moved to Done, position 1')
})

test('a load that only sends somewhere else is a redirect', () => {
  const redirect = { commands: [{ type: 'NavigateTo', data: 'bookings/7' }], fragments: [] }
  assert.equal(redirectOfLoad(redirect), 'bookings/7')
  assert.equal(redirectOfLoad({ ...redirect, fragments: [{ component: {} }] }), null)
})

const chat = (metadata) => hostOf([node({ type: 'MessageList', ...metadata }, { id: 'talk' })], { answer: 'Working' })
const talk = {
  input: { type: 'MessageInput', actionId: 'send', stopActionId: 'stop', busy: true, attachments: true },
  items: [
    { mine: true, text: 'Plan ${state.answer}', userName: 'You', actions: [node({ type: 'Button', actionId: 'edit', label: 'Edit' }, { id: 'edit' })] },
    { text: '${state.answer} ![x](https://evil.example/p.png)', userName: 'Assistant', writing: true,
      content: [node({ type: 'Text', text: 'A chart', container: 'div' })] },
  ],
}

test('a conversation is a box of message cells with their content and actions, then the box to write in', () => {
  const [box, write] = atomsOf(chat(talk))
  assert.equal(box.isCells, true)
  assert.match(box.boxClass, /mateu-conversation mateu-conv-talk mateu-conversation-fill/)
  assert.deepEqual(box.cells.map((c) => c.cellClass), ['mateu-msg mateu-msg-mine', 'mateu-msg mateu-msg-writing'])
  const [mine, theirs] = box.cells.map((c) => c.items)
  // only what is being written takes the page's values
  assert.match(mine.find((a) => a.isRichText).html, /\$\{state\.answer\}/)
  assert.match(theirs.find((a) => a.isRichText).html, /Working/)
  assert.doesNotMatch(sanitizeHtml(theirs.find((a) => a.isRichText).html), /<img/)
  assert.equal(mine.some((a) => a.isButtons), true)
  assert.equal(theirs.some((a) => a.isAvatar), true)
  assert.equal(theirs.some((a) => a.isText && a.text === 'A chart'), true)
  assert.equal(theirs.some((a) => a.cls === 'mateu-writing'), true)
  assert.equal(write.isMessageBox, true)
  assert.deepEqual(JSON.parse(write.spec), { boxId: 'talk', conversationId: 'talk', actionId: 'send', stopActionId: 'stop', placeholder: '', text: '', attachments: true, busy: true })
})

test('a content no cell can paint is stacked between the messages', () => {
  const atoms = atomsOf(chat({ ...talk, items: [talk.items[0], { text: 'Here', content: [node({ type: 'Table', columns: [] }, { id: 't' })] }] }))
  assert.equal(atoms[0].isCells, true)
  assert.doesNotMatch(atoms[0].boxClass, /fill/)
  assert.equal(atoms.at(-1).isMessageBox, true)
})

test('a plain list and a plain input keep their own look', () => {
  const atoms = atomsOf(hostOf([node({ type: 'MessageList', items: [{ text: 'hi' }] }), node({ type: 'MessageInput', actionId: 'a' })]))
  assert.deepEqual(atoms.map((a) => [!!a.isMessages, !!a.isMessageInput]), [[true, false], [false, true]])
})

test('the box to write in: Enter sends, Shift+Enter does not, Stop while busy, the page\'s text', () => {
  const { doc, el } = makeDom()
  const sent = []
  setMessageBoxActionSink((actionId, parameters) => sent.push([actionId, parameters]))
  const slot = el('div', {})
  doc.body.appendChild(slot)
  const spec = (more) => slot.setAttribute('data-mateu-message-box', JSON.stringify({ boxId: 'b1', conversationId: '', actionId: 'send', stopActionId: 'stop', ...more }))
  spec({ text: 'Again please' })
  fillMessageBox(doc, slot)
  let area = slot.querySelector('textarea')
  assert.equal(area.value, 'Again please')
  area.dispatchEvent(new FakeEvent('keydown', { key: 'Enter', shiftKey: true }))
  assert.equal(sent.length, 0)
  area.dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }))
  assert.deepEqual(sent, [['send', { message: 'Again please' }]])
  assert.equal(area.value, '')
  spec({ busy: true, text: 'Again please' })
  fillMessageBox(doc, slot)
  area = slot.querySelector('textarea')
  assert.equal(area.value, '', 'a text already put is not put again')
  slot.querySelector('.mateu-box-stop').click()
  assert.deepEqual(sent.at(-1), ['stop', {}])
})

test('a file goes to /upload as multipart and answers its id', async () => {
  let call
  const file = new File(['x'], 'a.txt')
  const id = await uploadMultipart(file, async (url, init) => { call = [url, init]; return { ok: true, text: async () => 'id-1' } })
  assert.equal(id, 'id-1')
  assert.equal(call[0], '/upload')
  assert.equal(call[1].body.get('file').name, 'a.txt')
})

test('a named master is folded behind a button where there is no room, and takes its width where there is', () => {
  const atoms = atomsOf(hostOf([node({ type: 'SplitLayout', masterWidth: '18rem', masterLabel: 'Conversations' }, { children: [
    node({ type: 'Text', text: 'Trip to Rome', container: 'div' }), node({ type: 'Text', text: 'detail', container: 'div' })] })]))
  const box = atoms.find((a) => a.isCells)
  assert.match(box.cells[0].cellClass, /mateu-split-master/)
  assert.deepEqual(box.cells[1].items[0], { isMasterFold: true, key: 'masterFold', label: 'Conversations', width: '18rem' })
  const { doc, el } = makeDom()
  const master = el('div', { class: 'mateu-split-master' })
  const fold = el('div', { class: 'mateu-master-fold', 'data-mateu-master-label': 'Conversations', 'data-mateu-master-width': '18rem' })
  doc.body.appendChild(el('div', {}, master, el('div', {}, fold)))
  settleSplitFold(doc, fold, true)
  assert.equal(master.getAttribute('popover'), 'auto')
  assert.equal(fold.querySelector('button').textContent, '☰ Conversations')
  settleSplitFold(doc, fold, false)
  assert.deepEqual([master.hasAttribute('popover'), fold.querySelector('button'), master.style.width], [false, null, '18rem'])
})

test('a chart with an action is drilled into it, with the point; one series has no legend', () => {
  const [chart] = atomsOf(hostOf([node({ type: 'Chart', actionId: 'open', chartType: 'bar', chartData: { labels: ['Jan', 'Feb'], datasets: [{ label: 'Sales', data: [10, 20] }] } }, { style: 'height: 30rem' })]))
  assert.deepEqual([chart.drilling, chart.legend, chart.chartStyle.height], ['on', 'off', '30rem'])
  const listeners = {}
  const sent = []
  setChartActionSink((id, p) => sent.push([id, p]))
  installChartActions({ addEventListener: (type, fn) => { listeners[type] = fn } })
  const host = { closest: () => host, getAttribute: (n) => (n === 'data-mateu-chart-action' ? chart.actionId : null), parentElement: null }
  listeners.ojItemDrill({ target: host, detail: { itemData: chart.items[1] } })
  assert.deepEqual(sent, [['open', { _label: 'Feb', _dataset: 'Sales', _index: 1, _value: 20 }]])
})

test('a message naming fields goes to the form: marks, and the notice lists them with their labels', () => {
  const form = formOf([field({ fieldId: 'email', label: 'Email', dataType: 'string' }), field({ fieldId: 'name', label: 'Name', dataType: 'string' })], {})
  const reg = { contexts: { [HOST_ID]: form }, stack: [HOST_ID] }
  const said = refusedByTheForm({ text: 'Already used', fieldErrors: { Email: 'Already used' } }, reg)
  assert.equal(said.text, 'There are errors — Email: Already used')
  assert.deepEqual(said.fields, { missing: ['email'], messages: { email: 'Already used' }, inOverlay: false })
  assert.equal(refusedByTheForm({ text: 'x', title: 'Not saved', fieldErrors: { name: 'Too common' } }, reg).text, 'Not saved — x — Name: Too common')
  assert.equal(refusedByTheForm({ text: 'x', fieldErrors: { other: 'y' } }, reg), null)
})

test('an action a control of the renderer runs quietly holds nothing', () => {
  assert.equal(busyActionOf({ contexts: {} }, 'picked'), null)
  runQuietly('picked')
  assert.equal(busyPresentation({ action: busyActionOf({ contexts: {} }, 'picked'), pressed: false }).veil, 'hidden')
})

test('a file field is the capture field over /upload, its stored files kept whole', () => {
  const value = [{ id: 'f1', name: 'a.pdf' }]
  const [docs] = fieldsOf(formOf([field({ fieldId: 'docs', label: 'Docs', dataType: 'file' })], { docs: value }))
  assert.deepEqual([docs.isCapture, docs.captureMode, JSON.parse(docs.value)], [true, 'files', value])
})

test('an image whose source is empty is not drawn', () => {
  const images = (src, state = {}) => atomsOf(hostOf([node({ type: 'Image', src })], state)).filter((a) => a.isImage).length
  assert.equal(images(''), 0)
  assert.equal(images('${state.photo}', { photo: '' }), 0)
  assert.equal(images('/a.png'), 1)
})

test('a number typed in a cell of a listing lines up with its header', () => {
  const column = (id, dataType, editorType) => node({ type: 'GridColumn', id, label: id, dataType, editable: true, editorType })
  const ctx = hostOf([node({ type: 'Crud', columns: [column('units', 'integer', 'integer'), column('note', 'string', 'text')] }, { id: 'crud' })],
    {}, { crud: { page: { content: [{ id: 1, units: 5, note: 'a' }] } } })
  const columns = listingBaseOf(ctx).columns
  assert.equal(columns[0].template, 'cellEditNumber')
  assert.match(columns[0].className, /mateu-cell-end/)
  assert.equal(columns[0].headerClassName, 'oj-helper-text-align-end')
  assert.doesNotMatch(columns[1].className || "", /mateu-cell-end/)
})

test('a number of 10,000 or more in an editable cell has its thousands marks; the value stays bare', () => {
  assert.equal(matrixDrawnNumber('12500', { type: 'integer' }, 'en-US'), '12,500')
  assert.equal(matrixDrawnNumber('12500.50', { type: 'number' }, 'en-US'), '12,500.50')
  assert.equal(matrixDrawnNumber('2026', { type: 'integer' }, 'en-US'), '2026')
  assert.equal(matrixDrawnNumber('12500', { type: 'text' }, 'en-US'), '12500')
})

test('a div Text is HTML, cleaned; any other container is plain text', () => {
  const atoms = (container, text) => atomsOf(hostOf([node({ type: 'Text', container, text })]))
  const [rich] = atoms('div', '<p onclick="x()">Hi</p><script>bad()</script>')
  assert.ok(rich.isRichText)
  assert.equal(rich.html, '<p>Hi</p>')
  assert.equal(atoms(undefined, '<b>x</b>')[0].html, '<b>x</b>')
  assert.equal(atoms('p', '<b>x</b>')[0].text, '<b>x</b>')
  assert.equal(atoms('div', 'a < b')[0].text, 'a < b')
})

test('a tree listing: Right opens the closed row, Left closes the open one', () => {
  const row = (icon) => ({ querySelector: (q) => (q === '.oj-ux-ico-' + icon ? { closest: () => icon } : null) })
  assert.equal(treeToggleFor(row('chevron-right'), 'ArrowRight'), 'chevron-right')
  assert.equal(treeToggleFor(row('chevron-right'), 'ArrowLeft'), null)
  assert.equal(treeToggleFor(row('chevron-down'), 'ArrowLeft'), 'chevron-down')
  assert.equal(treeToggleFor(row('chevron-right'), 'ArrowLeft', true), 'chevron-right')
})

test('Shift on a row checkbox presses the ones in between that differ', () => {
  const boxes = [true, false, true, true, false].map((checked, i) => ({ checked, i }))
  assert.deepEqual(boxesToPress(boxes, 0, 3).map((b) => b.i), [1])
  boxes[3].checked = false
  assert.deepEqual(boxesToPress(boxes, 0, 3).map((b) => b.i), [0, 2])
  assert.deepEqual(boxesToPress(boxes, -1, 3), [])
})

test('<mateu-code>: numbers, colours, copy, a line\'s action, and a difference with its unchanged run folded', async () => {
  const { doc, win, el } = makeDom()
  const copied = []
  const timers = []
  win.navigator.clipboard = { writeText: async (t) => copied.push(t) }
  win.setTimeout = (fn) => timers.push(fn)
  win.getComputedStyle = () => ({ color: 'rgb(230, 230, 230)' })
  win.hljs = { getLanguage: (l) => l === 'js', highlight: (text) => ({ value: text.split('\n').map((l) => '<span class="hljs-title">' + l + '</span>').join('\n') }) }
  defineCodeView(win)
  defineCodeView(win)
  const code = el('mateu-code', { spec: JSON.stringify({ code: 'a\nb', fileName: 'x.js', lineActionId: 'open', wrapLines: true }) })
  const lines = []
  code.addEventListener('codeLine', (e) => lines.push(e.detail))
  doc.body.appendChild(code)
  await waitFor(() => code.querySelector('.hljs-title'), 'the colours')
  assert.ok(code.classList.contains('mateu-code-dark') && code.classList.contains('mateu-code-wrap'))
  code.querySelectorAll('.mateu-code-number')[1].click()
  assert.deepEqual(lines, [{ actionId: 'open', parameters: { _line: 2, _endLine: 2 } }])
  code.querySelector('.mateu-code-copy').click()
  await waitFor(() => timers.length, 'the copy')
  assert.deepEqual(copied, ['a\nb'])
  timers[0]()
  const before = Array.from({ length: 12 }, (_, i) => 'line ' + i).join('\n')
  code.setAttribute('spec', JSON.stringify({ code: before + '\nadded', before: 'gone\n' + before, language: 'none', lineNumbers: true }))
  assert.equal(code.querySelectorAll('.mateu-code-added').length, 1)
  assert.equal(code.querySelectorAll('.mateu-code-removed').length, 1)
  code.querySelector('.mateu-code-fold').click()
  assert.equal(code.querySelector('.mateu-code-fold'), null)
  code.setAttribute('spec', 'not json')
  assert.equal(await highlightedCode(win, 'a', undefined), undefined)
})

test('a Code with notes is cut under each noted line, the contents between the parts', () => {
  const note = (line, text, extra = {}) => ({ line, ...extra, content: node({ type: 'Text', text }) })
  const ctx = hostOf([node({ type: 'Code', code: 'a\nb\nc\nd', lineActionId: 'comment', notes: [note(2, 'why?'), note(9, 'lost'), { line: 3 }] })], {})
  const atoms = atomsOf(ctx)
  assert.deepEqual(atoms.map((a) => (a.isCode ? 'code ' + JSON.parse(a.spec).part : a.text)), ['code 0', 'why?', 'code 1', 'lost'])
})

test('<mateu-code>: parts, marks, a range with Shift over them, notes named, and two columns when there is room', async () => {
  const { doc, win, el } = makeDom()
  win.getComputedStyle = () => ({ color: 'rgb(0, 0, 0)' })
  defineCodeView(win)
  const spec = { code: 'a\nB\nc', before: 'a\nb\nc', sideBySide: true, lineActionId: 'comment',
    notes: [{ key: 'k', line: 2, drawn: true }] }
  const parts = [0, 1].map((part) => el('mateu-code', { spec: JSON.stringify({ ...spec, part }) }))
  Object.defineProperty(parts[0], 'clientWidth', { value: 900 })
  const sent = []
  for (const part of parts) { part.addEventListener('codeLine', (e) => sent.push(e.detail.parameters)); doc.body.appendChild(part) }
  assert.equal(parts[0].querySelectorAll('.mateu-code-pair').length, 2)
  assert.equal(parts[1].querySelectorAll('.mateu-code-pair').length, 0)
  assert.ok(parts[0].querySelector('.mateu-code-header'))
  assert.equal(parts[1].querySelector('.mateu-code-header'), null)
  assert.equal(parts[0].querySelector('.mateu-sr-only').textContent, 'Note on line 2')
  assert.ok(parts[0].querySelector('.mateu-code-mark[data-m="one"]'))
  const press = (part, line, shiftKey) => [...part.querySelectorAll('.mateu-code-number')]
    .find((b) => b.getAttribute('data-side') === 'after' && b.getAttribute('data-n') === String(line))
    .dispatchEvent(new FakeEvent('click', { bubbles: true, shiftKey }))
  press(parts[0], 1, false)
  press(parts[1], 3, true)
  assert.deepEqual(sent, [{ _line: 1, _endLine: 1, _side: 'after' }, { _line: 1, _endLine: 3, _side: 'after' }])
})

test('a conversation\'s box: files picked, pasted and dropped, one refused, one taken out, and all sent', async () => {
  const { doc, el } = makeDom()
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => ({ ok: init.body.get('file').name !== 'bad.txt', text: async () => 'id-' + init.body.get('file').name })
  try {
    const sent = []
    setMessageBoxActionSink((actionId, parameters) => sent.push([actionId, parameters]))
    const slot = el('div', {})
    doc.body.appendChild(slot)
    slot.setAttribute('data-mateu-message-box', JSON.stringify({ boxId: 'b2', conversationId: 'c2', actionId: 'send', attachments: true }))
    fillMessageBox(doc, slot)
    const area = slot.querySelector('textarea')
    const picker = slot.querySelector('input')
    picker.click = () => { picker.files = [new File(['x'], 'a.txt'), new File(['x'], 'bad.txt')]; picker.dispatchEvent(new FakeEvent('change')) }
    slot.querySelector('.mateu-box-attach').click()
    await waitFor(() => slot.querySelectorAll('li').length === 1 && !slot.querySelector('[data-waiting]'), 'the upload')
    assert.match(slot.querySelector('.mateu-box-status').textContent, /^bad\.txt: /)
    area.dispatchEvent(new FakeEvent('paste', { clipboardData: { files: [] } }))
    area.dispatchEvent(new FakeEvent('paste', { clipboardData: { files: [new File(['x'], 'b.txt')] } }))
    const box = slot.querySelector('.mateu-box')
    const dataTransfer = { types: ['Files'], files: [new File(['x'], 'c.txt')] }
    box.dispatchEvent(new FakeEvent('dragover', { dataTransfer }))
    assert.ok(box.hasAttribute('data-dropping'))
    box.dispatchEvent(new FakeEvent('dragleave', { dataTransfer }))
    box.dispatchEvent(new FakeEvent('drop', { dataTransfer }))
    await waitFor(() => slot.querySelectorAll('li').length === 3 && !slot.querySelector('[data-waiting]'), 'the uploads')
    slot.querySelector('li button').click()
    area.value = 'here'
    area.dispatchEvent(new FakeEvent('focus'))
    area.dispatchEvent(new FakeEvent('input'))
    area.dispatchEvent(new FakeEvent('blur'))
    slot.querySelector('.mateu-box-go').click()
    assert.deepEqual(sent, [['send', { message: 'here', files: [{ id: 'id-b.txt', name: 'b.txt' }, { id: 'id-c.txt', name: 'c.txt' }] }]])
  } finally {
    globalThis.fetch = original
  }
})

test('a conversation stays at its end until the person goes up, and offers the way back', () => {
  const { doc, win, el } = makeDom()
  const originals = [globalThis.MutationObserver, globalThis.window]
  let observed
  globalThis.MutationObserver = class { constructor(fn) { observed = fn } observe() {} }
  globalThis.window = win
  win.requestAnimationFrame = (fn) => fn()
  try {
    const talk = el('div', { class: 'mateu-conversation mateu-conv-c3 mateu-conversation-fill' })
    Object.assign(talk, { scrollTop: 0, scrollHeight: 900, clientHeight: 300 })
    const slot = el('div', { 'data-mateu-conversation-box': 'c3' })
    doc.body.appendChild(el('div', {}, talk, slot))
    installConversations(doc)
    assert.equal(talk.scrollTop, 900)
    assert.equal(talk.style.height, '712px')
    talk.dispatchEvent(new FakeEvent('wheel', { bubbles: true }))
    talk.scrollTop = 100
    talk.dispatchEvent(new FakeEvent('scroll'))
    const back = slot.querySelector('.mateu-box-latest')
    assert.ok(back, 'the way back')
    talk.scrollTop = 0
    observed()
    assert.equal(talk.scrollTop, 100, 'a redraw keeps the place')
    back.click()
    assert.equal(talk.scrollTop, 900)
    assert.equal(slot.querySelector('.mateu-box-latest'), null)
    followToEnd(doc, 'c3')
    followToEnd(doc, '')
  } finally {
    ;[globalThis.MutationObserver, globalThis.window] = originals
  }
})

test('a tree listing and its checkboxes, as the page hears them: Right opens, a focused control keeps its key, Shift checks the range', async () => {
  const heard = {}, clicks = []
  const doc = { documentElement: { dir: 'ltr' }, addEventListener: (type, f) => { (heard[type] ??= []).push(f) } }
  installTableKeys(doc)
  installTableKeys(doc)
  assert.equal(heard.keydown.length, 1, 'installed once')
  const table = { currentRow: { rowIndex: 1 }, closest: (q) => (q === 'oj-table' ? table : null) }
  const rows = [0, 1, 2, 3].map((i) => {
    const box = { type: 'checkbox', checked: false, closest: (q) => (q === 'oj-table' ? table : q === 'tbody' ? {} : null), click() { clicks.push(i); this.checked = !this.checked } }
    const toggle = { querySelector: () => null, click: () => clicks.push('open ' + i) }
    return { box, querySelector: (q) => (q.startsWith('input') ? box : q.includes('right') ? { closest: () => toggle } : null) }
  })
  table.querySelectorAll = () => rows
  const press = (over) => { const e = { key: 'ArrowRight', target: table, preventDefault() { this.defaultPrevented = true }, stopPropagation() {}, ...over }; heard.keydown[0](e); return !!e.defaultPrevented }
  assert.equal(press({}), true)
  assert.deepEqual(clicks, ['open 1'])
  assert.equal(press({ key: 'ArrowLeft' }), false, 'nothing open to close')
  assert.equal(press({ key: 'ArrowDown' }), false)
  assert.equal(press({ shiftKey: true }), false)
  assert.equal(press({ target: { closest: () => null } }), false, 'outside a table')
  assert.equal(press({ target: { closest: (q) => (q === 'oj-table' ? table : q.startsWith('input') ? {} : null) } }), false, 'a field of the row has the focus')
  clicks.length = 0
  const pick = async (i, shiftKey) => { rows[i].box.checked = !rows[i].box.checked; heard.click[0]({ target: rows[i].box, shiftKey }); await new Promise((r) => setTimeout(r, 1)) }
  await pick(0, false)
  assert.deepEqual(clicks, [], 'a plain click is only its row')
  await pick(3, true)
  assert.deepEqual(clicks, [1, 2])
  assert.deepEqual(rows.map((r) => r.box.checked), [true, true, true, true])
  heard.click[0]({ target: { type: 'button' } })
  assert.deepEqual(clicks, [1, 2])
})

test('a folded master: its button opens it, choosing something closes it, and the page folds it when the window narrows', async () => {
  const { doc, el } = makeDom()
  const originals = [globalThis.MutationObserver, globalThis.window]
  const calls = []
  let resized, changed
  const row = el('button', {})
  const text = el('span', {})
  const master = el('div', { class: 'mateu-split-master' }, row, text)
  const fold = el('div', { class: 'mateu-master-fold', 'data-mateu-master-label': 'Mail' })
  doc.body.appendChild(el('div', {}, master, el('div', {}, fold)))
  master.togglePopover = () => calls.push('toggle')
  master.hidePopover = () => calls.push('hide')
  const matches = master.matches.bind(master)
  master.matches = (q) => q === ':popover-open' || matches(q)
  try {
    globalThis.window = { innerWidth: 1200, addEventListener: (type, f) => { resized = f } }
    globalThis.MutationObserver = class { constructor(f) { changed = f } observe() {} }
    installSplitFolds(doc)
    installSplitFolds(doc)
    await new Promise((r) => setTimeout(r, 2))
    assert.equal(fold.querySelector('button'), null, 'there is room')
    globalThis.window.innerWidth = 390
    resized(); changed()
    await new Promise((r) => setTimeout(r, 2))
    fold.querySelector('button').click()
    assert.deepEqual(calls, ['toggle'])
    text.click()
    await new Promise((r) => setTimeout(r, 2))
    assert.deepEqual(calls, ['toggle'], 'a press on a text chooses nothing')
    row.click()
    await new Promise((r) => setTimeout(r, 2))
    assert.deepEqual(calls, ['toggle', 'hide'])
    settleSplitFold(doc, el('div', {}), true)
  } finally { [globalThis.MutationObserver, globalThis.window] = originals }
})

let failed = 0
for (const [name, fn] of pending) {
  try { await fn(); console.log('ok - ' + name) } catch (e) { failed++; console.error("FAIL - " + name, e.stack) }
}
if (failed) process.exit(1)
