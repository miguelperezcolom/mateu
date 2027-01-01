// The DOM WIRING of the VB core, in Node and without VB: what the user does with keyboard and
// mouse on the painted page — shortcuts and access keys, dragging rows to a destination, the
// «I want to…» panel, the matrix (collapse, edit, link), the tape chart range, the map, the
// floating windows, accessibility (live regions, skip to content, focus after navigating,
// required errors), the client rules on the painted fields, the calendar and the capture
// fields. The pure part of those modules is already pinned by test.mjs/test-pms.mjs; here, what
// lives in the listeners. The DOM is the minimal one of test-harness-dom.mjs.
// Usage: node test-dom.mjs
import './test-locale.mjs' // first: off English the suite reruns in English (see the module)
import assert from 'node:assert/strict'
import { makeDom, dataTransfer, sleep, waitFor, FakeEvent } from './test-harness-dom.mjs'
import { installFieldActions, applyFieldActions, setFieldActionContexts, setFieldActionSink, fieldActionsOfField, fieldActionRequestOf, currentFieldActions, refreshFieldActionsSoon } from './fieldActions.mjs'
import { installKeys, setShortcutContext, setKeysActionSink, setAccessKeysEnabled } from './keys.mjs'
import { shortcutMatches, decimalMarkText, installActionPanels, installLinkClouds } from './actionPanels.mjs'
import { installDragAndDrop, setDropSink, setDragSelectionReader, refreshDropSelection, dragSelectionIdsOf, installTileReorder, setTileReorderSink, paintedTileOrder, installKanbans, setKanbanMoveSink } from './dnd.mjs'
import { installMatrixGrids, setMatrixActionSink, setMatrixStateSink, syncMatrixDisclosures, matrixRefreshWhenLaidOut } from './matrix.mjs'
import { panelExpanded, matrixSectionKey, matrixSpecOf, matrixFetchMeasured, matrixProviderInUse } from './reduceContexts.mjs'
import { setMatrixProviderFactory } from './core/atoms.mjs'
import { installPlanningRange, setPlanningRangeSink, installPlanningTools, refreshPlanningTools } from './planning.mjs'
import { installHover } from './hover.mjs'
import { installMaps, setMapActionSink } from './map.mjs'
import {
  installAnnouncer, announce, focusContent, announceNavigation, resetNavigationState, mountSkipLink,
  trackPressedControls, markPressedControlBusy, clearPressedControlBusy, showFieldErrors, clearFieldErrorMarks,
  clearFieldError, guardGuidedProcess, setLastRetry, takeLastRetry, hasLastRetry, focusIsInChat,
  applyInputPurpose, silenceNavCollapseIcons, applyActionReasons, installActionReasons, installInputPurpose,
} from './a11y.mjs'
import { setRulesContext, setRulesContexts, applyRulesNow, installRules, setRuleActionSink, rulesDebug } from './rules.mjs'
import { installCalendars, setCalendarActionSink, calendarAtomOf } from './calendar.mjs'
import { installToc, tocActiveIndex, tocSectionsOf } from './toc.mjs'
import { defineCaptureField, defineColorField, captureTexts } from './inputs.mjs'
import {
  defineMultilingualField, initialLanguage, mergeTranslations, multilingualConfigOf, preferredText, snapshotOf,
  setMultilingualCall, setMultilingualContexts, translationTargets, withText,
} from './multilingual.mjs'
import { setUploadAssetBase } from './fileUploads.mjs'
import { setPresenceFetch, syncPresence, notePresencePage, paintPresence, resetPresence } from './presence.mjs'
import { CAPTURE_MODES } from './core/rowEditor.mjs'
import { installRowTones, setListingTones, installStickyHeader, overflowTitleOf, installBulkBars, clearGridSelections } from './tables.mjs'
import { readTileOrder } from './prefs.mjs'
import { chromeText } from './i18n.mjs'
import { setChatEventHost } from './chat.mjs'
import { applyFoldoutFolds, resetFoldoutFolds, FOLDED_CLASS } from './foldouts.mjs'
import { sanitizeElementHtml, mountElements, setElementEventSink, setElementModuleBase } from './elements.mjs'
import { installCookieConsent, installContextMenus, installCustomComponents, drawBpmn, installBpmn, installChatComponents, decorateFactActions, installFactActions, setFactActionSink, decorateScoreboard, installScoreboards, setScoreboardActionSink, setScoreboardDataResolver, scoreboardDrillInOf } from './displayDom.mjs'
import { registerCustomComponent, fieldWidgetOf } from './reduceContexts.mjs'
import { defineMarkupField, defineRichTextField, installRichText, spectraRichTextReady, SPECTRA_RICH_TEXT_LOADER, SPECTRA_RICH_TEXT_TOOLBAR } from './richtext.mjs'

// in the bridge everything shares one scope: keys.mjs uses actionPanels.mjs's shortcutMatches
// without importing it. In Node, separate modules — it is given through the global, as the bridge would see it.
globalThis.shortcutMatches = shortcutMatches

let passed = 0
const tests = []
const test = (name, fn) => tests.push({ name, fn })
const sinkLog = () => { const calls = []; const fn = (...a) => calls.push(a); fn.calls = calls; return fn }

// ── numbers ──
test('numbers: the other decimal mark is the decimal one; exactly three digits after it are thousands', () => {
  assert.deepEqual(['12,5', '1,234', '1,234,567', '-0,75', '12.5', '€12,5', '', '0,125'].map((t) => decimalMarkText(t, '.')),
    ['12.5', '1,234', '1,234,567', '-0.75', '12.5', '€12,5', '', '0.125'])
  assert.deepEqual(['12.5', '1.234', '12,5', '1.234,5'].map((t) => decimalMarkText(t, ',')), ['12,5', '1.234', '12,5', '1.234,5'])
})

// ── teclado ──────────────────────────────────────────────────────────────────────────────────
test('keys: un atajo @Action(ctrl+s) de la pantalla lanza la acción; una tecla suelta no', () => {
  const { doc, el, fire } = makeDom()
  const field = el('input')
  doc.body.appendChild(field)
  installKeys(doc)
  const sink = sinkLog()
  setKeysActionSink(sink)
  setShortcutContext({ tree: { actions: [{ id: 'save', shortcut: 'ctrl+s' }, { id: 'typed', shortcut: 's' }, { id: 'find', shortcut: 'f2' }] } })
  const ev = fire(field, 'keydown', { key: 's', ctrlKey: true })
  assert.deepEqual(sink.calls, [['save', {}, {}]])
  assert.ok(ev.defaultPrevented, 'el navegador no guarda la página')
  fire(field, 'keydown', { key: 's' })
  assert.equal(sink.calls.length, 1, 'una tecla suelta es del campo donde se escribe')
  fire(field, 'keydown', { key: 'F2' })
  assert.deepEqual(sink.calls[1], ['find', {}, {}], 'una tecla de función sola sí es atajo')
  // layout-independent: Alt changes e.key on a Mac, the physical code does not
  setShortcutContext({ tree: { actions: [{ id: 'open', shortcut: 'alt+o' }] } })
  fire(field, 'keydown', { key: 'ø', code: 'KeyO', altKey: true })
  assert.deepEqual(sink.calls[2], ['open', {}, {}])
})

test('keys: @Tab(shortcut) selecciona la pestaña visible; una oculta no se pulsa', () => {
  const { doc, el, fire } = makeDom()
  const clicked = []
  const tab1 = el('li', { 'data-shortcut': 'alt+1', text: 'General' })
  const tab2 = el('li', { 'data-shortcut': 'alt+2', text: 'Hidden', box: null })
  tab1.addEventListener('click', () => clicked.push('general'))
  tab2.addEventListener('click', () => clicked.push('hidden'))
  doc.body.appendChild(el('oj-tab-bar', {}, tab1, tab2))
  installKeys(doc)
  setShortcutContext(null)
  fire(doc.body, 'keydown', { key: '1', code: 'Digit1', altKey: true })
  fire(doc.body, 'keydown', { key: '2', code: 'Digit2', altKey: true })
  assert.deepEqual(clicked, ['general'])
})

test('keys: con accessKeys, mantener Alt enseña letras; Alt+letra pulsa el botón; soltar Alt las quita', async () => {
  const { doc, el, fire } = makeDom()
  const pressed = []
  const save = el('oj-button', { text: 'Save draft' }, el('button'))
  const reports = el('oj-button', { text: 'Reports' })
  const disabled = el('oj-button', { text: 'Delete', disabled: true })
  const declared = el('oj-button', { text: 'Print', 'data-shortcut': 'ctrl+p' })
  save.querySelector('button').addEventListener('click', () => pressed.push('save'))
  reports.addEventListener('click', () => pressed.push('reports'))
  disabled.addEventListener('click', () => pressed.push('delete'))
  ;[save, reports, disabled, declared].forEach((b) => doc.body.appendChild(b))
  setShortcutContext({ tree: { actions: [{ id: 'x', shortcut: 'alt+s' }] } }) // alt+s reservada
  setAccessKeysEnabled(true)
  installKeys(doc)
  fire(doc.body, 'keydown', { key: 'Alt', altKey: true })
  await sleep(300)
  const badges = doc.querySelectorAll('.mateu-access-key').map((b) => b.textContent)
  assert.deepEqual(badges, ['D', 'R', 'Ctrl+P'], 'iniciales, saltando la reservada; el declarado enseña su atajo; el deshabilitado no')
  assert.equal(doc.querySelector('.mateu-access-keys').getAttribute('aria-hidden'), 'true')
  fire(doc.body, 'keyup', { key: 'Alt' })
  assert.equal(doc.querySelector('.mateu-access-keys'), null)
  // without holding: Alt+R computes the letters and presses directly
  fire(doc.body, 'keydown', { key: '®', code: 'KeyR', altKey: true })
  fire(doc.body, 'keydown', { key: '∂', code: 'KeyD', altKey: true })
  assert.deepEqual(pressed, ['reports', 'save'], 'el oj-button con un <button> dentro se pulsa por dentro')
  fire(doc.body, 'keydown', { key: 'z', code: 'KeyZ', altKey: true })
  assert.deepEqual(pressed, ['reports', 'save'], 'una letra sin dueño no hace nada')
  setAccessKeysEnabled(false)
  setShortcutContext(null)
})

// ── action panel ────────────────────────────────────────────────────────────────────────────
test('action panel: el disparador (o su atajo) abre el diálogo; «mostrar más» y «ocultar vacías» viven en el DOM', () => {
  const { doc, el, fire } = makeDom()
  const dialog = el('oj-dialog', { id: 'ap1' })
  let open = false
  Object.assign(dialog, { open: () => { open = true }, close: () => { open = false }, isOpen: () => open })
  const more = el('oj-button', { 'data-ap-more': true }, el('span', { text: 'Show more' }))
  const column = el('div', { class: 'mateu-ap-column' }, more)
  const item = el('oj-button', { class: 'mateu-ap-item' }, el('span', { text: 'Check in' }))
  const sw = el('oj-switch', { 'data-ap-hide': true })
  dialog.appendChild(column); dialog.appendChild(item); dialog.appendChild(sw)
  const trigger = el('oj-button', { 'data-ap-open': 'ap1', 'data-ap-shortcut': 'ctrl+i' }, el('span', { text: 'I want to…' }))
  doc.body.appendChild(trigger); doc.body.appendChild(dialog)
  installActionPanels(doc)
  fire(trigger.querySelector('span'), 'click')
  assert.equal(open, true)
  fire(more.querySelector('span'), 'click')
  assert.ok(column.classList.contains('mateu-ap-showall'))
  fire(sw, 'valueChanged', { bubbles: false, detail: { value: true } })
  assert.ok(dialog.classList.contains('mateu-ap-hide-unpopulated'), 'valueChanged no burbujea: la captura lo ve')
  fire(sw, 'valueChanged', { bubbles: false, detail: { value: false } })
  assert.ok(!dialog.classList.contains('mateu-ap-hide-unpopulated'))
  fire(item.querySelector('span'), 'ojAction')
  assert.equal(open, false, 'elegir una acción cierra la capa')
  const ev = fire(doc.body, 'keydown', { key: 'i', code: 'KeyI', ctrlKey: true })
  assert.equal(open, true)
  assert.ok(ev.defaultPrevented)
})

// ── link cloud (inline action panel) ────────────────────────────────────────────────────────
test('link cloud: «show more» opens its block and «hide empty» marks the cloud — DOM state', () => {
  const { doc, el, fire } = makeDom()
  const more = el('oj-button', { 'data-lc-more': true }, el('span', { text: 'Show more (1)' }))
  const block = el('section', { class: 'mateu-lc-block' }, more)
  const sw = el('oj-switch', { 'data-lc-hide': true })
  const cloud = el('nav', { class: 'mateu-link-cloud' }, sw, block)
  doc.body.appendChild(cloud)
  installLinkClouds(doc)
  installLinkClouds(doc) // once
  fire(more.querySelector('span'), 'click')
  assert.ok(block.classList.contains('mateu-lc-showall'))
  fire(sw, 'valueChanged', { bubbles: false, detail: { value: true } })
  assert.ok(cloud.classList.contains('mateu-lc-hide-empty'))
  fire(sw, 'valueChanged', { bubbles: false, detail: { value: false } })
  assert.ok(!cloud.classList.contains('mateu-lc-hide-empty'))
})

// ── arrastrar ────────────────────────────────────────────────────────────────────────────────
test('dnd: soltar filas en un DropZone que acepta su tipo lanza su acción con _draggedIds y _dragType', async () => {
  const { doc, el, fire } = makeDom()
  const zone = el('div', { class: 'mateu-drop-zone', 'data-drop-accept': 'application/x-mateu-charge',
    'data-drop-action': 'moveCharges', 'data-drop-params': '{"window":2}' }, el('span', { text: 'Window 2' }))
  const other = el('div', { class: 'mateu-drop-zone', 'data-drop-accept': 'application/x-mateu-guest', 'data-drop-action': 'x' })
  doc.body.appendChild(zone); doc.body.appendChild(other)
  installDragAndDrop(doc)
  const sink = sinkLog()
  setDropSink(sink)
  const dt = dataTransfer({ 'application/x-mateu-charge': '[{"id":"C1"},{"data":{"id":"C2"}}]' })
  fire(doc.body, 'dragstart', { dataTransfer: dt })
  await sleep(5)
  assert.ok(zone.classList.contains('mateu-drop-ready'), 'el destino que acepta el tipo se ofrece')
  assert.ok(!other.classList.contains('mateu-drop-ready'))
  const over = fire(zone.querySelector('span'), 'dragover', { dataTransfer: dt })
  assert.ok(over.defaultPrevented && zone.classList.contains('mateu-drop-over'))
  assert.equal(fire(other, 'dragover', { dataTransfer: dt }).defaultPrevented, false, 'otro tipo: no se puede soltar')
  fire(zone, 'drop', { dataTransfer: dt })
  assert.deepEqual(sink.calls, [['moveCharges', { window: 2, _draggedIds: ['C1', 'C2'], _dragType: 'charge' }, {}]])
  assert.ok(!zone.classList.contains('mateu-drop-over') && !zone.classList.contains('mateu-drop-ready'))
  zone.setAttribute('data-drop-params', '{roto')
  fire(zone, 'drop', { dataTransfer: dt })
  assert.deepEqual(sink.calls[1][1], { _draggedIds: ['C1', 'C2'], _dragType: 'charge' }, 'parámetros ilegibles: se suelta igual')
  fire(zone, 'drop', { dataTransfer: dataTransfer({ 'application/x-mateu-charge': '[]' }) })
  assert.equal(sink.calls.length, 2, 'nada arrastrado: nada que lanzar')
})

test('dnd sin arrastrar: las filas MARCADAS del listado @DragRows se mueven con el botón del destino', () => {
  const { doc, el, fire } = makeDom()
  const button = el('button', { class: 'mateu-drop-selected' })
  button.hidden = true
  const zone = el('div', { class: 'mateu-drop-zone', 'data-drop-accept': 'application/x-mateu-charge',
    'data-drop-action': 'moveCharges', 'data-drop-params': '{"window":2}' }, button)
  doc.body.appendChild(zone)
  installDragAndDrop(doc)
  const sink = sinkLog()
  setDropSink(sink)
  const listing = { dragType: 'charge' }
  const rows = [{ _rowNumber: 0, id: 'C1' }, { _rowNumber: 1, id: 'C2' }, { _rowNumber: 2, id: 'C3' }]
  let selection = { all: false, keys: [], except: [] }
  setDragSelectionReader(() => ({ listing, rows, selection }))
  refreshDropSelection(doc)
  assert.equal(button.hidden, true, 'nada marcado: no se ofrece')
  selection = { all: false, keys: [0, 2], except: [] }
  refreshDropSelection(doc)
  assert.equal(button.hidden, false)
  assert.equal(button.textContent, 'Move the selected rows here (2)')
  fire(button, 'click')
  assert.deepEqual(sink.calls, [['moveCharges', { window: 2, _draggedIds: ['C1', 'C3'], _dragType: 'charge' }, {}]])
  assert.deepEqual(dragSelectionIdsOf({ dragType: 'guest' }, rows, selection, 'application/x-mateu-charge'), [], 'otro tipo: nada')
  assert.deepEqual(dragSelectionIdsOf({ dragType: 'charge' }, rows, { all: true, except: [1], keys: [] }, 'application/x-mateu-charge'), ['C1', 'C3'])
  setDragSelectionReader(null)
})

test('planning sin arrastrar: la fila de herramientas empuja el bloque y Aplicar lanza la acción del arrastre', () => {
  const { doc, el, fire } = makeDom()
  const model = { move: 'move', resize: 'resize', from: '2027-03-01', days: 7,
    rows: [{ id: 'r1', label: '101' }, { id: 'r2', label: '102' }], rowTasks: [['b1'], []],
    blocks: [{ id: 'b1', label: 'Smith', resourceId: 'r1', startIdx: 1, endIdx: 2 }] }
  const gantt = el('oj-gantt', { class: 'mateu-planning' })
  const tools = el('div', { class: 'mateu-planning-tools', 'data-planning-tools': JSON.stringify(model) })
  doc.body.appendChild(gantt); doc.body.appendChild(tools)
  installPlanningTools(doc)
  refreshPlanningTools(doc)
  const sink = sinkLog()
  setPlanningRangeSink(sink)
  assert.equal(tools.hidden, false)
  assert.equal(tools.getAttribute('role'), 'toolbar')
  assert.ok(tools.querySelector('.mateu-planning-pick'), 'the block is picked in a select')
  assert.equal(tools.querySelector('.mateu-planning-apply'), null, 'nothing pending: no Apply')
  fire(tools.querySelector('[data-planning-act="later"]'), 'click')
  fire(tools.querySelector('[data-planning-act="down"]'), 'click')
  assert.ok(/Smith: 102/.test(tools.querySelector('.mateu-planning-pending').textContent))
  fire(tools.querySelector('[data-planning-act="apply"]'), 'click')
  assert.deepEqual(sink.calls[0].slice(0, 2), ['move', { _blockId: 'b1', _resourceId: 'r2', _start: '2027-03-03', _end: '2027-03-04' }])
  assert.equal(tools.querySelector('.mateu-planning-apply'), null, 'applied: nothing pending')
  // the keyboard: Shift+Right lengthens it, Escape forgets it
  const later = tools.querySelector('[data-planning-act="later"]')
  fire(later, 'keydown', { key: 'ArrowRight', shiftKey: true })
  assert.ok(tools.querySelector('.mateu-planning-apply'))
  fire(tools.querySelector('[data-planning-act="later"]'), 'keydown', { key: 'Escape' })
  assert.equal(tools.querySelector('.mateu-planning-apply'), null)
  assert.equal(sink.calls.length, 1)
  // Enter applies what is pending (not on a button: the button's own click does)
  fire(tools.querySelector('[data-planning-act="earlier"]'), 'keydown', { key: 'ArrowLeft' })
  fire(tools.querySelector('.mateu-planning-pending'), 'keydown', { key: 'Enter' })
  assert.equal(sink.calls.length, 2, 'Enter applied the move')
  setPlanningRangeSink(null)
})

test('planning sin arrastrar: un clic en una barra o el selector eligen el bloque; el selector guarda sus flechas', () => {
  const { doc, el, fire } = makeDom()
  const model = { move: 'move', resize: '', from: '2027-03-01', days: 7,
    rows: [{ id: 'r1', label: '101' }, { id: 'r2', label: '102' }], rowTasks: [['b1'], ['b2']],
    blocks: [{ id: 'b1', label: 'Smith', resourceId: 'r1', startIdx: 1, endIdx: 2 }, { id: 'b2', label: 'Jones', resourceId: 'r2', startIdx: 3, endIdx: 4 }] }
  const bar = el('span', { class: 'bar' })
  const gantt = el('oj-gantt', { class: 'mateu-planning' }, bar)
  gantt.getContextByNode = () => ({ subId: 'oj-gantt-task', rowIndex: 1, index: 0 })
  const tools = el('div', { class: 'mateu-planning-tools', 'data-planning-tools': JSON.stringify(model) })
  doc.body.appendChild(gantt); doc.body.appendChild(tools)
  installPlanningTools(doc)
  installPlanningTools(doc) // once
  refreshPlanningTools(doc)
  fire(bar, 'click')
  assert.equal(tools.__mateuBlock, 'b2', 'the clicked bar is picked')
  gantt.getContextByNode = () => ({ subId: 'oj-gantt-row-label', rowIndex: 0, index: 0 })
  fire(bar, 'click')
  assert.equal(tools.__mateuBlock, 'b2', 'a click off a bar changes nothing')
  const pick = tools.querySelector('.mateu-planning-pick')
  pick.value = 'b1'
  fire(pick, 'change')
  assert.equal(tools.__mateuBlock, 'b1')
  const down = fire(tools.querySelector('.mateu-planning-pick'), 'keydown', { key: 'ArrowDown' })
  assert.equal(down.defaultPrevented, false, 'the select keeps its arrows')
  assert.equal(tools.querySelector('.mateu-planning-apply'), null)
  assert.equal(tools.querySelector('[data-planning-act="longer"]'), null, 'no resize action: no length tools')
})

