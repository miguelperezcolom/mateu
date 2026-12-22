// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-step-up-dialog'
import type { MateuStepUpDialog } from './mateu-step-up-dialog'

/**
 * The step-up dialog's supervisor override: two labelled fields (the approver's user id and their
 * PIN), kept away from the signed-in clerk's password manager, answered as {user, response}.
 */

afterEach(() => { document.body.innerHTML = '' })

const open = async (input: string) => {
    const dialog = document.createElement('mateu-step-up-dialog') as MateuStepUpDialog
    document.body.appendChild(dialog)
    const answer = dialog.ask({ challenge: 'C', method: 'supervisor', input })
    await dialog.updateComplete
    return { dialog, answer, root: dialog.shadowRoot! }
}

const type = (input: HTMLInputElement, value: string) => {
    input.value = value
    input.dispatchEvent(new Event('input'))
}

describe('mateu-step-up-dialog — supervisor override', () => {
    it('asks for another user’s id and PIN with labels and password-manager-safe autocomplete', async () => {
        const { dialog, answer, root } = await open('credentials')
        const user = root.querySelector('#su-user') as HTMLInputElement
        const secret = root.querySelector('#su-secret') as HTMLInputElement
        expect(root.querySelector('label[for="su-user"]')?.textContent).toBeTruthy()
        expect(root.querySelector('label[for="su-secret"]')?.textContent).toBeTruthy()
        expect(user.getAttribute('autocomplete')).toBe('off')
        expect(secret.getAttribute('type')).toBe('password')
        expect(secret.getAttribute('autocomplete')).toBe('one-time-code')
        expect(secret.hasAttribute('data-1p-ignore')).toBe(true)
        const confirm = root.querySelector('.confirm') as HTMLButtonElement
        type(secret, '4321')
        await dialog.updateComplete
        expect(confirm.disabled).toBe(true) // the user id is missing
        type(user, ' ana ')
        await dialog.updateComplete
        expect(confirm.disabled).toBe(false)
        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
        expect(await answer).toEqual({ user: 'ana', response: '4321' })
        // nothing typed lingers in the component once handed over
        expect((dialog as unknown as { value: string }).value).toBe('')
    })

    it('keeps the single field for the other inputs', async () => {
        const { root, dialog, answer } = await open('code')
        expect(root.querySelector('#su-user')).toBeNull()
        const field = root.querySelector('input') as HTMLInputElement
        expect(field.getAttribute('autocomplete')).toBe('one-time-code')
        type(field, '123456')
        await dialog.updateComplete
        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
        expect(await answer).toBe('123456')
    })
})
