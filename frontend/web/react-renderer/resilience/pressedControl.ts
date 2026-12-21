import type { NotedAction, ServerActivity } from '../../../app/react-native/src/core/serverActivity.ts'
import { busyPresentation, type BusyAction } from '../../../app/react-native/src/core/busyButton.ts' // relative: node's test runner reads it too
import { holdOwnIndicator } from './waitIndicators.ts'

/** How long after a press a request still counts as the press's (an action goes out on the next tick). */
const PRESS_WINDOW_MS = 400

export const BUTTONISH = 'button, [role="button"], [role="menuitem"], a[href]'

/**
 * Draws the busy state INSIDE a pressed control (a spinner of the design system, the busy words)
 * and returns how to take it away. `text` null: the spinner alone (an icon-only control).
 */
export type BusyDraw = (el: HTMLElement, text: string | null) => () => void

/** The words a control shows now (null for an icon-only one) — what busyPresentation calls its label. */
export function labelOf(el: Element): string | null {
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  return text || null
}

/**
 * The pressed control shows it was heard — the busy button (React Native core/busyButton.ts, held to
 * conformance/client/busy-button.json). A request that starts right after a press on a button marks
 * THAT button `data-mateu-pending` + `aria-busy` until its run ends, and `draw` puts the design
 * system's spinner inside it with the action's busy label ("Saving…") — else its own label — keeping
 * its width and its accessible name. Meanwhile the busy bar stays away (waitIndicators.ts): the rest
 * of the screen stays usable. Followed at the document level (Redwood's trackPressedControls), so
 * every button — toolbar, row, overlay, island — is covered without threading the event through each.
 *
 * Which action went out — its busy label, whether it is a background one — the view controller says
 * on the session's activity (`noteAction`, right before it sends the request); a request no action
 * was noted for (a route button) shows the control's own label. The busy label is announced by the
 * controller, once; nothing is announced when the run ends. The second press is stopped by the view
 * controller's in-flight guard, not here. A design system whose buttons are custom elements (a
 * ui5-button's role lives in its shadow root) passes their tags in `buttons`.
 */
export function trackPressedControls(activity: ServerActivity, buttons: string = BUTTONISH, draw?: BusyDraw): () => void {
  let pressed: { el: HTMLElement; at: number } | null = null
  const marked = new Map<HTMLElement, (() => void) | null>()
  // a marked control shows the wait itself: the busy bar stays away meanwhile (waitIndicators.ts)
  let release: (() => void) | null = null

  const onPress = (e: Event) => {
    const target = e.target instanceof Element ? e.target.closest(buttons) : null
    if (target instanceof HTMLElement && !target.hasAttribute('disabled')) pressed = { el: target, at: Date.now() }
  }
  /** The control pressed for the request going out now, if any (consumed). */
  const takePressed = (): HTMLElement | null => {
    const p = pressed
    pressed = null
    return p && Date.now() - p.at <= PRESS_WINDOW_MS && p.el.isConnected && !marked.has(p.el) ? p.el : null
  }
  const mark = (el: HTMLElement, action: BusyAction | null) => {
    const shown = busyPresentation({ action, label: labelOf(el), pressed: true })
    if (!shown.busy) return // a background action: nothing shows
    el.setAttribute('data-mateu-pending', '')
    el.setAttribute('aria-busy', 'true')
    let undraw: (() => void) | null = null
    try { undraw = draw ? draw(el, shown.text) : null } catch { /* the spinner's failure is not the run's */ }
    marked.set(el, undraw)
    release ??= holdOwnIndicator('control')
  }
  const clear = () => {
    marked.forEach((undraw, el) => {
      el.removeAttribute('data-mateu-pending')
      el.removeAttribute('aria-busy')
      try { undraw?.() } catch { /* the control may be gone (navigated away): nothing to undo */ }
    })
    marked.clear()
    release?.()
    release = null
  }
  // the controller names the action right before its request: the pressed control shows its busy label
  const offActions = activity.subscribeActions((action: NotedAction) => {
    const el = takePressed()
    if (el) mark(el, action)
  })
  // a request no action was noted for (a route button, a framework call): the control's own label
  const off = activity.subscribe((busy: boolean) => {
    if (!busy) return clear()
    const el = takePressed()
    if (el) mark(el, null)
  })
  document.addEventListener('click', onPress, true)
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') onPress(e) }
  document.addEventListener('keydown', onKey, true)
  return () => {
    offActions()
    off()
    clear()
    document.removeEventListener('click', onPress, true)
    document.removeEventListener('keydown', onKey, true)
  }
}

/**
 * The common way to draw the busy state: an aria-hidden overlay INSIDE the control holding the design
 * system's spinner (`spinner` mounts it into the host it is given and may return its unmount) and the
 * busy words, while the control's own content turns transparent — not hidden, so the accessible name
 * stays and the width does not move (no layout jump, ever: libs/mateu's pendingIndicator does the
 * same). Busy words longer than the control are cut with an ellipsis; the control's OWN label that does
 * not fit beside the spinner gives way to the spinner alone (a tight button would read "Publi…"). The
 * overlay never touches React's nodes: it is one element appended after them and removed again.
 */
export function busyOverlay(spinner: (host: HTMLElement, control: HTMLElement) => (() => void) | void): BusyDraw {
  return (el, text) => {
    const doc = el.ownerDocument
    const own = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
    const ink = doc.defaultView?.getComputedStyle(el).color
    const overlay = doc.createElement('span')
    overlay.className = 'mateu-busy-overlay'
    overlay.setAttribute('aria-hidden', 'true')
    if (ink) overlay.style.color = ink
    const host = doc.createElement('span')
    host.className = 'mateu-busy-spinner'
    overlay.appendChild(host)
    const words = text ? doc.createElement('span') : null
    if (words) {
      words.className = 'mateu-busy-text'
      words.textContent = text
      overlay.appendChild(words)
    }
    el.appendChild(overlay)
    el.setAttribute('data-mateu-busy', 'overlay')
    // the control's own label that does not fit beside the spinner: the spinner alone — checked now and
    // once more when the spinner has been drawn (a React root renders on its own schedule)
    let done = false
    const fit = () => {
      if (!words || done || !words.isConnected || text !== own) return
      if (words.scrollWidth > words.clientWidth + 1) words.remove()
    }
    fit()
    let unmount: (() => void) | void = undefined
    try { unmount = spinner(host, el) } catch { /* the words still show */ }
    doc.defaultView?.requestAnimationFrame?.(() => doc.defaultView?.requestAnimationFrame?.(fit))
    return () => {
      done = true
      el.removeAttribute('data-mateu-busy')
      try { unmount?.() } finally { overlay.remove() }
    }
  }
}
