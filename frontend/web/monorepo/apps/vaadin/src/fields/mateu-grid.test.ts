// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

// vaadin-grid needs a real layout; a stand-in exposes what mateu-grid uses of it (getEventContext,
// generateCellPartNames) so the row-selection contract can be driven in jsdom.
vi.hoisted(() => {
    class FakeGrid extends HTMLElement {
        items: unknown[] = []
        nextItem: unknown
        getEventContext() { return { item: this.nextItem } }
        generateCellPartNames() {}
        requestContentUpdate() {}
    }
    for (const tag of ['vaadin-grid-column', 'vaadin-grid-sort-column', 'vaadin-grid-filter-column', 'vaadin-grid-selection-column']) {
        if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement {})
    }
    if (!customElements.get('vaadin-grid')) customElements.define('vaadin-grid', FakeGrid)
})

import './mateu-grid'
import type { MateuGrid } from './mateu-grid'

/**
 * @OnRowSelected: a click on a row (even on a READ-ONLY grid — the master/detail idiom) runs the
 * developer's method with the row as `_clickedRow`; a click on an in-row control does not; and
 * `shortcut = "ctrl+shift"` selects row N with Ctrl+Shift+N (by physical key, keypad included),
 * but not while the user is typing in a field elsewhere.
 */
