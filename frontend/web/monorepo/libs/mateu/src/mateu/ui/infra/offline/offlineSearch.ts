/**
 * Offline search — what `CrudStore.find`'s default does on the server, done over the records a
 * device holds, so a listing answers the SAME rows offline as online (protocol.md §3). Every rule
 * here mirrors the Java reference (`io.mateu.uidl.interfaces.CrudStore`) line by line; the corpus
 * `conformance/client/offline-search.json` is generated from it and run by `offlineSearch.conformance.test.ts`.
 *
 *  - searchText: split on whitespace; EVERY word contained, case-insensitively, in the record's
 *    searchable text (the space-joined values of the `searchable` fields; Java: `SearchableText`).
 *  - filters: a value counts only when set (not null/undefined, not a blank string). A `string`
 *    field matches by case-insensitive containment of the row value's text; every other basic type
 *    (number, boolean, enum) by equality; temporal fields are not basic in Java and are ignored.
 *  - criteria: between / gte / lte / in, a null row value never matches; values compared like
 *    `compareValues` (a null BOUND counts as greater than everything — Java's comparator).
 *  - sort: stable, field by field; `compareValues` puts nulls LAST ascending (first descending,
 *    since the whole comparison is reversed), numbers numerically, enums by declaration order when
 *    the constants are known, strings by UTF-16 code units (`String.compareTo`).
 *  - page: size ≤ 0 = everything; total = the filtered count.
 *
 * Pure and portable (React Native loads it as it is): no imports.
 */

export type OfflineFieldType =
    | 'string' | 'integer' | 'number' | 'boolean' | 'enum' | 'date' | 'datetime' | 'time'
    | 'booleanPrimitive' | 'integerPrimitive' | 'numberPrimitive' | string

export type Row = Record<string, unknown>

export interface OfflineCriterion {
    field: string
    operator: 'between' | 'gte' | 'lte' | 'in'
    values: unknown[] | null | undefined
}

export interface OfflineSort {
    field: string
    direction?: 'ascending' | 'descending' | string
}

export interface OfflineQuery {
    searchText?: string | null
    filters?: Record<string, unknown> | null
    criteria?: OfflineCriterion[] | null
    sort?: OfflineSort[] | null
    page?: number | null
    size?: number | null
}

/** What the engine knows about the records' fields (from the offline pack). */
export interface OfflineSearchSpec {
    /** field → type; a field missing here is typed by its value */
    fields?: Record<string, OfflineFieldType>
    /** the fields whose values make the searchable text (default: every non-boolean field of `fields`) */
    searchable?: string[]
    /** enum field → its constants in declaration order (Java compares enums by ordinal) */
    enums?: Record<string, string[]>
}

export interface OfflineSearchResult<R> {
    rows: R[]
    total: number
    pageNumber: number
    pageSize: number
}

const TEMPORAL = new Set(['date', 'datetime', 'dateTime', 'time'])
const NUMERIC = new Set(['integer', 'number', 'decimal', 'double', 'long', 'float'])
const DECIMAL = new Set(['number', 'decimal', 'double', 'float'])

/**
 * A Java PRIMITIVE field (`boolean`, `int`, `double`): it compares and prints like its boxed type, but
 * a filter holding the primitive default (false / 0) is NOT set — Java's default `find` compares each
 * filter with a freshly built filters object, and an untouched primitive keeps that default.
 */
const PRIMITIVES: Readonly<Record<string, { base: OfflineFieldType; unset: unknown }>> = {
    booleanPrimitive: { base: 'boolean', unset: false },
    integerPrimitive: { base: 'integer', unset: 0 },
    numberPrimitive: { base: 'number', unset: 0 },
}

/** The type a value compares/prints as (a primitive's boxed type). */
export const baseFieldType = (type: OfflineFieldType): OfflineFieldType => PRIMITIVES[type]?.base ?? type

