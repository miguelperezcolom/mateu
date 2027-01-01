// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import './mateu-matrix-grid'
import type { MateuMatrixGrid } from './mateu-matrix-grid'

/**
 * Wave 2 (date matrices) as a user drives it: the drawing contract — fill + mark + icon + tooltip,
 * disabled and past cells, nested shaded sub-rows, section header text, legend, row filter,
 * attribute columns, add column — selection (pointer, keyboard) written into the HOST state as a
 * seed, the Selection bar, batch edits into `<id>_edits`, paste, live tone rules and editors.
 */
describe('mateu-matrix-grid wave 2 (DOM)', () => {
    const editor = { type: 'integer', min: -10, max: 99 }
    const GRID = {
        rowHeaderLabel: 'Room type',
        columns: [
            { id: 'd1', label: 'Mon 1', past: true },
            { id: 'd2', label: 'Tue 2' },
            { id: 'd3', label: 'Wed 3' },
        ],
        sections: [
            { id: 'hotel', title: 'Hotel A', header: '12 rooms', rows: [
                { id: 'dbl', label: 'Double', attributes: { code: 'DBL' }, editable: true, editor, cells: [
                    { value: '1' }, { value: '2', tone: 'success', mark: 'danger', icon: 'star', tooltip: 'Promo' }, { value: '3' },
                ], children: [
                    { id: 'dbl-allot', label: 'Allotment', editable: true, editor, cells: [{ value: '4' }, { value: '5' }, { value: '', disabled: true }] },
                ] },
                { id: 'sgl', label: 'Single', attributes: { code: 'SGL' }, editable: true, editor, cells: [{ value: '7' }, { value: '8' }, { value: '9' }] },
            ] },
        ],
        selection: 'range',
        selectionActions: [{ actionId: 'close', label: 'Close sales' }],
        editMode: 'batch',
        toneRules: [{ when: 'value < 0', tone: 'danger' }],
        legend: [{ label: 'Promotion', tone: 'danger', kind: 'mark' }, { label: 'Open', tone: 'success', kind: 'fill' }],
        rowFilter: true,
        attributeColumns: [{ id: 'code', label: 'Code' }],
        addColumnActionId: 'addDay',
    }
    let actions: { actionId: string, parameters: Record<string, unknown> }[]
    let changes: { fieldId: string, value: unknown, seed?: boolean }[]
    let host: HTMLDivElement
    let el: MateuMatrixGrid

    /** A host that behaves like mateu-component: it keeps the state and binds it back. */
    const mount = async (grid: unknown = GRID, state: Record<string, unknown> = {}) => {
        host = document.createElement('div')
        el = document.createElement('mateu-matrix-grid') as MateuMatrixGrid
        el.grid = grid as never
        el.gridId = 'avail'
        el.state = state
        host.addEventListener('value-changed', (e) => {
            const d = (e as CustomEvent).detail
            changes.push(d)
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
    const flush = () => el.updateComplete
    const key = (target: HTMLElement, k: string, init: KeyboardEventInit = {}) =>
        target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...init }))
    const press = async (target: HTMLElement, init: MouseEventInit = {}) => {
        target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true, button: 0, ...init }))
        window.dispatchEvent(new MouseEvent('pointerup'))
        await flush()
    }

    beforeEach(() => { actions = []; changes = [] })
    afterEach(() => { document.body.innerHTML = '' })

    it('an icon of the design system in a cell is drawn, never written as text', async () => {
        await mount({ ...GRID, sections: [{ rows: [{ id: 'r', label: 'Row', cells: [{ value: '1', icon: 'vaadin:trending-up' }, { value: '2', icon: 'star' }, { value: '3' }] }] }] })
        const drawn = $$('td[role="gridcell"] .icon')
        expect(drawn.map((i) => i.textContent!.trim())).toEqual(['', '★'])
        expect(drawn[0].querySelector('[data-icon]')!.getAttribute('data-icon')).toBe('vaadin:trending-up')
    })

    it('draws a grid of named gridcells: fill, mark ring, icon, tooltip, past and disabled', async () => {
        await mount()
        expect($('table').getAttribute('role')).toBe('grid')
        const promo = cell('Double, Tue 2')
        expect(promo.getAttribute('aria-label')).toBe('Double, Tue 2: 2, Promo')
        expect(promo.classList.contains('success')).toBe(true)
        expect(promo.classList.contains('mark-danger')).toBe(true)
        expect(promo.querySelector('.icon')!.textContent).toBe('★')
        expect(promo.getAttribute('title')).toBe('Promo')
        expect(cell('Double, Mon 1').classList.contains('past')).toBe(true)
        const gone = cell('Allotment, Wed 3')
        expect(gone.getAttribute('aria-disabled')).toBe('true')
        expect(gone.textContent!.trim()).toBe('')
        expect(cell('Double, Tue 2').getAttribute('aria-selected')).toBe('false')
    })

    it('section header text, legend, attribute columns and the add-column button', async () => {
        await mount()
        expect($('.section-header').textContent).toBe('12 rooms')
        const legend = $('ul.legend')
        expect(legend.getAttribute('aria-label')).toBe('Legend')
        expect(Array.from(legend.querySelectorAll('li')).map((l) => l.textContent)).toEqual(['Promotion', 'Open'])
        expect(legend.querySelector('.swatch')!.classList.contains('ring')).toBe(true)
        expect($$('th.attr').map((t) => t.textContent)).toEqual(['Code'])
        expect($$('td.attr[role="gridcell"]').map((t) => t.textContent)).toEqual(['DBL', '', 'SGL'])
        const add = $$('button').find((b) => b.getAttribute('aria-label') === 'Add column')!
        add.click()
        expect(actions).toEqual([{ actionId: 'addDay', parameters: {} }])
    })

    it('sub-rows are indented, shaded and folded by a toggle on the parent named like it', async () => {
        await mount()
        const toggle = $('button.row-toggle')
        expect(toggle.textContent!.replace(/[▸▾]/g, '').trim()).toBe('Double')
        expect(toggle.getAttribute('aria-expanded')).toBe('true')
        const child = $$('tbody tr').find((r) => r.textContent!.includes('Allotment'))!
        expect(child.classList.contains('child')).toBe(true)
        toggle.click()
        await flush()
        expect($('button.row-toggle').getAttribute('aria-expanded')).toBe('false')
        expect($$('tbody tr').some((r) => r.textContent!.includes('Allotment'))).toBe(false)
    })

    it('the row filter keeps matches with their ancestors', async () => {
        await mount()
        const box = $$('input').find((i) => i.getAttribute('aria-label') === 'Filter rows') as HTMLInputElement
        box.value = 'allot'
        box.dispatchEvent(new Event('input'))
        await flush()
        const heads = $$('tbody th[role="rowheader"]').map((h) => h.textContent!.replace(/[▸▾]/g, '').trim())
        expect(heads).toEqual(['Hotel A12 rooms', 'Double', 'Allotment'])
    })

    it('a click and a shift+click select a range: the host state gets a SEED, the bar runs actions with _selection', async () => {
        await mount()
        await press(cell('Double, Tue 2'))
        await press(cell('Allotment, Tue 2'), { shiftKey: true })
        const sel = changes.filter((c) => c.fieldId === 'avail_selection')
        expect(sel.every((c) => c.seed === true)).toBe(true)
        const entries = [{ rowId: 'dbl', columnIds: ['d2'] }, { rowId: 'dbl-allot', columnIds: ['d2'] }]
        expect(sel[sel.length - 1].value).toEqual(entries)
        expect(cell('Double, Tue 2').getAttribute('aria-selected')).toBe('true')
        const bar = $('[role="toolbar"]')
        expect(bar.getAttribute('aria-label')).toBe('Selection')
        expect(bar.textContent).toContain('2 selected')
        Array.from(bar.querySelectorAll('button')).find((b) => b.textContent === 'Close sales')!.click()
        expect(actions).toEqual([{ actionId: 'close', parameters: { _selection: entries } }])
        Array.from(bar.querySelectorAll('button')).find((b) => b.textContent === 'Clear selection')!.click()
        await flush()
        expect($('[role="toolbar"]')).toBeNull()
        expect(changes[changes.length - 1]).toMatchObject({ fieldId: 'avail_selection', value: [], seed: true })
    })

    it('selection actions: parameters travel with the selection, a group is one menu, a confirmation asks first', async () => {
        await mount({
            ...GRID,
            selectionActions: [
                { actionId: 'close', label: 'Close sales', confirmation: { message: 'Close {count} days?', confirmationText: 'Close' } },
                { actionId: 'season', label: 'High', parameters: { season: 'high' }, group: 'Season' },
                { actionId: 'season', label: 'Low', parameters: { season: 'low', _selection: 'ignored' }, group: 'Season' },
            ],
        })
        await press(cell('Double, Tue 2'))
        await press(cell('Allotment, Tue 2'), { shiftKey: true })
        const entries = [{ rowId: 'dbl', columnIds: ['d2'] }, { rowId: 'dbl-allot', columnIds: ['d2'] }]
        const bar = $('[role="toolbar"]')
        const menuButton = Array.from(bar.querySelectorAll('button')).find((b) => b.textContent?.startsWith('Season'))!
        expect(menuButton.getAttribute('aria-haspopup')).toBe('menu')
        expect(menuButton.getAttribute('aria-expanded')).toBe('false')
        expect(bar.querySelector('[role="menu"]')).toBeNull()
        menuButton.click()
        await flush()
        expect(menuButton.getAttribute('aria-expanded')).toBe('true')
        const items = $$('[role="menuitem"]')
        expect(items.map((i) => i.textContent)).toEqual(['High', 'Low'])
        items[1].click()
        await flush()
        expect(actions).toEqual([{ actionId: 'season', parameters: { season: 'low', _selection: entries } }])
        expect($('[role="menu"]')).toBeNull()
        // the question first, with the count; nothing runs until it is answered yes
        Array.from($('[role="toolbar"]').querySelectorAll('button')).find((b) => b.textContent === 'Close sales')!.click()
        const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement
        expect(dialog.textContent).toContain('Close 2 days?')
        expect(actions).toHaveLength(1)
        ;(dialog.querySelector('.mateu-confirm-accept') as HTMLElement).click()
        expect(actions[1]).toEqual({ actionId: 'close', parameters: { _selection: entries } })
    })

    it('keyboard: arrows move, shift+arrows extend, space selects, escape clears; selectionActionId fires on each change', async () => {
        await mount({ ...GRID, selectionActionId: 'selected' })
        const first = cell('Double, Mon 1')
        expect(first.getAttribute('tabindex')).toBe('0')
        first.focus()
        key(first, ' ')
        await flush()
        key(first, 'ArrowRight', { shiftKey: true })
        await flush()
        expect(el.shadowRoot!.activeElement).toBe(cell('Double, Tue 2'))
        expect(actions[actions.length - 1]).toEqual({ actionId: 'selected', parameters: { _selection: [{ rowId: 'dbl', columnIds: ['d1', 'd2'] }] }, background: true })
        key(cell('Double, Tue 2'), 'Escape')
        await flush()
        expect($$('td[aria-selected="true"]')).toHaveLength(0)
    })

    it('batch editing writes <id>_edits (not a seed), shows the cell as changed, keeps refused values open with aria-invalid', async () => {
        await mount()
        const c = cell('Single, Tue 2')
        c.focus()
        key(c, '5')
        await flush()
        let input = $('td.editing input') as HTMLInputElement
        // not a number input: a browser drops a comma from one as it is typed, and 12,5 was saved as 125
        expect([input.type, input.getAttribute('inputmode')]).toEqual(['text', null])
        expect(input.value).toBe('5')
        input.value = '500'
        key(input, 'Enter')
        await flush()
        input = $('td.editing input') as HTMLInputElement
        expect(input.getAttribute('aria-invalid')).toBe('true')
        input.value = '-3'
        input.dispatchEvent(new Event('input'))
        await flush()
        // the tone rule follows the typing, before anything is committed
        expect($('td.editing').classList.contains('danger')).toBe(true)
        key($('td.editing input'), 'Enter')
        await flush()
        expect(changes).toEqual([{ fieldId: 'avail_edits', value: { sgl: { d2: '-3' } } }])
        const edited = cell('Single, Tue 2')
        expect(edited.getAttribute('aria-label')).toBe('Single, Tue 2: -3, changed')
        expect(edited.classList.contains('changed')).toBe(true)
        expect(edited.classList.contains('danger')).toBe(true)
        // Enter moved down... there is no row below Single: focus stays on it
        expect(el.shadowRoot!.activeElement).toBe(edited)
        // the server's state no longer carries the key: the overlay is gone
        el.state = {}
        await flush()
        expect(cell('Single, Tue 2').getAttribute('aria-label')).toBe('Single, Tue 2: 8')
    })

    it('Tab commits and moves right; an edit back to the server value removes it', async () => {
        await mount(GRID, { avail_edits: { dbl: { d2: '6' } } })
        expect(cell('Double, Tue 2').getAttribute('aria-label')).toContain(', changed')
        const c = cell('Double, Tue 2')
        c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
        await flush()
        const input = $('td.editing input') as HTMLInputElement
        expect(input.value).toBe('6')
        input.value = '2'
        key(input, 'Tab')
        await flush()
        expect(changes).toEqual([{ fieldId: 'avail_edits', value: {} }])
        expect(el.shadowRoot!.activeElement).toBe(cell('Double, Wed 3'))
    })

    it('pastes TSV from the selection\'s top-left in batch mode', async () => {
        await mount()
        await press(cell('Double, Tue 2'))
        const paste = new Event('paste', { bubbles: true, composed: true, cancelable: true }) as Event & { clipboardData: unknown }
        Object.defineProperty(paste, 'clipboardData', { value: { getData: () => '10\t11\n12\tx\n' } })
        $('table').dispatchEvent(paste)
        await flush()
        // Allotment/Wed 3 is disabled and "x" is not an integer: both skipped
        expect(changes[changes.length - 1]).toEqual({ fieldId: 'avail_edits', value: { dbl: { d2: '10', d3: '11' }, 'dbl-allot': { d2: '12' } } })
    })

    it('pastes at the focused cell when the arrows have left the selection', async () => {
        await mount()
        await press(cell('Double, Tue 2'))
        key(cell('Double, Tue 2'), 'ArrowRight')
        await flush()
        const paste = new Event('paste', { bubbles: true, composed: true, cancelable: true }) as Event & { clipboardData: unknown }
        Object.defineProperty(paste, 'clipboardData', { value: { getData: () => '10' } })
        $('table').dispatchEvent(paste)
        await flush()
        expect(changes[changes.length - 1]).toEqual({ fieldId: 'avail_edits', value: { dbl: { d3: '10' } } })
    })

    it('immediate mode keeps editActionId', async () => {
        await mount({ ...GRID, editMode: undefined, selection: undefined, editActionId: 'edit' })
        const c = cell('Single, Wed 3')
        expect(c.getAttribute('tabindex')).toBe('0')
        key(c, 'Enter')
        await flush()
        const input = $('td.editing input') as HTMLInputElement
        input.value = '4'
        key(input, 'Enter')
        await flush()
        expect(actions).toEqual([{ actionId: 'edit', parameters: { _rowId: 'sgl', _columnId: 'd3', _value: '4' } }])
        expect(changes).toEqual([])
    })
})
