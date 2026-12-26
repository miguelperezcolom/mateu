// The edit IN PROGRESS: what the user has typed in a field that has not committed its value yet.
//
// An Oracle JET input announces its value (`valueChanged`) on blur or Enter; until then the text lives
// only in the native control. Everything that asks before unsaved work is lost listened to that
// committed value, so the FIRST field of a form was unprotected while the focus was in it: Esc, the
// browser's Back or a reload threw the text away with no question. Here the raw text is compared with
// what the control showed when the focus entered it. Nothing is converted or written anywhere: the
// draft still takes the committed value, through the component's converter.

let typing = new Map() // field element → { control, before, committed }

const SELECT_TAGS = 'oj-select-one,oj-select-many,oj-select-single,oj-select-multiple,oj-c-select-single,oj-c-select-multiple'

const typedControl = (event) => {
  try { return event.composedPath()[0] || event.target } catch (_) { return event.target }
}

const isTextControl = (node) => !!node && (node.tagName === 'TEXTAREA'
  || (node.tagName === 'INPUT' && !/^(checkbox|radio|file|range|color|button|submit)$/i.test(node.type || '')))

/** The Mateu field a control edits (`data-field-id`), or null: a search box or a filter is not one,
 *  and what is typed in a select only narrows its options. */
const typedFieldOf = (node) => (!isTextControl(node) || !node.closest || node.closest(SELECT_TAGS) ? null : node.closest('[data-field-id]'))

/** Hears the typing of every field of the document. Once per document. */
export function installEditTracker(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || doc.__mateuEditTracker) return
  doc.__mateuEditTracker = true
  let shown = null // what the focused control showed when the focus entered it
  doc.addEventListener('focusin', (event) => {
    const control = typedControl(event)
    shown = isTextControl(control) ? { control, text: control.value } : null
  }, true)
  doc.addEventListener('input', (event) => {
    const control = typedControl(event)
    const field = typedFieldOf(control)
    const entry = field && typing.get(field)
    if (!field || (entry && !entry.committed)) return
    typing.set(field, { control, before: shown && shown.control === control ? shown.text : '' })
  }, true)
  // committed: from here on it is the draft's, which has its own flags. But a chain writes the draft, some
  // time later: Tab and Esc in a row found neither. The chain says when it has it (editTaken); a field
  // no such chain listens to is let go of by itself
  doc.addEventListener('valueChanged', (event) => {
    const field = event.target && event.target.closest && event.target.closest('[data-field-id]')
    const entry = field && typing.get(field)
    if (!entry) return
    entry.committed = true
    shown = { control: entry.control, text: entry.control.value }
    setTimeout(() => { if (typing.get(field) === entry) typing.delete(field) }, 1000)
  }, true)
}

/** A chain has written the committed value in its draft and marked it as unsaved. */
export function editTaken(event) {
  const target = event && event.target
  const field = target && target.closest && target.closest('[data-field-id]')
  const entry = field && typing.get(field)
  if (entry && entry.committed) typing.delete(field)
}

/** The fields still on screen whose text differs from what they showed, inside `within` (a selector) if given. */
export function editsInProgress(within = '') {
  const fields = []
  for (const [field, { control, before }] of typing) {
    if (!field.isConnected || !control.isConnected) typing.delete(field)
    else if (control.value !== before && (!within || field.closest(within))) fields.push(field)
  }
  return fields
}

/** The user chose to discard what was typed: it is not asked about again. */
export function forgetEditsInProgress() {
  typing = new Map()
}
