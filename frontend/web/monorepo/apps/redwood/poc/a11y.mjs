import { chromeText } from './i18n.mjs'
import { busyPresentation, busyActionOf, busyControlLabel, showBusyControl, restoreBusyControl } from './busy.mjs'
// Accessibility of the VB renderer — the part the oj-* components do NOT bring.
//
// Measured before writing anything (axe-core over the served app): the oj-sp-* composition
// comes out practically clean, just as happened with Vaadin, because those components bring their
// own accessibility. The real gaps are those of a SPA, which axe cannot evaluate:
// changing route does not change the page, so a screen reader has NOTHING to
// announce and focus stays where it was — usually on the menu link just
// clicked, forcing a tab through the whole shell to reach the requested content.
//
// It lives in poc/ (single source) so make-amd.mjs packages it into the bridge and the app
// uses it from the chains, like the rest of the core.

// ── live region ──────────────────────────────────────────────────────────────────────────

const REGION_STYLE = [
  'position:absolute', 'width:1px', 'height:1px', 'margin:-1px', 'padding:0',
  'overflow:hidden',
  // clip, NOT display:none or visibility:hidden: those two take the node out of the
  // accessibility tree, which is exactly the opposite of what is needed here.
  'clip:rect(0 0 0 0)', 'clip-path:inset(50%)', 'white-space:nowrap', 'border:0',
].join(';')

const regions = {}
/** The repeat each region is waiting to put back (see announce). */
const pendingRepeats = new Map()

function regionFor(politeness) {
  if (typeof document === 'undefined' || !document.body) return null
  const existing = regions[politeness]
  if (existing && existing.isConnected) return existing
  const region = document.createElement('div')
  region.setAttribute('aria-live', politeness)
  region.setAttribute('aria-atomic', 'true')
  region.setAttribute('role', politeness === 'assertive' ? 'alert' : 'status')
  region.setAttribute('data-mateu-live-region', politeness)
  region.style.cssText = REGION_STYLE
  document.body.appendChild(region)
  regions[politeness] = region
  return region
}

/**
 * Creates the regions in advance.
 *
 * It is not optional: a region created and filled in the same tick is often NOT announced,
 * because assistive technology watches mutations of regions it already knew.
 */
export function installAnnouncer() {
  if (typeof document === 'undefined') return
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', installAnnouncer, { once: true })
    return
  }
  regionFor('polite')
  regionFor('assertive')
}

/**
 * Says `message` to assistive technology. Paints nothing.
 *
 * `assertive` interrupts and is for what the user cannot miss (a save that
 * failed); `polite` waits for a pause and is for routine things (where they just landed). Using
 * assertive for everything makes the app unusable, so it is opt-in.
 */
export function announce(message, options = {}) {
  const text = (message == null ? '' : String(message)).trim()
  if (!text) return
  const region = regionFor(options.politeness || 'polite')
  if (!region) return
  // A repeat still waiting to be put back is outdated by whatever is said now: left running, it
  // wrote the OLD message over the new one 60 ms later (the newer message was never heard).
  clearTimeout(pendingRepeats.get(region))
  pendingRepeats.delete(region)
  if (region.textContent === text) {
    // Repeating the same message is a real case (two failed saves in a row) and a
    // region whose text does not change announces nothing: it is cleared and set again.
    region.textContent = ''
    pendingRepeats.set(region, setTimeout(() => {
      pendingRepeats.delete(region)
      region.textContent = text
    }, 60))
    return
  }
  region.textContent = text
}

// ── focus after navigating ────────────────────────────────────────────────────────────────────

/**
 * Moves focus to the freshly loaded content.
 *
 * It looks for the first heading of the content area; if there is none, the container itself, which
 * is given `tabindex="-1"` so it can receive focus programmatically without adding a
 * tab stop of its own.
 */
