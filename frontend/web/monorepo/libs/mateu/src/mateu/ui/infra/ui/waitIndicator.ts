/**
 * ONE progress indicator per request.
 *
 * A request has up to three places that can show the wait: the pressed control (pendingIndicator,
 * a pulse — the control's own state, like aria-busy, not a progress indicator), the route's
 * skeleton (mateu-ux, when the route has no content yet) and the veil with its spinner
 * (mateu-api-caller, the enclosing caller the request's events bubble to). The skeleton and the
 * veil used to answer the SAME load: on a first load, or a navigation to a screen with nothing on it
 * yet, the user saw the skeleton at 400 ms and, 200 ms later, a scrim with a spinner on top of it —
 * two progress indicators for one request.
 *
 * The rule: the most specific indicator wins, and the veil is the LAST resort. A skeleton says "this
 * content is coming, roughly this shape"; the pressed control pulsing (aria-busy) says "your press is
 * being worked on" right where the user is looking. When either shows the wait, the veil stays
 * invisible — it still blocks a second click, that half of it is not about what is shown. (Until
 * 3.0.19 the veil came anyway after 3 s over a pulsing control: a scrim and a spinner on top of the
 * control's own busy state, which is the doubling this module removes.) The skeleton's initiator
 * says so on the `backend-called-event` itself: its own listener runs at target, before the event
 * bubbles to the caller.
 */

/** The `backend-called-event` detail key a view sets when it paints its own placeholder. */
export const PLACEHOLDER_SHOWN = 'placeholderShown'

/** Marks the request as answered by the initiator's own placeholder (a skeleton). */
export const announcePlaceholder = (event: Event): void => {
    const detail = (event as CustomEvent).detail
    if (detail && typeof detail === 'object') (detail as Record<string, unknown>)[PLACEHOLDER_SHOWN] = true
}

/** Whether the initiator of this request already shows a placeholder for it. */
export const placeholderShownFor = (event: Event): boolean => {
    const detail = (event as CustomEvent).detail
    return !!(detail && typeof detail === 'object' && (detail as Record<string, unknown>)[PLACEHOLDER_SHOWN])
}

/**
 * How the veil of a caller looks:
 * - `hidden`: no request — not even mounted;
 * - `silent`: a request whose wait another indicator already shows (the initiator's skeleton, the
 *   pressed control) — it blocks clicks, shows nothing;
 * - `shown`: nothing else shows the wait — a scrim and a spinner after a short delay.
 */
export type VeilLook = 'hidden' | 'silent' | 'shown'

export const veilLook = (state: { loading?: boolean, placeholder?: boolean, localFeedback?: boolean }): VeilLook => {
    if (!state.loading) return 'hidden'
    if (state.placeholder || state.localFeedback) return 'silent'
    return 'shown'
}
