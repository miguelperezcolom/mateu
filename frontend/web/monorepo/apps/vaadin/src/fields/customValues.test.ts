import { describe, expect, it } from 'vitest'
import { withCustomValues } from './array.ts'

describe('the values typed in a combobox (allowCustomValue)', () => {
    const ann = { value: 'ann', label: 'Ann' }
    it('keeps the value order, the options it knows and a chip for each text that is none', () => {
        expect(withCustomValues([ann], ['bob@y.org', 'ann'])).toEqual([{ value: 'bob@y.org', label: 'bob@y.org' }, ann])
        expect(withCustomValues(undefined, undefined)).toEqual([])
    })
    it('answers the same array for the same value: a new one would be a new selection', () => {
        const value = ['x']
        expect(withCustomValues([], value)).toBe(withCustomValues([], value))
    })
})
