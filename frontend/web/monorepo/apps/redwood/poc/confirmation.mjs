// The question before an action that demands a confirmation: the title says the action, the text the
// record (or how many), the confirm button carries the action's verb and the other says Cancel (or
// Go back, when the question is about cancelling); each
// text the app declares wins on its own. Port of libs/mateu confirmationTexts.ts, held to the same
// corpus (conformance/client/confirmation-texts.json, poc/test-conformance.mjs). Pure.
import { selectionOf } from './actionTree.mjs'
import { chromeText, chromeLanguage } from './i18n.mjs'

export const isDeleteAction = (actionId) =>
  actionId === 'delete' || actionId === 'action-on-row-delete' || actionId === 'deleteSelected'

const dictOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : undefined)
/** A text to show as it comes: blank, or a template only the renderer's scope can resolve, is none. */
const plainText = (v) => (typeof v === 'string' && !v.includes('${') ? v.trim() : '')

/** The nodes of a component tree, depth first, until `visit` answers something. */
const findIn = (root, visit) => {
  const seen = new Set()
  const walk = (v, depth) => {
    if (!v || typeof v !== 'object' || depth > 40 || seen.has(v)) return undefined
    seen.add(v)
    if (!Array.isArray(v)) {
      const found = visit(v)
      if (found !== undefined) return found
    }
    for (const child of Object.values(v)) {
      const found = walk(child, depth + 1)
      if (found !== undefined) return found
    }
    return undefined
  }
  return walk(root, 0)
}

const ROW_ACTION = 'action-on-row-'

/** The button (toolbar, menu item, row action, action column) that runs `actionId`: its words. */
const buttonOf = (root, actionId) =>
  findIn(root, (node) => {
    const metadata = dictOf(node['metadata'])
    if (metadata?.['dataType'] === 'action' && ROW_ACTION + String(node['id'] ?? metadata['id'] ?? '') === actionId) {
      const label = plainText(metadata['label'])
      return label ? { label } : undefined
    }
    const id = node['actionId'] ?? (node['methodNameInCrud'] ? ROW_ACTION + String(node['methodNameInCrud']) : undefined)
    const label = plainText(node['label'])
    return label && (id === actionId || (id && ROW_ACTION + String(id) === actionId)) ? { label, color: node['color'] } : undefined
  })

const ACTION_COLUMNS = ['action', 'actionGroup', 'menu']

const namingColumnsOf = (columns) => {
  const out = columns.map(dictOf).filter(Boolean).map((c) => ({ c, m: dictOf(c['metadata']) ?? c }))
    .filter(({ m }) => !ACTION_COLUMNS.includes(String(m['dataType'])))
    .map(({ c, m }) => ({ id: String(m['id'] ?? c['id'] ?? ''), identifier: m['identifier'] === true,
      text: m['dataType'] === 'string', labels: dictOf(m['valueLabels']) }))
    .filter((c) => c.id)
  return [...out.filter((c) => c.identifier), ...out.filter((c) => !c.identifier)]
}

/**
 * What a row is called: the text of its identifier column, else of the first column that has one —
 * followed by the next text column when that first one is only a key or a number («BK-7 · Ann»).
 * With no columns to go by, the row's name / title / label / description, else its id.
 */
