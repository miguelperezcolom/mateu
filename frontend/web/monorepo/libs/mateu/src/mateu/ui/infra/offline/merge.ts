/**
 * Three-way merge per field (offline-sync.md §6, MERGE_FIELDS): from the server value the device
 * edited from (base), the device's value (mine) and the server's current value (theirs), a field
 * only one side changed takes that side; a field both changed to DIFFERENT values is a conflict
 * (the merged value keeps theirs until someone decides). Pure and portable: no imports.
 */
import type { Row } from './offlineSearch.ts'

/** Structural equality of JSON values (key order does not matter). */
export const sameValue = (a: unknown, b: unknown): boolean => {
    if (a === b) return true
    if (a === null || b === null || a === undefined || b === undefined) return (a ?? null) === (b ?? null)
    if (typeof a !== 'object' || typeof b !== 'object') return false
    if (Array.isArray(a) !== Array.isArray(b)) return false
    if (Array.isArray(a)) {
        const y = b as unknown[]
        return a.length === y.length && a.every((v, i) => sameValue(v, y[i]))
    }
    const x = a as Row
    const y = b as Row
    const keys = new Set([...Object.keys(x), ...Object.keys(y)])
    for (const k of keys) if (!sameValue(x[k], y[k])) return false
    return true
}

export interface MergeOutcome {
    merged: Row
    /** fields both sides changed to different values */
    conflicts: string[]
    /** fields taken from mine (what a merged change still has to send) */
    fromMine: string[]
}

/**
 * `ignore` names fields never merged (the version field: it is the server's to move) — they keep
 * theirs. A null base (a record created on the device) makes every differing field a conflict.
 */
export const merge3 = (base: Row | null | undefined, mine: Row, theirs: Row, ignore: readonly string[] = []): MergeOutcome => {
    const merged: Row = {}
    const conflicts: string[] = []
    const fromMine: string[] = []
    const keys = new Set([...Object.keys(theirs), ...Object.keys(mine), ...Object.keys(base ?? {})])
    for (const field of keys) {
        const b = base?.[field]
        const m = mine[field]
        const t = theirs[field]
        if (ignore.includes(field)) {
            if (field in theirs) merged[field] = t
            continue
        }
        if (sameValue(m, t)) merged[field] = t
        else if (base && sameValue(m, b)) merged[field] = t
        else if (base && sameValue(t, b)) {
            merged[field] = m
            fromMine.push(field)
        } else {
            merged[field] = t
            conflicts.push(field)
        }
    }
    return { merged, conflicts, fromMine }
}

/** The fields of `after` whose value differs from `before` (what an update sends as `changedFields`). */
export const changedFieldsBetween = (before: Row | null | undefined, after: Row, ignore: readonly string[] = []): Row => {
    const changed: Row = {}
    for (const [field, value] of Object.entries(after)) {
        if (ignore.includes(field)) continue
        if (!before || !sameValue(before[field], value)) changed[field] = value
    }
    return changed
}
