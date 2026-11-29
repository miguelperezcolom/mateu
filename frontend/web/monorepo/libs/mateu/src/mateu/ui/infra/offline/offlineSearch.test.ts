import { describe, expect, it } from 'vitest'
import { compareValues, javaDoubleText, javaText, offlineSearch, searchableTextOf } from './offlineSearch'

describe('javaDoubleText', () => {
    it('prints like Double.toString', () => {
        expect(javaDoubleText(3)).toBe('3.0')
        expect(javaDoubleText(0)).toBe('0.0')
        expect(javaDoubleText(12.5)).toBe('12.5')
        expect(javaDoubleText(1e7)).toBe('1.0E7')
        expect(javaDoubleText(1.5e-4)).toBe('1.5E-4')
        expect(javaDoubleText(NaN)).toBe('NaN')
        expect(javaDoubleText(Infinity)).toBe('Infinity')
        expect(javaDoubleText(-Infinity)).toBe('-Infinity')
    })
    it('javaText keeps integers plain and prints objects as JSON', () => {
        expect(javaText(3, 'integer')).toBe('3')
        expect(javaText(3, 'number')).toBe('3.0')
        expect(javaText({ a: 1 })).toBe('{"a":1}')
        expect(javaText(true)).toBe('true')
    })
})

describe('compareValues', () => {
    it('nulls after everything', () => {
        expect(compareValues(null, undefined)).toBe(0)
        expect(compareValues(null, 1)).toBe(1)
        expect(compareValues(1, null)).toBe(-1)
    })
    it('booleans false before true, mixed kinds by text', () => {
        expect(compareValues(false, true)).toBe(-1)
        expect(compareValues(true, false)).toBe(1)
        expect(compareValues(true, true)).toBe(0)
        expect(compareValues(10, 'a')).toBe(-1)
        expect(compareValues('a', 10)).toBe(1)
        expect(compareValues('x', 'x')).toBe(0)
        expect(compareValues({ a: 1 }, { a: 1 })).toBe(0)
    })
    it('enums by ordinal when known, by name otherwise', () => {
        expect(compareValues('LOW', 'HIGH', 'enum', ['LOW', 'HIGH'])).toBeLessThan(0)
        expect(compareValues('LOW', 'HIGH', 'enum')).toBeGreaterThan(0)
        expect(compareValues('LOW', 'OTHER', 'enum', ['LOW', 'HIGH'])).toBeLessThan(0)
    })
    it('local times and date-times without seconds compare equal to :00', () => {
        expect(compareValues('10:00', '10:00:00', 'time')).toBe(0)
        expect(compareValues('2026-01-01T10:00', '2026-01-01T10:00:00', 'datetime')).toBe(0)
        expect(compareValues('2026-01-01T10:00:30', '2026-01-01T10:00', 'datetime')).toBe(1)
    })
})

describe('offlineSearch', () => {
    const rows = [
        { id: 'a', n: 1, s: 'x', flag: true },
        { id: 'b', n: 20, s: 'y', flag: false },
    ]
    it('types fields by their values when the spec does not say', () => {
        expect(offlineSearch(rows, { filters: { n: 20 } }).rows.map((r) => r.id)).toEqual(['b'])
        expect(offlineSearch(rows, { criteria: [{ field: 'n', operator: 'gte', values: ['5'] }] }, { fields: { n: 'integer' } }).rows.map((r) => r.id)).toEqual(['b'])
        expect(offlineSearch(rows, { filters: { flag: 'true' } }, { fields: { flag: 'boolean' } }).rows.map((r) => r.id)).toEqual(['a'])
        expect(offlineSearch(rows, { filters: { flag: 'maybe' } }, { fields: { flag: 'boolean' } }).rows).toEqual([])
    })
    it('ignores list filters (those are criteria) and empty sort fields', () => {
        expect(offlineSearch(rows, { filters: { s: ['x'] }, sort: [{ field: '' }] }).total).toBe(2)
    })
    it('searches every non-boolean declared field by default', () => {
        expect(searchableTextOf({ s: 'x', n: 2, flag: true }, { fields: { s: 'string', n: 'number', flag: 'boolean' } })).toBe('x 2.0')
        expect(offlineSearch(rows, { searchText: 'y' }, { fields: { s: 'string' } }).rows.map((r) => r.id)).toEqual(['b'])
    })
    it('handles no arguments', () => {
        expect(offlineSearch(rows)).toEqual({ rows, total: 2, pageNumber: 0, pageSize: 2 })
    })
    it('a null bound fails gte and between (Java: null counts as greater)', () => {
        expect(offlineSearch(rows, { criteria: [{ field: 'n', operator: 'gte', values: [null] }] }).total).toBe(0)
        expect(offlineSearch(rows, { criteria: [{ field: 'n', operator: 'lte', values: [null] }] }).total).toBe(2)
        expect(offlineSearch(rows, { criteria: [{ field: 'n', operator: 'in', values: [null, 1] }] }).rows.map((r) => r.id)).toEqual(['a'])
    })
})

describe('Java primitives', () => {
    const rows = [{ id: 'a', done: true, n: 0, x: 1.5 }, { id: 'b', done: false, n: 2, x: 0 }]
    const spec = { fields: { done: 'booleanPrimitive', n: 'integerPrimitive', x: 'numberPrimitive' } }
    it('a filter at the primitive default is not set; another value is', () => {
        expect(offlineSearch(rows, { filters: { done: false, n: 0, x: 0 } }, spec).total).toBe(2)
        expect(offlineSearch(rows, { filters: { done: true } }, spec).rows.map((r) => r.id)).toEqual(['a'])
        expect(offlineSearch(rows, { filters: { n: 2 } }, spec).rows.map((r) => r.id)).toEqual(['b'])
    })
    it('compare, print and search like the boxed type; booleans stay out of the default searchable text', () => {
        expect(offlineSearch(rows, { sort: [{ field: 'n', direction: 'descending' }] }, spec).rows.map((r) => r.id)).toEqual(['b', 'a'])
        expect(searchableTextOf(rows[0], spec)).toBe('0 1.5')
        expect(offlineSearch(rows, { criteria: [{ field: 'n', operator: 'gte', values: ['1'] }] }, spec).rows.map((r) => r.id)).toEqual(['b'])
    })
})
