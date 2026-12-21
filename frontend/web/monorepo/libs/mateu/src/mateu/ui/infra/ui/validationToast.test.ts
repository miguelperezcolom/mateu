// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { notify, setNotifier } from '@application/Notifier.ts'
import { neutralNotifier } from '@infra/notify/neutralNotifier.ts'
import { pendingActions } from './pendingActions'
import { announceUrlChange } from './urlChanges'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'

/**
 * The "There are validation errors" toast has no clock (an error stays until it is dismissed), so
 * something has to say when it stops being true: the next action that succeeds, or the user moving
 * on. Without that it stayed above "Item saved successfully" and followed the user to other screens.
 * Driven with the real (neutral) notifier: what counts is what is on the page.
 */

const alerts = () => Array.from(document.querySelectorAll<HTMLElement>('[role="alert"]'))
// a closing toast fades for 200 ms before it leaves the page
const settle = () => new Promise(resolve => setTimeout(resolve, 250))
const texts = () => alerts().map(t => t.textContent)

const mount = async (actions: unknown[], state: Record<string, unknown>) => {
    const el = document.createElement('mateu-component') as MateuComponent & Record<string, any>
    el.id = 'c1'
    el.route = '/form'
    el.component = {
        id: 'c1', type: ComponentType.ServerSide, serverSideType: 'x.Form', route: '/form', children: [], triggers: [], actions,
        validations: [{ fieldId: 'name', condition: "state['name']", message: 'Cannot be empty' }],
    } as any
    el.state = state
    el.data = {}
    document.body.appendChild(el)
    await el.updateComplete
    return el
}
const request = (el: HTMLElement, actionId: string, detail = {}) =>
    (el as any).manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId, ...detail }, bubbles: true, composed: true }))
const answered = (el: HTMLElement, actionId: string, ok = true) =>
    el.dispatchEvent(new CustomEvent(ok ? 'backend-succeeded-event' : 'backend-failed-event', { detail: { actionId }, bubbles: true, composed: true }))

const SAVE = { id: 'save', validationRequired: true }

beforeEach(() => setNotifier(neutralNotifier))
afterEach(() => {
    document.body.innerHTML = ''
    pendingActions.reset()
    announceUrlChange()
    setNotifier({ show: () => {} })
})

describe('the validation toast', () => {
    it('is an assertive alert, and stays while nothing changed', async () => {
        const el = await mount([SAVE], { name: '' })
        request(el, 'save')
        await settle()
        expect(texts()).toHaveLength(1)
        expect(alerts()[0].getAttribute('aria-live')).toBe('assertive')
        expect(alerts()[0].textContent).toContain('Name: Cannot be empty')
    })

    it('a second refusal replaces it instead of piling up', async () => {
        const el = await mount([SAVE], { name: '' })
        request(el, 'save')
        request(el, 'save')
        await settle()
        expect(texts()).toHaveLength(1)
    })

    it('goes when the corrected form is sent', async () => {
        const el = await mount([SAVE], { name: '' })
        request(el, 'save')
        el.state = { name: 'Ana' }
        request(el, 'save')
        await settle()
        expect(texts()).toEqual([])
    })

    it('goes when another action succeeds, not when it fails', async () => {
        const el = await mount([SAVE, { id: 'prev' }], { name: '' })
        request(el, 'save')
        request(el, 'prev')
        answered(el, 'prev', false)
        await settle()
        expect(texts()).toHaveLength(1)
        request(el, 'prev')
        answered(el, 'prev')
        await settle()
        expect(texts()).toEqual([])
    })

    it('a request of the page itself (an autosave, a combo searching its options) does not retire it', async () => {
        const el = await mount([SAVE, { id: 'autosave', background: true }], { name: '' })
        request(el, 'save')
        request(el, 'autosave')
        answered(el, 'autosave')
        await settle()
        expect(texts()).toHaveLength(1)
    })

    it('goes when the user moves to another URL, and when its form leaves the page', async () => {
        const el = await mount([SAVE], { name: '' })
        request(el, 'save')
        announceUrlChange()
        await settle()
        expect(texts()).toEqual([])
        request(el, 'save')
        el.remove()
        await settle()
        expect(texts()).toEqual([])
    })

    it("the server's own refusal goes the same way, but not with the answer that brought it", async () => {
        const el = await mount([{ id: 'send' }], { name: '' })
        const refusal = { title: 'There are validation errors', text: '• Name: must not be empty', variant: 'error' }
        request(el, 'send')
        // a streamed answer shows its messages before it reports its success
        notify(refusal, el)
        answered(el, 'send')
        await settle()
        expect(texts()).toHaveLength(1)
        request(el, 'send')
        answered(el, 'send')
        await settle()
        expect(texts()).toEqual([])
    })

    it('any other error still stays until the user dismisses it', async () => {
        const el = await mount([{ id: 'send' }], { name: '' })
        notify({ text: 'The card was declined', variant: 'error' }, el)
        request(el, 'send')
        answered(el, 'send')
        announceUrlChange()
        await settle()
        expect(texts()).toEqual([expect.stringContaining('The card was declined')])
    })
})
