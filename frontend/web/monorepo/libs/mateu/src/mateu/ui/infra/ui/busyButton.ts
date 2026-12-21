/**
 * The busy button — what a control the user pressed shows while its action runs.
 *
 * Pinned for every renderer by conformance/client/busy-button.json (Redwood poc/busy.mjs, React
 * Native core/busyButton.ts, IntelliJ BusyButton.kt run the same file):
 *
 * - a pressed control of a non-background action is BUSY: a spinner inside it, its width kept;
 * - beside the spinner it says the action's `busyLabel` ("Saving…"), else its own label; an
 *   icon-only control shows the spinner alone (a label would make it grow);
 * - the busy label is announced ONCE, politely, when the run starts — also for a run with no pressed
 *   control (a keyboard shortcut), whose user hears it even though nothing on screen changes; the
 *   end is never announced: the result's own message (a toast, the next screen) speaks for it;
 * - a run whose control shows the wait raises no page-wide veil: the rest of the screen stays
 *   usable (the double-submit guard is per action, pendingActions.ts). Only a run nothing else
 *   shows gets the veil.
 */

export interface BusyAsked {
    /** The action as it is on the wire; null for a framework action no component declares. */
    action?: { busyLabel?: string | null, background?: boolean | null } | null
    /** What the control says now; null/blank for an icon-only control. */
    label?: string | null
    /** Whether the run started from a pressed, button-like control. */
    pressed: boolean
}

export interface BusyShown {
    busy: boolean
    text: string | null
    announce: string | null
    veil: 'hidden' | 'shown'
}

const trimmed = (text: string | null | undefined): string | null => {
    const t = (text ?? '').trim()
    return t ? t : null
}

export const busyPresentation = (asked: BusyAsked): BusyShown => {
    if (asked.action?.background) return { busy: false, text: null, announce: null, veil: 'hidden' }
    const busyLabel = trimmed(asked.action?.busyLabel)
    if (!asked.pressed) return { busy: false, text: null, announce: busyLabel, veil: 'shown' }
    const label = trimmed(asked.label)
    return { busy: true, text: label ? (busyLabel ?? label) : null, announce: busyLabel, veil: 'hidden' }
}
