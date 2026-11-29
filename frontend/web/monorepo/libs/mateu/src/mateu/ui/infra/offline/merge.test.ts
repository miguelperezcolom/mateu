import { describe, expect, it } from 'vitest'
import { changedFieldsBetween, merge3, sameValue } from './merge'

describe('sameValue', () => {
    it('compares JSON values structurally', () => {
        expect(sameValue({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true)
        expect(sameValue([1, 2], [1, 3])).toBe(false)
        expect(sameValue([1], { 0: 1 })).toBe(false)
        expect(sameValue(null, undefined)).toBe(true)
        expect(sameValue(null, 0)).toBe(false)
        expect(sameValue('1', 1)).toBe(false)
        expect(sameValue({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    })
})

describe('merge3', () => {
    const base = { id: 'k', title: 'Pump', status: 'OPEN', notes: 'x', version: 1 }
    it('takes the side that changed', () => {
        const mine = { ...base, title: 'Fix pump' }
        const theirs = { ...base, status: 'CLOSED', version: 2 }
        const out = merge3(base, mine, theirs, ['version'])
        expect(out.merged).toEqual({ id: 'k', title: 'Fix pump', status: 'CLOSED', notes: 'x', version: 2 })
        expect(out.conflicts).toEqual([])
        expect(out.fromMine).toEqual(['title'])
    })
    it('the same change on both sides is no conflict', () => {
        const out = merge3(base, { ...base, title: 'A' }, { ...base, title: 'A' })
        expect(out.conflicts).toEqual([])
        expect(out.merged.title).toBe('A')
    })
    it('different changes to one field conflict and keep theirs', () => {
        const out = merge3(base, { ...base, notes: 'mine' }, { ...base, notes: 'theirs' })
        expect(out.conflicts).toEqual(['notes'])
        expect(out.merged.notes).toBe('theirs')
    })
    it('without a base every difference is a conflict', () => {
        const out = merge3(null, { id: 'k', a: 1, b: 2 }, { id: 'k', a: 1, b: 3 })
        expect(out.conflicts).toEqual(['b'])
    })
    it('a field removed on the server and untouched here stays removed', () => {
        const out = merge3({ a: 1, gone: 2 }, { a: 1, gone: 2 }, { a: 1 })
        expect(out.merged).toEqual({ a: 1, gone: undefined })
        expect(out.conflicts).toEqual([])
    })
    it('ignored fields keep theirs, even when absent', () => {
        expect(merge3({ v: 1 }, { v: 9 }, {}, ['v']).merged).toEqual({})
    })
})

describe('changedFieldsBetween', () => {
    it('lists the differing fields', () => {
        expect(changedFieldsBetween({ a: 1, b: 2, v: 1 }, { a: 1, b: 3, c: 4, v: 2 }, ['v'])).toEqual({ b: 3, c: 4 })
        expect(changedFieldsBetween(null, { a: 1 })).toEqual({ a: 1 })
    })
})