test('kanban: a card dragged to another column (or picked in its ⋯ select) moves where the line showed', () => {
  const { doc, el, fire } = makeDom()
  const card = (id, top) => el('div', { class: 'mateu-kanban-item', draggable: 'true', 'data-card-id': id }, el('span', { text: id })).box({ top, height: 40 })
  const todo = el('section', { 'data-column-id': 'todo' }, card('a', 0), card('b', 50))
  const done = el('section', { 'data-column-id': 'done' }, card('c', 0), card('d', 50))
  const board = el('div', { class: 'mateu-kanban', 'data-kanban-key': 'k1', 'data-move-action': 'moveTask' }, todo, done)
  const foreign = el('div', { class: 'mateu-kanban', 'data-kanban-key': 'k2', 'data-move-action': 'x' }, el('section', { 'data-column-id': 'z' }))
  doc.body.appendChild(board); doc.body.appendChild(foreign)
  installKanbans(doc)
  installKanbans(doc) // once per document
  const sink = sinkLog()
  setKanbanMoveSink(sink)
  const dt = dataTransfer({})
  fire(todo.querySelector('[data-card-id="a"] span'), 'dragstart', { dataTransfer: dt })
  assert.equal(dt.getData('application/x-mateu-kanban-card'), 'a')
  assert.ok(todo.querySelector('[data-card-id="a"]').classList.contains('mateu-kanban-dragging'))
  // over «done» between c and d: the line goes before d
  const over = fire(done, 'dragover', { dataTransfer: dt, clientY: 30 })
  assert.ok(over.defaultPrevented && done.classList.contains('mateu-kanban-over'))
  const line = done.querySelector('.mateu-kanban-drop-line')
  assert.ok(line && done.childNodes[done.childNodes.indexOf(line) + 1] === done.querySelector('[data-card-id="d"]'))
  // past the last card: the line goes at the end; another board is not a target
  fire(done, 'dragover', { dataTransfer: dt, clientY: 500 })
  assert.equal(done.childNodes[done.childNodes.length - 1].className, 'mateu-kanban-drop-line')
  assert.equal(fire(foreign.querySelector('section'), 'dragover', { dataTransfer: dt, clientY: 0 }).defaultPrevented, false)
  fire(done, 'drop', { dataTransfer: dt, clientY: 30 })
  assert.deepEqual(sink.calls, [[{ key: 'k1', actionId: 'moveTask', move: { cardId: 'a', fromColumnId: 'todo', toColumnId: 'done', toIndex: 1 } }]])
  assert.equal(doc.querySelectorAll('.mateu-kanban-drop-line, .mateu-kanban-over, .mateu-kanban-dragging').length, 0)
  // a drop with nothing dragged, and a dragend, do nothing
  fire(done, 'drop', { dataTransfer: dt, clientY: 30 })
  fire(doc.body, 'dragend')
  assert.equal(sink.calls.length, 1)
  // the keyboard's way: the ⋯ select carries the move as JSON; a blank or unreadable value is ignored
  const select = el('select', { class: 'mateu-kanban-move' })
  todo.querySelector('[data-card-id="b"]').appendChild(select)
  select.value = JSON.stringify({ cardId: 'b', fromColumnId: 'todo', toColumnId: 'done', toIndex: 0 })
  fire(select, 'change')
  assert.deepEqual(sink.calls[1][0].move, { cardId: 'b', fromColumnId: 'todo', toColumnId: 'done', toIndex: 0 })
  assert.equal(select.value, '', 'the select resets after a move')
  select.value = '{roto'
  fire(select, 'change')
  select.value = ''
  fire(select, 'change')
  assert.equal(sink.calls.length, 2)
  // a board with no move action never moves
  board.removeAttribute('data-move-action')
  select.value = JSON.stringify({ cardId: 'b' })
  fire(select, 'change')
  assert.equal(sink.calls.length, 2)
})

test('dnd: los tiles reordenables se mueven arrastrando y con Alt+←/→, y el orden se guarda', async () => {
  const { doc, el, fire } = makeDom()
  const mem = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } })
  const tiles = ['a', 'b', 'c'].map((k) => el('div', { 'data-mateu-tile': k, 'data-mateu-tile-scope': 'dash' }, el('span', { text: k })))
  tiles.forEach((t) => doc.body.appendChild(t))
  installTileReorder(doc)
  const sink = sinkLog()
  setTileReorderSink(sink)
  fire(tiles[0].querySelector('span'), 'mousedown')
  assert.equal(tiles[0].draggable, true)
  const dt = dataTransfer({})
  fire(tiles[0], 'dragstart', { dataTransfer: dt })
  assert.equal(dt.getData('application/x-mateu-tile'), 'dash\na')
  assert.ok(fire(tiles[2], 'dragover', { dataTransfer: dt }).defaultPrevented)
  fire(tiles[2], 'drop', { dataTransfer: dt })
  assert.deepEqual(readTileOrder('dash'), ['b', 'c', 'a'])
  assert.deepEqual(sink.calls, [['dash']])
  fire(doc.body, 'dragend')
  assert.equal(doc.querySelectorAll('.mateu-tile-dragging, .mateu-tile-over').length, 0)
  // keyboard: the focused tile moves one position (over what is PAINTED: a, b, c)
  fire(tiles[1], 'keydown', { key: 'ArrowLeft', altKey: true })
  assert.deepEqual(readTileOrder('dash'), ['b', 'a', 'c'])
  assert.deepEqual(paintedTileOrder(doc, 'dash'), ['a', 'b', 'c'])
  await sleep(5)
})

// ── matriz ───────────────────────────────────────────────────────────────────────────────────
test('matrix: plegar/desplegar una sección cambia el KeySet y lo recuerda; editar lanza sólo si cambió; un enlace lanza cellActionId', () => {
  const { doc, el, fire } = makeDom()
  const grid = el('oj-data-grid', { class: 'mateu-matrix', 'data-matrix-id': 'avail', 'data-edit-action': 'editCell', 'data-cell-action': 'openCell' })
  const keySet = (keys) => ({ keys, add: (k) => keySet([...keys, ...k]), delete: (k) => keySet(keys.filter((x) => !k.includes(x))) })
  let expandedNow = null
  grid.data = { __mateu: { expanded: keySet([]), flat: { setExpanded: (ks) => { expandedNow = ks.keys } } } }
  const cell = el('div', { class: 'oj-datagrid-cell' })
  const input = el('oj-input-text', { 'data-mx-edit': 'true', 'data-mx-row': 'rooms', 'data-mx-col': '2026-10-02', 'data-mx-value': '12' })
  const link = el('a', { 'data-mx-link': 'true', 'data-mx-row': 'sold', 'data-mx-col': '2026-10-03', text: '7' })
  grid.appendChild(cell); grid.appendChild(input); grid.appendChild(link)
  doc.body.appendChild(grid)
  installMatrixGrids(doc)
  const sink = sinkLog()
  setMatrixActionSink(sink)
  const rowDetail = (key) => ({ item: { metadata: { rowItem: { metadata: { key } } } } })
  fire(cell, 'ojCollapseRequest', { detail: rowDetail('§rooms') })
  assert.deepEqual(expandedNow, [])
  assert.equal(panelExpanded(matrixSectionKey('avail', 'rooms'), true), false, 'sobrevive a una re-proyección')
  fire(cell, 'ojExpandRequest', { detail: rowDetail('§rooms') })
  assert.deepEqual(expandedNow, ['§rooms'])
  assert.equal(panelExpanded(matrixSectionKey('avail', 'rooms'), false), true)
  input.value = '12'
  fire(cell, 'ojBeforeEditEnd', { detail: {} })
  assert.equal(sink.calls.length, 0, 'un Enter sin tocar nada no es una edición')
  input.value = '14'
  fire(cell, 'ojBeforeEditEnd', { detail: { cancelEdit: true } })
  assert.equal(sink.calls.length, 0, 'Escape cancela')
  fire(cell, 'ojBeforeEditEnd', { detail: {} })
  assert.deepEqual(sink.calls[0], ['editCell', { _rowId: 'rooms', _columnId: '2026-10-02', _value: '14' }, {}])
  fire(link, 'click')
  assert.deepEqual(sink.calls[1], ['openCell', { _rowId: 'sold', _columnId: '2026-10-03', _value: '7' }, {}])
})

test('matrix wave 2: JET selection → the model (rowRange), the Selection bar, its actions and Clear; batch edits, a refused value and TSV paste', () => {
  const { doc, el, fire } = makeDom()
  const wire = {
    type: 'MatrixGrid', selection: 'rowRange', editMode: 'batch', selectionActionId: 'selected',
    selectionActions: [{ actionId: 'block', label: 'Block' }],
    columns: [{ id: 'd1', label: '1' }, { id: 'd2', label: '2', editor: { type: 'integer', min: 0, max: 9 } }],
    sections: [{ id: 's', title: null, rows: [
      { id: 'a', label: 'A', editable: true, cells: [{ value: '1' }, { value: '2' }] },
      { id: 'b', label: 'B', editable: true, cells: [{ value: '3' }, { value: '', disabled: true }] },
    ] }],
  }
  const spec = matrixSpecOf(wire, 'g')
  const box = el('div', { class: 'mateu-matrix-box' })
  const selbar = el('div', { 'data-mx-selbar': 'true', hidden: '' })
  const count = el('span', { 'data-mx-selcount': 'true' })
  const blockBtn = el('oj-button', { 'data-mx-sel-action': 'block' })
  const clearBtn = el('oj-button', { 'data-mx-clear': 'true' })
  selbar.appendChild(count); selbar.appendChild(blockBtn); selbar.appendChild(clearBtn)
  const grid = el('oj-data-grid', { class: 'mateu-matrix', 'data-matrix-id': 'g' })
  grid.data = { __mateu: { spec, expanded: { add: () => {}, delete: () => {} }, flat: { setExpanded: () => {} } } }
  box.appendChild(selbar); box.appendChild(grid)
  doc.body.appendChild(box)
  installMatrixGrids(doc)
  const sink = sinkLog()
  setMatrixActionSink(sink)
  const writes = []
  setMatrixStateSink((surfaceId, key, value, dirty) => writes.push([key, value, dirty]))
  // a drag from a/d2 to b/d2 in rowRange = a/d2, b/d1 (b/d2 is disabled)
  const range = { startIndex: { row: 0, column: 1 }, endIndex: { row: 1, column: 1 },
    startKey: { row: 's/a', column: 'c1' }, endKey: { row: 's/b', column: 'c1' } }
  fire(grid, 'selectionChanged', { detail: { value: [range] } })
  const entries = [{ rowId: 'a', columnIds: ['d2'] }, { rowId: 'b', columnIds: ['d1'] }]
  assert.deepEqual(writes[0], ['g_selection', entries, false], 'the selection is a seed: never dirty')
  assert.deepEqual(sink.calls[0], ['selected', { _selection: entries }, {}])
  assert.equal(selbar.hasAttribute('hidden'), false)
  assert.equal(count.textContent, '2 selected')
  assert.equal(grid.selection.length, 2, 'drawn back in reading order: one run per row')
  fire(blockBtn, 'ojAction')
  assert.deepEqual(sink.calls[1], ['block', { _selection: entries }, {}])
  fire(clearBtn, 'ojAction')
  assert.equal(selbar.hasAttribute('hidden'), true)
  assert.deepEqual(writes[1], ['g_selection', [], false])
  // batch edit: the bounds refuse 12 (the editor stays open), accept 7 → <id>_edits, dirty
  const input = el('oj-input-number', { 'data-mx-edit': 'true', 'data-mx-numeric': 'true', 'data-mx-row': 'a', 'data-mx-col': 'd2' })
  grid.appendChild(input)
  input.value = 12
  const refused = fire(grid, 'ojBeforeEditEnd', { detail: {} })
  assert.equal(refused.defaultPrevented, true)
  assert.equal(input.getAttribute('aria-invalid'), 'true')
  input.value = 7
  fire(grid, 'ojBeforeEditEnd', { detail: {} })
  assert.deepEqual(writes[2], ['g_edits', { a: { d2: '7' } }, true])
  assert.equal(spec.data[0].c1.v, '7')
  assert.match(spec.data[0].c1.cls, /mateu-matrix-changed/)
  input.remove()
  // paste TSV at the focused cell: a/d1 ← 5, a/d2 ← x (refused, skipped), b/d1 ← 6; b/d2 is disabled
  grid.currentCell = { keys: { row: 's/a', column: 'c0' } }
  const pasted = fire(grid, 'paste', { clipboardData: { getData: () => '5\tx\n6\t1\n' } })
  assert.equal(pasted.defaultPrevented, true)
  assert.deepEqual(writes[3], ['g_edits', { a: { d1: '5', d2: '7' }, b: { d1: '6' } }, true])
  // an edit back to the server's value leaves nothing to save
  grid.appendChild(input)
  input.value = 2
  fire(grid, 'ojBeforeEditEnd', { detail: {} })
  assert.deepEqual(writes[4], ['g_edits', { a: { d1: '5' }, b: { d1: '6' } }, true])
  assert.doesNotMatch(spec.data[0].c1.cls, /mateu-matrix-changed/)
})

test('matrix wave 2: the row filter re-feeds the grid, tone rules follow typing, Escape clears, add column and a link run their action', () => {
  const { doc, win, el, fire } = makeDom()
  // JET re-renders the grid: its disclosure icons are named again on the next frame, also for a grid added later
  const observers = []
  win.MutationObserver = class { constructor(fn) { this.fn = fn; observers.push(this) } observe() {} }
  win.requestAnimationFrame = (fn) => { fn(); return 1 }
  const wire = {
    type: 'MatrixGrid', selection: 'rowRange', editMode: 'batch', rowFilter: true, addColumnActionId: 'addCol',
    toneRules: [{ when: 'value > 5', tone: 'danger' }],
    columns: [{ id: 'd1', label: '1' }, { id: 'd2', label: '2' }],
    sections: [{ id: 's', title: null, rows: [
      { id: 'a', label: 'Alpha', editable: true, cells: [{ value: '1' }, { value: '2' }] },
      { id: 'b', label: 'Beta', editable: true, cells: [{ value: '3' }, { value: '4' }] },
    ] }],
  }
  const spec = matrixSpecOf(wire, 'g2')
  const box = el('div', { class: 'mateu-matrix-box' })
  const filter = el('oj-input-text', { 'data-mx-filter': 'true' })
  const addBtn = el('oj-button', { 'data-mx-add-column': 'addCol' })
  const grid = el('oj-data-grid', { class: 'mateu-matrix', 'data-matrix-id': 'g2', 'data-cell-action': 'openCell' })
  grid.data = { __mateu: { spec, expanded: { add: () => {}, delete: () => {} }, flat: { setExpanded: () => {} } } }
  box.appendChild(filter); box.appendChild(addBtn); box.appendChild(grid)
  doc.body.appendChild(box)
  installMatrixGrids(doc)
  const later = el('div')
  later.appendChild(el('oj-data-grid', { class: 'mateu-matrix' }))
  observers[0].fn([{ addedNodes: [later, el('oj-data-grid', { class: 'mateu-matrix' }), { nodeType: 3 }] }])
  assert.equal(observers.length, 4, 'the page, the grid on it and the two added later')
  observers[1].fn([])
  const sink = sinkLog()
  setMatrixActionSink(sink)
  const writes = []
  setMatrixStateSink((surfaceId, key, value, dirty) => writes.push([key, value, dirty]))
  const fed = []
  const keySet = { add: () => keySet, delete: () => keySet }
  setMatrixProviderFactory((s) => { fed.push(s); return { __mateu: { spec: s, expanded: keySet, flat: { setExpanded: () => {} } } } })
  try {
    // the filter keeps the rows whose label matches; the grid gets a provider over them
    filter.rawValue = 'alp'
    fire(filter, 'rawValueChanged', { detail: { value: 'alp' } })
    assert.equal(fed.length, 1)
    assert.notEqual(fed[0].data, spec.data)
    // a value typed in an editor repaints the cell by the tone rules
    const cell = el('div', { role: 'gridcell' })
    const input = el('oj-input-number', { 'data-mx-edit': 'true', 'data-mx-row': 'a', 'data-mx-col': 'd1' })
    cell.appendChild(input); grid.appendChild(cell)
    fire(input, 'rawValueChanged', { detail: { value: '9' } })
    input.rawValue = null
    fire(input, 'rawValueChanged', { detail: {} })
    // Escape while an editor is open does nothing; a paste inside the editor is the editor's
    fire(input, 'keydown', { key: 'Escape' })
    const inEditor = fire(input, 'paste', { clipboardData: { getData: () => '1' } })
    assert.equal(inEditor.defaultPrevented, false)
    cell.remove()
    // with nothing to anchor it, a paste is left alone; Escape with no selection changes nothing
    assert.equal(fire(grid, 'paste', { clipboardData: { getData: () => '1' } }).defaultPrevented, false)
    fire(grid, 'keydown', { key: 'Escape' })
    fire(grid, 'keydown', { key: 'Enter' })
    // add column runs its action; a linking cell runs the cell action with its value
    fire(addBtn, 'ojAction')
    assert.deepEqual(sink.calls[0], ['addCol', {}, {}])
    const link = el('a', { 'data-mx-link': 'true', 'data-mx-row': 'b', 'data-mx-col': 'd2', text: '4' })
    grid.appendChild(link)
    fire(link, 'click')
    assert.deepEqual(sink.calls[1], ['openCell', { _rowId: 'b', _columnId: 'd2', _value: '4' }, {}])
    fire(filter, 'rawValueChanged', { detail: { value: '' } })
    // a paste over a painted cell repaints it (its label, its text, its tone) where JET shows it
    const shown = el('div', { role: 'gridcell', class: 'oj-datagrid-cell mateu-matrix-old' })
    const span = el('span', { class: 'mateu-matrix-value', 'data-mx-row': 'b', 'data-mx-col': 'd1' })
    const text = el('span', { class: 'mateu-matrix-text', text: '3' })
    span.appendChild(text); shown.appendChild(span); grid.appendChild(shown)
    grid.currentCell = { keys: { row: 's/b', column: 'c0' } }
    assert.equal(fire(grid, 'paste', { clipboardData: { getData: () => '8' } }).defaultPrevented, true)
    assert.equal(text.textContent, '8')
    assert.equal(shown.classList.contains('mateu-matrix-old'), false)
    assert.deepEqual(writes.at(-1), ['g2_edits', { b: { d1: '8' } }, true])
    // expanding and collapsing a section or a row is remembered
    const item = (key) => ({ detail: { item: { metadata: { rowItem: { metadata: { key } } } } } })
    fire(grid, 'ojCollapseRequest', item('§s'))
    fire(grid, 'ojExpandRequest', item('§s'))
    fire(grid, 'ojExpandRequest', item('s/a'))
    fire(grid, 'ojCollapseRequest', item('s/a'))
    fire(grid, 'ojExpandRequest', { detail: {} })
    // events outside a matrix are ignored
    const other = el('div')
    doc.body.appendChild(other)
    fire(other, 'rawValueChanged', { detail: { value: 'x' } })
    fire(other, 'paste', { clipboardData: { getData: () => '1' } })
    fire(other, 'keydown', { key: 'Escape' })
    fire(other, 'ojAction')
    fire(other, 'click')
    assert.equal(sink.calls.length, 2)
  } finally {
    setMatrixProviderFactory(null)
    setMatrixActionSink(null)
    setMatrixStateSink(null)
  }
})

test('matrix layers: a toggle re-feeds the grid for the layers shown (remembered), edits go to their layer, « / » page the window', () => {
  const { doc, el, fire } = makeDom()
  const wire = {
    type: 'MatrixGrid', editMode: 'batch', selection: 'range', windowActionId: 'moveWindow', windowStart: '2026-05-11',
    layers: [{ id: 'allotment', label: 'Allotment', editable: true }, { id: 'sold', label: 'Sold' }, { id: 'rate', label: 'Rate', editable: true, hidden: true }],
    columns: [{ id: 'd1', label: '1' }],
    sections: [{ id: 's', title: null, rows: [{ id: 'a', label: 'A', editable: true, cells: [{ values: { allotment: '5', sold: '2', rate: '80' } }] }] }],
  }
  const ls = globalThis.localStorage
  ls.setItem('mateu-matrix-layers', '{}')
  const spec = matrixSpecOf(wire, 'lg')
  const box = el('div', { class: 'mateu-matrix-box' })
  const bar = el('div', { 'data-mx-window-start': '2026-05-11' })
  const toggles = ['allotment', 'sold', 'rate'].map((id) => el('button', { 'data-mx-layer': id, 'aria-pressed': id === 'rate' ? 'false' : 'true' }))
  toggles.forEach((t) => bar.appendChild(t))
  const prev = el('button', { 'data-mx-window': 'previous', 'data-mx-window-action': 'moveWindow' })
  const next = el('button', { 'data-mx-window': 'next', 'data-mx-window-action': 'moveWindow' })
  bar.appendChild(prev); bar.appendChild(next)
  const grid = el('oj-data-grid', { class: 'mateu-matrix', 'data-matrix-id': 'lg', 'data-edit-action': '' })
  grid.data = { __mateu: { spec, expanded: { add: () => {}, delete: () => {} }, flat: { setExpanded: () => {} } } }
  box.appendChild(bar); box.appendChild(grid)
  doc.body.appendChild(box)
  installMatrixGrids(doc)
  const sink = sinkLog()
  setMatrixActionSink(sink)
  const writes = []
  setMatrixStateSink((surfaceId, key, value, dirty) => writes.push([key, value, dirty]))
  const fed = []
  const keySet = { add: () => keySet, delete: () => keySet }
  setMatrixProviderFactory((s) => { fed.push(s); return { __mateu: { spec: s, expanded: keySet, flat: { setExpanded: () => {} } } } })
  try {
    // a batch edit of the Sold-free allotment sub-row lands in lg_edits_allotment
    const allotRow = spec.data[0]._rowId
    const input = el('oj-input-text', { 'data-mx-edit': 'true', 'data-mx-numeric': 'false', 'data-mx-row': allotRow, 'data-mx-col': 'd1' })
    grid.appendChild(input)
    input.value = '7'
    fire(grid, 'ojBeforeEditEnd', { detail: {} })
    assert.deepEqual(writes[0], ['lg_edits_allotment', { a: { d1: '7' } }, true])
    input.remove()
    // unticking Allotment: the grid is drawn again for Sold alone, the edit kept in the state
    fire(toggles[0], 'click')
    assert.equal(fed.length, 1)
    assert.deepEqual(fed[0].visibleLayers, ['sold'])
    assert.deepEqual(fed[0].data.map((n) => [n.label, n.c0.v]), [['A', '2']])
    assert.deepEqual(JSON.parse(ls.getItem('mateu-matrix-layers')), { lg: ['sold'] }, 'the choice is remembered per grid')
    assert.equal(toggles[0].getAttribute('aria-pressed'), 'false')
    assert.equal(toggles[1].getAttribute('aria-disabled'), 'true', 'the last one shown cannot be unticked')
    fire(toggles[1], 'click')
    assert.equal(fed.length, 1, 'unticking the last one shown changes nothing')
    // ticking Allotment again shows the edit made before
    fire(toggles[0], 'click')
    assert.equal(fed[1].data[0].c0.v, '7')
    assert.match(fed[1].data[0].c0.cls, /mateu-matrix-changed/)
    // « / »: the window action with the direction and the window start
    fire(next, 'click')
    assert.deepEqual(sink.calls.at(-1), ['moveWindow', { _direction: 'next', _windowStart: '2026-05-11' }, {}])
    fire(prev, 'click')
    assert.deepEqual(sink.calls.at(-1), ['moveWindow', { _direction: 'previous', _windowStart: '2026-05-11' }, {}])
  } finally {
    ls.setItem('mateu-matrix-layers', '{}')
    setMatrixProviderFactory(null)
    setMatrixActionSink(null)
    setMatrixStateSink(null)
  }
})

