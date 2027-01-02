// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import './mateu-matrix-grid'
import type { MateuMatrixGrid } from './mateu-matrix-grid'
import { LAYER_PREFS_KEY } from './matrixLayers'

/**
 * Layers and date-window paging (3.4) as a user drives them: the layer toggles in the toolbar (no
 * round trip, remembered per grid), one sub-row per shown layer, per-layer edits into
 * `<id>_edits_<layerId>`, `_layer` on immediate edits, a selection naming the real rows, and « / »
 * running the window action with its direction and start.
 */
describe('mateu-matrix-grid layers (DOM)', () => {
    const GRID = {
        rowHeaderLabel: 'Room type',
        columns: [{ id: 'd1', label: 'Mon 11' }, { id: 'd2', label: 'Tue 12' }],
        layers: [
            { id: 'allotment', label: 'Allotment', editable: true, editor: { type: 'integer', min: 0 } },
            { id: 'sold', label: 'Sold' },
            { id: 'rate', label: 'Rate', editable: true, hidden: true },
        ],
        sections: [{ id: 's', rows: [
            { id: 'dbl', label: 'Double', editable: true, cells: [
                { value: '', values: { allotment: '10', sold: '6', rate: '120' } },
                { value: '9', values: { sold: '9', rate: '125' } },
            ] },
        ] }],
        editMode: 'batch',
        selection: 'range',
        selectionActions: [{ actionId: 'close', label: 'Close sales' }],
        windowActionId: 'moveWindow',
        windowStart: '2026-05-11',
        windowLabel: '11–12 May',
    }
    let actions: { actionId: string, parameters: Record<string, unknown> }[]
    let changes: { fieldId: string, value: unknown }[]
    let el: MateuMatrixGrid

    const mount = async (grid: unknown = GRID, state: Record<string, unknown> = {}) => {
        const host = document.createElement('div')
        el = document.createElement('mateu-matrix-grid') as MateuMatrixGrid
        el.grid = grid as never
        el.gridId = 'stock'
        el.state = state
        host.addEventListener('value-changed', (e) => {
            const d = (e as CustomEvent).detail
            changes.push({ fieldId: d.fieldId, value: d.value })
            el.state = { ...el.state, [d.fieldId]: d.value }
        })
        host.addEventListener('action-requested', (e) => actions.push((e as CustomEvent).detail))
        host.appendChild(el)
        document.body.appendChild(host)
        await el.updateComplete
        return el
    }
    const $ = (sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement
    const $$ = (sel: string) => Array.from(el.shadowRoot!.querySelectorAll(sel)) as HTMLElement[]
    const cell = (name: string) => $$('td[role="gridcell"]').find((c) => (c.getAttribute('aria-label') ?? '').startsWith(name))!
    const toggle = (label: string) => $$('.layer-toggle').find((b) => b.textContent!.includes(label))!
    const flush = () => el.updateComplete
    const key = (target: HTMLElement, k: string) =>
        target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }))

    beforeEach(() => { actions = []; changes = []; localStorage.clear() })
    afterEach(() => { document.body.innerHTML = '' })

    it('shows the layers not hidden, one sub-row each, named by row and layer', async () => {
        await mount()
        const group = $('.layers')
        expect(group.getAttribute('role')).toBe('group')
        expect(group.getAttribute('aria-label')).toBe('Layers')
        expect($$('.layer-toggle').map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false'])
        expect(cell('Double · Allotment, Mon 11').getAttribute('aria-label')).toBe('Double · Allotment, Mon 11: 10')
        // a plain value is the first layer's
        expect(cell('Double · Allotment, Tue 12').getAttribute('aria-label')).toBe('Double · Allotment, Tue 12: 9')
        expect(cell('Double · Sold, Mon 11').getAttribute('aria-label')).toBe('Double · Sold, Mon 11: 6')
        const heads = $$('th.rowhead')
        expect(heads.map((h) => h.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Double Allotment', 'Sold'])
        expect(heads[1].getAttribute('aria-label')).toBe('Double · Sold')
    })

    it('toggling a layer redraws without a round trip and is remembered per grid', async () => {
        await mount()
        toggle('Allotment').click()
        await flush()
        // one layer left: the rows are drawn as before, showing it
        expect(cell('Double, Mon 11').getAttribute('aria-label')).toBe('Double, Mon 11: 6')
        expect(toggle('Sold').getAttribute('aria-disabled')).toBe('true')
        toggle('Sold').click()
        await flush()
        expect(toggle('Sold').getAttribute('aria-pressed')).toBe('true')
        toggle('Rate').click()
        await flush()
        expect(cell('Double · Rate, Tue 12').getAttribute('aria-label')).toBe('Double · Rate, Tue 12: 125')
        expect(actions).toEqual([])
        expect(JSON.parse(localStorage.getItem(LAYER_PREFS_KEY)!)).toEqual({ stock: ['sold', 'rate'] })
        // a new mount reads the choice back
        document.body.innerHTML = ''
        await mount()
        expect($$('.layer-toggle').map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'true'])
    })

    it('batch edits go to the layer edited, <id>_edits_<layerId>; a layer that is not editable is read-only', async () => {
        await mount(GRID, { stock_edits_rate: { dbl: { d1: '130' } } })
        expect(cell('Double · Sold, Mon 11').getAttribute('aria-readonly')).toBe('true')
        const c = cell('Double · Allotment, Mon 11')
        c.focus()
        key(c, '7')
        await flush()
        const input = $('td.editing input') as HTMLInputElement
        expect(input.inputMode).toBe('numeric')
        key(input, 'Enter')
        await flush()
        expect(changes).toEqual([{ fieldId: 'stock_edits_allotment', value: { dbl: { d1: '7' } } }])
        expect(cell('Double · Allotment, Mon 11').getAttribute('aria-label')).toBe('Double · Allotment, Mon 11: 7, changed')
        // the hidden layer's edit stays in the state, and shows once the layer is
        toggle('Rate').click()
        await flush()
        expect(cell('Double · Rate, Mon 11').getAttribute('aria-label')).toBe('Double · Rate, Mon 11: 130, changed')
    })

    it('an immediate edit names the layer; a selection names the real rows', async () => {
        await mount({ ...GRID, editMode: undefined, editActionId: 'edit' })
        const c = cell('Double · Allotment, Tue 12')
        c.focus()
        key(c, 'Enter')
        await flush()
        const input = $('td.editing input') as HTMLInputElement
        input.value = '4'
        key(input, 'Enter')
        await flush()
        expect(actions).toEqual([{ actionId: 'edit', parameters: { _rowId: 'dbl', _columnId: 'd2', _value: '4', _layer: 'allotment' } }])
        actions = []
        cell('Double · Allotment, Mon 11').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true, button: 0 }))
        window.dispatchEvent(new MouseEvent('pointerup'))
        await flush()
        cell('Double · Sold, Tue 12').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true, button: 0, shiftKey: true }))
        await flush()
        expect(changes[changes.length - 1]).toEqual({ fieldId: 'stock_selection', value: [{ rowId: 'dbl', columnIds: ['d1', 'd2'] }] })
        ;($$('.bar-action')[0]).click()
        expect(actions[actions.length - 1]).toEqual({ actionId: 'close', parameters: { _selection: [{ rowId: 'dbl', columnIds: ['d1', 'd2'] }] } })
    })

    it('« and » run the window action with the direction and the window start', async () => {
        await mount()
        expect($('.window-label').textContent).toBe('11–12 May')
        expect($('.window-prev').getAttribute('aria-label')).toBe('Previous period')
        $('.window-next').click()
        $('.window-prev').click()
        expect(actions).toEqual([
            { actionId: 'moveWindow', parameters: { _direction: 'next', _windowStart: '2026-05-11' } },
            { actionId: 'moveWindow', parameters: { _direction: 'previous', _windowStart: '2026-05-11' } },
        ])
    })

    it('reads the pending edits once per layer to draw, however many rows there are', async () => {
        const rows = Array.from({ length: 30 }, (_, i) => ({ ...GRID.sections[0].rows[0], id: `r${i}`, label: `Room ${i}` }))
        await mount({ ...GRID, sections: [{ id: 's', rows }] })
        let reads = 0
        el.state = { get stock_edits_allotment() { reads++; return { r7: { d1: '3' } } } }
        await flush()
        expect(cell('Room 7 · Allotment, Mon 11').getAttribute('aria-label')).toBe('Room 7 · Allotment, Mon 11: 3, changed')
        expect(reads).toBe(1)
    })

    it('without selection the keyboard keeps its place: arrows reach a read-only layer, Enter goes to the next editable cell', async () => {
        const row = GRID.sections[0].rows[0]
        await mount({ ...GRID, selection: undefined, sections: [{ id: 's', rows: [row, { ...row, id: 'sgl', label: 'Single' }] }] })
        const focused = () => el.shadowRoot!.activeElement?.getAttribute('aria-label')
        const edit = async (name: string, value: string) => {
            key(cell(name), 'Enter')
            await flush()
            const input = $('td.editing input') as HTMLInputElement
            input.value = value
            key(input, 'Enter')
            await flush()
        }
        cell('Double · Allotment, Mon 11').focus()
        key(cell('Double · Allotment, Mon 11'), 'ArrowDown')
        await flush()
        expect(focused()).toBe('Double · Sold, Mon 11: 6')
        key(cell('Double · Sold, Mon 11'), 'ArrowRight')
        await flush()
        expect(focused()).toBe('Double · Sold, Tue 12: 9')
        // only the editable cells are Tab stops
        expect(cell('Double · Sold, Mon 11').getAttribute('tabindex')).toBe('-1')
        expect(cell('Double · Allotment, Mon 11').getAttribute('tabindex')).toBe('0')
        await edit('Double · Allotment, Mon 11', '7')
        expect(focused()).toBe('Single · Allotment, Mon 11: 10')
        // the last one of its column: the focus stays in it
        await edit('Single · Allotment, Mon 11', '8')
        expect(focused()).toBe('Single · Allotment, Mon 11: 8, changed')
    })

    it('a grid that is only read has no focusable cells', async () => {
        await mount({ ...GRID, selection: undefined, editMode: undefined })
        expect($$('td[role="gridcell"][tabindex]')).toEqual([])
    })

    it('a grid without layers or window draws no toolbar and keeps <id>_edits', async () => {
        await mount({ ...GRID, layers: undefined, windowActionId: undefined, sections: [{ id: 's', rows: [{ id: 'dbl', label: 'Double', editable: true, cells: [{ value: '1' }, { value: '2' }] }] }] })
        expect($('.toolbar')).toBeNull()
        const c = cell('Double, Mon 11')
        c.focus()
        key(c, '3')
        await flush()
        key($('td.editing input'), 'Enter')
        await flush()
        expect(changes).toEqual([{ fieldId: 'stock_edits', value: { dbl: { d1: '3' } } }])
    })
})
