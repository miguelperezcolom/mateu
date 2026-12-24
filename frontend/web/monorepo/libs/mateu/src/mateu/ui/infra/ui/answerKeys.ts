/**
 * What an answer to an action says about the keys parts load (deferred parts, A19). Pure: the element feeds it what
 * the request sent, what the answer carries and its `sameRecord`; every port applies the same table.
 *
 * - The answer's relation to its request: `same` (the server says so and the ids don't contradict it), `different`
 *   (the server says another record, or two non-empty ids differ) or `unknown`.
 * - Each loaded key: `set` (the action set it: it stands against loads asked before), `nothing` (an echo, a missing
 *   key, or a default where a default was sent) or `askAgain` (another record, or — the record unknown — a default
 *   where a value was sent: never taken as cleared).
 * - Each part: `keep` (stays loaded), `settle` (loaded with what the answer set), `goOn` (as it was) or `askAgain`.
 */
import { sameValue } from './echo.ts'

export type Relation = 'same' | 'different' | 'unknown'
export type KeySays = 'set' | 'nothing' | 'askAgain'
export type PartAfter = 'keep' | 'settle' | 'goOn' | 'askAgain'

/** Java's unfilled values: they never say that a part loaded. */
export const isDefaultValue = (v: unknown): boolean =>
    v === null || v === undefined || v === '' || v === 0 || v === false || (Array.isArray(v) && v.length === 0)

// (an unfilled id is none: null, "", and 0 — a primitive `long id` not saved yet)
const idText = (v: unknown): string | undefined => (v === null || v === undefined || v === '' || v === 0 ? undefined : String(v))

export function relationOf(sameRecord: boolean | undefined, sentId: unknown, answeredId: unknown): Relation {
    const sent = idText(sentId)
    const answered = idText(answeredId)
    if (sent && answered && sent !== answered) return 'different'
    if (sameRecord === false) return 'different'
    if (sameRecord === true) return 'same'
    return 'unknown'
}

export function keySays(relation: Relation, carried: boolean, answered: unknown, sent: unknown): KeySays {
    if (relation === 'different') return 'askAgain'
    if (!carried || sameValue(answered, sent)) return 'nothing'
    if (isDefaultValue(answered) && isDefaultValue(sent)) return 'nothing'
    if (relation === 'same') return 'set'
    return isDefaultValue(answered) ? 'askAgain' : 'set'
}

export function partAfter(relation: Relation, redraw: boolean, says: readonly KeySays[], loadedNow: boolean): PartAfter {
    if (relation === 'different' || says.includes('askAgain')) return 'askAgain'
    // a redraw of a record not known to be the same: asked again, whatever it carries
    if (redraw && relation === 'unknown') return 'askAgain'
    if (says.length > 0 && says.every((s) => s === 'set')) return 'settle'
    if (!redraw) return 'goOn'
    return loadedNow ? 'keep' : 'askAgain'
}
