type TextControl = HTMLElement & { value: string }

/** ui5's text controls: each one puts back the text it had when the focus arrived on Escape. */
const TEXT = /^ui5-(input|datetime-input|textarea|multi-input)(-|$)/

/**
 * In a dialog, Escape means leaving the DIALOG — which asks when there is unsaved text. ui5's text
 * controls take the same key first and throw away what was typed since they got the focus, so
 * answering "stay" gave back an empty field. Here the text stays, and the key goes on to the dialog.
 */
export function escapeKeepsText(dialog: HTMLElement): () => void {
  let typing: { control: TextControl; text: string } | null = null
  const before = (e: KeyboardEvent) => {
    typing = null
    if (e.key !== 'Escape') return
    const control = e.composedPath().find((n): n is TextControl => n instanceof HTMLElement && TEXT.test(n.localName))
    if (control) typing = { control, text: control.value }
  }
  // the "input" the control tells its old text with: nobody typed that
  const undone = (e: Event) => { if (typing) e.stopImmediatePropagation() }
  const after = () => {
    if (typing && typing.control.value !== typing.text) typing.control.value = typing.text
    typing = null
  }
  dialog.addEventListener('keydown', before, true)
  dialog.addEventListener('keydown', after)
  for (const name of ['input', 'ui5-input']) dialog.addEventListener(name, undone, true)
  return () => {
    dialog.removeEventListener('keydown', before, true)
    dialog.removeEventListener('keydown', after)
    for (const name of ['input', 'ui5-input']) dialog.removeEventListener(name, undone, true)
  }
}
