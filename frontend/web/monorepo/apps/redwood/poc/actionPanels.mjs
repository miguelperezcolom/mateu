// Categorised ACTION PANEL («I want to…», ActionPanel): the trigger is an oj-button and the
// layer a JET oj-dialog; the layer's state (open, a column's «show more», hiding
// actions without data) lives in the DOM — classes on the dialog and its columns —, so nothing
// asks the server or re-projects. Choosing an action closes the dialog and the action goes out through the
// buttons' normal channel (blockAction). One listener per document, installed once.

/** «ctrl+shift+i» → { ctrl, alt, shift, meta, key } */
export function parseShortcut(shortcut) {
  const parts = String(shortcut || '').toLowerCase().split('+').map((p) => p.trim()).filter(Boolean)
  if (!parts.length) return null
  const mods = { ctrl: false, alt: false, shift: false, meta: false }
  let key = ''
  for (const p of parts) {
    if (p === 'ctrl' || p === 'control') mods.ctrl = true
    else if (p === 'alt' || p === 'option') mods.alt = true
    else if (p === 'shift') mods.shift = true
    else if (p === 'meta' || p === 'cmd') mods.meta = true
    else key = p
  }
  return key ? { ...mods, key } : null
}

/** Is the pressed key the shortcut? By e.key or by e.code (KeyI / Digit1 / Numpad1), like the
 *  web renderer's shortcuts: independent of the keyboard layout. */
export function shortcutMatches(shortcut, e) {
  const s = typeof shortcut === 'string' ? parseShortcut(shortcut) : shortcut
  if (!s || !e) return false
  // on a Mac, ctrl is also ⌘, the key pressed there
  const command = typeof navigator !== 'undefined' && /^(Mac|iP)/.test(navigator.platform || '') && e.metaKey && !e.ctrlKey && s.ctrl && !s.meta
  if ((!command && (!!e.ctrlKey !== s.ctrl || !!e.metaKey !== s.meta)) || !!e.altKey !== s.alt || !!e.shiftKey !== s.shift) return false
  const k = s.key
  const key = String(e.key || '').toLowerCase()
  const code = String(e.code || '')
  return key === k || code === 'Key' + k.toUpperCase() || code === 'Digit' + k || code === 'Numpad' + k
}

const visible = (el) => !!(el && (el.offsetParent || (el.getClientRects && el.getClientRects().length)))

/**
 * A number typed with the OTHER decimal mark — 12,5 in English, 12.5 in Spanish — in the mark of `own`:
 * JET reads the mark that is not the language's as thousands, and both became 125 without a sign.
 * Exactly three digits after it ARE thousands (1,234 in English), and any other text stays as it is.
 */
export function decimalMarkText(text, own) {
  const other = own === ',' ? '.' : ','
  const t = String(text == null ? '' : text).trim()
  const parts = t.split(other)
  if (parts.length !== 2 || !/^[+-]?\d*$/.test(parts[0]) || !/^\d+$/.test(parts[1])) return text
  return /^[+-]?[1-9]\d{0,2}$/.test(parts[0]) && parts[1].length === 3 ? text : parts.join(own)
}

/** Installs (once) the rule above on every JET number input of the document. */
export function installDecimalMarks(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuDecimalMarks) return
  doc.__mateuDecimalMarks = true
  const settle = (e) => {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== 'Tab') return
    const input = e.target
    if (!input || input.localName !== 'input' || !input.closest || !input.closest('oj-input-number')) return
    const own = (1.5).toLocaleString((doc.documentElement && doc.documentElement.lang) || undefined).indexOf(',') > 0 ? ',' : '.'
    const text = decimalMarkText(input.value, own)
    if (text === input.value) return
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  // before JET reads the text, whatever makes it do so
  for (const type of ['keydown', 'change', 'blur']) doc.addEventListener(type, settle, true)
}

/** Installs (once) the behaviour of the document's action panels. */
export function installActionPanels(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuActionPanels) return
  doc.__mateuActionPanels = true
  installLinkClouds(doc)
  installDecimalMarks(doc)
  const dialogOf = (id) => (id ? doc.getElementById(id) : null)
  const open = (id) => {
    const d = dialogOf(id)
    if (d && typeof d.open === 'function' && !(d.isOpen && d.isOpen())) d.open()
  }
  doc.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target : null
    if (!t) return
    const trigger = t.closest('[data-ap-open]')
    if (trigger) { open(trigger.getAttribute('data-ap-open')); return }
    const more = t.closest('[data-ap-more]')
    if (more) {
      const col = more.closest('.mateu-ap-column')
      if (col) col.classList.add('mateu-ap-showall')
      return
    }
  }, true)
  // choosing an action closes the layer; the oj-button carries on and its blockAction launches the action
  doc.addEventListener('ojAction', (e) => {
    const item = e.target && e.target.closest && e.target.closest('.mateu-ap-item')
    const dialog = item && item.closest('oj-dialog')
    if (dialog && typeof dialog.close === 'function') dialog.close()
  }, true)
  // hiding the empty ones: the oj-switch does NOT bubble valueChanged, but the capture phase does see it
  doc.addEventListener('valueChanged', (e) => {
    const sw = e.target
    if (!sw || !sw.hasAttribute || !sw.hasAttribute('data-ap-hide')) return
    // an overlay panel (in the modal) keeps the class on its own box: the modal outlives it
    const dialog = sw.closest('.mateu-ap-overlay') || sw.closest('oj-dialog')
    if (dialog) dialog.classList.toggle('mateu-ap-hide-unpopulated', !!(e.detail && e.detail.value))
  }, true)
  doc.addEventListener('keydown', (e) => {
    if (!e.ctrlKey && !e.altKey && !e.metaKey) return
    for (const trigger of doc.querySelectorAll('[data-ap-shortcut]')) {
      const sc = trigger.getAttribute('data-ap-shortcut')
      if (sc && visible(trigger) && shortcutMatches(sc, e)) {
        e.preventDefault()
        e.stopPropagation()
        open(trigger.getAttribute('data-ap-open'))
        return
      }
    }
  }, true)
}

/** Installs (once) the behaviour of the document's INLINE action panels (link clouds): a block's
 *  «Show more» and the «Hide empty» switch are classes on the block and on the cloud — DOM state,
 *  like the overlay's. The links themselves go out through blockAction (no listener here). */
export function installLinkClouds(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuLinkClouds) return
  doc.__mateuLinkClouds = true
  doc.addEventListener('click', (e) => {
    const more = e.target && e.target.closest ? e.target.closest('[data-lc-more]') : null
    const block = more && more.closest('.mateu-lc-block')
    if (block) block.classList.add('mateu-lc-showall')
  }, true)
  // the oj-switch does NOT bubble valueChanged, but the capture phase does see it
  doc.addEventListener('valueChanged', (e) => {
    const sw = e.target
    if (!sw || !sw.hasAttribute || !sw.hasAttribute('data-lc-hide')) return
    const cloud = sw.closest('.mateu-link-cloud')
    if (cloud) cloud.classList.toggle('mateu-lc-hide-empty', !!(e.detail && e.detail.value))
  }, true)
}