export function focusContent() {
  if (typeof document === 'undefined') return false
  const root = document.querySelector('#vbRouterContent') || document.querySelector('.oj-web-applayout-content-nopad')
  if (!root) return false

  // Candidates in order of preference. The heading has to carry TEXT: the shell paints
  // an empty <h1> until the title arrives, and an empty heading is not focusable (nor would it be
  // useful to announce it) — the attempt failed silently and focus stayed where it was.
  const headings = [...root.querySelectorAll('h1, h2, [role="heading"]')]
    .filter((h) => (h.textContent || '').trim().length > 0)
  const candidates = [...headings, root]

  for (const target of candidates) {
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
    try { target.focus({ preventScroll: true }) } catch (e) { target.focus() }
    // Check that it TOOK: focus() on an element without a box does nothing and does not warn.
    if (document.activeElement === target || (document.activeElement && target.contains(document.activeElement))) {
      return true
    }
  }
  return false
}

let hasNavigated = false

// Who else may take the focus of a navigation: a collection coming back gives it to the row that
// was opened (collectionReturn.mjs collectionReturnTakesFocus, wired by make-amd), not the heading.
let navigationFocusOverride = null

/** Sets (or clears, null) what may keep announceNavigation from moving the focus to the heading. */
export function setNavigationFocusOverride(fn) { navigationFocusOverride = typeof fn === 'function' ? fn : null }

/**
 * Announces arrival on a screen and leaves focus on it.
 *
 * Two deliberate limits, and both matter:
 *
 *  - Only on REAL navigations. A re-render must not touch focus: it would yank it from the
 *    user out of the field they are editing.
 *  - NEVER on the first load. There the document already starts at the top, and moving focus to the
 *    content leaves the skip link BEHIND the starting point: the user's first Tab
 *    no longer reaches it and the menu is reachable only by Shift+Tab. The
 *    title is announced anyway, which is what adds value on that first screen.
 */
export function announceNavigation(title) {
  announce(title)
  const active = typeof document === 'undefined' ? null : document.activeElement
  if (hasNavigated && !focusIsInChat(active) && !overlayIsOpen(typeof document === 'undefined' ? null : document)
      && !(navigationFocusOverride && navigationFocusOverride())) focusContentSoon()
  hasNavigated = true
}

/**
 * Whether the focus is in the AI chat panel. A screen the assistant opened (its answer navigates)
 * must not take the focus from the chat: the person is still talking to it, and moving the focus to
 * the new screen's heading left them clicking back into the message box after every answer. The
 * title is still announced.
 */
export function focusIsInChat(activeElement) {
  return !!(activeElement && typeof activeElement.closest === 'function' && activeElement.closest('#mateuChatPanel'))
}

/**
 * Whether an overlay (a drawer, a dialog) is open — the context drawer, whose picker re-loads the
 * screen behind it. Moving the focus to the new content's heading took it OUT of the still-open
 * drawer: Escape no longer closed it, and a keyboard user was left behind a modal scrim. The title
 * is still announced.
 */
export function overlayIsOpen(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return false
  return Array.from(doc.querySelectorAll('oj-drawer-popup, oj-dialog')).some((el) => el.opened === true)
}

/**
 * Tries to move focus to the content over a few frames.
 *
 * VB updates bindings asynchronously: at the moment the navigation chain
 * finishes, the new content is NOT YET in the DOM. Focusing then lands on the old
 * content and is lost as soon as it is replaced — which is exactly what was happening. It retries
 * until it takes, or gives up: better not to move focus than to leave it somewhere odd.
 */
export function focusContentSoon(framesLeft = 12) {
  if (typeof requestAnimationFrame === 'undefined') { focusContent(); return }
  requestAnimationFrame(() => {
    if (focusContent()) return
    if (framesLeft > 0) focusContentSoon(framesLeft - 1)
  })
}

/** Test seam: forgets that a navigation already happened. */
export function resetNavigationState() { hasNavigated = false }

// ── skip to content ───────────────────────────────────────────────────────────────────

/**
 * Mounts the "skip to content" link as the FIRST element of the body (WCAG 2.4.1).
 *
 * Every screen starts with the same menu. Without a way to skip it, whoever navigates by
 * keyboard pays for that whole menu on every screen before reaching what they came to do.
 *
 * Hidden by transform and not by display:none, because an element with display:none cannot
 * receive focus — and then the link would be unreachable, which is exactly the opposite.
 */
