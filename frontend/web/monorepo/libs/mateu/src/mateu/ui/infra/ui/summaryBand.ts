import { formatMoneyNumber, uiLocale } from './moneyFormat.ts'
import { normalizeTone, type Tone } from './toneRules.ts'
import type { ListingSummaryBand, SummaryValue } from '@mateu/shared/apiClients/dtos/ListingData.ts'

/**
 * The always-visible summary band of a listing (wave 1 §3): `ListingData.summary` of the search
 * answer, one line per key (`EUR  Amount 12.50 · Invoice 2`), drawn above the grid — or below it with
 * `Crud.summaryPosition: "bottom"`. It travels with every search, so it follows the filters and is
 * replaced (or gone) on each one. Pure: what to draw; each renderer styles it.
 */

/** The placeholder of a value the summary has none for. */
export const NO_SUMMARY_VALUE = '—'

/** A value's text: money with the UI's money format, integer without decimals, number as the locale writes it. */
export function summaryValueText(value: Pick<SummaryValue, 'value' | 'dataType'>, locale: string = uiLocale()): string {
    const v = value.value
    if (v === null || v === undefined || typeof v !== 'number' || Number.isNaN(v)) return NO_SUMMARY_VALUE
    if (value.dataType === 'money') return formatMoneyNumber(v, locale)
    if (value.dataType === 'integer') return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(v))
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(v)
}

export interface SummaryCell {
    label: string
    text: string
    tone: Tone | null
}

export interface SummaryRow {
    /** the line's label (e.g. the currency); absent = the single totals line */
    label?: string
    values: SummaryCell[]
}

/** The lines to draw, or [] (no band). */
export function summaryRows(summary: ListingSummaryBand | null | undefined, locale: string = uiLocale()): SummaryRow[] {
    return (summary?.lines ?? [])
        .filter(line => line && (line.values?.length ?? 0) > 0)
        .map(line => {
            const label = line.label != null && String(line.label).trim() !== '' ? String(line.label) : undefined
            return {
                ...(label !== undefined ? { label } : {}),
                values: line.values.map(v => ({ label: v.label ?? '', text: summaryValueText(v, locale), tone: normalizeTone(v.tone) })),
            }
        })
}

/** The plain text of a line (its accessible reading): `EUR Amount 12.50 · Invoice 2`. */
export const summaryRowText = (row: SummaryRow): string =>
    [row.label, row.values.map(v => `${v.label} ${v.text}`.trim()).join(' · ')].filter(Boolean).join(' ')
