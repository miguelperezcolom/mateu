import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { formatIsoText } from './dateFormat'

/** The ISO text corpus (conformance/client/iso-text.json) on the web — the reference. */
interface Corpus { cases: { name: string, value: unknown, locale: string, expected: unknown }[] }
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/iso-text.json', import.meta.url)), 'utf8')) as Corpus

describe('ISO text corpus', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            expect(formatIsoText(c.value, c.locale)).toEqual(c.expected)
        })
    }
})
