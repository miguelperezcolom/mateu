// Where an action request came from — the request's `origin` (RunActionRqDto.origin), read on the
// server as `httpRequest.actionOrigin()`: how it was set off, the control that fired it and the
// field it belongs to. Informative only (client data, never an authorisation input). Port of
// libs/mateu infra/ui/actionOrigin.ts: actions are fired from many VB chains, so the KIND comes from
// the user's last input (a click just before → click, a key with no click after it → shortcut);
// a caller that knows better passes `origin` in the action's extra, an agent runs inside
// `withOriginKind('agent', …)`.

export const INPUT_WINDOW_MS = 400

let lastInput = null
let forcedKind = null
let installed = false

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/** Remembers the user's last click/key (capture phase) and the control it landed on. */
export function installActionOriginTracker(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null)
  if (installed || !d) return
  installed = true
  d.addEventListener('click', (e) => { lastInput = { kind: 'pointer', at: now(), target: controlOf(e) } }, true)
  d.addEventListener('keydown', (e) => { lastInput = { kind: 'keyboard', at: now(), target: controlOf(e) } }, true)
}

function controlOf(e) {
  const path = e && typeof e.composedPath === 'function' ? e.composedPath() : []
  for (const el of path) {
    if (el && el.getAttribute && (el.getAttribute('data-action-id') || el.id)) return el
  }
  return null
}

/** Runs `body` with every action it requests marked as `kind` (an agent's operations). */
export function withOriginKind(kind, body) {
  const previous = forcedKind
  forcedKind = kind
  try { return body() } finally { forcedKind = previous }
}

/**
 * Marks every action requested until `release()` as `kind` — for work that goes through async
 * VB chains (an agent's press settles a while later). Returns the release function.
 */
export function holdOriginKind(kind) {
  const previous = forcedKind
  forcedKind = kind
  let released = false
  return () => { if (!released) { released = true; forcedKind = previous } }
}

/** The kind the last input gives an action requested at `at`; null when none is recent. */
export function kindOfInput(input, at) {
  if (!input || at - input.at > INPUT_WINDOW_MS || at < input.at) return null
  return input.kind === 'pointer' ? 'click' : 'shortcut'
}

/** The id a control is known by: its own id, else the action it carries. */
export function controlIdOf(el) {
  if (!el) return undefined
  const id = (el.id || (el.getAttribute && el.getAttribute('data-action-id')) || '').trim()
  return id || undefined
}

/** The field a control belongs to: `_fieldId` in the parameters, else the nearest `data-field-id`. */
export function fieldIdOf(parameters, el) {
  const declared = parameters && parameters._fieldId
  if (typeof declared === 'string' && declared.trim()) return declared.trim()
  const host = el && el.closest ? el.closest('[data-field-id]') : null
  const id = host && host.getAttribute('data-field-id')
  return id || undefined
}

/**
 * The origin of a request: the caller's explicit one, then an agent scope, then the last input.
 * Undefined when nothing is known (the request then carries none: the server reads `unknown`).
 */
export function actionOriginOf(explicit, parameters, at = now(), input = lastInput) {
  if (explicit && explicit.kind) return cleanOrigin(explicit)
  const kind = forcedKind || kindOfInput(input, at)
  if (!kind) return undefined
  const control = input && kindOfInput(input, at) ? input.target : null
  return cleanOrigin({ kind, controlId: controlIdOf(control), fieldId: fieldIdOf(parameters, control) })
}

function cleanOrigin(o) {
  const out = { kind: o.kind }
  if (o.controlId) out.controlId = o.controlId
  if (o.fieldId) out.fieldId = o.fieldId
  return out
}

/** Test hook. */
export function resetActionOrigin() { lastInput = null; forcedKind = null }