describe('mateu-grid row selection', () => {
    const ROWS = [{ id: 1, name: 'Ada' }, { id: 2, name: 'Alan' }, { id: 3, name: 'Grace' }]

    const mount = async (field: Record<string, unknown> = {}, rows: Record<string, unknown>[] = ROWS) => {
        const g = document.createElement('mateu-grid') as MateuGrid
        g.id = 'guests'
        g.field = { fieldId: 'guests', dataType: 'array', stereotype: 'grid', columns: [],
            onItemSelectionActionId: 'onGuestSelected', readOnly: true, ...field } as never
        g.state = { guests: rows }
        g.data = {}
        // jsdom has no layout: make the grid count as on screen for the shortcut's visibility check
        g.getClientRects = () => [{}] as unknown as DOMRectList
        const actions: any[] = []
        g.addEventListener('action-requested', (e) => actions.push((e as CustomEvent).detail))
        document.body.appendChild(g)
        await g.updateComplete
        return { g, actions, grid: g.shadowRoot!.querySelector('vaadin-grid') as unknown as HTMLElement & { nextItem: unknown } }
    }
    const key = (init: KeyboardEventInit) => document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))

    afterEach(() => { document.body.innerHTML = '' })

    it('a clickable grid says so (pointer cursor, clickable attribute)', async () => {
        const { grid } = await mount()
        expect(grid.hasAttribute('clickable')).toBe(true)
        expect(grid.getAttribute('style')).toContain('cursor: pointer;')
    })

    it('draws no move arrows when rows can be neither added nor removed', async () => {
        const arrows = async (field: Record<string, unknown>) =>
            (await mount({ readOnly: false, ...field })).g.shadowRoot!.querySelectorAll('vaadin-icon[icon^="vaadin:arrow-"]').length
        expect(await arrows({ rowsNotCreatable: true, rowsNotDeletable: true })).toBe(0)
        expect(await arrows({ rowsNotCreatable: true, rowsNotDeletable: true, inlineEditing: true })).toBe(0)
        expect(await arrows({ rowsNotDeletable: true })).toBe(2)
    })

    it('totals its @Aggregate columns under the rows', async () => {
        const column = (id: string, more = {}) => ({ type: 'ClientSide', id, metadata: { type: 'GridColumn', id, label: id, ...more } })
        const { g } = await mount({ columns: [column('name'), column('net', { dataType: 'number', aggregate: 'sum' })] },
            [{ name: 'Hotel', net: 10 }, { name: 'Taxi', net: 5 }])
        const footers = () => [...g.shadowRoot!.querySelectorAll('vaadin-grid-column')].map((c) => {
            const root = document.createElement('div')
            ;(c as unknown as { footerRenderer?: (root: HTMLElement, column: Element) => void }).footerRenderer?.(root, c)
            return root.textContent!.trim()
        })
        expect(footers()).toEqual(['Total', '15'])
    })

    it('says in the page language that there are no rows yet', async () => {
        const empty = async (lang: string, field: Record<string, unknown>) => {
            document.documentElement.lang = lang
            const { g } = await mount({ columns: [], ...field })
            return g.shadowRoot!.querySelector('[slot="empty-state"]')!.textContent
        }
        try {
            expect(await empty('en', { label: 'Lines' })).toBe('No lines added yet.')
            expect(await empty('es', { label: 'Líneas' })).toBe('Aún no hay líneas.')
            // a German noun keeps its capital
            expect(await empty('de', { label: 'Zeilen' })).toBe('Noch keine Zeilen.')
            expect(await empty('en', { label: undefined })).toBe('No items added yet.')
            expect(await empty('it', { label: undefined })).toBe('Non ci sono ancora elementi.')
        } finally { document.documentElement.lang = '' }
    })

    it('a row click runs the @OnRowSelected action with the row, and marks it selected', async () => {
        const { g, grid, actions } = await mount()
        grid.nextItem = ROWS[1]
        grid.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        expect(actions).toEqual([{ actionId: 'onGuestSelected', parameters: { _clickedRow: ROWS[1] } }])
        expect(g.state['guests_selected_items']).toEqual([ROWS[1]])
    })

    it('a click on an in-row control (a button) does not also select the row', async () => {
        const { grid, actions } = await mount()
        grid.nextItem = ROWS[0]
        const button = document.createElement('vaadin-button')
        grid.appendChild(button)
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        expect(actions).toEqual([])
    })

    it('a click outside any row selects nothing', async () => {
        const { grid, actions } = await mount()
        grid.nextItem = undefined
        grid.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        expect(actions).toEqual([])
    })

    it('Ctrl+Shift+N selects the N-th row, by physical key and from the numeric keypad', async () => {
        const { actions } = await mount({ rowSelectionShortcut: 'ctrl+shift' })
        key({ key: '"', code: 'Digit2', ctrlKey: true, shiftKey: true })
        key({ key: '3', code: 'Numpad3', ctrlKey: true, shiftKey: true })
        expect(actions.map(a => a.parameters._clickedRow.name)).toEqual(['Alan', 'Grace'])
    })

    it('the shortcut ignores missing rows, other modifiers and grids without one', async () => {
        const { actions } = await mount({ rowSelectionShortcut: 'ctrl+shift' })
        key({ code: 'Digit9', ctrlKey: true, shiftKey: true })
        key({ code: 'Digit1', ctrlKey: true })
        expect(actions).toEqual([])
        document.body.innerHTML = ''
        const plain = await mount()
        key({ code: 'Digit1', ctrlKey: true, shiftKey: true })
        expect(plain.actions).toEqual([])
    })

    it('the shortcut does not fire while the user types in a field elsewhere', async () => {
        const { actions } = await mount({ rowSelectionShortcut: 'ctrl+shift' })
        const input = document.createElement('input')
        document.body.appendChild(input)
        input.focus()
        key({ code: 'Digit1', ctrlKey: true, shiftKey: true })
        expect(actions).toEqual([])
    })

    it('an unmounted grid stops listening', async () => {
        const { g, actions } = await mount({ rowSelectionShortcut: 'ctrl+shift' })
        g.remove()
        key({ code: 'Digit1', ctrlKey: true, shiftKey: true })
        expect(actions).toEqual([])
    })
})

/**
 * A grid whose label was dropped (it opens a section or tab named like it: the server leaves the
 * label empty so "Services" is not printed twice) still has an accessible name, from its field id.
 */
describe('mateu-grid accessible name', () => {
    it('uses the label, else the humanized field id', async () => {
        const { gridAccessibleName } = await import('./mateu-grid')
        expect(gridAccessibleName({ label: 'Rooms', fieldId: 'lines' } as never)).toBe('Rooms')
        expect(gridAccessibleName({ label: '', fieldId: 'saleLines' } as never)).toBe('Sale lines')
    })
})