export function mountSkipLink(label = chromeText('skipToContent')) {
  if (typeof document === 'undefined') return
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', () => mountSkipLink(label), { once: true })
    return
  }
  if (document.querySelector('.mateu-skip-link')) return
  const link = document.createElement('button')
  link.className = 'mateu-skip-link'
  link.textContent = label
  link.addEventListener('click', focusContent)
  document.body.insertBefore(link, document.body.firstChild)
}

// ── busy state on the pressed control ──────────────────────────────────────────────

/**
 * Marks the control the user pressed as busy while its action is in flight.
 *
 * The global bar answers "is the app busy?", but the question someone on a slow
 * connection asks is "did it notice my click?". Without this they press Save, nothing
 * changes, and they press again.
 *
 * It animates the element's own OPACITY and does not draw a spinner in ::after: on a shadow
 * host the pseudo-element is not painted (verified in the web renderers with an
 * `inset:0;background:red` on a live vaadin-button), and there is no guarantee that the
 * JET components are not shadow hosts.
 */
export function markPending(element) {
  if (!element || !element.setAttribute) return
  if (element.hasAttribute('data-mateu-pending')) return
  element.setAttribute('data-mateu-pending', '')
  element.setAttribute('aria-busy', 'true')
}

export function clearPending(element) {
  if (!element || !element.removeAttribute) return
  element.removeAttribute('data-mateu-pending')
  element.removeAttribute('aria-busy')
}

/**
 * The control actually pressed, from the event, or null if there is none.
 *
 * Only a CLOSED list of button-like things is decorated: dimming a container (a
 * table, a whole form) would be worse than showing nothing, and an action can be fired
 * from anywhere — a trigger, a shortcut, a row click.
 */
const INTERACTIVE = 'oj-button, oj-menu-button, oj-c-button, button, [role="button"], a[href]'

export function pressedControl(event) {
  const target = event && (event.target || event.currentTarget)
  if (!target || !target.closest) return null
  return target.closest(INTERACTIVE)
}

/**
 * Tracks the pressed control at DOCUMENT level and marks it while there is work in flight.
 *
 * Threading the event through each chain does not work: the app's buttons go through different
 * chains (toolbar, listing, wizard, island…) and any new one would forget to do it. On the
 * other hand the click always goes through the document, and the transport always reports when it
 * starts and ends — so pairing the two signals covers every path, including those
 * that do not exist yet.
 *
 * The grace window avoids marking a control for work it did not trigger (an OnLoad
 * trigger, an autosave): it only counts if the request goes out right after the click.
 */
const PRESS_GRACE_MS = 400
let lastPress = { control: null, at: 0 }
/** The controls marked busy, one entry per request in flight ({actionId, control}): a request's
 *  end clears ITS control — the rest of the page stays usable while a button is busy, so another
 *  press may start another request before the first one answers. */
let markedControls = []

export function trackPressedControls() {
  if (typeof document === 'undefined') return
  document.addEventListener('click', (e) => {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : []
    const origin = path[0] || e.target
    const control = origin && origin.closest ? origin.closest(INTERACTIVE) : null
    lastPress = { control, at: Date.now() }
  }, true)
  // VB repaints a toolbar when ANOTHER action answers (oj-bind-for-each builds new oj-buttons): the
  // busy control of a run still in flight is replaced by a fresh, idle one. Each repaint is
  // watched while something is busy, and the busy state moves to the replacement.
  if (!busyObserver && typeof MutationObserver === 'function' && document.body) {
    busyObserver = new MutationObserver(() => { if (markedControls.length) reattachBusyControls() })
    busyObserver.observe(document.body, { childList: true, subtree: true })
  }
}
let busyObserver = null

/** The control's identity across a repaint: its action id (data-action-id), else its id. */
function busyIdentityOf(control) {
  const actionId = control.getAttribute('data-action-id')
  if (actionId) return { attr: 'data-action-id', value: actionId }
  const id = control.getAttribute('id')
  return id ? { attr: 'id', value: id } : null
}

/** Whether a JET button is upgraded (its label painted) — the busy face goes on the painted one. */
const busyReady = (control) => !control.matches('oj-button, oj-menu-button') || !!control.querySelector('.oj-button-label')

