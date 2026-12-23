/**
 * The state an answer brings is, for most of its keys, the one its request carried: the server says it back. A field the
 * user went on editing while the answer was on its way holds something newer than that, and must not go back.
 *
 * So each fragment of an answer is noted with the state its request was sent with (as text: what was sent is not to
 * change with what is edited later), and a key the user edited is kept when what comes for it is what was sent. A value the server
 * did change is another one, and wins.
 */
export const sentText = (state: unknown): string | undefined => {
    try {
        return JSON.stringify(state)
    } catch {
        return undefined
    }
}

const carried = new WeakMap<object, string>()

/** The fragment, noted with the state its request was sent with. */
export const carrying = <T extends object>(fragment: T, sent: string | undefined): T => {
    if (sent && fragment) carried.set(fragment, sent)
    return fragment
}

export const sentWith = (fragment: object): string | undefined => carried.get(fragment)

/** A value as text, however the server writes it back: the order of its keys, what is empty, a number as
 *  text or not, and the number it gives each row. */
const plain = (value: unknown): string => JSON.stringify(value, (key, v) => {
    if (key === '_rowNumber' || v === null || v === undefined || v === '') return undefined
    if (typeof v === 'number') return String(v)
    if (typeof v === 'object' && !Array.isArray(v)) {
        return Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    }
    return v
}) ?? ''

/** The keys of an answer that only say back what its request carried, and hold something newer now. */
export const echoed = (
    answered: Record<string, unknown>, sent: string | undefined, now: Record<string, unknown> | undefined, edited: Set<string>,
): string[] => {
    if (!sent || edited.size === 0 || !now) return []
    const before = JSON.parse(sent) as Record<string, unknown> | null
    if (!before || typeof before !== 'object') return []
    return Object.keys(answered).filter(key => {
        if (!edited.has(key)) return false
        const was = plain(before[key])
        return plain(answered[key]) === was && plain(now[key]) !== was
    })
}