const rowNameOf = (row, tree) => {
  const named = findIn(tree, (node) => {
    if (!Array.isArray(node['columns'])) return undefined
    const columns = namingColumnsOf(node['columns'])
    const textOf = (c) => {
      const v = row[c.id]
      if (typeof v === 'number') return String(v)
      return typeof v === 'string' ? plainText(c.labels?.[v]) || v.trim() : ''
    }
    const first = columns.findIndex((c) => textOf(c))
    if (first < 0) return undefined
    const c = columns[first]
    if (!c.identifier && c.id !== 'id' && typeof row[c.id] !== 'number') return textOf(c)
    const next = columns.slice(first + 1).find((n) => n.text && typeof row[n.id] === 'string' && textOf(n))
    return next ? textOf(c) + ' · ' + textOf(next) : textOf(c)
  })
  if (named) return named
  for (const field of ['name', 'title', 'label', 'description', 'id']) {
    const v = row[field]
    if (typeof v === 'number') return String(v)
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return ''
}

/**
 * What the screen knows of the question: what the action is called (its button in `tree`, or in the
 * clicked row's menu) and which records it applies to — the clicked row, the selected ones when the
 * action works on the selection, or the record whose page this is (a crud's view action). The same
 * rules in every renderer (conformance/client/confirmation-texts.json).
 */
export const confirmationAskedOf = (action, actionId, tree, state, parameters) => {
  const clicked = dictOf(parameters?.['_clickedRow'])
  const button = buttonOf(clicked, actionId) ?? buttonOf(tree, actionId)
  const asked = {}
  if (button) asked.label = button.label
  if (button?.color === 'error') asked.color = 'error'
  const onSelection = action?.rowsSelectedRequired === true || isDeleteAction(actionId)
  const rows = clicked ? [clicked] : onSelection ? selectionOf(state) : []
  if (rows.length) {
    asked.count = rows.length
    const row = rows.length === 1 ? dictOf(rows[0]) : undefined
    const name = row ? rowNameOf(row, tree) : ''
    if (name) asked.name = name
  } else if (actionId.startsWith('action-on-view-') || isDeleteAction(actionId)) {
    const name = findIn(tree, (node) => node['type'] === 'Page' || node['type'] === 'Form'
      ? plainText(node['title']) || undefined : undefined)
    if (name) asked.name = name
  }
  return asked
}

/** An action id in words, for the rare action with no button on screen: `action-on-row-checkIn` → «Check in». */
const actionIdWords = (actionId) => {
  const words = actionId.replace(/^action-on-(row|view)-/, '').replace(/[_-]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Whether a text of the question already says "cancel" («Cancel booking»): by the start of its words,
 *  in the UI's language and in English (an app's own texts may be in another language). */
const saysCancel = (text, cancel) => {
  const stems = [cancel.toLowerCase().slice(0, 5), 'cance']
  return String(text == null ? '' : text).toLowerCase().split(/[^\p{L}]+/u).some((word) => stems.some((stem) => word.startsWith(stem)))
}

/** The button that turns the question down: Cancel, or Go back when the question itself talks about
 *  cancelling («Cancel» beside «Cancel booking» reads as two ways of doing the same thing). */
export function declineTextOf(said, lang) {
  const l = chromeLanguage(lang)
  const cancel = chromeText('cancel', null, l)
  return said.some((text) => saysCancel(text, cancel)) ? chromeText('goBack', null, l) : cancel
}

/** The dialog's texts: { title, message, confirmText, denyText, destructive }. */
export function confirmationTextsOf(action, asked = {}, lang) {
  const l = chromeLanguage(lang)
  const say = (key, vars) => chromeText(key, vars || null, l)
  const id = String((action && action.id) || '')
  const isDelete = isDeleteAction(id)
  const texts = (action && action.confirmationTexts) || {}
  const pick = (value, fallback) => (value != null && String(value).trim() ? String(value) : fallback)
  const count = asked.count || 0
  const message = count > 1 ? say(isDelete ? 'confirmDeleteMany' : 'confirmApplyMany', { count })
    : asked.name ? say(isDelete ? 'confirmDeleteOne' : 'confirmApplyOne', { name: asked.name })
      : count === 1 ? say(isDelete ? 'confirmDeleteSelected' : 'confirmApplySelected')
        : say(isDelete ? 'confirmDeleteMessage' : 'confirmContinue')
  const verb = pick(asked.label, isDelete ? say('delete') : id ? actionIdWords(id) : say('ok'))
  const confirmText = pick(texts.confirmationText, verb)
  const title = pick(texts.title, pick(action && action.modalTitle, verb))
  return {
    title,
    message: pick(texts.message, message),
    confirmText,
    denyText: pick(texts.denialText, declineTextOf([title, confirmText, texts.message], l)),
    destructive: isDelete || asked.color === 'error',
  }
}
