// @vitest-environment jsdom
// `FormField.autofocus`: the field takes the focus by code, through the page's one rule for that
// (a11y/initialFocus.ts) — never on a page nobody has acted on, never from who is writing, one field a page.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import './mateu-field'
import type { MateuField } from './mateu-field'
import { resetInteractionForTests, watchForInteraction } from '@infra/a11y/initialFocus.ts'

const mount = async (fieldId: string, over: Record<string, unknown> = {}) => {
    const el = document.createElement('mateu-field') as MateuField
    el.field = {
        fieldId, dataType: 'string', stereotype: 'regular', label: fieldId,
        required: false, disabled: false, readOnly: false, autofocus: true, ...over,
    } as never
    el.state = {}
    el.data = {}
    document.body.appendChild(el)
    await el.updateComplete
    await settled()
    return el
}

const settled = () => new Promise(resolve => setTimeout(resolve, 50))

/** Whether the focus is on this field or inside it. */
const holds = (el: Element) => document.activeElement === el

/** The user opened this screen: a click somewhere that is not a field. */
const act = () => document.dispatchEvent(new Event('pointerdown'))

beforeEach(() => {
    resetInteractionForTests()
    watchForInteraction()
})

afterEach(() => { document.body.innerHTML = '' })

describe('mateu-field autofocus', () => {
    it('takes the focus when the screen opens after something the user did', async () => {
        act()
        expect(holds(await mount('name'))).toBe(true)
    })

    it('does not on a page nobody has acted on: the first Tab belongs to the skip link', async () => {
        expect(holds(await mount('name'))).toBe(false)
    })

    it('does nothing for a field that does not ask', async () => {
        act()
        expect(holds(await mount('name', { autofocus: false }))).toBe(false)
    })

    it('is one field a page: the first that asks', async () => {
        act()
        const first = await mount('first')
        const second = await mount('second')
        expect(holds(first)).toBe(true)
        expect(holds(second)).toBe(false)
    })

    it('is free again once the field that had it left the page', async () => {
        act()
        ;(await mount('first')).remove()
        expect(holds(await mount('second'))).toBe(true)
    })

    it('never takes the focus from who is writing', async () => {
        act()
        const input = document.body.appendChild(document.createElement('input'))
        input.focus()
        await mount('name')
        expect(document.activeElement).toBe(input)
    })

    it('a redraw of the same field does not take it back', async () => {
        act()
        const el = await mount('name')
        const button = document.body.appendChild(document.createElement('button'))
        button.focus()
        el.field = { ...el.field! }
        await el.updateComplete
        await settled()
        expect(document.activeElement).toBe(button)
    })
})
