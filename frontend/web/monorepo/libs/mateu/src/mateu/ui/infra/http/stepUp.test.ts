import { describe, expect, it } from 'vitest'
import {
    confirmStepUp, MAX_STEP_UP_ATTEMPTS, stepUpChallengeOf, stepUpVerdictOf, withoutStepUpNotice,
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
        }, async (response) => response === '222222' ? { proof: 'P' } : { error: 'Wrong' }, 'Failed')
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
})