test('matrix layers: an immediate edit and a linking cell name their real row and the layer', () => {
  const { doc, el, fire } = makeDom()
  const wire = {
    type: 'MatrixGrid', editActionId: 'editCell', cellActionId: 'openCell',
    layers: [{ id: 'allotment', label: 'Allotment', editable: true }, { id: 'rate', label: 'Rate', editable: true }],
    columns: [{ id: 'd1', label: '1' }],
    sections: [{ id: 's', title: null, rows: [{ id: 'a', label: 'A', editable: true, cells: [{ link: true, values: { allotment: '5', rate: '80' } }] }] }],
  }
  const spec = matrixSpecOf(wire, 'li', {}, { visible: ['allotment', 'rate'] })
  const grid = el('oj-data-grid', { class: 'mateu-matrix', 'data-matrix-id': 'li', 'data-edit-action': 'editCell', 'data-cell-action': 'openCell' })
  grid.data = { __mateu: { spec, expanded: { add: () => {}, delete: () => {} }, flat: { setExpanded: () => {} } } }
  doc.body.appendChild(grid)
  installMatrixGrids(doc)
  const sink = sinkLog()
  setMatrixActionSink(sink)
  try {
    const rateRow = spec.data[1]._rowId
    const input = el('oj-input-text', { 'data-mx-edit': 'true', 'data-mx-numeric': 'false', 'data-mx-row': rateRow, 'data-mx-col': 'd1' })
    grid.appendChild(input)
    input.value = '95'
    fire(grid, 'ojBeforeEditEnd', { detail: {} })
    assert.deepEqual(sink.calls[0], ['editCell', { _rowId: 'a', _columnId: 'd1', _value: '95', _layer: 'rate' }, {}])
    input.remove()
    const link = el('a', { 'data-mx-link': 'true', 'data-mx-row': rateRow, 'data-mx-col': 'd1', text: '80' })
    grid.appendChild(link)
    fire(link, 'click')
    assert.deepEqual(sink.calls[1], ['openCell', { _rowId: 'a', _columnId: 'd1', _value: '80', _layer: 'rate' }, {}])
  } finally {
    setMatrixActionSink(null)
  }
})

test('matrix wave 2: JET\'s disclosure icon of a parent row is a button named after the row, with aria-expanded', () => {
  const { el } = makeDom()
  const grid = el('oj-data-grid', { class: 'mateu-matrix' })
  const header = el('div', { class: 'oj-datagrid-header-cell' })
  const icon = el('div', { class: 'oj-datagrid-icon-container oj-datagrid-disclosure-icon', title: 'Collapse' })
  const state = el('div', { class: 'oj-component-icon oj-datagrid-expanded-icon' })
  icon.appendChild(state)
  header.appendChild(icon)
  header.appendChild(el('div', { class: 'oj-datagrid-header-cell-content', text: 'Single room' }))
  grid.appendChild(header)
  syncMatrixDisclosures(grid)
  assert.equal(icon.getAttribute('role'), 'button')
  assert.equal(icon.getAttribute('aria-label'), 'Single room')
  assert.equal(icon.getAttribute('aria-expanded'), 'true')
  state.setAttribute('class', 'oj-component-icon oj-datagrid-collapsed-icon')
  syncMatrixDisclosures(grid)
  assert.equal(icon.getAttribute('aria-expanded'), 'false')
})

test('matrix: a grid that measured itself while detached (NaN rows) is not answered but refreshed once laid out — it hung the page', () => {
  // oj-data-grid re-rendered as the page projects twice measures 0 rows of 0 px and asks for NaN
  // rows, then for more forever: that fetch must not be answered
  assert.equal(matrixFetchMeasured({ rowOffset: 0, rowCount: NaN, columnCount: NaN }), false)
  assert.equal(matrixFetchMeasured({ rowOffset: 0, rowCount: 7, columnCount: 17 }), true)
  assert.equal(matrixFetchMeasured({ rowOffset: 9, rowCount: 0, columnCount: 5 }), true)
  const { doc, win, el } = makeDom()
  const frames = []
  win.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length }
  const provider = { __mateu: {} }
  const grid = el('oj-data-grid', { class: 'mateu-matrix' })
  grid.data = provider
  let refreshed = 0
  grid.refresh = () => { refreshed++ }
  // detached: nobody holds the provider on the page → its fetches stop; nothing to refresh yet
  assert.equal(matrixProviderInUse(provider, doc), false)
  matrixRefreshWhenLaidOut(provider, win)
  frames.shift()()
  assert.equal(refreshed, 0)
  // on the page with a size: refreshed once (JET measures again)
  doc.body.appendChild(grid)
  Object.defineProperty(grid, 'offsetWidth', { value: 800 })
  Object.defineProperty(grid, 'offsetHeight', { value: 400 })
  assert.equal(matrixProviderInUse(provider, doc), true)
  frames.shift()()
  assert.equal(refreshed, 1)
  assert.equal(frames.length, 0)
})

// ── tape chart ───────────────────────────────────────────────────────────────────────────────
test('planning: arrastrar por tiempo VACÍO de una fila lanza el rango (recurso + días); una tarea o el botón derecho no', () => {
  const { doc, win, el, fire } = makeDom()
  globalThis.window = win
  const gantt = el('oj-gantt', { class: 'mateu-planning', 'data-range-action': 'newBooking',
    'data-row-labels': 'R101\u001fR102', 'data-row-ids': 'r1\u001fr2', 'data-start': '2026-10-01', 'data-end': '2026-10-08' })
  for (let i = 0; i < 7; i++) gantt.appendChild(el('text', { text: '10/0' + (i + 1), box: { left: 100 + i * 40, top: 0, width: 20, height: 14 } }))
  gantt.appendChild(el('text', { text: 'R101', box: { left: 0, top: 50, width: 40, height: 20 } }))
  gantt.appendChild(el('text', { text: 'R102', box: { left: 0, top: 80, width: 40, height: 20 } }))
  const rowBg = el('rect', { class: 'oj-gantt-row', box: { left: 100, top: 80, width: 280, height: 20 } })
  const task = el('rect', { class: 'oj-gantt-task', box: { left: 100, top: 50, width: 80, height: 20 } })
  gantt.appendChild(rowBg); gantt.appendChild(task)
  doc.body.appendChild(gantt)
  installPlanningRange(doc)
  const sink = sinkLog()
  setPlanningRangeSink(sink)
  fire(rowBg, 'pointerdown', { button: 0, clientX: 150, clientY: 88 })
  fire(doc.body, 'pointermove', { clientX: 232 })
  const band = doc.getElementById('mateuPlanningRangeBand')
  assert.equal(band.style.display, 'block', 'mientras se arrastra, la banda')
  assert.equal(band.style.width, '120px', 'tres días de 40px')
  fire(doc.body, 'pointerup')
  assert.equal(band.style.display, 'none')
  assert.deepEqual(sink.calls, [['newBooking', { _resourceId: 'r2', _start: '2026-10-02', _end: '2026-10-04' }, {}]])
  // backwards: the range is sorted
  fire(rowBg, 'pointerdown', { button: 0, clientX: 230, clientY: 88 })
  fire(doc.body, 'pointermove', { clientX: 110 })
  fire(doc.body, 'pointerup')
  assert.deepEqual(sink.calls[1][1], { _resourceId: 'r2', _start: '2026-10-01', _end: '2026-10-04' })
  fire(task, 'pointerdown', { button: 0, clientX: 150, clientY: 60 })
  fire(doc.body, 'pointerup')
  fire(rowBg, 'pointerdown', { button: 2, clientX: 150, clientY: 88 })
  fire(doc.body, 'pointerup')
  assert.equal(sink.calls.length, 2, 'una tarea se mueve como siempre; el botón derecho no selecciona')
  delete globalThis.window
})

// ── ventanas flotantes ───────────────────────────────────────────────────────────────────────
test('hover: pasar (o enfocar) abre la ventana con las líneas; salir la cierra; Escape también; el clic alterna', async () => {
  const { doc, el, fire } = makeDom()
  const cell = el('span', { 'data-mateu-hover': 'Rate: 120\n\nTaxes: 10' }, el('b', { text: '130' }))
  const pop = el('oj-button', { 'data-mateu-pop-click': 'x', 'data-mateu-pop-html': '<p>Hi<script>alert(1)</script></p>' })
  doc.body.appendChild(cell); doc.body.appendChild(pop)
  installHover(doc)
  const popup = doc.getElementById('mateuHoverPopup')
  assert.ok(popup, 'se crea ya, para que JET la actualice antes del primer hover')
  assert.equal(popup.querySelector('.mateu-hover-content').getAttribute('role'), 'tooltip')
  const opened = []
  let isOpen = false
  Object.assign(popup, { open: (sel) => { opened.push(sel); isOpen = true }, close: () => { isOpen = false }, isOpen: () => isOpen })
  fire(cell.querySelector('b'), 'mouseover')
  await sleep(330)
  assert.deepEqual(popup.querySelectorAll('.mateu-hover-content div').map((d) => d.textContent), ['Rate: 120', 'Taxes: 10'])
  assert.equal(opened[0], '#' + cell.id)
  assert.equal(cell.getAttribute('aria-describedby'), 'mateuHoverPopup')
  fire(cell, 'mouseout', { relatedTarget: doc.body })
  await sleep(230)
  assert.equal(isOpen, false)
  assert.equal(cell.hasAttribute('aria-describedby'), false)
  fire(cell, 'focusin')
  await sleep(330)
  assert.equal(isOpen, true, 'con el teclado también')
  fire(doc.body, 'keydown', { key: 'Escape' })
  assert.equal(isOpen, false)
  fire(pop, 'click')
  assert.equal(isOpen, true)
  assert.equal(popup.querySelector('.mateu-hover-content').innerHTML, '<p>Hi</p>', 'el HTML de un Popover, saneado')
  fire(pop, 'click')
  assert.equal(isOpen, false, 'el segundo clic cierra')
  const enter = fire(pop, 'keydown', { key: 'Enter' })
  assert.ok(enter.defaultPrevented && isOpen, 'Enter sobre el disparador es un clic')
})

// ── mapa ─────────────────────────────────────────────────────────────────────────────────────
function fakeLeaflet() {
  const log = []
  const layers = []
  const layer = (kind, args) => {
    const handlers = {}
    const node = { setAttribute: (k, v) => log.push(['attr', k, v]), style: {}, keys: {}, addEventListener(ev, fn) { this.keys[ev] = fn } }
    // like Leaflet: the element exists only once the layer is added to a map WITH a view (the map
    // adds layers whenReady) — getElement() is null until the `add` event the test fires
    let added = false
    const l = { kind, args, handlers, addTo: () => l, bindTooltip: (t) => { log.push(['tooltip', t]); return l },
      on: (ev, fn) => { handlers[ev] = fn; return l }, getElement: () => (added ? node : null), node,
      add: () => { added = true; if (handlers.add) handlers.add() } }
    log.push([kind, ...args])
    layers.push(l)
    return l
  }
  const map = { remove: () => log.push(['remove']), fitBounds: (b) => log.push(['fit', b]), setView: (c, z) => log.push(['view', c, z]), invalidateSize: () => {} }
  const L = { map: () => map, tileLayer: (...a) => layer('tiles', a), circleMarker: (...a) => layer('marker', a) }
  L.markers = () => log.filter((x) => x[0] === 'marker')
  return { L, log, layers }
}
class FakeObserver { constructor(fn) { this.fn = fn; FakeObserver.last = this } observe() {} }

test('map: un marcador pintado lanza markerActionId con _markerId; varios se encuadran; el atributo nuevo repinta', async () => {
  const { doc, el } = makeDom()
  const { L, log, layers } = fakeLeaflet()
  globalThis.window = { L }
  globalThis.MutationObserver = FakeObserver
  const spec = { markers: [
    { id: 'h1', latitude: 40.4, longitude: -3.7, label: 'Madrid', description: '120 rooms' },
    { id: 'h2', latitude: 41.4, longitude: 2.2, label: 'Barcelona', color: '#00f' }], markerActionId: 'openHotel' }
  const box = el('div', { 'data-map-spec': JSON.stringify(spec) })
  doc.body.appendChild(box)
  installMaps(doc)
  const sink = sinkLog()
  setMapActionSink(sink)
  await sleep(5)
  const markers = log.filter((x) => x[0] === 'marker')
  assert.equal(markers.length, 2)
  assert.equal(markers[1][2].fillColor, '#00f')
  assert.ok(!log.some((x) => x[0] === 'attr'), 'nothing to decorate before the layers are added (no element yet)')
  for (const l of layers) if (l.kind === 'marker') l.add()
  // a marker that runs something is a keyboard-reachable button (Leaflet draws a bare SVG path)
  assert.ok(log.some((x) => x[0] === 'attr' && x[1] === 'role' && x[2] === 'button'), 'role=button on the marker')
  assert.ok(log.some((x) => x[0] === 'attr' && x[1] === 'tabindex' && x[2] === '0'), 'a tab stop on the marker')
  // …and Enter on it runs the action like a click (the shared spec: «a keyboard-reachable button»)
  const pin = layers.find((l) => l.kind === 'marker')
  const enter = new FakeEvent('keydown', { key: 'Enter' })
  pin.node.keys.keydown(enter)
  assert.deepEqual(sink.calls[0], ['openHotel', { _markerId: 'h1' }, {}])
  assert.ok(enter.defaultPrevented)
  assert.deepEqual(log.find((x) => x[0] === 'fit')[1], [[40.4, -3.7], [41.4, 2.2]])
  assert.ok(log.some((x) => x[0] === 'attr' && x[1] === 'aria-label' && x[2] === 'Madrid · 120 rooms'), 'el marcador tiene nombre accesible')
  assert.ok(log.some((x) => x[0] === 'tiles' && /openstreetmap/.test(x[1])))
  // re-draw with ONE marker: centred at zoom 15
  box.setAttribute('data-map-spec', JSON.stringify({ markers: [spec.markers[0]], markerActionId: 'openHotel' }))
  FakeObserver.last.fn([{ type: 'attributes', target: box }])
  await sleep(5)
  assert.deepEqual(log.filter((x) => x[0] === 'view').pop(), ['view', [40.4, -3.7], 15])
  assert.ok(log.some((x) => x[0] === 'remove'), 'el mapa anterior se desmonta')
  delete globalThis.window
  delete globalThis.MutationObserver
})

test('map: el clic en un marcador sale por el sumidero; si Leaflet no carga, se dice', async () => {
  const { doc, el } = makeDom()
  const handlers = []
  const L = {
    map: () => ({ setView() {}, fitBounds() {}, invalidateSize() {}, remove() {} }),
    tileLayer: () => ({ addTo() {} }),
    circleMarker: () => { const h = {}; handlers.push(h); const l = { addTo: () => l, bindTooltip: () => l, getElement: () => ({ setAttribute() {}, style: {} }), on: (ev, fn) => { h[ev] = fn; return l } }; return l },
  }
  globalThis.window = { L }
  globalThis.MutationObserver = FakeObserver
  doc.body.appendChild(el('div', { 'data-map-spec': JSON.stringify({ markers: [{ id: 'h9', latitude: 1, longitude: 2 }], markerActionId: 'openHotel' }) }))
  installMaps(doc)
  const sink = sinkLog()
  setMapActionSink(sink)
  await sleep(5)
  handlers[0].click()
  assert.deepEqual(sink.calls, [['openHotel', { _markerId: 'h9' }, {}]])
  // without Leaflet (CDN down): it is requested via <script> with its CSS and, if that fails, the map says so
  const offline = makeDom()
  globalThis.window = {}
  const failing = offline.el('div', { 'data-map-spec': '{"markers":[]}' })
  offline.doc.body.appendChild(failing)
  installMaps(offline.doc)
  assert.ok(offline.doc.querySelector('link[data-mateu-leaflet]'), 'la hoja de estilos del CDN')
  const script = offline.doc.head.querySelectorAll('script')[0]
  assert.match(script.src, /cdnjs\.cloudflare\.com\/ajax\/libs\/leaflet/)
  script.onerror(new Error('offline'))
  await sleep(5)
  assert.equal(failing.textContent, chromeText('mapUnavailable'))
  delete globalThis.window
  delete globalThis.MutationObserver
})

// ── accesibilidad ────────────────────────────────────────────────────────────────────────────
const withDocument = (doc, fn) => async () => {
  const before = globalThis.document
  globalThis.document = doc
  try { await fn() } finally { if (before === undefined) delete globalThis.document; else globalThis.document = before }
}

{
  const { doc, el } = makeDom()
  test('a11y: dos regiones vivas desde el arranque; anunciar lo mismo dos veces se vuelve a decir', withDocument(doc, async () => {
    installAnnouncer()
    const polite = doc.querySelector('[data-mateu-live-region="polite"]')
    const assertive = doc.querySelector('[data-mateu-live-region="assertive"]')
    assert.equal(polite.getAttribute('role'), 'status')
    assert.equal(assertive.getAttribute('role'), 'alert')
    assert.match(polite.style.cssText, /clip/, 'oculta por clip, no por display:none')
    assert.doesNotMatch(polite.style.cssText, /display:\s*none/)
    announce('Saved')
    assert.equal(polite.textContent, 'Saved')
    announce('Saved')
    assert.equal(polite.textContent, '', 'se limpia…')
    await sleep(80)
    assert.equal(polite.textContent, 'Saved', '…y se repone, para que se anuncie otra vez')
    announce('Could not save', { politeness: 'assertive' })
    assert.equal(assertive.textContent, 'Could not save')
    announce('   ')
    assert.equal(polite.textContent, 'Saved', 'un mensaje vacío no pisa nada')
    void el
  }))
  // the same document: the live regions are created once per page and stay in it (a11y.mjs)
  test('a11y: a repeat that is still pending never overwrites a newer message', withDocument(doc, async () => {
    const polite = doc.querySelector('[data-mateu-live-region="polite"]')
    announce('Ready')
    announce('Ready') // the repeat: cleared now, put back a moment later…
    assert.equal(polite.textContent, '')
    announce('Order 42 opened') // …but something newer is said in between
    assert.equal(polite.textContent, 'Order 42 opened')
    await sleep(120)
    assert.equal(polite.textContent, 'Order 42 opened', 'the stale repeat does not come back over it')
    announce('Order 42 opened')
    announce('Order 42 opened')
    await sleep(120)
    assert.equal(polite.textContent, 'Order 42 opened', 'a repeat still lands when nothing newer was said')
  }))
}

{
  const { doc, el, fire } = makeDom()
  test('a11y: el enlace de salto es el PRIMER elemento y lleva el foco al primer encabezado CON texto', withDocument(doc, () => {
    doc.body.appendChild(el('nav', {}, el('a', { href: '/x', text: 'Menu' })))
    const content = el('div', { id: 'vbRouterContent' }, el('h1', {}), el('h2', { text: 'Bookings' }))
    doc.body.appendChild(content)
    mountSkipLink('Skip to content')
    mountSkipLink('again')
    const links = doc.querySelectorAll('.mateu-skip-link')
    assert.equal(links.length, 1, 'una vez')
    assert.equal(doc.body.firstChild, links[0])
    assert.equal(links[0].tagName, 'button')
    fire(links[0], 'click')
    assert.equal(doc.activeElement.textContent, 'Bookings', 'el h1 vacío (sin título aún) se salta')
    assert.equal(doc.activeElement.getAttribute('tabindex'), '-1', 'enfocable por programa sin parada de tabulación')
  }))
}

{
  const { doc, el } = makeDom()
  test('a11y: si el encabezado no puede recibir foco, el contenedor; la 1ª carga no mueve el foco; el chat lo conserva', withDocument(doc, () => {
    const h = el('h2', { text: 'Hidden title', box: null })
    const content = el('div', { id: 'vbRouterContent' }, h)
    doc.body.appendChild(content)
    assert.equal(focusContent(), true)
    assert.equal(doc.activeElement, content)
    doc.activeElement = doc.body
    resetNavigationState()
    announceNavigation('Home')
    assert.equal(doc.activeElement, doc.body, 'primera carga: el foco queda arriba, el enlace de salto alcanzable')
    announceNavigation('Bookings')
    assert.equal(doc.activeElement, content, 'una navegación de verdad lleva el foco al contenido')
    const chat = el('div', { id: 'mateuChatPanel' }, el('textarea'))
    doc.body.appendChild(chat)
    doc.activeElement = chat.querySelector('textarea')
    assert.equal(focusIsInChat(doc.activeElement), true)
    announceNavigation('Opened by the assistant')
    assert.equal(doc.activeElement, chat.querySelector('textarea'), 'quien habla con el asistente sigue en el chat')
    content.remove()
    assert.equal(focusContent(), false, 'sin contenido, nada')
  }))
}

