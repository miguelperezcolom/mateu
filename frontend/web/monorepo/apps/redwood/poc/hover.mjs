import { sanitizeHtml } from './richtext.mjs'
// FLOATING WINDOWS on mouse hover (and on keyboard focus): a rate's summary, a
// cell's detail. ONE shared JET oj-popup, created outside Knockout, whose
// content is swapped: any element with data-mateu-hover (text, lines with \n) opens it
// on hover or focus and closes it on leave; one with data-mateu-pop-click, on click. The cells
// of a listing with @Tooltip(another field) and Popovers (hover/click trigger) go through here.

/** An id as a selector: oj-table's cells are `table:row_column`. */
const cssId = (id) => String(id).replace(/[^\w-]/g, '\\$&')

/** The content's lines (pure). */
export const hoverLinesOf = (text) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean)

/** The whole text of a listing cell drawn with an ellipsis; '' when it fits or has its own title. */
export function cutTextOf(cell) {
  if (!cell || cell.querySelector('[title], button, input')) return ''
  const cut = [cell, ...cell.querySelectorAll('*')].some((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0)
  return cut ? String(cell.textContent || '').trim() : ''
}

const inListing = (node) => (node && node.closest ? node.closest('#mateuTable') : null)
/** The cells of a row that are drawn with an ellipsis. */
export const cutCellsOf = (row) => (row ? [...row.querySelectorAll('td.oj-table-data-cell')].filter(cutTextOf) : [])

export function installHover(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuHover) return
  doc.__mateuHover = true
  let popup = null
  let body = null
  let anchor = null
  let openTimer = null
  let closeTimer = null
  const ensure = () => {
    if (popup) return popup
    const wrap = doc.createElement('div')
    wrap.setAttribute('data-oj-binding-provider', 'none')
    popup = doc.createElement('oj-popup')
    popup.id = 'mateuHoverPopup'
    popup.className = 'mateu-hover-popup'
    popup.setAttribute('modality', 'modeless')
    popup.setAttribute('auto-dismiss', 'none')
    popup.setAttribute('tail', 'simple')
    popup.setAttribute('initial-focus', 'none')
    popup.setAttribute('position', '{"my":{"horizontal":"start","vertical":"top"},"at":{"horizontal":"start","vertical":"bottom"},"collision":"flipfit"}')
    body = doc.createElement('div')
    body.className = 'mateu-hover-content'
    body.setAttribute('role', 'tooltip')
    popup.appendChild(body)
    popup.addEventListener('mouseenter', () => { if (closeTimer) { clearTimeout(closeTimer); closeTimer = null } })
    popup.addEventListener('mouseleave', () => scheduleClose())
    wrap.appendChild(popup)
    doc.body.appendChild(wrap)
    return popup
  }
  let hoverAnchorSeq = 0
  const open = (el, text) => {
    const p = ensure()
    body.textContent = ''
    // rich content (a Popover's components): the sanitised HTML; else the text lines
    const html = el.getAttribute('data-mateu-pop-html') || ''
    if (html) body.innerHTML = sanitizeHtml(html)
    else for (const line of hoverLinesOf(text)) {
      const div = doc.createElement('div')
      div.textContent = line
      body.appendChild(div)
    }
    if (!el.id) el.id = 'mateuHover-' + (++hoverAnchorSeq)
    anchor = el
    el.setAttribute('aria-describedby', 'mateuHoverPopup')
    // a freshly created oj-popup takes a while to «upgrade» (JET does it asynchronously): until
    // then its methods throw — it retries for a few frames
    const tryOpen = (left) => {
      if (anchor !== el) return
      try {
        // it closes with an animation, and an open() meanwhile is lost: it opens once closed
        if (p.isOpen()) {
          p.addEventListener('ojClose', () => tryOpen(30), { once: true })
          p.close()
          return
        }
        p.open('#' + cssId(el.id))
      } catch (err) {
        if (left > 0) requestAnimationFrame(() => tryOpen(left - 1))
      }
    }
    tryOpen(30)
  }
  const close = () => {
    if (openTimer) { clearTimeout(openTimer); openTimer = null }
    if (anchor) anchor.removeAttribute('aria-describedby')
    anchor = null
    try { if (popup && popup.isOpen()) popup.close() } catch (err) { /* not upgraded yet */ }
  }
  const scheduleClose = () => {
    if (closeTimer) clearTimeout(closeTimer)
    closeTimer = setTimeout(() => { closeTimer = null; close() }, 200)
  }
  const hoverTarget = (node) => {
    const el = node && node.closest ? node.closest('[data-mateu-hover]') : null
    if (el && el.getAttribute('data-mateu-hover')) return el
    const cell = node && node.closest ? node.closest('#mateuTable td.oj-table-data-cell') : null
    return cutTextOf(cell) ? cell : null
  }
  const show = (el, text) => {
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null }
    if (anchor === el) return
    if (openTimer) clearTimeout(openTimer)
    openTimer = setTimeout(() => { openTimer = null; open(el, text || el.getAttribute('data-mateu-hover') || cutTextOf(el)) }, 300)
  }
  // it is created right away: when the first hover arrives JET will have had time to upgrade it
  if (doc.body) ensure()
  doc.addEventListener('mouseover', (e) => { const el = hoverTarget(e.target); if (el) show(el) }, true)
  doc.addEventListener('mouseout', (e) => {
    const el = hoverTarget(e.target)
    if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) {
      if (openTimer && anchor !== el) { clearTimeout(openTimer); openTimer = null }
      scheduleClose()
    }
  }, true)
  doc.addEventListener('focusin', (e) => { const el = hoverTarget(e.target); if (el) show(el) }, true)
  doc.addEventListener('focusout', (e) => { if (hoverTarget(e.target) || inListing(e.target)) scheduleClose() }, true)
  // the listing by keyboard: the focus stays on the table and the arrows move its current ROW, so what
  // that row has cut is said at its first cut cell
  doc.addEventListener('keyup', (e) => {
    const table = String(e.key).startsWith('Arrow') && inListing(e.target)
    if (!table) return
    const cut = cutCellsOf(table.querySelector('tr.oj-table-body-current-row'))
    if (cut.length) show(cut[0], cut.map(cutTextOf).join('\n'))
    else if (anchor) scheduleClose()
  }, true)
  doc.addEventListener('click', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-mateu-pop-click]') : null
    if (!el || !el.getAttribute('data-mateu-pop-click')) return
    if (anchor === el) close()
    else open(el, el.getAttribute('data-mateu-pop-click'))
  }, true)
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && anchor) { close(); return }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute && e.target.getAttribute('data-mateu-pop-click')) {
      e.preventDefault()
      e.target.click()
    }
  }, true)
}
