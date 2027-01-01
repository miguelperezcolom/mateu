// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { setNotifier, type ToastMessage } from '@application/Notifier.ts'
import { showServerMessage } from '@infra/notify/messageToast.ts'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'

/** A server message naming fields (`Message.invalid`): each says it in its place. */
const toasts: ToastMessage[] = []
const field = (fieldId: string, label: string) => ({ type: 'ClientSide', id: fieldId, metadata: { type: 'FormField', fieldId, label, dataType: 'string' }, children: [] })

type Form = MateuComponent & Record<string, any>
const mount = async (validations: unknown[] = []) => {
    const el = document.createElement('mateu-component') as Form
    el.id = 'c1'
    el.component = { id: 'c1', type: ComponentType.ServerSide, serverSideType: 'x.Form', children: [field('email', 'Email'), field('name', 'Name')], actions: [{ id: 'save' }], validations } as any
    el.state = { email: 'a@b.c', name: 'Ana' }
    document.body.appendChild(el)
    await el.updateComplete
    return el
}
const errorsOf = (el: Form) => Object.fromEntries(Object.entries((el.data?.errors ?? {}) as Record<string, string[]>).filter(([, m]) => m.length))
const says = (fieldErrors: Record<string, string>, more = {}) => ({ variant: 'error', position: '', title: '', text: Object.values(fieldErrors).join('\n'), duration: 0, fieldErrors, ...more }) as never
const edit = (el: Form, fieldId: string, value: string) => (el.valueChangedListener as EventListener)(new CustomEvent('value-changed', { detail: { fieldId, value } }))

beforeEach(() => { toasts.length = 0; setNotifier({ show: (m) => toasts.push(m) }) })
afterEach(() => { document.body.innerHTML = ''; setNotifier({ show: () => {} }) })

describe('the fields the server says are wrong', () => {
    it('say it in their place, and the toast lists them with their labels', async () => {
        const el = await mount()
        showServerMessage(says({ email: 'Already used' }), el)
        expect(errorsOf(el)).toEqual({ email: ['Already used'] })
        expect(toasts).toHaveLength(1)
        expect(toasts[0].text).toContain('Email: Already used')
        expect(toasts[0].text.match(/Already used/g)).toHaveLength(1)
    })

    it('what the message says besides is said too', async () => {
        const el = await mount()
        showServerMessage(says({ email: 'Already used' }, { title: 'Not saved', text: 'Somebody was quicker' }), el)
        expect(toasts[0].text).toMatch(/^Not saved\nSomebody was quicker\n/)
    })

    it('a message reaches the form from an element inside it', async () => {
        const el = await mount()
        const inside = document.createElement('div')
        el.renderRoot.appendChild(inside)
        showServerMessage(says({ email: 'Already used' }), inside)
        expect(errorsOf(el)).toEqual({ email: ['Already used'] })
    })

    it('each lasts until its field is edited, also in a form with no rules', async () => {
        for (const validations of [[], [{ fieldId: 'name', condition: 'state.name', message: 'Required' }]]) {
            const el = await mount(validations)
            showServerMessage(says({ email: 'Already used', name: 'Too common' }), el)
            edit(el, 'name', 'Anabel')
            el.checkValidations()
            expect(errorsOf(el)).toEqual({ email: ['Already used'] })
            edit(el, 'email', 'z@b.c')
            expect(errorsOf(el)).toEqual({})
            el.remove()
        }
    })

    it('they do not keep the form from being sent, and sending it again forgets them', async () => {
        const el = await mount()
        const sent: Event[] = []
        const listen = (e: Event) => sent.push(e)
        document.addEventListener('server-side-action-requested', listen)
        showServerMessage(says({ email: 'Already used' }), el)
        el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'save' } }))
        document.removeEventListener('server-side-action-requested', listen)
        expect(sent).toHaveLength(1)
        expect(errorsOf(el)).toEqual({})
    })

    it('with no form to say it in, it is a toast like any other', () => {
        const alone = document.createElement('div')
        showServerMessage(says({ email: 'Already used' }), alone)
        expect(toasts[0].text).toBe('Already used')
    })
})
