// The width the listing's table really has, for its columns (core/columnFit.mjs): the page's margins,
// the docked menu and an aside all take from the window's. The table comes and goes with the screens,
// so it is looked for after every change of the page; a hidden one (0 px) is not a width.

/** Calls `listener(px)` with the listing table's width, now and whenever it changes. */
export function watchTableWidth(listener, doc = typeof document !== 'undefined' ? document : null, win = typeof window !== 'undefined' ? window : null) {
  if (!doc || !doc.body || !win || !win.ResizeObserver || !win.MutationObserver) return () => {}
  let table = null
  let width = 0
  let queued = false
  const measure = () => {
    const box = table && (table.querySelector('.oj-table-scroller') || table)
    const px = (box && box.clientWidth) || 0
    if (px > 0 && px !== width) listener(width = px)
  }
  const resize = new win.ResizeObserver(measure)
  const look = () => {
    queued = false
    const found = doc.getElementById('mateuTable')
    if (found !== table) {
      if (table) resize.unobserve(table)
      table = found
      if (table) resize.observe(table)
    }
    measure()
  }
  const mutation = new win.MutationObserver(() => { if (!queued) { queued = true; win.requestAnimationFrame(look) } })
  mutation.observe(doc.body, { childList: true, subtree: true })
  look()
  return () => { resize.disconnect(); mutation.disconnect() }
}
