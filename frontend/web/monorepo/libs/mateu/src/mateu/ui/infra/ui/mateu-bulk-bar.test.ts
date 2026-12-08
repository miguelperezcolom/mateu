// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import './mateu-bulk-bar'
import type { MateuBulkBar } from './mateu-bulk-bar'
import type Button from '@mateu/shared/apiClients/dtos/componentmetadata/Button'
import { resetAnnouncer } from '@infra/a11y/announcer'

afterEach(() => { document.body.innerHTML = ''; resetAnnouncer() })

const buttons = [
    { actionId: 'confirmLines', label: 'Confirm lines', rowsSelectedRequired: true, enabledWhen: 'selectionCount >= 1' },
    { actionId: 'cancelLines', label: 'Cancel lines', rowsSelectedRequired: true, confirm: 'Cancel ${selectionCount} lines?' },
    { label: 'More', children: [{ actionId: 'splitLine', label: 'Split line', enabledWhen: 'selectionCount == 1', disabledReason: 'Select one row' }] },
] as unknown as Button[]

const mount = async (selection: unknown[], extra: Partial<MateuBulkBar> = {}) => {
    const el = document.createElement('mateu-bulk-bar') as MateuBulkBar
    el.buttons = buttons
    el.scope = { state: {}, selection }
    Object.assign(el, extra)
    document.body.append(el)
    await el.updateComplete
    return el
}
const root = (el: MateuBulkBar) => el.shadowRoot!

describe('the bulk bar element', () => {
    it('is not there while nothing is selected', async () => {
        const el = await mount([])
        expect(el.hasAttribute('hidden')).toBe(true)
        expect(root(el).querySelector('[role="toolbar"]')).toBeNull()
    })

    it('is a named toolbar with the count, the actions (a group as a menu button) and Clear selection', async () => {
        const el = await mount([{}, {}])
        expect(el.hasAttribute('hidden')).toBe(false)
        const bar = root(el).querySelector('[role="toolbar"]')!
        expect(bar.getAttribute('aria-label')).toBe('Actions on the selected rows')
        expect(root(el).querySelector('.count')!.textContent).toBe('2 selected')
        const labels = [...root(el).querySelectorAll('button.bb-btn')].map(b => b.textContent!.trim())
        expect(labels).toEqual(['Confirm lines', 'Cancel lines', 'Clear selection'])
        expect(root(el).querySelector('mateu-action-menu')).not.toBeNull()
    })

    it('runs an action with the selection', async () => {
        const press = vi.fn()
        const el = await mount([{}], { press })
        ;(root(el).querySelector('[data-action-id="confirmLines"]') as HTMLElement).click()
        expect(press).toHaveBeenCalledTimes(1)
        expect(press.mock.calls[0][0].actionId).toBe('confirmLines')
        expect(press.mock.calls[0][1]).toBe(false)
    })

    it('Clear selection empties it and gives the focus back', async () => {
        const clear = vi.fn()
        const returnFocus = vi.fn()
        const el = await mount([{}], { clear, returnFocus })
        ;(root(el).querySelector('[data-action-id="bulk-clear-selection"]') as HTMLElement).click()
        expect(clear).toHaveBeenCalledTimes(1)
        expect(returnFocus).toHaveBeenCalledTimes(1)
    })

    it('announces the count politely when it changes, never on an empty start', async () => {
        const el = await mount([])
        const polite = () => document.querySelector('[aria-live="polite"]')?.textContent ?? ''
        expect(polite()).toBe('')
        el.scope = { state: {}, selection: [{}, {}, {}] }
        await el.updateComplete
        expect(polite()).toBe('3 selected')
    })

    it('moves between its controls with the arrow keys', async () => {
        const el = await mount([{}])
        const items = [...root(el).querySelectorAll<HTMLElement>('button.bb-btn')]
        items[0].focus()
        root(el).querySelector('[role="toolbar"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
        expect(root(el).activeElement).toBe(items[1])
        root(el).querySelector('[role="toolbar"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
        expect((root(el).activeElement as HTMLElement).dataset.actionId).toBe('bulk-clear-selection')
    })
})
