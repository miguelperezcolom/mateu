import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isSpanGrouping, spanRows } from './groupSpan'

/**
 * The parent-span grouping corpus (conformance/client/group-span.json) on the web — the reference.
 * Redwood, React Native and IntelliJ run the same file.
 */
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/group-span.json', import.meta.url)), 'utf8',
)) as { cases: { name: string, groupBy: string, groupColumns: string[], rows: any[], expected: { start: boolean, blank: string[] }[] }[] }

describe('group span corpus', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            expect(spanRows(c.rows, c.groupBy, c.groupColumns)).toEqual(c.expected)
        })
    }
})

describe('group span helpers', () => {
    it('reads the listing', () => {
        expect(isSpanGrouping({ groupDisplay: 'span', groupBy: 'ref' })).toBe(true)
        expect(isSpanGrouping({ groupDisplay: 'span' })).toBe(false)
        expect(isSpanGrouping({ groupBy: 'ref' })).toBe(false)
        expect(isSpanGrouping(null)).toBe(false)
        expect(spanRows(null, null, null)).toEqual([])
        expect(spanRows([{}, {}], null, ['a'])).toEqual([{ start: true, blank: [] }, { start: true, blank: [] }])
    })
})
