import { describe, expect, it } from 'vitest'
import { drawnNumber } from './matrixModel'

describe('a number in an editable cell', () => {
    it('has the marks of the language from ten thousand on, and its own decimals', () => {
        expect(drawnNumber('691000', { type: 'integer' }, 'en')).toBe('691,000')
        expect(drawnNumber('691000', { type: 'integer' }, 'es')).toBe('691.000')
        expect(drawnNumber('-12500.50', { type: 'number' }, 'en')).toBe('-12,500.50')
    })
    it('a year, a code, a text and a cell that is not edited as a number stay as they came', () => {
        for (const v of ['2027', '9999', '00123', '', 'n/a', '12.500 €']) expect(drawnNumber(v, { type: 'integer' }, 'en')).toBe(v)
        expect(drawnNumber('691000', { type: 'text' }, 'en')).toBe('691000')
        expect(drawnNumber('691000', null, 'en')).toBe('691000')
    })
})
