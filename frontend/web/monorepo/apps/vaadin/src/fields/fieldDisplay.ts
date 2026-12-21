/**
 * How a read-only field shows its value — the pure part of mateu-field's plain-text, property-row
 * and read-only money renderings, which used to repeat the same unwrap/format logic inline.
 */

import { formatMoneyValue, isAmount } from '@infra/ui/moneyFormat.ts'
import { formatTemporalCell } from '@infra/ui/dateFormat.ts'
import { uiLocale } from '@infra/ui/uiLocale.ts'
export type { AmountLike } from '@infra/ui/moneyFormat.ts'

/**
 * A money amount as text: in its own locale/currency when it carries them, else with two decimals
 * grouped the way the UI's locale groups them (the app's, else the browser's — see moneyFormat).
 * Non-numeric input comes back as-is.
 */
export const formatMoney = (raw: unknown): string => formatMoneyValue(raw)

type OptionNode = { value?: unknown, label?: unknown, children?: unknown }

/**
 * The LABEL of the option `value` names (a select / radio / enum field read-only), else undefined.
 * Options nest (a treeSelect's `children`): the option is looked for at every level.
 */
export const optionLabel = (options: unknown, value: unknown): string | undefined => {
    if (!Array.isArray(options) || value === null || value === undefined || value === '') return undefined
    for (const o of options as OptionNode[]) {
        if (!o) continue
        if (o.value == value && o.label !== null && o.label !== undefined) return String(o.label)
        const nested = optionLabel(o.children, value)
        if (nested !== undefined) return nested
    }
    return undefined
}

const text = (v: unknown): string | undefined =>
    typeof v === 'string' && v !== '' ? v : typeof v === 'number' ? String(v) : undefined

/** A range value ({from, to}, also {min, max} / {start, end}) as its two ends, else undefined. */
const rangeEnds = (v: object): [unknown, unknown] | undefined => {
    const o = v as Record<string, unknown>
    for (const [a, b] of [['from', 'to'], ['min', 'max'], ['start', 'end']]) {
        if (a in o || b in o) return [o[a], o[b]]
    }
    return undefined
}

/**
 * The human text of a value a read-only field cannot print as is — never "[object Object]":
 * a list (multiSelect, files…) as its items' texts joined by commas, each option's LABEL; a range
 * (dateRange, range / numberRange: {from, to}) as "from – to", dates in the UI's locale; a file
 * ({id, name}) as its name; anything else carrying a label/name/title/value as that. A plain value
 * comes back as it is.
 */
export const humanValue = (v: unknown, field: { dataType?: string, options?: unknown } | undefined): unknown => {
    if (Array.isArray(v)) {
        return v.filter(item => item !== null && item !== undefined && item !== '')
            .map(item => String(humanValue(item, field) ?? '')).filter(Boolean).join(', ')
    }
    if (v && typeof v === 'object') {
        const ends = rangeEnds(v)
        if (ends) {
            const endType = field?.dataType === 'dateRange' ? 'date' : field?.dataType === 'dateTimeRange' ? 'dateTime' : undefined
            const end = (e: unknown) => e === null || e === undefined || e === ''
                ? '…' : String(formatTemporalCell(e, endType, uiLocale()))
            return `${end(ends[0])} – ${end(ends[1])}`
        }
        const o = v as Record<string, unknown>
        return text(o.label) ?? text(o.name) ?? text(o.fileName) ?? text(o.title) ?? text(o.value) ?? text(o.id) ?? ''
    }
    return optionLabel(field?.options, v) ?? v
}

/** `{value: label}` of a field's options — what a status chip reads its label from. */
export const optionLabels = (options: unknown): Record<string, string> | undefined => {
    if (!Array.isArray(options) || options.length === 0) return undefined
    const labels: Record<string, string> = {}
    for (const o of options as { value?: unknown, label?: unknown }[]) if (o && o.value !== undefined && o.value !== null && o.label != null) labels[String(o.value)] = String(o.label)
    return labels
}

/**
 * The text a read-only field shows for `raw`, as a reflected Java form shows it: an amount of money
 * (dataType or stereotype money) formatted in the UI's locale ("249.00"), the option's LABEL for a
 * field with options ("Available", not AVAILABLE), else the value. A definition-only YAML page
 * reads its values from a REST source, so they arrive raw and this is where they become readable.
 */
export const readOnlyText = (raw: unknown, field: { dataType?: string, stereotype?: string, options?: unknown } | undefined): unknown => {
    let v: unknown = raw
    if (v && typeof v === 'object' && 'value' in v && !isAmount(v)) v = (v as { value: unknown }).value
    const money = field?.dataType === 'money' || field?.stereotype === 'money'
    if (money && v !== null && v !== undefined && v !== '') return formatMoney(v)
    if (isAmount(v)) v = (v as { value: unknown }).value
    // a list, a range, a file: its human text (labels, "from – to", names) — never "[object Object]"
    if (v && typeof v === 'object') return humanValue(v, field)
    // a date / date-time / time reads in the UI's locale, like the listing column next to it
    return optionLabel(field?.options, v) ?? formatTemporalCell(v, field?.dataType, uiLocale())
}

export interface DisplayedValue {
    /** A boolean is drawn as an icon, not as text. */
    isBool: boolean
    /** For a boolean: whether it is on. */
    checked: boolean
    isMoney: boolean
    hasValue: boolean
    /** The text to show: the formatted value, or an em dash when there is none. */
    display: string
}

/**
 * The value a read-only field displays: an `Amount`/`{value}` unwrapped, booleans recognised (by
 * data type or by value), money formatted, and an em dash for "no value".
 */
export const displayedValue = (raw: unknown, dataType?: string, stereotype?: string, options?: unknown): DisplayedValue => {
    let v: unknown = raw
    const amount = isAmount(v) ? v : undefined
    // (whatever it holds: an amount of 0 is falsy, and left wrapped it was printed as "[object Object]")
    if (amount) v = amount.value
    const isBool = dataType === 'bool' || v === true || v === false
    // money is said either way: dataType money (an Amount, or a number in plain-text context) or
    // the money stereotype on a plain number (a read-only view of an editable money field)
    const isMoney = dataType === 'money' || stereotype === 'money'
    const hasValue = v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)
    // a list, a range, a file: its human text, never "[object Object]"
    let display = hasValue ? (String(v && typeof v === 'object' && !amount ? humanValue(v, { dataType, options }) : v) || '—') : '—'
    if (isMoney && hasValue) {
        const num = typeof v === 'number' ? v : parseFloat(String(v))
        if (!isNaN(num)) display = formatMoney(amount ? { ...amount, value: num } : num)
    } else if (hasValue) {
        // a select / radio read-only: its option's label, not the code
        display = optionLabel(options, v) ?? display
    }
    return { isBool, checked: v === true || v === 'true', isMoney, hasValue, display }
}
