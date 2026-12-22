// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import './mateu-step-up-dialog'
import type { MateuStepUpDialog } from './mateu-step-up-dialog'
import { STEP_UP_CALLBACK_MESSAGE, type StepUpChallenge } from '@infra/http/stepUp.ts'

/**
 * The step-up dialog's supervisor override: two labelled fields (the approver's user id and their
 * PIN), kept away from the signed-in clerk's password manager, answered as {user, response}.
 */

afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
})

const open = async (input: string, extra: Partial<StepUpChallenge> = {}) => {
    const dialog = document.createElement('mateu-step-up-dialog') as MateuStepUpDialog
    document.body.appendChild(dialog)
    const answer = dialog.ask({ challenge: 'C', method: 'supervisor', input, ...extra })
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

describe('mateu-step-up-dialog — 3.4 verifiers', () => {
    const enrolment = { uri: 'otpauth://totp/Acme:ana?secret=JBSWY3DPEHPK3PXP', secret: 'JBSWY3DPEHPK3PXP',
        qr: 'data:image/svg+xml;base64,PHN2Zy8+' }

    it('a TOTP code field: numeric keypad, one-time-code, no more characters than the code has', async () => {
        const { root } = await open('code', { method: 'totp', digits: 6 })
        const field = root.querySelector('input') as HTMLInputElement
        expect(field.getAttribute('type')).toBe('text')
        expect(field.getAttribute('inputmode')).toBe('numeric')
        expect(field.getAttribute('pattern')).toBe('[0-9]*')
        expect(field.getAttribute('autocomplete')).toBe('one-time-code')
        expect(field.getAttribute('maxlength')).toBe('6')
        expect(field.getAttribute('aria-labelledby')).toBe('su-prompt')
    })

    it('setting the authenticator up: the QR code with its alt, the otpauth link and the key in groups', async () => {
        const { root, dialog, answer } = await open('code', { method: 'totp', digits: 6, enrolment })
        const img = root.querySelector('img.qr') as HTMLImageElement
        expect(img.getAttribute('src')).toBe(enrolment.qr)
        expect(img.getAttribute('alt')).toBe('QR code to set up your authenticator app')
        expect((root.querySelector('a.open-app') as HTMLAnchorElement).getAttribute('href')).toBe(enrolment.uri)
        const secret = root.querySelector('.secret') as HTMLElement
        expect(secret.textContent).toBe('JBSW Y3DP EHPK 3PXP')
        expect(secret.getAttribute('aria-label')).toBe('JBSWY3DPEHPK3PXP')
        expect(root.querySelector('#su-title')?.textContent).toBe('Set up your authenticator app')
        // the first code is typed in the same numeric field
        const field = root.querySelector('input') as HTMLInputElement
        expect(field.getAttribute('maxlength')).toBe('6')
        type(field, '123456')
        await dialog.updateComplete
        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
        expect(await answer).toBe('123456')
        // nothing of the enrolment is kept once the dialog closes
        await dialog.updateComplete
        expect(root.querySelector('img')).toBeNull()
        expect(dialog.challenge).toBeUndefined()
    })

    it('an override confirmed with the approver’s TOTP code: a visible numeric secret field', async () => {
        const { root } = await open('credentials', { digits: 6 })
        const secret = root.querySelector('#su-secret') as HTMLInputElement
        expect(secret.getAttribute('type')).toBe('text')
        expect(secret.getAttribute('inputmode')).toBe('numeric')
        expect(secret.getAttribute('pattern')).toBe('[0-9]*')
        expect(secret.getAttribute('maxlength')).toBe('6')
        expect(secret.getAttribute('autocomplete')).toBe('one-time-code')
        expect(secret.hasAttribute('data-1p-ignore')).toBe(true)
    })

    /** A real window to stand for the popup (a MessageEvent's source must be one). */
    const popupWindow = () => {
        const frame = document.createElement('iframe')
        document.body.appendChild(frame)
        return frame.contentWindow!
    }

    it('redirect: Continue opens the IdP in a popup and answers what our callback posts', async () => {
        const popup = popupWindow()
        const openSpy = vi.spyOn(window, 'open').mockReturnValue(popup)
        const { root, dialog, answer } = await open('redirect', { method: 'oidc', url: 'https://idp.example/authorize' })
        expect(root.querySelector('input')).toBeNull()
        expect(root.querySelector('#su-prompt')?.textContent).toContain('identity provider')
        const confirm = root.querySelector('.confirm') as HTMLButtonElement
        expect(confirm.textContent).toBe('Continue')
        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
        expect(openSpy).toHaveBeenCalledWith('https://idp.example/authorize', 'mateu-step-up', 'popup,width=520,height=680')
        await dialog.updateComplete
        expect(confirm.disabled).toBe(true) // waiting for the IdP
        const data = { type: STEP_UP_CALLBACK_MESSAGE, response: 'state=msu.x&code=y' }
        // another origin, or another window of ours: ignored
        window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example', source: popup, data }))
        window.dispatchEvent(new MessageEvent('message', { origin: window.location.origin, source: window, data }))
        let settled = false
        void answer.then(() => { settled = true })
        await Promise.resolve()
        expect(settled).toBe(false)
        window.dispatchEvent(new MessageEvent('message', { origin: window.location.origin, source: popup, data }))
        expect(await answer).toBe('state=msu.x&code=y')
    })

    it('redirect: a blocked popup is said in the dialog, which stays open', async () => {
        vi.spyOn(window, 'open').mockReturnValue(null)
        const { root, dialog } = await open('redirect', { method: 'oidc', url: 'https://idp.example/authorize' })
        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
        await dialog.updateComplete
        expect(root.querySelector('#su-error')?.textContent).toContain('blocked')
        expect(dialog.challenge).toBeDefined()
        expect((root.querySelector('.confirm') as HTMLButtonElement).disabled).toBe(false) // retry
    })

    it('redirect: cancelling closes the popup', async () => {
        const popup = popupWindow()
        const close = vi.spyOn(popup, 'close').mockImplementation(() => undefined)
        vi.spyOn(window, 'open').mockReturnValue(popup)
        const { root, answer } = await open('redirect', { method: 'oidc', url: 'https://idp.example/authorize' })
        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
        ;(root.querySelector('.cancel') as HTMLButtonElement).click()
        expect(await answer).toBeNull()
        expect(close).toHaveBeenCalled()
    })
})

