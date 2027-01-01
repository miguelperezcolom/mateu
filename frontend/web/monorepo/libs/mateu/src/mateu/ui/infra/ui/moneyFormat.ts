/**
 * How the web renderers write an amount of money — ONE rule, so a listing cell, a read-only field,
 * a group total and a ledger line never disagree.
 *
 * - An `Amount` (a value carrying its own `locale` and `currency`) is written in ITS locale and
 *   currency: "€89.50", "89,50 €".
 * - A bare number declared money (stereotype / dataType `money`) gets two decimals, grouped the way
 *   the UI's LOCALE groups them: the app's (`AppDto.locale`, mirrored on `<html lang>` by
 *   `applyUiLanguage`), else the browser's — "1,234.50" in an English app, "1.234,50" in a German one.
 *
 * It used to be hard-wired to de-DE, so an English app showed "1.234,50".
 */

/** The UI's locale: the page's language (the app's, see applyUiLanguage), else the browser's, else English. */
export const uiLocale = (): string =>
    (typeof document !== 'undefined' && document.documentElement?.lang)
    || (typeof navigator !== 'undefined' && navigator.language)
    || 'en'

const formatters = new Map<string, Intl.NumberFormat>()

const twoDecimals = (locale: string): Intl.NumberFormat => {
    let formatter = formatters.get(locale)
    if (!formatter) {
        try {
            formatter = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        } catch {
            // a malformed language tag (a server locale such as "en_GB") must not break a page
            formatter = new Intl.NumberFormat(locale.replace(/_/g, '-').split('@')[0] || 'en', {
                minimumFractionDigits: 2, maximumFractionDigits: 2,
            })
        }
        formatters.set(locale, formatter)
    }
    return formatter
}

/** A money number with two decimals in the given locale (default: the UI's). Not a finite number → ''. */
export const formatMoneyNumber = (value: number, locale: string = uiLocale()): string => {
    if (!Number.isFinite(value)) return ''
    try {
        return twoDecimals(locale).format(value)
    } catch {
        return twoDecimals('en').format(value)
    }
}

/** An `Amount` on the wire: a value with its own locale and currency. */
export interface AmountLike {
    value: number | string
    locale?: string
    currency?: string
}

export const isAmount = (v: unknown): v is AmountLike =>
    !!v && typeof v === 'object' && 'value' in (v as Record<string, unknown>)

/**
 * Any money value as text: an Amount in its own locale/currency (its locale alone, or its currency
 * alone, still win over the UI's), a number or numeric string with two decimals in the UI's locale.
 * Non-numeric input comes back as-is; null/undefined as ''.
 */
export const formatMoneyValue = (raw: unknown, locale: string = uiLocale()): string => {
    const amount = isAmount(raw) ? raw : undefined
    const value = amount ? amount.value : raw
    if (value === null || value === undefined || value === '') return value == null ? '' : String(value)
    const num = typeof value === 'number' ? value : parseFloat(String(value))
    if (isNaN(num)) return String(value)
    const own = amount?.locale || locale
    if (amount?.currency) {
        try {
            return new Intl.NumberFormat(own, { style: 'currency', currency: amount.currency }).format(num)
        } catch {
            // an unknown currency code: the number, then the code
            return `${formatMoneyNumber(num, own)} ${amount.currency}`
        }
    }
    return formatMoneyNumber(num, own)
}

/** The decimal mark amounts are written with in `locale`: a comma or a point. */
export const decimalMark = (locale: string): ',' | '.' =>
    formatMoneyNumber(1.5, locale).includes(',') ? ',' : '.'

/** The amount as a money input shows it WHILE it is edited: every digit it has, nothing grouped. */
export const moneyEditText = (value: unknown, locale: string = uiLocale()): string => {
    if (value === null || value === undefined || value === '') return ''
    const num = Number(value)
    return Number.isFinite(num) ? String(num).replace('.', decimalMark(locale)) : ''
}

/** How `locale` groups an amount: the mark between groups, and the size of the groups above the last. */
const groupingOf = (locale: string): { mark: string, upper: number } => {
    const [, mark = '', upper = ''] = /(\D)(\d+)\D\d{3}\D\d+$/.exec(formatMoneyNumber(123456789, locale)) ?? []
    return { mark, upper: upper.length === 2 ? 2 : 3 }
}

