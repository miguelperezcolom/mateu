import { describe, expect, it } from 'vitest'
import { bulkBarShown, needsSelection, pageHeaderWithoutBulkActions, splitForBulkBar, withSelectionCleared } from './bulkBar'
import { actionState } from './actionTree'
import { actionScopeOf } from './actionBar'
import { chromeTextf } from './chromeTexts'

const archive = { actionId: 'archive', label: 'Archive', rowsSelectedRequired: true, enabledWhen: 'selectionCount >= 1' }
const split = { actionId: 'split', label: 'Split', enabledWhen: 'selectionCount == 1', disabledReason: 'Select one row' }
const create = { actionId: 'create', label: 'New' }

describe('the bulk bar (design/backoffice-components.md §4)', () => {
    it('takes the actions that need a selection: flagged, reading selectionCount, or a group of them', () => {
        expect(needsSelection(archive)).toBe(true)
        expect(needsSelection(split)).toBe(true)
        expect(needsSelection(create)).toBe(false)
        expect(needsSelection({ label: 'More', children: [split, { actionId: 'dup', rowsSelectedRequired: true }] })).toBe(true)
        expect(needsSelection({ label: 'More', children: [split, create] })).toBe(false)
        expect(needsSelection({ label: 'Empty', children: [] })).toBe(false)
    })

    it('moves them out of a listing toolbar only when the listing asks for a bar', () => {
        expect(splitForBulkBar([create, archive], true)).toEqual({ toolbar: [create], bulk: [archive] })
        expect(splitForBulkBar([create, archive], false)).toEqual({ toolbar: [create, archive], bulk: [] })
        expect(splitForBulkBar(undefined, true)).toEqual({ toolbar: [], bulk: [] })
    })

    it('shows only while rows are selected and it has actions', () => {
        expect(bulkBarShown(0, 2)).toBe(false)
        expect(bulkBarShown(2, 0)).toBe(false)
        expect(bulkBarShown(1, 1)).toBe(true)
    })

    it('clears the selection in a new state AND in the shared one, keeping the rest', () => {
        const state = { a: 1, lines_selected_items: [{ sku: 'L1' }], crud_selected_items: [{}] }
        const next = withSelectionCleared(state, ['lines_selected_items'])
        expect(next).not.toBe(state)
        expect(next).toEqual({ a: 1, lines_selected_items: [], crud_selected_items: [{}] })
        expect(state.lines_selected_items, 'the shared object is emptied too').toEqual([])
        expect(withSelectionCleared(undefined, ['x'])).toEqual({ x: [] })
    })

    it('evaluates an action against ITS grid\'s selection, not another one', () => {
        const state = { lines_selected_items: [{}, {}], other_selected_items: [{}] }
        expect(actionState(split, actionScopeOf({ state }, 'lines')).enabled).toBe(false)
        expect(actionState(split, actionScopeOf({ state }, 'other')).enabled).toBe(true)
        expect(actionState(split, actionScopeOf({ state }, 'lines')).reason).toBe('Select one row')
    })

    it('says how many rows are selected', () => {
        expect(chromeTextf('bulkSelected', { count: 2 }, 'en')).toBe('2 selected')
        expect(chromeTextf('bulkClearSelection', {}, 'en')).toBe('Clear selection')
        expect(chromeTextf('bulkActionsName', {}, 'en')).toBe('Actions on the selected rows')
    })

    it('takes a bar listing\'s selection actions out of its page header, leaving the rest', () => {
        const header = { title: 'Lines', toolbar: [create, archive] }
        const page = { children: [{ metadata: { type: 'Crud', bulkBar: true, toolbar: [archive] } }] }
        expect(pageHeaderWithoutBulkActions(header, page)!.toolbar).toEqual([create])
        // no bar, no listing, nothing to move: the very same metadata
        expect(pageHeaderWithoutBulkActions(header, { children: [{ metadata: { type: 'Crud', toolbar: [archive] } }] })).toBe(header)
        expect(pageHeaderWithoutBulkActions(header, { children: [{ metadata: { type: 'Form' } }] })).toBe(header)
        expect(pageHeaderWithoutBulkActions(header, undefined)).toBe(header)
        expect(pageHeaderWithoutBulkActions(undefined, page)).toBeUndefined()
        const onlyCreate = { toolbar: [create] }
        expect(pageHeaderWithoutBulkActions(onlyCreate, page)).toBe(onlyCreate)
    })
})
