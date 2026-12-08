import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    BULK_BAR_WORDS, asksForBulkBar, bulkActionsOf, bulkBarShown, bulkBarWords, gridSelects, keptSelection, needsSelection,
    propertyCellColumns, selectAllState, selectedCountText, selectionKeyOf, splitBulkToolbar, toggledAll, toggledRow,
} from './bulkBar.ts'

test('the bar words exist in the six languages and keep the count placeholder', () => {
    for (const [lang, w] of Object.entries(BULK_BAR_WORDS)) {
        assert.ok(w.selected.includes('{count}'), `${lang}.selected`)
        assert.ok(w.clear.trim() && w.name.trim() && w.selectAll.trim(), lang)
        assert.ok(w.selectRow.includes('{n}'), `${lang}.selectRow`)
    }
    assert.equal(selectedCountText(2), '2 selected')
    assert.equal(BULK_BAR_WORDS.en.clear, 'Clear selection')
    assert.equal(BULK_BAR_WORDS.en.name, 'Actions on the selected rows')
    assert.equal(selectedCountText(3, bulkBarWords('es-ES')), '3 seleccionados')
    assert.equal(bulkBarWords('ja').clear, 'Clear selection')
})

test('the bar shows only with a selection', () => {
    assert.equal(bulkBarShown(0), false)
    assert.equal(bulkBarShown(1), true)
})

test('a grid field with bulk actions selects rows, into <fieldId>_selected_items', () => {
    const meta = { fieldId: 'lines', readOnly: true, bulkActions: [{ actionId: 'confirmLines', label: 'Confirm lines' }] }
    assert.equal(gridSelects(meta), true)
    assert.equal(bulkActionsOf(meta).length, 1)
    assert.equal(gridSelects({ fieldId: 'x' }), false)
    assert.deepEqual(bulkActionsOf(null), [])
    assert.equal(selectionKeyOf('lines'), 'lines_selected_items')
})

test('a listing toolbar splits its selection actions into the bar only when it asks for one', () => {
    const toolbar = [
        { actionId: 'create', label: 'New' },
        { actionId: 'archive', label: 'Archive', rowsSelectedRequired: true },
        { actionId: 'split', label: 'Split', enabledWhen: 'selectionCount == 1' },
        { label: 'More', children: [{ actionId: 'a', rowsSelectedRequired: true }, { actionId: 'b', enabledWhen: 'selectionCount > 0' }] },
        { label: 'Other', children: [{ actionId: 'c', rowsSelectedRequired: true }, { actionId: 'd' }] },
    ]
    const { toolbar: kept, bulk } = splitBulkToolbar(toolbar, true)
    assert.deepEqual(kept.map((b) => b.label), ['New', 'Other'])
    assert.deepEqual(bulk.map((b) => b.label), ['Archive', 'Split', 'More'])
    assert.deepEqual(splitBulkToolbar(toolbar, false).bulk, [])
    assert.equal(asksForBulkBar({ bulkBar: true }), true)
    assert.equal(asksForBulkBar({}), false)
    assert.equal(needsSelection({ actionId: 'x', enabledWhen: 'state.ok' }), false)
})

test('selection toggles, select-all and kept rows', () => {
    const a = { sku: 'L1' }, b = { sku: 'L2' }, c = { sku: 'L3' }
    assert.deepEqual(toggledRow([a], b), [a, b])
    assert.deepEqual(toggledRow([a, b], a), [b])
    assert.deepEqual(toggledAll([a], [a, b, c]), [a, b, c])
    assert.deepEqual(toggledAll([a, b, c], [a, b, c]), [])
    assert.equal(selectAllState([], [a, b]), 'off')
    assert.equal(selectAllState([a], [a, b]), 'mixed')
    assert.equal(selectAllState([a, b], [a, b]), 'on')
    // a re-render brings new objects for the same rows; a row gone drops out
    assert.deepEqual(keptSelection([a, c], [{ sku: 'L1' }, { sku: 'L2' }]), [{ sku: 'L1' }])
})

test('property cells: four a row wide, two on a phone, one when very narrow', () => {
    assert.equal(propertyCellColumns(1200), 4)
    assert.equal(propertyCellColumns(500), 2)
    assert.equal(propertyCellColumns(320), 1)
    assert.equal(propertyCellColumns(1200, 3), 3)
    assert.equal(propertyCellColumns(0), 4)
})

test('a page header leaves out what its listing draws in its bulk bar', async () => {
    const { bulkBarActionIds, withoutBulkActions } = await import('./bulkBar.ts')
    const archive = { actionId: 'archive', label: 'archive', rowsSelectedRequired: true }
    const page = { metadata: { type: 'Page', toolbar: [archive, { actionId: 'print', label: 'Print' }] },
        children: [{ metadata: { type: 'Crud', bulkBar: true, toolbar: [archive] }, type: 'ClientSide' }] }
    const ids = bulkBarActionIds(page)
    assert.deepEqual([...ids], ['archive'])
    assert.deepEqual(withoutBulkActions(page.metadata.toolbar, ids).map((b) => b.actionId), ['print'])
    assert.equal(bulkBarActionIds({ metadata: { type: 'Crud', toolbar: [archive] } }).size, 0)
})