/** The ways `currency` is written beside an amount ("€", "EUR", "US$", "kr"). */
const currencyMarks = (currency: string, locale: string): string[] => {
    const marks = [currency]
    for (const own of [locale, 'en']) {
        for (const currencyDisplay of ['symbol', 'narrowSymbol'] as const) {
            try {
                const parts = new Intl.NumberFormat(own, { style: 'currency', currency, currencyDisplay }).formatToParts(1)
                marks.push(parts.find((p) => p.type === 'currency')?.value ?? currency)
            } catch {
                // a malformed locale or currency code: the code alone
            }
        }
    }
    return marks.map((m) => m.toLowerCase())
}

/** Without the currency before or after it; null when it is not the field's (dollars in a field of euros). */
const withoutCurrency = (text: string, locale: string, currency?: string): string | null => {
    const [, sign, before, amount, after] = /^([+-]?)\s?([^\d.,'+-]*)([^\p{L}\p{Sc}]*)(.*)$/u.exec(text) ?? []
    if (amount === undefined) return null
    const marks = [before.trim(), after.trim()].filter((m) => m !== '')
    if (marks.length > 1) return null
    if (marks.length === 1) {
        const known = currency
            ? currencyMarks(currency, locale).includes(marks[0].toLowerCase())
            : /^([A-Z]{0,3}\p{Sc}|[A-Z]{3})$/u.test(marks[0])
        if (!known) return null
    }
    return sign && /^\s?[+-]/.test(amount) ? null : sign + amount.trim()
}

/**
 * The number typed (or pasted) into a money input; null when blank or when it cannot be read as ONE
 * amount — never a guess: "12.3.4", "1,23,4" or "12.50x" are not amounts.
 *
 * Both notations are understood — "1,234.50" and "1.234,50", the last mark being the decimals' — and
 * groups may also be separated by spaces or apostrophes, but they must be groups: three digits (two in
 * the locales that write 12,34,567). With one mark only it is the decimals', except where the locale
 * groups with it and it stands before exactly three digits: "1,234" is one thousand… in English, and
 * 1.234 in Spanish. The currency may stand beside the amount when it is `currency` (any, when the
 * field has none).
 */
export const parseMoneyText = (text: string, locale: string = uiLocale(), currency?: string): number | null => {
    const typed = text.replace(/[\u200e\u200f\u061c]/g, '').replace(/\u2212/g, '-').replace(/’/g, "'").replace(/\s+/g, ' ').trim()
    const amount = typed && withoutCurrency(typed, locale, currency)
    if (!amount) return null
    const [, sign, body] = /^([+-]?) ?(.*)$/.exec(amount) as RegExpExecArray
    if (!/^[\d.,' ]*\d[\d.,' ]*$/.test(body)) return null
    const own = decimalMark(locale)
    const grouping = groupingOf(locale)

    const last = Math.max(body.lastIndexOf(','), body.lastIndexOf('.'))
    const mark = body[last]
    const otherMark = [...body].some((c) => /[^\d]/.test(c) && c !== mark)
    const once = last >= 0 && body.indexOf(mark) === last
    const decimalsAt = !once || (!otherMark && mark !== own && /^[1-9]\d{0,2}[.,]\d{3}$/.test(body)) ? -1 : last
    const whole = decimalsAt < 0 ? body : body.slice(0, decimalsAt)
    const decimals = decimalsAt < 0 ? '' : body.slice(decimalsAt + 1)
    if (/\D/.test(decimals)) return null
    // the other notation's decimals, three or more of them after an ungrouped number: more likely a
    // group with a digit too many or too few ("12,3456", "1234,567" in English) than a fraction
    if (decimalsAt >= 0 && mark !== own && decimals.length > 2 && !/^0*$/.test(whole) && !/[.,]/.test(whole)) return null

    const separator = /\D/.exec(whole)?.[0]
    if (separator) {
        const s = `\\${separator}`
        const thousands = new RegExp(`^[1-9]\\d{0,2}(${s}\\d{3})+$`)
        const lakhs = new RegExp(`^[1-9]\\d?(${s}\\d{2})*${s}\\d{3}$`)
        if (!thousands.test(whole) && !(grouping.upper === 2 && separator === grouping.mark && lakhs.test(whole))) return null
    }
    const num = Number(`${sign}${whole.replace(/\D/g, '') || '0'}.${decimals || '0'}`)
    // beyond this a number no longer holds every digit: another amount would be kept
    return Number.isSafeInteger(Math.trunc(num)) ? num : null
}
