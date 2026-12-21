/**
 * Pending indicator — busy feedback ON the control the user actually pressed.
 *
 * The framework already had a loading affordance: a full-subtree veil (`mateu-api-caller`). That
 * answers "is the app busy?" but never "did my click register?", which is the question a user on
 * a slow link is actually asking. They press Save, nothing changes for a third of a second, and
 * they press it again.
 *
 * So the busy state is put where the eye already is — the pressed control — and it must work on
 * EVERY renderer without knowing any of them: the control may be a native `<button>`, a
 * `vaadin-button`, an `oj-c-button` or a table cell, living in any shadow root. Two mechanisms
 * that need no cooperation from the widget:
 *
 *   1. `data-mateu-pending` + `aria-busy` on the element — a styling and accessibility hook any
 *      renderer can target, and screen readers announce.
 *   2. A stylesheet adopted into the element's OWN root node (document or shadow root, once per
 *      root), pulsing the control. Document-level CSS cannot cross a shadow boundary, so the
 *      sheet goes wherever the element lives.
 *
 * The busy state is drawn by animating the HOST's own properties, not by a `::after` spinner.
 * That is not a stylistic choice: a `::before`/`::after` on a shadow host is not painted, and the
 * controls that matter — `vaadin-button`, `oj-c-button` — are all shadow hosts, so
 * a pseudo-element spinner renders on a plain `<button>` and silently vanishes everywhere else.
 * (Verified against a live Vaadin app: an `inset: 0; background: red` `::after` on a
 * `vaadin-button` paints nothing at all.) Opacity animates on the host, so it always shows.
 *
 * `pointer-events: none` on the busy control is the visible half of the double-submit guard whose
 * authoritative half is {@link ./pendingActions} — the guard refuses duplicates even when the
 * press arrives by keyboard, where there is no pointer to block.
 *
 * THE BUSY BUTTON (busyButton.ts, conformance/client/busy-button.json). A button-like control gets
 * a real element INSIDE it — `<span class="mateu-busy">` holding a spinner and the busy text (the
 * action's `busyLabel`, else the control's own label) — laid over its own content, which stays in
 * place but transparent. So the control keeps its exact width (no layout jump), its accessible name
 * is untouched (the overlay is aria-hidden, the content is hidden with opacity/colour, never
 * `visibility`, which would drop it from the accessibility tree), and nothing the design system or
 * React owns inside the control is mutated. A light-DOM child of a shadow host is slotted, so this
 * paints inside `vaadin-button` where a `::after` never did. The pulse is dropped for such a
 * control — one indicator — and kept for the rest (links, menu items, inputs, which cannot hold a
 * child). A renderer swaps the spinner for its design system's own with {@link setBusySpinner}.
 */

import { busyPresentation } from './busyButton.ts'
import { announce } from '../a11y/announcer.ts'

const STYLE_MARKER = 'data-mateu-pending-styles'

const CSS = `
[data-mateu-pending] {
    pointer-events: none;
    cursor: progress;
    animation: mateu-pending-pulse 1.1s ease-in-out infinite;
}
/* Respect the user's motion preference: keep the affordance, drop the movement. */
@media (prefers-reduced-motion: reduce) {
    [data-mateu-pending] { animation: none; opacity: .55; }
}
@keyframes mateu-pending-pulse {
    0%, 100% { opacity: .45; }
    50% { opacity: .85; }
}
/* The busy button: its own content stays (the width is kept) but is not seen; the overlay is. */
[data-mateu-pending][data-mateu-busy] { animation: none; opacity: 1; color: transparent !important; }
[data-mateu-busy] > :not(.mateu-busy) { opacity: 0 !important; }
.mateu-busy {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .35em;
    padding: 0 .3em;
    box-sizing: border-box;
    overflow: hidden;
    white-space: nowrap;
    pointer-events: none;
    opacity: 1 !important;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
}
.mateu-busy-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* Lumo's own loader (the combo box's, the grid's) — a ring on a faint track — in the text colour,
   so it reads on a primary, tertiary or error button alike; Aura picks up the same rules. */
.mateu-busy-spinner {
    flex: none;
    box-sizing: border-box;
    width: var(--mateu-busy-spinner-size, .9em);
    height: var(--mateu-busy-spinner-size, .9em);
    border-radius: 50%;
    border: var(--mateu-busy-spinner-width, 2px) solid currentColor;
    border-color: currentColor currentColor transparent transparent;
    border-color: currentColor currentColor color-mix(in srgb, currentColor 25%, transparent) color-mix(in srgb, currentColor 25%, transparent);
    animation: mateu-busy-spin 1s linear infinite;
}
@keyframes mateu-busy-spin { to { transform: rotate(1turn); } }
@media (prefers-reduced-motion: reduce) {
    /* still and dotted: "busy" without movement */
    .mateu-busy-spinner { animation: none; border-style: dotted; border-color: currentColor; }
}
`