/**
 * A grid field's BULK BAR (design/backoffice-components.md §4): a read-only grid with bulkActions
 * selects rows (checkbox column), and the bar above it shows only while rows are selected, acts
 * with the action ids it was given and "Clear selection" empties the selection.
 */
describe('mateu-grid bulk bar', () => {
    const LINES = [{ sku: 'L1' }, { sku: 'L2' }, { sku: 'L3' }]
    const bulkActions = [
        { actionId: 'confirmLines', label: 'Confirm lines', rowsSelectedRequired: true, enabledWhen: 'selectionCount >= 1' },
    ]
    const mount = async (field: Record<string, unknown> = {}) => {
        const g = document.createElement('mateu-grid') as MateuGrid
        g.id = 'lines'
        g.field = { fieldId: 'lines', dataType: 'array', stereotype: 'grid', columns: [], readOnly: true, bulkActions, ...field } as never
        g.state = { lines: LINES }
        g.data = {}
        const actions: any[] = []
        g.addEventListener('action-requested', (e) => actions.push((e as CustomEvent).detail))
        document.body.appendChild(g)
        await g.updateComplete
        return { g, actions }
    }
    const bar = (g: MateuGrid) => g.shadowRoot!.querySelector('mateu-bulk-bar') as HTMLElement & { updateComplete: Promise<unknown> }
    const select = async (g: MateuGrid, rows: unknown[]) => {
        const grid = g.shadowRoot!.querySelector('vaadin-grid')!
        grid.dispatchEvent(new CustomEvent('selected-items-changed', { detail: { value: rows } }))
        await g.updateComplete
        await bar(g).updateComplete
    }

    afterEach(() => { document.body.innerHTML = '' })

    it('a read-only grid with bulk actions selects rows; one without does not', async () => {
        const { g } = await mount()
        expect(g.shadowRoot!.querySelector('vaadin-grid-selection-column')).not.toBeNull()
        document.body.innerHTML = ''
        const { g: plain } = await mount({ bulkActions: undefined })
        expect(plain.shadowRoot!.querySelector('vaadin-grid-selection-column')).toBeNull()
        expect(plain.shadowRoot!.querySelector('mateu-bulk-bar')).toBeNull()
    })

    it('shows the bar with the count once rows are selected, and runs an action on them', async () => {
        const { g, actions } = await mount()
        await bar(g).updateComplete
        expect(bar(g).hasAttribute('hidden')).toBe(true)
        let changes = 0
        document.addEventListener('mateu-selection-changed', () => changes++, { once: true })
        await select(g, [LINES[0], LINES[2]])
        expect(changes).toBe(1)
        expect(g.state['lines_selected_items']).toEqual([LINES[0], LINES[2]])
        expect(bar(g).hasAttribute('hidden')).toBe(false)
        expect(bar(g).shadowRoot!.querySelector('.count')!.textContent).toBe('2 selected')
        ;(bar(g).shadowRoot!.querySelector('[data-action-id="confirmLines"]') as HTMLElement).click()
        expect(actions.map(a => a.actionId)).toEqual(['confirmLines'])
    })

    it('Clear selection empties it and the bar goes', async () => {
        const { g } = await mount()
        await select(g, [LINES[1]])
        ;(bar(g).shadowRoot!.querySelector('[data-action-id="bulk-clear-selection"]') as HTMLElement).click()
        await g.updateComplete
        await bar(g).updateComplete
        expect(g.state['lines_selected_items']).toEqual([])
        expect(g.selectedItems).toEqual([])
        expect(bar(g).hasAttribute('hidden')).toBe(true)
    })
})