{
  const { doc, el, fire } = makeDom()
  test('a11y: el control pulsado queda ocupado mientras su petición vuela, sólo si sale justo detrás del clic', withDocument(doc, () => {
    const save = el('oj-button', {}, el('span', { text: 'Save' }))
    doc.body.appendChild(save)
    trackPressedControls()
    fire(save.querySelector('span'), 'click')
    markPressedControlBusy()
    assert.equal(save.getAttribute('aria-busy'), 'true')
    assert.ok(save.hasAttribute('data-mateu-pending'))
    clearPressedControlBusy()
    assert.equal(save.hasAttribute('aria-busy'), false)
    // outside the grace window (an OnLoad, an autosave): not marked
    const realNow = Date.now
    fire(save.querySelector('span'), 'click')
    Date.now = () => realNow() + 1000
    try { markPressedControlBusy() } finally { Date.now = realNow }
    assert.equal(save.hasAttribute('aria-busy'), false)
    // a click on something that is not a button marks nothing
    fire(doc.body, 'click')
    markPressedControlBusy()
    assert.equal(doc.querySelectorAll('[aria-busy]').length, 0)
  }))
}

{
  const { doc, el } = makeDom()
  test('a11y: los obligatorios vacíos se marcan (JET por su validador, el resto por clase) y el foco va al primero', withDocument(doc, async () => {
    const jet = el('oj-input-text', { 'data-field-id': 'name' }, el('input'))
    jet.validate = async () => 'invalid'
    const lazy = el('oj-input-text', { 'data-field-id': 'email' })
    lazy.validate = async () => 'valid' // its value has not reached the widget yet
    lazy.messagesCustom = []
    const chips = el('div', { 'data-field-id': 'tags' })
    const inDialog = el('oj-dialog', {}, el('oj-input-text', { 'data-field-id': 'name' }))
    ;[jet, lazy, chips, inDialog].forEach((x) => doc.body.appendChild(x))
    assert.equal(await showFieldErrors(['name', 'email', 'tags'], 'Required'), 3, 'el del diálogo no cuenta')
    assert.equal(doc.activeElement, jet.querySelector('input'))
    // Redwood draws the DETAIL under the field: a summary alone showed only the error icon
    assert.deepEqual(lazy.messagesCustom, [{ severity: 'error', summary: 'Required', detail: 'Required' }])
    assert.equal(chips.getAttribute('data-error'), 'Required')
    assert.ok(chips.classList.contains('mateu-field-error'))
    clearFieldError(lazy)
    assert.deepEqual(lazy.messagesCustom, [])
    clearFieldErrorMarks('tags')
    assert.ok(!chips.classList.contains('mateu-field-error') && !chips.hasAttribute('data-error'))
    assert.equal(await showFieldErrors([], 'x'), 0)
  }))
}

{
  const { doc, el } = makeDom()
  test('a11y: the open drawer\'s fields are marked — a failed bound with its own message, not the page\'s twin', withDocument(doc, async () => {
    const onPage = el('oj-input-number', { 'data-field-id': 'beds' }, el('input'))
    onPage.validate = async () => 'valid'
    onPage.messagesCustom = []
    const inDrawer = el('oj-input-number', { 'data-field-id': 'beds' }, el('input'))
    inDrawer.validate = async () => 'valid' // 12 is a number: its own validator has nothing to say
    inDrawer.messagesCustom = []
    const name = el('oj-input-text', { 'data-field-id': 'name' }, el('input'))
    name.validate = async () => 'invalid'
    const drawer = el('oj-drawer-popup', {}, el('div', {}, name, inDrawer))
    ;[onPage, drawer].forEach((x) => doc.body.appendChild(x))
    assert.equal(await showFieldErrors(['name', 'beds'], null,
      { inOverlay: true, messages: { beds: 'Must be at most 9' } }), 2)
    assert.deepEqual(inDrawer.messagesCustom, [{ severity: 'error', summary: 'Must be at most 9', detail: 'Must be at most 9' }])
    assert.deepEqual(onPage.messagesCustom, [], 'the page\'s field is not the drawer\'s')
    assert.equal(doc.activeElement, name.querySelector('input'))
  }))
}

{
  const { doc, el, fire } = makeDom()
  test('a11y: el guided process no avanza por su cuenta (lo decide el servidor); el reintento se ofrece una vez', withDocument(doc, () => {
    const wizard = el('oj-sp-guided-process', { id: 'mateuWizardEl' })
    const other = el('oj-sp-guided-process', { id: 'someoneElse' })
    doc.body.appendChild(wizard); doc.body.appendChild(other)
    guardGuidedProcess()
    assert.ok(fire(wizard, 'spBeforeNext', { bubbles: false }).defaultPrevented)
    assert.ok(fire(wizard, 'spBeforeStepNavigate', { bubbles: false }).defaultPrevented)
    assert.equal(fire(other, 'spBeforeNext', { bubbles: false }).defaultPrevented, false)
    setLastRetry({ kind: 'navigate', route: 'bookings' })
    assert.equal(hasLastRetry(), true)
    assert.deepEqual(takeLastRetry(), { kind: 'navigate', route: 'bookings' })
    assert.equal(takeLastRetry(), null)
    setLastRetry({ nope: 1 })
    assert.equal(hasLastRetry(), false, 'un descriptor sin kind no se guarda')
  }))
}

// ── client rules on the painted fields ───────────────────────────────────────────────────────
{
  const { doc, el, fire } = makeDom()
  test('rules: ocultar/deshabilitar/copiar un valor según otro campo, por superficie, sin ida y vuelta', withDocument(doc, () => {
    const kind = el('oj-select-single', { 'data-field-id': 'kind' })
    const vat = el('oj-input-text', { 'data-field-id': 'vat' })
    const vatItem = el('oj-label-value', {}, vat)
    const notes = el('oj-input-text', { 'data-field-id': 'notes' })
    const copy = el('oj-input-text', { 'data-field-id': 'copy' })
    const quoted = el('oj-input-text', { 'data-field-id': 'a"b' })
    const list = el('div', { 'data-list-field': 'notes' })
    doc.body.appendChild(list)
    const drawerVat = el('oj-input-text', { 'data-field-id': 'vat' })
    doc.body.appendChild(el('oj-form-layout', {}, kind, vatItem, notes, copy, quoted))
    doc.body.appendChild(el('div', { id: 'mateuDrawerPanel' }, drawerVat))
    const changes = []
    copy.addEventListener('valueChanged', (e) => changes.push(e.detail))
    const sink = sinkLog()
    setRuleActionSink(sink)
    const ctx = { id: 'host', state: { kind: 'person', name: 'Ann' }, data: {}, tree: { rules: [
      { filter: "state.kind != 'company'", action: 'SetDataValue', fieldName: 'vat', fieldAttribute: 'hidden', value: true },
      { filter: "state.kind == 'company'", action: 'SetDataValue', fieldName: 'vat', fieldAttribute: 'hidden', value: false },
      { filter: 'state.name.length > 5', action: 'SetDataValue', fieldName: 'notes,a"b', fieldAttribute: 'disabled', value: true },
      { filter: '', action: 'SetStateValue', fieldName: 'copy', expression: '${state.name.toUpperCase()}' },
      { filter: "state.kind == 'company'", action: 'RunAction', actionId: 'loadCompany', result: 'Stop' },
      { filter: 'true', action: 'SetDataValue', fieldName: 'notes', fieldAttribute: 'required', value: true },
    ] } }
    setRulesContext(ctx, {})
    applyRulesNow(doc)
    assert.equal(vatItem.style.display, 'none', 'se oculta su oj-label-value, no la sección entera')
    assert.equal(drawerVat.style.display, undefined, 'el del drawer es de OTRA superficie')
    assert.equal(copy.value, 'ANN')
    assert.deepEqual(changes, [{ value: 'ANN', updatedFrom: 'internal' }], 'como si lo hubiese tecleado: entra en el borrador')
    assert.equal(notes.required, true)
    assert.equal(notes.disabled, undefined)
    installRules(doc)
    kind.value = 'company'
    fire(kind, 'valueChanged', { bubbles: false, detail: { value: 'company', updatedFrom: 'internal' } })
    assert.equal(vatItem.style.display, '')
    assert.deepEqual(sink.calls, [['loadCompany', {}, { surface: 'host' }]])
    assert.equal(notes.required, true, 'antes del Stop')
    fire(doc.querySelector('[data-field-id="kind"]'), 'valueChanged', { bubbles: false, detail: { value: 'x', updatedFrom: 'external' } })
    assert.equal(rulesDebug()[0].state.kind, 'company', 'un cambio EXTERNO (el propio render) no es del usuario')
    fire(kind, 'valueChanged', { bubbles: false, detail: { value: 'person', updatedFrom: 'internal' } })
    fire(el('oj-input-text', { 'data-field-id': 'name' }), 'valueChanged', { detail: { value: 'Annabel', updatedFrom: 'internal' } })
    void fire
    // long names → notes and the id with quotes, disabled (escaped attribute selector)
    setRulesContexts({ contexts: { __root__: { ...ctx, state: { kind: 'person', name: 'Annabel' } } }, stack: [] }, {})
    applyRulesNow(doc)
    assert.equal(notes.disabled, true)
    assert.equal(list.getAttribute('inert'), '', 'a disabled list is read, not changed')
    assert.equal(quoted.disabled, true, 'un id con comillas no rompe el selector')
    setRulesContext(null)
    assert.equal(applyRulesNow(doc), 0, 'sin reglas no se toca nada')
  }))
}

// ── calendario ───────────────────────────────────────────────────────────────────────────────
test('calendar: cambiar de vista es del DOM; un evento clicable o un día (clic o Enter) lanzan su acción', () => {
  const { doc, el, fire } = makeDom()
  const chip = el('div', { 'data-cal-event': 'e1', 'data-cal-title': 'Standup', 'data-cal-date': '2026-10-05', 'data-cal-clickable': 'true', 'data-cal-action': 'openCalendarEvent' })
  const dead = el('div', { 'data-cal-event': 'e2', 'data-cal-clickable': 'false' })
  const day = el('div', { 'data-cal-date': '2026-10-06' }, el('span', { text: '6' }))
  const switcher = el('oj-buttonset-one', { 'data-cal-switch': true })
  const cal = el('div', { class: 'mateu-cal', 'data-day-action': 'openCalendarDay', 'data-cal-shown': 'month' }, switcher, chip, dead, day)
  doc.body.appendChild(cal)
  installCalendars(doc)
  const sink = sinkLog()
  setCalendarActionSink(sink)
  fire(switcher, 'valueChanged', { bubbles: false, detail: { value: 'week' } })
  assert.equal(cal.getAttribute('data-cal-shown'), 'week')
  const chipClick = fire(chip, 'click')
  assert.deepEqual(sink.calls[0], ['openCalendarEvent', { _clickedEvent: { id: 'e1', title: 'Standup', date: '2026-10-05' } }, {}])
  // the chip is an <a href="#">: without this the browser went to /# and VB rebooted the app
  assert.ok(chipClick.defaultPrevented, 'the anchor does not navigate')
  fire(dead, 'click')
  assert.equal(sink.calls.length, 1, 'un evento no clicable no hace nada')
  const ev = fire(day.querySelector('span'), 'keydown', { key: 'Enter' })
  assert.deepEqual(sink.calls[1], ['openCalendarDay', { _date: '2026-10-06' }, {}])
  assert.ok(ev.defaultPrevented)
})

test('calendar 3.4: with a viewActionId a drill-down (year day, month name, "+N more") asks the server with _view/_date — never dayActionId', () => {
  const { doc, el, fire } = makeDom()
  const yearDay = el('div', { class: 'mateu-cal-ymd', 'data-cal-drill': 'day', 'data-cal-drill-date': '2026-03-20', text: '20' })
  const monthName = el('div', { 'data-cal-drill': 'month', 'data-cal-drill-date': '2026-04-01', text: 'April' })
  const more = el('span', { 'data-cal-drill': 'day', 'data-cal-drill-date': '2026-03-21', text: '+2 more' })
  const deadMore = el('span', { 'data-cal-drill': '', 'data-cal-drill-date': '2026-03-22', text: '+1 more' })
  const cell = el('div', { 'data-cal-date': '2026-03-21' }, more)
  const otherCell = el('div', { 'data-cal-date': '2026-03-22' }, deadMore)
  const cal = el('div', { class: 'mateu-cal', 'data-day-action': 'openCalendarDay', 'data-cal-view-action': 'switchCalendarView', 'data-cal-shown': 'year' },
    yearDay, monthName, cell, otherCell)
  doc.body.appendChild(cal)
  installCalendars(doc)
  const sink = sinkLog()
  setCalendarActionSink(sink)
  try {
    assert.ok(fire(yearDay, 'click').defaultPrevented)
    fire(monthName, 'keydown', { key: 'Enter' })
    fire(more, 'click')
    assert.deepEqual(sink.calls, [
      ['switchCalendarView', { _view: 'day', _date: '2026-03-20' }, {}],
      ['switchCalendarView', { _view: 'month', _date: '2026-04-01' }, {}],
      ['switchCalendarView', { _view: 'day', _date: '2026-03-21' }, {}],
    ], 'the "+N more" wins over the cell it sits in')
    assert.equal(cal.getAttribute('data-cal-shown'), 'year', 'the server re-renders: no local switch')
    fire(deadMore, 'click')
    assert.deepEqual(sink.calls[3], ['openCalendarDay', { _date: '2026-03-22' }, {}], 'no drill: the click reaches the cell')
  } finally {
    setCalendarActionSink(null)
  }
})

test('calendar 3.4: without a viewActionId a drill-down switches locally AND re-anchors the views at that date', () => {
  const { doc, el, fire } = makeDom()
  const wire = {
    month: '2026-03-18', view: 'year', views: ['month', 'day', 'year', 'rolling'], dayActionId: 'openCalendarDay',
    events: [{ id: 'o1', title: 'Order 1', date: '2026-07-09', startTime: '10:00' }],
  }
  const atom = calendarAtomOf(wire, 'cal', '2026-03-18', null, 'en-US')
  const switcher = el('oj-buttonset-one', { 'data-cal-switch': true })
  const head = el('div', { class: 'mateu-cal-head' }, el('span', { class: 'mateu-cal-title', 'data-for': 'year', text: atom.titles.year }), switcher)
  const july9 = atom.yearMonths[6].cells.find((c) => c.date === '2026-07-09')
  assert.equal(july9.drill, 'day')
  const yearDay = el('div', { 'data-cal-drill': july9.drill, 'data-cal-drill-date': july9.date, text: july9.num })
  const yearView = el('div', { class: 'mateu-cal-view', 'data-for': 'year' }, yearDay)
  const cal = el('div', { class: 'mateu-cal', 'data-cal-shown': 'year', 'data-day-action': 'openCalendarDay', 'data-cal-model': atom.localModel }, head, yearView)
  doc.body.appendChild(cal)
  installCalendars(doc)
  setCalendarActionSink(null) // a local drill needs no sink
  assert.ok(fire(yearDay, 'click').defaultPrevented)
  assert.equal(cal.getAttribute('data-cal-shown'), 'day')
  assert.equal(switcher.value, 'day', 'the switcher follows')
  assert.ok(cal.classList.contains('mateu-cal-local-on'), 'the bound views step aside')
  const local = cal.querySelector('.mateu-cal-local')
  const day = local.querySelector('.mateu-cal-view[data-for="day"]')
  assert.equal(day.querySelector('[data-cal-date]').getAttribute('data-cal-date'), '2026-07-09', 'the day view is at the new anchor')
  assert.equal(day.querySelector('.mateu-cal-chip').textContent, '10:00 Order 1')
  assert.equal(head.querySelector('.mateu-cal-local-title[data-for="day"]').textContent, 'Thursday, July 9, 2026')
  assert.equal(head.querySelector('.mateu-cal-local-title[data-for="rolling"]').textContent, 'Jul 9 – Aug 7, 2026', 'every view moved with the anchor')
  assert.equal(local.querySelectorAll('.mateu-cal-view[data-for="rolling"] .mateu-cal-cell').length, 30)
  // from the re-anchored year view, a month name drills to that month (painted again, once)
  const sept = local.querySelectorAll('.mateu-cal-ymonth-name')[8]
  assert.equal(sept.getAttribute('data-cal-drill-date'), '2026-09-01')
  fire(sept, 'click')
  assert.equal(cal.getAttribute('data-cal-shown'), 'month')
  assert.equal(cal.querySelectorAll('.mateu-cal-local').length, 1, 'the previous local paint is replaced')
  assert.equal(head.querySelectorAll('.mateu-cal-local-title[data-for="month"]').length, 1)
  assert.equal(head.querySelector('.mateu-cal-local-title[data-for="month"]').textContent, 'September 2026')
  // the month grid painted for September
  assert.ok(cal.querySelector('.mateu-cal-local .mateu-cal-view[data-for="month"] [data-cal-date="2026-09-30"]'))
})

test('calendar 3.4: a local day drill without a day view falls back to month; garbled or missing model → nothing', () => {
  const { doc, el, fire } = makeDom()
  const atom = calendarAtomOf({ month: '2026-03-18', view: 'year', views: ['month', 'year'], events: [] }, 'cal', '2026-03-18', null, 'en-US')
  const yearDay = el('div', { 'data-cal-drill': 'day', 'data-cal-drill-date': '2026-05-05' })
  const cal = el('div', { class: 'mateu-cal', 'data-cal-shown': 'year', 'data-cal-model': atom.localModel }, yearDay)
  const broken = el('div', { 'data-cal-drill': 'day', 'data-cal-drill-date': '2026-05-05' })
  const cal2 = el('div', { class: 'mateu-cal', 'data-cal-shown': 'year', 'data-cal-model': '{oops' }, broken)
  doc.body.appendChild(cal)
  doc.body.appendChild(cal2)
  installCalendars(doc)
  fire(yearDay, 'click')
  assert.equal(cal.getAttribute('data-cal-shown'), 'month')
  assert.ok(cal.querySelector('.mateu-cal-local [data-for="month"] [data-cal-date="2026-05-05"]'), 'May at the new anchor')
  assert.equal(fire(broken, 'click').defaultPrevented, false)
  assert.equal(cal2.getAttribute('data-cal-shown'), 'year')
})

test('calendar: a nav button runs its action (garbled params read as none); nothing runs without a sink', () => {
  const { doc, el, fire } = makeDom()
  const next = el('button', { 'data-cal-nav-action': 'nextCalendarMonth', 'data-cal-nav-params': '{"_view":"week"}' })
  const broken = el('button', { 'data-cal-nav-action': 'prevCalendarMonth', 'data-cal-nav-params': '{oops' })
  const other = el('span', { text: 'nothing here' })
  const cal = el('div', { class: 'mateu-cal' }, next, broken, other)
  doc.body.appendChild(cal)
  installCalendars(doc)
  installCalendars(doc) // once per document
  setCalendarActionSink(null)
  assert.equal(fire(next, 'click').defaultPrevented, false, 'no sink: the click is left alone')
  const sink = sinkLog()
  setCalendarActionSink(sink)
  assert.ok(fire(next, 'click').defaultPrevented)
  fire(broken, 'keydown', { key: ' ' })
  assert.deepEqual(sink.calls, [['nextCalendarMonth', { _view: 'week' }, {}], ['prevCalendarMonth', {}, {}]])
  assert.equal(fire(other, 'click').defaultPrevented, false, 'a click on no event, day or button runs nothing')
  fire(other, 'keydown', { key: 'a' })
  assert.equal(sink.calls.length, 2)
})

