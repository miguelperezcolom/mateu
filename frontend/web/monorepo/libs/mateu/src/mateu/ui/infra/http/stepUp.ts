/**
 * Step-up authentication on the client (design: the server holds a `@StepUp` action until the
 * request carries a proof it issued — see doc advanced/step-up.md). This module is the renderer's
 * side, pure: read the challenge off an answer, ask the user, send what they typed to the reserved
 * `_step-up-verify` action and hand back the proof the request is repeated with.
 *
 * The client decides nothing: a proof is only what the SERVER answered, and the server checks it
 * again (single use, bound to the caller, the view, the action and the payload).
 */
import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement'

/** The header the repeated request carries its proof in. */
export const STEP_UP_HEADER = 'X-Mateu-Step-Up'
/** The reserved action that checks what the user typed. */
export const STEP_UP_VERIFY_ACTION = '_step-up-verify'
/** How many answers the user may give for one challenge before we stop asking. */
export const MAX_STEP_UP_ATTEMPTS = 6

export interface StepUpChallenge {
    challenge: string
    method: string
    /**
     * `code` | `password` | `text` | `credentials` (a supervisor override: another user's id +
     * secret) | `redirect` (confirm at the identity provider, in a popup: {@link openStepUpPopup}).
     */
    input: string
    prompt?: string | null
    actionId?: string
    /**
     * The answer is a numeric code of exactly this length (a TOTP code): the field gets the numeric
     * keypad, `one-time-code` and this maxlength — for input `code`, and for the SECRET field of
     * `credentials` (an approver's TOTP code instead of a PIN). Absent = not a fixed-length code.
     */
    digits?: number
    /** The caller has no authenticator yet: set one up (draw the QR code) and type its first code. */
    enrolment?: StepUpEnrolment
    /** Input `redirect`: the identity provider's authorization URL, opened in a popup. */
    url?: string
}

/**
 * Setting an authenticator app up, shown once to the signed-in user: the `otpauth://` URI (a link
 * to it opens the app on a phone), the same secret in Base32 (typed by hand) and the QR code of the
 * URI as an image `data:` URL. Lives only in the open dialog — never stored, never logged.
 */
export interface StepUpEnrolment { uri: string, secret: string, qr: string }

/**
 * What was typed for a supervisor override ({@link isSupervisorOverride}): the approver's user id
 * and their secret (PIN / password). A plain string is the one field of the other inputs.
 */
export interface StepUpAnswer { response: string, user?: string }

/** What the user typed (the one field, or the approver's id + secret), or null when they cancelled. */
export type StepUpAsker = (challenge: StepUpChallenge, error?: string) => Promise<string | StepUpAnswer | null>

/** Whether the challenge asks for ANOTHER user's id and secret (a supervisor override). */
export const isSupervisorOverride = (challenge: StepUpChallenge | undefined | null): boolean =>
    challenge?.input === 'credentials'

/**
 * The parameters `_step-up-verify` is sent: the challenge, what was typed and — an override — the
 * approver's user id. Never kept anywhere: built for the one request.
 */
export const stepUpVerifyParameters = (challenge: StepUpChallenge, answer: StepUpAnswer): Record<string, string> =>
    answer.user != null && isSupervisorOverride(challenge)
        ? { challenge: challenge.challenge, user: answer.user, response: answer.response }
        : { challenge: challenge.challenge, response: answer.response }

/** The answer of `_step-up-verify`: a proof, or the text of why not. */
export interface StepUpVerdict { proof?: string, error?: string }

/** The challenge an answer carries (a `StepUpRequired` command), if any. */
export const stepUpChallengeOf = (increment: UIIncrement | undefined | null): StepUpChallenge | undefined => {
    const command = increment?.commands?.find(c => c?.type === 'StepUpRequired')
    const data = command?.data as Partial<StepUpChallenge> | undefined
    if (!data || typeof data.challenge !== 'string' || !data.challenge) return undefined
    return {
        challenge: data.challenge,
        method: typeof data.method === 'string' ? data.method : '',
        input: typeof data.input === 'string' ? data.input : 'code',
        prompt: typeof data.prompt === 'string' ? data.prompt : undefined,
        actionId: typeof data.actionId === 'string' ? data.actionId : undefined,
        ...stepUpExtrasOf(data),
    }
}

