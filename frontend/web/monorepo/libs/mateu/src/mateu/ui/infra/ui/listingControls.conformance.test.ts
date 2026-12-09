import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
    MAX_PAGE_SIZE, PAGE_SIZE_FALLBACK, STANDARD_PAGE_SIZES,
    effectivePageSize, pageSizeOptions, pageSizeUrlParam, splitQuickFilters,
} from './listingControls'

/**
 * The listing controls corpus (conformance/client/listing-controls.json): page size and quick
 * filters. Redwood, React Native and IntelliJ run the same file.
 */
type Field = { fieldId: string, mainFilter?: boolean, stereotype?: string }
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/listing-controls.json', import.meta.url)), 'utf8',
)) as {
    pageSize: {
        fallback: number, max: number, standardOptions: number[]
        effective: { name: string, declared?: number, asked?: number, url?: string, served?: number, expected: number }[]
        options: { declared?: number, current?: number, expected: number[] }[]
        urlParam: { size: number, declared?: number, expected: string | null }[]
    }
    quickFilters: {
        cases: { name: string, filters: Field[], state: Record<string, unknown>, inline: string[], inlineKeys?: string[], panel: string[], chips: string[] }[]
    }
}

describe('listing controls conformance — page size', () => {
    it('constants', () => {
        expect(PAGE_SIZE_FALLBACK).toBe(corpus.pageSize.fallback)
        expect(MAX_PAGE_SIZE).toBe(corpus.pageSize.max)
        expect([...STANDARD_PAGE_SIZES]).toEqual(corpus.pageSize.standardOptions)
    })
    for (const c of corpus.pageSize.effective) {
        it(c.name, () => {
            expect(effectivePageSize({ asked: c.asked, url: c.url, declared: c.declared, served: c.served })).toBe(c.expected)
        })
    }
    corpus.pageSize.options.forEach((c, i) => {
        it(`options #${i + 1}`, () => expect(pageSizeOptions(c.declared, c.current)).toEqual(c.expected))
    })
    corpus.pageSize.urlParam.forEach((c, i) => {
        it(`url param #${i + 1}`, () => expect(pageSizeUrlParam(c.size, c.declared)).toBe(c.expected))
    })
})

describe('listing controls conformance — quick filters', () => {
    for (const c of corpus.quickFilters.cases) {
        it(c.name, () => {
            const split = splitQuickFilters(c.filters, c.state)
            expect(split.inline.map(f => f.fieldId)).toEqual(c.inline)
            expect(split.panel.map(f => f.fieldId)).toEqual(c.panel)
            expect(split.chips.map(f => f.fieldId)).toEqual(c.chips)
            if (c.inlineKeys) expect(split.inlineKeys).toEqual(c.inlineKeys)
        })
    }
})
