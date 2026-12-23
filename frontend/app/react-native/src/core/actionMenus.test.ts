import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
    actionMenuWords, actionScopeOf, appScopeOf, columnActionNode, estimatedButtonWidth, headerActionNode, itemConfirmation,
    menuBlocks, menuEntries, menuItemA11y, menuPageAt, rowActionNodes, runConfirmed, toolbarCapacity, toolbarLayout, triggerState,
} from './actionMenus.ts'

describe('actionMenus — scope', () => {
    it('reads the selection from the rows the caller holds, else from the state', () => {
        assert.deepEqual(actionScopeOf({ state: { a: 1 } }, 'x', [{ id: 1 }]).selection, [{ id: 1 }])
        assert.deepEqual(actionScopeOf({ state: { orders_selected_items: [1, 2], crud_selected_items: [3] } }, 'orders').selection, [1, 2])
        assert.deepEqual(actionScopeOf({ state: { crud_selected_items: [3] } }).selection, [3])
        assert.deepEqual(actionScopeOf({}).selection, [])
    })
    it('an app header action sees the app state and no selection', () => {
        const scope = appScopeOf({ hotel: 'PMI' })
        assert.deepEqual(scope.state, {})
        assert.deepEqual(scope.selection, [])
        assert.equal(triggerState({ label: 'X', enabledWhen: "appState.hotel == 'PMI'" }, scope).enabled, true)
    })
})

describe('actionMenus — the other wire models as action trees', () => {
    it('a row action dispatches action-on-row-<method>; a group has no action of its own', () => {
        const node = columnActionNode({
            methodNameInCrud: 'more', label: 'More', children: [
                { methodNameInCrud: 'invoice', label: 'Invoice', section: 'Billing', confirm: 'Invoice it?' },
                { methodNameInCrud: 'cancel', label: 'Cancel', disabled: true, disabledReason: 'Already shipped', separatorBefore: true },
            ],
        })
        assert.equal(node.actionId, undefined)
        assert.equal(node.children?.[0].actionId, 'action-on-row-invoice')
        const entries = menuEntries(node.children, {})
        assert.deepEqual(entries.map((e) => e.kind), ['heading', 'item', 'separator', 'item'])
        const cancel = entries[3] as Extract<typeof entries[number], { kind: 'item' }>
        assert.equal(cancel.enabled, false)
        assert.equal(cancel.reason, 'Already shipped')
    })
    it('a row action shows its related records ("Notes (3)", capped 25+) and a count implies populated', () => {
        const notes = columnActionNode({ methodNameInCrud: 'notes', label: 'Notes', count: 3 })
        assert.equal(notes.label, 'Notes (3)')
        assert.equal(notes.populated, true)
        assert.equal(columnActionNode({ methodNameInCrud: 'payments', label: 'Payments', count: 30 }).label, 'Payments (25+)')
        const plain = columnActionNode({ methodNameInCrud: 'print', label: 'Print', count: 0 })
        assert.equal(plain.label, 'Print')
        assert.equal(plain.populated, false)
        assert.equal(columnActionNode({ methodNameInCrud: 'docs', label: 'Documents', populated: true }).populated, true)
    })
    it('collects a row\'s actions from every action column, in order', () => {
        const row = { a: { actions: [{ methodNameInCrud: 'x', label: 'X' }] }, b: { actions: [{ methodNameInCrud: 'y', label: 'Y' }] }, name: 'n' }
        assert.deepEqual(rowActionNodes(row, ['a', 'b']).map((n) => n.actionId), ['action-on-row-x', 'action-on-row-y'])
        assert.deepEqual(rowActionNodes(row, ['missing']), [])
    })
    it('an app header action keeps its route, rules and section', () => {
        const node = headerActionNode({ label: 'Tools', children: [{ actionId: 'sync', label: 'Sync', visibleWhen: 'false' }, { route: '/r', label: 'Reports', section: 'Go' }] })
        const entries = menuEntries(node.children, appScopeOf())
        assert.deepEqual(entries.map((e) => (e.kind === 'separator' ? '-' : e.label)), ['Go', 'Reports'])
        assert.equal((entries[1] as { route?: string }).route, '/r')
    })
})

describe('actionMenus — drill-in pages', () => {
    const tree = menuEntries([
        { label: 'Documents', children: [{ label: 'Print', children: [{ label: 'PDF', actionId: 'pdf' }] }, { label: 'Email', actionId: 'email' }] },
        { label: 'Archive', actionId: 'archive' },
    ], {})
    it('the root page is the trigger\'s menu', () => {
        const page = menuPageAt('Actions', tree, [])
        assert.equal(page.title, 'Actions')
        assert.equal(page.depth, 0)
    })
    it('opening an item shows its submenu, one level at a time', () => {
        const docs = menuPageAt('Actions', tree, [0])
        assert.equal(docs.title, 'Documents')
        assert.equal(docs.depth, 1)
        const print = menuPageAt('Actions', tree, [0, 0])
        assert.equal(print.title, 'Print')
        assert.deepEqual(print.entries.map((e) => (e as { label: string }).label), ['PDF'])
    })
    it('a position that opens nothing stops where it is', () => {
        assert.equal(menuPageAt('Actions', tree, [1]).depth, 0)
        assert.equal(menuPageAt('Actions', tree, [0, 1]).title, 'Documents')
    })
})

