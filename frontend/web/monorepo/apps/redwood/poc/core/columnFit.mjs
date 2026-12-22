// The listing's columns fitted to the width its table REALLY has (tableWidth.mjs measures it).
// oj-table's fixed layout spreads whatever is left and cuts whatever is not: with uniform minimums a
// date was cut under the pinned ⋮ ("12/13/2(" reads as another date) while numbers had room to spare.
//  - numbers, dates, booleans, badges and buttons keep the width of their content: never cut;
//  - the column that says WHICH row it is (the identifier, else the first text) gets its content first;
//  - the other texts share what is left and are cut with an ellipsis (hover.mjs shows the whole value);
//  - when even that does not fit the table scrolls sideways by WHOLE columns: each view is filled
//    exactly, and the scroll stops only where a view starts (SNAP_CLASS, app.css).

/** The header class of the columns where a sideways view starts. */
export const SNAP_CLASS = 'mateu-col-snap'
/** oj-table's own selection column. */
export const SELECTOR_PX = 36
/** What the column that names the row keeps of a longer content. */
export const IDENTITY_MIN = 136

const sum = (list) => list.reduce((a, b) => a + b, 0)

/** Adds `extra` px (negative: takes) to the widths, in proportion to `shares`; the sum comes out exact. */
function spread(widths, shares, extra) {
  const total = sum(shares)
  if (!extra || total <= 0) return widths
  let left = extra
  const out = widths.map((w, i) => { const add = Math.floor((extra * shares[i]) / total); left -= add; return w + add })
  const last = shares.reduce((at, s, i) => (s > 0 ? i : at), 0)
  out[last] += left
  return out
}

/** Fills a view: the texts grow to their content, then by their weight; with none, every column in
 *  proportion to its width. */
function fill(sizes, widths, extra) {
  const wanted = sizes.map((s, i) => Math.max(0, s.ideal - widths[i]))
  const step = Math.min(extra, sum(wanted))
  const grown = spread(widths, wanted, step)
  const weights = sizes.map((s) => (s.kind === 'text' || s.kind === 'identity' ? s.weight || 1 : 0))
  return spread(grown, sum(weights) ? weights : grown, extra - step)
}

/** The widths (px) of the scrolling columns in `room` px, and the indexes where each view starts. */
export function columnWidthsIn(sizes, room) {
  const least = sizes.map((s) => (s.kind === 'identity' ? s.ideal : s.min))
  // a long name gives way, down to a floor larger than the other texts', before the table scrolls
  const over = sum(least) - room
  if (over > 0) {
    const give = sizes.map((s, i) => (s.kind === 'identity' ? least[i] - Math.max(s.min, Math.min(s.ideal, IDENTITY_MIN)) : 0))
    if (sum(give) >= over) return { widths: spread(least, give, -over), starts: [] }
  }
  if (over <= 0) return { widths: fill(sizes, least, -over), starts: [] }
  let widths = least.slice()
  const starts = [0]
  let from = 0
  while (from < sizes.length) {
    let to = from
    let used = 0
    while (to < sizes.length && (to === from || used + widths[to] <= room)) used += widths[to++]
    if (to < sizes.length) {
      widths.splice(from, to - from, ...fill(sizes.slice(from, to), widths.slice(from, to), room - used))
      starts.push(to)
      from = to
      continue
    }
    // the last view ends at the table's end, so it begins inside the one before: its columns grow
    // until that point is the start of a column
    const before = sum(widths) - room
    let at = 0
    let j = 0
    while (at < before) at += widths[j++]
    widths = widths.slice(0, from).concat(fill(sizes.slice(from), widths.slice(from), at - before))
    if (from > 0) starts[starts.length - 1] = j
    break
  }
  return { widths, starts }
}

/**
 * The columns as the table paints them at `width` px. `sizes` = id → {kind, min, ideal, weight}
 * (listing.mjs columnFitOf); a table without them, not measured yet or with a width that is not in
 * px is left as it is. `rule` = the px the table draws beside each column, on top of its width.
 */
export function columnsAtWidth(columns, sizes, width, selecting, rule = 0) {
  const cols = columns || []
  if (!sizes || !(width > 0) || !cols.length || cols.some((c) => !sizes[c.id])) return columns
  const of = (c) => (rule ? { ...sizes[c.id], min: sizes[c.id].min + rule, ideal: sizes[c.id].ideal + rule } : sizes[c.id])
  const pinned = cols.filter((c) => c.frozenEdge)
  const free = cols.filter((c) => !c.frozenEdge)
  const room = Math.floor(width) - (selecting ? SELECTOR_PX : 0) - sum(pinned.map((c) => of(c).ideal))
  // no room for a view beside what is pinned: the table's own scroll
  if (!free.length || room < Math.max(...free.map((c) => of(c).min))) return columns
  const { widths, starts } = columnWidthsIn(free.map(of), room)
  const snaps = pinned.some((c) => c.frozenEdge === 'start') ? [] : starts
  return cols.map((c) => {
    const { weight, minWidth, maxWidth, ...rest } = c
    const i = free.indexOf(c)
    const px = (i < 0 ? of(c).ideal : widths[i]) - rule + 'px'
    const def = { ...rest, width: px, minWidth: px }
    if (snaps.indexOf(i) >= 0) def.headerClassName = ((rest.headerClassName || '') + ' ' + SNAP_CLASS).trim()
    return def
  })
}

let last = { key: '', columns: null }
/** columnsAtWidth for a binding: the same array while nothing changed (a new one redraws the table). */
export function listingColumnsAt(listing, width) {
  const l = listing || {}
  const selecting = !!(l.selectionMode && l.selectionMode.row === 'multiple')
  // display="grid" draws a 1px rule per column on top of its width: without room for them the table
  // was some pixels wider than its box, and scrolled sideways
  const rule = l.display === 'grid' ? 1 : 0
  const key = JSON.stringify([l.columns, l.columnFit, width, selecting, rule])
  if (key !== last.key) {
    let columns = columnsAtWidth(l.columns, l.columnFit, width, selecting, rule)
    // only the rules keep it from fitting: a second view for a few px is worse than those px of scroll
    const paged = (cols) => (cols || []).some((c) => String(c.headerClassName || '').includes(SNAP_CLASS))
    if (rule && paged(columns)) {
      const loose = columnsAtWidth(l.columns, l.columnFit, width, selecting)
      if (!paged(loose)) columns = loose
    }
    last = { key, columns }
  }
  return last.columns
}