test('calendar: oj-sp-calendar is mounted from data-cal-sp — its selection, toolbar, views, create and day cells run the page actions, and the wire tones/labels are painted on its cells', async () => {
  const { doc, el, fire } = makeDom()
  const observers = []
  globalThis.MutationObserver = class { constructor(fn) { this.fn = fn; observers.push(this) } observe(target, opts) { this.target = target; this.opts = opts } }
  const required = []
  class ADP { constructor(data, opts) { this.data = data; this.opts = opts } }
  globalThis.window = { require: (mods, ok, fail) => { required.push({ mods, ok, fail }); ok(ADP) } }
  const spec = {
    events: [{ id: 'e1', title: 'Standup' }], providers: [{ name: 'team' }], focusDate: '2026-10-05', view: 'month',
    anchor: '2026-10-01', displayOptions: { allDay: 'off' },
    actions: { e1: { actionId: 'openCalendarEvent', id: 'e1', title: 'Standup', date: '2026-10-05' } },
    nav: { prev: 'prevCalendarMonth', next: 'nextCalendarMonth', goTo: 'goCalendarToDate', viewAction: 'switchCalendarView', views: ['month', 'week'], create: 'createCalendarEvent' },
    dayActionId: 'openCalendarDay',
    days: { '2026-10-06': { tone: 'success', label: 'Holiday' } },
  }
  try {
    const cal = el('div', { class: 'mateu-cal', 'data-cal-sp': JSON.stringify(spec) })
    doc.body.appendChild(cal)
    installCalendars(doc)
    const sink = sinkLog()
    setCalendarActionSink(sink)
    assert.deepEqual(required[0].mods, ['ojs/ojarraydataprovider', 'oj-sp/calendar/loader'])
    const host = cal.querySelector('.mateu-cal-sp')
    assert.ok(host, 'a host outside VB bindings')
    assert.equal(host.getAttribute('data-oj-binding-provider'), 'none')
    assert.equal(host.className, 'mateu-cal-sp', 'navigable and with a date picker')
    const sp = host.querySelector('oj-sp-calendar')
    assert.deepEqual(sp.calendarEvents.data, spec.events)
    assert.deepEqual(sp.visibleCalendars, ['team'])
    assert.equal(sp.selectedViewValue, 'month')
    assert.equal(sp.readonly, true)
    // selecting an event runs its action and clears the selection
    fire(sp, 'selectedChanged', { detail: { value: ['e1'] } })
    fire(sp, 'selectedChanged', { detail: { value: ['unknown'] } })
    fire(sp, 'selectedChanged', { detail: {} })
    assert.deepEqual(sink.calls[0], ['openCalendarEvent', { _clickedEvent: { id: 'e1', title: 'Standup', date: '2026-10-05' } }, {}])
    assert.equal(sink.calls.length, 1)
    await sleep(2)
    assert.deepEqual(sp.selected, [])
    // the toolbar: next month = the page's next; within the period = nothing; far away = goTo; external = ignored
    fire(sp, 'focusDateChanged', { detail: { updatedFrom: 'internal', value: '2026-11-03' } })
    fire(sp, 'focusDateChanged', { detail: { updatedFrom: 'internal', value: '2026-10-20' } })
    fire(sp, 'focusDateChanged', { detail: { updatedFrom: 'internal', value: '2027-05-03T00:00:00' } })
    fire(sp, 'focusDateChanged', { detail: { updatedFrom: 'external', value: '2026-11-03' } })
    assert.deepEqual(sink.calls.slice(1), [['nextCalendarMonth', {}, {}], ['goCalendarToDate', { _date: '2027-05-03' }, {}]])
    // a garbled date: no step, the focus goes back to the page's date
    sp.focusDate = 'elsewhere'
    fire(sp, 'focusDateChanged', { detail: { updatedFrom: 'internal', value: '' } })
    await sleep(2)
    assert.equal(sp.focusDate, '2026-10-05')
    // views: another declared view runs the switch; the same or an undeclared one does not
    fire(sp, 'selectedViewValueChanged', { detail: { updatedFrom: 'internal', value: 'week' } })
    fire(sp, 'selectedViewValueChanged', { detail: { updatedFrom: 'internal', value: 'month' } })
    fire(sp, 'selectedViewValueChanged', { detail: { updatedFrom: 'internal', value: 'day' } })
    fire(sp, 'selectedViewValueChanged', { detail: { updatedFrom: 'external', value: 'week' } })
    fire(sp, 'spCalendarEventCreate', {})
    assert.deepEqual(sink.calls.slice(3), [['switchCalendarView', { _view: 'week' }, {}], ['createCalendarEvent', {}, {}]])
    // FullCalendar's cells: a day's click or Enter runs dayActionId; an event inside it does not
    const top = el('div', { class: 'fc-daygrid-day-top' })
    const chip = el('a', { class: 'fc-event' })
    const day = el('td', { class: 'fc-daygrid-day', 'data-date': '2026-10-06' }, top, chip)
    const plain = el('td', { class: 'fc-daygrid-day', 'data-date': '2026-10-07' }, el('div', { class: 'fc-daygrid-day-top' }))
    const header = el('th', { class: 'fc-col-header-cell', 'data-date': '2026-10-06' }, el('div', { class: 'fc-scrollgrid-sync-inner' }))
    // a browser's HTML elements report their tag in upper case (the fake one in lower case)
    for (const c of [day, plain]) c.tagName = 'TD'
    header.tagName = 'TH'
    sp.appendChild(el('div', { class: 'fc' }, day, plain, header))
    const before = sink.calls.length
    assert.ok(fire(top, 'click').defaultPrevented)
    fire(chip, 'click')
    fire(top, 'keydown', { key: 'Enter' })
    fire(top, 'keydown', { key: 'x' })
    assert.deepEqual(sink.calls.slice(before), [['openCalendarDay', { _date: '2026-10-06' }, {}], ['openCalendarDay', { _date: '2026-10-06' }, {}]])
    // once Spectra has painted (oj-complete), the drawn grid goes and the wire's tones/labels are on its cells
    sp.classList.add('oj-complete')
    await sleep(150)
    assert.ok(cal.classList.contains('mateu-cal-sp-on'))
    assert.ok(day.classList.contains('mateu-cal-sp-success'))
    assert.ok(day.classList.contains('mateu-cal-sp-clickable'))
    assert.ok(!header.classList.contains('mateu-cal-sp-clickable'), 'a header is not a day to click')
    assert.equal(top.querySelector('.mateu-cal-sp-label').textContent, 'Holiday')
    assert.equal(header.querySelector('.mateu-cal-sp-label').textContent, 'Holiday')
    assert.ok(!plain.querySelector('.mateu-cal-sp-label'))
    // the observer re-decorates (once per burst) and decorating is idempotent; a stale label goes
    const spObserver = observers.find((o) => o.target === sp)
    const stale = el('span', { class: 'mateu-cal-sp-label', text: 'old' })
    plain.querySelector('.fc-daygrid-day-top').appendChild(stale)
    top.querySelector('.mateu-cal-sp-label').textContent = 'edited'
    spObserver.fn([]); spObserver.fn([])
    await sleep(2)
    assert.equal(top.querySelectorAll('.mateu-cal-sp-label').length, 1)
    assert.equal(top.querySelector('.mateu-cal-sp-label').textContent, 'Holiday')
    assert.ok(!stale.isConnected, 'a label the wire does not have goes')
    // a new spec on the attribute re-mounts; the same one does not; garbled JSON is ignored
    const bodyObserver = observers.find((o) => o.target === doc.body)
    assert.deepEqual(bodyObserver.opts.attributeFilter, ['data-cal-sp'])
    cal.setAttribute('data-cal-sp', JSON.stringify({ ...spec, nav: null, days: {} }))
    bodyObserver.fn([{ type: 'attributes', target: cal }])
    bodyObserver.fn([{ type: 'attributes', target: cal }])
    assert.equal(required.length, 2)
    assert.equal(cal.querySelectorAll('.mateu-cal-sp').length, 1, 'the old one is replaced')
    assert.equal(cal.querySelector('.mateu-cal-sp').className, 'mateu-cal-sp mateu-cal-sp-fixed mateu-cal-sp-nopick')
    const fixed = cal.querySelector('oj-sp-calendar')
    fire(fixed, 'focusDateChanged', { detail: { updatedFrom: 'internal', value: '2026-11-03' } })
    fire(fixed, 'selectedViewValueChanged', { detail: { updatedFrom: 'internal', value: 'week' } })
    fire(fixed, 'spCalendarEventCreate', {})
    const added = el('div', {}, el('div', { class: 'mateu-cal', 'data-cal-sp': '{garbled' }))
    doc.body.appendChild(added)
    bodyObserver.fn([{ type: 'childList', addedNodes: [added, doc.createTextNode('x')] }])
    assert.equal(required.length, 2, 'garbled JSON mounts nothing')
    // a calendar whose host left the page stops waiting for Spectra
    const gone = el('div', { class: 'mateu-cal', 'data-cal-sp': JSON.stringify({ ...spec, days: {} }) })
    doc.body.appendChild(gone)
    bodyObserver.fn([{ type: 'childList', addedNodes: [gone] }])
    gone.remove()
    await sleep(150)
    assert.ok(!gone.classList.contains('mateu-cal-sp-on'))
  } finally {
    delete globalThis.window
    delete globalThis.MutationObserver
  }
})

// ── @Toc: the sticky sections index ──────────────────────────────────────────────────────────
test('toc: a click on an entry scrolls to its section (no anchor navigation) and keeps it highlighted; Ctrl+Alt+N jumps; the spy follows the reading line', async () => {
  const { doc, win, el, fire } = makeDom()
  const scrolls = []
  win.scrollBy = (o) => scrolls.push(o.top)
  const titles = ['Guests', 'Document', 'Contact', 'Notes']
  const sections = titles.map((t, i) => el('div', { 'data-mateu-section': t, box: { top: 100 + i * 500, height: 400 } }))
  const items = titles.map((t, i) => el('li', { role: 'tab', class: 'oj-sp-navigator-list-item mateu-toc-item', 'data-toc-index': String(i), text: t }))
  const toc = el('aside', { class: 'mateu-toc mateu-anchor-nav' }, el('ul', { role: 'tablist' }, ...items))
  doc.body.appendChild(el('div', { class: 'mateu-has-toc' }, toc, ...sections))
  // an untitled marker (a frameless band) is not a section of the index
  doc.body.appendChild(el('div', { 'data-mateu-section': '' }))
  installToc(doc, win)
  installToc(doc, win) // once
  assert.deepEqual(tocSectionsOf(doc).map((s) => s.getAttribute('data-mateu-section')), titles)
  // click «Contact» (section 3, top 1100): scroll by its distance to the reading line (16px of air)
  const click = fire(items[2].querySelector ? items[2] : items[2], 'click')
  assert.ok(click.defaultPrevented, 'the entry does not navigate (VB would reboot on /#)')
  assert.deepEqual(scrolls, [1100 - 16])
  assert.ok(items[2].classList.contains('anchor-item-selected'))
  assert.equal(items[2].getAttribute('aria-selected'), 'true')
  assert.ok(!items[0].classList.contains('anchor-item-selected'))
  // locked on the click: a scroll event that lands elsewhere does not move the highlight…
  sections.forEach((s, i) => s.box({ top: -3000 + i * 500, height: 400 }))
  fire(win, 'scroll', { bubbles: false })
  assert.ok(items[2].classList.contains('anchor-item-selected'), 'still the clicked one')
  // …until the user scrolls by hand (wheel): then the spy picks the section at the reading line
  fire(win, 'wheel', { bubbles: false })
  fire(win, 'scroll', { bubbles: false })
  assert.ok(items[3].classList.contains('anchor-item-selected'), 'the last section whose top is above the line')
  assert.equal(items[3].getAttribute('aria-selected'), 'true')
  assert.equal(items[2].getAttribute('aria-selected'), 'false')
  // Ctrl+Alt+2 (physical key, layout-independent): «Document»
  const key = fire(doc.body, 'keydown', { key: '@', code: 'Digit2', ctrlKey: true, altKey: true })
  assert.ok(key.defaultPrevented)
  assert.ok(items[1].classList.contains('anchor-item-selected'))
  assert.equal(scrolls.length, 2)
  // a digit without the modifiers, or one past the entries: nothing
  fire(doc.body, 'keydown', { key: '3', code: 'Digit3' })
  fire(doc.body, 'keydown', { key: '9', code: 'Digit9', ctrlKey: true, altKey: true })
  assert.equal(scrolls.length, 2)
  // the reading line sits under a pinned record header
  doc.body.appendChild(el('div', { class: 'mateu-sticky-header', box: { top: 0, height: 64 } }))
  sections.forEach((s, i) => s.box({ top: 70 + i * 500, height: 400 }))
  fire(win, 'wheel', { bubbles: false })
  fire(win, 'scroll', { bubbles: false })
  assert.ok(items[0].classList.contains('anchor-item-selected'), 'Guests (70) is just under the 64px header + air: in view')
  // the navigator sticks right under the pinned header (what Spectra's PositionUtility does for its own)
  assert.equal(doc.documentElement.style.getPropertyValue('--mateu-anchor-nav-top'), '64px')
  // the navigator's column starts under the page header the container holds (measured in place)
  const { tocNavStart } = await import('./toc.mjs')
  const header = el('oj-sp-header-create-edit', { id: 'mateuPageHeaderInlineCE', box: { top: 94, height: 108 } })
  const body = el('div', { box: { top: 202, height: 900 } })
  const box = el('div', { class: 'mateu-has-toc', box: { top: 94, height: 1008 } }, header, body)
  assert.equal(tocNavStart(box), 108)
  // once the header is stuck at the top (scrolled), its box says nothing: keep the last value
  box.box({ top: -800, height: 1008 })
  header.box({ top: 0, height: 108 })
  assert.equal(tocNavStart(box), null)
  assert.equal(tocNavStart(el('div', { class: 'mateu-has-toc', box: { top: 94, height: 900 } }, el('div', { box: { top: 94, height: 900 } }))), 0, 'no header: from the top')
  assert.equal(tocActiveIndex([0, 500, 1000], 520), 1)
  assert.equal(tocActiveIndex([300, 800], 16), 0, 'nothing above the line: the first')
  // the component's keyboard: ↓/↑ move the focus between entries, Enter goes to the focused one
  let focused = null
  items.forEach((it) => { it.focus = () => { focused = it } })
  const down = fire(items[0], 'keydown', { key: 'ArrowDown' })
  assert.ok(down.defaultPrevented)
  assert.equal(focused, items[1])
  fire(items[1], 'keydown', { key: 'ArrowUp' })
  assert.equal(focused, items[0])
  const before = scrolls.length
  const enter = fire(items[3], 'keydown', { key: 'Enter' })
  assert.ok(enter.defaultPrevented)
  assert.equal(scrolls.length, before + 1, 'Enter scrolls to its section')
  assert.ok(items[3].classList.contains('anchor-item-selected'))
})

test('toc: without an index, what is pinned at the top is still measured — Spectra\'s sticky section headers stick there (app.css), not 88px down under a page header that scrolled away', () => {
  const { doc, win, el, fire } = makeDom()
  // a form with sections and no index: nothing stuck at the top while it scrolls
  doc.body.appendChild(el('div', { 'data-mateu-section': 'Identity', box: { top: -300, height: 400 } }))
  installToc(doc, win)
  fire(win, 'scroll', { bubbles: false })
  assert.equal(doc.documentElement.style.getPropertyValue('--mateu-anchor-nav-top'), '0px')
  // a record header that stays pinned: the section headers stick right under it
  doc.body.appendChild(el('div', { class: 'mateu-sticky-header', box: { top: 0, height: 64 } }))
  fire(win, 'scroll', { bubbles: false })
  assert.equal(doc.documentElement.style.getPropertyValue('--mateu-anchor-nav-top'), '64px')
})

test('toc: on md-down the "Sections" button opens the list in its popup, and choosing an entry closes it', () => {
  const { doc, win, el, fire } = makeDom()
  win.scrollBy = () => {}
  const sections = ['A', 'B'].map((t, i) => el('div', { 'data-mateu-section': t, box: { top: 100 + i * 500, height: 400 } }))
  const entry = el('li', { role: 'tab', class: 'oj-sp-navigator-list-item mateu-toc-item', 'data-toc-index': '1', text: 'B' })
  const button = el('oj-button', { id: 'mateuAnchorNavJump', class: 'mateu-anchor-nav-jump' })
  const popup = el('oj-popup', { id: 'mateuAnchorNavPopup' }, el('ul', {}, entry))
  let open = false
  let launcher = null
  popup.open = (l) => { open = true; launcher = l }
  popup.close = () => { open = false }
  popup.isOpen = () => open
  doc.body.appendChild(el('div', { class: 'mateu-has-toc' }, el('aside', { class: 'mateu-anchor-nav' }, button, popup), ...sections))
  installToc(doc, win)
  fire(button, 'click')
  assert.equal(open, true)
  assert.equal(launcher, button, 'opened next to the button')
  fire(entry, 'click')
  assert.equal(open, false, 'choosing a section closes the popup')
  assert.ok(entry.classList.contains('anchor-item-selected'))
  fire(button, 'click')
  fire(button, 'click')
  assert.equal(open, false, 'the button toggles it')
})

// ── capture fields ──────────────────────────────────────────────────────────────────────────
test('capture: firmar y Aceptar emite el PNG; sin tinta no; Quitar vacía; sólo lectura enseña un guion; un src peligroso no se carga', () => {
  const { doc, win, el, fire } = makeDom()
  defineCaptureField(win)
  defineCaptureField(win) // once
  const field = doc.createElement('mateu-capture-field')
  field.setAttribute('mode', 'signature')
  const values = []
  field.addEventListener('valueChanged', (e) => values.push(e.detail))
  doc.body.appendChild(field)
  const buttons = () => field.querySelectorAll('oj-button')
  const press = (label) => fire(buttons().find((b) => b.textContent === label), 'ojAction')
  assert.ok(field.querySelector('canvas.mateu-capture-pad'), 'sin valor: el pad')
  assert.deepEqual(buttons().map((b) => b.textContent), ['Accept', 'Clear'])
  press('Accept')
  assert.equal(values.length, 0, 'sin tinta, Aceptar no firma')
  const canvas = field.querySelector('canvas')
  fire(canvas, 'pointerdown', { clientX: 10, clientY: 10, pointerId: 1 })
  fire(canvas, 'pointermove', { clientX: 40, clientY: 12 })
  fire(canvas, 'pointerup')
  assert.ok(canvas.ops.some((o) => o[0] === 'stroke'), 'el trazo se pinta')
  press('Accept')
  assert.deepEqual(values[0], { value: 'data:image/png;base64,SIGNED', previousValue: null, updatedFrom: 'internal' })
  assert.equal(field.querySelector('img').src, 'data:image/png;base64,SIGNED')
  assert.deepEqual(buttons().map((b) => b.textContent), ['Sign again', 'Remove'])
  press('Remove')
  assert.equal(values[1].value, null)
  assert.ok(field.querySelector('canvas'), 'vuelve al pad')
  field.setAttribute('readonly', '')
  assert.equal(field.textContent, '—')
  assert.equal(buttons().length, 0)
  const img = doc.createElement('mateu-capture-field')
  img.setAttribute('mode', 'image')
  img.setAttribute('value', 'javascript:alert(1)')
  doc.body.appendChild(img)
  assert.equal(img.querySelector('img').src, undefined, 'javascript: no llega al src')
  void el
})

test('capture: el estereotipo image editable es la URL con una vista previa contenida que la sigue; en sólo lectura, la imagen', () => {
  const { doc, win, fire } = makeDom()
  defineCaptureField(win)
  const field = doc.createElement('mateu-capture-field')
  field.setAttribute('mode', 'url')
  field.setAttribute('value', 'https://x.test/a.jpg')
  const values = []
  field.addEventListener('valueChanged', (e) => values.push(e.detail))
  doc.body.appendChild(field)
  const input = field.querySelector('input.mateu-capture-url')
  assert.ok(input, 'editable: hay un input para cambiar la URL')
  assert.equal(input.value, 'https://x.test/a.jpg')
  assert.equal(field.querySelector('img.mateu-capture-preview').src, 'https://x.test/a.jpg')
  // never a nameless input (WCAG 4.1.2): the field's label, else what the box is for
  assert.ok(input.getAttribute('aria-label'), 'sin etiqueta del campo, dice para qué es')
  const named = doc.createElement('mateu-capture-field')
  named.setAttribute('mode', 'url')
  named.setAttribute('aria-label', 'Photo')
  doc.body.appendChild(named)
  assert.equal(named.querySelector('input.mateu-capture-url').getAttribute('aria-label'), 'Photo')
  assert.equal(field.querySelectorAll('oj-button').length, 0, 'no es el de subir fichero')
  input.value = 'https://x.test/b.jpg'
  fire(input, 'input')
  assert.equal(field.querySelector('img.mateu-capture-preview').src, 'https://x.test/b.jpg', 'la vista previa sigue lo tecleado')
  fire(input, 'change')
  assert.equal(values.at(-1).value, 'https://x.test/b.jpg')
  // read-only: only the image
  const ro = doc.createElement('mateu-capture-field')
  ro.setAttribute('mode', 'url')
  ro.setAttribute('readonly', '')
  ro.setAttribute('value', 'https://x.test/a.jpg')
  doc.body.appendChild(ro)
  assert.equal(ro.querySelector('input'), null)
  assert.equal(ro.querySelector('img').src, 'https://x.test/a.jpg')
})

test('fieldWidgetOf: el estereotipo image se edita como URL (url), uploadableImage se sube (image)', () => {
  assert.equal(CAPTURE_MODES.image, 'url')
  assert.equal(CAPTURE_MODES.uploadableImage, 'image')
})

test('capture: un fichero que no es imagen se describe; la cámara sin getUserMedia cae al selector de fichero', async () => {
  const { doc, win, fire } = makeDom()
  defineCaptureField(win)
  const file = doc.createElement('mateu-capture-field')
  file.setAttribute('mode', 'file')
  file.setAttribute('value', 'data:application/pdf;base64,JVBERi0xLjQK')
  doc.body.appendChild(file)
  assert.match(file.textContent, /application\/pdf · 9 B/)
  const cam = doc.createElement('mateu-capture-field')
  cam.setAttribute('mode', 'camera')
  doc.body.appendChild(cam)
  const created = []
  const realCreate = doc.createElement.bind(doc)
  doc.createElement = (t) => { const e = realCreate(t); if (t === 'input') created.push(e); return e }
  win.navigator.mediaDevices = undefined
  fire(cam.querySelectorAll('oj-button')[0], 'ojAction') // Start camera
  await sleep(1)
  assert.equal(created.length, 1, 'un <input type=file>')
  assert.equal(created[0].getAttribute('capture'), 'environment', 'en un teléfono abre la cámara nativa')
  assert.equal(created[0].accept, 'image/*')
  win.navigator.mediaDevices = { getUserMedia: async () => { throw new Error('denied') } }
  fire(cam.querySelectorAll('oj-button')[0], 'ojAction')
  await sleep(1)
  assert.equal(cam.querySelector('.mateu-capture-box').textContent, captureTexts('en').noCamera, 'permiso denegado: se dice')
})

// a picked file, as the browser hands it to the field's hidden <input type=file>
const pickInto = (doc, files) => {
  const realCreate = doc.createElement.bind(doc)
  doc.createElement = (tag) => {
    const e = realCreate(tag)
    if (tag === 'input') e.click = () => { e.files = files; e.dispatchEvent(new FakeEvent('change')); doc.createElement = realCreate }
    return e
  }
}
const fakeFile = (name, type, size, text = 'x') => ({ name, type, size, text })

test('capture (file): inline files keep their name; a multiple field lists and removes; a refused file says why', async () => {
  const { doc, win, fire } = makeDom()
  defineCaptureField(win)
  win.FileReader = class { readAsDataURL(f) { this.result = 'data:' + f.type + ';base64,QUJD'; setTimeout(() => this.onload(), 0) } }
  const field = doc.createElement('mateu-capture-field')
  field.setAttribute('mode', 'file')
  field.setAttribute('data-upload', JSON.stringify({ multiple: 'true', accept: '.pdf', maxBytes: '100' }))
  const values = []
  field.addEventListener('valueChanged', (e) => values.push(e.detail.value))
  doc.body.appendChild(field)
  const press = (label) => fire(field.querySelectorAll('oj-button').find((b) => b.textContent === label), 'ojAction')
  pickInto(doc, [fakeFile('a.pdf', 'application/pdf', 3), fakeFile('b.txt', 'text/plain', 3), fakeFile('c.pdf', 'application/pdf', 500)])
  press(captureTexts('en').upload)
  await sleep(5)
  assert.deepEqual(values[0], ['data:application/pdf;name=a.pdf;base64,QUJD'], 'only the accepted, small enough file goes, with its name')
  assert.equal(field.querySelector('[role=alert]').textContent, chromeText('fileTooLarge', { max: '100 bytes' }))
  assert.equal(field.querySelectorAll('.mateu-capture-file').length, 1)
  field.value = ['data:application/pdf;name=a.pdf;base64,QUJD', 'data:application/pdf;name=z.pdf;base64,QUJD']
  assert.equal(field.querySelectorAll('.mateu-capture-file').length, 2, 'a list value is a property')
  fire(field.querySelectorAll('.mateu-capture-file')[0].querySelector('oj-button'), 'ojAction')
  assert.deepEqual(values.at(-1), ['data:application/pdf;name=z.pdf;base64,QUJD'])
  // a single field: Replace and Remove; read-only shows a dash
  const one = doc.createElement('mateu-capture-field')
  one.setAttribute('mode', 'file')
  one.setAttribute('value', 'data:application/pdf;name=q.pdf;base64,QUJD')
  doc.body.appendChild(one)
  assert.deepEqual(one.querySelectorAll('oj-button').map((b) => b.textContent), [captureTexts('en').replace, captureTexts('en').remove])
  fire(one.querySelectorAll('oj-button')[1], 'ojAction')
  assert.equal(one.value, '')
  one.setAttribute('readonly', '')
  assert.match(one.textContent, /—/)
  one.setAttribute('data-upload', '{not json')
  assert.equal(one.uploadConfig().multiple, false, 'a broken data-upload is ignored')
})