/** Whether a filter value is the primitive default of its field (= not set). */
export const isPrimitiveDefault = (type: OfflineFieldType | undefined, value: unknown): boolean =>
    !!type && type in PRIMITIVES && PRIMITIVES[type].unset === value

const isBlank = (v: unknown): boolean => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')

/** `Double.toString`: integral values keep a `.0`, large/small ones use `E` notation. */
export const javaDoubleText = (n: number): string => {
    if (Number.isNaN(n)) return 'NaN'
    if (!Number.isFinite(n)) return n > 0 ? 'Infinity' : '-Infinity'
    const abs = Math.abs(n)
    if (abs === 0 || (abs >= 1e-3 && abs < 1e7)) return Number.isInteger(n) ? `${n}.0` : String(n)
    const [mantissa, exponent] = n.toExponential().split('e')
    return `${mantissa.includes('.') ? mantissa : `${mantissa}.0`}E${Number(exponent)}`
}

/** A value's text as the Java side prints it (`String.valueOf` of the typed value). */
export const javaText = (value: unknown, type?: OfflineFieldType): string => {
    if (typeof value === 'number') return type && DECIMAL.has(type) ? javaDoubleText(value) : String(value)
    if (value !== null && typeof value === 'object') return JSON.stringify(value)
    return String(value)
}

const typeOf = (spec: OfflineSearchSpec, field: string, value: unknown): OfflineFieldType => {
    const declared = spec.fields?.[field]
    if (declared) return baseFieldType(declared)
    if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number'
    if (typeof value === 'boolean') return 'boolean'
    return 'string'
}

/** Puts a criterion bound into the field's type (the server coerces them the same way). */
const coerce = (value: unknown, type: OfflineFieldType): unknown => {
    if (value === null || value === undefined) return value
    if (NUMERIC.has(type) && typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) return Number(value)
    if (type === 'boolean' && typeof value === 'string') return value === 'true' ? true : value === 'false' ? false : value
    return value
}

/** Normalises ISO local date-times / times so `10:00` and `10:00:00` compare equal. */
const temporalKey = (value: string, type: OfflineFieldType): string => {
    if (type === 'time') return /^\d{2}:\d{2}$/.test(value) ? `${value}:00` : value
    if (type === 'datetime' || type === 'dateTime') return /T\d{2}:\d{2}$/.test(value) ? `${value}:00` : value
    return value
}

/**
 * `CrudStore.compareValues`: nulls after everything, numbers numerically, same-kind values by their
 * natural order (enums by ordinal when known), anything else by text.
 */
export const compareValues = (a: unknown, b: unknown, type: OfflineFieldType = 'string', enumConstants?: string[]): number => {
    if ((a === null || a === undefined) && (b === null || b === undefined)) return 0
    if (a === null || a === undefined) return 1
    if (b === null || b === undefined) return -1
    if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0
    if (typeof a === 'boolean' && typeof b === 'boolean') return a === b ? 0 : a ? 1 : -1
    if (typeof a === 'string' && typeof b === 'string') {
        if (type === 'enum' && enumConstants) {
            const ia = enumConstants.indexOf(a)
            const ib = enumConstants.indexOf(b)
            if (ia >= 0 && ib >= 0) return ia - ib
        }
        const x = TEMPORAL.has(type) ? temporalKey(a, type) : a
        const y = TEMPORAL.has(type) ? temporalKey(b, type) : b
        return x < y ? -1 : x > y ? 1 : 0
    }
    const x = javaText(a, type)
    const y = javaText(b, type)
    return x < y ? -1 : x > y ? 1 : 0
}

/** The record's searchable text: the space-joined values of the searchable fields. */
export const searchableTextOf = (row: Row, spec: OfflineSearchSpec): string => {
    const fields = spec.searchable
        ?? Object.entries(spec.fields ?? {}).filter(([, t]) => baseFieldType(t) !== 'boolean').map(([f]) => f)
    return fields
        .filter((f) => row[f] !== null && row[f] !== undefined)
        .map((f) => javaText(row[f], baseFieldType(spec.fields?.[f] ?? 'string')))
        .join(' ')
}

