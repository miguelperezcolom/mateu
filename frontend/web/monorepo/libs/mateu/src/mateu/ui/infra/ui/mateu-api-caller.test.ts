// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

const notified: unknown[] = []
vi.mock('@application/Notifier.ts', () => ({ notify: (toast: unknown) => notified.push(toast) }))
vi.mock('@infra/http/clientErrorReporter.ts', () => ({ reportClientError: () => {}, failureReportOf: () => ({}) }))

import './mateu-api-caller'
import type { MateuApiCaller } from './mateu-api-caller'

/**
 * A failing micro frontend (found building the Mateu Explorer, 3.0-beta.51): a remote that is down
 * raised the PAGE-wide "No connection" toast. An island's caller tells it inside its own box.
 */
const fail = (from: Element, failure: Record<string, unknown>, retry?: () => void) =>
    from.dispatchEvent(new CustomEvent('backend-failed-event', {
        bubbles: true, composed: true, detail: { actionId: '', failure, retry },
    }))

const mount = async (inline: boolean) => {
    const caller = document.createElement('mateu-api-caller') as MateuApiCaller
    if (inline) caller.setAttribute('inline-failures', '')
    const child = document.createElement('div')
    caller.appendChild(child)
    document.body.appendChild(caller)
    await caller.updateComplete
    return { caller, child }
}

afterEach(() => { document.body.innerHTML = ''; notified.length = 0 })

describe('mateu-api-caller', () => {
    it('an island tells a failure inside its own box — never as a page-wide toast', async () => {
        const { caller, child } = await mount(true)
        const retry = vi.fn()
        fail(child, { kind: 'offline', message: 'No connection.', retryable: true }, retry)
        await caller.updateComplete
        expect(notified).toEqual([])
        const box = caller.shadowRoot!.querySelector('.inline-failure')!
        expect(box.getAttribute('role')).toBe('alert')
        // the island's server not answering is not the user being offline
        expect(box.textContent).toContain('could not be loaded')
        expect(box.textContent).not.toContain('No connection')
        ;(box.querySelector('button') as HTMLButtonElement).click()
        expect(retry).toHaveBeenCalledOnce()
        await caller.updateComplete
        expect(caller.shadowRoot!.querySelector('.inline-failure')).toBeNull()
    })

    it('the page\'s own caller keeps the toast', async () => {
        const { caller, child } = await mount(false)
        fail(child, { kind: 'server', message: 'The server could not complete the request.', retryable: true })
        await caller.updateComplete
        expect(notified).toHaveLength(1)
        expect(caller.shadowRoot!.querySelector('.inline-failure')).toBeNull()
    })

    it('one indicator per request: no veil (nor its spinner) over the skeleton of the view that loads', async () => {
        const { caller, child } = await mount(false)
        const called = (detail: Record<string, unknown>) => child.dispatchEvent(new CustomEvent('backend-called-event', {
            bubbles: true, composed: true, detail,
        }))
        const frame = () => caller.shadowRoot!.querySelector('.loader-frame') as HTMLElement
        called({ placeholderShown: true })
        await caller.updateComplete
        expect(frame().classList.contains('silent')).toBe(true)
        expect(frame().querySelector('.loader')).toBeNull()
        // still blocks a second click while the load is out
        expect(frame().style.pointerEvents).toBe('all')
        child.dispatchEvent(new CustomEvent('backend-succeeded-event', { bubbles: true, composed: true }))
        await caller.updateComplete
        expect(frame().style.display).toBe('none')
        // a request with nothing else showing it gets the veil and its spinner
        called({})
        await caller.updateComplete
        expect(frame().classList.contains('delayed-show')).toBe(true)
        expect(frame().querySelector('.loader')).not.toBeNull()
    })

    it('a busy button raises no veil: the rest of the screen stays usable while it works', async () => {
        const { caller, child } = await mount(false)
        const event = (type: string, detail: Record<string, unknown>) =>
            child.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }))
        const frame = () => caller.shadowRoot!.querySelector('.loader-frame') as HTMLElement
        event('backend-called-event', { actionId: 'save', requestId: 1, localFeedback: true })
        await caller.updateComplete
        expect(frame().style.display).toBe('none')
        expect(frame().style.pointerEvents).not.toBe('all')
        // a navigation started meanwhile gets its veil…
        event('backend-called-event', { actionId: '', requestId: 2 })
        await caller.updateComplete
        expect(frame().classList.contains('delayed-show')).toBe(true)
        // …and Save's answer does not lower it
        event('backend-succeeded-event', { actionId: 'save', requestId: 1 })
        await caller.updateComplete
        expect(frame().classList.contains('delayed-show')).toBe(true)
        // a late failure report about a request already settled ends nothing
        event('backend-failed-event', { actionId: 'save', requestId: 1, failure: { kind: 'cancelled' } })
        await caller.updateComplete
        expect(frame().classList.contains('delayed-show')).toBe(true)
        event('backend-succeeded-event', { actionId: '', requestId: 2 })
        await caller.updateComplete
        expect(frame().style.display).toBe('none')
        expect(caller.loading).toBe(false)
    })

    it('an event naming no request ends the oldest unnumbered one (the SSE stream numbers nothing)', async () => {
        const { caller, child } = await mount(false)
        const event = (type: string, detail: Record<string, unknown>) =>
            child.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }))
        event('backend-called-event', {})
        event('backend-called-event', { requestId: 7 })
        event('backend-cancelled-event', {})
        await caller.updateComplete
        expect(caller.requests.size).toBe(1)
        event('backend-cancelled-event', {})
        expect(caller.requests.size).toBe(1)
        event('backend-cancelled-event', { requestId: 7 })
        expect(caller.loading).toBe(false)
    })
})
