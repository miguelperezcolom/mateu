/**
 * The columns of a planning board: days, or — with `slotMinutes` — pieces of the hours of a day. Pure,
 * shared by every renderer. A position counts columns from the left and can fall inside one (08:10 in a
 * board of half hours); `end` is the position of a block's last column, so its width is end - start + 1
 * in both. Dates are local and read as they are written: no time zones, no daylight saving.
 */
export interface PlanningWindow {
    from?: string | null
    to?: string | null
    slotMinutes?: number | null
    dayStart?: string | null
    dayEnd?: string | null
}

export interface PlanningAxis {
    count: number
    byHours: boolean
    /** Columns of a day, and the days there are. */
    perDay: number
    days: Date[]
    startOf(value: string): number
    endOf(value: string): number
    /** What a block that starts (ends) at this position says: an ISO day, or an ISO local date and time. */
    startAt(position: number): string
    endAt(position: number): string
    /** The same, for a person. */
    text(value: string, locale?: string): string
    /** Where this moment is, or undefined when it is not in view. */
    now(at: Date): number | undefined
    /** The hours to write over the columns, and how many columns each one takes. */
    hours: { minutes: number, span: number }[]
}

const pad = (n: number) => String(n).padStart(2, '0')
const dayOf = (value: string) => new Date(value.slice(0, 10) + 'T00:00:00')
const isoDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const plusDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 86400000)
const minutesOf = (time: string | null | undefined, otherwise: number) => {
    const match = /(\d{1,2}):(\d{2})/.exec(time ?? '')
    return match ? Number(match[1]) * 60 + Number(match[2]) : otherwise
}

/** The axis of a board; its window is what it says, or the one its blocks need. Undefined: nothing to show. */
export const planningAxis = (window: PlanningWindow, blocks: { start?: string | null, end?: string | null }[]): PlanningAxis | undefined => {
    const said = blocks.flatMap(block => [block.start, block.end]).filter((value): value is string => !!value).map(value => value.slice(0, 10)).sort((a, b) => a.localeCompare(b))
    const both = window.from && window.to
    const first = both ? window.from! : window.slotMinutes ? window.from ?? window.to ?? said[0] : said[0]
    const last = both ? window.to! : window.slotMinutes && (window.from || window.to) ? first : said[said.length - 1]
    if (!first || !last) return undefined
    const from = dayOf(first)
    const dayCount = daysBetween(from, dayOf(last)) + 1
    if (!(dayCount > 0)) return undefined
    const days = Array.from({ length: dayCount }, (_, i) => plusDays(from, i))
    const dayAt = (position: number) => isoDay(plusDays(from, position))

    const slot = window.slotMinutes ?? 0
    if (!(slot > 0)) return {
        count: dayCount, byHours: false, perDay: 1, days, hours: [],
        startOf: value => daysBetween(from, dayOf(value)),
        endOf: value => daysBetween(from, dayOf(value)),
        startAt: dayAt,
        endAt: dayAt,
        text: (value, locale) => dayOf(value).toLocaleDateString(locale),
        now: at => {
            const day = daysBetween(from, new Date(at.getFullYear(), at.getMonth(), at.getDate()))
            return day >= 0 && day < dayCount ? day + .5 : undefined
        },
    }

    const open = minutesOf(window.dayStart, 0)
    const close = Math.max(open + slot, minutesOf(window.dayEnd, 1440) || 1440)
    const perDay = Math.ceil((close - open) / slot)
    const count = perDay * dayCount
    /** In a board of several days, what falls in the hours that are not shown goes to their edge. */
    const place = (day: number, minutes: number) =>
        day * perDay + (dayCount > 1 ? Math.min(perDay, Math.max(0, (minutes - open) / slot)) : (minutes - open) / slot)
    const of = (value: string, otherwise: number) => place(daysBetween(from, dayOf(value)), minutesOf(value.slice(10), otherwise))
    const at = (position: number, day: number) => {
        const minutes = Math.round(open + (position - day * perDay) * slot)
        return `${dayAt(day + Math.floor(minutes / 1440))}T${pad(Math.floor(((minutes % 1440) + 1440) % 1440 / 60))}:${pad(((minutes % 60) + 60) % 60)}`
    }
    const dayIn = (column: number) => dayCount > 1 ? Math.min(dayCount - 1, Math.max(0, Math.floor(column / perDay))) : 0
    const hours: { minutes: number, span: number }[] = []
    for (let i = 0; i < perDay; i++) {
        const minutes = open + i * slot
        const previous = hours[hours.length - 1]
        if (previous && Math.floor(previous.minutes / 60) === Math.floor(minutes / 60)) previous.span++
        else hours.push({ minutes, span: 1 })
    }
    return {
        count, byHours: true, perDay, days, hours,
        startOf: value => of(value, 0),
        endOf: value => of(value, 1440) - 1,
        startAt: position => at(position, dayIn(position)),
        // the end of a day is its last hour, not the first one of the next
        endAt: position => at(position + 1, dayIn(Math.ceil(position))),
        text: (value, locale) => new Date(value).toLocaleString(locale, {
            ...(dayCount > 1 ? { day: 'numeric', month: 'short' } : {}), hour: '2-digit', minute: '2-digit',
        }),
        now: moment => {
            const day = daysBetween(from, new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()))
            const inDay = (moment.getHours() * 60 + moment.getMinutes() - open) / slot
            return day >= 0 && day < dayCount && inDay >= 0 && inDay <= perDay ? day * perDay + inDay : undefined
        },
    }
}

/**
 * The line each block goes in so that none hides another: the first free one, from the earliest block.
 * Returns the line of each, in the order given, and how many lines there are.
 */
export const stacked = (blocks: { start: number, end: number }[]): { line: number[], lines: number } => {
    const line: number[] = new Array(blocks.length).fill(0)
    const free: number[] = []
    for (const i of blocks.map((_, index) => index).sort((a, b) => blocks[a].start - blocks[b].start || a - b)) {
        const found = free.findIndex(until => until <= blocks[i].start + 1e-6)
        line[i] = found < 0 ? free.length : found
        free[line[i]] = blocks[i].end + 1
    }
    return { line, lines: Math.max(1, free.length) }
}