/**
 * Moves the busy state of every run in flight whose control left the page (a repaint) to the control
 * now on the page with the same identity. Called by the observer; safe to call any time.
 */
export function reattachBusyControls(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return
  for (const entry of markedControls) {
    const old = entry.control
    if (!old || old.isConnected || !entry.identity) continue
    const { attr, value } = entry.identity
    const found = Array.from(doc.querySelectorAll('[' + attr + ']')).find((e) => e.getAttribute(attr) === value
      && !markedControls.some((m) => m.control === e))
    if (!found || !busyReady(found)) continue
    // every run that control stood for moves with it (an action and the load it set off)
    const sharing = markedControls.filter((m) => m.control === old)
    for (const m of sharing) m.control = found
    restoreBusyControl(old)
    clearPending(old)
    markPending(found)
    const busy = sharing.find((m) => m.busy)
    if (busy) showBusyControl(found, busy.text)
  }
}

const JET_BUTTONS = 'oj-button, oj-menu-button, oj-c-button, oj-c-menu-button'

/** A request that loads a route ('__load__', the route's own '' sync): a navigation, never a busy button. */
const isRouteRequest = (actionId) => !actionId || actionId === '__load__'

/**
 * Call from the transport's onStart hook with its payload ({actionId}) and the registry
 * (mateuRegistry), where the action's `busyLabel` is read. The control pressed right before
 * (the grace window) is marked busy: data-mateu-pending + aria-busy, and — for an action — the
 * busy button (busy.mjs): spinner, busy words, width kept. The busy label is announced ONCE,
 * politely (the end is not: the result's own message speaks for it). Answers busyPresentation's
 * verdict: `veil: 'hidden'` = the pressed control shows the wait, the page-wide busy bar must not.
 */
export function markPressedControlBusy(request) {
  const { actionId, registry, flow } = request || {}
  const recent = !!lastPress.control && Date.now() - lastPress.at <= PRESS_GRACE_MS
  // a JET button's own inner <button> is what the click lands on: the busy state is the component's
  // (its display="icons", its width, its label attribute)
  const control = recent ? (lastPress.control.closest(JET_BUTTONS) || lastPress.control) : null
  if (isRouteRequest(actionId)) {
    // a navigation (a menu link, a successRoute): the control only pulses, as always
    if (control) {
      markPending(control)
      markedControls.push({ actionId, control, identity: busyIdentityOf(control), busy: false, text: null })
    }
    return busyPresentation({ action: null, label: null, pressed: false })
  }
  const action = busyActionOf(registry, actionId)
  // a step of a flow that waits: the control that started the flow already shows the whole wait
  if (!flow && markedControls.some((m) => m.flow && m.control && (!control || m.control === control))) {
    return { busy: false, text: null, announce: null, veil: 'hidden' }
  }
  const shown = busyPresentation({ action, label: control ? busyControlLabel(control) : null, pressed: !!control })
  if (shown.announce) announce(shown.announce)
  if (control && !(action && action.background)) {
    markPending(control)
    if (shown.busy) showBusyControl(control, shown.text)
    markedControls.push({ actionId, control, identity: busyIdentityOf(control), busy: shown.busy, text: shown.text, flow: !!flow })
  }
  return shown
}

/**
 * Call from the onSettle hook with its payload ({actionId}): the control that request marked goes
 * back to what it was (also when it is no longer on screen). Without a payload, every marked control.
 */
export function clearPressedControlBusy(request) {
  const actionId = request && Object.prototype.hasOwnProperty.call(request, 'actionId') ? request.actionId : undefined
  let done
  if (actionId === undefined) {
    done = markedControls
    markedControls = []
  } else {
    const i = markedControls.findIndex((m) => m.actionId === actionId)
    if (i < 0) return
    done = markedControls.splice(i, 1)
  }
  for (const { control } of done) {
    // the same control may still be busy for another request (an action and the load it set off)
    if (markedControls.some((m) => m.control === control)) continue
    restoreBusyControl(control)
    clearPending(control)
  }
}

// ── retry at chain level ───────────────────────────────────────────────────────────

