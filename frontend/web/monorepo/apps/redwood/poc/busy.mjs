// The busy button: while the action a control set off runs, the control shows a spinner INSIDE
// it and, when the action says so (`busyLabel`), other words ("Saving…"), without blocking the
// rest of the page. The rule is pinned by conformance/client/busy-button.json (busyPresentation);
// the rest of this file is how Redwood paints it on the pressed control (a11y.mjs decides when).
//
// The spinner is a REAL element, never ::after: a pseudo-element is not painted on a shadow host,
// and JET's components may be shadow hosts. It is a small ring drawn by app.css (.mateu-busy-spinner,
// currentColor + Redwood tokens), not JET's oj-progress-circle: the smallest circle is taller than a
// button's line of text (the button would grow while busy) and it is only loaded by the shell page
// (not in embedded mode, nor in a host's page). The busy face (spinner + words) is an OVERLAY: the
// original content stays where it was, transparent (opacity 0 — still in the accessibility tree, so
// the accessible name does not change, and still holding the layout, so the width does not change);
// the face covers the button's box, centred, the busy words cut with an ellipsis when they do not
// fit. Spinner and busy words are aria-hidden: the busy label is announced instead (a11y.mjs).

const BUSY_TRIMMED = (v) => (typeof v === 'string' ? v.trim() : '')

/**
 * What the pressed control shows while its action runs (busy-button.json).
 * `asked`: { action (the wire's action DTO or null), label (the control's own words, null for an
 * icon-only control), pressed (false: a shortcut, a trigger — nothing button-like was pressed) }.
 * → { busy, text, announce, veil: 'hidden'|'shown' }.
 */
export function busyPresentation(asked) {
  const a = asked || {}
  const action = a.action || null
  const busyLabel = BUSY_TRIMMED(action && action.busyLabel) || null
  if (action && action.background) return { busy: false, text: null, announce: null, veil: 'hidden' }
  if (!a.pressed) return { busy: false, text: null, announce: busyLabel, veil: 'shown' }
  const label = BUSY_TRIMMED(a.label)
  return { busy: true, text: label ? (busyLabel || label) : null, announce: busyLabel, veil: 'hidden' }
}

/** Actions a control of the renderer's own runs in the background (a matrix's selection, a
 *  conversation's send and stop): no veil — held, the second press of a double click was lost. */
const quietActions = new Set()
export function runQuietly(actionId) { if (actionId) quietActions.add(String(actionId)) }

/** The action DTO an id names in any of the registry's contexts (host, islands, drawers), or null. */
export function busyActionOf(registry, actionId) {
  if (!actionId || !registry || !registry.contexts) return null
  // the same match as core/rowEditor.mjs declaredActionOf (exact id, else a `prefix*` wildcard), not
  // imported: a11y.mjs imports this file, and pulling the core in from there reorders the modules'
  // evaluation (tasks.mjs was read before it was initialized)
  const id = String(actionId)
  if (quietActions.has(id)) return { id, background: true }
  const all = Object.values(registry.contexts).flatMap((ctx) => (ctx && ctx.tree && ctx.tree.actions) || [])
  return all.find((a) => a && a.id === id)
    || all.find((a) => a && typeof a.id === 'string' && a.id.endsWith('*') && id.startsWith(a.id.slice(0, -1)))
    || null
}

/** JET's oj-button/oj-menu-button paint their content in `.oj-button-label`, inside their own
 *  `.oj-button-button`; a plain button, in itself. */
function busyJetLabel(control) {
  return (control.querySelector && control.querySelector('.oj-button-label')) || null
}

/** The words the control shows now; null for an icon-only control (JET display="icons"). */
export function busyControlLabel(control) {
  if (!control || !control.getAttribute) return null
  if (control.hasAttribute('label')) return BUSY_TRIMMED(control.getAttribute('label')) || null
  if (control.getAttribute('display') === 'icons') return null
  if (control.classList && control.classList.contains('oj-button-icon-only')) return null
  return BUSY_TRIMMED((busyJetLabel(control) || control).textContent) || null
}

const busyStates = new WeakMap()

/** Sets one inline style property, remembering what it was (restored by busyPutBack). */
function busySetStyle(state, element, prop, value) {
  if (!element || !element.style) return
  state.styles.push([element, prop, element.style[prop] || ''])
  element.style[prop] = value
}

function busyPositioned(doc, element) {
  const win = doc.defaultView
  const pos = win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(element).position : 'static'
  return !!pos && pos !== 'static'
}

/**
 * Paints the busy state on `control`: a spinner and `text` (null: the spinner alone) over its
 * content, which stays in place (transparent) so the width and the accessible name do not change.
 * Idempotent; true when it painted.
 */
export function showBusyControl(control, text) {
  if (!control || !control.setAttribute || busyStates.has(control)) return false
  const doc = control.ownerDocument || (typeof document !== 'undefined' ? document : null)
  if (!doc) return false
  const state = { styles: [], added: [] }
  const spinner = doc.createElement('span')
  spinner.setAttribute('class', 'mateu-busy-spinner')
  spinner.setAttribute('aria-hidden', 'true')
  if (control.hasAttribute('label')) {
    // oj-c-button and kin: the words are an attribute, the spinner goes in the start icon slot
    state.label = control.getAttribute('label')
    if (text) control.setAttribute('label', text)
    spinner.setAttribute('slot', 'startIcon')
    control.appendChild(spinner)
    state.added.push(spinner)
  } else {
    const face = doc.createElement('span')
    face.setAttribute('class', 'mateu-busy-face')
    face.setAttribute('aria-hidden', 'true')
    face.appendChild(spinner)
    if (text) {
      const words = doc.createElement('span')
      words.setAttribute('class', 'mateu-busy-text')
      words.textContent = text
      face.appendChild(words)
    }
    const jetLabel = busyJetLabel(control)
    let faceHost = control
    if (jetLabel) {
      // JET: the label goes transparent, the face covers the inner <button> (padding included)
      busySetStyle(state, jetLabel, 'opacity', '0')
      faceHost = jetLabel.parentNode || control
    } else {
      // a plain button: its own content is wrapped, in place, and goes transparent
      const kept = doc.createElement('span')
      kept.setAttribute('class', 'mateu-busy-kept')
      kept.setAttribute('style', 'opacity:0')
      for (const child of [...control.childNodes]) kept.appendChild(child)
      control.appendChild(kept)
      state.kept = kept
    }
    if (!busyPositioned(doc, faceHost)) busySetStyle(state, faceHost, 'position', 'relative')
    faceHost.appendChild(face)
    state.added.push(face)
  }
  control.setAttribute('data-mateu-busy', '')
  busyStates.set(control, state)
  return true
}

/**
 * Puts the control back exactly as it was. Safe on a control no longer on screen (a navigation
 * replaced it while the action ran) and on one that was never painted busy.
 */
export function restoreBusyControl(control) {
  const state = control && busyStates.get(control)
  if (!state) return false
  busyStates.delete(control)
  try {
    for (const added of state.added) added.remove()
    if (state.kept) {
      const parent = state.kept.parentNode
      if (parent) for (const child of [...state.kept.childNodes]) parent.insertBefore(child, state.kept)
      state.kept.remove()
    }
    for (const [element, prop, value] of state.styles) element.style[prop] = value
    if (state.label !== undefined) control.setAttribute('label', state.label)
    control.removeAttribute('data-mateu-busy')
  } catch (e) { /* a control someone else already tore down: nothing to put back */ }
  return true
}
