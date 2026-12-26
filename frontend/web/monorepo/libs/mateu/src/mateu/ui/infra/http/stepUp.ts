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
    /** `code` | `password` | `text`. */
    input: string
    prompt?: string | null
    actionId?: string
}

/** What the user typed, or null when they cancelled. */
export type StepUpAsker = (challenge: StepUpChallenge, error?: string) => Promise<string | null>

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
    }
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

/** Why a held action did not run: the user said no, or no attempt was accepted. */
export type UnconfirmedStepUp = 'cancelled' | 'failed'

const UNCONFIRMED = Symbol('mateu.stepUpUnconfirmed')

/**
 * {@link withoutStepUpNotice} of an action that did not run, saying why. A "no" is no failure:
 * nothing follows it. An action whose every attempt was refused failed: its OnError follows.
 * Marked by this client (not enumerable), never read off the wire.
 */
export const unconfirmedStepUpAnswer = (increment: UIIncrement, why: UnconfirmedStepUp): UIIncrement =>
    Object.defineProperty(withoutStepUpNotice(increment), UNCONFIRMED, { value: why })

/** Why the step-up of this answer gave no proof, or undefined when the action ran. */
export const unconfirmedStepUpOf = (increment: unknown): UnconfirmedStepUp | undefined =>
    (increment as Record<symbol, UnconfirmedStepUp> | undefined | null)?.[UNCONFIRMED]

/** A call that waits for its answer (a REST action through the server) that was never confirmed. */
export class UnconfirmedStepUpError extends Error {
    readonly why: UnconfirmedStepUp
    constructor(why: UnconfirmedStepUp) {
        super('step-up not confirmed')
        this.name = 'UnconfirmedStepUpError'
        this.why = why
    }
}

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
    verify: (response: string) => Promise<StepUpVerdict>,
    failedText: string,
): Promise<string | null> => {
    let error: string | undefined
    for (let attempt = 0; attempt < MAX_STEP_UP_ATTEMPTS; attempt++) {
        const response = await ask(challenge, error)
        if (response == null) return null
        let verdict: StepUpVerdict
        try {
            verdict = await verify(response)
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