/**
 * What has to be redone after a failure.
 *
 * A DESCRIPTOR is stored, not a closure. A closure captures the VB `context` of the execution
 * that failed, and that context is no longer valid when the user presses Retry a second later:
 * the call does nothing and fails silently (it happened to me). With a descriptor, whoever retries
 * uses THEIR context, which is alive.
 *
 * Resending only the request would not work either: a response nobody processes changes nothing on
 * screen — the same lesson as in the web renderers. That is why what is redone is the WHOLE action
 * or navigation.
 */
let lastRetry = null

/** `{ kind: 'navigate', route }` or `{ kind: 'action', actionId, parameters }`. */
export function setLastRetry(descriptor) {
  lastRetry = descriptor && descriptor.kind ? descriptor : null
}

export function hasLastRetry() { return !!lastRetry }

/** Returns the descriptor and forgets it: a retry is offered once. */
export function takeLastRetry() {
  const descriptor = lastRetry
  lastRetry = null
  return descriptor
}

// ── required fields ───────────────────────────────────────────────────────────────────

const OVERLAY_CONTAINERS = 'oj-dialog, oj-drawer-popup, oj-sp-general-drawer-template, oj-sp-create-edit-drawer-template'

/** The elements of a field: the page's, or — `inOverlay` — the open drawer's / dialog's. */
function fieldElementsOf(fieldId, inOverlay) {
  if (typeof document === 'undefined') return []
  // comparing the attribute, without building a selector with the id: nothing to escape
  return [...document.querySelectorAll('[data-field-id]')]
    .filter((el) => el.getAttribute('data-field-id') === String(fieldId))
    .filter((el) => !!el.closest(OVERLAY_CONTAINERS) === !!inOverlay)
}

/**
 * Marks the empty required fields as a Redwood form does and moves focus to the first one.
 *
 * The message is the component's own: `validate()` runs its required validator (the
 * `required` that already paints «Obligatorio» under the field) and shows its text — «Introduzca un
 * valor.», in JET's language —, just as when leaving an empty field. If a component does not
 * consider itself invalid (its value has not reached the widget yet), the message goes through `messagesCustom`.
 * Returns how many fields it marked.
 */
export async function showFieldErrors(fieldIds, fallbackMessage, opts = {}) {
  // opts.messages: fieldId → the message of the wire validation (a bound, a pattern) or of the
  // server's refusal that failed it; opts.inOverlay: the fields are the open drawer's / dialog's
  const messages = opts.messages || {}
  let first = null
  let marked = 0
  for (const fieldId of fieldIds || []) {
    const own = messages[fieldId]
    for (const el of fieldElementsOf(fieldId, opts.inOverlay)) {
      let invalid = false
      // a field refused for something its own validator does not know (a pattern, the server's
      // @Email) carries THAT message; an empty required one lets JET say «Enter a value.»
      if (!own && typeof el.validate === 'function') {
        try { invalid = (await el.validate()) === 'invalid' } catch (ignored) { invalid = false }
      }
      if (!invalid) {
        const text = own || fallbackMessage || 'Enter a value.'
        if ('messagesCustom' in el || typeof el.validate === 'function') {
          try {
            // Redwood draws the DETAIL under the field (a summary alone is just the icon)
            el.messagesCustom = [{ severity: 'error', summary: text, detail: text }]
          } catch (ignored) { /* not a JET component */ }
        } else {
          // a field that is not a JET component (the chips of a @Searchable): its CSS paints
          // the message (.mateu-field-error + data-error) until it is touched again
          el.setAttribute('data-error', text)
          el.classList.add('mateu-field-error')
        }
      }
      marked++
      if (!first) first = el
    }
  }
  if (first) {
    try { first.scrollIntoView({ block: 'center' }) } catch (ignored) { /* jsdom */ }
    const input = first.querySelector && first.querySelector('input, textarea, [tabindex="0"]')
    try { (input || first).focus() } catch (ignored) { /* no box */ }
  }
  return marked
}

/**
 * The server's `Focus` command: the field (`data-field-id`) or the element with that id takes the focus and
 * comes into view, once the answer that may be drawing it is on screen. A drawer's / dialog's own first.
 */
