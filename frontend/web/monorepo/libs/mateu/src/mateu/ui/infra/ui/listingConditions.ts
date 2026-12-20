import { IDS_PARAM } from './idSetFilter'

/** What this reads of a filter (a FormField of CrudlDto.filters). */
export type ConditionFilter = { fieldId?: string, stereotype?: string, readOnly?: boolean }

/** State keys a filter's condition lives in: a range keeps its two bounds. */
const keysOfFilter = (filter: ConditionFilter): string[] =>
    filter.stereotype === 'dateRange' || filter.stereotype === 'numberRange'
        ? [`${filter.fieldId}_from`, `${filter.fieldId}_to`]
        : [String(filter.fieldId)]

/**
 * The state keys of every condition the USER can set on a listing: the search text, the id set and
 * the filters. A read-only filter is the listing's scope (fixed by its route), not a condition.
 */
export const conditionKeysOf = (filters: readonly ConditionFilter[] | undefined): string[] =>
    ['searchText', IDS_PARAM, ...(filters ?? []).filter(f => f?.fieldId && !f.readOnly).flatMap(keysOfFilter)]

const isSet = (value: unknown): boolean =>
    value !== undefined && value !== null && value !== '' && !Number.isNaN(value)
    && !(Array.isArray(value) && value.length === 0)

/**
 * Whether the user has narrowed the listing: no rows then means "nothing matches", not "there is
 * nothing". Two situations, two texts and two ways out — an empty store invites to create, a search
 * with no hits to clear it.
 */
export const hasConditions = (
    filters: readonly ConditionFilter[] | undefined, state: Record<string, unknown> | undefined | null,
): boolean => conditionKeysOf(filters).some(key => isSet(state?.[key]))
