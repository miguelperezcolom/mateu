// A form field's own action buttons (@FieldAction, wire FormFieldDto.fieldActions).
//
// Redwood draws a field in many template copies (page form, drawer, dialog, wizard, island…), so the
// buttons are NOT markup: after every reduction the bridge notes which fields of the host and of the
// surfaces on screen declare actions (setFieldActionContexts), and an installer puts a row of
// borderless oj-buttons right after each field host ([data-field-id]) that names one. A press runs an
// ordinary action of the field's owner (the host, or its surface) with `_fieldId` and `_value` — the
// value the control holds now, typed or not yet sent — through the page's action sink, like a
// shortcut or a rule's action; actionOrigin.mjs names the button (data-action-id) and the field.
import { collectFields } from './core/tree.mjs'

let fieldActionIndex = new Map()
let fieldActionSink = null

export function setFieldActionSink(fn) { fieldActionSink = typeof fn === 'function' ? fn : null }

/** The drawable actions of a field: an id and something to show. */
export function fieldActionsOfField(field) {
  const declared = field && field.fieldActions
  if (!Array.isArray(declared)) return []
  return declared.filter((a) => a && typeof a.actionId === 'string' && a.actionId.trim()
    && ((a.label && String(a.label).trim()) || (a.icon && String(a.icon).trim())))
}

/** The host's and the on-screen surfaces' fields with actions (overlays are not the page's). */
export function setFieldActionContexts(reg, hostId = '__root__') {
  const contexts = (reg && reg.contexts) || {}
  const stack = new Set((reg && reg.stack) || [])
  const index = new Map()
  const note = (ctx, surfaceId) => {
    if (!ctx || !ctx.tree) return
    for (const f of collectFields(ctx.tree)) {
      const actions = fieldActionsOfField(f)
      if (actions.length && f.fieldId && !index.has(f.fieldId)) index.set(f.fieldId, { actions, surfaceId })
    }
  }
  note(contexts[hostId], '')
  for (const [id, ctx] of Object.entries(contexts)) if (id !== hostId && !stack.has(id)) note(ctx, id)
  fieldActionIndex = index
}

export const currentFieldActions = () => fieldActionIndex

/** What a press sends: the action and its parameters (null when the field holds nothing). */
export function fieldActionRequestOf(action, fieldId, value, language) {
  const parameters = { _fieldId: fieldId, _value: value === undefined ? null : value }
  if (language) parameters._language = language
  return { actionId: action.actionId, parameters }
}

const ROW_CLASS = 'mateu-field-actions'

function rowFor(doc, host, fieldId, entry) {
  const row = doc.createElement('div')
  row.className = ROW_CLASS
  row.setAttribute('data-field-actions-for', fieldId)
  // created after VB bound the page: JET must not try to bind it
  row.setAttribute('data-oj-binding-provider', 'none')
  row.setAttribute('role', 'group')
  for (const action of entry.actions) {
    const label = (action.label && String(action.label).trim()) || action.actionId
    const button = doc.createElement('oj-button')
    button.setAttribute('chroming', 'borderless')
    button.setAttribute('data-action-id', action.actionId)
    button.setAttribute('data-field-id-of-action', fieldId)
    button.setAttribute('label', label)
    button.textContent = label
    button.addEventListener('ojAction', () => pressFieldAction(host, fieldId, action, entry))
    row.appendChild(button)
  }
  return row
}

function pressFieldAction(host, fieldId, action, entry) {
  if (!fieldActionSink) return
  // a multilingual field (mateu-multilingual-field) holds its texts and the language on screen
  const multilingual = host && host.tagName === 'MATEU-MULTILINGUAL-FIELD'
  const req = fieldActionRequestOf(action, fieldId, multilingual ? host.texts : (host ? host.value : null),
    multilingual ? host.getAttribute('data-language') : undefined)
  fieldActionSink(req.actionId, req.parameters, entry.surfaceId ? { surfaceId: entry.surfaceId } : {})
}

/** Puts (or removes) each field's button row after its host. Idempotent. */
export function applyFieldActions(doc) {
  if (!doc || !doc.body) return
  const index = fieldActionIndex
  for (const row of Array.from(doc.querySelectorAll('.' + ROW_CLASS))) {
    const id = row.getAttribute('data-field-actions-for')
    const host = row.previousElementSibling
    if (!index.has(id) || !host || host.getAttribute('data-field-id') !== id) row.remove()
  }
  for (const host of Array.from(doc.querySelectorAll('[data-field-id]'))) {
    const fieldId = host.getAttribute('data-field-id')
    const entry = index.get(fieldId)
    if (!entry || !host.parentNode) continue
    const next = host.nextElementSibling
    if (next && next.getAttribute && next.getAttribute('data-field-actions-for') === fieldId) continue
    host.parentNode.insertBefore(rowFor(doc, host, fieldId, entry), next || null)
  }
}

export function installFieldActions(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !doc.body || doc.__mateuFieldActions) return
  doc.__mateuFieldActions = true
  let queued = false
  const run = () => { queued = false; applyFieldActions(doc) }
  const schedule = () => {
    if (queued) return
    queued = true
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
    else setTimeout(run, 0)
  }
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(schedule).observe(doc.body, { subtree: true, childList: true })
  }
  doc.__mateuFieldActionsRefresh = schedule
  run()
}

/** After a reduction: the index changed, repaint the rows. */
export function refreshFieldActionsSoon(doc = typeof document !== 'undefined' ? document : null) {
  if (doc && doc.__mateuFieldActionsRefresh) doc.__mateuFieldActionsRefresh()
}