/** The 3.4 extras of a challenge (digits, enrolment, redirect url). */
export type StepUpExtras = Pick<StepUpChallenge, 'digits' | 'enrolment' | 'url'>

/**
 * The 3.4 extras, each kept only when well-formed and of the expected kind (see below); exported
 * for a renderer whose challenge comes from another parser (the React renderers read it with the
 * React Native core's) so it draws only what this one would.
 */
export const stepUpExtrasOf = (data: { digits?: unknown, enrolment?: unknown, url?: unknown } | null | undefined): StepUpExtras => ({
    digits: digitsOf(data?.digits),
    enrolment: enrolmentOf(data?.enrolment),
    url: popupUrlOf(data?.url),
})

/** A code length worth a numeric field (a TOTP code is 6–8 digits); anything else is ignored. */
const digitsOf = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isInteger(value) && value >= 4 && value <= 10 ? value : undefined

/**
 * The enrolment, only when complete and of the expected kinds: it ends up in an `<a href>` and an
 * `<img src>`, so the link must be an `otpauth:` URI (never `javascript:`) and the picture an
 * image `data:` URL (what the server draws — never a fetch to elsewhere).
 */
const enrolmentOf = (value: unknown): StepUpEnrolment | undefined => {
    const e = value as Partial<StepUpEnrolment> | null | undefined
    if (!e || typeof e !== 'object') return undefined
    if (typeof e.uri !== 'string' || !e.uri.toLowerCase().startsWith('otpauth://')) return undefined
    if (typeof e.secret !== 'string' || !e.secret) return undefined
    if (typeof e.qr !== 'string' || !e.qr.toLowerCase().startsWith('data:image/')) return undefined
    return { uri: e.uri, secret: e.secret, qr: e.qr }
}

/** The IdP URL to open, only http(s): window.open of a `javascript:` URL would run it here. */
const popupUrlOf = (value: unknown): string | undefined => {
    if (typeof value !== 'string' || !value) return undefined
    try {
        const protocol = new URL(value).protocol
        return protocol === 'https:' || protocol === 'http:' ? value : undefined
    } catch {
        return undefined
    }
}

/** The Base32 secret in groups of 4 ("JBSW Y3DP EHPK 3PXP"): far easier to copy by hand. */
export const groupedSecret = (secret: string): string =>
    (secret.replace(/\s+/g, '').match(/.{1,4}/g) ?? []).join(' ')

// ---------------------------------------------------------------------------------------------
// Input `redirect`: confirm at the identity provider, in a popup.
//
// The dialog opens the IdP's URL in a popup (a user gesture: the Continue button). The IdP sends
// the popup back to a page of this app with `?state=msu.…&code=…`; the renderer booting THERE
// sees it is a step-up callback (completeStepUpPopupCallback, before rendering anything), posts
// the query string to its opener and closes. The opener sends that string as the `response` of
// `_step-up-verify`, exactly like a typed code — the server redeems the code and checks the state.
// ---------------------------------------------------------------------------------------------

/** The `type` of the message the callback page posts to its opener. */
export const STEP_UP_CALLBACK_MESSAGE = 'mateu-step-up-callback'
/** Every state the server's OIDC verifier issues starts with it (OidcStepUpProvider.STATE_PREFIX). */
export const STEP_UP_STATE_PREFIX = 'msu.'
/** The popup's window name (one at a time: a second open reuses it). */
export const STEP_UP_POPUP_NAME = 'mateu-step-up'
const POPUP_FEATURES = 'popup,width=520,height=680'
/** How often we look whether the user closed the popup without finishing. */
const POPUP_CLOSED_POLL_MS = 500

/** An open step-up popup: what its callback answers (null = closed without one) and how to close it. */
export interface StepUpPopup {
    result: Promise<string | null>
    close(): void
}

/**
 * Opens the IdP's URL in a popup, or null when the browser blocked it (then say so and keep the
 * dialog). The result resolves with the callback's query string, or with null when the popup is
 * closed without one (the user may retry or cancel) or {@link StepUpPopup.close} is called.
 *
 * Only a message from THIS origin, from THIS popup, of our type and carrying a string is accepted:
 * any other window may post to us, and its words must not stand for the IdP's answer.
 */
