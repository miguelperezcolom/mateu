/**
 * ONE progress indicator per request — the React renderers' half of libs/mateu `waitIndicator.ts`.
 *
 * A wait can be shown in three places: the busy bar on top (the session's delayed busy state), a
 * view's own placeholder (the skeleton of a view with nothing on screen yet, the boot loader) and the
 * pressed control (the busy button: pressedControl.ts draws the design system's spinner inside it). They used to show at once: a first load drew the boot spinner AND the bar, a navigation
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
/** The holds of pressed controls (the busy button): they also say what the wait is, so no "Loading…". */
let controlHolds = 0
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
export function holdOwnIndicator(kind: 'placeholder' | 'control' = 'placeholder'): () => void {
  let released = false
  if (kind === 'control') controlHolds++
  if (++holds === 1) emit()
  return () => {
    if (released) return
    released = true
    if (kind === 'control') controlHolds = Math.max(0, controlHolds - 1)
    holds = Math.max(0, holds - 1)
    if (holds === 0) emit()
  }
}

/**
 * Whether a pressed control shows the wait (its spinner, its busy label — announced once by the view
 * controller): the delayed "Loading…" is not said on top of it. A skeleton does not count: it says
 * nothing to a screen reader.
 */
export function controlShowsWait(): boolean {
  return controlHolds > 0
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
  controlHolds = 0
  emit()
}
