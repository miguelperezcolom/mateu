// A SplitLayout's master with a width and a name (masterWidth / masterLabel): the width is set on it,
// and where there is no room for both panes it folds behind a button with its name, as the web's
// mateu-split-fold.ts does: the master, which does not move in the DOM, becomes a popover. Choosing
// something in it, Escape or a press outside close it.

/** Narrower than this there is no room for the two panes (the grid's own md breakpoint). */
export const FOLD_BELOW = 768

/** The row holding this pane's fold and the master it folds. */
function masterOf(el) {
  for (let n = el; n && n.parentElement; n = n.parentElement) {
    const master = Array.from(n.parentElement.children).find((c) => c !== n && c.classList.contains('mateu-split-master'))
    if (master) return master
  }
  return null
}

export function settleSplitFold(doc, el, narrow) {
  const master = masterOf(el)
  if (!master) return
  const label = el.getAttribute('data-mateu-master-label') || ''
  const width = el.getAttribute('data-mateu-master-width') || ''
  const folded = narrow && !!label
  // (important: the grid's own column classes are)
  const set = (node, styles) => { for (const [k, v] of Object.entries(styles)) node.style.setProperty(k, v, 'important') }
  if (width && !narrow) {
    set(master, { flex: '0 0 ' + width, 'max-width': width, width })
    const detail = Array.from(master.parentElement.children).find((c) => c !== master)
    if (detail) set(detail, { flex: '1 1 0', 'max-width': 'none', 'min-width': '0' })
    master.__mateuSized = true
  } else if (master.__mateuSized) {
    for (const k of ['flex', 'max-width', 'width']) if (master.style.removeProperty) master.style.removeProperty(k)
    master.__mateuSized = false
  }
  let button = el.__mateuFoldButton
  if (!folded) {
    if (master.hasAttribute('popover')) for (const name of ['popover', 'role', 'aria-label']) master.removeAttribute(name)
    if (button) { button.remove(); el.__mateuFoldButton = null }
    return
  }
  if (!master.hasAttribute('popover')) {
    master.setAttribute('popover', 'auto')
    master.setAttribute('role', 'dialog')
    master.setAttribute('aria-label', label)
  }
  if (!master.__mateuFoldWired) {
    master.__mateuFoldWired = true
    // something was chosen with a press (not a field being typed in)
    master.addEventListener('click', (e) => {
      if (master.hasAttribute('popover') && e.target && e.target.closest
        && e.target.closest('button, a[href], oj-button, [role="option"], [role="row"], li[data-mateu-chosen], .mateu-link-row')) {
        setTimeout(() => { if (master.hidePopover && master.matches(':popover-open')) master.hidePopover() }, 0)
      }
    })
  }
  if (!button) {
    button = doc.createElement('button')
    button.setAttribute('type', 'button')
    button.className = 'mateu-fold-button'
    button.setAttribute('aria-haspopup', 'dialog')
    button.addEventListener('click', () => { const m = masterOf(el); if (m && m.togglePopover) m.togglePopover() })
    el.__mateuFoldButton = button
    el.appendChild(button)
  }
  const text = '☰ ' + label
  if (button.textContent !== text) button.textContent = text
}

export function installSplitFolds(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuSplitFolds || typeof MutationObserver === 'undefined') return
  doc.__mateuSplitFolds = true
  const win = typeof window !== 'undefined' ? window : null
  let pending = false
  const settle = () => {
    pending = false
    const narrow = !!win && win.innerWidth > 0 && win.innerWidth < FOLD_BELOW
    for (const el of doc.querySelectorAll('.mateu-master-fold')) settleSplitFold(doc, el, narrow)
  }
  const soon = () => {
    if (pending) return
    pending = true
    if (win && win.requestAnimationFrame) win.requestAnimationFrame(settle)
    else setTimeout(settle, 0)
  }
  new MutationObserver(soon).observe(doc.body || doc.documentElement, { subtree: true, childList: true,
    attributes: true, attributeFilter: ['data-mateu-master-label', 'data-mateu-master-width'] })
  if (win && win.addEventListener) win.addEventListener('resize', soon)
  soon()
}