export const openStepUpPopup = (url: string, win: Window = window): StepUpPopup | null => {
    const popup = win.open(url, STEP_UP_POPUP_NAME, POPUP_FEATURES)
    if (!popup) return null
    let settle: (value: string | null) => void = () => undefined
    const result = new Promise<string | null>(resolve => { settle = resolve })
    let finished = false
    let timer: number | undefined
    const done = (value: string | null) => {
        if (finished) return
        finished = true
        win.removeEventListener('message', onMessage)
        win.clearInterval(timer)
        settle(value)
    }
    const onMessage = (event: MessageEvent) => {
        if (event.origin !== win.location.origin || event.source !== popup) return
        const data = event.data as { type?: unknown, response?: unknown } | null
        if (!data || data.type !== STEP_UP_CALLBACK_MESSAGE || typeof data.response !== 'string') return
        done(data.response)
    }
    win.addEventListener('message', onMessage)
    timer = win.setInterval(() => { if (popup.closed) done(null) }, POPUP_CLOSED_POLL_MS)
    return {
        result,
        close: () => {
            done(null)
            try { if (!popup.closed) popup.close() } catch { /* already gone */ }
        },
    }
}

/**
 * The callback side, run by the renderer's bootstrap BEFORE it renders the app: when this window
 * is a step-up popup coming back from the IdP (it has an opener and `state` starts with `msu.`),
 * post the query string to the opener — to our own origin only — close, and answer true: the app
 * must not boot here. Anything else (a normal page, the built-in sign-in's own callback) → false.
 */
export const completeStepUpPopupCallback = (win: Window = window): boolean => {
    const opener = win.opener as Window | null
    if (!opener) return false
    const state = new URLSearchParams(win.location.search).get('state')
    if (!state || !state.startsWith(STEP_UP_STATE_PREFIX)) return false
    try {
        opener.postMessage({ type: STEP_UP_CALLBACK_MESSAGE, response: win.location.search.slice(1) }, win.location.origin)
    } catch {
        // the opener is gone: nothing to answer — the dialog there was closed already
    }
    win.close()
    return true
}

/**
 * The answer as the user sees it once the client handles the step-up itself: without the command
 * and without the notice the server adds for renderers that cannot ask (the action did not run, so
 * the answer carries nothing else).
 */
export const withoutStepUpNotice = (increment: UIIncrement): UIIncrement => ({
    ...increment,
    commands: (increment.commands ?? []).filter(c => c?.type !== 'StepUpRequired'),
    messages: [],
})

/** The proof or the error `_step-up-verify` answered. */
export const stepUpVerdictOf = (increment: UIIncrement | undefined | null): StepUpVerdict => {
    for (const fragment of increment?.fragments ?? []) {
        const value = (fragment?.data as Record<string, unknown> | undefined)?._stepUp as StepUpVerdict | undefined
        if (value && typeof value === 'object') {
            if (typeof value.proof === 'string' && value.proof) return { proof: value.proof }
            if (typeof value.error === 'string' && value.error) return { error: value.error }
        }
    }
    return {}
}

/**
 * Asks until the server gives a proof (returned) or the user cancels (null). A wrong answer is
 * asked again with the server's own words; the server limits the attempts, this only stops a loop.
 */
export const confirmStepUp = async (
    challenge: StepUpChallenge,
    ask: StepUpAsker,
    verify: (answer: StepUpAnswer) => Promise<StepUpVerdict>,
    failedText: string,
): Promise<string | null> => {
    let error: string | undefined
    for (let attempt = 0; attempt < MAX_STEP_UP_ATTEMPTS; attempt++) {
        const typed = await ask(challenge, error)
        if (typed == null) return null
        const answer: StepUpAnswer = typeof typed === 'string' ? { response: typed } : typed
        let verdict: StepUpVerdict
        try {
            verdict = await verify(answer)
        } catch {
            verdict = { error: failedText }
        }
        if (verdict.proof) return verdict.proof
        error = verdict.error || failedText
    }
    return null
}

let asker: StepUpAsker | undefined

/** How this page asks (the dialog registers itself; a renderer may install its own). */
export const setStepUpAsker = (next: StepUpAsker | undefined): void => { asker = next }
export const stepUpAsker = (): StepUpAsker | undefined => asker
