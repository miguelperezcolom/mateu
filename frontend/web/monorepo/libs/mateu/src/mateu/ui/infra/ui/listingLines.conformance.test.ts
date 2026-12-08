import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { rowLines } from './listingLines'

/**
 * The multi-line rows corpus (conformance/client/listing-lines.json) on the web — the reference.
 * Redwood, React Native and IntelliJ run the same file: which «Label: value» pairs an extra line
 * of a row shows (blank values are not drawn) and their text.
 */
interface Case {
    name: string
    columns: Record<string, unknown>[]
    row: Record<string, unknown>
    expected: { id: string; label: string; text: string }[][]
}

const corpus: { cases: Case[] } = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/listing-lines.json', import.meta.url)), 'utf8'))

describe('listing lines corpus', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            const lines = rowLines(c.columns as any[], c.row)
            expect(lines.map(line => line.map(({ id, label, text }) => ({ id, label, text })))).toEqual(c.expected)
        })
    }
})
