// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
    class FakeGrid extends HTMLElement {
        items: unknown[] = []
        getEventContext() { return {} }
        generateCellPartNames() {}
        requestContentUpdate() {}
        scrollToIndex() {}
    }
    for (const tag of ['vaadin-grid-column', 'vaadin-grid-sort-column', 'vaadin-grid-filter-column', 'vaadin-grid-selection-column']) {
        if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement {})
    }
    if (!customElements.get('vaadin-grid')) customElements.define('vaadin-grid', FakeGrid)
})

import { html, render } from 'lit'
import './mateu-grid'
import type { MateuGrid } from './mateu-grid'
import { renderEditableCell } from '../grid/renderColumn'

/**
 * A grid of few plain columns is edited in its rows (the server says inlineEditing): "+" puts the
 * focus in the new row's first cell, a broken cell shows its error in the cell, Enter goes down the
 * column (a new row after the last one), Escape puts back what the cell held, the focused row moves
 * up and down, and where the cells do not fit side by side every row is a stacked form.
 */
const COLUMNS = [
    { id: 'concept', label: 'Concept', dataType: 'string', editable: true, editorType: 'text' },
    { id: 'quantity', label: 'Quantity', dataType: 'integer', editable: true, editorType: 'integer' },
]

const mount = async (rows: any[], data: Record<string, unknown> = {}) => {
    const g = document.createElement('mateu-grid') as MateuGrid
    g.id = 'lines'
    g.field = { fieldId: 'lines', dataType: 'array', stereotype: 'grid', inlineEditing: true, columns: COLUMNS.map(metadata => ({ type: 'ClientSide', metadata: { type: 'GridColumn', ...metadata } })) } as never
    g.state = { lines: rows }
    g.data = data
    const actions: string[] = []
    g.addEventListener('action-requested', (e) => actions.push((e as CustomEvent).detail.actionId))
    document.body.appendChild(g)
    await g.updateComplete
    return { g, actions }
}

const cellIn = (row: any, column: any, container: any) => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    render(html`${renderEditableCell(row, column, container, container.state ?? {})}`, target)
    return target.firstElementChild as HTMLElement & { value: any, invalid: boolean, errorMessage: string }
}

afterEach(() => { document.body.innerHTML = '' })

describe('a grid edited in its rows', () => {
    it('offers no "+" nor trash where its rows are fixed, and Enter adds none', async () => {
        const { g, actions } = await mount([{ _rowNumber: 1, concept: 'Ann', quantity: 1 }])
        expect(g.shadowRoot!.querySelector('[icon="vaadin:plus"]')).not.toBeNull()
        g.field = { ...g.field, rowsNotCreatable: true, rowsNotDeletable: true } as never
        await g.updateComplete
        expect(g.shadowRoot!.querySelector('[icon="vaadin:plus"]')).toBeNull()
        expect(g.shadowRoot!.querySelector('[icon="vaadin:trash"]')).toBeNull()
        ;(g as unknown as { addRow(): void }).addRow()
        expect(actions).toEqual([])
    })

    it('shows a broken cell\'s error in the cell', () => {
        const row = { _rowNumber: 7, concept: '', quantity: 0 }
        const container = { field: { fieldId: 'lines' }, state: { lines: [row] },
            data: { rowErrors: { lines: { cells: { '7': { concept: 'Cannot be empty' } }, texts: [] } } } }
        const concept = cellIn(row, COLUMNS[0], container)
        expect(concept.invalid).toBe(true)
        expect(concept.errorMessage).toBe('Cannot be empty')
        expect(concept.dataset.col).toBe('concept')
        const quantity = cellIn(row, COLUMNS[1], container)
        expect(quantity.invalid).toBe(false)
    })

    it('labels each editor when the row is stacked, and not in a cell', () => {
        const row = { _rowNumber: 1, concept: 'Minibar' }
        const container = { field: { fieldId: 'lines' }, state: { lines: [row] }, data: {} }
        expect(cellIn(row, COLUMNS[0], container).getAttribute('label')).toBeNull()
        const target = document.createElement('div')
        render(html`${renderEditableCell(row, COLUMNS[0] as never, container as never, {}, { label: true })}`, target)
        expect(target.firstElementChild!.getAttribute('label')).toBe('Concept')
    })

    it('Escape puts back what the cell held when it got the focus', () => {
        const row = { _rowNumber: 1, concept: 'Minibar' }
        const container = { field: { fieldId: 'lines' }, state: { lines: [row] }, data: {} }
        const concept = cellIn(row, COLUMNS[0], container)
        concept.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
        concept.value = 'Mini'
        concept.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        expect(concept.value).toBe('Minibar')
    })

    it('Enter goes down the column, and after the last row asks for a new one', () => {
        const rows = [{ _rowNumber: 1, concept: 'A' }, { _rowNumber: 2, concept: 'B' }]
        const moves: any[] = []
        const container = { field: { fieldId: 'lines' }, state: { lines: rows }, data: {},
            moveDown: (row: any, column: string) => moves.push([row.concept, column]),
            dispatchEvent: () => true }
        const second = cellIn(rows[1], COLUMNS[0], container)
        second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        expect(moves).toEqual([['B', 'concept']])
    })

    it('Enter on the last row adds one, unless it is a row just added and still empty', async () => {
        const { g, actions } = await mount([{ _rowNumber: 1, concept: 'A' }])
        g.moveDown(g.state.lines[0], 'concept')
        expect(actions).toEqual(['lines_add'])
        const blank = await mount([{ _rowNumber: 2, concept: '', _initial: {} }])
        blank.g.moveDown(blank.g.state.lines[0], 'concept')
        expect(blank.actions).toEqual([])
    })

    it('moves the row being edited up and down', async () => {
        const rows = [{ _rowNumber: 1, concept: 'A' }, { _rowNumber: 2, concept: 'B' }]
        const { g, actions } = await mount(rows)
        const [, up, down] = [...g.shadowRoot!.querySelectorAll<HTMLElement & { disabled: boolean }>('vaadin-horizontal-layout > vaadin-button')]
        expect(up.disabled).toBe(true)
        g.rowFocused(rows[1])
        await g.updateComplete
        expect(up.disabled).toBe(false)
        up.click()
        expect(g.state['lines_selected_items']).toEqual([rows[1]])
        down.click()
        expect(actions).toEqual(['lines_move-up', 'lines_move-down'])
    })

    it('stacks every row as a form where its cells do not fit side by side', async () => {
        const { g } = await mount([{ _rowNumber: 1, concept: 'A', quantity: 2 }])
        expect(g.shadowRoot!.querySelector('.stacked')).toBeNull()
        ;(g as any).width = 200
        await g.updateComplete
        const stacked = g.shadowRoot!.querySelector('.stacked')!
        expect(stacked).not.toBeNull()
        const editors = [...stacked.querySelectorAll('[data-col]')]
        expect(editors.map(e => e.getAttribute('label'))).toEqual(['Concept', 'Quantity'])
        ;(g as any).width = 1200
        await g.updateComplete
        expect(g.shadowRoot!.querySelector('.stacked')).toBeNull()
    })
})