/** The buttons under an editable grid were bare icons: no text, and add/remove had no name either. */
describe('mateu-grid editing in a form', () => {
    afterEach(() => { document.body.innerHTML = ''; document.documentElement.lang = '' })

    const mount = async (field: Record<string, unknown> = {}) => {
        const g = document.createElement('mateu-grid') as MateuGrid
        g.id = 'lines'
        g.field = { fieldId: 'lines', dataType: 'array', stereotype: 'grid', columns: [], formPosition: 'right', ...field } as never
        g.state = { lines: [{ concept: 'Minibar' }], _show_detail: { lines: true } }
        g.data = {}
        const actions: string[] = []
        g.addEventListener('action-requested', (e) => actions.push((e as CustomEvent).detail.actionId))
        document.body.appendChild(g)
        await g.updateComplete
        const buttons = [...g.shadowRoot!.querySelectorAll<HTMLElement>('vaadin-horizontal-layout > vaadin-button')]
        return { g, actions, buttons, root: g.shadowRoot! }
    }
    const nameOf = (button: HTMLElement) => button.textContent!.trim() || button.getAttribute('aria-label')

    it('says what each button does, add and remove in words', async () => {
        document.documentElement.lang = 'es'
        const { buttons, actions } = await mount()
        expect(buttons.map(nameOf)).toEqual(['Añadir fila', 'Quitar fila', 'Subir', 'Bajar'])
        expect(buttons.slice(0, 2).map(b => b.textContent!.trim())).toEqual(['Añadir fila', 'Quitar fila'])
        buttons[0].click(); buttons[1].click()
        expect(actions).toEqual(['lines_add', 'lines_remove'])
    })

    it('says it inline too', async () => {
        const { buttons } = await mount({ inlineEditing: true })
        expect(buttons.map(nameOf)).toEqual(['Add row', 'Move up', 'Move down'])
    })

    it('puts the editor beside the grid only where its own width allows, else below it', async () => {
        const { g, root } = await mount()
        const panes = root.querySelector('.panes')!
        expect([...panes.classList]).toEqual(expect.arrayContaining(['side', 'right']))
        expect([...panes.children].map(c => c.className)).toEqual(['master', 'detail'])
        // nothing inline forces the row: the container query decides
        expect(panes.getAttribute('style') ?? '').not.toContain('flex-direction')
        const css = String((g.constructor as typeof MateuGrid).styles).replace(/\s+/g, ' ')
        expect(css).toContain('.panes { display: flex; flex-direction: column')
        expect(css).toMatch(/@container \(min-width: 40rem\) \{ \.panes\.side \{ flex-direction: row/)
    })
})

/**
 * A grid whose rows the server searches (@Lookup): asked for once. An EMPTY answer used to be asked
 * for again on every render — and each answer is a render — so a grid with no rows hammered the
 * server until the request-loop breaker stopped it with an error toast.
 */
describe('mateu-grid with remote rows', () => {
    afterEach(() => { document.body.innerHTML = '' })

    const mount = async () => {
        const g = document.createElement('mateu-grid') as MateuGrid
        g.id = 'guests'
        g.field = { fieldId: 'guests', dataType: 'array', stereotype: 'grid', columns: [], readOnly: true,
            remoteCoordinates: { action: 'search-guests' } } as never
        g.state = {}
        g.data = {}
        const asked: string[] = []
        g.addEventListener('action-requested', (e) => asked.push((e as CustomEvent).detail.actionId))
        document.body.appendChild(g)
        await g.updateComplete
        return { g, asked }
    }

    it('asks for its rows once, even when the answer is empty', async () => {
        const { g, asked } = await mount()
        expect(asked).toEqual(['search-guests'])
        for (let i = 0; i < 3; i++) {
            // the (empty) answer lands in data, as the component applies it: a render
            g.data = { guests: { content: [], totalElements: 0 } }
            await g.updateComplete
        }
        expect(asked).toEqual(['search-guests'])
    })

    it('asks again for another field', async () => {
        const { g, asked } = await mount()
        g.field = { ...(g.field as object), fieldId: 'rooms', remoteCoordinates: { action: 'search-rooms' } } as never
        await g.updateComplete
        expect(asked).toEqual(['search-guests', 'search-rooms'])
    })
})

