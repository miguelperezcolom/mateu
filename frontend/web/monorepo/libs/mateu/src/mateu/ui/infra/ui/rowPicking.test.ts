import { describe, expect, it } from 'vitest'
import { pickedWith } from './rowPicking'

const rows = ['a', 'b', 'c', 'd', 'e']

describe('using the box of a row', () => {
    it('checks it, or stops checking it', () => {
        expect(pickedWith(rows, ['a'], 'c')).toEqual(['a', 'c'])
        expect(pickedWith(rows, ['a', 'c'], 'c')).toEqual(['a'])
    })
    it('with Shift takes the rows between it and the last one, in both directions', () => {
        expect(pickedWith(rows, ['b'], 'd', 'b')).toEqual(['b', 'c', 'd'])
        expect(pickedWith(rows, ['d'], 'b', 'd')).toEqual(['d', 'b', 'c'])
        expect(pickedWith(rows, rows, 'd', 'b')).toEqual(['a', 'e'])
    })
    it('a last row that is no longer there leaves it at this one', () => {
        expect(pickedWith(rows, [], 'c', 'z')).toEqual(['c'])
    })
})