const matchesSearchText = (row: Row, searchText: string | null | undefined, spec: OfflineSearchSpec): boolean => {
    if (isBlank(searchText)) return true
    const haystack = searchableTextOf(row, spec).toLowerCase()
    return (searchText as string).trim().split(/\s+/).every((word) => haystack.includes(word.toLowerCase()))
}

const matchesFilters = (row: Row, filters: Record<string, unknown> | null | undefined, spec: OfflineSearchSpec): boolean => {
    if (!filters) return true
    for (const [field, filterValue] of Object.entries(filters)) {
        if (isBlank(filterValue)) continue
        if (isPrimitiveDefault(spec.fields?.[field], filterValue)) continue
        const type = typeOf(spec, field, filterValue)
        if (TEMPORAL.has(type)) continue // not a basic value in Java: the example object ignores it
        if (typeof filterValue === 'object') continue // lists/objects are criteria, not example values
        const rowValue = row[field]
        if (type === 'string' && typeof filterValue === 'string') {
            if (rowValue === null || rowValue === undefined) return false
            if (!javaText(rowValue).toLowerCase().includes(filterValue.toLowerCase())) return false
        } else if (coerce(filterValue, type) !== rowValue) {
            return false
        }
    }
    return true
}

const matchesCriteria = (row: Row, criteria: OfflineCriterion[] | null | undefined, spec: OfflineSearchSpec): boolean => {
    for (const criterion of criteria ?? []) {
        if (!criterion || !criterion.values || criterion.values.length === 0) continue
        const rowValue = row[criterion.field]
        if (rowValue === null || rowValue === undefined) return false
        const type = typeOf(spec, criterion.field, rowValue)
        const enums = spec.enums?.[criterion.field]
        const values = criterion.values.map((v) => coerce(v, type))
        const cmp = (bound: unknown) => compareValues(rowValue, bound, type, enums)
        switch (criterion.operator) {
            case 'between':
                if (cmp(values[0]) < 0 || (values.length > 1 && cmp(values[1]) > 0)) return false
                break
            case 'gte':
                if (cmp(values[0]) < 0) return false
                break
            case 'lte':
                if (cmp(values[0]) > 0) return false
                break
            case 'in':
                if (!values.some((c) => c === rowValue || (c !== null && c !== undefined && javaText(rowValue, type) === javaText(c, type)))) return false
                break
        }
    }
    return true
}

/** Searches, filters, sorts and pages `rows` exactly as the server's default `find` does. */
export const offlineSearch = <R extends Row>(rows: readonly R[], query: OfflineQuery = {}, spec: OfflineSearchSpec = {}): OfflineSearchResult<R> => {
    const all = rows.filter((row) =>
        matchesSearchText(row, query.searchText, spec)
        && matchesFilters(row, query.filters, spec)
        && matchesCriteria(row, query.criteria, spec))
    const sorts = (query.sort ?? []).filter((s) => s && s.field && s.field.trim() !== '')
    if (sorts.length > 0) {
        all.sort((a, b) => {
            for (const s of sorts) {
                const type = typeOf(spec, s.field, a[s.field] ?? b[s.field])
                const c = compareValues(a[s.field], b[s.field], type, spec.enums?.[s.field])
                if (c !== 0) return s.direction === 'descending' ? -c : c
            }
            return 0
        })
    }
    const size = query.size ?? 0
    const pageSize = size > 0 ? size : all.length
    const pageNumber = query.page ?? 0
    const from = Math.min(pageNumber * pageSize, all.length)
    const to = Math.min(from + pageSize, all.length)
    return { rows: all.slice(from, to), total: all.length, pageNumber, pageSize }
}
