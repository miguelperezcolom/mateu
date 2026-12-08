import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cellIcon, cellTone, hasRowTones, normalizeTone, ruleHolds, rowTone, valueKey } from './toneRules'

/**
 * The cell/row tone + icon corpus (conformance/client/tone-rules.json) on the web — the reference.
 * Redwood, React Native and IntelliJ run the same file.
 */
interface Corpus {
    cells: { name: string, column: any, row: any, expected: { tone: string | null, icon: any } }[]
    rows: { name: string, listing: any, row: any, expected: string | null }[]
}
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/tone-rules.json', import.meta.url)), 'utf8')) as Corpus

describe('tone rules corpus — cells', () => {
    for (const c of corpus.cells) {
        it(c.name, () => {
            expect(cellTone(c.column, c.row)).toBe(c.expected.tone)
            expect(cellIcon(c.column, c.row)).toEqual(c.expected.icon)
        })
    }
})

describe('tone rules corpus — rows', () => {
    for (const c of corpus.rows) {
        it(c.name, () => {
            expect(rowTone(c.listing, c.row)).toBe(c.expected)
        })
    }
})

describe('tone rule helpers', () => {
    it('reads nothing off nothing', () => {
        expect(cellTone(null, {})).toBeNull()
        expect(rowTone(undefined, {})).toBeNull()
        expect(cellIcon(undefined, {})).toBeNull()
        expect(normalizeTone(3)).toBeNull()
        expect(valueKey({})).toBeNull()
        expect(ruleHolds('', {})).toBe(false)
        expect(ruleHolds('row.a', null)).toBe(false)
        expect(hasRowTones({ rowToneWhen: [{ expression: 'true', tone: 'info' }] })).toBe(true)
        expect(hasRowTones({ rowStatusField: 'state' })).toBe(true)
        expect(hasRowTones({})).toBe(false)
    })

    it('an expression cannot escape the sandbox', () => {
        expect(ruleHolds("row.constructor.constructor('return 1')()", {})).toBe(false)
    })
})