test('capture (file): upload mode streams with progress, commits the server value; Cancel aborts silently; a refusal shows', async () => {
  const { doc, win, fire } = makeDom()
  defineCaptureField(win)
  win.AbortController = AbortController
  setUploadAssetBase('http://h')
  const sent = []
  let answer = { status: 200, text: JSON.stringify({ value: 'mateu-file:1?name=a.pdf' }) }
  let hold = false
  globalThis.XMLHttpRequest = class {
    constructor() { this.upload = {}; this.headers = {} }
    open(m, u) { this.method = m; this.url = u }
    setRequestHeader(k, v) { this.headers[k] = v }
    abort() { this.onabort() }
    send(body) {
      sent.push(this)
      if (hold) return
      setTimeout(() => {
        this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 })
        this.status = answer.status; this.responseText = answer.text
        if (answer.status === 0) this.onerror(); else this.onload()
      }, 0)
    }
  }
  const field = doc.createElement('mateu-capture-field')
  field.setAttribute('mode', 'file')
  field.setAttribute('data-upload', JSON.stringify({ uploadUrl: '/mateu/v3/upload', uploadTicket: 't1' }))
  const values = []
  field.addEventListener('valueChanged', (e) => values.push(e.detail.value))
  doc.body.appendChild(field)
  const upload = () => fire(field.querySelectorAll('oj-button').find((b) => b.textContent === captureTexts('en').upload || b.textContent === captureTexts('en').replace), 'ojAction')
  pickInto(doc, [fakeFile('a.pdf', 'application/pdf', 3)])
  upload()
  assert.ok(field.querySelector('progress.mateu-capture-progress'), 'in flight: a progress bar')
  await sleep(5)
  assert.equal(sent[0].url, 'http://h/mateu/v3/upload')
  assert.equal(sent[0].headers['X-Mateu-Upload-Ticket'], 't1')
  assert.equal(sent[0].headers['X-Mateu-File-Name'], 'a.pdf')
  assert.equal(values[0], 'mateu-file:1?name=a.pdf')
  hold = true
  pickInto(doc, [fakeFile('b.pdf', 'application/pdf', 3)])
  upload()
  fire(field.querySelector('.mateu-capture-uploading oj-button'), 'ojAction')
  await sleep(5)
  assert.equal(field.querySelector('[role=alert]'), null, 'a cancelled upload says nothing')
  assert.equal(values.length, 1)
  hold = false
  answer = { status: 403, text: '' }
  pickInto(doc, [fakeFile('c.pdf', 'application/pdf', 3)])
  upload()
  await sleep(5)
  assert.equal(field.querySelector('[role=alert]').textContent, chromeText('uploadNotAllowed'))
  answer = { status: 0, text: '' }
  pickInto(doc, [fakeFile('d.pdf', 'application/pdf', 3)])
  upload()
  await sleep(5)
  assert.equal(field.querySelector('[role=alert]').textContent, chromeText('uploadNotSent'))
  hold = true
  pickInto(doc, [fakeFile('e.pdf', 'application/pdf', 3)])
  upload()
  field.remove()
  await sleep(1)
  delete globalThis.XMLHttpRequest
})

test('presence: the chip paints who is here (editing first tone), +N beyond three, and clears when off', async () => {
  const { doc } = makeDom()
  const host = doc.createElement('span')
  host.id = 'mateuPresence'
  doc.body.appendChild(host)
  assert.equal(paintPresence(makeDom().doc), false, 'no band yet: not painted')
  const entries = [{ name: 'Ana López', editing: true }, { name: 'Bea' }, { name: 'Carlos Ruiz' }, { name: 'Dani' }]
  setPresenceFetch(async () => ({ ok: true, json: async () => ({ commands: [{ type: 'PresenceChanged', data: { key: 'k', entries } }] }) }))
  syncPresence({ presence: true, serverSideType: 'x.App' }, 'http://h')
  notePresencePage({ view: 'x.Order', edits: false }, '/orders/7')
  await sleep(5)
  assert.equal(paintPresence(doc), true)
  assert.equal(host.hidden, false)
  assert.equal(host.getAttribute('role'), 'status')
  assert.ok(host.getAttribute('aria-label').length > 0)
  const avatars = host.querySelectorAll('.mateu-presence-avatar')
  assert.deepEqual(avatars.map((a) => a.textContent), ['AL', 'B', 'CR', '+1'])
  assert.ok(avatars[0].className.includes('mateu-presence-editing'))
  syncPresence({ presence: false }, 'http://h')
  paintPresence(doc)
  assert.equal(host.hidden, true)
  assert.equal(host.getAttribute('aria-label'), null)
  resetPresence()
})

test('color field: el muestrario emite el hex; sólo lectura lo deshabilita', () => {
  const { doc, win, fire } = makeDom()
  defineColorField(win)
  const f = doc.createElement('mateu-color-field')
  f.setAttribute('value', '#ABC')
  const values = []
  f.addEventListener('valueChanged', (e) => values.push(e.detail.value))
  doc.body.appendChild(f)
  const swatch = f.querySelector('input')
  assert.equal(swatch.value, '#aabbcc')
  swatch.value = '#112233'
  fire(swatch, 'change')
  assert.deepEqual(values, ['#112233'])
  assert.equal(f.querySelector('.mateu-color-code').textContent, '#112233')
  f.setAttribute('readonly', '')
  assert.equal(f.querySelector('input').disabled, true)
})

test('markup field: an editable markdown/html edits its source and previews it rendered', () => {
  // owner, 2026-10-12: an editor with preview on Vaadin and Redwood (Redwood showed the raw source
  // in an oj-text-area, with no way to see the result)
  const { doc, win, fire } = makeDom()
  defineMarkupField(win)
  const f = doc.createElement('mateu-markup-field')
  f.setAttribute('kind', 'markdown')
  f.setAttribute('value', '**bold**')
  const values = []
  f.addEventListener('valueChanged', (e) => values.push(e.detail.value))
  doc.body.appendChild(f)
  const area = f.querySelector('textarea')
  assert.equal(area.value, '**bold**')
  area.value = '# Title'
  fire(area, 'input')
  fire(area, 'change')
  assert.deepEqual(values, ['# Title'])
  fire(f.querySelector('button'), 'click')
  assert.equal(f.querySelector('textarea'), null)
  assert.ok(f.querySelector('.mateu-markup-preview').innerHTML.includes('<h1'), 'rendered, not the source')
  assert.equal(f.querySelector('button').getAttribute('aria-pressed'), 'true')
  const widget = fieldWidgetOf({ fieldId: 'notes', stereotype: 'markdown', dataType: 'string' }, {}, { value: '' })
  assert.equal(widget.isMarkupEditor, true)
  assert.equal(widget.markupKind, 'markdown')
  assert.equal(widget.isTextArea, false)
  assert.ok(!fieldWidgetOf({ fieldId: 'notes', stereotype: 'html', readOnly: true }, {}, { value: '' }).isMarkupEditor)
})

test('rich text field: opens its HTML, commits on blur only when it changed, empty is null', () => {
  const { doc, win, fire } = makeDom()
  defineRichTextField(win)
  defineRichTextField(win) // twice: defined once
  const f = doc.createElement('mateu-rich-text-field')
  f.setAttribute('aria-label', 'Notes')
  f.setAttribute('value', '<p><strong>Hi</strong></p>')
  const values = []
  f.addEventListener('valueChanged', (e) => values.push(e.detail.value))
  doc.body.appendChild(f)
  const area = f.querySelector('.mateu-rte-area')
  assert.equal(area.getAttribute('role'), 'textbox')
  assert.equal(area.getAttribute('aria-label'), 'Notes')
  assert.match(area.innerHTML, /<strong>Hi<\/strong>/, 'the HTML opened')
  assert.equal(f.querySelector('.mateu-rte-toolbar').querySelectorAll('oj-button').length, 7)
  fire(area, 'blur')
  assert.deepEqual(values, [], 'nothing changed: nothing committed')
  area.innerHTML = '<p>New <script>x</script>text</p>'
  fire(area, 'blur')
  assert.deepEqual(values, ['<p>New text</p>'], 'committed sanitised')
  assert.equal(f.value, '<p>New text</p>')
  assert.ok(f.querySelector('.mateu-rte-area'), 'committing does not repaint under the caret')
  area.innerHTML = '<p><br></p>'
  fire(area, 'blur')
  assert.deepEqual(values, ['<p>New text</p>', null], 'an editor left empty is null')
  assert.equal(f.hasAttribute('value'), false)
  // read only: the rendered HTML, no editor
  f.setAttribute('readonly', '')
  assert.equal(f.querySelector('.mateu-rte-area'), null)
  assert.ok(f.querySelector('.mateu-atom-richtext'))
  f.setAttribute('readonly', 'false')
  assert.ok(f.querySelector('.mateu-rte-area'), 'readonly="false" is editable')
})

test('rich text field: the toolbar and Ctrl+B format; a link must be safe', () => {
  const { doc, win, fire } = makeDom()
  defineRichTextField(win)
  const commands = []
  doc.execCommand = (cmd, _ui, arg) => { commands.push([cmd, arg]) }
  let answer = 'javascript:alert(1)'
  win.prompt = () => answer
  const f = doc.createElement('mateu-rich-text-field')
  f.setAttribute('value', '<p>x</p>')
  doc.body.appendChild(f)
  const buttons = f.querySelectorAll('oj-button')
  const press = (i) => buttons[i].dispatchEvent(new FakeEvent('ojAction', { bubbles: true }))
  const down = new FakeEvent('mousedown', { bubbles: true })
  buttons[0].dispatchEvent(down)
  assert.equal(down.defaultPrevented, true, 'the button keeps the selection in the editor')
  press(0)
  press(5) // createLink with an unsafe url: refused
  answer = 'https://example.com'
  press(5)
  answer = null
  press(5) // cancelled
  fire(f.querySelector('.mateu-rte-area'), 'keydown', { key: 'B', ctrlKey: true })
  fire(f.querySelector('.mateu-rte-area'), 'keydown', { key: 'q', ctrlKey: true })
  assert.deepEqual(commands, [['bold', null], ['createLink', 'https://example.com'], ['bold', null]])
})

test('rich text field: Spectra\'s editor when the page has an AMD loader — unbound, its toolbar, the user\'s edits only', async () => {
  const { doc, win } = makeDom()
  const asked = []
  win.require = (mods, ok) => { asked.push(mods); setTimeout(ok, 0) }
  defineRichTextField(win)
  const f = doc.createElement('mateu-rich-text-field')
  f.setAttribute('aria-label', 'Notes')
  f.setAttribute('value', '<p><strong>Hi</strong></p>')
  const values = []
  f.addEventListener('valueChanged', (e) => values.push(e.detail.value))
  doc.body.appendChild(f)
  const box = f.querySelector('.mateu-rte-spectra')
  assert.equal(box.getAttribute('data-oj-binding-provider'), 'none', 'or JET waits for bindings nobody applies')
  const editor = box.querySelector('oj-sp-input-rich-text-2')
  assert.equal(editor.getAttribute('label-hint'), 'Notes')
  assert.equal(editor.getAttribute('value'), '<p><strong>Hi</strong></p>', 'the HTML opened')
  const options = JSON.parse(editor.getAttribute('display-options'))
  assert.deepEqual(options, { label: 'off', formattingToolbar: 'on', toolbarItems: SPECTRA_RICH_TEXT_TOOLBAR })
  assert.ok(!SPECTRA_RICH_TEXT_TOOLBAR.includes('uploadImage'), 'no base64 pictures in the value')
  assert.equal(f.querySelector('.mateu-rte-area'), null, 'not our own editor')
  const change = (value, updatedFrom) => editor.dispatchEvent(new FakeEvent('valueChanged', { bubbles: false, detail: { value, updatedFrom } }))
  change('<p>echo</p>', 'external')
  change('<p><strong>Hi</strong></p>', 'internal')
  assert.deepEqual(values, [], 'the echo of the value set, and an edit that changed nothing, are not commits')
  change('<p>New <script>x</script><a href="https://x.org" target="_blank" rel="noopener noreferrer">link</a></p>', 'internal')
  assert.deepEqual(values, ['<p>New <a href="https://x.org" target="_blank" rel="noopener noreferrer">link</a></p>'], 'committed sanitised')
  assert.equal(f.querySelector('oj-sp-input-rich-text-2'), editor, 'committing does not remount the editor')
  change(undefined, 'internal')
  assert.deepEqual(values.slice(1), [null], 'an editor left empty is null')
  // leaving the editor commits what it holds at once (its own valueChanged comes later)
  const leave = (relatedTarget) => box.dispatchEvent(new FakeEvent('focusout', { bubbles: true, relatedTarget }))
  editor.rawValue = '<p>typed</p>'
  leave(box.querySelector('oj-sp-input-rich-text-2'))
  assert.deepEqual(values.slice(2), [], 'to its own toolbar: not a commit')
  delete editor.rawValue
  leave(null)
  assert.deepEqual(values.slice(2), [], 'nothing read yet: nothing to commit')
  editor.rawValue = '<p>typed</p>'
  leave(null)
  assert.deepEqual(values.slice(2), ['<p>typed</p>'], 'out of it: committed before the click lands')
  change('<p>typed</p>', 'internal')
  assert.deepEqual(values.slice(2), ['<p>typed</p>'], 'its late valueChanged repeats it: nothing more')
  await sleep(5)
  assert.ok(f.querySelector('oj-sp-input-rich-text-2'), 'loaded: it stays')
  assert.deepEqual(asked, [[SPECTRA_RICH_TEXT_LOADER]], 'asked once per window')
})

test('rich text field: when Spectra\'s editor does not load, our own editor takes over', async () => {
  const { doc, win } = makeDom()
  win.require = (mods, ok, fail) => setTimeout(() => fail(new Error('CDN down')), 0)
  defineRichTextField(win)
  const f = doc.createElement('mateu-rich-text-field')
  f.setAttribute('value', '<p>x</p>')
  doc.body.appendChild(f)
  assert.ok(f.querySelector('oj-sp-input-rich-text-2'))
  await sleep(5)
  assert.equal(f.querySelector('oj-sp-input-rich-text-2'), null)
  assert.match(f.querySelector('.mateu-rte-area').innerHTML, /x/)
  f.setAttribute('value', '<p>y</p>')
  assert.ok(f.querySelector('.mateu-rte-area'), 'for good: a new value does not try again')
  // a field removed before the answer is left alone
  const { doc: doc2, win: win2 } = makeDom()
  win2.require = (mods, ok, fail) => setTimeout(() => fail(new Error('down')), 0)
  defineRichTextField(win2)
  const g = doc2.createElement('mateu-rich-text-field')
  doc2.body.appendChild(g)
  g.setAttribute('readonly', '')
  await sleep(5)
  assert.ok(g.querySelector('.mateu-atom-richtext'), 'read only, nothing to fall back from')
})

test('spectraRichTextReady: false with no window, no AMD loader, or a loader that throws', async () => {
  assert.equal(await spectraRichTextReady(null), false)
  assert.equal(await spectraRichTextReady({}), false)
  assert.equal(await spectraRichTextReady({ require: () => { throw new Error('no config') } }), false)
})

test('rich text in content: [data-mateu-html] gets its sanitised HTML now and whenever it changes', () => {
  const { doc, el } = makeDom()
  let observer = null
  const realMO = globalThis.MutationObserver
  globalThis.MutationObserver = class { constructor(cb) { observer = cb } observe() {} }
  try {
    const box = el('div', { 'data-mateu-html': '<b>bold</b><img src=x onerror="alert(1)">' })
    doc.body.appendChild(box)
    installRichText(doc)
    installRichText(doc) // once per document
    assert.match(box.innerHTML, /<b>bold<\/b>/)
    assert.ok(!/onerror/.test(box.innerHTML), 'sanitised again on the way in')
    box.setAttribute('data-mateu-html', '<i>changed</i>')
    observer([{ type: 'attributes', target: box }])
    assert.equal(box.innerHTML, '<i>changed</i>')
    const later = el('section', {}, el('p', { 'data-mateu-html': '<u>late</u>' }))
    doc.body.appendChild(later)
    observer([{ type: 'childList', addedNodes: [later, doc.createTextNode('text')] }])
    assert.equal(later.querySelector('p').innerHTML, '<u>late</u>')
  } finally { globalThis.MutationObserver = realMO }
})

// ── tabla ────────────────────────────────────────────────────────────────────────────────────
test('tables: la cabecera de ficha se compacta al hacer scroll', () => {
  const { win, doc } = makeDom()
  installStickyHeader(win)
  win.scrollY = 100
  win.dispatchEvent(new FakeEvent('scroll'))
  assert.ok(doc.body.classList.contains('mateu-scrolled'))
  win.scrollY = 0
  win.dispatchEvent(new FakeEvent('scroll'))
  assert.ok(!doc.body.classList.contains('mateu-scrolled'))
})

{
  const { doc, el } = makeDom()
  test('tables: cada fila del oj-table recibe la clase de su tono (@RowStatus), también tras un repintado de JET', withDocument(doc, async () => {
    globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0)
    globalThis.MutationObserver = FakeObserver
    try {
      const tr = () => el('tr', {}, el('td', { text: 'x' }))
      const tbody = el('tbody', {}, tr(), tr(), tr())
      doc.body.appendChild(el('oj-table', { id: 'mateuTable' }, el('table', {}, tbody)))
      installRowTones(doc)
      setListingTones([{ _tone: 'danger' }, {}, { _tone: 'success' }])
      await sleep(30)
      assert.deepEqual(tbody.children.map((r) => r.className), ['mateu-row-tone-danger', '', 'mateu-row-tone-success'])
      // JET repaints (order, page): new rows, same positions; a tone that changes replaces the old one
      tbody.textContent = ''
      ;[tr(), tr(), tr()].forEach((r) => tbody.appendChild(r))
      tbody.children[0].className = 'mateu-row-tone-success'
      setListingTones([{ _tone: 'warning' }, {}, {}])
      FakeObserver.last.fn([{ type: 'childList', addedNodes: [] }])
      await sleep(30)
      assert.deepEqual(tbody.children.map((r) => r.className), ['mateu-row-tone-warning', '', ''])
    } finally {
      delete globalThis.requestAnimationFrame
      delete globalThis.MutationObserver
    }
  }))
}

{
  const { doc, el } = makeDom()
  test('tables: una celda cortada por el ancho de su columna (layout fixed) lleva el texto entero en el title', withDocument(doc, async () => {
    // the pure part: only a cell that overflows earns it
    assert.equal(overflowTitleOf({ scrollWidth: 300, clientWidth: 240, textContent: '  Leave the parcel\n with the neighbour ' }), 'Leave the parcel with the neighbour')
    assert.equal(overflowTitleOf({ scrollWidth: 240, clientWidth: 240, textContent: 'fits' }), '')
    assert.equal(overflowTitleOf(null), '')
    globalThis.MutationObserver = FakeObserver
    try {
      const cut = el('td', { text: 'A very long note' })
      const own = el('td', { text: 'Another long one', title: 'its own' })
      const short = el('td', { text: 'ok' })
      for (const [td, sw] of [[cut, 300], [own, 300], [short, 100]]) Object.assign(td, { scrollWidth: sw, clientWidth: 200 })
      doc.body.appendChild(el('oj-table', { id: 'mateuTable' }, el('table', {}, el('tbody', {}, el('tr', {}, cut, own, short)))))
      installRowTones(doc)
      for (const td of [cut, own, short]) td.dispatchEvent(new FakeEvent('mouseover', { bubbles: true }))
      assert.equal(cut.getAttribute('title'), 'A very long note')
      assert.equal(own.getAttribute('title'), 'its own') // a title of its own is never replaced
      assert.equal(short.getAttribute('title'), null)
      // the column widens (the user resized, the window grew): the text fits, the title goes
      cut.scrollWidth = 150
      cut.dispatchEvent(new FakeEvent('mouseover', { bubbles: true }))
      assert.equal(cut.getAttribute('title'), null)
    } finally {
      delete globalThis.MutationObserver
    }
  }))
}

