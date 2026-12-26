/**
 * How a KPI's trend is drawn — the Redwood port of libs/mateu's trendLook.ts, held to the same corpus
 * (conformance/client/kpi-trend.json, test-conformance.mjs): an arrow and a colour only for a REAL
 * trend ("▲ of 5" was a count drawn as growth), lowerIsBetter applied. `delta`: the label is a change
 * by definition (a Stat's or a ComparisonCard's delta); a free-text label (MetricCard's trendLabel)
 * must read as one. (Internal names are prefixed: the AMD bundle shares one scope.)
 */
const TREND_UP_SIGNS = ['+', '▲', '↑']
const TREND_DOWN_SIGNS = ['-', '\u2212', '▼', '↓']
const TREND_SIGNED_CHANGE = /^[+\-\u2212▲▼↑↓]\s*\d/
const TREND_RELATIVE_CHANGE = /\d\s*(%|pp\b|pts?\b|bps\b)/i

/** Whether a KPI's label reads as a change (and not as context: "of 5", "3 open", "this week"). */
export const readsAsChange = (label) => TREND_SIGNED_CHANGE.test(label) || TREND_RELATIVE_CHANGE.test(label)

function trendDirectionOf(trend, label) {
  const declared = typeof trend === 'string' ? trend.trim().toLowerCase() : ''
  if (declared === 'up' || declared === 'down') return declared
  if (declared !== '') return 'none'
  const first = label.charAt(0)
  if (TREND_UP_SIGNS.indexOf(first) >= 0 && TREND_SIGNED_CHANGE.test(label)) return 'up'
  if (TREND_DOWN_SIGNS.indexOf(first) >= 0 && TREND_SIGNED_CHANGE.test(label)) return 'down'
  return 'none'
}

/** {direction: up | down | none, tone: good | bad | neutral} of a KPI's trend. */
export function trendLook(trend, label, lowerIsBetter, delta = false) {
  const text = typeof label === 'string' ? label.trim() : ''
  let direction = trendDirectionOf(trend, text)
  if (direction !== 'none' && !delta && text !== '' && !readsAsChange(text)) direction = 'none'
  if (direction === 'none') return { direction, tone: 'neutral' }
  const good = lowerIsBetter === true ? 'down' : 'up'
  return { direction, tone: direction === good ? 'good' : 'bad' }
}

/** The arrow a direction is drawn with. */
export const trendArrow = (direction) => (direction === 'up' ? '▲' : direction === 'down' ? '▼' : '')
