import { describe, expect, it } from 'vitest'
import { isFreeMap, mapCellText } from './mapCellText'

describe('mapCellText', () => {
    it('reads a free-form map as its entries', () => {
        const attributes = { value: '4', max: '5' }
        expect(isFreeMap(attributes)).toBe(true)
        expect(mapCellText(attributes)).toBe('value: 4, max: 5')
    })

    it('reads an empty map as nothing', () => {
        expect(isFreeMap({})).toBe(true)
        expect(mapCellText({})).toBe('')
    })

    it('leaves structured values to the cell that knows them', () => {
        expect(isFreeMap({ value: 'OPEN', label: 'Open' })).toBe(false)
        expect(isFreeMap({ type: 'SUCCESS', message: 'Paid' })).toBe(false)
        expect(isFreeMap({ currency: 'EUR', value: 9, locale: 'es-ES' })).toBe(false)
        expect(isFreeMap(['a'])).toBe(false)
        expect(isFreeMap('x')).toBe(false)
        expect(isFreeMap(null)).toBe(false)
    })

    it('shows nested values as JSON and nulls as nothing', () => {
        expect(mapCellText({ a: { b: 1 }, c: null })).toBe('a: {"b":1}, c: ')
    })
})