/** Roots already carrying the stylesheet, so it is injected once each. */
const styledRoots = new WeakSet<Document | ShadowRoot>()

const ensureStyles = (root: Document | ShadowRoot): void => {
    if (styledRoots.has(root)) return
    styledRoots.add(root)
    // Constructable stylesheets where available (no extra DOM node, shared parse).
    const adoptable = root as unknown as { adoptedStyleSheets?: CSSStyleSheet[] }
    if (typeof CSSStyleSheet !== 'undefined' && Array.isArray(adoptable.adoptedStyleSheets)) {
        try {
            const sheet = new CSSStyleSheet()
            sheet.replaceSync(CSS)
            adoptable.adoptedStyleSheets = [...adoptable.adoptedStyleSheets, sheet]
            return
        } catch {
            // fall through to the <style> element
        }
    }
    const container = root instanceof Document ? root.head : root
    if (!container) return
    const style = document.createElement('style')
    style.setAttribute(STYLE_MARKER, '')
    style.textContent = CSS
    container.appendChild(style)
}

/** The document or shadow root the element lives in, or undefined if it is detached. */
const rootOf = (element: Element): Document | ShadowRoot | undefined => {
    const root = element.getRootNode()
    if (root instanceof ShadowRoot) return root
    if (root instanceof Document) return root
    return undefined
}

/**
 * The controls marked busy, so the global veil can tell whether the user already sees the wait
 * where they pressed. Pruned on read: a control that left the page (the screen was navigated away)
 * or was cleared no longer counts, so a mark that is never cleared cannot pin the veil's delay.
 */
const marked = new Set<Element>()

/** Whether some control on the page is showing its own busy state right now. */
export const anyPending = (): boolean => {
    for (const element of marked) {
        if (element.isConnected && element.hasAttribute('data-mateu-pending')) return true
        marked.delete(element)
    }
    return false
}

/** Controls that can hold the busy overlay: a child of theirs is painted inside them. */
const SPINNER_HOSTS = ['button', '[role="button"]', 'vaadin-button', 'vaadin-menu-bar-button'].join(', ')

const defaultSpinner = (): Element => {
    const spinner = document.createElement('span')
    spinner.className = 'mateu-busy-spinner'
    return spinner
}

let spinnerFactory: () => Element = defaultSpinner

/**
 * Replaces the spinner drawn inside a busy control with the design system's own (an element with
 * its own markup and classes). The element is put inside `.mateu-busy`, before the busy text.
 * Without an argument, back to the built-in ring.
 */
export const setBusySpinner = (factory?: () => Element): void => {
    spinnerFactory = factory ?? defaultSpinner
}

/** What the control says now — its `label` attribute (a design system's web component) or text. */
export const visibleLabelOf = (element: Element): string => {
    const attribute = element.getAttribute('label')
    if (attribute && attribute.trim()) return attribute.trim()
    let text = ''
    // text and elements only: a template's comment markers (Lit's `<!--?lit$…$-->`) are not words
    element.childNodes.forEach(node => {
        if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? ''
        else if (node instanceof Element && !node.classList.contains('mateu-busy')) text += ' ' + (node.textContent ?? '')
    })
    return text.replace(/\s+/g, ' ').trim()
}

/** What a busy control had before, to put it back exactly. */
const restore = new WeakMap<Element, { overlay: Element, position: string | null }>()

export interface PendingOptions {
    /** The action's busy label (`@Action(busyLabel)`); none keeps the control's own label. */
    busyLabel?: string | null
}

/**
 * Marks `element` busy. Idempotent — marking an already-busy element changes nothing, so the
 * repeat presses the guard rejects do not disturb the indicator.
 */
export const markPending = (element: Element | null | undefined, options: PendingOptions = {}): void => {
    if (!element || element.hasAttribute('data-mateu-pending')) return
    const root = rootOf(element)
    if (root) ensureStyles(root)
    element.setAttribute('data-mateu-pending', '')
    element.setAttribute('aria-busy', 'true')
    marked.add(element)
    if (element.matches(SPINNER_HOSTS)) showBusyButton(element, options)
}