// ── third-party web components (Element) ────────────────────────────────────────────────────
{
  const { doc, el, fire } = makeDom()
  test('elements: el HTML con DATOS se sanea (scripts, on…, javascript:, data: que no es imagen, srcdoc)', withDocument(doc, () => {
    const dirty = '<p onclick="steal()">hi<script>bad()</script><a href=" java\tscript:alert(1)">l</a>'
      + '<img src="data:image/png;base64,AA" onerror="x()"><a href="data:text/html,x">d</a><a href="&#106;avascript:alert(2)">e</a><iframe srcdoc="x"></iframe><b>ok</b></p>'
    assert.equal(sanitizeElementHtml(dirty),
      '<p>hi<a>l</a><img src="data:image/png;base64,AA"><a>d</a><a>e</a><b>ok</b></p>')
    assert.equal(sanitizeElementHtml(null), '')
  }))

  test('elements: el hueco se crea UNA vez y en los renders siguientes sólo se reescriben atributos; sus eventos llegan al servidor', withDocument(doc, () => {
    const hole = el('div', { class: 'mateu-element', 'data-element-id': 'g1' })
    doc.body.appendChild(hole)
    const sink = sinkLog()
    setElementEventSink(sink)
    setElementModuleBase('http://backend:8080/')
    const atom = { elementId: 'g1', name: 'my-graph', importUrl: '/components/graph.js', attributes: { zoom: '1' },
      on: { 'node-click': 'openNode' }, content: '<b>${row}</b><script>x()</script>', asHtml: true, dataInContent: true }
    assert.equal(mountElements([atom]), 1)
    const graph = hole.firstElementChild
    assert.equal(graph.tagName, 'my-graph')
    assert.equal(graph.getAttribute('zoom'), '1')
    assert.equal(graph.innerHTML, '<b>${row}</b>', 'con datos dentro: saneado')
    const script = doc.head.querySelectorAll('script').find((s) => s.type === 'module')
    assert.equal(script.src, 'http://backend:8080/components/graph.js', 'el módulo lo sirve el backend, no la app VB')
    graph.__zoomState = 'kept'
    mountElements([{ ...atom, attributes: { zoom: '2' }, on: { 'node-click': 'openNodeV2' } }])
    assert.equal(hole.firstElementChild, graph, 'el mismo elemento: conserva su estado')
    assert.equal(graph.getAttribute('zoom'), '2')
    graph.dispatchEvent(new CustomEvent('node-click', { detail: { id: 'n7' } }))
    assert.deepEqual(sink.calls.map((c) => [c[0], c[1]]), [['openNodeV2', { event: { id: 'n7' } }]], 'la acción del ÚLTIMO render, un solo listener')
    assert.equal(doc.head.querySelectorAll('script').length, 1, 'el módulo se carga una vez')
    setElementEventSink(null)
    setElementModuleBase('')
    void fire
  }))
}

// ── an Element re-rendered with a DIFFERENT definition: what is no longer declared goes ────────
{
  const { doc, el } = makeDom()
  test("elements: an attribute, style or class the definition drops is removed — the element's own are kept", withDocument(doc, () => {
    const hole = el('div', { class: 'mateu-element', 'data-element-id': 'g2' })
    doc.body.appendChild(hole)
    const atom = { elementId: 'g2', name: 'my-plan', attributes: { disabled: '', title: 'T' }, style: 'color: red', cssClasses: 'big' }
    mountElements([atom])
    const plan = hole.firstElementChild
    assert.equal(plan.hasAttribute('disabled'), true)
    plan.setAttribute('aria-busy', 'true') // the component's own
    mountElements([{ ...atom, attributes: { title: 'T' }, style: '', cssClasses: '' }])
    assert.equal(hole.firstElementChild, plan, 'the same element')
    assert.equal(plan.hasAttribute('disabled'), false, 'dropped from the definition → removed')
    assert.equal(plan.getAttribute('title'), 'T')
    assert.equal(plan.hasAttribute('style'), false)
    assert.equal(plan.hasAttribute('class'), false)
    assert.equal(plan.getAttribute('aria-busy'), 'true', 'never written by Mateu → left alone')
  }))
}

// ── an Element of a REMOTE screen loads its module from the remote ────────────────────────────
{
  const { doc, el } = makeDom()
  test('elements: the module of an Element sent by a REMOTE screen is loaded from the remote origin', withDocument(doc, () => {
    const hole = el('div', { class: 'mateu-element', 'data-element-id': 'wf' })
    doc.body.appendChild(hole)
    setElementModuleBase('http://shell:8621/') // NOSONAR
    assert.equal(mountElements([{ elementId: 'wf', name: 'wf-remote-graph', importUrl: '/eventconductor/workflow-graph.js',
      attributes: {}, screenBase: 'http://pod:8620/_workflow' }]), 1) // NOSONAR
    const script = doc.head.querySelectorAll('script').find((s) => s.type === 'module')
    assert.equal(script.src, 'http://pod:8620/eventconductor/workflow-graph.js', 'from the remote, not the shell') // NOSONAR
    setElementModuleBase('')
  }))
}

// ── page foldout: FoldoutPanel.open = false starts folded; the layout's own selection unfolds ──
{
  const { doc, el } = makeDom()
  test("foldout: an open=false panel starts as a strip and the layout's selection (click, dot, focus) unfolds it", withDocument(doc, () => {
    resetFoldoutFolds()
    // what oj-sp-foldout-layout stamps: one container per panel, the overview first
    const container = (title) => el('div', { class: 'oj-sp-foldout-animation-container oj-sp-foldout-layout-panel-container open' },
      el('oj-sp-foldout-panel', { 'panel-title': title }))
    const layout = el('oj-sp-foldout-layout', { id: 'mateuFoldoutEl' },
      el('div', { class: 'oj-sp-foldout-layout-children-container' },
        container('Booking'), container('Payments'), container('Notes')))
    doc.body.appendChild(layout)
    const foldout = { panels: [{ title: 'Payments', open: true }, { title: 'Notes', open: false }] }
    // not every panel stamped yet → the caller retries
    assert.equal(applyFoldoutFolds(layout, { panels: [...foldout.panels, { title: 'More', open: false }] }), false)
    assert.equal(applyFoldoutFolds(layout, foldout), true)
    const [overview, payments, notes] = layout.querySelectorAll('.oj-sp-foldout-layout-panel-container')
    const panelIn = (c) => c.querySelector('oj-sp-foldout-panel')
    let revealed = 0
    notes.scrollIntoView = () => { revealed++ }
    assert.ok(panelIn(notes).classList.contains(FOLDED_CLASS), 'Notes starts folded')
    assert.equal(notes.getAttribute('aria-expanded'), 'false')
    assert.equal(notes.getAttribute('title'), chromeText('foldoutUnfold', { title: 'Notes' }))
    assert.ok(!panelIn(payments).classList.contains(FOLDED_CLASS), 'an open panel is untouched')
    assert.equal(payments.getAttribute('aria-expanded'), null)
    assert.ok(!panelIn(overview).classList.contains(FOLDED_CLASS))
    // selecting ANOTHER panel leaves it folded
    layout.dispatchEvent(new CustomEvent('selectedPanelChanged', { detail: { value: 1 } }))
    assert.ok(panelIn(notes).classList.contains(FOLDED_CLASS))
    assert.equal(revealed, 0)
    // the layout selects Notes (its container clicked/focused, or its page dot): it unfolds
    layout.dispatchEvent(new CustomEvent('selectedPanelChanged', { detail: { value: 2 } }))
    assert.ok(!panelIn(notes).classList.contains(FOLDED_CLASS), 'unfolded')
    assert.equal(notes.getAttribute('aria-expanded'), 'true')
    assert.equal(notes.getAttribute('title'), null)
    assert.equal(revealed, 1, 'the unfolded panel is brought into view')
    // an action re-projects the page: it stays unfolded, and the listener is not wired twice
    applyFoldoutFolds(layout, { panels: foldout.panels.map((p) => ({ ...p })) })
    assert.ok(!panelIn(notes).classList.contains(FOLDED_CLASS))
    layout.dispatchEvent(new CustomEvent('selectedPanelChanged', { detail: { value: 2 } }))
    assert.equal(revealed, 1)
    resetFoldoutFolds()
  }))
  test('foldout with the overview on top (orientation horizontal): the panel containers are the wire panels', withDocument(doc, () => {
    resetFoldoutFolds()
    const container = (title) => el('div', { class: 'oj-sp-foldout-layout-panel-container' }, el('oj-sp-foldout-panel', { 'panel-title': title }))
    const layout = el('oj-sp-foldout-layout', { id: 'mateuFoldoutTop' }, container('Payments'), container('Notes'))
    doc.body.appendChild(layout)
    const foldout = { overviewOnTop: true, panels: [{ title: 'Payments', open: true }, { title: 'Notes', open: false }] }
    assert.equal(applyFoldoutFolds(layout, foldout), true)
    const [payments, notes] = layout.querySelectorAll('.oj-sp-foldout-layout-panel-container')
    assert.ok(notes.querySelector('oj-sp-foldout-panel').classList.contains(FOLDED_CLASS), 'Notes (container 1) is the folded one')
    assert.ok(!payments.querySelector('oj-sp-foldout-panel').classList.contains(FOLDED_CLASS))
    notes.scrollIntoView = () => {}
    layout.dispatchEvent(new CustomEvent('selectedPanelChanged', { detail: { value: 1 } }))
    assert.ok(!notes.querySelector('oj-sp-foldout-panel').classList.contains(FOLDED_CLASS), 'selecting it unfolds it')
    resetFoldoutFolds()
  }))
}

// ── display: cookies, context menu, registered components, BPMN, chat ───────────────────────
{
  const { doc, el, fire } = makeDom()
  test('display: la banda de cookies se esconde si ya se aceptó; Aceptar escribe la cookie y la esconde', withDocument(doc, () => {
    globalThis.MutationObserver = FakeObserver
    try {
      const band = el('div', { 'data-mateu-cookie': 'consent' }, el('oj-button', { 'data-mateu-cookie-dismiss': true }, el('span', { text: 'OK' })))
      doc.body.appendChild(band)
      installCookieConsent(doc)
      assert.equal(band.hidden, false)
      fire(band.querySelector('span'), 'click')
      assert.equal(band.hidden, true)
      assert.match(doc.cookie, /^consent=dismiss; max-age=31536000; path=\/; SameSite=Lax$/)
      const again = el('div', { 'data-mateu-cookie': 'consent' })
      doc.body.appendChild(again)
      FakeObserver.last.fn([{ type: 'childList', addedNodes: [again] }])
      assert.equal(again.hidden, true, 'con la cookie puesta, no vuelve a salir')
    } finally { delete globalThis.MutationObserver }
  }))

  test('display: el botón derecho sobre el contenido abre SU menú contextual', () => {
    const { doc: d, el: e, fire: f } = makeDom()
    const menu = e('oj-menu')
    const opened = []
    menu.open = (ev) => opened.push(ev.type)
    const target = e('span', { text: 'Row 1' })
    d.body.appendChild(e('div', {}, e('div', {}, target), e('div', { class: 'mateu-context-menu', 'data-mateu-context-menu': 'true' }, menu)))
    installContextMenus(d)
    const ev = f(target, 'contextmenu')
    assert.deepEqual(opened, ['contextmenu'])
    assert.ok(ev.defaultPrevented, 'no sale el menú del navegador')
    // far away (more than five levels above there is no menu): the browser's
    const plain = e('p', { text: 'elsewhere' })
    let deep = plain
    for (let i = 0; i < 6; i++) deep = e('div', {}, deep)
    d.body.appendChild(deep)
    assert.equal(f(plain, 'contextmenu').defaultPrevented, false)
    assert.equal(opened.length, 1)
  })

  test('display: un componente registrado se monta en su hueco con sus props; si falla, se dice', () => {
    const { doc: d, el: e } = makeDom()
    globalThis.MutationObserver = FakeObserver
    try {
      const mounts = []
      registerCustomComponent('floor-plan', (slot, props) => { mounts.push(props); slot.textContent = 'plan of ' + props.floor; return () => mounts.push('cleanup') })
      registerCustomComponent('broken', () => { throw new Error('nope') })
      const slot = e('div', { 'data-mateu-custom': 'floor-plan', 'data-mateu-custom-props': '{"floor":3}' })
      const bad = e('div', { 'data-mateu-custom': 'broken', 'data-mateu-custom-props': '{}' })
      d.body.appendChild(slot); d.body.appendChild(bad)
      installCustomComponents(d)
      assert.equal(slot.textContent, 'plan of 3')
      assert.match(bad.textContent, /nope/)
      slot.setAttribute('data-mateu-custom-props', '{"floor":4}')
      FakeObserver.last.fn([{ type: 'attributes', target: slot }])
      assert.deepEqual(mounts, [{ floor: 3 }, 'cleanup', { floor: 4 }], 'props nuevas: se limpia el anterior y se vuelve a montar')
    } finally { delete globalThis.MutationObserver }
  })

  test('display: el BPMN se dibuja como SVG (tareas, eventos, compuertas, flujos con etiqueta); vacío, se dice', () => {
    const { doc: d, el: e } = makeDom()
    const box = e('div', { id: 'bp' })
    d.body.appendChild(box)
    drawBpmn(box, { minX: 0, minY: 0, width: 400, height: 100,
      nodes: [{ kind: 'event', x: 0, y: 40, w: 20, h: 20, label: 'Start' }, { kind: 'task', x: 60, y: 30, w: 100, h: 40, label: 'Check the guest documents now please' },
        { kind: 'gateway', x: 200, y: 30, w: 40, h: 40 }, { kind: 'end', x: 300, y: 40, w: 20, h: 20 }],
      flows: [{ points: [[20, 50], [60, 50]], label: 'go' }] })
    const svg = box.querySelector('svg')
    assert.equal(svg.getAttribute('viewBox'), '0 0 400 100')
    assert.equal(svg.querySelectorAll('circle').length, 2)
    assert.ok(svg.querySelector('circle.mateu-bpmn-end'))
    assert.equal(svg.querySelectorAll('polygon').length, 1)
    assert.equal(svg.querySelector('polyline').getAttribute('marker-end'), 'url(#bp-arrow)')
    assert.ok(svg.querySelectorAll('tspan').length >= 2, 'un nombre largo se parte en líneas')
    globalThis.MutationObserver = FakeObserver
    try {
      const empty = e('div', { 'data-mateu-bpmn': '{"nodes":[]}' })
      d.body.appendChild(empty)
      installBpmn(d)
      assert.equal(empty.textContent, chromeText('emptyProcess'))
    } finally { delete globalThis.MutationObserver }
  })

  test('display: el componente Chat pinta el turno del usuario ESCAPADO y el error del asistente', async () => {
    const { doc: d, el: e, fire: f } = makeDom()
    globalThis.MutationObserver = FakeObserver
    globalThis.location = { pathname: '/bookings' }
    const realFetch = globalThis.fetch
    const sent = []
    globalThis.fetch = async (url, init) => { sent.push([url, JSON.parse(init.body)]); return { ok: false, status: 503, text: async () => 'down' } }
    try {
      const box = e('div', { id: 'chat1', 'data-mateu-chat-url': '/agent/chat' })
      d.body.appendChild(box)
      installChatComponents(d)
      const input = box.querySelector('textarea')
      assert.equal(input.getAttribute('aria-label'), chromeText('chatInputLabel'))
      assert.equal(box.querySelector('.mateu-chat-log').getAttribute('aria-live'), 'polite')
      input.value = '<img src=x onerror=alert(1)> hello'
      f(input, 'keydown', { key: 'Enter' })
      await sleep(5)
      assert.equal(sent[0][0], '/agent/chat')
      assert.equal(sent[0][1].message, '<img src=x onerror=alert(1)> hello')
      const turns = box.querySelectorAll('.mateu-chat-turn')
      assert.equal(turns[0].querySelector('img'), null, 'el texto del usuario no es HTML')
      assert.match(turns[0].innerHTML, /&lt;img src=x onerror=alert\(1\)&gt; hello/)
      assert.match(turns[1].textContent, /503/)
      assert.equal(input.value, '')
      f(input, 'keydown', { key: 'Enter', shiftKey: true })
      await sleep(5)
      assert.equal(sent.length, 1, 'Shift+Enter es salto de línea; vacío no se envía')
    } finally {
      globalThis.fetch = realFetch
      delete globalThis.location
      delete globalThis.MutationObserver
    }
  })

  test('display: the Chat component hands the agent events to the shell dispatcher WHILE the answer streams, and shows progress and tokens', async () => {
    const { doc: d, el: e, fire: f } = makeDom()
    globalThis.MutationObserver = FakeObserver
    globalThis.location = { pathname: '/bookings' }
    const realFetch = globalThis.fetch
    const enc = new TextEncoder()
    const chunks = [
      'data: {"event":"agent-status","detail":{"phase":"thinking","text":"Looking it up"}}\n\n',
      'data: {"event":"navigation-requested","detail":{"route":"/orders","serverSideType":"a.B"}}\n\n',
      'data: {"inputTokens":3,"outputTokens":5}\n\n',
      'data: Done\n\n',
    ]
    let i = 0
    let statusMidStream = ''
    let streamEnded = false
    globalThis.fetch = async () => ({ ok: true, body: { getReader: () => ({ read: async () => {
      // before the last chunk, the status the first chunk set must be painted: wait for it (bounded), then read it
      if (i === 3) {
        await waitFor(() => box.querySelector('.mateu-chat-status').textContent !== '', 'the mid-stream status').catch(() => {})
        statusMidStream = box.querySelector('.mateu-chat-status').textContent
      }
      if (i >= chunks.length) streamEnded = true
      return i < chunks.length ? { done: false, value: enc.encode(chunks[i++]) } : { done: true }
    } }) } })
    const seen = []
    setChatEventHost({ registry: () => null, navigate: async (n) => { seen.push([n, i]) } })
    let box
    try {
      box = e('div', { id: 'chat2', 'data-mateu-chat-url': '/agent/chat', 'data-mateu-chat-upload': '/agent/upload' })
      d.body.appendChild(box)
      installChatComponents(d)
      assert.ok(box.querySelector('.mateu-chat-attach'), 'with an upload endpoint: the attach button')
      const input = box.querySelector('textarea')
      input.value = 'take me to orders'
      f(input, 'keydown', { key: 'Enter' })
      // the whole answer consumed and painted (the final turn shows it), not a fixed sleep
      await waitFor(() => streamEnded && /Done/.test(box.querySelectorAll('.mateu-chat-turn')[1]?.textContent ?? '')
        && box.querySelector('.mateu-chat-status').textContent === '', 'the streamed answer')
      assert.deepEqual(seen[0][0], { route: '/orders', serverSideType: 'a.B' })
      assert.ok(seen[0][1] < chunks.length, 'handled before the stream ended')
      assert.equal(statusMidStream, 'Looking it up')
      assert.equal(box.querySelector('.mateu-chat-tokens').textContent, 'Tokens: input 3 · output 5')
      assert.equal(box.querySelector('.mateu-chat-status').textContent, '')
      assert.match(box.querySelectorAll('.mateu-chat-turn')[1].textContent, /Done/)
    } finally {
      setChatEventHost(null)
      globalThis.fetch = realFetch
      delete globalThis.location
      delete globalThis.MutationObserver
    }
  })
}

// ── the action of a fact in the oj-sp header (the pencil next to EMPRESA) ─────────────────────
// oj-sp paints each contextualInfo fact as <div id="<uid>_contextualInfo<i>-labelled-by"> (label)
// + <div id="<uid>_contextualInfo<i>"> (value) inside a flex item; the button goes after the value.
const ojSpHeader = (e, facts, actions) => {
  const items = facts.map((f, i) => e('div', { class: 'oj-flex-item oj-flex' },
    e('div', { id: 'h1_contextualInfo' + i + '-labelled-by', text: f.label }),
    e('div', { id: 'h1_contextualInfo' + i, text: f.value })))
  return e('oj-sp-header-general-overview', actions ? { 'data-mateu-fact-actions': JSON.stringify(actions) } : {}, e('div', {}, ...items))
}
const companyAction = { index: 1, actionId: 'changeCompany', parameters: { stayId: 'S-1' }, label: 'Cambiar empresa', iconClass: 'oj-ux-ico-edit' }

test('fact action: el botón de icono va JUSTO tras el valor de SU fact, con su nombre accesible', () => {
  const { doc, el } = makeDom()
  const header = ojSpHeader(el, [{ label: 'TOTAL RESERVA', value: '€ 4.890,00' }, { label: 'EMPRESA', value: 'Acme' }], [companyAction])
  doc.body.appendChild(header)
  decorateFactActions(header, doc)
  const buttons = header.querySelectorAll('.mateu-fact-action')
  assert.equal(buttons.length, 1)
  const value = header.querySelectorAll('[id]').find((x) => x.id === 'h1_contextualInfo1')
  const row = value.parentNode.childNodes
  assert.equal(row[row.indexOf(value) + 1], buttons[0], 'tras el valor, en su línea')
  assert.equal(buttons[0].getAttribute('aria-label'), 'Cambiar empresa')
  assert.equal(buttons[0].getAttribute('title'), 'Cambiar empresa')
  assert.equal(buttons[0].querySelector('span').getAttribute('class'), 'oj-ux-ico-edit')
  // idempotent: another pass (the observer) adds and moves nothing
  decorateFactActions(header, doc)
  assert.equal(header.querySelectorAll('.mateu-fact-action').length, 1)
  // another record without action: the button goes away
  header.setAttribute('data-mateu-fact-actions', '')
  decorateFactActions(header, doc)
  assert.equal(header.querySelectorAll('.mateu-fact-action').length, 0)
})

test('fact action: oj-sp repinta la fila y el botón vuelve; un fact que oj-sp no muestra no rompe nada', () => {
  const { doc, el } = makeDom()
  const header = ojSpHeader(el, [{ label: 'EMPRESA', value: 'Acme' }], [{ ...companyAction, index: 0 }, { ...companyAction, index: 5 }])
  doc.body.appendChild(header)
  decorateFactActions(header, doc)
  // oj-sp re-renders the value (a new element, the old one gone)
  const old = header.querySelectorAll('[id]').find((x) => x.id === 'h1_contextualInfo0')
  const parent = old.parentNode
  for (const c of [...parent.childNodes]) c.remove()
  parent.appendChild(el('div', { id: 'h1_contextualInfo0-labelled-by', text: 'EMPRESA' }))
  parent.appendChild(el('div', { id: 'h1_contextualInfo0', text: 'Globex' }))
  decorateFactActions(header, doc)
  assert.equal(header.querySelectorAll('.mateu-fact-action').length, 1)
  assert.equal(parent.childNodes[2].getAttribute('data-action-id'), 'changeCompany')
})

test('fact action: el clic lanza SU acción con SUS parámetros por el canal de la página', () => {
  const { doc, el } = makeDom()
  const header = ojSpHeader(el, [{ label: 'TOTAL', value: '1' }, { label: 'EMPRESA', value: 'Acme' }], [companyAction])
  doc.body.appendChild(header)
  const sink = sinkLog()
  setFactActionSink(sink)
  installFactActions(doc)
  const button = header.querySelector('.mateu-fact-action')
  button.querySelector('span').click()
  assert.deepEqual(sink.calls, [['changeCompany', { stayId: 'S-1' }, {}]])
  setFactActionSink(null)
})