export function focusTargetSoon(id, framesLeft = 30) {
  if (typeof requestAnimationFrame === 'undefined' || typeof document === 'undefined') return
  requestAnimationFrame(() => {
    const el = fieldElementsOf(id, true)[0] || fieldElementsOf(id, false)[0] || document.getElementById(String(id))
    if (!el) {
      if (framesLeft > 0) focusTargetSoon(id, framesLeft - 1)
      return
    }
    try { el.scrollIntoView({ block: 'nearest' }) } catch (ignored) { /* jsdom */ }
    const control = el.querySelector && el.querySelector('input, textarea, select, button, [tabindex="0"]')
    try { (control || el).focus({ preventScroll: true }) } catch (ignored) { /* no box */ }
  })
}

/**
 * showFieldErrors once what the answer re-drew is on screen: VB binds asynchronously, so marks set
 * right away land on the old elements and are lost when they are replaced. Waits a few frames,
 * then marks; tries again while no field is found yet.
 */
export async function showFieldErrorsSoon(fieldIds, fallbackMessage, opts = {}) {
  const frame = () => new Promise((resolve) => (typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(() => resolve()) : setTimeout(resolve, 16)))
  for (let attempt = 0; attempt < 12; attempt++) {
    for (let i = 0; i < 4; i++) await frame()
    const marked = await showFieldErrors(fieldIds, fallbackMessage, opts)
    if (marked) return marked
  }
  return 0
}

/** Removes the error marks of fields that are not JET components (see showFieldErrors). */
export function clearFieldErrorMarks(fieldId) {
  if (typeof document === 'undefined') return
  for (const el of document.querySelectorAll('.mateu-field-error')) {
    if (fieldId == null || el.getAttribute('data-field-id') === String(fieldId)) {
      el.classList.remove('mateu-field-error')
      el.removeAttribute('data-error')
    }
  }
}

/** When a marked field is edited, its own message goes away (the validator's is managed by JET). */
export function clearFieldError(element) {
  if (element && Array.isArray(element.messagesCustom) && element.messagesCustom.length) {
    element.messagesCustom = []
  }
}

let guidedProcessGuarded = false

/**
 * The guided process (oj-sp-guided-process) advances ON ITS OWN when Continue or a rail step is pressed,
 * before knowing whether Mateu lets it leave the step: its spBeforeNext/spBeforeStepNavigate events
 * can be cancelled, but only at that moment, and VB chains run afterwards. Here they are always
 * cancelled, in capture (they do not bubble: capture sees them anyway), and the step shown is decided by
 * the server (current-step ← the wire's step after each action): if the step does not validate, the
 * process does not move. The chains still receive the event and launch the action.
 */
export function guardGuidedProcess() {
  if (guidedProcessGuarded || typeof document === 'undefined') return
  guidedProcessGuarded = true
  const cancel = (event) => {
    const target = event.target
    if (target && target.id === 'mateuWizardEl') event.preventDefault()
  }
  document.addEventListener('spBeforeNext', cancel, true)
  document.addEventListener('spBeforeStepNavigate', cancel, true)
  relaxGuidedProcessOverview()
}

/**
 * The query oj-sp-guided-process uses to decide whether its OVERVIEW (the cover with one panel per
 * step) goes in a column: «(max-width: 767px), (max-height: 767px)». Designed for a full-screen guided process,
 * it stacks the panels as soon as the window is narrow OR short — a laptop with the
 * window under 768px tall already sees the steps one below another. With app.css the panels
 * share the content width (one row; another only if they really do not fit), so the column
 * is reserved for the phone (RDS: < 600px). Any other query passes through untouched.
 */
export const GUIDED_PROCESS_VERTICAL_QUERY = '(max-width: 767px), (max-height: 767px)'
export const GUIDED_PROCESS_PHONE_QUERY = '(max-width: 599px)'

export function guidedProcessMediaQuery(query) {
  const normalized = String(query == null ? '' : query).replace(/\s+/g, ' ').trim()
  return normalized === GUIDED_PROCESS_VERTICAL_QUERY ? GUIDED_PROCESS_PHONE_QUERY : query
}

