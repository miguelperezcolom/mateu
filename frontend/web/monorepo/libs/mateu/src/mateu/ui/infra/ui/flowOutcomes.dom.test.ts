// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { openConfirmDialog } from './confirmDialog'
import { unconfirmedStepUpAnswer, unconfirmedStepUpOf } from '@infra/http/stepUp.ts'

/** The two signals a flow that waits needs from the ordinary action path (flowHost.ts). */
const texts = { header: 'Delete?', message: 'Sure?', confirmationText: 'Yes', denialText: 'No' } as any

describe('a confirmation a flow waits for', () => {
    it('tells a cancel once, whichever way the dialog closed', () => {
        for (const close of [
            () => (document.querySelector('.mateu-confirm-deny') as HTMLElement | null)?.click(),
            () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
        ]) {
            const confirmed = vi.fn(), cancelled = vi.fn()
            openConfirmDialog(texts, confirmed, undefined, cancelled)
            close()
            close()
            expect(cancelled).toHaveBeenCalledTimes(1)
            expect(confirmed).not.toHaveBeenCalled()
        }
    })

    it('tells a cancel when what owns it goes away, and nothing when confirmed', () => {
        const owner = new AbortController()
        const cancelled = vi.fn()
        openConfirmDialog(texts, () => {}, owner.signal, cancelled)
        owner.abort()
        expect(cancelled).toHaveBeenCalledTimes(1)

        const confirmed = vi.fn(), notCancelled = vi.fn()
        openConfirmDialog(texts, confirmed, undefined, notCancelled)
        const buttons = Array.from(document.querySelectorAll('button'))
        buttons[buttons.length - 1].click()
        expect(confirmed).toHaveBeenCalledTimes(1)
        expect(notCancelled).not.toHaveBeenCalled()
    })
})

describe('a step-up nobody confirmed', () => {
    it('marks the held answer with why, which never travels anywhere', () => {
        const held = { commands: [{ type: 'StepUpRequired', data: {} }], messages: [{ variant: 'warning', text: 'Confirm' }] } as any
        const answer = unconfirmedStepUpAnswer(held, 'cancelled')
        expect(unconfirmedStepUpOf(answer)).toBe('cancelled')
        expect(unconfirmedStepUpOf(unconfirmedStepUpAnswer(held, 'failed'))).toBe('failed')
        expect(unconfirmedStepUpOf(held)).toBeUndefined()
        expect(JSON.parse(JSON.stringify(answer))).toEqual({ commands: [], messages: [] })
    })
})
