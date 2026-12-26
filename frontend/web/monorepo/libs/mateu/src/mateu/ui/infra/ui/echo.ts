/**
 * The state an answer brings is, for most of its keys, the one its request carried: the server says it back. A field the
 * user went on editing while the answer was on its way holds something newer than that, and must not go back.
 *
 * So each fragment of an answer is noted with the states its request was sent with (as text: what was sent is not to
 * change with what is edited later), and a key the user edited is kept when what comes for it is what THAT component
 * sent. A value the server did change is another one, and wins; so does everything it says to a component whose state
 * was not in the request: the editor it empties for the next row, the one it fills with another row.
 */
const sentText = (state: unknown): string | undefined => {
    try {
        return JSON.stringify(state)
    } catch {
        return undefined
    }
}

/** What each component held when a request left: only its own state says what an answer says back to IT. */
export type SentStates = Map<object, string>

/** When each value of a state last left in a request (a matrix grid's edits: what was sent is on the server, or may be). */
const departures = new WeakMap<object, number>()
let departed = 0

/** The number of the last request that left. */
export const lastDeparture = (): number => departed

/** The number of the last request that carried this very value; 0 when none did. */
export const departureOf = (value: unknown): number =>
    (value && typeof value === 'object' ? departures.get(value) : undefined) ?? 0

const holders = new WeakMap<object, object>()

/** `state`, noted as `holder`'s: a form hands it to the page that has it, which sends the request (initiatorState). */
export const heldBy = <T>(holder: object, state: T): T => {
    if (state && typeof state === 'object') holders.set(state, holder)
    return state
}

/** The states a request leaves with: the one of the component that sends it, and the one of the form it was asked from. */
export const sentStates = (
    initiator: object | undefined, componentState: unknown, parameters: Record<string, unknown> | undefined,
): SentStates => {
    const sent: SentStates = new Map()
    const departure = ++departed
    const at = new Map<object, number>()
    drawnAt.set(sent, at)
    const note = (holder: object | undefined, state: unknown) => {
        const text = holder && sentText(state)
        const drawing = (holder as Drawn | undefined)?.drawingNumber?.()
        if (holder && typeof drawing === 'number') at.set(holder, drawing)
        if (!text) return
        sent.set(holder, text)
        Object.values(state as object).forEach(v => { if (v && typeof v === 'object') departures.set(v, departure) })
    }
    const asked = parameters?.['initiatorState']
    if (!asked || typeof asked !== 'object') {
        note(initiator, componentState)
        return sent
    }
    // what is posted may be the form's state and not the sender's own
    note(initiator, (initiator as { state?: unknown } | undefined)?.state)
    note(holders.get(asked), asked)
    return sent
}

const carried = new WeakMap<object, SentStates>()

/** A holder that numbers the drawings of its view (deferred parts, A19): a request remembers the one it left from. */
type Drawn = { drawingNumber?: () => number }
const drawnAt = new WeakMap<SentStates, Map<object, number>>()

/** The drawing of `holder` this fragment's request left from, when the holder numbers them. */
export const sentInDrawing = (fragment: object, holder: object): number | undefined => {
    const sent = carried.get(fragment)
    return sent ? drawnAt.get(sent)?.get(holder) : undefined
}

/** The fragment, noted with the states its request was sent with. */
export const carrying = <T extends object>(fragment: T, sent: SentStates | undefined): T => {
    if (sent && fragment) carried.set(fragment, sent)
    return fragment
}

/** What `holder` held when the request of this fragment left; nothing when it was not its state that was sent. */
export const sentWith = (fragment: object, holder: object): string | undefined => carried.get(fragment)?.get(holder)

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

/** Whether two values are the same as the server writes them back (see `plain`). */
export const sameValue = (a: unknown, b: unknown): boolean => plain(a) === plain(b)