/**
 * The mouse wheel over the overview: the component ALWAYS turns it into horizontal scroll
 * (preventDefault), because in its design the panels overflow horizontally. Spread across the width they no
 * longer overflow, and stealing the wheel from the page would only prevent scrolling down (e.g. to the 2nd row). The
 * gesture is left to the component only if its steps container still overflows horizontally.
 */
export function guidedProcessWheelIsNative(stepContainer) {
  if (!stepContainer) return false
  return stepContainer.scrollWidth <= stepContainer.clientWidth + 1
}

let guidedProcessOverviewRelaxed = false

export function relaxGuidedProcessOverview() {
  if (guidedProcessOverviewRelaxed || typeof window === 'undefined' || typeof document === 'undefined') return
  guidedProcessOverviewRelaxed = true
  if (typeof window.matchMedia === 'function') {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query) => original(guidedProcessMediaQuery(query))
  }
  document.addEventListener('wheel', (event) => {
    const target = event.target
    const wizard = target && target.closest ? target.closest('#mateuWizardEl') : null
    if (!wizard) return
    const steps = wizard.querySelector('.oj-sp-guided-process-step-container')
    if (steps && steps.contains(target) && guidedProcessWheelIsNative(steps)) event.stopPropagation()
  }, { capture: true, passive: true })
}

// ── WCAG 1.3.5 Identify Input Purpose ─────────────────────────────────────────────────────────
//
// A field about the user carries its autocomplete token on the wire (FormFieldDto.autocomplete).
// The templates put it on the JET/Spectra host as `data-autocomplete` (a data attribute is safe on
// any element, whereas not every oj-sp input declares an `autocomplete` property) and this copies it
// onto the native <input>/<textarea> inside — the element the browser and assistive technologies read.

/** Copies each host's data-autocomplete onto its inner native control. Returns how many it set. */
export function applyInputPurpose(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0
  let set = 0
  for (const host of root.querySelectorAll('[data-autocomplete]')) {
    const token = host.getAttribute('data-autocomplete')
    if (!token) continue
    const inner = host.matches && host.matches('input, textarea') ? host : host.querySelector('input, textarea')
    if (inner && inner.getAttribute('autocomplete') !== token) {
      inner.setAttribute('autocomplete', token)
      set++
    }
  }
  return set
}

let inputPurposeInstalled = false

/** Keeps applyInputPurpose up to date as VB paints and repaints fields. */
export function installInputPurpose(doc = typeof document !== 'undefined' ? document : null) {
  if (inputPurposeInstalled || !doc || !doc.body || typeof MutationObserver === 'undefined') return
  inputPurposeInstalled = true
  let queued = false
  const run = () => { queued = false; applyInputPurpose(doc.body) }
  const schedule = () => {
    if (queued) return
    queued = true
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
    else setTimeout(run, 0)
  }
  new MutationObserver(schedule).observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-autocomplete'] })
  run()
}

// ── The menu's expand/collapse icons ────────────────────────────────────────────────────────
// oj-navigation-list (collapsible drill mode) stamps an EMPTY `<a role="button">` before each group's
// treeitem. Inside a role=tree only treeitems/groups may be owned, so axe reports the tree
// (aria-required-children), and the button duplicates what the treeitem already says and does:
// it carries aria-expanded and opens/closes with the arrow keys and Enter. The icon is no tab stop
// (no tabindex), so it is presentation for assistive technologies; the mouse can still click it.

/** Takes the group icons of a navigation list out of the accessibility tree. Returns how many it changed. */
export function silenceNavCollapseIcons(list) {
  if (!list || typeof list.querySelectorAll !== 'function') return 0
  let changed = 0
  for (const icon of list.querySelectorAll('.oj-navigationlist-collapse-icon')) {
    if (icon.getAttribute('role') === 'presentation' && icon.getAttribute('aria-hidden') === 'true' && !icon.hasAttribute('aria-label')) continue
    icon.setAttribute('role', 'presentation')
    icon.setAttribute('aria-hidden', 'true')
    icon.removeAttribute('aria-label')
    changed++
  }
  return changed
}

