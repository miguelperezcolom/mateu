import { describe, expect, it } from 'vitest'
import { conditionKeysOf, hasConditions } from './listingConditions'

const filters = [
    { fieldId: 'status' }, { fieldId: 'checkIn', stereotype: 'dateRange' }, { fieldId: 'hotel', readOnly: true },
]

describe('the conditions of a listing', () => {
    it('are the search text, the id set and the filters the user can set, ranges by their bounds', () => {
        expect(conditionKeysOf(filters)).toEqual(['searchText', 'ids', 'status', 'checkIn_from', 'checkIn_to'])
        expect(conditionKeysOf(undefined)).toEqual(['searchText', 'ids'])
    })

    it('hold when any of them has a value', () => {
        expect(hasConditions(filters, { searchText: 'zzz' })).toBe(true)
        expect(hasConditions(filters, { checkIn_to: '2026-01-01' })).toBe(true)
        expect(hasConditions(filters, { status: ['A'] })).toBe(true)
        expect(hasConditions(filters, { status: false })).toBe(true)
    })

    it('do not hold for blanks, for the scope of the route or for other state', () => {
        expect(hasConditions(filters, { searchText: '', status: [], ids: undefined, checkIn_from: null })).toBe(false)
        expect(hasConditions(filters, { hotel: 'H1', page: 3, name: 'x' })).toBe(false)
        expect(hasConditions(filters, undefined)).toBe(false)
    })
})
