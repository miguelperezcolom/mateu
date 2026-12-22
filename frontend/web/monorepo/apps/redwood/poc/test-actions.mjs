// Hierarchical actions on the Redwood renderer (design/backoffice-components.md, section B): the
// rules themselves are the corpus' (test-conformance.mjs runs conformance/client/action-enablement.json
// against actionTree.mjs); this suite pins what each SURFACE does with them — content menu buttons,
// split menus, enablement and reasons, the listing toolbar's selection rules, the row ⋮ menu, the app
// header's dropdowns, the questions asked before an action runs, and the generated menu markup.
// Run: node test-actions.mjs (npm test runs it with the other suites).
import './test-locale.mjs'
import assert from 'node:assert/strict'
import { islandContentOf, flatAtoms, confirmationOf } from './reduceContexts.mjs'
import { actionMenuChoiceOf, menuEntries, actionMenuItemsOf } from './actionTree.mjs'
import { rowActionsCellOf, rowActionCellRows, rowActionChoiceOf, listingToolbarOf, ROW_ACTIONS_CELL_SUFFIX } from './core/listing.mjs'
import { headerActionsOf, headerActionRouteOf } from './core/shellNav.mjs'
import { pageToolbarOf } from './core/pageHeader.mjs'
import { listSecondaryForSelection } from './pageProjection.mjs'
import { actionMenuItemsMarkup, withActionMenus, expandActionMenuBlocks } from './make-html.mjs'

let passed = 0
const test = (name, fn) => { fn(); passed++; console.log('  ✓ ' + name) }
const node = (metadata, children = [], id = '') => ({ type: 'ClientSide', id: id || metadata.id || '', metadata, children })
const buttonsOf = (tree, state = {}, data = {}) =>
  (islandContentOf({ tree, state, data }) || []).flatMap((b) => flatAtoms(b.items)).filter((a) => a.isButtons).flatMap((a) => a.buttons)

const documents = { type: 'Button', label: 'Documents', children: [
  { type: 'Button', label: 'Print', children: [
    { type: 'Button', label: 'Formats', children: [
      { type: 'Button', label: 'A4', actionId: 'printA4' },
      { type: 'Button', label: 'Letter', actionId: 'printLetter' },
    ] },
  ] },
  { type: 'Button', label: 'Invoice', actionId: 'invoice', section: 'Export', enabledWhen: 'state.total > 0', disabledReason: 'Nothing to invoice for ${state.code}' },
  { type: 'Button', label: 'PDF', actionId: 'pdf', section: 'Export', confirm: 'Export ${state.code} as PDF?' },
  { type: 'Button', label: 'Archive', actionId: 'archive', separatorBefore: true, visibleWhen: 'state.status == "CLOSED"' },
] }

test('a content menu nests three levels: submenus, a section heading, a disabled item with its reason', () => {
  const [b] = buttonsOf(node({ type: 'VerticalLayout' }, [node(documents)]), { total: 0, code: 'O-1', status: 'OPEN' })
  assert.equal(b.isMenu, true)
  assert.equal(b.label, 'Documents')
  const labels = b.menuItems.map((i) => (i.isSeparator ? '—' : i.isHeading ? '#' + i.label : i.label))
  assert.deepEqual(labels, ['Print', '—', '#Export', 'Invoice', 'PDF'], 'Archive is hidden (visibleWhen)')
  const print = b.menuItems[0]
  assert.ok(print.hasSubmenu)
  assert.equal(print.submenu[0].label, 'Formats')
  assert.deepEqual(print.submenu[0].submenu.map((i) => i.label), ['A4', 'Letter'])
  const invoice = b.menuItems.find((i) => i.label === 'Invoice')
  assert.equal(invoice.disabled, true)
  assert.equal(invoice.reason, 'Nothing to invoice for O-1')
  // a pick at depth 3 resolves to its action
  const a4 = print.submenu[0].submenu[0]
  assert.equal(actionMenuChoiceOf(b.menuItems, a4.value).actionId, 'printA4')
})

test('visibleWhen and enabledWhen follow the state; a fully hidden group is not drawn', () => {
  const [b] = buttonsOf(node({ type: 'VerticalLayout' }, [node(documents)]), { total: 10, code: 'O-1', status: 'CLOSED' })
  assert.ok(b.menuItems.some((i) => i.label === 'Archive'))
  assert.equal(b.menuItems.find((i) => i.label === 'Invoice').disabled, false)
  const hidden = { type: 'Button', label: 'Admin', children: [{ type: 'Button', label: 'Purge', actionId: 'purge', visibleWhen: 'false' }] }
  assert.equal(buttonsOf(node({ type: 'VerticalLayout' }, [node(hidden)])).length, 0)
})

test('a plain button carries its enablement and reason; a failing expression fails OPEN', () => {
  const tree = node({ type: 'VerticalLayout' }, [
    node({ type: 'Button', label: 'Ship', actionId: 'ship', enabledWhen: 'state.paid', disabledReason: 'Not paid yet' }),
    node({ type: 'Button', label: 'Odd', actionId: 'odd', enabledWhen: 'state.(' }),
  ])
  const [ship, odd] = buttonsOf(tree, { paid: false })
  assert.equal(ship.disabled, true)
  assert.equal(ship.reason, 'Not paid yet')
  assert.equal(odd.disabled, false)
})

