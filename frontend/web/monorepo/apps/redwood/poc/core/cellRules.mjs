import { evaluateExpression } from '../rules.mjs'
import { moneyText } from '../i18n.mjs'
// Part of the Redwood core (reduceContexts.mjs re-exports every piece): listing cells by VALUE and
// by RULE (back-office wave 1 §2) and the listing's summary band (§3). The same contract as
// libs/mateu (the reference), pinned by conformance/client/tone-rules.json and group-span.json
// (run by test-conformance.mjs):
//  - CELL TONE: the first `column.toneWhen` rule whose expression holds for the row (evaluated by
//    rules.mjs evaluateExpression with the row in scope as `row`; what fails to evaluate does not
//    hold), else `column.tones[key]`, else none.
//  - ROW TONE: the first `listing.rowToneWhen` rule that holds, else the @RowStatus field's value.
//  - CELL ICON: `column.icons[key]` → {icon, tone, label}; label = entry's, valueLabels', the key.
//  - SPAN GROUPING (groupDisplay "span"): no heading rows; on a row that does not start a group
//    the `groupColumns` cells are blank, and a group's first row carries a stronger top rule.
// Everything is PRECOMPUTED here (the VB template evaluator cannot branch: CSP).

const CELL_RULE_TONES = { success: 1, warning: 1, danger: 1, info: 1, neutral: 1 }

/** A tone as the wire may spell it → success|warning|danger|info|neutral, else null. */
export function normalizeTone(tone) {
  if (tone == null) return null
  const t = String(tone).trim().toLowerCase()
  const n = t === 'error' ? 'danger' : t
  return CELL_RULE_TONES[n] ? n : null
}

/** The KEY of a cell value: null/missing → null; booleans "true"/"false"; numbers their decimal text. */
export function cellKeyOf(value) {
  if (value == null) return null
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null
  if (typeof value === 'string') return value
  return null
}

/** The first rule of `rules` ({expression, tone}) that holds for the row → its tone (normalised), else undefined. */
function ruleToneOf(rules, row) {
  for (const r of Array.isArray(rules) ? rules : []) {
    if (!r || !r.expression) continue
    let holds = false
    try { holds = !!evaluateExpression(String(r.expression), { row: row || {} }) } catch (e) { holds = false }
    if (holds) return normalizeTone(r.tone)
  }
  return undefined
}

/** The tone of a cell (column metadata, the row as it arrived), or null. */
export function cellToneOf(column, row) {
  const c = column || {}
  const ruled = ruleToneOf(c.toneWhen, row)
  if (ruled !== undefined) return ruled
  const key = cellKeyOf(row ? row[c.id] : undefined)
  if (key == null || !c.tones) return null
  return normalizeTone(c.tones[key])
}

/** The tone of a whole row (the listing's metadata, the row), or null. */
export function rowToneByRulesOf(listing, row) {
  const md = listing || {}
  const ruled = ruleToneOf(md.rowToneWhen, row)
  if (ruled !== undefined) return ruled
  if (!md.rowStatusField || !row) return null
  let v = row[md.rowStatusField]
  if (v && typeof v === 'object') v = v.type
  return normalizeTone(v)
}

/** The icon a cell draws by its value: {icon, tone, label} or null (the cell as before). */
export function cellIconOf(column, row) {
  const c = column || {}
  if (!c.icons || typeof c.icons !== 'object') return null
  const key = cellKeyOf(row ? row[c.id] : undefined)
  if (key == null) return null
  const entry = c.icons[key]
  if (!entry || !entry.icon) return null
  const labels = c.valueLabels || {}
  const label = entry.label != null && String(entry.label) !== '' ? String(entry.label)
    : labels[key] != null && String(labels[key]) !== '' ? String(labels[key]) : key
  return { icon: entry.icon, tone: normalizeTone(entry.tone), label }
}

/** The group key of a row (span grouping): the groupBy value as text, '' for null/missing. */
const spanKeyOf = (row, groupBy) => {
  const v = row ? row[groupBy] : undefined
  return v == null ? '' : String(v)
}

/** Per row: {start, blank} — `blank` lists the groupColumns drawn blank (in groupColumns order). */
export function groupSpanMarksOf(rows, groupBy, groupColumns) {
  const cols = Array.isArray(groupColumns) ? groupColumns : []
  let last
  return (rows || []).map((row, i) => {
    const key = spanKeyOf(row, groupBy)
    const start = i === 0 || key !== last
    last = key
    return { start, blank: start ? [] : cols.slice() }
  })
}

/** Whether a listing groups by span (no heading rows). */
export const isSpanGrouping = (md) => !!md && md.groupDisplay === 'span' && !!md.groupBy

/** The class a TONED cell's text gets (app.css: the tone's colour, the text stays as it is). */
export const cellToneClassOf = (tone) => (tone ? 'mateu-cell-tone mateu-cell-tone-' + tone : '')
/** The class an ICON gets in its tone (app.css). */
export const cellIconToneClassOf = (tone) => (tone ? 'mateu-cell-icon-tone-' + tone : '')

// ── summary band (ListingData.summary) ──────────────────────────────────────────────────────────

/** A summary value as text: money by the UI's money rule, integer without decimals, number as usual; absent → '—'. */
export function summaryValueText(value, dataType, locale) {
  if (value === null || value === undefined || value === '') return '—'
  if (dataType === 'money') return moneyText(value, locale) || '—'
  const n = typeof value === 'number' ? value : parseFloat(String(value))
  if (!Number.isFinite(n)) return String(value)
  let fmt
  try { fmt = new Intl.NumberFormat(locale || undefined, dataType === 'integer' ? { maximumFractionDigits: 0 } : { maximumFractionDigits: 2 }) } catch (e) {
    fmt = new Intl.NumberFormat('en', dataType === 'integer' ? { maximumFractionDigits: 0 } : { maximumFractionDigits: 2 })
  }
  return fmt.format(dataType === 'integer' ? Math.round(n) : n)
}

/**
 * The summary band a search answered (`data[<crud>].summary`), as the template paints it:
 * {lines: [{key, label, hasLabel, values: [{key, label, text, cls}]}]} — or null when there is none
 * (the band is not drawn). The values keep their wire order; a toned value gets the cell tone class.
 */
export function summaryBandOf(summary, locale) {
  const lines = summary && Array.isArray(summary.lines) ? summary.lines : []
  const out = lines.map((line, i) => {
    const label = line && line.label != null ? String(line.label) : ''
    const values = (line && Array.isArray(line.values) ? line.values : []).map((v, j) => ({
      key: 'v' + j,
      label: String((v && v.label) || ''),
      text: summaryValueText(v ? v.value : undefined, v && v.dataType, locale),
      cls: 'mateu-summary-value' + (normalizeTone(v && v.tone) ? ' ' + cellToneClassOf(normalizeTone(v.tone)) : ''),
    }))
    return { key: 'l' + i, label, hasLabel: label.trim() !== '', values }
  }).filter((l) => l.values.length || l.hasLabel)
  return out.length ? { lines: out } : null
}
