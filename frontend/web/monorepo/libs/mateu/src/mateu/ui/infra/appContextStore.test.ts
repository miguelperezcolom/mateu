import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readAppContext, readAppContextLabels, takeAppContextDefaults, writeAppContext } from './appContextStore'

// the vitest environment is plain node: back localStorage with a Map
const backing = new Map<string, string>()
vi.stubGlobal('localStorage', {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => void backing.set(key, value),
    clear: () => backing.clear(),
})

const hotel = { fieldName: 'hotel', defaultValue: '2', options: [{ value: '1', label: 'Hotel 1' }, { value: '2', label: 'Hotel 2' }] }

describe('the default of an app context selector', () => {
    beforeEach(() => localStorage.clear())

    it('is taken, with its label, while nothing is picked', () => {
        takeAppContextDefaults([hotel, { fieldName: 'year', options: [] }])
        expect(readAppContext()).toEqual({ hotel: '2' })
        expect(readAppContextLabels()).toEqual({ hotel: 'Hotel 2' })
    })
    it('leaves what the user picked', () => {
        writeAppContext('hotel', '1', 'Hotel 1')
        takeAppContextDefaults([hotel])
        expect(readAppContext()).toEqual({ hotel: '1' })
    })
    it('does nothing without selectors', () => {
        takeAppContextDefaults(undefined)
        expect(readAppContext()).toEqual({})
    })
})