// ── Why a header action is off ──────────────────────────────────────────────────────────────
// Spectra's headers (oj-sp-smart-filter-search, oj-sp-header-*) take their actions as plain objects
// ({label, display}) and draw the buttons themselves: there is no place for the REASON a disabled
// one gives (pageProjection.mjs withSelectionDisplay: "select one order"). Without it the user sees
// a dead button and a screen reader says only "dimmed". So the reason the action object carries is
// put on the drawn button as its accessible description and tooltip — nothing of its look changes.

const REASON_MARK = 'data-mateu-reason'

/** The drawn buttons of a header for one action (by its label: the accessible name Spectra gives). */
function buttonsLabelled(host, label) {
  const out = []
  for (const b of host.querySelectorAll('button')) {
    const name = (b.getAttribute('aria-label') || b.textContent || '').trim()
    if (name === label) out.push(b)
  }
  return out
}

/** The entries of the menus open in the document (Spectra's «More Actions» overflow: JET draws its
 *  menu in a popup layer under <body>, OUTSIDE the header that owns it), by their label. */
function menuItemsLabelled(root, label) {
  const out = []
  for (const item of root.querySelectorAll('[role="menuitem"]')) {
    const name = (item.getAttribute('aria-label') || item.textContent || '').trim()
    if (name === label) out.push(item)
  }
  return out
}

/** Applies the reasons of the headers' disabled actions under `root`: to the buttons a header draws
 *  and to the entries of its overflow menu (an action Spectra had no room for). Returns how many
 *  controls it described. */
export function applyActionReasons(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0
  let described = 0
  const wanted = new Set()
  const describe = (b, reason) => {
    wanted.add(b)
    if (b.getAttribute('aria-description') !== reason) b.setAttribute('aria-description', reason)
    if (b.getAttribute('title') !== reason) b.setAttribute('title', reason)
    b.setAttribute(REASON_MARK, '')
    described++
  }
  // a disabled action with no button of its own in its header went into the overflow menu
  const overflowed = new Map()
  for (const host of root.querySelectorAll('[primary-action], [secondary-actions]')) {
    const actions = [host.primaryAction, ...(Array.isArray(host.secondaryActions) ? host.secondaryActions : [])]
    for (const a of actions) {
      if (!a || a.display !== 'disabled' || !a.reason || !a.label) continue
      const drawn = buttonsLabelled(host, String(a.label))
      for (const b of drawn) describe(b, a.reason)
      if (!drawn.length) overflowed.set(String(a.label), a.reason)
    }
  }
  for (const [label, reason] of overflowed) {
    for (const item of menuItemsLabelled(root, label)) describe(item, reason)
  }
  // a button that came back on (or whose action changed) loses the reason we gave it
  for (const b of root.querySelectorAll('[' + REASON_MARK + ']')) {
    if (wanted.has(b)) continue
    b.removeAttribute('aria-description')
    b.removeAttribute('title')
    b.removeAttribute(REASON_MARK)
  }
  return described
}

let actionReasonsInstalled = false

/** Keeps the headers' disabled actions described (applyActionReasons) as they are drawn and redrawn. */
export function installActionReasons(doc = typeof document !== 'undefined' ? document : null) {
  if (actionReasonsInstalled || !doc || !doc.body || typeof MutationObserver === 'undefined') return
  actionReasonsInstalled = true
  let queued = false
  const run = () => { queued = false; applyActionReasons(doc.body) }
  const schedule = () => {
    if (queued) return
    queued = true
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
    else setTimeout(run, 0)
  }
  new MutationObserver(schedule).observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'aria-label'] })
  run()
}

// ── the server's refusals of a form's fields (a message with fieldErrors) ──
// They stay under their field until it is edited (clearFieldError) or an action is sent again; they
// are only marks: nothing keeps the form from being sent.
let serverRefused = []

export function showServerRefusals(refused) {
  serverRefused = refused.missing.slice()
  return showFieldErrorsSoon(refused.missing, null, { messages: refused.messages, inOverlay: refused.inOverlay })
}

export function forgetServerRefusals() {
  if (!serverRefused.length || typeof document === 'undefined') return
  for (const fieldId of serverRefused) {
    for (const el of [...fieldElementsOf(fieldId, false), ...fieldElementsOf(fieldId, true)]) clearFieldError(el)
    clearFieldErrorMarks(fieldId)
  }
  serverRefused = []
}
