import { describe, expect, it } from 'vitest'
import { createUuidV7, isUuidV7, uuidv7, uuidV7Time } from './uuidv7'

const zeros = (b: Uint8Array) => b.fill(0)
const ones = (b: Uint8Array) => b.fill(0xff)

describe('uuidv7', () => {
    it('has the v7 format: version 7, variant 10', () => {
        for (let i = 0; i < 50; i++) expect(isUuidV7(uuidv7())).toBe(true)
        expect(isUuidV7('not-a-uuid')).toBe(false)
        expect(isUuidV7(42)).toBe(false)
    })

    it('carries the millisecond it was made in', () => {
        const id = createUuidV7({ now: () => 1_764_400_000_123, random: zeros })()
        expect(uuidV7Time(id)).toBe(1_764_400_000_123)
        expect(id.startsWith('019ace6f-6c7b-7')).toBe(true)
    })

    it('increases within the same millisecond', () => {
        const next = createUuidV7({ now: () => 1000, random: ones })
        const ids = Array.from({ length: 100 }, () => next())
        expect([...ids].sort()).toEqual(ids)
        expect(new Set(ids).size).toBe(100)
    })

    it('keeps increasing when the clock steps back', () => {
        let t = 5000
        const next = createUuidV7({ now: () => t, random: zeros })
        const a = next()
        t = 4000
        const b = next()
        expect(b > a).toBe(true)
        expect(uuidV7Time(b)).toBe(5000)
    })

    it('moves the timestamp forward when the counter overflows', () => {
        const next = createUuidV7({ now: () => 7000, random: ones })
        const ids = Array.from({ length: 5000 }, () => next())
        expect([...ids].sort()).toEqual(ids)
        expect(uuidV7Time(ids[ids.length - 1])).toBeGreaterThan(7000)
        ids.forEach((id) => expect(isUuidV7(id)).toBe(true))
    })

    it('refuses to make ids without a secure random source', () => {
        const saved = globalThis.crypto
        Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true })
        try {
            expect(() => createUuidV7()()).toThrow(/secure random/)
            expect(isUuidV7(createUuidV7({ random: (b) => b.fill(7) })())).toBe(true)
        } finally {
            Object.defineProperty(globalThis, 'crypto', { value: saved, configurable: true })
        }
    })
})
