/**
 * How the UI's locale writes a date — one rule for the date pickers (apps/vaadin dateLocale.ts,
 * which formats and parses with it) and for the read-only places that show a date: listing cells
 * of a `date` / `dateTime` / `time` column.
 *
 * Order (D/M/Y, M/D/Y, Y/M/D), separator and zero padding come from
 * `Intl.DateTimeFormat(locale).formatToParts`; the year is always written with four digits (an
 * Intl "numeric" year can come out as "27"). A time is the locale's hour:minute, a date-time both.
 */

export type DatePart = 'day' | 'month' | 'year'

export interface DateParts { day: number, month: number, year: number }

export interface DateFormatSpec {
    order: DatePart[]
    separator: string
    padDay: boolean
    padMonth: boolean
}

const specs = new Map<string, DateFormatSpec>()

/** How `locale` writes a numeric date: the order of its parts, the separator and the padding. */
export const dateFormatSpec = (locale: string): DateFormatSpec => {
    const cached = specs.get(locale)
    if (cached) return cached
    let spec: DateFormatSpec = { order: ['month', 'day', 'year'], separator: '/', padDay: false, padMonth: false }
    try {
        // 5 January: a day and month that show whether the locale pads them
        const parts = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' })
            .formatToParts(new Date(Date.UTC(2027, 0, 5)))
        const order = parts.map(p => p.type).filter((t): t is DatePart => t === 'day' || t === 'month' || t === 'year')
        if (order.length === 3 && new Set(order).size === 3) {
            const literal = parts.find(p => p.type === 'literal')?.value.trim() ?? ''
            spec = {
                order,
                // a separator a user can type: "." (de), "-" (nl), "/" … ; "年" or "" → "/"
                separator: /^[./-]$/.test(literal) ? literal : '/',
                padDay: (parts.find(p => p.type === 'day')?.value.length ?? 1) > 1,
                padMonth: (parts.find(p => p.type === 'month')?.value.length ?? 1) > 1,
            }
        }
    } catch {
        // an unknown locale keeps the en-US spec
    }
    specs.set(locale, spec)
    return spec
}

const pad = (n: number, width: number) => String(n).padStart(width, '0')

/** `{year, month (0-based), day}` as `locale` writes it ("15/2/2027" in es-ES, "2/15/2027" in en-US). */
export const formatDateParts = (d: DateParts, locale: string): string => {
    const spec = dateFormatSpec(locale)
    return spec.order.map(part => part === 'year' ? pad(d.year, 4)
        : part === 'month' ? pad(d.month + 1, spec.padMonth ? 2 : 1)
        : pad(d.day, spec.padDay ? 2 : 1)).join(spec.separator)
}

/**
 * A wall-clock time as `locale` writes it ("14:05", "2:05 PM") — no time zone involved. Seconds
 * are written when there are any ("14:05:30"), and a fraction of a second as it came
 * ("14:05:30.25"): a read-only cell never drops what the value says.
 */
export const formatTimeParts = (hour: number, minute: number, locale: string, second = 0, fraction = ''): string => {
    const digits = fraction.replace(/0+$/, '')
    const withSeconds = second > 0 || digits.length > 0
    try {
        const parts = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', ...(withSeconds ? { second: '2-digit' } : {}), timeZone: 'UTC' })
            .formatToParts(new Date(Date.UTC(2027, 0, 5, hour, minute, second)))
        return parts.map(p => p.type === 'second' && digits ? `${p.value}.${digits}` : p.value).join('')
    } catch {
        return `${pad(hour, 2)}:${pad(minute, 2)}` + (withSeconds ? `:${pad(second, 2)}` + (digits ? `.${digits}` : '') : '')
    }
}

/** The zone a date-time names, as a suffix: " UTC" for Z, the offset ("+02:00"), the region. */
export const zoneSuffix = (zone: string | undefined): string => {
    if (!zone) return ''
    const region = /\[([^\]]*)\]$/.exec(zone)?.[1]
    if (region) return ` ${region}`
    if (zone === 'Z') return ' UTC'
    const m = /^([+-])(\d{2}):?(\d{2})?$/.exec(zone)
    return m ? ` ${m[1]}${m[2]}:${m[3] ?? '00'}` : ''
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const ISO_TIME = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/
const ISO_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?((?:Z|[+-]\d{2}:?\d{2})?(?:\[[^\]]*\])?)$/

/**
 * A listing cell of a `date`, `dateTime` or `time` column in the UI's locale: the row carries ISO
 * text ("2026-11-05", "2026-11-05T10:15:30Z", "10:15:30"), read as the wall-clock it names — never
 * shifted to the browser's time zone, the zone it names written after it ("UTC", "+02:00"), and its
 * seconds kept when it has any: a read-only list never drops what the value says. Any other column, and a value that is not ISO text, comes
 * back unchanged.
 */
export const formatTemporalCell = (value: unknown, dataType: string | undefined | null, locale: string): unknown => {
    if (typeof value !== 'string' || !dataType) return value
    const text = value.trim()
    if (dataType === 'date') {
        const m = ISO_DATE.exec(text) ?? ISO_DATE_TIME.exec(text)
        return m ? formatDateParts({ year: +m[1], month: +m[2] - 1, day: +m[3] }, locale) : value
    }
    if (dataType === 'dateTime') {
        const m = ISO_DATE_TIME.exec(text)
        if (m) return formatDateParts({ year: +m[1], month: +m[2] - 1, day: +m[3] }, locale) + ' '
            + formatTimeParts(+m[4], +m[5], locale, +(m[6] ?? 0), m[7] ?? '') + zoneSuffix(m[8])
        const d = ISO_DATE.exec(text)
        return d ? formatDateParts({ year: +d[1], month: +d[2] - 1, day: +d[3] }, locale) : value
    }
    if (dataType === 'time') {
        const m = ISO_TIME.exec(text)
        return m ? formatTimeParts(+m[1], +m[2], locale, +(m[3] ?? 0), m[4] ?? '') : value
    }
    return value
}

/**
 * A text a component shows as it came (a timeline item's timestamp, a notification's time…), written
 * in the UI's locale when it is an ISO date, date-time or time ("2026-12-22T21:50" → "12/22/2026
 * 21:50" in en-US, "22/12/2026 21:50" in es) — so a server that hands over the temporal, instead of
 * formatting it in its own JVM's locale, gets the same writing as the listing next to it. Any other
 * text comes back as it is.
 */
export const formatIsoText = (value: unknown, locale: string): unknown => {
    if (typeof value !== 'string') return value
    const text = value.trim()
    if (ISO_DATE_TIME.test(text)) return formatTemporalCell(text, 'dateTime', locale)
    if (ISO_DATE.test(text)) return formatTemporalCell(text, 'date', locale)
    if (ISO_TIME.test(text)) return formatTemporalCell(text, 'time', locale)
    return value
}

