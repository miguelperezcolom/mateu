import { describe, expect, it } from 'vitest'
import {
    completeStepUpPopupCallback, confirmStepUp, groupedSecret, isSupervisorOverride, MAX_STEP_UP_ATTEMPTS,
    openStepUpPopup, STEP_UP_CALLBACK_MESSAGE, STEP_UP_POPUP_NAME, stepUpChallengeOf, stepUpVerdictOf,
    stepUpVerifyParameters, withoutStepUpNotice,
} from './stepUp'

/** Step-up on the client: read the challenge, ask, verify, hand back only what the server issued. */

const held = {
    commands: [{ type: 'StepUpRequired', targetComponentId: 'c1',
        data: { challenge: 'C', method: 'totp', input: 'code', prompt: null, actionId: 'transfer' } }],
    messages: [{ variant: 'warning', title: "Confirm it's you", text: 'This action needs…', duration: 0 }],
    fragments: [],
} as any

describe('step-up on the client', () => {
    it('reads the challenge off a held answer, and nothing off an ordinary one', () => {
        expect(stepUpChallengeOf(held)).toEqual({ challenge: 'C', method: 'totp', input: 'code', prompt: undefined, actionId: 'transfer' })
        expect(stepUpChallengeOf({ commands: [{ type: 'NavigateTo', data: {} }] } as any)).toBeUndefined()
        expect(stepUpChallengeOf({ commands: [{ type: 'StepUpRequired', data: {} }] } as any)).toBeUndefined()
        expect(stepUpChallengeOf(undefined)).toBeUndefined()
    })

    it('drops the command and the notice once the client asks itself', () => {
        const shown = withoutStepUpNotice(held)
        expect(shown.commands).toEqual([])
        expect(shown.messages).toEqual([])
    })

    it('reads the verdict of _step-up-verify', () => {
        expect(stepUpVerdictOf({ fragments: [{ data: { _stepUp: { proof: 'P' } } }] } as any)).toEqual({ proof: 'P' })
        expect(stepUpVerdictOf({ fragments: [{ data: { _stepUp: { error: 'Wrong' } } }] } as any)).toEqual({ error: 'Wrong' })
        expect(stepUpVerdictOf({ fragments: [] } as any)).toEqual({})
    })

    it('asks again with the server’s words until a proof, and stops when the user cancels', async () => {
        const asked: (string | undefined)[] = []
        const answers = ['111111', '222222']
        const proof = await confirmStepUp(stepUpChallengeOf(held)!, async (_c, error) => {
            asked.push(error)
            return answers.shift() ?? null
        }, async ({ response }) => response === '222222' ? { proof: 'P' } : { error: 'Wrong' }, 'Failed')
        expect(proof).toBe('P')
        expect(asked).toEqual([undefined, 'Wrong'])

        expect(await confirmStepUp(stepUpChallengeOf(held)!, async () => null, async () => ({ proof: 'P' }), 'Failed')).toBeNull()
    })

    it('says so when the check itself fails, and gives up after a bound', async () => {
        const errors: (string | undefined)[] = []
        const proof = await confirmStepUp(stepUpChallengeOf(held)!, async (_c, error) => { errors.push(error); return 'x' },
            async () => { throw new Error('network') }, 'Failed')
        expect(proof).toBeNull()
        expect(errors).toHaveLength(MAX_STEP_UP_ATTEMPTS)
        expect(errors[1]).toBe('Failed')
    })

    it('a supervisor override sends the approver’s user id with the secret, and nothing else', async () => {
        const override = { challenge: 'C', method: 'supervisor', input: 'credentials' }
        expect(isSupervisorOverride(override)).toBe(true)
        expect(isSupervisorOverride(stepUpChallengeOf(held))).toBe(false)
        const sent: Record<string, string>[] = []
        const proof = await confirmStepUp(override, async () => ({ user: 'ana', response: '4321' }),
            async (answer) => { sent.push(stepUpVerifyParameters(override, answer)); return { proof: 'P' } }, 'Failed')
        expect(proof).toBe('P')
        expect(sent).toEqual([{ challenge: 'C', user: 'ana', response: '4321' }])
        // a user id is never sent for an input that did not ask for one
        expect(stepUpVerifyParameters(stepUpChallengeOf(held)!, { user: 'ana', response: '1' }))
            .toEqual({ challenge: 'C', response: '1' })
    })

    it('reads the 3.4 extras — digits, enrolment, redirect url — and only of the expected kinds', () => {
        const enrolment = { uri: 'otpauth://totp/Acme:ana?secret=JBSWY3DPEHPK3PXP', secret: 'JBSWY3DPEHPK3PXP',
            qr: 'data:image/svg+xml;base64,PHN2Zy8+' }
        const of = (data: Record<string, unknown>) =>
            stepUpChallengeOf({ commands: [{ type: 'StepUpRequired', data: { challenge: 'C', ...data } }] } as any)!
        expect(of({ input: 'code', digits: 6, enrolment })).toMatchObject({ digits: 6, enrolment })
        expect(of({ input: 'redirect', url: 'https://idp.example/authorize?state=msu.x' }).url)
            .toBe('https://idp.example/authorize?state=msu.x')
        // ends up in window.open / <a href> / <img src>: never a script URL, never a fetch elsewhere
        expect(of({ input: 'redirect', url: 'javascript:alert(1)' }).url).toBeUndefined()
        expect(of({ input: 'redirect', url: 'not a url' }).url).toBeUndefined()
        expect(of({ enrolment: { ...enrolment, uri: 'javascript:alert(1)' } }).enrolment).toBeUndefined()
        expect(of({ enrolment: { ...enrolment, qr: 'https://tracker.example/qr.svg' } }).enrolment).toBeUndefined()
        expect(of({ enrolment: { ...enrolment, secret: '' } }).enrolment).toBeUndefined()
        expect(of({ digits: '6' }).digits).toBeUndefined()
        expect(of({ digits: 6.5 }).digits).toBeUndefined()
        expect(of({ digits: 99 }).digits).toBeUndefined()
    })

    it('groups the secret in fours for typing it by hand', () => {
        expect(groupedSecret('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP')
        expect(groupedSecret('JBSW Y3DP EH')).toBe('JBSW Y3DP EH')
        expect(groupedSecret('')).toBe('')
    })
})

/** A window just big enough for the popup helpers: records what they do, lets the test drive it. */
const fakeWindow = (opened: object | null) => {
    const listeners: ((e: MessageEvent) => void)[] = []
    const ticks: (() => void)[] = []
    const win = {
        location: { origin: 'https://app.example', search: '' },
        opener: null as unknown,
        closedByScript: false,
        openedWith: [] as unknown[],
        open: (...args: unknown[]) => { win.openedWith = args; return opened },
        close: () => { win.closedByScript = true },
        addEventListener: (_t: string, l: (e: MessageEvent) => void) => listeners.push(l),
        removeEventListener: (_t: string, l: (e: MessageEvent) => void) => listeners.splice(listeners.indexOf(l), 1),
        setInterval: (fn: () => void) => { ticks.push(fn); return ticks.length },
        clearInterval: () => { ticks.length = 0 },
        post: (e: Partial<MessageEvent>) => [...listeners].forEach(l => l(e as MessageEvent)),
        tick: () => [...ticks].forEach(t => t()),
        listening: () => listeners.length,
    }
    return win
}

describe('step-up at the identity provider (input redirect)', () => {
    it('opens the IdP in a named popup and accepts only our own callback’s message', async () => {
        const popup = { closed: false, close() { this.closed = true } }
        const win = fakeWindow(popup)
        const open = openStepUpPopup('https://idp.example/authorize', win as unknown as Window)!
        expect(win.openedWith).toEqual(['https://idp.example/authorize', STEP_UP_POPUP_NAME, 'popup,width=520,height=680'])
        const data = { type: STEP_UP_CALLBACK_MESSAGE, response: 'state=msu.x&code=y' }
        win.post({ origin: 'https://evil.example', source: popup as any, data }) // another origin
        win.post({ origin: 'https://app.example', source: {} as any, data }) // another window of ours
        win.post({ origin: 'https://app.example', source: popup as any, data: { type: 'other', response: 'x' } })
        win.post({ origin: 'https://app.example', source: popup as any, data: { type: STEP_UP_CALLBACK_MESSAGE, response: 1 } })
        win.post({ origin: 'https://app.example', source: popup as any, data })
        expect(await open.result).toBe('state=msu.x&code=y')
        expect(win.listening()).toBe(0)
    })

    it('answers null when the popup is closed without an answer, or is blocked', async () => {
        const popup = { closed: false, close() { this.closed = true } }
        const win = fakeWindow(popup)
        const open = openStepUpPopup('https://idp.example/authorize', win as unknown as Window)!
        win.tick()
        popup.closed = true
        win.tick()
        expect(await open.result).toBeNull()
        expect(openStepUpPopup('https://idp.example/authorize', fakeWindow(null) as unknown as Window)).toBeNull()
    })

    it('closing it (the dialog was cancelled) closes the popup and answers null', async () => {
        const popup = { closed: false, close() { this.closed = true } }
        const win = fakeWindow(popup)
        const open = openStepUpPopup('https://idp.example/authorize', win as unknown as Window)!
        open.close()
        expect(popup.closed).toBe(true)
        expect(await open.result).toBeNull()
        expect(win.listening()).toBe(0)
    })

    it('the callback page posts its query string to its opener, on our origin only, and closes', () => {
        const posted: unknown[][] = []
        const win = fakeWindow(null)
        win.opener = { postMessage: (...args: unknown[]) => posted.push(args) }
        win.location.search = '?state=msu.abc&code=xyz'
        expect(completeStepUpPopupCallback(win as unknown as Window)).toBe(true)
        expect(posted).toEqual([[{ type: STEP_UP_CALLBACK_MESSAGE, response: 'state=msu.abc&code=xyz' }, 'https://app.example']])
        expect(win.closedByScript).toBe(true)
    })

    it('leaves every other page alone: no opener, or a state that is not ours (the sign-in’s own callback)', () => {
        const plain = fakeWindow(null)
        plain.location.search = '?state=msu.abc&code=xyz'
        expect(completeStepUpPopupCallback(plain as unknown as Window)).toBe(false)
        const signIn = fakeWindow(null)
        signIn.opener = { postMessage: () => { throw new Error('must not post') } }
        signIn.location.search = '?state=oidc.abc&code=xyz'
        expect(completeStepUpPopupCallback(signIn as unknown as Window)).toBe(false)
        expect(signIn.closedByScript).toBe(false)
    })
})