const showBusyButton = (element: Element, options: PendingOptions): void => {
    const shown = busyPresentation({ action: { busyLabel: options.busyLabel }, label: visibleLabelOf(element), pressed: true })
    const style = element instanceof HTMLElement ? element.style : undefined
    const computed = typeof getComputedStyle === 'function' ? getComputedStyle(element) : undefined
    const overlay = document.createElement('span')
    overlay.className = 'mateu-busy'
    overlay.setAttribute('aria-hidden', 'true')
    overlay.setAttribute('data-mateu-busy-overlay', '')
    // the colour the label had, read BEFORE the control's own text turns transparent
    if (computed?.color) overlay.style.color = computed.color
    overlay.appendChild(spinnerFactory())
    if (shown.text) {
        const label = document.createElement('span')
        label.className = 'mateu-busy-label'
        label.textContent = shown.text
        overlay.appendChild(label)
    }
    // the overlay is laid over the control: it needs a positioned box to fill
    const position = style ? style.position : null
    if (style && (!computed || computed.position === 'static' || computed.position === '')) style.position = 'relative'
    element.setAttribute('data-mateu-busy', '')
    element.appendChild(overlay)
    restore.set(element, { overlay, position })
    // the control's OWN label that does not fit beside the spinner (a tight button) is not cut to
    // "Publi…": the spinner shows alone — the width is kept, and the name is still the control's.
    // A busy label the app chose is kept, cut with an ellipsis.
    if (!options.busyLabel?.trim()) {
        const label = overlay.querySelector('.mateu-busy-label')
        if (label && label.scrollWidth > label.clientWidth + 1) label.remove()
    }
}

/**
 * Clears the busy state. Safe on an element that was never marked, and on one that already left
 * the page (the screen was navigated away while it ran).
 */
export const clearPending = (element: Element | null | undefined): void => {
    if (!element) return
    element.removeAttribute('data-mateu-pending')
    element.removeAttribute('aria-busy')
    marked.delete(element)
    const saved = restore.get(element)
    if (!saved) return
    restore.delete(element)
    saved.overlay.remove()
    element.removeAttribute('data-mateu-busy')
    if (element instanceof HTMLElement) element.style.position = saved.position ?? ''
}

/**
 * The control the user actually interacted with, for an event that may have crossed shadow
 * boundaries on its way up. `composedPath()[0]` is the real origin; `target` is retargeted to the
 * host once the event leaves a shadow root, which would decorate the whole component instead of
 * the button inside it.
 */
export const originOf = (event: Event): Element | undefined => {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : []
    const origin = path[0] ?? event.target
    return origin instanceof Element ? origin : undefined
}

/**
 * Controls worth decorating. Deliberately a closed list of button-like things across the
 * design systems in play: dimming a container (a whole form, a table, a `mateu-component`)
 * would be worse than showing nothing, and an action can be dispatched from anywhere — a
 * trigger, a shortcut, a row click. When nothing matches, the action still runs and is still
 * guarded against double submission; it just gets no local affordance.
 */
const INTERACTIVE = [
    'button',
    'a[href]',
    '[role="button"]',
    '[role="menuitem"]',
    'input[type="button"]',
    'input[type="submit"]',
    'vaadin-button',
    'vaadin-menu-bar-button',
    'oj-c-button',
    'oj-button',
].join(', ')

/**
 * The nearest button-like element at or above `element`, or undefined when the origin is not an
 * interactive control. Shadow boundaries are not crossed: the pressed control and the icon inside
 * it live in the same root, which is exactly the hop this needs to make.
 */
export const decorable = (element: Element | null | undefined): Element | undefined => {
    if (!element || typeof element.closest !== 'function') return undefined
    return element.closest(INTERACTIVE) ?? undefined
}

/**
 * The control a click handler was attached to — the one the user pressed. A component that
 * re-dispatches a click as its OWN `action-requested` (a header or listing toolbar) is the event's
 * origin, not the button, so it hands this on as `_originElement`: without it the press was never
 * shown busy, and the veil came at 600 ms instead (the screen's main actions had no local feedback).
 */
export const pressedControl = (event: Event | undefined): Element | undefined => {
    const target = event?.currentTarget
    return target instanceof Element ? target : undefined
}

/**
 * Says the action's busy label to screen readers, once, as its run starts (busyButton.ts): politely,
 * so it never interrupts. Called once per run — the double-submit guard refuses a repeat before it
 * gets here — and never at the end: the result's own message speaks for that.
 */
export const announceBusy = (action: { busyLabel?: string | null, background?: boolean | null } | null | undefined,
                             control: Element | null | undefined): void => {
    const shown = busyPresentation({ action, label: null, pressed: !!control })
    if (shown.announce) announce(shown.announce, { politeness: 'polite' })
}
