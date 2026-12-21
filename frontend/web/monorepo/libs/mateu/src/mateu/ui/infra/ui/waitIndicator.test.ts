import { describe, expect, it } from 'vitest'
import { announceLocalFeedback, announcePlaceholder, localFeedbackFor, placeholderShownFor, veilLook } from './waitIndicator'

/** One progress indicator per request: the veil is the last resort. */
describe('waitIndicator', () => {
    it('the veil shows only when nothing more specific shows the wait', () => {
        expect(veilLook({ loading: false })).toBe('hidden')
        expect(veilLook({ loading: true })).toBe('shown')
        // the route's skeleton answers this load
        expect(veilLook({ loading: true, placeholder: true })).toBe('silent')
        // the pressed control shows its spinner (the busy button): no veil at all, the screen stays usable
        expect(veilLook({ loading: true, localFeedback: true })).toBe('hidden')
    })

    it('with several requests in flight the most demanding one decides', () => {
        expect(veilLook({ requests: [] })).toBe('hidden')
        expect(veilLook({ requests: [{ localFeedback: true }] })).toBe('hidden')
        expect(veilLook({ requests: [{ localFeedback: true }, { placeholder: true }] })).toBe('silent')
        // a navigation started while a button is busy still gets its veil
        expect(veilLook({ requests: [{ localFeedback: true }, {}] })).toBe('shown')
        expect(veilLook({ requests: [{ placeholder: true }, {}] })).toBe('shown')
    })

    it('the initiator marks the busy button on the event the caller hears', () => {
        const e = new CustomEvent('backend-called-event', { detail: {} })
        expect(localFeedbackFor(e)).toBe(false)
        announceLocalFeedback(e)
        expect(localFeedbackFor(e)).toBe(true)
        const bare = new CustomEvent('backend-called-event')
        announceLocalFeedback(bare)
        expect(localFeedbackFor(bare)).toBe(false)
    })

    it('the initiator marks its own placeholder on the event the caller hears', () => {
        const e = new CustomEvent('backend-called-event', { detail: {} })
        expect(placeholderShownFor(e)).toBe(false)
        announcePlaceholder(e)
        expect(placeholderShownFor(e)).toBe(true)
        // an event without a detail (older callers, tests) is left alone
        const bare = new CustomEvent('backend-called-event')
        announcePlaceholder(bare)
        expect(placeholderShownFor(bare)).toBe(false)
    })
})
