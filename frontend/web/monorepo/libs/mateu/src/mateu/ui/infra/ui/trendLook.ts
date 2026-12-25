/**
 * How a KPI's trend is drawn — MetricCard (trend, trendLabel, lowerIsBetter), Stat (trend, delta,
 * lowerIsBetter) and ComparisonCard (trend, delta, lowerIsBetter): an arrow and a colour only for a
 * REAL trend. "▲ of 5" was drawn in green because a template said `up` next to a count. Held to
 * conformance/client/kpi-trend.json — the reference; Redwood (`poc/core/trendLook.mjs`), React Native
 * (through `src/shared/mateuLib.ts`) and IntelliJ (`TrendLook.kt`) run the same file.
 *
 * Platform-neutral on purpose (no DOM, no alias imports): the React Native core imports it as it is.
 */

export type TrendDirection = 'up' | 'down' | 'none'
export type TrendTone = 'good' | 'bad' | 'neutral'

export interface TrendLook {
    direction: TrendDirection
    tone: TrendTone
}

const UP_SIGNS = ['+', '▲', '↑']
const DOWN_SIGNS = ['-', '\u2212', '▼', '↓']
/** A sign then a digit: "+12%", "-3 vs yesterday", "▲ 4". */
const SIGNED_CHANGE = /^[+\-\u2212▲▼↑↓]\s*\d/
/** A number then a percent sign or points: "12% vs last week", "3 pp". */
const RELATIVE_CHANGE = /\d\s*(%|pp\b|pts?\b|bps\b)/i

/** Whether a KPI's label reads as a change (and not as context: "of 5", "3 open", "this week"). */
export const readsAsChange = (label: string): boolean => SIGNED_CHANGE.test(label) || RELATIVE_CHANGE.test(label)

const directionOf = (trend: unknown, label: string): TrendDirection => {
    const declared = typeof trend === 'string' ? trend.trim().toLowerCase() : ''
    if (declared === 'up' || declared === 'down') return declared
    if (declared !== '') return 'none'
    // no trend: a signed label says which way it went
    const first = label.charAt(0)
    if (UP_SIGNS.includes(first) && SIGNED_CHANGE.test(label)) return 'up'
    if (DOWN_SIGNS.includes(first) && SIGNED_CHANGE.test(label)) return 'down'
    return 'none'
}

/**
 * The arrow's direction and the colour's meaning of a KPI's trend. `delta`: the label is a change by
 * definition (a Stat's or a ComparisonCard's delta); a free-text label (MetricCard's trendLabel) must
 * read as one, else it is context ("of 5") and there is no trend.
 */
export function trendLook(trend: unknown, label: unknown, lowerIsBetter: unknown, delta = false): TrendLook {
    const text = typeof label === 'string' ? label.trim() : ''
    let direction = directionOf(trend, text)
    // a label that is context, not a change, is not a trend: no arrow, no colour
    if (direction !== 'none' && !delta && text !== '' && !readsAsChange(text)) direction = 'none'
    if (direction === 'none') return { direction, tone: 'neutral' }
    const good = lowerIsBetter === true ? 'down' : 'up'
    return { direction, tone: direction === good ? 'good' : 'bad' }
}

/** The arrow a direction is drawn with. */
export const trendArrow = (direction: TrendDirection): string =>
    direction === 'up' ? '▲' : direction === 'down' ? '▼' : ''
