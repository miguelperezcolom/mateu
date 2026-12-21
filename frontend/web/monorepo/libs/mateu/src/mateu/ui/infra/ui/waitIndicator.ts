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
 * content is coming, roughly this shape"; the pressed control's spinner (aria-busy) says "your press
 * is being worked on" right where the user is looking. Under a skeleton the veil stays invisible but
 * still blocks a second click; under a busy button it is not there at all (busyButton.ts): the rest
 * of the screen stays usable, and the guard against a second press is per action (pendingActions). (Until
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

/** The `backend-called-event` detail key a view sets when the pressed control shows the wait. */
export const LOCAL_FEEDBACK = 'localFeedback'

/** Marks the request as shown by the control the user pressed (the busy button). */
export const announceLocalFeedback = (event: Event): void => {
    const detail = (event as CustomEvent).detail
    if (detail && typeof detail === 'object') (detail as Record<string, unknown>)[LOCAL_FEEDBACK] = true
}

/** Whether the pressed control of this request already shows its wait. */
export const localFeedbackFor = (event: Event): boolean => {
    const detail = (event as CustomEvent).detail
    return !!(detail && typeof detail === 'object' && (detail as Record<string, unknown>)[LOCAL_FEEDBACK])
}

/**
 * How the veil of a caller looks:
 * - `hidden`: no request, or only requests whose pressed control shows the wait (the busy button):
 *   not even mounted, so the rest of the screen stays usable while the button works — the second
 *   press of THAT action is refused by the double-submit guard (pendingActions.ts), not by a veil;
 * - `silent`: a request whose wait the initiator's skeleton already shows — it blocks clicks, shows
 *   nothing;
 * - `shown`: nothing else shows the wait — a scrim and a spinner after a short delay.
 *
 * With several requests in flight the most demanding one decides (`shown` > `silent` > `hidden`):
 * a navigation started while a button is busy still gets its veil.
 */
export type VeilLook = 'hidden' | 'silent' | 'shown'

export interface VeilRequest { placeholder?: boolean, localFeedback?: boolean }

export const veilLook = (state: { loading?: boolean, placeholder?: boolean, localFeedback?: boolean,
                                  requests?: Iterable<VeilRequest> }): VeilLook => {
    if (state.requests) {
        let look: VeilLook = 'hidden'
        for (const request of state.requests) {
            if (request.localFeedback) continue
            if (!request.placeholder) return 'shown'
            look = 'silent'
        }
        return look
    }
    if (!state.loading) return 'hidden'
    if (state.localFeedback) return 'hidden'
    if (state.placeholder) return 'silent'
    return 'shown'
}
