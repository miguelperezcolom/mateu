/**
 * UUID version 7 (RFC 9562): 48 bits of Unix milliseconds, then random bits — ids made on a device
 * with no server to ask, that still sort by creation time. Used for the change log's `changeId`
 * (sent as `Idempotency-Key`) and for the keys of records created offline.
 *
 * MONOTONIC within one generator: two ids made in the same millisecond (or after the clock stepped
 * back) keep increasing — the 12 `rand_a` bits are a counter seeded at random each new millisecond,
 * and when it overflows the timestamp is moved forward by one (RFC 9562 §6.2, method 1 + 3).
 *
 * Pure and portable (React Native loads this file as it is): no imports, the clock and the random
 * source are injectable. The default random source is `crypto.getRandomValues`; a platform without
 * it (React Native) passes its own secure source (expo-crypto's `getRandomValues`). There is no
 * `Math.random` fallback: change ids are idempotency keys and must not be predictable.
 */

export type RandomBytes = (bytes: Uint8Array) => Uint8Array

export interface UuidV7Options {
    now?: () => number
    random?: RandomBytes
}

const defaultRandom: RandomBytes = (bytes) => {
    const c = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto
    if (c?.getRandomValues) return c.getRandomValues(bytes)
    throw new Error('uuidv7: no secure random source; pass options.random')
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

/** A generator of increasing v7 ids (keep one per process / per log). */
export const createUuidV7 = (options: UuidV7Options = {}): (() => string) => {
    const now = options.now ?? (() => Date.now())
    const random = options.random ?? defaultRandom
    let lastMs = -1
    let counter = 0
    return () => {
        let ms = Math.floor(now())
        const bytes = random(new Uint8Array(16))
        if (ms > lastMs) {
            lastMs = ms
            // seed the counter in the lower half so there is room to count up
            counter = ((bytes[6] & 0x07) << 8) | bytes[7]
        } else {
            ms = lastMs
            counter++
            if (counter > 0xfff) {
                lastMs = ++ms
                counter = 0
            }
        }
        // 48-bit timestamp, big-endian (no bit operators: they are 32-bit in JS)
        let t = ms
        for (let i = 5; i >= 0; i--) {
            bytes[i] = t % 256
            t = Math.floor(t / 256)
        }
        bytes[6] = 0x70 | (counter >> 8)
        bytes[7] = counter & 0xff
        bytes[8] = 0x80 | (bytes[8] & 0x3f)
        const h = Array.from(bytes, (b) => HEX[b])
        return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10).join('')}`
    }
}

/** The process-wide generator. */
export const uuidv7: () => string = createUuidV7()

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export const isUuidV7 = (value: unknown): boolean => typeof value === 'string' && UUID_V7.test(value)

/** The millisecond timestamp an id carries. */
export const uuidV7Time = (id: string): number => parseInt(id.replace(/-/g, '').slice(0, 12), 16)