test('a menu item that confirms is asked first: confirmationOf reads the button\'s `confirm`', () => {
  const tree = node({ type: 'VerticalLayout' }, [node(documents)])
  const c = confirmationOf({ tree, state: { code: 'O-7' } }, 'pdf', 'en', { code: 'O-7' })
  assert.equal(c.message, 'Export O-7 as PDF?')
  assert.ok(c.confirmText && c.denyText)
  assert.equal(confirmationOf({ tree, state: {} }, 'printA4', 'en', {}), null)
})

test('the page header (Spectra, flat) lays a group out as its visible leaves, disabled ones disabled', () => {
  const tree = node({ type: 'Form', toolbar: [documents] })
  const tb = pageToolbarOf({ tree, state: { total: 0, code: 'O-1', status: 'OPEN' }, data: {} })
  assert.deepEqual(tb.map((b) => b.actionId), ['printA4', 'printLetter', 'invoice', 'pdf'], 'Archive is hidden (visibleWhen)')
  const invoice = tb.find((b) => b.actionId === 'invoice')
  assert.equal(invoice.disabled, true)
  assert.equal(invoice.reason, 'Nothing to invoice for O-1')
})

test('the listing toolbar re-checks selection rules against the selected rows', () => {
  const md = { id: 'orders', toolbar: [
    { type: 'Button', label: 'Open', actionId: 'open', enabledWhen: 'selectionCount == 1', disabledReason: 'Pick one order' },
    { type: 'Button', label: 'Archive', actionId: 'archive', enabledWhen: 'selectionCount >= 1', confirm: 'Archive ${selectionCount} orders?' },
    { type: 'Button', label: 'Import', actionId: 'import', enabledWhen: 'selectionCount == 0' },
  ] }
  const tb = listingToolbarOf(md, { state: {}, data: {} })
  assert.deepEqual(tb.map((b) => b.actionId), ['open', 'archive', 'import'])
  assert.ok(tb.every((b) => b.rule && b.ruleScope))
  const items = tb.map((b) => ({ ...b }))
  const rows = [{ _rowNumber: 1, code: 'O-1' }, { _rowNumber: 2, code: 'O-2' }]
  const display = (sel) => listSecondaryForSelection(items, sel, rows).map((i) => i.display === 'disabled' ? 'off' : 'on')
  assert.deepEqual(display({ keys: [] }), ['off', 'off', 'on'])
  assert.deepEqual(display({ keys: [1] }), ['on', 'on', 'off'])
  assert.deepEqual(display({ keys: [1, 2] }), ['off', 'on', 'off'])
})

const rowGroup = (disabledApprove) => ({ actions: [
  { methodNameInCrud: 'print', label: 'Print', children: [
    { methodNameInCrud: 'printA4', label: 'A4' }, { methodNameInCrud: 'printLabel', label: 'Label' }] },
  { methodNameInCrud: 'csv', label: 'CSV', section: 'Export' },
  { methodNameInCrud: 'approve', label: 'Approve', disabled: disabledApprove, disabledReason: 'Already approved' },
  { methodNameInCrud: 'delete', label: 'Delete', separatorBefore: true, confirm: 'Delete ${state.code}?' },
] })

test('a row with ONE action keeps its button; two or more are one ⋮ menu, each with its enablement, reason and question', () => {
  const approve = { methodNameInCrud: 'approve', label: 'Approve', disabled: true, disabledReason: 'Already approved' }
  const remove = { methodNameInCrud: 'delete', label: 'Delete', confirm: 'Delete ${state.code}?' }
  const one = rowActionsCellOf({ actions: [approve] }, { code: 'O-3' })
  assert.equal(one.asMenu, false)
  assert.deepEqual(one.actions, [{ methodNameInCrud: 'approve', label: 'Approve', disabled: true, reason: 'Already approved', confirm: '', labelClass: '' }])
  const two = rowActionsCellOf({ actions: [approve, remove] }, { code: 'O-3' })
  assert.equal(two.asMenu, true)
  assert.deepEqual(two.actions, [])
  assert.deepEqual(two.menuItems.map((i) => [i.label, i.disabled, i.reason, i.confirm]), [['Approve', true, 'Already approved', ''], ['Delete', false, '', 'Delete O-3?']])
})

test('a row action shows its related records («Notes (3)», capped 25+) and one with records is drawn in bold', () => {
  const one = rowActionsCellOf({ actions: [{ methodNameInCrud: 'notes', label: 'Notes', count: 3 }] }, {})
  assert.deepEqual([one.actions[0].label, one.actions[0].labelClass], ['Notes (3)', 'mateu-action-populated'])
  const menu = rowActionsCellOf({ actions: [
    { methodNameInCrud: 'actionsFor', label: 'Actions…' },
    { methodNameInCrud: 'payments', label: 'Payments', count: 40 },
    { methodNameInCrud: 'documents', label: 'Documents', populated: true },
  ] }, {})
  assert.deepEqual(menu.menuItems.map((i) => [i.label, i.itemClass]),
    [['Actions…', ''], ['Payments (25+)', 'mateu-action-populated'], ['Documents', 'mateu-action-populated']])
})

