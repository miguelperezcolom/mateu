import { describe, expect, it } from 'vitest'
import { announcePlaceholder, placeholderShownFor, veilLook } from './waitIndicator'

/** One progress indicator per request: the veil is the last resort. */
describe('waitIndicator', () => {
    it('the veil shows only when nothing more specific shows the wait', () => {
        expect(veilLook({ loading: false })).toBe('hidden')
        expect(veilLook({ loading: true })).toBe('shown')
        // the route's skeleton answers this load
        expect(veilLook({ loading: true, placeholder: true })).toBe('silent')
        // the pressed control pulses (it used to get a veil and a spinner on top after 3 s)
        expect(veilLook({ loading: true, localFeedback: true })).toBe('silent')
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
