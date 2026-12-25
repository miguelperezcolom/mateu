// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { ActionBarFit, actionScopeOf, appHeaderScopeOf, barOverflows, columnActionNode, runActionItem } from './actionBar'

afterEach(() => { document.body.innerHTML = '' })

describe('the action bar fit (measured overflow)', () => {
    const buttons = [
        { label: 'A', actionId: 'a' }, { label: 'B', actionId: 'b' },
        { label: 'Save', actionId: 's', buttonStyle: 'primary' }, { label: 'Hidden', actionId: 'h', visibleWhen: 'false' },
    ]

    it('starts with everything inline and shrinks one slot per overflowing render, never below the trigger', () => {
        const fit = new ActionBarFit()
        expect(fit.split(buttons).overflow).toEqual([])
        expect(fit.split(buttons).inline.map(b => b.actionId)).toEqual(['a', 'b', 's'])
        expect(fit.shrink(false, 3)).toBe(false)
        expect(fit.shrink(true, 3)).toBe(true)
        expect(fit.capacity).toBe(2)
        // the primary keeps its slot; the rest go into "More", in declared order
        expect(fit.split(buttons)).toEqual({ inline: [buttons[2]], overflow: [buttons[0], buttons[1]] })
        expect(fit.shrink(true, 3)).toBe(true)
        expect(fit.shrink(true, 3)).toBe(false)
        expect(fit.capacity).toBe(1)
        expect(fit.reset()).toBe(true)
        expect(fit.reset()).toBe(false)
    })

    it('overflows when the bar runs past the row or wraps onto a second line', () => {
        const box = (top: number, height = 20) => ({ top, bottom: top + height, height })
        expect(barOverflows({ right: 100 }, { right: 100 }, [box(0), box(0)])).toBe(false)
        expect(barOverflows({ right: 102 }, { right: 100 }, [])).toBe(true)
        expect(barOverflows({ right: 90 }, { right: 100 }, [box(0), box(24)])).toBe(true)
    })

    it('overflows when a right-aligned bar runs out of the row on the LEFT', () => {
        const at = (left: number, right: number) => ({ top: 0, bottom: 20, height: 20, left, right })
        const row = { left: 50, right: 650 }
        expect(barOverflows({ right: 650 }, row, [at(60, 200), at(210, 650)])).toBe(false)
        expect(barOverflows({ right: 650 }, row, [at(-150, -60), at(510, 650)])).toBe(true)
    })
})

describe('the scope of a surface', () => {
    it('takes its listing selection by id, else the crud one', () => {
        expect(actionScopeOf({ state: { orders_selected_items: [1, 2], crud_selected_items: [3] } }, 'orders').selection).toEqual([1, 2])
        expect(actionScopeOf({ state: { crud_selected_items: [3] } }).selection).toEqual([3])
        expect(appHeaderScopeOf({ day: 'open' })).toMatchObject({ state: {}, selection: [], appState: { day: 'open' } })
    })
})

describe('running an item', () => {
    it('a disabled item runs nothing', () => {
        const ran: boolean[] = []
        runActionItem({ actionId: 'x', disabled: true, disabledReason: 'No' }, {}, c => ran.push(c))
        expect(ran).toEqual([])
    })

    it('an item without a question runs at once; one with a question waits for the answer', () => {
        const ran: boolean[] = []
        runActionItem({ actionId: 'x' }, {}, c => ran.push(c))
        expect(ran).toEqual([false])
        runActionItem({ actionId: 'y', confirm: 'Delete ${selectionCount} rows?' }, { selection: [1, 2] }, c => ran.push(c))
        const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement
        expect(dialog.textContent).toContain('Delete 2 rows?')
        ;(dialog.querySelector('.mateu-confirm-deny') as HTMLElement).click()
        expect(ran).toEqual([false])
        runActionItem({ actionId: 'y', confirm: 'Sure?' }, {}, c => ran.push(c))
        ;(document.querySelector('[role="alertdialog"] .mateu-confirm-accept') as HTMLElement).click()
        expect(ran).toEqual([false, true])
    })
})

describe('row actions (ColumnAction) on the action tree', () => {
    it('keep their abilities and nest', () => {
        expect(columnActionNode({ methodNameInCrud: 'refund', label: 'Refund', disabled: true, disabledReason: 'Paid out',
            section: 'Money', children: [{ methodNameInCrud: 'partial', label: 'Partial' }] })).toMatchObject({
            actionId: 'refund', label: 'Refund', disabled: true, disabledReason: 'Paid out', section: 'Money',
            children: [{ actionId: 'partial', label: 'Partial', disabled: false }],
        })
    })

    it('show their related records ("Notes (3)", capped at 25+); a count implies populated', () => {
        expect(columnActionNode({ methodNameInCrud: 'notes', label: 'Notes', count: 3 })).toMatchObject({ label: 'Notes (3)', populated: true })
        expect(columnActionNode({ methodNameInCrud: 'payments', label: 'Payments', count: 40 }).label).toBe('Payments (25+)')
        expect(columnActionNode({ methodNameInCrud: 'print', label: 'Print', count: 0 })).toMatchObject({ label: 'Print', populated: false })
        expect(columnActionNode({ methodNameInCrud: 'docs', label: 'Documents', populated: true }).populated).toBe(true)
    })
})
