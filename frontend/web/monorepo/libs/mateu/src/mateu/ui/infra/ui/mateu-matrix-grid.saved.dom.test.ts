// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import './mateu-component'
import './mateu-matrix-grid'
import type { MateuMatrixGrid } from './mateu-matrix-grid'
import { sentStates } from './echo'
import { httpService } from '@application/HttpService'
import { sseService } from '@application/SSEService'
import { sameCellValue } from './matrixLayers'
import { withoutAccepted } from './matrixAccepted'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'

/**
 * A matrix grid edited in batch, across the saves of its page: what the server has already stored is not sent again
 * (it would write over what somebody else saved since), and what it may not have stays pending.
 */
describe('the pending edits of a matrix grid across saves', () => {
    const cells = (...allotments: string[]) => allotments.map((v) => ({ values: { allotment: v, sold: '1', rate: '100.00' } }))
    const gridOf = (days: string[], double: unknown[], extra: object = {}) => ({
        type: ComponentMetadataType.MatrixGrid,
        columns: days.map((id) => ({ id, label: id })),
        layers: [
            { id: 'allotment', label: 'Allotment', editable: true, editor: { type: 'integer', min: 0 } },
            { id: 'sold', label: 'Sold' },
            { id: 'rate', label: 'Rate', editable: true, hidden: true, editor: { type: 'number' } },
        ],
        sections: [{ id: 's', rows: [{ id: 'dbl', label: 'Double', editable: true, cells: double }] }],
        editMode: 'batch',
        ...extra,
    })
    const pageOf = (grid: unknown) => ({
        id: crypto.randomUUID(), type: ComponentType.ServerSide, serverSideType: 'Stock', initialData: {}, actions: [], triggers: [], rules: [],
        validations: [], children: [{ id: 'stock', type: ComponentType.ClientSide, metadata: grid, children: [] }],
    })
    let page: any
    let grid: MateuMatrixGrid

    /** The page as the host holds it, with the grid bound to it as its renderer binds it. */
    const bind = async () => {
        grid.state = page.state
        grid.grid = page.component.children[0].metadata
        await grid.updateComplete
        grid.state = page.state
        await grid.updateComplete
    }
    const open = async (metadata: unknown, state: Record<string, unknown> = {}) => {
        page = document.createElement('mateu-component')
        page.id = 'page'
        page.component = pageOf(metadata)
        page.state = state
        grid = document.createElement('mateu-matrix-grid') as MateuMatrixGrid
        grid.gridId = 'stock'
        grid.addEventListener('value-changed', (e) => { page.valueChangedListener(e); grid.state = page.state })
        document.body.appendChild(grid)
        await bind()
    }
    const send = () => sentStates(page, page.state, undefined)
    const answer = async (sent: ReturnType<typeof send>, drawn: unknown | undefined, commands: unknown[] = [], service: any = httpService) => {
        const fragment = { targetComponentId: 'page', action: 'Replace', component: drawn && pageOf(drawn), state: {} }
        // what the page's own subscription does with a fragment
        const { upstream } = await import('@domain/state')
        const subscription = upstream.subscribe((m: any) => { if (m.fragment) page.applyFragment(m.fragment) })
        const increment = { fragments: drawn ? [fragment] : [], commands, messages: [] }
        if (service === httpService) service.handleUIIncrement(increment, page, '', sent)
        else service.handleUIIncrement(increment, page, '', undefined, false, sent)
        subscription.unsubscribe()
        await bind()
    }
    const accepted = (edits: object) => ({ type: 'MatrixEditsAccepted', data: { edits } })
    const cell = (name: string) => Array.from(grid.shadowRoot!.querySelectorAll('td[role="gridcell"]'))
        .find((c) => c.getAttribute('aria-label')!.startsWith(name)) as HTMLElement
    const key = (target: HTMLElement, k: string) =>
        target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }))
    const type = async (name: string, value: string) => {
        key(cell(name), 'Enter')
        await grid.updateComplete
        const input = grid.shadowRoot!.querySelector('td.editing input') as HTMLInputElement
        input.value = value
        key(input, 'Enter')
        await grid.updateComplete
    }
    const pending = () => page.state.stock_edits_allotment ?? {}

    beforeEach(() => localStorage.clear())
    afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })

    it('a cell the page shows saved is not sent with the next one', async () => {
        await open(gridOf(['d1', 'd2'], cells('12', '12')))
        await type('Double · Allotment, d1', '51')
        expect(pending()).toEqual({ dbl: { d1: '51' } })
        await answer(send(), gridOf(['d1', 'd2'], cells('51', '12')))
        expect(pending()).toEqual({})
        expect(cell('Double · Allotment, d1').getAttribute('aria-label')).toBe('Double · Allotment, d1: 51')
        await type('Double · Allotment, d2', '33')
        expect(pending()).toEqual({ dbl: { d2: '33' } })
    })

    it('taking a saved cell out is not a change of the user: the page is neither dirty nor saved again', async () => {
        await open(gridOf(['d1'], cells('12')))
        await type('Double · Allotment, d1', '51')
        page.component.confirmOnNavigationIfDirty = true
        const dirty = vi.fn()
        page.addEventListener('dirty', dirty)
        const run = vi.spyOn(page, 'manageActionRequestedEvent')
        page.component.triggers = [{ type: 'OnValueChange', actionId: 'x' }]
        await answer(send(), gridOf(['d1'], cells('51')))
        expect(pending()).toEqual({})
        expect(dirty).not.toHaveBeenCalled()
        expect(run).not.toHaveBeenCalled()
    })

    it('a cell edited again while the save is on its way stays pending, also when it goes back to what it was', async () => {
        await open(gridOf(['d1', 'd2'], cells('12', '12')))
        await type('Double · Allotment, d1', '51')
        await type('Double · Allotment, d2', '33')
        const sent = send()
        await type('Double · Allotment, d1', '60')
        await type('Double · Allotment, d2', '12')
        await answer(sent, gridOf(['d1', 'd2'], cells('51', '33')), [accepted({ stock_edits_allotment: { dbl: { d1: '51', d2: '33' } } })])
        expect(pending()).toEqual({ dbl: { d1: '60', d2: '12' } })
        // drawn again: from here on the value shown is the one to go back to
        await type('Double · Allotment, d1', '51')
        expect(pending()).toEqual({ dbl: { d2: '12' } })
    })

    it('what is being typed when the answer comes goes on', async () => {
        await open(gridOf(['d1', 'd2'], cells('12', '12')))
        await type('Double · Allotment, d1', '51')
        const sent = send()
        key(cell('Double · Allotment, d2'), '3')
        await grid.updateComplete
        await answer(sent, gridOf(['d1', 'd2'], cells('51', '12')))
        const input = grid.shadowRoot!.querySelector('td.editing input') as HTMLInputElement
        expect(input.value).toBe('3')
        key(input, 'Enter')
        await grid.updateComplete
        expect(pending()).toEqual({ dbl: { d2: '3' } })
    })

    it('an error, no answer, or a value the server changed or did not take leaves the edit pending', async () => {
        await open(gridOf(['d1'], cells('12')))
        await type('Double · Allotment, d1', '51')
        await answer(send(), undefined)
        expect(pending()).toEqual({ dbl: { d1: '51' } })
        await answer(send(), gridOf(['d1'], cells('12')))
        expect(pending()).toEqual({ dbl: { d1: '51' } })
        await answer(send(), gridOf(['d1'], cells('40')))
        expect(pending()).toEqual({ dbl: { d1: '51' } })
    })

    it('a hidden layer is confirmed by its values; another date window waits', async () => {
        await open(gridOf(['d1'], cells('12')), {
            stock_edits_rate: { dbl: { d1: '140.5', d9: '99' } },
            stock_edits_allotment: { dbl: { d9: '7' } },
        })
        await answer(send(), gridOf(['d1'], [{ values: { allotment: '12', sold: '1', rate: '140.50' } }]))
        expect(page.state.stock_edits_rate).toEqual({ dbl: { d9: '99' } })
        expect(pending()).toEqual({ dbl: { d9: '7' } })
    })

    it('paging the window confirms nothing', async () => {
        await open(gridOf(['d1'], cells('12')))
        await type('Double · Allotment, d1', '51')
        await answer(send(), gridOf(['d2'], cells('8')))
        await answer(send(), gridOf(['d1'], cells('12')))
        expect(pending()).toEqual({ dbl: { d1: '51' } })
        // and going back to the value shown still takes the edit out
        await type('Double · Allotment, d1', '12')
        expect(pending()).toEqual({})
    })

    it.each([['fetch', httpService], ['stream', sseService]])('the cells the save accepted go out in every window, also without the page (%s)', async (_, service) => {
        await open(gridOf(['d1', 'd2'], cells('12', '12')), { stock_edits_allotment: { dbl: { d1: '51', d2: '33', d9: '7' } } })
        const sent = send()
        await type('Double · Allotment, d2', '34')
        await answer(sent, undefined, [accepted({ stock_edits_allotment: { dbl: { d1: '51', d2: '33', d9: '7' } } })], service)
        expect(pending()).toEqual({ dbl: { d2: '34' } })
        // the page did not come again: the grid shows what was saved
        expect(cell('Double · Allotment, d1').getAttribute('aria-label')).toBe('Double · Allotment, d1: 51')
        await type('Double · Allotment, d2', '33')
        expect(pending()).toEqual({})
    })

    it('some cells accepted, the others not', async () => {
        await open(gridOf(['d1', 'd2'], cells('12', '12')), { stock_edits_allotment: { dbl: { d1: '51', d2: '33' } } })
        await answer(send(), gridOf(['d1', 'd2'], cells('51', '12')), [accepted({ stock_edits_allotment: { dbl: { d1: '51' } } })])
        expect(pending()).toEqual({ dbl: { d2: '33' } })
        expect(cell('Double · Allotment, d2').getAttribute('aria-label')).toBe('Double · Allotment, d2: 33, changed')
    })

    it('a grid without layers, and one that saves cell by cell', async () => {
        const plain = (v: string, extra: object = {}) => gridOf(['d1'], [{ value: v }], { layers: undefined, ...extra })
        await open(plain('12'))
        await type('Double, d1', '51')
        expect(page.state.stock_edits).toEqual({ dbl: { d1: '51' } })
        await answer(send(), plain('51'))
        expect(page.state.stock_edits).toEqual({})
        const actions: unknown[] = []
        const immediate = { editMode: undefined, editActionId: 'edit' }
        document.body.innerHTML = ''
        await open(plain('12', immediate))
        grid.addEventListener('action-requested', (e) => actions.push((e as CustomEvent).detail))
        await type('Double, d1', '51')
        await answer(send(), plain('51', immediate))
        expect(actions).toEqual([{ actionId: 'edit', parameters: { _rowId: 'dbl', _columnId: 'd1', _value: '51' } }])
        expect(page.state).toEqual({})
    })

    describe('a value its cell refuses', () => {
        const input = () => grid.shadowRoot!.querySelector('td.editing input') as HTMLInputElement | null
        const alert = () => grid.shadowRoot!.querySelector('[role="alert"]')?.textContent
        const focused = () => grid.shadowRoot!.activeElement
        let ran: string[]
        let elsewhere: HTMLButtonElement

        const typeAndLeave = async (value: string) => {
            key(cell('Double · Allotment, d1'), 'Enter')
            await grid.updateComplete
            input()!.value = value
            input()!.dispatchEvent(new Event('input'))
            elsewhere.focus()
            await grid.updateComplete
        }
        const ask = async (actionId: string, more: object = {}) => {
            page.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId, parameters: {}, ...more } }))
            await grid.updateComplete
        }
        const openInPage = async (metadata: unknown) => {
            await open(metadata)
            page.component.actions = ['save', 'cancel', 'poll'].map((id) => ({ id }))
            ran = []
            page.requestActionCallToServerOrBubble = (d: any) => { ran.push(d.actionId) }
            // as the page has it: inside, across a shadow root
            const island = document.createElement('div')
            island.attachShadow({ mode: 'open' }).appendChild(grid)
            elsewhere = document.createElement('button')
            document.body.append(page, elsewhere)
            page.shadowRoot.appendChild(island)
            await grid.updateComplete
        }

        it('is kept with its reason when the user leaves it, without taking the focus back by itself', async () => {
            await openInPage(gridOf(['d1', 'd2'], cells('21', '12')))
            await typeAndLeave('-3')
            expect(input()!.value).toBe('-3')
            expect(input()!.getAttribute('aria-invalid')).toBe('true')
            expect(input()!.getAttribute('aria-describedby')).toBe('refusal')
            expect(alert()).toBe('Enter 0 or more. Esc discards it.')
            expect(document.activeElement).toBe(elsewhere)
            expect(pending()).toEqual({})
        })

        it('the save waits, with the focus back in the cell, until it is corrected', async () => {
            await openInPage(gridOf(['d1', 'd2'], cells('21', '12')))
            await typeAndLeave('-3')
            await ask('save')
            expect(ran).toEqual([])
            expect(focused()).toBe(input())
            // neither another cell nor another layer drops it
            cell('Double · Allotment, d2').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
            ;(grid.shadowRoot!.querySelector('[data-layer="sold"]') as HTMLElement).click()
            await grid.updateComplete
            expect(input()!.value).toBe('-3')
            input()!.value = '3'
            input()!.dispatchEvent(new Event('input'))
            key(input()!, 'Enter')
            await grid.updateComplete
            expect(alert()).toBeUndefined()
            await ask('save')
            expect(ran).toEqual(['save'])
            expect(pending()).toEqual({ dbl: { d1: '3' } })
        })

        it('Escape discards it, and what is not the user asking to save goes on', async () => {
            await openInPage(gridOf(['d1'], cells('21')))
            await typeAndLeave('-3')
            await ask('poll', { _origin: { kind: 'trigger' } })
            await ask('poll', { background: true })
            await ask('cancel')
            expect(ran).toEqual(['poll', 'poll', 'cancel'])
            // a refresh of the page does not lose it
            await answer(send(), gridOf(['d1'], cells('22')))
            expect(input()!.value).toBe('-3')
            page.component.actions = [{ id: 'save' }]
            await ask('save')
            key(input()!, 'Escape')
            await grid.updateComplete
            await ask('save')
            expect(ran).toEqual(['poll', 'poll', 'cancel', 'save'])
            expect(cell('Double · Allotment, d1').getAttribute('aria-label')).toBe('Double · Allotment, d1: 22')
        })

        it('a stored value outside the limits does not hold the save when its cell is only opened', async () => {
            await openInPage(gridOf(['d1'], cells('-4')))
            key(cell('Double · Allotment, d1'), 'Enter')
            await grid.updateComplete
            // still open, and then left
            await ask('save')
            elsewhere.focus()
            await grid.updateComplete
            expect(input()).toBeNull()
            await ask('save')
            expect(ran).toEqual(['save', 'save'])
            expect(pending()).toEqual({})
            // typed over with another one it does not take, it does
            await typeAndLeave('-5')
            await ask('save')
            expect(ran).toEqual(['save', 'save'])
        })

        it('the page says which cell it waits for, as the grid may be in a tab that is not shown', async () => {
            await openInPage(gridOf(['d1'], cells('21')))
            const toasts: any[] = []
            page.notify = (text: string) => toasts.push(text)
            await typeAndLeave('-3')
            await ask('save')
            expect(toasts).toEqual(['Double · Allotment, d1: Enter 0 or more. Esc discards it.'])
        })

        it('its row comes back when it was filtered out', async () => {
            await openInPage(gridOf(['d1'], cells('21'), { rowFilter: true }))
            await typeAndLeave('-3')
            grid.filterText = 'nothing like it'
            await grid.updateComplete
            expect(input()).toBeNull()
            await ask('save')
            expect(ran).toEqual([])
            expect(focused()).toBe(input())
        })

        it('says the limits, or that it takes whole numbers', async () => {
            for (const [editor, value, text] of [
                [{ type: 'integer', min: 0, max: 10 }, '11', 'Enter a value from 0 to 10'],
                [{ type: 'integer', min: 0, max: 10 }, '2.5', 'Enter a whole number'],
                [{ type: 'number', max: 9.5 }, '10', 'Enter 9.5 or less'],
            ] as const) {
                document.body.innerHTML = ''
                const metadata = gridOf(['d1'], cells('1'))
                metadata.layers[0].editor = editor as any
                await openInPage(metadata)
                await typeAndLeave(value)
                expect(alert()).toBe(`${text}. Esc discards it.`)
            }
        })

        it('cell by cell it is cancelled on leaving, as before', async () => {
            await openInPage(gridOf(['d1'], cells('21'), { editMode: undefined, editActionId: 'edit' }))
            await typeAndLeave('-3')
            expect(input()).toBeNull()
            await ask('save')
            expect(ran).toEqual(['save'])
        })
    })

    describe('a number half typed ("-", "1e"), which a number input reports as empty', () => {
        const input = () => grid.shadowRoot!.querySelector('td.editing input') as HTMLInputElement
        /** The input as the browser leaves it with text on screen that is no number yet: no value, bad input. */
        const halfTyped = async () => {
            const writes: string[] = []
            const own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!
            own.set!.call(input(), '')
            Object.defineProperty(input(), 'value', { configurable: true, get() { return own.get!.call(this) }, set(v) { writes.push(v); own.set!.call(this, v) } })
            Object.defineProperty(input(), 'validity', { configurable: true, value: { badInput: true } })
            input().dispatchEvent(new Event('input'))
            await grid.updateComplete
            return writes
        }

        it('is left as it is on the screen while it is typed', async () => {
            await open(gridOf(['d1'], cells('21')))
            key(cell('Double · Allotment, d1'), 'Enter')
            await grid.updateComplete
            // writing the empty value back wiped the minus sign: -3 became 3
            expect(await halfTyped()).toEqual([])
        })

        it('is refused, not taken for a cell left empty', async () => {
            await open(gridOf(['d1'], cells('21')))
            key(cell('Double · Allotment, d1'), 'Enter')
            await grid.updateComplete
            await halfTyped()
            key(input(), 'Enter')
            await grid.updateComplete
            expect(input().getAttribute('aria-invalid')).toBe('true')
            expect(grid.shadowRoot!.querySelector('[role="alert"]')!.textContent).toBe('Enter a whole number. Esc discards it.')
            expect(pending()).toEqual({})
            expect(grid.holdsRefusedValue()).toBe(true)
        })

        it('a sign or a separator that starts the edit is typed by the browser, in an empty editor that has the focus', async () => {
            await open(gridOf(['d1'], cells('21')))
            const press = (k: string) => {
                const e = new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true })
                cell('Double · Allotment, d1').dispatchEvent(e)
                return e
            }
            // a letter starts no number: it used to open an empty editor, and Enter emptied the cell
            press('x')
            await grid.updateComplete
            expect(input()).toBeNull()
            const e = press('-')
            expect(e.defaultPrevented).toBe(false)
            expect(input().value).toBe('')
            expect(grid.shadowRoot!.activeElement).toBe(input())
        })
    })

    it('equal is what a person reads as equal', () => {
        const number = { type: 'number' }
        expect(sameCellValue(number, '5.0', '5')).toBe(true)
        expect(sameCellValue(number, '.5', '0.50')).toBe(true)
        expect(sameCellValue(number, '-0', '0')).toBe(true)
        expect(sameCellValue(number, '-5', '5')).toBe(false)
        expect(sameCellValue(number, '9007199254740993', '9007199254740992')).toBe(false)
        expect(sameCellValue(number, '', '0')).toBe(false)
        // a text is what is written: a code 007 is not 7
        expect(sameCellValue({ type: 'text' }, '007', '7')).toBe(false)
        expect(sameCellValue(null, '5.0', '5')).toBe(false)
    })

    it('an accepted number is the one that was sent as text', () => {
        const edits = { a: { x: '51', y: '1' }, b: { x: '2' } }
        expect(withoutAccepted(edits, { a: { x: 51 }, b: { x: '2' }, c: { x: '1' } })).toEqual({ a: { y: '1' } })
        expect(withoutAccepted(edits, { a: { x: '52' } })).toBe(edits)
        expect(withoutAccepted(undefined, { a: {} })).toBeUndefined()
    })
})
