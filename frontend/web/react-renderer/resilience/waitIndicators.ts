/**
 * ONE progress indicator per request — the React renderers' half of libs/mateu `waitIndicator.ts`.
 *
 * A wait can be shown in three places: the busy bar on top (the session's delayed busy state), a
 * view's own placeholder (the skeleton of a view with nothing on screen yet, the boot loader) and the
 * pressed control (marked busy by pressedControl.ts; Primer's buttons also draw their `loading`
 * spinner). They used to show at once: a first load drew the boot spinner AND the bar, a navigation
 * the skeleton AND the bar (in the SAP renderer, two BusyIndicators), an action the button's spinner
 * AND the bar.
 *
 * The rule: the most specific indicator wins and the bar is the LAST resort — it shows only while
 * nothing on screen shows the wait itself. Whoever draws its own indicator holds it here while it is
 * drawn.
 *
 * Pure (no React, no DOM): unit-tested with node --test.
 */

type Listener = (held: boolean) => void

let holds = 0
const listeners = new Set<Listener>()

const emit = () => {
  const held = holds > 0
  for (const l of [...listeners]) {
    try { l(held) } catch { /* a listener's failure is not the indicator's */ }
  }
}

/**
 * Declares that an indicator of its own (a skeleton, the boot loader, a pressed control) shows the
 * current wait. Returns the release; releasing twice is harmless.
 */
export function holdOwnIndicator(): () => void {
  let released = false
  if (++holds === 1) emit()
  return () => {
    if (released) return
    released = true
    holds = Math.max(0, holds - 1)
    if (holds === 0) emit()
  }
}

/** Whether something on screen shows the wait by itself — then the busy bar stays away. */
export function ownIndicatorShown(): boolean {
  return holds > 0
}

/** Hears every change of {@link ownIndicatorShown}. */
export function subscribeOwnIndicators(listener: Listener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Whether the busy bar shows: the session is (visibly) busy and nothing more specific says so. */
export function busyBarShown(sessionBusy: boolean, ownIndicator: boolean): boolean {
  return sessionBusy && !ownIndicator
}

/** Tests only. */
export function resetOwnIndicators(): void {
  holds = 0
  emit()
}
