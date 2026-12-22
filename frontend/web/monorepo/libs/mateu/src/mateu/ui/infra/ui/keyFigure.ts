import { formatTemporalCell } from './dateFormat.ts'
import { formatMoneyValue, uiLocale } from './moneyFormat.ts'

/** What the server says about a page's key figure (`KPIDto`), its texts already interpolated. */
export interface KeyFigure {
    text?: string | null
    /** `date`, `dateTime`, `time` or `money`; none for a text to show as it comes */
    dataType?: string | null
    /** the amount's own locale, when it has one */
    locale?: string | null
}

const MONEY = /^(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)(?:\s+([A-Z]{3}))?$/
const LOCALE = /^[a-z]{2,3}(?:[-_][A-Za-z0-9]+)*$/

/**
 * A key figure as the UI's locale writes it: the rule of a listing's cells, so the balance in the
 * header and the one in the table below read the same. The text carries the plain value: an ISO date,
 * or a number with its currency ("1552.0 EUR"). Anything else comes back unchanged. The same cases
 * run in every renderer (conformance/client/key-figures.json).
 */
export const keyFigureText = (figure: KeyFigure, locale: string = uiLocale()): string => {
    const text = figure.text ?? ''
    if (figure.dataType === 'money') {
        const amount = MONEY.exec(text.trim())
        if (!amount) return text
        const own = figure.locale && LOCALE.test(figure.locale) ? figure.locale : locale
        return formatMoneyValue({ value: Number(amount[1]), currency: amount[2], locale: own })
    }
    return String(formatTemporalCell(text, figure.dataType, locale))
}
