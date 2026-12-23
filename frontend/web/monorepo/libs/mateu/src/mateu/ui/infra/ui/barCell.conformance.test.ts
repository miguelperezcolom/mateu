import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { barGeometry } from './barCell'

/**
 * The bar-cell corpus (conformance/client/bar-cells.json) on the web — the reference. Redwood,
 * React Native and IntelliJ run the same file.
 */
interface Corpus { cases: { name: string, value: unknown, expected: unknown }[] }
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/bar-cells.json', import.meta.url)), 'utf8')) as Corpus

describe('bar cells corpus', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            expect(barGeometry(c.value)).toEqual(c.expected)
        })
    }
})
