/**
 * W3C Trace Context for the browser side of a Mateu action (design/rum.md §5). In a RUM-sampled tab
 * every Mateu request carries a fresh `traceparent: 00-<trace-id>-<browser-span-id>-01`; the server
 * continues that trace (its span and everything beneath it), and the RUM report and any client-error
 * report of the same action carry the same value — one click, one trace.
 *
 * Ids come from `crypto.getRandomValues`; an all-zero id is invalid by the spec and never produced.
 */

const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

export type RandomFill = (bytes: Uint8Array) => Uint8Array

const defaultFill: RandomFill = (bytes) => {
    const c = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto
    if (c?.getRandomValues) return c.getRandomValues(bytes)
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
    return bytes
}

const nonZero = (length: number, fill: RandomFill): string => {
    for (;;) {
        const id = hex(fill(new Uint8Array(length)))
        if (!/^0+$/.test(id)) return id
    }
}

/** A new, sampled traceparent: a fresh trace whose root is the browser's action span. */
export const newTraceparent = (fill: RandomFill = defaultFill): string =>
    `00-${nonZero(16, fill)}-${nonZero(8, fill)}-01`

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/

/** {traceId, spanId} of a valid traceparent, else undefined. */
export const parseTraceparent = (value: string | undefined | null): { traceId: string, spanId: string, sampled: boolean } | undefined => {
    const m = TRACEPARENT.exec(value ?? '')
    if (!m || /^0+$/.test(m[1]) || /^0+$/.test(m[2])) return undefined
    return { traceId: m[1], spanId: m[2], sampled: (parseInt(m[3], 16) & 1) === 1 }
}
