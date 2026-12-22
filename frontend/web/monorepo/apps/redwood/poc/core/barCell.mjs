/**
 * A `bar` listing cell (GridColumn dataType `bar`; the row's value is a Bar {start, length, scale,
 * tone, label}) — the Redwood port of libs/mateu's barCell.ts, held to the same corpus
 * (conformance/client/bar-cells.json, test-conformance.mjs). VB's CSP-safe templates cannot compute,
 * so `barCellRows` precomputes each cell: <id>__barCell = {label, cls, style}.
 */
const BAR_TONES = ['success', 'warning', 'danger', 'info', 'neutral']
const BAR_MIN_WIDTH = 0.5

function barFinite(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}
const barRound2 = (n) => Math.round(n * 100) / 100
const barClamp = (n) => Math.min(100, Math.max(0, n))
const barWritten = (n) => String(barRound2(n))

function barToneOf(tone) {
  if (typeof tone !== 'string') return null
  const t = tone.trim().toLowerCase()
  const normalized = t === 'error' ? 'danger' : t
  return BAR_TONES.indexOf(normalized) >= 0 ? normalized : null
}

/** {left, width, tone, label} of a bar value, or null when it is not one (the cell stays empty). */
export function barGeometry(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const length = barFinite(value.length)
  if (length === null) return null
  const start = barFinite(value.start) ?? 0
  const declaredScale = barFinite(value.scale)
  const scale = declaredScale !== null && declaredScale > 0 ? declaredScale : 100
  let left = barClamp(start / scale * 100)
  const right = barClamp((start + length) / scale * 100)
  let width = right - left
  if (width < BAR_MIN_WIDTH) {
    width = BAR_MIN_WIDTH
    if (left + width > 100) left = 100 - width
  }
  const label = typeof value.label === 'string' && value.label.trim() !== ''
    ? value.label
    : `${barWritten(start)} – ${barWritten(start + length)} / ${barWritten(scale)}`
  return { left: barRound2(left), width: barRound2(width), tone: barToneOf(value.tone), label }
}

export const BAR_CELL_SUFFIX = '__barCell'

/** The ids of the bar columns. */
export const barColumnIds = (columns) => (columns || [])
  .map((col) => col.metadata || col)
  .filter((c) => c && c.dataType === 'bar')
  .map((c) => c.id)

/** What the cellBar template paints, per bar cell: the block's class (its tone) and position. */
export function barCellOf(value) {
  const bar = barGeometry(value)
  if (!bar) return { label: '', cls: 'mateu-bar-block mateu-bar-none', style: { display: 'none' } }
  return {
    label: bar.label,
    cls: 'mateu-bar-block' + (bar.tone ? ' mateu-bar-tone-' + bar.tone : ''),
    style: { left: bar.left + '%', width: bar.width + '%' },
  }
}

/** Rows with bar columns: each gets <id>__barCell; the row's own value stays as it came. */
export function barCellRows(rows, columns) {
  const ids = barColumnIds(columns)
  if (!ids.length) return rows
  return rows.map((row) => {
    const out = { ...row }
    for (const id of ids) out[id + BAR_CELL_SUFFIX] = barCellOf(row[id])
    return out
  })
}
