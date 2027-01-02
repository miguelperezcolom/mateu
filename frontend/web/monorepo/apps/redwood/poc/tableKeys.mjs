// A listing's tree and its checkboxes by keyboard and Shift, as on Vaadin: Right opens the closed row
// the table is on and Left closes the open one (Enter is the row's action, which already opens a group
// row); Shift on a row's checkbox checks (or unchecks) the rows in between. Installed by installKeys.

/** The disclosure button Right / Left press on `row`, or null: only one that has something to do. */
export function treeToggleFor(row, key, rtl = false) {
  if (!row || (key !== 'ArrowRight' && key !== 'ArrowLeft')) return null
  const forward = key === (rtl ? 'ArrowLeft' : 'ArrowRight')
  const icon = row.querySelector(forward ? '.oj-ux-ico-chevron-right' : '.oj-ux-ico-chevron-down')
  return icon ? icon.closest('oj-button') : null
}

/** The checkboxes a Shift press from `from` to `to` still has to press so the range matches `to`. */
export function boxesToPress(boxes, from, to) {
  if (from < 0 || to < 0 || from >= boxes.length) return []
  const checked = boxes[to].checked
  const out = []
  for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
    if (i !== to && boxes[i].checked !== checked) out.push(boxes[i])
  }
  return out
}

const rowsOf = (table) => [...table.querySelectorAll('tbody > tr')]

export function installTableKeys(doc) {
  if (!doc || doc.__mateuTableKeys) return
  doc.__mateuTableKeys = true
  doc.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const target = e.target
    const table = target && target.closest ? target.closest('oj-table') : null
    // a control inside a cell has the focus: the key is its own
    if (!table || (target !== table && target.closest('input, textarea, select, oj-button, oj-c-button, a'))) return
    const at = table.currentRow && table.currentRow.rowIndex
    const row = target.closest('tr') || (at == null ? null : rowsOf(table)[at])
    const toggle = treeToggleFor(row, e.key, doc.documentElement && doc.documentElement.dir === 'rtl')
    if (!toggle) return
    e.preventDefault()
    e.stopPropagation()
    ;(toggle.querySelector('button') || toggle).click()
  }, true)
  // Shift (a click, or Space on the box) checks the rows in between
  const last = new WeakMap()
  let pressing = false
  doc.addEventListener('click', (e) => {
    const box = e.target
    if (pressing || !box || box.type !== 'checkbox' || !box.closest) return
    const table = box.closest('oj-table')
    if (!table || !box.closest('tbody')) return
    const boxes = rowsOf(table).map((r) => r.querySelector('input[type=checkbox]')).filter(Boolean)
    const to = boxes.indexOf(box)
    const from = last.has(table) ? last.get(table) : -1
    last.set(table, to)
    if (!e.shiftKey || from < 0) return
    // after the click has taken effect
    setTimeout(() => {
      pressing = true
      try { boxesToPress(boxes, from, to).forEach((b) => b.click()) } finally { pressing = false }
    }, 0)
  }, true)
}