test('a row\'s action TREE is one ⋮ menu; a pick resolves to its method and question by row and column', () => {
  const rows = rowActionCellRows([
    { _rowNumber: 1, id: 'a', code: 'O-1', ops: rowGroup(false) },
    { _rowNumber: 3, id: 'c', code: 'O-3', ops: rowGroup(true) },
  ], [{ metadata: { id: 'ops', dataType: 'actionGroup' } }])
  const cell = rows[1]['ops' + ROW_ACTIONS_CELL_SUFFIX]
  assert.equal(cell.asMenu, true)
  assert.deepEqual(cell.menuItems.map((i) => (i.isSeparator ? '—' : i.isHeading ? '#' + i.label : i.label)),
    ['Print', '—', '#Export', 'CSV', '—', 'Approve', '—', 'Delete'])
  const approve = cell.menuItems.find((i) => i.label === 'Approve')
  assert.equal(approve.disabled, true)
  assert.equal(approve.reason, 'Already approved')
  const a4 = cell.menuItems[0].submenu[0]
  assert.deepEqual(rowActionChoiceOf(rows, '3', 'ops', a4.value), { methodName: 'printA4', confirm: '', rowId: 'c' })
  const del = cell.menuItems.find((i) => i.label === 'Delete')
  assert.deepEqual(rowActionChoiceOf(rows, '3', 'ops', del.value), { methodName: 'delete', confirm: 'Delete O-3?', rowId: 'c' })
  assert.equal(rowActionChoiceOf(rows, '3', 'ops', 'nope'), null)
})

test('app header actions: hidden by visibleWhen, disabled with a reason, dropdowns with submenus and questions', () => {
  const actions = headerActionsOf([
    { actionId: 'closeDay', label: 'Close day', confirm: 'Close the business day?' },
    { actionId: 'audit', label: 'Audit', enabledWhen: 'appState.role == "admin"', disabledReason: 'Admins only' },
    { actionId: 'secret', label: 'Secret', visibleWhen: 'false' },
    { label: 'Reports', children: [
      { label: 'Sales', children: [{ actionId: 'daily', label: 'Daily' }, { label: 'Weekly', route: 'reports/weekly' }] },
      { actionId: 'export', label: 'Export all', section: 'Data', confirm: 'Export everything?' },
    ] },
  ], { appState: { role: 'clerk' } })
  assert.deepEqual(actions.map((a) => a.label), ['Close day', 'Audit', 'Reports'])
  assert.equal(actions[0].confirm, 'Close the business day?')
  assert.equal(actions[1].disabled, true)
  assert.equal(actions[1].reason, 'Admins only')
  const reports = actions[2]
  assert.ok(reports.hasChildren)
  const sales = reports.menuItems[0]
  assert.deepEqual(actionMenuChoiceOf(reports.menuItems, sales.submenu[0].value), { kind: 'header', actionId: 'daily', route: '', label: 'Daily', confirm: '' })
  assert.deepEqual(actionMenuChoiceOf(reports.menuItems, sales.submenu[1].value), { kind: 'header', actionId: '', route: 'reports/weekly', label: 'Weekly', confirm: '' })
  const exp = reports.menuItems.find((i) => i.label === 'Export all')
  assert.equal(actionMenuChoiceOf(reports.menuItems, exp.value).confirm, 'Export everything?')
  // the route lookup still finds a nested route
  assert.equal(headerActionRouteOf(actions, 'reports/weekly'), 'reports/weekly')
})

test('the generated menu markup nests oj-menus three levels deep, with dividers, headings and reasons', () => {
  const html = actionMenuItemsMarkup('$current.data.menuItems')
  assert.equal((html.match(/<oj-menu>/g) || []).length, 2, 'levels 2 and 3 are submenus; level 3 has none')
  assert.match(html, /<oj-option><\/oj-option>/)
  assert.match(html, /class="mateu-menu-heading"/)
  assert.match(html, /:aria-description=/)
  const expanded = withActionMenus('  <!-- @action-menu-items cell.data.menuItems -->')
  assert.ok(expanded.startsWith('  <oj-bind-for-each data="[[ cell.data.menuItems ]]">'))
  const block = '    <!-- @action-menu-items x.items -->\n    stale\n    <!-- @end-action-menu-items -->'
  const once = expandActionMenuBlocks(block)
  assert.ok(!once.includes('stale'))
  assert.equal(expandActionMenuBlocks(once), once, 'idempotent')
  // menuEntries + actionMenuItemsOf: the values are paths
  const items = actionMenuItemsOf(menuEntries([{ label: 'A', actionId: 'a' }, { label: 'B', children: [{ label: 'C', actionId: 'c' }] }]),
    (e) => ({ kind: 'x', id: e.node.actionId }))
  assert.equal(actionMenuChoiceOf(items, items[1].submenu[0].value).id, 'c')
})

console.log(`\n${passed} hierarchical-action tests OK`)
