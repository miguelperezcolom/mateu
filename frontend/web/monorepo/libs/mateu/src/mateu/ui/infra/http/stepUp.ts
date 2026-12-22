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
    /** `code` | `password` | `text` | `credentials` (a supervisor override: another user's id + secret). */
    input: string
    prompt?: string | null
    actionId?: string
}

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