// ── the KPI band (oj-sp-scoreboard): its drill-in — and nothing else added ────────────────────
// oj-sp paints each item as <div id="<id>_kpi_<key>" class="oj-sp-scoreboard-card-container"> with
// the title in .oj-sp-scoreboard-metric-card-title; the keys are the item ids ('k<i>').
const ojSpScoreboard = (e, titles) => e('oj-sp-scoreboard', { class: 'mateu-sp-scoreboard' }, ...titles.map((t, i) =>
  e('div', { id: 'sb1_kpi_k' + i, class: 'oj-sp-scoreboard-card-container' },
    e('span', { class: 'oj-sp-scoreboard-metric-card-title', text: t }))))
const kpiAtom = { isScoreboard: true, metrics: [
  { title: 'Revenue', actionId: '' },
  { title: 'Orders', actionId: 'openOrders', parameters: { x: 1 }, surfaceId: 's1' },
  { title: 'NPS', actionId: '' }] }

test('scoreboard: the drilling card is marked and the card stays as Spectra draws it (no icon added); idempotent', () => {
  const { doc, el } = makeDom()
  const host = ojSpScoreboard(el, ['Revenue', 'Orders', 'NPS'])
  doc.body.appendChild(host)
  decorateScoreboard(host, { ...kpiAtom, metrics: kpiAtom.metrics.map((m) => ({ ...m, iconClass: 'oj-ux-ico-currency', iconText: '🛒' })) }, doc)
  const titles = host.querySelectorAll('.oj-sp-scoreboard-metric-card-title')
  // "pure KPI, like in Spectra": not even a stale icon field adds anything in front of the title
  for (const t of Array.from(titles)) assert.equal(t.querySelectorAll('*').length, 0, 'the title is its text only')
  assert.equal(host.querySelectorAll('.mateu-kpi-icon').length, 0)
  assert.equal(host.querySelectorAll('.mateu-kpi-actionable').length, 1)
  assert.equal(host.querySelectorAll('.mateu-kpi-actionable')[0].id, 'sb1_kpi_k1')
  decorateScoreboard(host, kpiAtom, doc)
  assert.equal(host.querySelectorAll('.mateu-kpi-actionable').length, 1, 'another pass adds nothing')
})

test('scoreboard: the list item action of a drilling card runs ITS action (any other card, nothing)', () => {
  const { doc, el } = makeDom()
  const host = ojSpScoreboard(el, ['Revenue', 'Orders', 'NPS'])
  doc.body.appendChild(host)
  const sink = sinkLog()
  setScoreboardActionSink(sink)
  setScoreboardDataResolver(() => kpiAtom)
  installScoreboards(doc)
  // oj-list-view's ojItemAction does not have to bubble: it is heard in the capture phase
  const card = host.querySelectorAll('[id]').find((x) => x.id === 'sb1_kpi_k1')
  card.dispatchEvent(new FakeEvent('ojItemAction', { bubbles: false, detail: { context: { key: 'k1' } } }))
  card.dispatchEvent(new FakeEvent('ojItemAction', { bubbles: false, detail: { context: { key: 'k0' } } }))
  assert.deepEqual(sink.calls, [['openOrders', { x: 1 }, { fromNested: false, surfaceId: 's1' }]])
  assert.equal(scoreboardDrillInOf(kpiAtom, 'k9'), null)
  setScoreboardActionSink(null)
  setScoreboardDataResolver(null)
})

test('WCAG 1.3.5: a field\'s autocomplete token reaches its native input; the field atom carries it', () => {
  const { doc } = makeDom()
  const host = doc.createElement('oj-input-text')
  host.setAttribute('data-autocomplete', 'given-name')
  const input = doc.createElement('input')
  host.appendChild(input)
  const plain = doc.createElement('oj-input-text')
  const plainInput = doc.createElement('input')
  plain.appendChild(plainInput)
  doc.body.appendChild(host)
  doc.body.appendChild(plain)
  assert.equal(applyInputPurpose(doc.body), 1)
  assert.equal(input.getAttribute('autocomplete'), 'given-name')
  assert.equal(plainInput.getAttribute('autocomplete'), null)
  assert.equal(applyInputPurpose(doc.body), 0, 'idempotent')
  assert.equal(fieldWidgetOf({ fieldId: 'e', dataType: 'string', stereotype: 'email', autocomplete: 'email' }, {}, { value: '' }).autocomplete, 'email')
  assert.equal(fieldWidgetOf({ fieldId: 'e', dataType: 'string', autocomplete: 'email', readOnly: true }, {}, { value: '' }).autocomplete, null)
})

test('a disabled header action Spectra pushed into its «More Actions» overflow gives its reason to the menu entry', () => {
  const { doc } = makeDom()
  const host = doc.createElement('oj-sp-header-general-overview')
  host.setAttribute('secondary-actions', '[[ x ]]')
  const shown = doc.createElement('button')
  shown.textContent = 'Edit'
  host.appendChild(shown)
  doc.body.appendChild(host)
  // JET draws the overflow menu in a popup layer under <body>, outside the header
  const layer = doc.createElement('div')
  layer.setAttribute('role', 'menu')
  const invoice = doc.createElement('div')
  invoice.setAttribute('role', 'menuitem')
  invoice.setAttribute('aria-disabled', 'true')
  invoice.textContent = 'Invoice'
  const archive = doc.createElement('div')
  archive.setAttribute('role', 'menuitem')
  archive.textContent = 'Archive'
  layer.appendChild(invoice)
  layer.appendChild(archive)
  doc.body.appendChild(layer)
  host.secondaryActions = [
    { id: 'edit', label: 'Edit' },
    { id: 'invoice', label: 'Invoice', display: 'disabled', reason: 'Only open orders can be invoiced' },
    { id: 'archive', label: 'Archive' },
  ]
  assert.equal(applyActionReasons(doc.body), 1)
  assert.equal(invoice.getAttribute('aria-description'), 'Only open orders can be invoiced')
  assert.equal(invoice.getAttribute('title'), 'Only open orders can be invoiced')
  assert.equal(archive.getAttribute('aria-description'), null)
  assert.equal(shown.getAttribute('aria-description'), null)
  // on again: the entry loses the reason
  host.secondaryActions = [{ id: 'edit', label: 'Edit' }, { id: 'invoice', label: 'Invoice' }, { id: 'archive', label: 'Archive' }]
  assert.equal(applyActionReasons(doc.body), 0)
  assert.equal(invoice.getAttribute('aria-description'), null)
  assert.equal(invoice.getAttribute('title'), null)
  // drawn in the header after all: the button gets it, a same-named menu entry elsewhere does not
  const inv = doc.createElement('button')
  inv.textContent = 'Invoice'
  host.appendChild(inv)
  host.secondaryActions = [{ id: 'invoice', label: 'Invoice', display: 'disabled', reason: 'Closed' }]
  assert.equal(applyActionReasons(doc.body), 1)
  assert.equal(inv.getAttribute('aria-description'), 'Closed')
  assert.equal(invoice.getAttribute('aria-description'), null)
})

test('a disabled header action gives its reason to the button Spectra draws (description + tooltip)', async () => {
  const { doc } = makeDom()
  const host = doc.createElement('oj-sp-smart-filter-search')
  host.setAttribute('primary-action', '[[ x ]]')
  const open = doc.createElement('button')
  open.setAttribute('aria-label', 'Open')
  open.setAttribute('disabled', '')
  const other = doc.createElement('button')
  other.textContent = 'Import'
  host.appendChild(open)
  host.appendChild(other)
  doc.body.appendChild(host)
  host.primaryAction = { label: 'Open', display: 'disabled', reason: 'Select one order' }
  host.secondaryActions = [{ id: 'import', label: 'Import' }]
  assert.equal(applyActionReasons(doc.body), 1)
  assert.equal(open.getAttribute('aria-description'), 'Select one order')
  assert.equal(open.getAttribute('title'), 'Select one order')
  assert.equal(other.getAttribute('aria-description'), null)
  host.primaryAction = { label: 'Open' }
  assert.equal(applyActionReasons(doc.body), 0)
  assert.equal(open.getAttribute('aria-description'), null, 'on again: the reason goes')
  assert.equal(open.getAttribute('title'), null)
  // installed: applied at once, and again on each redraw the observer reports (once per frame)
  globalThis.MutationObserver = FakeObserver
  host.primaryAction = { label: 'Open', display: 'disabled', reason: 'Select one order' }
  installActionReasons(doc)
  assert.equal(open.getAttribute('aria-description'), 'Select one order')
  host.primaryAction = { label: 'Open' }
  FakeObserver.last.fn([])
  FakeObserver.last.fn([])
  await sleep(5)
  assert.equal(open.getAttribute('aria-description'), null)
  installActionReasons(doc)
  // the input-purpose installer works the same way
  const field = doc.createElement('oj-input-text')
  field.setAttribute('data-autocomplete', 'email')
  const inner = doc.createElement('input')
  field.appendChild(inner)
  doc.body.appendChild(field)
  installInputPurpose(doc)
  assert.equal(inner.getAttribute('autocomplete'), 'email')
  FakeObserver.last.fn([])
  await sleep(5)
  delete globalThis.MutationObserver
})

test('menu tree: the groups\' expand icons leave the accessibility tree (the treeitem says and does it)', () => {
  const { doc } = makeDom()
  const list = doc.createElement('oj-navigation-list')
  list.setAttribute('role', 'tree')
  const group = doc.createElement('div')
  group.setAttribute('role', 'presentation')
  const icon = doc.createElement('a')
  icon.setAttribute('role', 'button')
  icon.className = 'oj-component-icon oj-navigationlist-collapse-icon'
  icon.setAttribute('aria-label', 'Desplegar Reports Monthly')
  const item = doc.createElement('a')
  item.setAttribute('role', 'treeitem')
  item.setAttribute('aria-expanded', 'false')
  group.appendChild(icon)
  group.appendChild(item)
  list.appendChild(group)
  doc.body.appendChild(list)
  assert.equal(silenceNavCollapseIcons(list), 1)
  assert.equal(icon.getAttribute('role'), 'presentation')
  assert.equal(icon.getAttribute('aria-hidden'), 'true')
  assert.equal(icon.getAttribute('aria-label'), null, 'no Spanish leftover naming the whole group')
  assert.equal(item.getAttribute('aria-expanded'), 'false', 'the treeitem keeps saying it')
  assert.equal(silenceNavCollapseIcons(list), 0, 'idempotent')
  assert.equal(silenceNavCollapseIcons(null), 0)
})

test('@FieldAction: buttons after the field host, a press sends _fieldId and the value on screen; gone with the field', async () => {
  const { doc, el, fire } = makeDom()
  const form = el('oj-form-layout')
  const desc = el('oj-input-text', { 'data-field-id': 'description' })
  desc.value = 'Typed text'
  const note = el('oj-input-text', { 'data-field-id': 'note' })
  form.appendChild(desc); form.appendChild(note)
  doc.body.appendChild(form)
  const field = (id, fieldActions) => ({ type: 'FormField', fieldId: id, dataType: 'string', fieldActions })
  const reg = {
    contexts: {
      __root__: { tree: { type: 'Form', children: [field('description', [
        { actionId: 'fieldaction-description-review', label: 'Review', icon: 'vaadin:eye' },
        { actionId: 'fieldaction-description-cleanUp', label: 'Clean up' },
        { actionId: '', label: 'no id' }]), field('note')] } },
      island1: { tree: { type: 'Form', children: [field('isle', [{ actionId: 'fieldaction-isle-go', label: 'Go' }])] } },
      drawer: { tree: { type: 'Form', children: [field('inDrawer', [{ actionId: 'x', label: 'X' }])] } },
    },
    stack: ['drawer'],
  }
  setFieldActionContexts(reg, '__root__')
  assert.deepEqual([...currentFieldActions().keys()].sort(), ['description', 'isle'], 'host + surfaces, not overlays')
  const sink = sinkLog()
  setFieldActionSink(sink)
  installFieldActions(doc)
  const row = desc.nextElementSibling
  assert.equal(row.getAttribute('data-field-actions-for'), 'description')
  const buttons = row.children
  assert.deepEqual(buttons.map((b) => b.getAttribute('data-action-id')), ['fieldaction-description-review', 'fieldaction-description-cleanUp'])
  assert.equal(buttons[1].getAttribute('label'), 'Clean up')
  assert.equal(note.nextElementSibling, null, 'a field without actions gets nothing')
  fire(buttons[0], 'ojAction')
  assert.deepEqual(sink.calls, [['fieldaction-description-review', { _fieldId: 'description', _value: 'Typed text' }, {}]])
  applyFieldActions(doc)
  assert.equal(form.children.length, 3, 'idempotent')
  // an island's field: the action goes back to its surface; no sink → nothing is sent
  const isle = el('oj-input-text', { 'data-field-id': 'isle' })
  doc.body.appendChild(isle)
  refreshFieldActionsSoon(doc)
  refreshFieldActionsSoon(doc)
  await sleep(5)
  fire(isle.nextElementSibling.children[0], 'ojAction')
  assert.deepEqual(sink.calls[1], ['fieldaction-isle-go', { _fieldId: 'isle', _value: null }, { surfaceId: 'island1' }])
  setFieldActionSink(null)
  fire(isle.nextElementSibling.children[0], 'ojAction')
  assert.equal(sink.calls.length, 2)
  // a row whose host moved away is dropped; a host without a parent is skipped
  const orphan = el('div', { 'data-field-actions-for': 'description', class: 'mateu-field-actions' })
  doc.body.appendChild(orphan)
  setFieldActionContexts({ contexts: { __root__: { tree: { type: 'Form', children: [field('note')] } } } })
  applyFieldActions(doc)
  assert.equal(form.children.length, 2, 'the row goes when the field no longer declares actions')
  assert.equal(orphan.parentNode, null)
  setFieldActionContexts(null)
  applyFieldActions(null)
  installFieldActions(null)
  refreshFieldActionsSoon(null)
  assert.deepEqual(fieldActionRequestOf({ actionId: 'a' }, 'f', undefined), { actionId: 'a', parameters: { _fieldId: 'f', _value: null } })
  assert.deepEqual(fieldActionsOfField(null), [])
})


test('multilingual: the rules are libs/mateu multilingual.ts\' (same cases)', () => {
  const c = multilingualConfigOf([{ key: 'languages', value: 'es, en ,es,' }, { key: 'translateActionId', value: 'translate-description' }])
  assert.deepEqual(c, { languages: ['es', 'en'], multiline: false, translatable: true, autoTranslate: false, translateActionId: 'translate-description' })
  assert.equal(initialLanguage(['es', 'pt-BR'], 'pt'), 'pt-BR')
  assert.equal(initialLanguage(['es', 'en'], 'fr'), 'es')
  assert.equal(preferredText({ es: ' ', en: 'Table' }, 'es'), 'Table')
  assert.deepEqual(withText({ es: 'Mesa', en: 'Table' }, 'en', ''), { es: 'Mesa' })
  const four = multilingualConfigOf({ languages: 'es,en,de,fr' })
  assert.deepEqual(translationTargets(four, 'es', { es: 'Mesa', en: 'Table', de: 'x' }, new Set(['de']), false), ['de', 'fr'])
  assert.deepEqual(translationTargets(four, 'es', { es: 'a', en: 'b', de: 'c', fr: 'd' }, new Set(), true), ['en', 'de', 'fr'])
  const merged = mergeTranslations({ es: 'Mesa', de: 'Tisch' }, new Set(), { en: 'Table', de: 'X', fr: 'Y' }, snapshotOf({ es: 'Mesa' }, ['en', 'de']))
  assert.deepEqual(merged.texts, { es: 'Mesa', de: 'Tisch', en: 'Table' })
  assert.deepEqual([...merged.machine], ['en'])
})

test('multilingual field: switch, type, commit on change, translate through the owner, read-only text', async () => {
  const { doc, win, fire } = makeDom()
  defineMultilingualField(win)
  const calls = []
  setMultilingualContexts({ contexts: { __root__: { tree: { type: 'X' } } } }, '__root__',
    () => [{ fieldId: 'description', stereotype: 'multilingual' }])
  setMultilingualCall(async (base, ctx, actionId, parameters) => {
    calls.push({ actionId, parameters })
    return { fragments: [{ data: { _translations: { en: 'Table', de: 'Tisch' } } }] }
  })
  const f = doc.createElement('mateu-multilingual-field')
  f.setAttribute('data-field-id', 'description')
  f.setAttribute('aria-label', 'Description')
  f.setAttribute('data-texts', JSON.stringify({ es: 'Mesa' }))
  f.setAttribute('data-attributes', JSON.stringify([{ key: 'languages', value: 'es,en,de' }, { key: 'translateActionId', value: 'translate-description' }]))
  const values = []
  f.addEventListener('valueChanged', (e) => values.push(e.detail.value))
  doc.body.appendChild(f)
  const tabs = () => [...f.querySelectorAll('[role=tab]')]
  assert.deepEqual(tabs().map((t) => t.textContent), ['ES', 'EN', 'DE'])
  assert.equal(f.getAttribute('data-language'), 'es')
  const input = f.querySelector('.mateu-multilingual-input')
  assert.equal(input.value, 'Mesa')
  assert.equal(input.getAttribute('aria-label').startsWith('Description ('), true)
  input.value = 'Mesa grande'
  fire(input, 'input')
  assert.deepEqual(values, [], 'nothing leaves while typing')
  fire(input, 'change')
  assert.deepEqual(values, [{ es: 'Mesa grande' }])
  // the page binding back what was emitted does not redraw (the focus stays)
  const before = f.querySelector('.mateu-multilingual-input')
  f.setAttribute('data-texts', JSON.stringify({ es: 'Mesa grande' }))
  assert.equal(f.querySelector('.mateu-multilingual-input'), before)
  fire(tabs()[1], 'click')
  assert.equal(f.getAttribute('data-language'), 'en')
  fire(tabs()[0], 'click')
  fire([...f.querySelectorAll('button')].find((b) => b.className === 'mateu-multilingual-translate'), 'click')
  await sleep(5)
  assert.deepEqual(calls, [{ actionId: 'translate-description', parameters: { _text: 'Mesa grande', _from: 'es', _targets: ['en', 'de'] } }])
  assert.deepEqual(values.at(-1), { es: 'Mesa grande', en: 'Table', de: 'Tisch' })
  assert.equal(tabs()[1].textContent, 'EN*')
  // read-only: one text, the widget flag and the read-only display
  f.setAttribute('readonly', '')
  assert.equal(f.querySelector('.mateu-multilingual-input'), null)
  assert.equal(f.querySelector('.mateu-multilingual-text').textContent, 'Mesa grande')
  const widget = fieldWidgetOf({ fieldId: 'description', stereotype: 'multilingual', dataType: 'string', attributes: [] }, {}, { value: { es: 'Mesa' } })
  assert.equal(widget.isMultilingual, true)
  assert.equal(widget.isText, false)
  assert.equal(widget.multilingualTexts, '{"es":"Mesa"}')
})

test('bulk bar (§4) on the page: a table\'s selection shows it (its own host, or by data-bulk-for), Clear selection unchecks the table and hides it', () => {
  const { doc, el, fire } = makeDom()
  installBulkBars(doc)
  installBulkBars(doc) // once per document
  const rows = JSON.stringify([{ sku: 'L1', _rowNumber: 0 }, { sku: 'L2', _rowNumber: 1 }])
  const keySet = (...k) => ({ values: () => k, clear: () => keySet() })
  // a grid field: the bar and its table share a host
  const host = el('div', { 'data-bulk-host': 'true' })
  const bar = el('div', { class: 'mateu-bulk-bar', hidden: '', 'data-bulk-field': 'lines', 'data-bulk-rows': rows, 'data-count-text': '{count} selected' })
  const count = el('span', { class: 'mateu-bulk-count' })
  const rule = el('oj-button', { 'data-bulk-rule': JSON.stringify({ enabledWhen: 'selectionCount == 1', disabledReason: 'Select one row' }) })
  const menu = el('oj-menu')
  let menuRefreshed = 0
  menu.refresh = () => { menuRefreshed++; throw new Error('not upgraded') }
  const toolbar = el('oj-toolbar')
  let toolbarRefreshed = 0
  toolbar.refresh = () => { toolbarRefreshed++ }
  const clear = el('oj-button', { class: 'mateu-bulk-clear' })
  toolbar.appendChild(rule); toolbar.appendChild(clear)
  bar.appendChild(count); bar.appendChild(toolbar); bar.appendChild(menu)
  const table = el('oj-table', { id: 'linesTable' })
  host.appendChild(bar); host.appendChild(table)
  doc.body.appendChild(host)
  table.selected = { row: keySet(0) }
  fire(table, 'selectedChanged', { detail: { value: { row: keySet(0) } } })
  assert.equal(bar.hidden, false)
  assert.equal(count.textContent, '1 selected')
  assert.equal(rule.disabled, false)
  assert.ok(menuRefreshed >= 1 && toolbarRefreshed >= 1)
  fire(table, 'selectedChanged', { detail: { value: { row: keySet(0, 1) } } })
  assert.equal(count.textContent, '2 selected')
  assert.equal(rule.disabled, true)
  assert.equal(rule.getAttribute('aria-description'), 'Select one row')
  table.selected = { row: keySet(0, 1) }
  fire(clear, 'ojAction')
  assert.equal(bar.hidden, true)
  assert.deepEqual([...table.selected.row.values()], [], 'the table is unchecked')
  // a listing: the bar names its table (data-bulk-for); bad rows read as none
  const listingBar = el('div', { class: 'mateu-bulk-bar', hidden: '', 'data-bulk-for': 'listingTable', 'data-bulk-rows': 'not json' })
  const listingTable = el('oj-table', { id: 'listingTable' })
  doc.body.appendChild(listingBar); doc.body.appendChild(listingTable)
  fire(listingTable, 'selectedChanged', { detail: { value: { row: keySet(0) } } })
  assert.equal(listingBar.hidden, true)
  // a table with no bar, another element, an unrelated action: nothing happens
  const lone = el('oj-table')
  doc.body.appendChild(lone)
  fire(lone, 'selectedChanged', { detail: {} })
  fire(el('div'), 'selectedChanged', { detail: {} })
  const other = el('oj-button')
  doc.body.appendChild(other)
  fire(other, 'ojAction')
  clearGridSelections()
})


for (const { name, fn } of tests) {
  try {
    await fn()
    passed++
    console.log('  ✓ ' + name)
  } catch (e) {
    console.error('  ✗ ' + name)
    console.error(e)
    process.exitCode = 1
  }
}
console.log(`\n${passed}/${tests.length} DOM tests ${passed === tests.length ? 'OK' : 'FAILED'}`)