describe('actionMenus — accessibility and confirmation', () => {
    it('a disabled item says it is unavailable and why, in its name', () => {
        const [item] = menuEntries([{ label: 'Invoice', actionId: 'inv', enabledWhen: 'selectionCount > 0', disabledReason: 'Select at least one row' }], {})
        const a11y = menuItemA11y(item as never)
        assert.equal(a11y.label, 'Invoice, unavailable, Select at least one row')
        assert.equal(a11y.disabled, true)
        const es = menuItemA11y(item as never, actionMenuWords('es-ES'))
        assert.equal(es.label, 'Invoice, no disponible, Select at least one row')
    })
    it('a submenu item hints that it opens one', () => {
        const [item] = menuEntries([{ label: 'Print', children: [{ label: 'PDF', actionId: 'pdf' }] }], {})
        assert.equal(menuItemA11y(item as never).hint, 'Opens a submenu')
    })
    it('the confirm text is the question, the action gives title and verb; a No runs nothing', async () => {
        assert.deepEqual(itemConfirmation('Delete 3 rows?', { color: 'error', label: 'Delete' }), { header: 'Delete', message: 'Delete 3 rows?', confirmationText: 'Delete', denialText: 'Cancel', destructive: true })
        assert.deepEqual(itemConfirmation('Cancel 3 lines?', { label: 'Cancel' }), { header: 'Cancel', message: 'Cancel 3 lines?', confirmationText: 'Cancel', denialText: 'Back', destructive: false })
        assert.deepEqual(itemConfirmation('Sure?'), { header: 'Sure?', message: '', confirmationText: 'OK', denialText: 'Cancel', destructive: false })
        let ran = 0
        assert.equal(await runConfirmed('Sure?', async () => false, () => ran++), false)
        assert.equal(await runConfirmed('Sure?', async () => true, () => ran++), true)
        assert.equal(await runConfirmed(null, async () => false, () => ran++), true)
        assert.equal(ran, 2)
    })
})

describe('actionMenus — toolbars that do not fit', () => {
    const labels = ['Save', 'Invoice', 'Send by email', 'Archive', 'Delete']
    it('every button fits a wide bar, or one not measured yet', () => {
        assert.equal(toolbarCapacity(labels, 2000), 5)
        assert.equal(toolbarCapacity(labels, 0), 5)
    })
    it('a narrow bar keeps room for "More"', () => {
        const cap = toolbarCapacity(labels, 300)
        assert.ok(cap >= 1 && cap < 5)
        const used = labels.slice(0, cap - 1).reduce((s, l) => s + estimatedButtonWidth(l) + 8, 0) + estimatedButtonWidth('More') + 24
        assert.ok(used <= 300)
    })
    it('the rest goes into a More trigger, primaries first', () => {
        const buttons = labels.map((label, i) => ({ label, actionId: label, buttonStyle: i === 4 ? 'primary' : undefined }))
        const { inline, more } = toolbarLayout(buttons, 3, {}, 'More')
        assert.deepEqual(inline.map((b) => b.label), ['Save', 'Delete'])
        assert.deepEqual(more?.children?.map((b) => b.label), ['Invoice', 'Send by email', 'Archive'])
        assert.equal(toolbarLayout(buttons, 9).more, null)
    })
    it('a group whose children are all hidden is not drawn', () => {
        assert.equal(triggerState({ label: 'G', children: [{ label: 'a', visibleWhen: 'false' }] }, {}).visible, false)
        assert.equal(triggerState({ label: 'G', children: [{ label: 'a' }] }, {}).visible, true)
    })
})

describe('actionMenus — blocks (a design system list\'s groups)', () => {
    it('separators split blocks, a heading names the block it opens', () => {
        const entries = menuEntries([
            { label: 'Open', actionId: 'open' },
            { label: 'PDF', actionId: 'pdf', section: 'Export' },
            { label: 'CSV', actionId: 'csv', section: 'Export' },
            { label: 'Delete', actionId: 'del', separatorBefore: true },
        ], {})
        assert.deepEqual(menuBlocks(entries).map((b) => [b.heading ?? '', b.items.map((i) => i.label)]), [
            ['', ['Open']], ['Export', ['PDF', 'CSV']], ['', ['Delete']],
        ])
    })
    it('no entries, no blocks', () => assert.deepEqual(menuBlocks([]), []))
})
